// src/components/RoomCard.tsx
// Component thẻ hiển thị một phòng học trong lưới 2 cột.
// Bao gồm: ảnh, tên phòng, địa điểm, sức chứa và badge trạng thái.

import React from 'react';
import {
  View,
  Text,
  Image,
  StyleSheet,
  TouchableOpacity,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { Room, RoomCardProps } from '../types/room';
import { useAppTheme } from '../presentation/theme/useAppTheme';

/**
 * Component badge hiển thị trạng thái đặt phòng.
 * - available -> badge xanh lá + icon tick (checkmark)
 * - occupied  -> badge đỏ + icon chấm tròn
 */
const StatusBadge: React.FC<{ status: Room['status'] }> = ({ status }) => {
  const isAvailable = status === 'available';
  const isBooked = status === 'booked';
  const isMaintenance = status === 'maintenance';

  return (
    <View
      style={[
        styles.badge,
        isAvailable
          ? styles.badgeAvailable
          : isMaintenance
            ? styles.badgeMaintenance
            : isBooked
              ? styles.badgeBooked
              : styles.badgeOccupied,
      ]}
    >
      <Ionicons
        name={
          isAvailable
            ? 'checkmark-circle'
            : isMaintenance
              ? 'construct'
              : isBooked
                ? 'calendar'
                : 'ellipse'
        }
        size={12}
        color={
          isAvailable
            ? '#16A34A'
            : isMaintenance
              ? '#B45309'
              : isBooked
                ? '#2563EB'
                : '#DC2626'
        }
      />
      <Text
        style={[
          styles.badgeText,
          isAvailable
            ? styles.badgeTextAvailable
            : isMaintenance
              ? styles.badgeTextMaintenance
              : isBooked
                ? styles.badgeTextBooked
                : styles.badgeTextOccupied,
        ]}
      >
        {isAvailable
          ? 'Available'
          : isMaintenance
            ? 'Maintenance'
            : isBooked
              ? 'My booking'
              : 'Occupied'}
      </Text>
    </View>
  );
};

const RoomCard: React.FC<RoomCardProps> = React.memo(({
  room,
  onPress,
  isLiked = false,
  onToggleLike,
  isMostLiked = false,
}) => {
  const { colors } = useAppTheme();
  return (
    <View
      style={[
        styles.card,
        { backgroundColor: colors.surface, borderColor: colors.border },
      ]}
    >
      <TouchableOpacity
        style={styles.cardPressable}
        activeOpacity={0.8}
        onPress={() => onPress?.(room)}
      >
        <Image
          source={{
            uri:
              room.imageUrl ??
              'https://via.placeholder.com/300x180?text=Room',
          }}
          style={styles.image}
          resizeMode="cover"
        />
        {isMostLiked && (
          <View style={styles.popularBadge}>
            <Ionicons name="sparkles" size={10} color="#92400E" />
            <Text style={styles.popularBadgeText}>Yêu thích nhất</Text>
          </View>
        )}
        <View style={styles.content}>
          <Text style={[styles.name, { color: colors.text }]} numberOfLines={1}>
            {room.name}
          </Text>
          <View style={styles.infoRow}>
            <Ionicons name="location-outline" size={12} color="#7B8494" />
            <Text
              style={[styles.infoText, { color: colors.mutedText }]}
              numberOfLines={1}
            >
              {room.building}
            </Text>
          </View>
          <View style={styles.infoRow}>
            <Ionicons name="people-outline" size={12} color="#7B8494" />
            <Text
              style={[styles.infoText, { color: colors.mutedText }]}
              numberOfLines={1}
            >
              {room.capacity} seats
            </Text>
          </View>
          <StatusBadge status={room.status} />
        </View>
      </TouchableOpacity>
      {onToggleLike && (
        <TouchableOpacity
          style={[
            styles.likeButton,
            { backgroundColor: colors.surface },
          ]}
          onPress={() => onToggleLike(room)}
          accessibilityRole="button"
          accessibilityLabel={isLiked ? 'Bỏ thích phòng' : 'Thích phòng'}
          hitSlop={6}
          accessibilityState={{ selected: isLiked }}
        >
          <Ionicons
            name={isLiked ? 'heart' : 'heart-outline'}
            size={16}
            color={isLiked ? '#EF4444' : colors.secondaryText}
          />
          <Text
            style={[
              styles.likeCount,
              { color: isLiked ? '#EF4444' : colors.secondaryText },
            ]}
          >
            {room.likeCount ?? 0}
          </Text>
        </TouchableOpacity>
      )}
    </View>
  );
});

const styles = StyleSheet.create({
  card: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderRadius: 13,
    marginBottom: 11,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.06,
    shadowRadius: 4,
    elevation: 2,
    borderWidth: 1,
    borderColor: '#EEF0F3',
    overflow: 'hidden',
    marginHorizontal: 5,
    position: 'relative',
  },
  cardPressable: {
    flex: 1,
  },
  image: {
    width: '100%',
    height: 96,
    backgroundColor: '#E5E7EB',
  },
  content: {
    paddingHorizontal: 9,
    paddingTop: 8,
    paddingBottom: 9,
  },
  name: {
    fontSize: 13,
    fontWeight: '700',
    color: '#111827',
    marginBottom: 5,
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 3,
    gap: 4,
  },
  infoText: {
    flex: 1,
    fontSize: 10,
    color: '#6B7280',
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderRadius: 20,
    marginTop: 4,
  },
  badgeAvailable: {
    backgroundColor: '#DCFCE7',
  },
  badgeOccupied: {
    backgroundColor: '#FEE2E2',
  },
  badgeBooked: {
    backgroundColor: '#DBEAFE',
  },
  badgeMaintenance: { backgroundColor: '#FEF3C7' },
  badgeText: {
    fontSize: 9,
    fontWeight: '600',
    marginLeft: 4,
  },
  badgeTextAvailable: {
    color: '#16A34A',
  },
  badgeTextOccupied: {
    color: '#DC2626',
  },
  badgeTextBooked: {
    color: '#2563EB',
  },
  badgeTextMaintenance: { color: '#B45309' },
  likeButton: {
    position: 'absolute',
    top: 8,
    right: 8,
    minWidth: 42,
    height: 32,
    paddingHorizontal: 7,
    borderRadius: 16,
    flexDirection: 'row',
    gap: 4,
    alignItems: 'center',
    justifyContent: 'center',
    opacity: 0.96,
  },
  likeCount: { fontSize: 10, fontWeight: '700' },
  popularBadge: {
    position: 'absolute',
    top: 8,
    left: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 7,
    paddingVertical: 5,
    borderRadius: 12,
    backgroundColor: '#FEF3C7',
  },
  popularBadgeText: { color: '#92400E', fontSize: 9, fontWeight: '700' },
});

export default RoomCard;