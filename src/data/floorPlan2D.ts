import type { FloorPlan2D, FloorPlanSeat, Room } from '../types/room';

const commonLandmarks: FloorPlan2D['landmarks'] = [
  { id: 'entrance', type: 'door', x: 70, y: 430, width: 70, height: 40, label: 'Cửa ra vào' },
  { id: 'windows', type: 'window', x: 760, y: 115, width: 18, height: 245, label: 'Cửa sổ' },
];

const normalizeSeatCount = (capacity: number): number =>
  Number.isFinite(capacity) && capacity > 0 ? Math.ceil(capacity) : 1;

export const createLabFloorPlan = (capacity = 30): FloorPlan2D => {
  const desks: FloorPlan2D['desks'] = [245, 380, 515].map((x, index) => ({
    id: `computer-row-${index + 1}`,
    kind: 'rect',
    x,
    y: 165,
    width: 96,
    height: 180,
    label: `Dãy máy ${index + 1}`,
  }));
  const seats: FloorPlanSeat[] = [];

  desks.forEach((desk, deskIndex) => {
    for (let row = 0; row < 5; row += 1) {
      const y = desk.y + 18 + row * 36;
      const firstIndex = deskIndex * 10 + row * 2;
      seats.push(
        {
          id: `A${firstIndex + 1}`,
          x: desk.x - 19,
          y,
          rotation: 90,
          hasOutlet: row % 2 === 0,
          location: 'Hướng về bảng',
        },
        {
          id: `A${firstIndex + 2}`,
          x: desk.x + desk.width + 19,
          y,
          rotation: -90,
          hasOutlet: row % 2 === 1,
          location: 'Hướng về bảng',
        },
      );
    }
  });

  return {
    viewBox: '0 0 800 500',
    landmarks: [
      ...commonLandmarks,
      { id: 'whiteboard', type: 'board', x: 275, y: 48, width: 250, height: 24, label: 'Bảng trắng' },
      { id: 'projector', type: 'screen', x: 540, y: 48, width: 110, height: 24, label: 'Màn chiếu' },
    ],
    desks,
    seats: seats.slice(0, Math.max(0, capacity)),
  };
};

export const createLibraryFloorPlan = (capacity = 50): FloorPlan2D => {
  const desks: FloorPlan2D['desks'] = [];
  const seats: FloorPlanSeat[] = [];
  const tableCenters = [
    [180, 160], [385, 160], [565, 160],
    [180, 325], [385, 325], [565, 325],
  ];

  tableCenters.forEach(([x, y], tableIndex) => {
    desks.push({
      id: `group-table-${tableIndex + 1}`,
      kind: 'round',
      x,
      y,
      width: 74,
      height: 74,
      label: `Bàn nhóm ${tableIndex + 1}`,
    });
    for (let index = 0; index < 6; index += 1) {
      const angle = (Math.PI * 2 * index) / 6;
      const seatNumber = tableIndex * 6 + index + 1;
      seats.push({
        id: `B${seatNumber}`,
        x: x + Math.cos(angle) * 55,
        y: y + Math.sin(angle) * 55,
        rotation: (angle * 180) / Math.PI + 90,
        hasOutlet: index === 0 || index === 3,
        location: 'Bàn học nhóm',
      });
    }
  });

  for (let index = 0; index < 14; index += 1) {
    const column = Math.floor(index / 7);
    const row = index % 7;
    const x = 672 + column * 48;
    const y = 105 + row * 52;
    desks.push({
      id: `window-desk-${index + 1}`,
      kind: 'rect',
      x: x - 12,
      y: y - 10,
      width: 24,
      height: 20,
      label: 'Bàn đơn',
    });
    seats.push({
      id: `B${index + 37}`,
      x: x - 23,
      y,
      rotation: 90,
      hasOutlet: index % 2 === 0,
      location: 'Cạnh cửa sổ',
    });
  }

  return {
    viewBox: '0 0 800 500',
    landmarks: [
      ...commonLandmarks,
      { id: 'library-board', type: 'board', x: 300, y: 48, width: 200, height: 24, label: 'Bảng trắng' },
    ],
    desks,
    seats: seats.slice(0, Math.max(0, capacity)),
  };
};

