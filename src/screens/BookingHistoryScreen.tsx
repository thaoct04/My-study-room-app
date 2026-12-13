import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Booking, useAppState } from '../context/AppStateContext';
import { useAppTheme } from '../presentation/theme/useAppTheme';
import { getBookingTimeRange, getDateKey } from '../services/bookingService';
import { DEFAULT_ROOM_TIME_SLOTS } from '../types/room';
import { showBookingFailure, showBookingSuccess } from '../utils/bookingAlert';

const isPastBooking = (booking: Booking, now: number): boolean =>
  booking.status === 'COMPLETED' ||
  booking.status === 'NO_SHOW' ||
  Date.parse(booking.endTime) <= now;

const formatDate = (date: string): string =>
  new Date(`${date}T00:00:00`).toLocaleDateString('vi-VN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

const BookingHistoryScreen: React.FC = () => {
  const { bookings, rooms, createBooking } = useAppState();
  const { colors } = useAppTheme();
  const [rebookingId, setRebookingId] = useState<string | null>(null);
  const history = useMemo(
    () =>
      bookings
        .filter((booking) => isPastBooking(booking, Date.now()))
        .sort((first, second) =>
          `${second.date} ${second.slot}`.localeCompare(
            `${first.date} ${first.slot}`,
          ),
        ),
    [bookings],
  );

  const rebook = async (booking: Booking) => {
    const room = rooms.find((item) => item.id === booking.roomId);
    if (!room) {
      Alert.alert(
        'Không tìm thấy phòng',
        'Thông tin phòng này hiện không có trong dữ liệu đã lưu trên thiết bị.',
      );
      return;
    }

    const now = new Date();
    const candidateDates = [now, new Date(now.getTime() + 24 * 60 * 60 * 1000)];
    const slots = room.timeSlots ?? DEFAULT_ROOM_TIME_SLOTS;
    const nextBooking = candidateDates
      .map((date) => getDateKey(date))
      .flatMap((date) =>
        slots.map((slot) => ({ date, slot })),
      )
      .find(({ date, slot }) => {
        const { endTime } = getBookingTimeRange(date, slot);
        const alreadyReserved = bookings.some(
          (existing) =>
            existing.roomId === room.id &&
            existing.date === date &&
            existing.slot === slot &&
            (existing.status === 'CONFIRMED' || existing.status === 'IN_USE'),
        );
        return Date.parse(endTime) > Date.now() && !alreadyReserved;
      });

    if (!nextBooking) {
      Alert.alert(
        'Chưa có khung giờ phù hợp',
        'Phòng không có khung giờ trống sắp tới để đặt lại.',
      );
      return;
    }

    setRebookingId(booking.id);
    try {
      const result = await createBooking(
        room,
        nextBooking.date,
        nextBooking.slot,
        booking.selectedSeats ?? [],
      );
      if (result.syncError?.startsWith('CONFLICT:')) {
        showBookingFailure(
          `Đơn đã lưu cục bộ nhưng ${result.syncError.slice('CONFLICT:'.length)}`,
        );
        return;
      }
      showBookingSuccess(
        room.name,
        nextBooking.date,
        nextBooking.slot,
        result.remindersScheduled,
        result.pendingSync,
      );
    } catch (error: unknown) {
      showBookingFailure(
        error instanceof Error ? error.message : 'Không thể đặt lại phòng.',
      );
    } finally {
      setRebookingId(null);
    }
  };

  return (
    <SafeAreaView
      style={[styles.safeArea, { backgroundColor: colors.background }]}
      edges={['bottom']}
    >
      {history.length === 0 ? (
        <View style={styles.empty}>
          <Ionicons name="time-outline" size={38} color="#2563EB" />
          <Text style={[styles.emptyTitle, { color: colors.text }]}>
            Chưa có lịch sử đặt phòng
          </Text>
          <Text style={[styles.emptyText, { color: colors.mutedText }]}>
            Các lượt đặt đã kết thúc sẽ xuất hiện tại đây.
          </Text>
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.list}>
          {history.map((booking) => {
            const room = rooms.find((item) => item.id === booking.roomId);
            return (
              <View
                key={booking.id}
                style={[
                  styles.card,
                  { backgroundColor: colors.surface, borderColor: colors.border },
                ]}
              >
                <View style={styles.bookingHeader}>
                  <View style={styles.bookingIcon}>
                    <Ionicons name="business-outline" size={20} color="#2563EB" />
                  </View>
                  <View style={styles.bookingInfo}>
                    <Text style={[styles.roomName, { color: colors.text }]}>
                      {room?.name ?? booking.roomName}
                    </Text>
                    <Text style={[styles.building, { color: colors.mutedText }]}>
                      {room?.building ?? booking.building}
                    </Text>
                  </View>
                </View>
                <View style={styles.metaRow}>
                  <Ionicons name="calendar-outline" size={15} color={colors.mutedText} />
                  <Text style={[styles.metaText, { color: colors.secondaryText }]}>
                    {formatDate(booking.date)} · {booking.slot}
                  </Text>
                </View>
                <TouchableOpacity
                  style={styles.rebookButton}
                  onPress={() => void rebook(booking)}
                  disabled={rebookingId !== null}
                >
                  {rebookingId === booking.id ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <>
                      <Ionicons name="refresh-outline" size={17} color="#FFFFFF" />
                      <Text style={styles.rebookText}>Đặt lại nhanh</Text>
                    </>
                  )}
                </TouchableOpacity>
              </View>
            );
          })}
        </ScrollView>
      )}
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  list: { padding: 16, gap: 12 },
  card: { padding: 15, borderWidth: 1, borderRadius: 16 },
  bookingHeader: { flexDirection: 'row', alignItems: 'center', gap: 11 },
  bookingIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: '#EFF6FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  bookingInfo: { flex: 1 },
  roomName: { fontSize: 15, fontWeight: '700' },
  building: { marginTop: 3, fontSize: 12 },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 7, marginTop: 14 },
  metaText: { flex: 1, fontSize: 12 },
  rebookButton: {
    minHeight: 42,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    marginTop: 15,
    borderRadius: 11,
    backgroundColor: '#2563EB',
  },
  rebookText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 28 },
  emptyTitle: { marginTop: 12, fontSize: 16, fontWeight: '700' },
  emptyText: { marginTop: 6, fontSize: 13, textAlign: 'center', lineHeight: 19 },
});

export default BookingHistoryScreen;
