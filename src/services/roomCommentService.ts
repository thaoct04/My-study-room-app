import AsyncStorage from '@react-native-async-storage/async-storage';
import NetInfo from '@react-native-community/netinfo';
import {
  collection,
  doc,
  getDoc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
} from 'firebase/firestore';

import { db } from '../config/firebase';

const COMMENTS_COLLECTION = 'comments';
const STORAGE_PREFIX = 'study-room-comments:v1';
const QUEUE_PREFIX = 'study-room-comment-queue:v1';

export interface RoomComment {
  id: string;
  userId: string;
  studentName: string;
  tags: string[];
  content: string;
  createdAt: number;
  pending: boolean;
}

interface QueuedRoomComment extends Omit<RoomComment, 'pending'> {
  roomId: string;
}

const queueLocks = new Map<string, Promise<void>>();
const syncTasks = new Map<string, Promise<void>>();
const commentListeners = new Map<
  string,
  Set<{
    onComments: (comments: RoomComment[]) => void;
    onError: (error: Error) => void;
  }>
>();

const listenerKey = (userId: string, roomId: string): string =>
  JSON.stringify([userId, roomId]);

const roomCacheKey = (userId: string, roomId: string): string =>
  `${STORAGE_PREFIX}:${userId}:${roomId}`;

const queueKey = (userId: string): string => `${QUEUE_PREFIX}:${userId}`;

const validateString = (value: unknown, label: string): string => {
  if (typeof value !== 'string') throw new Error(`Invalid comment ${label}.`);
  return value;
};

const validateTags = (value: unknown): string[] => {
  if (
    !Array.isArray(value) ||
    !value.every((tag) => typeof tag === 'string')
  ) {
    throw new Error('Invalid comment tags.');
  }
  return [...new Set(value)];
};

const parseComment = (value: unknown): RoomComment => {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error('Saved room comment data is invalid.');
  }
  const data = value as Record<string, unknown>;
  if (typeof data.createdAt !== 'number' || !Number.isFinite(data.createdAt)) {
    throw new Error('Saved room comment time is invalid.');
  }
  if (typeof data.pending !== 'boolean') {
    throw new Error('Saved room comment sync state is invalid.');
  }
  return {
    id: validateString(data.id, 'id'),
    userId: validateString(data.userId, 'user id'),
    studentName: validateString(data.studentName, 'student name'),
    tags: validateTags(data.tags),
    content: validateString(data.content, 'content'),
    createdAt: data.createdAt,
    pending: data.pending,
  };
};

const parseQueue = (value: unknown): QueuedRoomComment[] => {
  if (!Array.isArray(value)) throw new Error('Saved comment queue is invalid.');
  return value.map((entry) => {
    if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) {
      throw new Error('Saved comment queue is invalid.');
    }
    const data = entry as Record<string, unknown>;
    const comment = parseComment({ ...data, pending: false });
    return {
      id: comment.id,
      userId: comment.userId,
      roomId: validateString(data.roomId, 'room id'),
      studentName: comment.studentName,
      tags: comment.tags,
      content: comment.content,
      createdAt: comment.createdAt,
    };
  });
};

const withQueueLock = async <T>(
  userId: string,
  operation: () => Promise<T>,
): Promise<T> => {
  const previous = queueLocks.get(userId) ?? Promise.resolve();
  let release = () => {};
  const lock = new Promise<void>((resolve) => {
    release = resolve;
  });
  const queued = previous.then(() => lock);
  queueLocks.set(userId, queued);
  await previous;
  try {
    return await operation();
  } finally {
    release();
    if (queueLocks.get(userId) === queued) queueLocks.delete(userId);
  }
};

const readQueue = async (userId: string): Promise<QueuedRoomComment[]> => {
  const serialized = await AsyncStorage.getItem(queueKey(userId));
  if (serialized === null) return [];
  return parseQueue(JSON.parse(serialized));
};

const writeQueue = async (
  userId: string,
  queue: QueuedRoomComment[],
): Promise<void> => {
  await AsyncStorage.setItem(queueKey(userId), JSON.stringify(queue));
};

const readRoomCache = async (
  userId: string,
  roomId: string,
): Promise<RoomComment[]> => {
  const serialized = await AsyncStorage.getItem(roomCacheKey(userId, roomId));
  if (serialized === null) return [];
  const parsed: unknown = JSON.parse(serialized);
  if (!Array.isArray(parsed)) {
    throw new Error('Saved room comment cache is invalid.');
  }
  return parsed.map(parseComment);
};

