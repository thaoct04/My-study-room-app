import AsyncStorage from '@react-native-async-storage/async-storage';
import NetInfo from '@react-native-community/netinfo';
import {
  doc,
  increment,
  runTransaction,
  serverTimestamp,
} from 'firebase/firestore';

import { db } from '../config/firebase';

const FAVORITES_COLLECTION = 'userFavorites';
const LEGACY_FAVORITES_KEY = 'favorite-study-rooms';

export interface FavoriteRoomState {
  roomIds: string[];
  pending: Record<string, boolean>;
}

export interface FavoriteRoomMutation {
  state: FavoriteRoomState;
  delta: 1 | -1;
}

const stateLocks = new Map<string, Promise<void>>();
const syncTasks = new Map<string, Promise<FavoriteRoomState>>();

const getStorageKey = (userId: string): string =>
  `favorite-study-rooms:${userId}`;

const parseRoomIds = (value: unknown): string[] => {
  if (
    !Array.isArray(value) ||
    !value.every((roomId) => typeof roomId === 'string')
  ) {
    throw new Error('Saved favorite room data is invalid.');
  }
  return [...new Set(value)];
};

const parseFavoriteState = (value: unknown): FavoriteRoomState => {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error('Saved favorite room data is invalid.');
  }
  const data = value as Record<string, unknown>;
  if (
    typeof data.pending !== 'object' ||
    data.pending === null ||
    Array.isArray(data.pending)
  ) {
    throw new Error('Saved favorite room sync data is invalid.');
  }
  const pending: Record<string, boolean> = {};
  Object.entries(data.pending).forEach(([roomId, isFavorite]) => {
    if (typeof isFavorite !== 'boolean') {
      throw new Error('Saved favorite room sync data is invalid.');
    }
    pending[roomId] = isFavorite;
  });
  return {
    roomIds: parseRoomIds(data.roomIds),
    pending,
  };
};

const writeFavoriteState = async (
  userId: string,
  state: FavoriteRoomState,
): Promise<void> => {
  await AsyncStorage.setItem(getStorageKey(userId), JSON.stringify(state));
};

const withStateLock = async <T>(
  userId: string,
  operation: () => Promise<T>,
): Promise<T> => {
  const previous = stateLocks.get(userId) ?? Promise.resolve();
  let release = () => {};
  const lock = new Promise<void>((resolve) => {
    release = resolve;
  });
  const queued = previous.then(() => lock);
  stateLocks.set(userId, queued);
  await previous;
  try {
    return await operation();
  } finally {
    release();
    if (stateLocks.get(userId) === queued) stateLocks.delete(userId);
  }
};

const readFavoriteState = async (
  userId: string,
): Promise<FavoriteRoomState> => {
  const serialized = await AsyncStorage.getItem(getStorageKey(userId));
  if (serialized !== null) {
    return parseFavoriteState(JSON.parse(serialized));
  }

  const legacySerialized = await AsyncStorage.getItem(LEGACY_FAVORITES_KEY);
  if (legacySerialized === null) return { roomIds: [], pending: {} };

  const roomIds = parseRoomIds(JSON.parse(legacySerialized));
  const pending: Record<string, boolean> = {};
  roomIds.forEach((roomId) => {
    pending[roomId] = true;
  });
  const migratedState = { roomIds, pending };
  await writeFavoriteState(userId, migratedState);
  await AsyncStorage.removeItem(LEGACY_FAVORITES_KEY);
  return migratedState;
};

const isOnline = async (): Promise<boolean> => {
  const network = await NetInfo.fetch();
  return network.isConnected === true && network.isInternetReachable !== false;
};

const applyPendingChanges = (
  roomIds: string[],
  changes: Record<string, boolean>,
): string[] => {
  const nextIds = new Set(roomIds);
  Object.entries(changes).forEach(([roomId, isFavorite]) => {
    if (isFavorite) nextIds.add(roomId);
    else nextIds.delete(roomId);
  });
  return [...nextIds];
};

const readRemoteRoomIds = (value: unknown): string[] => {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error('Firestore favorite room data is invalid.');
  }
  const data = value as Record<string, unknown>;
  return data.roomIds === undefined ? [] : parseRoomIds(data.roomIds);
};

