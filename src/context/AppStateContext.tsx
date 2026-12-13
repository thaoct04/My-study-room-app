import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Platform } from 'react-native';
import NetInfo from '@react-native-community/netinfo';

import { auth } from '../config/firebase';
import {
  loadFavoriteRoomState,
  syncFavoriteRooms,
  toggleFavoriteRoom as toggleFavoriteRoomInStorage,
} from '../services/favoriteRoomService';
import {
  getPendingRoomCommentCount,
  queueRoomComment,
  subscribeToRoomComments as subscribeToRoomCommentsInService,
  syncPendingRoomComments,
} from '../services/roomCommentService';
import type { RoomComment } from '../services/roomCommentService';
import {
  cancelBooking as cancelFirestoreBooking,
  DEFAULT_BOOKING_SLOT,
  getBookingEndTime,
  getDateKey,
  extendBooking as extendFirestoreBooking,
  subscribeToBookings,
} from '../services/bookingService';
import {
  addRoom as addFirestoreRoom,
  deleteRoom as deleteFirestoreRoom,
  getRooms,
  seedRoomsIfEmpty,
  updateRoom as updateFirestoreRoom,
} from '../services/roomService';
import { reconcileBookingReminders } from '../services/notificationService';
import { ensureUserRole } from '../services/userRoleService';
import type { UserRole } from '../services/userRoleService';
import { Room } from '../types/room';
import type {
  Booking as DomainBooking,
  BookingStatus as DomainBookingStatus,
} from '../domain/Entities/Booking';
import type { BookingRepository } from '../domain/Repositories/BookingRepository';
import type { CreateBooking } from '../domain/UseCases/CreateBooking';
import type { ScanIdCardUseCase } from '../domain/UseCases/ScanIdCardUseCase';

export type Booking = DomainBooking;
export type BookingStatus = DomainBookingStatus;

export interface UserProfile {
  name: string;
  email: string;
  phone: string;
  idNumber: string;
  dateOfBirth: string;
  major: string;
  subInfo: string;
}

export interface BookingCreationResult {
  remindersScheduled: boolean;
  pendingSync: boolean;
  syncError?: string;
}

interface AppStateContextValue {
  rooms: Room[];
  favoriteRoomIds: string[];
  pendingSyncCount: number;
  userRole: UserRole | null;
  roleLoading: boolean;
  roleError: string | null;
  subscribeToRoomComments: (
    roomId: string,
    onComments: (comments: RoomComment[]) => void,
    onError: (error: Error) => void,
  ) => () => void;
  submitRoomComment: (
    roomId: string,
    content: string,
    tags: string[],
  ) => Promise<RoomComment>;
  bookings: Booking[];
  profile: UserProfile;
  loading: boolean;
  availabilityLoading: boolean;
  error: string | null;
  availabilityDate: string;
  availabilitySlot: string;
  scanIdCardUseCase: ScanIdCardUseCase;
  refreshData: (date?: string, slot?: string) => Promise<void>;
  refreshRooms: (date: string, slot: string) => Promise<void>;
  addRoom: (room: Omit<Room, 'id'>) => Promise<Room>;
  updateRoom: (roomId: string, changes: Partial<Omit<Room, 'id'>>) => Promise<void>;
  deleteRoom: (roomId: string) => Promise<void>;
  createBooking: (
    room: Room,
    date: string,
    slot: string,
    selectedSeats?: string[],
  ) => Promise<BookingCreationResult>;
  getBookedSeats: (roomId: string, date: string, slot: string) => Promise<string[]>;
  toggleFavoriteRoom: (roomId: string) => Promise<void>;
  syncPendingData: () => Promise<void>;
  cancelBooking: (bookingId: string) => Promise<void>;
  extendBooking: (bookingId: string, minutes: number) => Promise<void>;
  updateProfile: (profile: UserProfile) => void;
}

interface AppStateProviderProps {
  children: React.ReactNode;
  bookingRepository: BookingRepository;
  createBookingUseCase: CreateBooking;
  scanIdCardUseCase: ScanIdCardUseCase;
}

const AppStateContext = createContext<AppStateContextValue | undefined>(undefined);

const getSignedInUserId = (): string => {
  const userId = auth.currentUser?.uid;
  if (!userId) throw new Error('You must be signed in to manage bookings.');
  return userId;
};

