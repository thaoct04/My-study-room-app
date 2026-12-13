import {
  collection,
  collectionGroup,
  deleteDoc,
  doc,
  getDocs,
  increment,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  Timestamp,
  writeBatch,
} from 'firebase/firestore';

import { db } from '../config/firebase';

export interface AdminComment {
  id: string;
  roomId: string;
  userId: string;
  studentName: string;
  content: string;
  tags: string[];
  createdAt: number;
}

export const subscribeToAdminComments = (
  onComments: (comments: AdminComment[]) => void,
  onError: (error: Error) => void,
): (() => void) =>
  onSnapshot(
    query(collectionGroup(db, 'comments'), orderBy('createdAt', 'desc')),
    (snapshot) => {
      try {
        const comments = snapshot.docs.map((commentDoc) => {
          const data = commentDoc.data({ serverTimestamps: 'estimate' });
          const roomId = commentDoc.ref.parent.parent?.id;
          if (
            !roomId ||
            typeof data.userId !== 'string' ||
            typeof data.studentName !== 'string' ||
            typeof data.content !== 'string' ||
            !Array.isArray(data.tags) ||
            !(data.createdAt instanceof Timestamp)
          ) {
            throw new Error(`Comment "${commentDoc.id}" has invalid data.`);
          }
          const tags = data.tags.map((tag: unknown) => {
            if (typeof tag !== 'string') {
              throw new Error(`Comment "${commentDoc.id}" has invalid tags.`);
            }
            return tag;
          });
          return {
            id: commentDoc.id,
            roomId,
            userId: data.userId,
            studentName: data.studentName,
            content: data.content,
            tags,
            createdAt: data.createdAt.toMillis(),
          };
        });
        onComments(comments);
      } catch (error: unknown) {
        onError(
          error instanceof Error ? error : new Error('Invalid comment data.'),
        );
      }
    },
    onError,
  );

export const deleteAdminComment = async (
  roomId: string,
  commentId: string,
): Promise<void> => {
  if (!roomId.trim() || !commentId.trim()) {
    throw new Error('Mã phòng hoặc bình luận không hợp lệ.');
  }
  await deleteDoc(doc(db, 'rooms', roomId, 'comments', commentId));
};

export const deleteRoomComments = async (roomId: string): Promise<void> => {
  const comments = await getDocs(collection(db, 'rooms', roomId, 'comments'));
  for (let offset = 0; offset < comments.docs.length; offset += 400) {
    const batch = writeBatch(db);
    comments.docs
      .slice(offset, offset + 400)
      .forEach((comment) => batch.delete(comment.ref));
    await batch.commit();
  }
};

export const cancelBookingAsAdmin = async (bookingId: string): Promise<void> => {
  const bookingRef = doc(db, 'bookings', bookingId);
  await runTransaction(db, async (transaction) => {
    const bookingSnapshot = await transaction.get(bookingRef);
    if (!bookingSnapshot.exists()) {
      throw new Error('Lượt đặt này không còn tồn tại.');
    }
    const booking = bookingSnapshot.data();
    const roomRef =
      typeof booking.roomId === 'string'
        ? doc(db, 'rooms', booking.roomId)
        : undefined;
    const roomSnapshot = roomRef ? await transaction.get(roomRef) : undefined;
    if (
      booking.status !== 'CONFIRMED' &&
      booking.status !== 'IN_USE' &&
      booking.status !== 'active'
    ) {
      throw new Error('Chỉ có thể hủy lượt đặt đang hoạt động.');
    }
    transaction.delete(bookingRef);
    if (roomRef && roomSnapshot?.exists()) {
      transaction.update(roomRef, { bookingRevision: increment(1) });
    }
  });
};

export const completeBookingAsAdmin = async (bookingId: string): Promise<void> => {
  const bookingRef = doc(db, 'bookings', bookingId);
  await runTransaction(db, async (transaction) => {
    const bookingSnapshot = await transaction.get(bookingRef);
    if (!bookingSnapshot.exists()) {
      throw new Error('Lượt đặt này không còn tồn tại.');
    }
    const booking = bookingSnapshot.data();
    const roomRef =
      typeof booking.roomId === 'string'
        ? doc(db, 'rooms', booking.roomId)
        : undefined;
    const roomSnapshot = roomRef ? await transaction.get(roomRef) : undefined;
    if (
      booking.status !== 'CONFIRMED' &&
      booking.status !== 'IN_USE' &&
      booking.status !== 'active'
    ) {
      throw new Error('Chỉ có thể kết thúc lượt đặt đang hoạt động.');
    }
    const endedAt = new Date();
    transaction.update(bookingRef, {
      status: 'COMPLETED',
      endTime: endedAt.toISOString(),
      endAt: Timestamp.fromDate(endedAt),
      updatedAt: serverTimestamp(),
    });
    if (roomRef && roomSnapshot?.exists()) {
      transaction.update(roomRef, { bookingRevision: increment(1) });
    }
  });
};
