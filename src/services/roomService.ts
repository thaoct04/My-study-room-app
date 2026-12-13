import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  onSnapshot,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';

import { db } from '../config/firebase';
import { MOCK_ROOMS } from '../data/mockData';
import {
  DEFAULT_BOOKING_SLOT,
  getDateKey,
  getRoomSlotBookingCounts,
} from './bookingService';
import {
  DEFAULT_ROOM_TIME_SLOTS,
  FloorPlan2D,
  Room,
  RoomStatus,
} from '../types/room';

const ROOMS_COLLECTION = 'rooms';
const roomsCollection = collection(db, ROOMS_COLLECTION);

const isRoomStatus = (value: unknown): value is RoomStatus =>
  value === 'available' ||
  value === 'occupied' ||
  value === 'booked' ||
  value === 'maintenance';

const normalizeTime = (value: unknown, roomId: string): string => {
  if (typeof value !== 'string') {
    throw new Error(`Room document "${roomId}" has an invalid time slot.`);
  }
  const match = value.trim().match(/^(\d{1,2}):([0-5]\d)$/);
  if (!match || Number(match[1]) > 23) {
    throw new Error(`Room document "${roomId}" has an invalid time slot.`);
  }
  return `${match[1].padStart(2, '0')}:${match[2]}`;
};

const normalizeRoomTimeSlots = (
  value: unknown,
  roomId: string,
): string[] => {
  if (!Array.isArray(value)) {
    throw new Error(`Room document "${roomId}" has invalid timeSlots.`);
  }

  return value.map((slot: unknown) => {
    let startTime: unknown;
    let endTime: unknown;
    if (typeof slot === 'string') {
      const match = slot.match(/^\s*(\d{1,2}:\d{2})\s*-\s*(\d{1,2}:\d{2})\s*$/);
      if (!match) {
        throw new Error(`Room document "${roomId}" has an invalid time slot.`);
      }
      [, startTime, endTime] = match;
    } else if (slot && typeof slot === 'object') {
      const timeSlot = slot as Record<string, unknown>;
      startTime = timeSlot.startTime;
      endTime = timeSlot.endTime;
    } else {
      throw new Error(`Room document "${roomId}" has an invalid time slot.`);
    }

    return `${normalizeTime(startTime, roomId)} - ${normalizeTime(endTime, roomId)}`;
  });
};

const normalizeFloorPlan2D = (
  value: unknown,
  roomId: string,
): FloorPlan2D | undefined => {
  if (value === undefined) return undefined;
  if (!value || typeof value !== 'object') {
    throw new Error(`Room document "${roomId}" has an invalid floorPlan2D.`);
  }
  const plan = value as Record<string, unknown>;
  if (
    plan.viewBox !== '0 0 800 500' ||
    !Array.isArray(plan.landmarks) ||
    !Array.isArray(plan.desks) ||
    !Array.isArray(plan.seats)
  ) {
    throw new Error(`Room document "${roomId}" has an invalid floorPlan2D.`);
  }
  const isPosition = (entry: Record<string, unknown>) =>
    ['x', 'y', 'width', 'height'].every(
      (field) =>
        typeof entry[field] === 'number' &&
        Number.isFinite(entry[field]),
    );
  const landmarks = plan.landmarks.map((value, index) => {
    if (!value || typeof value !== 'object') {
      throw new Error(`Room document "${roomId}" has an invalid floor plan landmark.`);
    }
    const landmark = value as Record<string, unknown>;
    if (
      typeof landmark.id !== 'string' ||
      typeof landmark.label !== 'string' ||
      !['door', 'window', 'board', 'screen'].includes(String(landmark.type)) ||
      !isPosition(landmark) ||
      (landmark.rotation !== undefined && typeof landmark.rotation !== 'number')
    ) {
      throw new Error(`Room document "${roomId}" has an invalid floor plan landmark at ${index}.`);
    }
    return {
      id: landmark.id,
      type: landmark.type as FloorPlan2D['landmarks'][number]['type'],
      x: landmark.x as number,
      y: landmark.y as number,
      width: landmark.width as number,
      height: landmark.height as number,
      label: landmark.label,
      ...(typeof landmark.rotation === 'number'
        ? { rotation: landmark.rotation }
        : {}),
    };
  });
  const desks = plan.desks.map((value, index) => {
    if (!value || typeof value !== 'object') {
      throw new Error(`Room document "${roomId}" has an invalid floor plan desk.`);
    }
    const desk = value as Record<string, unknown>;
    if (
      typeof desk.id !== 'string' ||
      typeof desk.label !== 'string' ||
      !['rect', 'round'].includes(String(desk.kind)) ||
      !isPosition(desk)
    ) {
      throw new Error(`Room document "${roomId}" has an invalid floor plan desk at ${index}.`);
    }
    return {
      id: desk.id,
      kind: desk.kind as FloorPlan2D['desks'][number]['kind'],
      x: desk.x as number,
      y: desk.y as number,
      width: desk.width as number,
      height: desk.height as number,
      label: desk.label,
    };
  });
  const seats = plan.seats.map((value, index) => {
    if (!value || typeof value !== 'object') {
      throw new Error(`Room document "${roomId}" has an invalid floor plan seat.`);
    }
    const seat = value as Record<string, unknown>;
    if (
      typeof seat.id !== 'string' ||
      typeof seat.x !== 'number' ||
      !Number.isFinite(seat.x) ||
      typeof seat.y !== 'number' ||
      !Number.isFinite(seat.y) ||
      typeof seat.rotation !== 'number' ||
      !Number.isFinite(seat.rotation) ||
      typeof seat.hasOutlet !== 'boolean' ||
      (seat.location !== undefined && typeof seat.location !== 'string')
    ) {
      throw new Error(`Room document "${roomId}" has an invalid floor plan seat at ${index}.`);
    }
    return {
      id: seat.id,
      x: seat.x,
      y: seat.y,
      rotation: seat.rotation,
      hasOutlet: seat.hasOutlet,
      ...(typeof seat.location === 'string' ? { location: seat.location } : {}),
    };
  });
  return {
    viewBox: '0 0 800 500',
    landmarks,
    desks,
    seats,
  };
};

