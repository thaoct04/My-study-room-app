import type { Booking } from '../Entities/Booking';

export interface CreateBookingInput {
  room: {
    id: string;
    name: string;
    building: string;
  };
  date: string;
  slot: string;
  userId: string;
  selectedSeats?: string[];
}

export interface BookingRepository {
  create(input: CreateBookingInput): Promise<Booking>;
  findByUserId(userId: string): Promise<Booking[]>;
  getBookedSeats(roomId: string, date: string, slot: string): Promise<string[]>;
  cancelPending(bookingId: string, userId: string): Promise<boolean>;
  getPendingCount(userId: string): Promise<number>;
  syncPendingBookings(): Promise<void>;
}