export const AppStateProvider: React.FC<AppStateProviderProps> = ({
  children,
  bookingRepository,
  createBookingUseCase,
  scanIdCardUseCase,
}) => {
  const currentUser = auth.currentUser;
  const [rooms, setRooms] = useState<Room[]>([]);
  const [favoriteRoomIds, setFavoriteRoomIds] = useState<string[]>([]);
  const [pendingBookingCount, setPendingBookingCount] = useState(0);
  const [pendingFavoriteCount, setPendingFavoriteCount] = useState(0);
  const [pendingCommentCount, setPendingCommentCount] = useState(0);
  const [userRole, setUserRole] = useState<UserRole | null>(null);
  const [roleLoading, setRoleLoading] = useState(true);
  const [roleError, setRoleError] = useState<string | null>(null);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [profile, setProfile] = useState<UserProfile>({
    name: currentUser?.displayName ?? 'Study Room User',
    email: currentUser?.email ?? '',
    phone: '',
    idNumber: '',
    dateOfBirth: '',
    major: '',
    subInfo: '',
  });
  const [loading, setLoading] = useState(true);
  const [availabilityLoading, setAvailabilityLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [availabilityDate, setAvailabilityDate] = useState(getDateKey());
  const [availabilitySlot, setAvailabilitySlot] = useState(DEFAULT_BOOKING_SLOT);
  const availabilityRequest = useRef(0);
  const favoriteMutationVersion = useRef(0);

  useEffect(() => {
    let active = true;
    setRoleLoading(true);
    setRoleError(null);
    const user = auth.currentUser;
    if (!user) {
      setUserRole(null);
      setRoleLoading(false);
      return () => {
        active = false;
      };
    }

    void ensureUserRole(user)
      .then((role) => {
        if (active) setUserRole(role);
      })
      .catch((error: unknown) => {
        if (!active) return;
        const message =
          error instanceof Error ? error.message : 'Không thể xác minh quyền tài khoản.';
        setUserRole(null);
        setRoleError(message);
        console.error('Could not resolve account role:', error);
      })
      .finally(() => {
        if (active) setRoleLoading(false);
      });

    return () => {
      active = false;
    };
  }, [currentUser?.uid]);

  const refreshPendingSyncCount = useCallback(async () => {
    const userId = getSignedInUserId();
    const [bookingCount, favoriteState, commentCount] = await Promise.all([
      bookingRepository.getPendingCount(userId),
      loadFavoriteRoomState(userId),
      getPendingRoomCommentCount(userId),
    ]);
    setPendingBookingCount(bookingCount);
    setPendingFavoriteCount(Object.keys(favoriteState.pending).length);
    setPendingCommentCount(commentCount);
  }, [bookingRepository]);

  useEffect(() => {
    const userId = auth.currentUser?.uid;
    if (!userId) return undefined;
    let active = true;
    const mutationVersionAtLoad = favoriteMutationVersion.current;

    const syncFavorites = () => {
      void syncFavoriteRooms(userId)
        .then((state) => {
          if (active) {
            setFavoriteRoomIds(state.roomIds);
            setPendingFavoriteCount(Object.keys(state.pending).length);
          }
        })
        .catch((syncError: unknown) => {
          console.error('Could not sync favorite rooms:', syncError);
        });
    };

    const syncComments = () => {
      void syncPendingRoomComments(userId)
        .then(refreshPendingSyncCount)
        .catch((syncError: unknown) => {
          console.error('Could not sync pending room comments:', syncError);
        });
    };

    syncComments();
    void refreshPendingSyncCount().catch((countError: unknown) => {
        console.error('Could not refresh pending comment sync count:', countError);
    });

    void loadFavoriteRoomState(userId)
      .then((state) => {
        if (active && favoriteMutationVersion.current === mutationVersionAtLoad) {
          setFavoriteRoomIds(state.roomIds);
          setPendingFavoriteCount(Object.keys(state.pending).length);
        }
        syncFavorites();
      })
      .catch((loadError: unknown) => {
        console.error('Could not load favorite rooms:', loadError);
      });

    const unsubscribe = NetInfo.addEventListener((network) => {
      if (
        network.isConnected === true &&
        network.isInternetReachable !== false
      ) {
        syncFavorites();
        syncComments();
        void (async () => {
          try {
            await bookingRepository.syncPendingBookings();
          } catch (syncError: unknown) {
            console.error('Could not sync pending bookings:', syncError);
          }
          try {
            const latestBookings = await bookingRepository.findByUserId(userId);
            if (active) setBookings(latestBookings);
            await refreshPendingSyncCount();
          } catch (refreshError: unknown) {
            console.error('Could not refresh bookings after synchronization:', refreshError);
          }
        })();
      }
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, [bookingRepository, refreshPendingSyncCount]);

  const refreshRooms = useCallback(async (date: string, slot: string) => {
    const requestId = ++availabilityRequest.current;
    setAvailabilityLoading(true);
    setError(null);
    try {
      const loadedRooms = await getRooms(date, slot);
      if (requestId !== availabilityRequest.current) return;
      setRooms(loadedRooms);
      setAvailabilityDate(date);
      setAvailabilitySlot(slot);
    } catch (loadError: unknown) {
      if (requestId !== availabilityRequest.current) return;
      const message =
        loadError instanceof Error
          ? loadError.message
          : 'Could not load room availability from Firestore.';
      setError(message);
      throw loadError;
    } finally {
      if (requestId === availabilityRequest.current) {
        setAvailabilityLoading(false);
      }
    }
  }, []);

  const refreshData = useCallback(async (
    date = getDateKey(),
    slot = DEFAULT_BOOKING_SLOT,
  ) => {
    setLoading(true);
    setError(null);
    try {
      const userId = getSignedInUserId();
      const loadedBookings = await bookingRepository.findByUserId(userId);
      setBookings(loadedBookings);
      await refreshPendingSyncCount();
      if (Platform.OS === 'web' && userRole === 'admin') {
        await seedRoomsIfEmpty();
      }
      const loadedRooms = await getRooms(date, slot);
      setRooms(loadedRooms);
      setAvailabilityDate(date);
      setAvailabilitySlot(slot);
    } catch (loadError: unknown) {
      const message =
        loadError instanceof Error
          ? loadError.message
          : 'Could not load data from Firestore.';
      setError(message);
      throw loadError;
    } finally {
      setLoading(false);
    }
  }, [bookingRepository, refreshPendingSyncCount, userRole]);

  useEffect(() => {
    void refreshData().catch(() => {
      // The error is exposed in context for the screen to show a retry action.
    });
  }, [refreshData]);

  useEffect(() => {
    const userId = auth.currentUser?.uid;
    if (!userId) return undefined;
    return subscribeToBookings(
      userId,
      () => {
        void bookingRepository
          .findByUserId(userId)
          .then(setBookings)
          .catch((loadError: unknown) => {
            setError(
              loadError instanceof Error
                ? loadError.message
                : 'Could not refresh local bookings.',
            );
          });
      },
      (loadError) => {
        setError(
          loadError instanceof Error
            ? loadError.message
            : 'Could not listen for booking updates.',
        );
      },
    );
  }, [bookingRepository]);

  useEffect(() => {
    const userId = auth.currentUser?.uid;
    if (!userId || loading) return;
    void reconcileBookingReminders(userId, bookings).catch((syncError: unknown) => {
      console.error('Could not sync local booking reminders:', syncError);
    });
  }, [bookings, loading]);

  useEffect(() => {
    const now = Date.now();
    const availabilityBoundaries = [
      Date.parse(getBookingEndTime(availabilityDate, availabilitySlot)),
      ...bookings
        .filter(
          (booking) =>
            (booking.status === 'CONFIRMED' || booking.status === 'IN_USE'),
        )
        .map((booking) =>
          booking.status === 'CONFIRMED'
            ? Date.parse(booking.startTime) + 15 * 60 * 1000
            : Date.parse(booking.endTime),
        ),
    ].filter((boundary) => Number.isFinite(boundary) && boundary > now);
    if (availabilityBoundaries.length === 0) return;
    const msUntilExpiry = Math.min(...availabilityBoundaries) - now + 1;

    const timer = setTimeout(() => {
      void refreshData(availabilityDate, availabilitySlot).catch(() => undefined);
    }, msUntilExpiry);
    return () => clearTimeout(timer);
  }, [availabilityDate, availabilitySlot, bookings, refreshData]);

  const addRoom = useCallback(async (room: Omit<Room, 'id'>) => {
    const savedRoom = await addFirestoreRoom(room);
    setRooms((current) => [...current, savedRoom]);
    return savedRoom;
  }, []);

  const updateRoom = useCallback(
    async (roomId: string, changes: Partial<Omit<Room, 'id'>>) => {
      await updateFirestoreRoom(roomId, changes);
      setRooms((current) =>
        current.map((room) => (room.id === roomId ? { ...room, ...changes } : room)),
      );
    },
    [],
  );

  const deleteRoom = useCallback(async (roomId: string) => {
    await deleteFirestoreRoom(roomId);
    setRooms((current) => current.filter((room) => room.id !== roomId));
  }, []);

  const createBooking = useCallback(
    async (
      room: Room,
      date: string,
      slot: string,
      selectedSeats: string[] = [],
    ): Promise<BookingCreationResult> => {
      const booking = await createBookingUseCase.execute({
        room,
        date,
        slot,
        userId: getSignedInUserId(),
        selectedSeats,
      });
      const nextBookings = [...bookings, booking];
      let remindersScheduled = false;
      try {
        remindersScheduled = await reconcileBookingReminders(
          booking.userId,
          nextBookings,
          true,
        );
      } catch (reminderError: unknown) {
        console.error('Booking was saved, but its reminders could not be scheduled:', reminderError);
      }
      setBookings((current) =>
        current.some((item) => item.id === booking.id)
          ? current
          : [...current, booking],
      );
      void refreshPendingSyncCount().catch((countError: unknown) => {
        console.error('Could not refresh pending sync count:', countError);
      });
      if (availabilityDate === date && availabilitySlot === slot) {
        void refreshRooms(date, slot).catch(() => undefined);
      }
      return {
        remindersScheduled,
        pendingSync: booking.syncState === 'pending',
        ...(booking.syncError ? { syncError: booking.syncError } : {}),
      };
    },
    [
      availabilityDate,
      availabilitySlot,
      bookings,
      createBookingUseCase,
      refreshPendingSyncCount,
      refreshRooms,
    ],
  );

  const getBookedSeats = useCallback(
    (roomId: string, date: string, slot: string) =>
      bookingRepository.getBookedSeats(roomId, date, slot),
    [bookingRepository],
  );

  const toggleFavoriteRoom = useCallback(async (roomId: string) => {
    const userId = getSignedInUserId();
    const mutation = await toggleFavoriteRoomInStorage(userId, roomId);
    favoriteMutationVersion.current += 1;
    setFavoriteRoomIds(mutation.state.roomIds);
    setPendingFavoriteCount(Object.keys(mutation.state.pending).length);
    setRooms((current) =>
      current.map((room) =>
        room.id === roomId
          ? {
              ...room,
              likeCount: Math.max(0, (room.likeCount ?? 0) + mutation.delta),
            }
          : room,
      ),
    );
    void syncFavoriteRooms(userId)
      .then((syncedState) => {
        setFavoriteRoomIds(syncedState.roomIds);
        setPendingFavoriteCount(Object.keys(syncedState.pending).length);
      })
      .catch((syncError: unknown) => {
        console.error('Could not sync favorite rooms:', syncError);
      });
  }, []);

  const subscribeToRoomComments = useCallback(
    (
      roomId: string,
      onComments: (comments: RoomComment[]) => void,
      onError: (error: Error) => void,
    ) =>
      subscribeToRoomCommentsInService(
        getSignedInUserId(),
        roomId,
        onComments,
        onError,
      ),
    [],
  );

  const submitRoomComment = useCallback(
    async (
      roomId: string,
      content: string,
      tags: string[],
    ): Promise<RoomComment> => {
      const userId = getSignedInUserId();
      const comment = await queueRoomComment(
        userId,
        roomId,
        auth.currentUser?.displayName?.trim() || profile.name || 'Sinh viên',
        content,
        tags,
      );
      setPendingCommentCount(await getPendingRoomCommentCount(userId));
      void syncPendingRoomComments(userId)
        .then(refreshPendingSyncCount)
        .catch((syncError: unknown) => {
          console.error('Room comment is queued and could not sync:', syncError);
        });
      return comment;
    },
    [profile.name, refreshPendingSyncCount],
  );

  const syncPendingData = useCallback(async () => {
    const network = await NetInfo.fetch();
    if (
      network.isConnected !== true ||
      network.isInternetReachable === false
    ) {
      throw new Error('Không có kết nối mạng. Các thay đổi sẽ chờ đồng bộ.');
    }
    const userId = getSignedInUserId();
    try {
      const [favoriteState] = await Promise.all([
        syncFavoriteRooms(userId),
        bookingRepository.syncPendingBookings(),
        syncPendingRoomComments(userId),
      ]);
      const [loadedBookings, pendingBookings] = await Promise.all([
        bookingRepository.findByUserId(userId),
        bookingRepository.getPendingCount(userId),
      ]);
      setBookings(loadedBookings);
      setFavoriteRoomIds(favoriteState.roomIds);
      setPendingBookingCount(pendingBookings);
      setPendingFavoriteCount(Object.keys(favoriteState.pending).length);
    } finally {
      try {
        setBookings(await bookingRepository.findByUserId(userId));
      } catch (loadError: unknown) {
        console.error('Could not refresh bookings after synchronization:', loadError);
      }
      await refreshPendingSyncCount();
    }
  }, [bookingRepository, refreshPendingSyncCount]);

  const cancelBooking = useCallback(
    async (bookingId: string) => {
      const booking = bookings.find((item) => item.id === bookingId);
      const userId = getSignedInUserId();
      const cancelledLocally = await bookingRepository.cancelPending(
        bookingId,
        userId,
      );
      if (cancelledLocally) {
        setBookings((current) => current.filter((item) => item.id !== bookingId));
        void refreshPendingSyncCount().catch((countError: unknown) => {
          console.error('Could not refresh pending sync count:', countError);
        });
        if (
          booking &&
          availabilityDate === booking.date &&
          availabilitySlot === booking.slot
        ) {
          void refreshRooms(booking.date, booking.slot).catch(() => undefined);
        }
        return;
      }
      await cancelFirestoreBooking(bookingId, userId);
      setBookings((current) => current.filter((item) => item.id !== bookingId));
      if (
        booking &&
        availabilityDate === booking.date &&
        availabilitySlot === booking.slot
      ) {
        void refreshRooms(booking.date, booking.slot).catch(() => undefined);
      }
    },
    [
      availabilityDate,
      availabilitySlot,
      bookingRepository,
      bookings,
      refreshPendingSyncCount,
      refreshRooms,
    ],
  );

  const extendBooking = useCallback(
    async (bookingId: string, minutes: number) => {
      const booking = bookings.find((item) => item.id === bookingId);
      await extendFirestoreBooking(bookingId, minutes);
      if (
        booking &&
        availabilityDate === booking.date &&
        availabilitySlot === booking.slot
      ) {
        void refreshRooms(booking.date, booking.slot).catch(() => undefined);
      }
    },
    [availabilityDate, availabilitySlot, bookings, refreshRooms],
  );

  const value = useMemo<AppStateContextValue>(
    () => ({
      rooms,
      favoriteRoomIds,
      pendingSyncCount:
        pendingBookingCount + pendingFavoriteCount + pendingCommentCount,
      userRole,
      roleLoading,
      roleError,
      subscribeToRoomComments,
      submitRoomComment,
      bookings,
      profile,
      loading,
      availabilityLoading,
      error,
      availabilityDate,
      availabilitySlot,
      scanIdCardUseCase,
      refreshData,
      refreshRooms,
      addRoom,
      updateRoom,
      deleteRoom,
      createBooking,
      getBookedSeats,
      toggleFavoriteRoom,
      syncPendingData,
      cancelBooking,
      extendBooking,
      updateProfile: setProfile,
    }),
    [
      rooms,
      favoriteRoomIds,
      pendingBookingCount,
      pendingFavoriteCount,
      pendingCommentCount,
      userRole,
      roleLoading,
      roleError,
      bookings,
      profile,
      loading,
      availabilityLoading,
      error,
      availabilityDate,
      availabilitySlot,
      scanIdCardUseCase,
      refreshData,
      refreshRooms,
      addRoom,
      updateRoom,
      deleteRoom,
      createBooking,
      getBookedSeats,
      toggleFavoriteRoom,
      subscribeToRoomComments,
      submitRoomComment,
      syncPendingData,
      cancelBooking,
      extendBooking,
    ],
  );

  return <AppStateContext.Provider value={value}>{children}</AppStateContext.Provider>;
};

export const useAppState = (): AppStateContextValue => {
  const context = useContext(AppStateContext);
  if (!context) {
    throw new Error('useAppState must be used inside AppStateProvider.');
  }
  return context;
};