export const loadFavoriteRoomState = (
  userId: string,
): Promise<FavoriteRoomState> => {
  if (!userId.trim()) throw new Error('A signed-in user is required.');
  return withStateLock(userId, () => readFavoriteState(userId));
};

export const toggleFavoriteRoom = async (
  userId: string,
  roomId: string,
): Promise<FavoriteRoomMutation> => {
  if (!userId.trim()) throw new Error('A signed-in user is required.');
  if (!roomId.trim()) throw new Error('A room id is required.');

  return withStateLock(userId, async () => {
    const state = await readFavoriteState(userId);
    const isFavorite = !state.roomIds.includes(roomId);
    const roomIds = isFavorite
      ? [...state.roomIds, roomId]
      : state.roomIds.filter((id) => id !== roomId);
    const nextState = {
      roomIds,
      pending: { ...state.pending, [roomId]: isFavorite },
    };
    await writeFavoriteState(userId, nextState);
    return { state: nextState, delta: isFavorite ? 1 : -1 };
  });
};

export const syncFavoriteRooms = (
  userId: string,
): Promise<FavoriteRoomState> => {
  if (!userId.trim()) return Promise.reject(new Error('A signed-in user is required.'));
  const existingSync = syncTasks.get(userId);
  if (existingSync) {
    return existingSync.then(() => syncFavoriteRooms(userId));
  }

  const syncTask = (async () => {
    let state = await withStateLock(userId, () => readFavoriteState(userId));
    if (!(await isOnline())) return state;

    const favoritesRef = doc(db, FAVORITES_COLLECTION, userId);
    while (await isOnline()) {
      const changesBeingSynced = { ...state.pending };
      const pendingEntry = Object.entries(changesBeingSynced)[0];
      const roomRef = pendingEntry
        ? doc(db, 'rooms', pendingEntry[0])
        : undefined;
      const transactionResult = await runTransaction(db, async (transaction) => {
        const snapshot = await transaction.get(favoritesRef);
        const remoteIds = snapshot.exists()
          ? readRemoteRoomIds(snapshot.data())
          : [];
        if (!pendingEntry || !roomRef) {
          return { roomIds: remoteIds };
        }

        const roomSnapshot = await transaction.get(roomRef);
        if (!roomSnapshot.exists()) {
          throw new Error(`Room "${pendingEntry[0]}" no longer exists.`);
        }
        const roomData = roomSnapshot.data();
        const currentLikeCount =
          roomData.likeCount === undefined ? 0 : roomData.likeCount;
        if (
          typeof currentLikeCount !== 'number' ||
          !Number.isSafeInteger(currentLikeCount) ||
          currentLikeCount < 0
        ) {
          throw new Error(`Room "${pendingEntry[0]}" has an invalid likeCount.`);
        }

        const [roomId, shouldBeLiked] = pendingEntry;
        const isLikedRemotely = remoteIds.includes(roomId);
        if (isLikedRemotely === shouldBeLiked) {
          return { roomIds: remoteIds };
        }

        const nextIds = applyPendingChanges(remoteIds, {
          [roomId]: shouldBeLiked,
        });
        transaction.set(favoritesRef, {
          roomIds: nextIds,
          updatedAt: serverTimestamp(),
        });
        if (shouldBeLiked) {
          transaction.update(roomRef, { likeCount: increment(1) });
        } else if (currentLikeCount > 0) {
          transaction.update(roomRef, { likeCount: increment(-1) });
        }
        return { roomIds: nextIds };
      });

      state = await withStateLock(userId, async () => {
        const latestState = await readFavoriteState(userId);
        const pending: Record<string, boolean> = {};
        Object.entries(latestState.pending).forEach(([roomId, isFavorite]) => {
          if (
            !pendingEntry ||
            roomId !== pendingEntry[0] ||
            pendingEntry[1] !== isFavorite
          ) {
            pending[roomId] = isFavorite;
          }
        });
        const nextState = {
          roomIds: applyPendingChanges(transactionResult.roomIds, pending),
          pending,
        };
        await writeFavoriteState(userId, nextState);
        return nextState;
      });
      if (Object.keys(state.pending).length === 0) return state;
    }
    return state;
  })();

  syncTasks.set(userId, syncTask);
  return syncTask.finally(() => {
    if (syncTasks.get(userId) === syncTask) syncTasks.delete(userId);
  });
};
