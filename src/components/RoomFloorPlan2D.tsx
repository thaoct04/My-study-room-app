import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import Svg, {
  Circle,
  G,
  Path,
  Rect,
  Text as SvgText,
} from 'react-native-svg';

import { getFloorPlanForRoom } from '../data/floorPlan2D';
import type { FloorPlanLandmark, FloorPlanSeat, Room } from '../types/room';
import { useAppTheme } from '../presentation/theme/useAppTheme';

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

interface RoomFloorPlan2DProps {
  room: Room;
  selectedSeatIds?: readonly string[];
  bookedSeatIds?: readonly string[];
  onToggleSeat?: (seatId: string) => void;
  readOnly?: boolean;
}

const landmarkColor = (landmark: FloorPlanLandmark): string => {
  switch (landmark.type) {
    case 'door':
      return '#B7791F';
    case 'window':
      return '#38BDF8';
    case 'board':
      return '#10B981';
    case 'screen':
      return '#8B5CF6';
  }
};

const RoomFloorPlan2D: React.FC<RoomFloorPlan2DProps> = ({
  room,
  selectedSeatIds = [],
  bookedSeatIds = [],
  onToggleSeat,
  readOnly = false,
}) => {
  const { colors } = useAppTheme();
  const plan = useMemo(() => getFloorPlanForRoom(room), [room]);
  const [zoom, setZoom] = useState(1);
  const [focusedSeatId, setFocusedSeatId] = useState<string | null>(null);
  const pulse = useRef(new Animated.Value(0.3)).current;
  const selectedIds = useMemo(() => new Set(selectedSeatIds), [selectedSeatIds]);
  const bookedIds = useMemo(() => new Set(bookedSeatIds), [bookedSeatIds]);
  const focusedSeat = plan.seats.find((seat) => seat.id === focusedSeatId);
  const selectedSeat = plan.seats.find((seat) => selectedIds.has(seat.id));
  const activeSeat = focusedSeat ?? selectedSeat;

  useEffect(() => {
    const animation = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 0.9,
          duration: 750,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: false,
        }),
        Animated.timing(pulse, {
          toValue: 0.3,
          duration: 750,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: false,
        }),
      ]),
    );
    animation.start();
    return () => animation.stop();
  }, [pulse]);

  const selectedDescription = (seat: FloorPlanSeat): string =>
    `${seat.id} · ${seat.location ?? 'Khu vực trung tâm'}${seat.hasOutlet ? ' · Có ổ cắm' : ''}`;
  const handleSeatPress = (seat: FloorPlanSeat, canSelect: boolean): void => {
    setFocusedSeatId(seat.id);
    if (canSelect) onToggleSeat?.(seat.id);
  };

  const zoomScale = Math.min(1.5, Math.max(1, zoom));
  const viewWidth = 800 / zoomScale;
  const viewHeight = 500 / zoomScale;
  const viewOriginX = (800 - viewWidth) / 2;
  const viewOriginY = (500 - viewHeight) / 2;
  const viewBox = `${viewOriginX} ${viewOriginY} ${viewWidth} ${viewHeight}`;

  return (
    <View style={[styles.container, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <View style={styles.heading}>
        <View style={styles.headingCopy}>
          <Text style={[styles.title, { color: colors.text }]}>Sơ đồ chỗ ngồi</Text>
          <Text style={[styles.subtitle, { color: colors.mutedText }]}>
            Chạm ghế để xem vị trí{readOnly ? '' : ' hoặc chọn chỗ'}
          </Text>
        </View>
        <View style={styles.zoomControls}>
          <TouchableOpacity
            accessibilityLabel="Thu nhỏ sơ đồ"
            style={[styles.zoomButton, { borderColor: colors.border }]}
            onPress={() => setZoom((current) => Math.max(1, current - 0.15))}
          >
            <Text style={[styles.zoomLabel, { color: colors.text }]}>−</Text>
          </TouchableOpacity>
          <TouchableOpacity
            accessibilityLabel="Phóng to sơ đồ"
            style={[styles.zoomButton, { borderColor: colors.border }]}
            onPress={() => setZoom((current) => Math.min(1.5, current + 0.15))}
          >
            <Text style={[styles.zoomLabel, { color: colors.text }]}>+</Text>
          </TouchableOpacity>
        </View>
      </View>
      <View style={styles.floorPlanCanvas}>
        <Svg
          viewBox={viewBox}
          preserveAspectRatio="xMidYMid meet"
          style={styles.svg}
        >
        <Rect x="0" y="0" width="800" height="500" fill="#F8FAFC" />
        <Rect x="30" y="30" width="740" height="440" rx="8" fill="#FFFFFF" stroke="#64748B" strokeWidth="5" />
        {plan.landmarks.map((landmark) => (
          <G key={landmark.id}>
            {landmark.type === 'door' ? (
              <>
                <Rect x={landmark.x} y={landmark.y} width={landmark.width} height={landmark.height} fill="#FFFFFF" />
                <Path
                  d={`M ${landmark.x} ${landmark.y + landmark.height} L ${landmark.x} ${landmark.y + 8} Q ${landmark.x + landmark.width} ${landmark.y + 8} ${landmark.x + landmark.width} ${landmark.y + landmark.height}`}
                  fill="none"
                  stroke={landmarkColor(landmark)}
                  strokeWidth="4"
                />
                <Path
                  d={`M ${landmark.x} ${landmark.y + landmark.height} L ${landmark.x + landmark.width - 4} ${landmark.y + landmark.height}`}
                  stroke={landmarkColor(landmark)}
                  strokeWidth="3"
                />
              </>
            ) : (
              <>
                <Rect
                  x={landmark.x}
                  y={landmark.y}
                  width={landmark.width}
                  height={landmark.height}
                  rx={landmark.type === 'board' || landmark.type === 'screen' ? 4 : 2}
                  fill={landmarkColor(landmark)}
                  stroke="#FFFFFF"
                  strokeWidth="2"
                />
                {landmark.type === 'window' && (
                  <Path
                    d={`M ${landmark.x + landmark.width / 2} ${landmark.y} V ${landmark.y + landmark.height}`}
                    stroke="#E0F2FE"
                    strokeWidth="2"
                  />
                )}
              </>
            )}
            {landmark.type !== 'door' && landmark.type !== 'window' && (
              <SvgText
                x={landmark.x + landmark.width / 2}
                y={landmark.y + landmark.height / 2 + 3}
                textAnchor="middle"
                fontSize="10"
                fontWeight="600"
                fill="#FFFFFF"
              >
                {landmark.label}
              </SvgText>
            )}
          </G>
        ))}
        {plan.desks.map((desk) => (
          <G key={desk.id}>
            {desk.kind === 'round' ? (
              <Circle
                cx={desk.x}
                cy={desk.y}
                r={Math.min(desk.width, desk.height) / 2}
                fill="#E2E8F0"
                stroke="#94A3B8"
                strokeWidth="2"
              />
            ) : (
              <Rect
                x={desk.x}
                y={desk.y}
                width={desk.width}
                height={desk.height}
                rx="6"
                fill="#E2E8F0"
                stroke="#94A3B8"
                strokeWidth="2"
              />
            )}
            {desk.label !== '' && (
              <SvgText
                x={desk.x + desk.width / 2}
                y={desk.y + desk.height / 2 + 3}
                textAnchor="middle"
                fontSize="9"
                fill="#475569"
              >
                {desk.label}
              </SvgText>
            )}
          </G>
        ))}
        {plan.seats.map((seat) => {
          const isSelected = selectedIds.has(seat.id);
          const isBooked = bookedIds.has(seat.id) && !isSelected;
          const canSelect = !readOnly && !isBooked && onToggleSeat !== undefined;
          const fill = isBooked ? '#475569' : isSelected ? '#2563EB' : '#FFFFFF';
          const stroke = isBooked ? '#334155' : isSelected ? '#1D4ED8' : '#94A3B8';
          const angle = (seat.rotation * Math.PI) / 180;
          const seatCorners = [
            [-11, -8],
            [11, -8],
            [11, 8],
            [-11, 8],
          ].map(([x, y]) => ({
            x: seat.x + x * Math.cos(angle) - y * Math.sin(angle),
            y: seat.y + x * Math.sin(angle) + y * Math.cos(angle),
          }));
          const seatOutline = `${seatCorners
            .map((point, index) => `${index === 0 ? 'M' : 'L'} ${point.x} ${point.y}`)
            .join(' ')} Z`;
          return (
            <G
              key={seat.id}
            >
              {isSelected && (
                <AnimatedCircle
                  cx={seat.x}
                  cy={seat.y}
                  r="17"
                  fill="none"
                  stroke="#60A5FA"
                  strokeWidth="3"
                  opacity={pulse}
                />
              )}
              <Path
                d={seatOutline}
                fill={fill}
                stroke={stroke}
                strokeWidth={isSelected ? 2 : 1.5}
              />
              <SvgText
                x={seat.x}
                y={seat.y + 3}
                textAnchor="middle"
                fontSize="7"
                fontWeight="700"
                fill={isBooked || isSelected ? '#FFFFFF' : '#334155'}
              >
                {seat.id}
              </SvgText>
              {seat.hasOutlet && (
                <Path
                  d={`M ${seat.x + 6} ${seat.y - 9} L ${seat.x + 2} ${seat.y - 3} L ${seat.x + 5} ${seat.y - 3} L ${seat.x + 3} ${seat.y + 2} L ${seat.x + 9} ${seat.y - 5} L ${seat.x + 6} ${seat.y - 5} Z`}
                  fill={isBooked ? '#FDE68A' : '#F59E0B'}
                />
              )}
              {isSelected && (
                <>
                  <Rect
                    x={seat.x - 31}
                    y={seat.y - 29}
                    width="62"
                    height="15"
                    rx="7"
                    fill="#1D4ED8"
                  />
                  <SvgText
                    x={seat.x}
                    y={seat.y - 19}
                    textAnchor="middle"
                    fontSize="8"
                    fontWeight="700"
                    fill="#FFFFFF"
                  >
                    {seat.id} · Bạn
                  </SvgText>
                </>
              )}
              <Path
                d={`M ${seat.x - 16} ${seat.y - 14} h 32 v 28 h -32 Z`}
                fill="#FFFFFF"
                fillOpacity={0.01}
                onPress={
                  Platform.OS !== 'web'
                    ? () => handleSeatPress(seat, canSelect)
                    : undefined
                }
              />
            </G>
          );
        })}
        </Svg>
        {Platform.OS === 'web' &&
          plan.seats.map((seat) => {
            const isSelected = selectedIds.has(seat.id);
            const isBooked = bookedIds.has(seat.id) && !isSelected;
            const canSelect = !readOnly && !isBooked && onToggleSeat !== undefined;
            return (
              <Pressable
                key={seat.id}
                accessibilityRole="button"
                accessibilityLabel={`Ghế ${seat.id}`}
                style={[
                  styles.seatPressTarget,
                  {
                    left: `${((seat.x - 16 - viewOriginX) / viewWidth) * 100}%`,
                    top: `${((seat.y - 14 - viewOriginY) / viewHeight) * 100}%`,
                    width: `${(32 / viewWidth) * 100}%`,
                    height: `${(28 / viewHeight) * 100}%`,
                  },
                ]}
                onPress={() => handleSeatPress(seat, canSelect)}
              />
            );
          })}
      </View>
      <View style={styles.legend}>
        <LegendDot color="#FFFFFF" borderColor="#94A3B8" label="Trống" />
        <LegendDot color="#2563EB" label="Đang chọn" />
        <LegendDot color="#475569" label="Đã đặt" />
        <Text style={[styles.outletLegend, { color: colors.secondaryText }]}>⚡ Có ổ cắm</Text>
      </View>
      <Text style={[styles.seatHint, { color: colors.secondaryText }]}>
        {activeSeat ? selectedDescription(activeSeat) : 'Chọn một ghế trên sơ đồ để xem thông tin.'}
      </Text>
    </View>
  );
};

const LegendDot: React.FC<{ color: string; label: string; borderColor?: string }> = ({
  color,
  label,
  borderColor = color,
}) => (
  <View style={styles.legendItem}>
    <View style={[styles.legendDot, { backgroundColor: color, borderColor }]} />
    <Text style={styles.legendText}>{label}</Text>
  </View>
);

const styles = StyleSheet.create({
  container: { borderWidth: 1, borderRadius: 16, padding: 12, marginTop: 16 },
  heading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
  headingCopy: { flex: 1 },
  title: { fontSize: 15, fontWeight: '700' },
  subtitle: { fontSize: 11, marginTop: 3 },
  zoomControls: { flexDirection: 'row', gap: 6 },
  zoomButton: { width: 30, height: 30, borderWidth: 1, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  zoomLabel: { fontSize: 19, lineHeight: 22 },
  legend: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, marginTop: 8 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  legendDot: { width: 10, height: 10, borderRadius: 5, borderWidth: 1 },
  legendText: { color: '#475569', fontSize: 10 },
  outletLegend: { fontSize: 10 },
  seatHint: { fontSize: 12, fontWeight: '600', minHeight: 18, marginTop: 8 },
  floorPlanCanvas: { width: '100%', aspectRatio: 1.6, position: 'relative', overflow: 'hidden' },
  svg: { width: '100%', height: '100%' },
  seatPressTarget: { position: 'absolute', backgroundColor: 'transparent' },
});

export default RoomFloorPlan2D;
