import {
  collection,
  doc,
  getDocs,
  increment,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  Timestamp,
  where,
} from 'firebase/firestore';

import { auth, db } from '../config/firebase';
import type { Booking, BookingStatus } from '../context/AppStateContext';
import { Room } from '../types/room';

const BOOKINGS_COLLECTION = 'bookings';
const ROOMS_COLLECTION = 'rooms';
export const DEFAULT_BOOKING_SLOT = '09:00 - 11:00';
const CHECK_IN_GRACE_MS = 15 * 60 * 1000;

export class BookingConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'BookingConflictError';
  }
}

export const getDateKey = (date = new Date()): string =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(
    date.getDate(),
  ).padStart(2, '0')}`;

export const getBookingTimeRange = (
  date: string,
  slot: string,
): { startTime: string; endTime: string } => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw new Error('Booking date must use YYYY-MM-DD format.');
  }
  const match = slot.match(/(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})/);
  if (!match) throw new Error(`Invalid booking time slot "${slot}".`);

  const [, startHour, startMinute, endHour, endMinute] = match;
  const startTime = new Date(
    `${date}T${startHour.padStart(2, '0')}:${startMinute}:00+07:00`,
  );
  const endTime = new Date(
    `${date}T${endHour.padStart(2, '0')}:${endMinute}:00+07:00`,
  );
  if (
    Number.isNaN(startTime.getTime()) ||
    Number.isNaN(endTime.getTime()) ||
    endTime.getTime() <= startTime.getTime()
  ) {
    throw new Error(`Invalid booking time range for "${date}" and "${slot}".`);
  }
  return {
    startTime: startTime.toISOString(),
    endTime: endTime.toISOString(),
  };
};

export const getBookingEndTime = (date: string, slot: string): string =>
  getBookingTimeRange(date, slot).endTime;

export const isBookingExpired = (
  data: Record<string, unknown>,
  now = Date.now(),
): boolean => {
  const endTime =
    typeof data.endTime === 'string'
      ? Date.parse(data.endTime)
      : typeof data.date === 'string' && typeof data.slot === 'string'
        ? Date.parse(getBookingEndTime(data.date, data.slot))
        : Number.NaN;
  if (Number.isNaN(endTime)) {
    throw new Error('Booking is missing a valid endTime, date, or time slot.');
  }
  return now > endTime;
};

const isBookingOccupyingSlot = (
  data: Record<string, unknown>,
  now = Date.now(),
): boolean => {
  if (data.status === 'NO_SHOW' || data.status === 'COMPLETED') return false;
  if (data.status === 'CONFIRMED') {
    const { startTime, endTime } = getBookingRange(data);
    return now <= Math.min(endTime, startTime + CHECK_IN_GRACE_MS);
  }
  if (data.status === 'IN_USE') return !isBookingExpired(data, now);
  return !isBookingExpired(data, now);
};

const getBookingRange = (
  data: Record<string, unknown>,
): { startTime: number; endTime: number } => {
  const fallbackRange =
    typeof data.date === 'string' && typeof data.slot === 'string'
      ? getBookingTimeRange(data.date, data.slot)
      : undefined;
  const startTime =
    typeof data.startTime === 'string'
      ? Date.parse(data.startTime)
      : fallbackRange
        ? Date.parse(fallbackRange.startTime)
        : Number.NaN;
  const endTime =
    typeof data.endTime === 'string'
      ? Date.parse(data.endTime)
      : fallbackRange
        ? Date.parse(fallbackRange.endTime)
        : Number.NaN;
  if (Number.isNaN(startTime) || Number.isNaN(endTime) || endTime <= startTime) {
    throw new Error('Booking has an invalid time range.');
  }
  return { startTime, endTime };
};

const overlapsTimeRange = (
  booking: Record<string, unknown>,
  startTime: number,
  endTime: number,
): boolean => {
  const bookingRange = getBookingRange(booking);
  return bookingRange.startTime < endTime && bookingRange.endTime > startTime;
};

const toBooking = (
  id: string,
  data: Record<string, unknown>,
  now = Date.now(),
): Booking => {
  if (
    typeof data.roomId !== 'string' ||
    typeof data.roomName !== 'string' ||
    typeof data.building !== 'string' ||
    typeof data.date !== 'string' ||
    typeof data.slot !== 'string' ||
    typeof data.userId !== 'string'
  ) {
    throw new Error(`Booking document "${id}" has invalid data.`);
  }
  const bookingTimeRange = getBookingTimeRange(data.date, data.slot);
  const startTime =
    typeof data.startTime === 'string'
      ? data.startTime
      : bookingTimeRange.startTime;
  const endTime =
    typeof data.endTime === 'string' ? data.endTime : bookingTimeRange.endTime;
  const storedStatus = data.status;
  const isExpired = isBookingExpired({ ...data, endTime }, now);
  const startTimeMs = Date.parse(startTime);
  const status: BookingStatus =
    storedStatus === 'NO_SHOW' || storedStatus === 'COMPLETED'
      ? storedStatus
      : isExpired
        ? 'COMPLETED'
        : storedStatus === 'IN_USE'
          ? 'IN_USE'
          : (storedStatus === 'CONFIRMED' || storedStatus === 'active') &&
              now > startTimeMs + CHECK_IN_GRACE_MS
            ? 'NO_SHOW'
            : 'CONFIRMED';
  if (
    data.selectedSeats !== undefined &&
    (!Array.isArray(data.selectedSeats) ||
      data.selectedSeats.some((seatId) => typeof seatId !== 'string'))
  ) {
    throw new Error(`Booking document "${id}" has invalid selected seats.`);
  }
  return {
    id,
    roomId: data.roomId,
    roomName: data.roomName,
    building: data.building,
    date: data.date,
    slot: data.slot,
    userId: data.userId,
    startTime,
    endTime,
    status,
    ...(Array.isArray(data.selectedSeats) && data.selectedSeats.length > 0
      ? { selectedSeats: data.selectedSeats }
      : {}),
  };
};

const toBookings = (
  documents: Array<{ id: string; data: () => Record<string, unknown> }>,
): Booking[] =>
  documents.map((bookingDoc) => toBooking(bookingDoc.id, bookingDoc.data()));

export const getBookings = async (userId: string): Promise<Booking[]> => {
  const bookingsQuery = query(
    collection(db, BOOKINGS_COLLECTION),
    where('userId', '==', userId),
  );
  const snapshot = await getDocs(bookingsQuery);
  return toBookings(snapshot.docs);
};

export const subscribeToAllBookings = (
  onBookings: (bookings: Booking[]) => void,
  onError: (error: Error) => void,
): (() => void) =>
  onSnapshot(
    collection(db, BOOKINGS_COLLECTION),
    (snapshot) => {
      try {
        onBookings(toBookings(snapshot.docs));
      } catch (error: unknown) {
        onError(
          error instanceof Error ? error : new Error('Invalid booking data.'),
        );
      }
    },
    onError,
  );

export const subscribeToBookings = (
  userId: string,
  onBookings: (bookings: Booking[]) => void,
  onError: (error: Error) => void,
): (() => void) => {
  const bookingsQuery = query(
    collection(db, BOOKINGS_COLLECTION),
    where('userId', '==', userId),
  );
  return onSnapshot(
    bookingsQuery,
    (snapshot) => onBookings(toBookings(snapshot.docs)),
    onError,
  );
};

export const getRoomSlotBookingCounts = async (
  date: string,
  slot: string,
): Promise<Record<string, number>> => {
  const requestedRange = getBookingTimeRange(date, slot);
  const bookingsQuery = query(
    collection(db, BOOKINGS_COLLECTION),
    where('date', '==', date),
  );
  const snapshot = await getDocs(bookingsQuery);
  const counts: Record<string, number> = {};

  snapshot.docs.forEach((bookingDoc) => {
    const data = bookingDoc.data();
    if (
      !isBookingOccupyingSlot(data) ||
      !overlapsTimeRange(
        data,
        Date.parse(requestedRange.startTime),
        Date.parse(requestedRange.endTime),
      )
    ) {
      return;
    }
    if (typeof data.roomId !== 'string') {
      throw new Error(`Booking document "${bookingDoc.id}" has no roomId.`);
    }
    const seats = data.selectedSeats;
    if (
      seats !== undefined &&
      (!Array.isArray(seats) || seats.some((seatId) => typeof seatId !== 'string'))
    ) {
      throw new Error(`Booking document "${bookingDoc.id}" has invalid selected seats.`);
    }
    counts[data.roomId] =
      (counts[data.roomId] ?? 0) +
      Math.max(1, Array.isArray(seats) ? seats.length : 0);
  });
  return counts;
};

export const addBooking = async (
  room: Room,
  date: string,
  slot: string,
  userId: string,
  selectedSeats: string[] = [],
): Promise<Booking> => {
  if (
    selectedSeats.some((seatId) => !seatId.trim()) ||
    new Set(selectedSeats).size !== selectedSeats.length
  ) {
    throw new Error('Selected seats must be a list of unique seat ids.');
  }
  const { startTime, endTime } = getBookingTimeRange(date, slot);
  if (Date.parse(endTime) <= Date.now()) {
    throw new BookingConflictError('Khung giờ đặt phòng đã kết thúc.');
  }
  const roomRef = doc(db, ROOMS_COLLECTION, room.id);
  const roomBookingsQuery = query(
    collection(db, BOOKINGS_COLLECTION),
    where('roomId', '==', room.id),
    where('date', '==', date),
  );
  const bookingRef = doc(collection(db, BOOKINGS_COLLECTION));
  let createdBooking: Booking | undefined;

  await runTransaction(db, async (transaction) => {
    const roomSnapshot = await transaction.get(roomRef);
    if (!roomSnapshot.exists()) {
      throw new Error('This room no longer exists.');
    }
    const roomData = roomSnapshot.data();
    if (roomData.status === 'maintenance') {
      throw new BookingConflictError('Phòng đang bảo trì và chưa thể đặt.');
    }
    const roomCapacity = roomData.capacity;
    if (
      typeof roomCapacity !== 'number' ||
      !Number.isFinite(roomCapacity) ||
      roomCapacity < 1
    ) {
      throw new Error('Sức chứa của phòng trong Firestore không hợp lệ.');
    }
    // The room revision makes cooperating client transactions retry and re-run this query.
    const bookingsSnapshot = await getDocs(roomBookingsQuery);
    const active = bookingsSnapshot.docs.filter(
      (bookingDoc) =>
        isBookingOccupyingSlot(bookingDoc.data()) &&
        overlapsTimeRange(
          bookingDoc.data(),
          Date.parse(startTime),
          Date.parse(endTime),
        ),
    );

    if (active.some((bookingDoc) => bookingDoc.data().userId === userId)) {
      throw new BookingConflictError(
        'Bạn đã đặt phòng này trong khung giờ đã chọn.',
      );
    }
    const conflictingSeat = selectedSeats.find((seatId) =>
      active.some((bookingDoc) => {
        const seats = bookingDoc.data().selectedSeats;
        if (
          seats !== undefined &&
          (!Array.isArray(seats) || seats.some((id) => typeof id !== 'string'))
        ) {
          throw new Error(
            `Booking document "${bookingDoc.id}" has invalid selected seats.`,
          );
        }
        return Array.isArray(seats) && seats.includes(seatId);
      }),
    );
    if (conflictingSeat) {
      throw new BookingConflictError(
        `Ghế ${conflictingSeat} đã được đặt trong khung giờ này.`,
      );
    }
    const occupiedSeats = active.reduce((total, bookingDoc) => {
      const seats = bookingDoc.data().selectedSeats;
      return total + Math.max(1, Array.isArray(seats) ? seats.length : 0);
    }, 0);
    if (occupiedSeats >= roomCapacity) {
      throw new BookingConflictError(
        `Phòng đã đủ sức chứa (${occupiedSeats}/${roomCapacity}).`,
      );
    }

    const bookingId = bookingRef.id;
    createdBooking = {
      id: bookingId,
      roomId: room.id,
      roomName: room.name,
      building: room.building,
      date,
      slot,
      userId,
      startTime,
      endTime,
      status: 'CONFIRMED',
      selectedSeats,
    };
    transaction.set(bookingRef, {
      roomId: room.id,
      roomName: room.name,
      building: room.building,
      date,
      slot,
      userId,
      startTime,
      endTime,
      startAt: Timestamp.fromMillis(Date.parse(startTime)),
      endAt: Timestamp.fromMillis(Date.parse(endTime)),
      status: 'CONFIRMED',
      ...(selectedSeats.length > 0 ? { selectedSeats } : {}),
      createdAt: serverTimestamp(),
      checkInStartsAt: Timestamp.fromMillis(
        Date.parse(startTime) - CHECK_IN_GRACE_MS,
      ),
      checkInEndsAt: Timestamp.fromMillis(
        Math.min(
          Date.parse(endTime),
          Date.parse(startTime) + CHECK_IN_GRACE_MS,
        ),
      ),
    });
    transaction.update(roomRef, { bookingRevision: increment(1) });
  });

  if (!createdBooking) {
    throw new Error('Firestore completed without creating a booking.');
  }
  return createdBooking;
};

const ensureBookingTimestampFields = async (
  bookingId: string,
): Promise<void> => {
  const bookingRef = doc(db, BOOKINGS_COLLECTION, bookingId);
  await runTransaction(db, async (transaction) => {
    const bookingSnapshot = await transaction.get(bookingRef);
    if (!bookingSnapshot.exists()) {
      throw new Error('Booking không còn tồn tại.');
    }

    const booking = bookingSnapshot.data();
    if (
      booking.startAt instanceof Timestamp &&
      booking.endAt instanceof Timestamp &&
      booking.checkInStartsAt instanceof Timestamp &&
      booking.checkInEndsAt instanceof Timestamp
    ) {
      return;
    }
    if (
      booking.startAt !== undefined ||
      booking.endAt !== undefined ||
      booking.checkInStartsAt !== undefined ||
      booking.checkInEndsAt !== undefined
    ) {
      throw new Error(`Booking "${bookingId}" has incomplete time metadata.`);
    }

    const { startTime, endTime } = getBookingRange(booking);
    transaction.update(bookingRef, {
      startAt: Timestamp.fromMillis(startTime),
      endAt: Timestamp.fromMillis(endTime),
      checkInStartsAt: Timestamp.fromMillis(
        startTime - CHECK_IN_GRACE_MS,
      ),
      checkInEndsAt: Timestamp.fromMillis(
        Math.min(endTime, startTime + CHECK_IN_GRACE_MS),
      ),
    });
  });
};

export const checkInBooking = async (bookingId: string): Promise<void> => {
  const user = auth.currentUser;
  if (!user) throw new Error('Bạn cần đăng nhập để check-in.');
  if (!bookingId.trim()) throw new Error('Mã booking không hợp lệ.');

  const { claims } = await user.getIdTokenResult();
  const mayScanBookings = claims.scanner === true || claims.admin === true;
  await ensureBookingTimestampFields(bookingId);
  const bookingRef = doc(db, BOOKINGS_COLLECTION, bookingId);
  const now = Date.now();

  await runTransaction(db, async (transaction) => {
    const bookingSnapshot = await transaction.get(bookingRef);
    if (!bookingSnapshot.exists()) {
      throw new Error('Mã không hợp lệ hoặc đã hết hạn.');
    }

    const booking = bookingSnapshot.data();
    if (booking.userId !== user.uid && !mayScanBookings) {
      throw new Error('Bạn không có quyền check-in booking này.');
    }
    if (booking.status !== 'CONFIRMED' && booking.status !== 'active') {
      throw new Error('Mã không hợp lệ hoặc đã hết hạn.');
    }

    const { startTime, endTime } = getBookingRange(booking);
    const checkInDeadline = Math.min(endTime, startTime + CHECK_IN_GRACE_MS);
    if (now < startTime - CHECK_IN_GRACE_MS || now > checkInDeadline) {
      throw new Error('Mã không hợp lệ hoặc đã hết hạn.');
    }
    if (typeof booking.roomId !== 'string') {
      throw new Error(`Booking "${bookingId}" has no roomId.`);
    }

    const roomRef = doc(db, ROOMS_COLLECTION, booking.roomId);
    const roomSnapshot = await transaction.get(roomRef);
    transaction.update(bookingRef, {
      status: 'IN_USE',
      checkedInAt: serverTimestamp(),
      qrInvalidatedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    if (roomSnapshot.exists()) {
      transaction.update(roomRef, { bookingRevision: increment(1) });
    }
  });
};

export const extendBooking = async (
  bookingId: string,
  minutes: number,
): Promise<void> => {
  const user = auth.currentUser;
  if (!user) throw new Error('Bạn cần đăng nhập để gia hạn.');
  if (!bookingId.trim() || !Number.isSafeInteger(minutes) || minutes <= 0) {
    throw new Error('Thời lượng gia hạn không hợp lệ.');
  }

  await ensureBookingTimestampFields(bookingId);
  const bookingRef = doc(db, BOOKINGS_COLLECTION, bookingId);
  await runTransaction(db, async (transaction) => {
    const bookingSnapshot = await transaction.get(bookingRef);
    if (!bookingSnapshot.exists()) {
      throw new Error('Booking không còn tồn tại.');
    }

    const booking = bookingSnapshot.data();
    if (booking.userId !== user.uid) {
      throw new Error('Bạn chỉ có thể gia hạn booking của mình.');
    }
    if (booking.status !== 'IN_USE') {
      throw new Error('Chỉ có thể gia hạn khi đang sử dụng.');
    }
    const { endTime } = getBookingRange(booking);
    if (Date.now() > endTime) {
      throw new Error('Thời gian sử dụng đã kết thúc.');
    }
    if (typeof booking.roomId !== 'string') {
      throw new Error(`Booking "${bookingId}" has no roomId.`);
    }

    const extendedEnd = endTime + minutes * 60 * 1000;
    if (!Number.isFinite(extendedEnd)) {
      throw new Error('Thời lượng gia hạn không hợp lệ.');
    }

    // Re-run this query on transaction retries after a competing revision update.
    const roomBookings = await getDocs(
      query(
        collection(db, BOOKINGS_COLLECTION),
        where('roomId', '==', booking.roomId),
      ),
    );
    const now = Date.now();
    const overlaps = roomBookings.docs.some((otherDocument) => {
      if (otherDocument.id === bookingId) return false;
      const otherBooking = otherDocument.data();
      if (!isBookingOccupyingSlot(otherBooking, now)) return false;
      const range = getBookingRange(otherBooking);
      return range.startTime < extendedEnd && range.endTime > endTime;
    });
    if (overlaps) {
      throw new BookingConflictError('Khung giờ tiếp theo đã có người đặt');
    }

    const roomRef = doc(db, ROOMS_COLLECTION, booking.roomId);
    const roomSnapshot = await transaction.get(roomRef);
    transaction.update(bookingRef, {
      endTime: new Date(extendedEnd).toISOString(),
      endAt: Timestamp.fromMillis(extendedEnd),
      updatedAt: serverTimestamp(),
    });
    if (roomSnapshot.exists()) {
      transaction.update(roomRef, { bookingRevision: increment(1) });
    }
  });
};

export const cancelBooking = async (
  bookingId: string,
  userId: string,
): Promise<void> => {
  const bookingRef = doc(db, BOOKINGS_COLLECTION, bookingId);
  await runTransaction(db, async (transaction) => {
    const bookingSnapshot = await transaction.get(bookingRef);
    if (!bookingSnapshot.exists()) {
      throw new Error('This booking no longer exists.');
    }
    if (bookingSnapshot.data().userId !== userId) {
      throw new Error('You can only cancel your own bookings.');
    }
    const roomId = bookingSnapshot.data().roomId;
    if (typeof roomId !== 'string') {
      throw new Error('This booking has no associated room.');
    }
    const roomRef = doc(db, ROOMS_COLLECTION, roomId);
    const roomSnapshot = await transaction.get(roomRef);
    if (roomSnapshot.exists()) {
      transaction.update(roomRef, { bookingRevision: increment(1) });
    }
    transaction.delete(bookingRef);
  });
};