export const createDefaultFloorPlan = (capacity = 12): FloorPlan2D => {
  const seatCount = normalizeSeatCount(capacity);
  const seats: FloorPlanSeat[] = Array.from(
    { length: seatCount },
    (_, index) => {
      const row = Math.floor(index / 10);
      const column = index % 10;
      const tableCenterX = 100 + Math.floor(column / 2) * 145;
      const rowSpacing = Math.min(35, 360 / Math.ceil(seatCount / 10));
      const tableY = 82 + row * rowSpacing;
      return {
        id: `C${index + 1}`,
        x: tableCenterX + (column % 2 === 0 ? -23 : 23),
        y: tableY + rowSpacing * 0.68,
        rotation: column % 2 === 0 ? 90 : -90,
        hasOutlet: column === 0 || column === 9,
        location: column === 9 ? 'Cạnh cửa sổ' : 'Khu vực trung tâm',
      };
    },
  );
  const desks: FloorPlan2D['desks'] = [];
  const rowCount = Math.ceil(seatCount / 10);
  const rowSpacing = Math.min(35, 360 / rowCount);
  for (let row = 0; row < rowCount; row += 1) {
    const seatsInRow = Math.min(10, seats.length - row * 10);
    const tablesInRow = Math.ceil(seatsInRow / 2);
    for (let table = 0; table < tablesInRow; table += 1) {
      const centerX = 100 + table * 145;
      desks.push({
        id: `desk-${row + 1}-${table + 1}`,
        kind: 'rect',
        x: centerX - 54,
        y: 82 + row * rowSpacing,
        width: 108,
        height: Math.min(12, rowSpacing * 0.35),
        label: '',
      });
    }
  }
  return {
    viewBox: '0 0 800 500',
    landmarks: [
      ...commonLandmarks,
      { id: 'main-board', type: 'board', x: 300, y: 48, width: 200, height: 24, label: 'Bảng trắng' },
    ],
    desks,
    seats,
  };
};

export const createFloorPlanForRoom = (room: Pick<Room, 'name' | 'capacity'>): FloorPlan2D => {
  const roomName = room.name.toLowerCase();
  const capacity = normalizeSeatCount(room.capacity);
  if (roomName.includes('lab') && capacity <= 30) return createLabFloorPlan(capacity);
  if (roomName.includes('library') && capacity <= 50) {
    return createLibraryFloorPlan(capacity);
  }
  return createDefaultFloorPlan(capacity);
};

const hasValidSeats = (
  plan: FloorPlan2D | undefined,
  expectedCount: number,
): plan is FloorPlan2D => {
  if (
    !plan ||
    plan.viewBox !== '0 0 800 500' ||
    !Array.isArray(plan.seats) ||
    plan.seats.length < expectedCount
  ) {
    return false;
  }
  const seats = plan.seats.slice(0, expectedCount);
  const seatIds = new Set<string>();
  return seats.every((seat) => {
    if (
      !seat ||
      typeof seat.id !== 'string' ||
      seat.id.trim().length === 0 ||
      !Number.isFinite(seat.x) ||
      !Number.isFinite(seat.y) ||
      !Number.isFinite(seat.rotation) ||
      typeof seat.hasOutlet !== 'boolean' ||
      seat.x < 16 ||
      seat.x > 784 ||
      seat.y < 16 ||
      seat.y > 484 ||
      seatIds.has(seat.id)
    ) {
      return false;
    }
    seatIds.add(seat.id);
    return true;
  });
};

export const getFloorPlanForRoom = (room: Room): FloorPlan2D => {
  const expectedCount = normalizeSeatCount(room.capacity);
  if (hasValidSeats(room.floorPlan2D, expectedCount)) {
    return { ...room.floorPlan2D, seats: room.floorPlan2D.seats.slice(0, expectedCount) };
  }
  return createFloorPlanForRoom({ name: room.name, capacity: expectedCount });
};