const writeRoomCache = async (
  userId: string,
  roomId: string,
  comments: RoomComment[],
): Promise<void> => {
  const sorted = [...comments].sort((a, b) => b.createdAt - a.createdAt);
  await AsyncStorage.setItem(
    roomCacheKey(userId, roomId),
    JSON.stringify(sorted),
  );
};

const toFirestoreComment = (
  id: string,
  data: Record<string, unknown>,
): RoomComment => {
  const createdAt = data.createdAt;
  if (!(createdAt instanceof Timestamp)) {
    throw new Error(`Comment "${id}" has an invalid creation time.`);
  }
  return {
    id,
    userId: validateString(data.userId, 'user id'),
    studentName: validateString(data.studentName, 'student name'),
    tags: validateTags(data.tags),
    content: validateString(data.content, 'content'),
    createdAt: createdAt.toMillis(),
    pending: false,
  };
};

const mergeComments = (
  remoteComments: RoomComment[],
  queuedComments: QueuedRoomComment[],
  roomId: string,
): RoomComment[] => {
  const comments = new Map(
    remoteComments.map((comment) => [
      comment.id,
      { ...comment, pending: false },
    ]),
  );
  queuedComments
    .filter((comment) => comment.roomId === roomId)
    .forEach((comment) => {
      comments.set(comment.id, { ...comment, pending: true });
    });
  return [...comments.values()].sort((a, b) => b.createdAt - a.createdAt);
};

export const getCachedRoomComments = async (
  userId: string,
  roomId: string,
): Promise<RoomComment[]> => {
  const [cachedComments, queuedComments] = await Promise.all([
    readRoomCache(userId, roomId),
    readQueue(userId),
  ]);
  return mergeComments(cachedComments, queuedComments, roomId);
};

export const getPendingRoomCommentCount = async (
  userId: string,
): Promise<number> => (await readQueue(userId)).length;

const notifyCommentListeners = async (
  userId: string,
  roomId: string,
): Promise<void> => {
  const listeners = commentListeners.get(listenerKey(userId, roomId));
  if (!listeners || listeners.size === 0) return;
  try {
    const comments = await getCachedRoomComments(userId, roomId);
    listeners.forEach((listener) => listener.onComments(comments));
  } catch (error: unknown) {
    const listenerError =
      error instanceof Error ? error : new Error('Could not load cached comments.');
    listeners.forEach((listener) => listener.onError(listenerError));
  }
};

export const subscribeToRoomComments = (
  userId: string,
  roomId: string,
  onComments: (comments: RoomComment[]) => void,
  onError: (error: Error) => void,
): (() => void) => {
  let active = true;
  let remoteComments: RoomComment[] | undefined;
  const key = listenerKey(userId, roomId);
  const listener = {
    onComments: (comments: RoomComment[]) => {
      if (active) onComments(comments);
    },
    onError,
  };
  const listeners = commentListeners.get(key) ?? new Set();
  listeners.add(listener);
  commentListeners.set(key, listeners);

  const emit = async () => {
    const [cachedComments, queuedComments] = await Promise.all([
      readRoomCache(userId, roomId),
      readQueue(userId),
    ]);
    const comments = mergeComments(
      [
        ...cachedComments.filter((comment) => !comment.pending),
        ...(remoteComments ?? []),
      ],
      queuedComments,
      roomId,
    );
    if (!active) return;
    await writeRoomCache(userId, roomId, comments);
    onComments(comments);
  };

  const cacheReady = getCachedRoomComments(userId, roomId)
    .then((comments) => {
      if (active) onComments(comments);
    })
    .catch((error: unknown) => {
      onError(
        error instanceof Error ? error : new Error('Could not load cached comments.'),
      );
    });

  const commentsQuery = query(
    collection(db, 'rooms', roomId, COMMENTS_COLLECTION),
    orderBy('createdAt', 'desc'),
  );
  const unsubscribe = onSnapshot(
    commentsQuery,
    (snapshot) => {
      remoteComments = snapshot.docs.map((commentDoc) =>
        toFirestoreComment(
          commentDoc.id,
          commentDoc.data({ serverTimestamps: 'estimate' }),
        ),
      );
      void cacheReady.then(emit).catch(onError);
    },
    onError,
  );

  return () => {
    active = false;
    listeners.delete(listener);
    if (listeners.size === 0) commentListeners.delete(key);
    unsubscribe();
  };
};