const toRoom = (id: string, data: Record<string, unknown>): Room => {
  if (
    typeof data.name !== 'string' ||
    typeof data.building !== 'string' ||
    typeof data.capacity !== 'number' ||
    !Number.isFinite(data.capacity) ||
    data.capacity < 1 ||
    !isRoomStatus(data.status) ||
    (data.imageUrl !== undefined && typeof data.imageUrl !== 'string')
  ) {
    throw new Error(`Room document "${id}" has invalid data.`);
  }

  const floorPlan2D = normalizeFloorPlan2D(data.floorPlan2D, id);
  return {
    id,
    name: data.name,
    building: data.building,
    capacity: data.capacity,
    status: data.status,
    ...(typeof data.roomType === 'string' && data.roomType.trim()
      ? { roomType: data.roomType }
      : {}),
    ...(Array.isArray(data.facilities)
      ? {
          facilities: data.facilities.filter(
            (facility): facility is string =>
              typeof facility === 'string' && facility.trim().length > 0,
          ),
        }
      : {}),
    ...(typeof data.description === 'string'
      ? { description: data.description }
      : {}),
    likeCount:
      typeof data.likeCount === 'number' &&
      Number.isSafeInteger(data.likeCount) &&
      data.likeCount >= 0
        ? data.likeCount
        : 0,
    ...(typeof data.bookingRevision === 'number' &&
    Number.isFinite(data.bookingRevision)
      ? { bookingRevision: data.bookingRevision }
      : {}),
    timeSlots:
      data.timeSlots === undefined
        ? [...DEFAULT_ROOM_TIME_SLOTS]
        : normalizeRoomTimeSlots(data.timeSlots, id),
    ...(floorPlan2D ? { floorPlan2D } : {}),
    ...(typeof data.imageUrl === 'string' ? { imageUrl: data.imageUrl } : {}),
  };
};

export const getRooms = async (
  date = getDateKey(),
  slot = DEFAULT_BOOKING_SLOT,
): Promise<Room[]> => {
  const [snapshot, bookingCounts] = await Promise.all([
    getDocs(roomsCollection),
    getRoomSlotBookingCounts(date, slot),
  ]);
  return snapshot.docs.map((roomDoc) => {
    const room = toRoom(roomDoc.id, roomDoc.data());
    const bookingCount = bookingCounts[room.id] ?? 0;
    return {
      ...room,
      bookingCount,
      status:
        room.status === 'maintenance'
          ? 'maintenance'
          : bookingCount >= room.capacity
            ? 'occupied'
            : 'available',
    };
  });
};

export const subscribeToRoomInventory = (
  onRooms: (rooms: Room[]) => void,
  onError: (error: Error) => void,
): (() => void) =>
  onSnapshot(
    roomsCollection,
    (snapshot) => {
      try {
        onRooms(
          snapshot.docs.map((roomDoc) => toRoom(roomDoc.id, roomDoc.data())),
        );
      } catch (error: unknown) {
        onError(
          error instanceof Error ? error : new Error('Invalid room data.'),
        );
      }
    },
    onError,
  );

export const addRoom = async (room: Omit<Room, 'id'>): Promise<Room> => {
  const { bookingCount: _bookingCount, ...roomData } = room;
  const roomRef = await addDoc(roomsCollection, roomData);
  return { ...room, id: roomRef.id };
};

export const updateRoom = async (
  roomId: string,
  changes: Partial<Omit<Room, 'id'>>,
): Promise<void> => {
  if (Object.keys(changes).length === 0) return;
  if (
    changes.capacity !== undefined &&
    (!Number.isFinite(changes.capacity) || changes.capacity < 1)
  ) {
    throw new Error('Room capacity must be a positive number.');
  }
  const { bookingCount: _bookingCount, ...roomChanges } = changes;
  if (Object.keys(roomChanges).length === 0) return;
  await updateDoc(doc(db, ROOMS_COLLECTION, roomId), roomChanges);
};

export const deleteRoom = async (roomId: string): Promise<void> => {
  await deleteDoc(doc(db, ROOMS_COLLECTION, roomId));
};

export const seedRoomsIfEmpty = async (): Promise<boolean> => {
  const snapshot = await getDocs(roomsCollection);
  if (!snapshot.empty) return false;

  const batch = writeBatch(db);
  MOCK_ROOMS.forEach(({ id, ...room }) => {
    batch.set(doc(db, ROOMS_COLLECTION, id), room);
  });
  await batch.commit();
  return true;
};
