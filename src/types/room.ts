// src/types/room.ts
// Định nghĩa các kiểu dữ liệu (Type) cho thực thể Room (phòng học)
// Giúp code an toàn về kiểu dữ liệu (Type-safe) và dễ bảo trì.

/**
 * Trạng thái đặt phòng của một phòng học.
 * - 'available': phòng còn trống, có thể đặt
 * - 'occupied' : phòng đã bị đặt/đang sử dụng
 */
export type RoomStatus = 'available' | 'occupied' | 'booked' | 'maintenance';

export const DEFAULT_ROOM_TIME_SLOTS = [
  '09:00 - 11:00',
  '13:00 - 15:00',
  '15:00 - 17:00',
];

export type FloorPlanLandmarkType = 'door' | 'window' | 'board' | 'screen';

export interface FloorPlanLandmark {
  id: string;
  type: FloorPlanLandmarkType;
  x: number;
  y: number;
  width: number;
  height: number;
  label: string;
  rotation?: number;
}

export interface FloorPlanDesk {
  id: string;
  kind: 'rect' | 'round';
  x: number;
  y: number;
  width: number;
  height: number;
  label: string;
}

export interface FloorPlanSeat {
  id: string;
  x: number;
  y: number;
  rotation: number;
  hasOutlet: boolean;
  location?: string;
}

export interface FloorPlan2D {
  viewBox: '0 0 800 500';
  landmarks: FloorPlanLandmark[];
  desks: FloorPlanDesk[];
  seats: FloorPlanSeat[];
}

/**
 * Interface mô tả một phòng học trong hệ thống.
 */
export interface Room {
  /** Mã định danh duy nhất của phòng */
  id: string;

  /** Tên phòng, ví dụ: "Lab A3-101", "Library Zone B" */
  name: string;

  /** Địa điểm / tòa nhà chứa phòng, ví dụ: "Building A3", "Main Library" */
  building: string;

  /** Sức chứa (số chỗ ngồi), ví dụ: 30, 50 */
  capacity: number;

  /** Trạng thái đặt phòng hiện tại */
  status: RoomStatus;
  /** Optional room details shown on the room detail screen. */
  roomType?: string;
  facilities?: string[];
  description?: string;
  /** Community-wide favorite count stored on the Firestore room document. */
  likeCount?: number;
  /** Revision incremented by booking transactions. */
  bookingRevision?: number;
  /** Number of active bookings in the currently selected time slot. */
  bookingCount?: number;
  /** Booking time ranges configured for this room. */
  timeSlots?: string[];
  /** Optional 2D room layout; generated layouts are used when omitted. */
  floorPlan2D?: FloorPlan2D;

  /**
   * URL ảnh đại diện của phòng (có thể là ảnh remote hoặc placeholder).
   * Optional vì có thể không phải phòng nào cũng có ảnh.
   */
  imageUrl?: string;
}

/**
 * Props cho component RoomCard.
 */
export interface RoomCardProps {
  /** Dữ liệu phòng cần hiển thị */
  room: Room;

  /** Hàm callback khi người dùng bấm vào thẻ phòng (tùy chọn) */
  onPress?: (room: Room) => void;
  isLiked?: boolean;
  onToggleLike?: (room: Room) => void;
  isMostLiked?: boolean;
}