export const queueRoomComment = async (
  userId: string,
  roomId: string,
  studentName: string,
  content: string,
  tags: string[],
): Promise<RoomComment> => {
  const trimmedContent = content.trim();
  const normalizedTags = [...new Set(tags.map((tag) => tag.trim()).filter(Boolean))];
  if (!userId.trim()) throw new Error('A signed-in user is required.');
  if (!roomId.trim()) throw new Error('A room id is required.');
  if (!studentName.trim() || studentName.trim().length > 100) {
    throw new Error('Student name must contain 1 to 100 characters.');
  }
  if (normalizedTags.length > 8) {
    throw new Error('A comment cannot have more than 8 status tags.');
  }
  if (!trimmedContent && normalizedTags.length === 0) {
    throw new Error('Hãy chọn tình trạng phòng hoặc nhập nhận xét.');
  }
  if (trimmedContent.length > 1000) {
    throw new Error('Nhận xét không được vượt quá 1000 ký tự.');
  }

  const commentRef = doc(
    collection(db, 'rooms', roomId, COMMENTS_COLLECTION),
  );
  const comment: RoomComment = {
    id: commentRef.id,
    userId,
    studentName: studentName.trim(),
    tags: normalizedTags,
    content: trimmedContent,
    createdAt: Date.now(),
    pending: true,
  };

  await withQueueLock(userId, async () => {
    const queue = await readQueue(userId);
    await writeQueue(userId, [
      ...queue,
      {
        id: comment.id,
        userId: comment.userId,
        roomId,
        studentName: comment.studentName,
        tags: comment.tags,
        content: comment.content,
        createdAt: comment.createdAt,
      },
    ]);
    const cachedComments = await readRoomCache(userId, roomId);
    await writeRoomCache(
      userId,
      roomId,
      mergeComments(cachedComments, [{ ...comment, roomId }], roomId),
    );
  });
  await notifyCommentListeners(userId, roomId);
  return comment;
};

export const syncPendingRoomComments = (
  userId: string,
): Promise<void> => {
  if (!userId.trim()) return Promise.reject(new Error('A signed-in user is required.'));
  const existingSync = syncTasks.get(userId);
  if (existingSync) return existingSync;

  const syncTask = (async () => {
    const network = await NetInfo.fetch();
    if (
      network.isConnected !== true ||
      network.isInternetReachable === false
    ) {
      return;
    }

    while (true) {
      const currentNetwork = await NetInfo.fetch();
      if (
        currentNetwork.isConnected !== true ||
        currentNetwork.isInternetReachable === false
      ) {
        return;
      }
      const queue = await readQueue(userId);
      if (queue.length === 0) return;
      for (const comment of queue) {
        const commentRef = doc(
          db,
          'rooms',
          comment.roomId,
          COMMENTS_COLLECTION,
          comment.id,
        );
        const existing = await getDoc(commentRef);
        if (existing.exists()) {
          const remote = existing.data();
          if (
            remote.userId !== userId ||
            remote.studentName !== comment.studentName ||
            remote.content !== comment.content ||
            JSON.stringify(remote.tags) !== JSON.stringify(comment.tags)
          ) {
            throw new Error(`Comment "${comment.id}" conflicts with server data.`);
          }
        } else {
          await setDoc(commentRef, {
            userId: comment.userId,
            studentName: comment.studentName,
            tags: comment.tags,
            content: comment.content,
            createdAt: serverTimestamp(),
          });
        }

        await withQueueLock(userId, async () => {
          const latestQueue = await readQueue(userId);
          await writeQueue(
            userId,
            latestQueue.filter((entry) => entry.id !== comment.id),
          );
          const cachedComments = await readRoomCache(userId, comment.roomId);
          await writeRoomCache(
            userId,
            comment.roomId,
            cachedComments.map((entry) =>
              entry.id === comment.id ? { ...entry, pending: false } : entry,
            ),
          );
        });
        await notifyCommentListeners(userId, comment.roomId);
      }
    }
  })();

  syncTasks.set(userId, syncTask);
  return syncTask.finally(() => {
    if (syncTasks.get(userId) === syncTask) syncTasks.delete(userId);
  });
};
