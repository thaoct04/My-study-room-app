import React, { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useAppState } from '../context/AppStateContext';
import { useAppTheme } from '../presentation/theme/useAppTheme';
import { getDateKey } from '../services/bookingService';

const startOfWeek = (date: Date): Date => {
  const start = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const offset = (start.getDay() + 6) % 7;
  start.setDate(start.getDate() - offset);
  return start;
};

const addDays = (date: Date, count: number): Date => {
  const result = new Date(date);
  result.setDate(result.getDate() + count);
  return result;
};

const BookingCalendarScreen: React.FC = () => {
  const { bookings } = useAppState();
  const { colors } = useAppTheme();
  const [weekStart, setWeekStart] = useState(() => startOfWeek(new Date()));
  const [selectedDate, setSelectedDate] = useState(getDateKey());
  const days = useMemo(
    () =>
      Array.from({ length: 7 }, (_, index) => {
        const date = addDays(weekStart, index);
        return { date, key: getDateKey(date) };
      }),
    [weekStart],
  );
  const selectedBookings = useMemo(
    () =>
      bookings
        .filter((booking) => booking.date === selectedDate)
        .sort((first, second) => first.startTime.localeCompare(second.startTime)),
    [bookings, selectedDate],
  );
  const weekLabel = `${weekStart.toLocaleDateString('vi-VN', {
    day: 'numeric',
    month: 'short',
  })} – ${addDays(weekStart, 6).toLocaleDateString('vi-VN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })}`;

  const moveWeek = (amount: number) => {
    const nextWeek = addDays(weekStart, amount * 7);
    setWeekStart(nextWeek);
    setSelectedDate(getDateKey(nextWeek));
  };

  return (
    <SafeAreaView
      style={[styles.safeArea, { backgroundColor: colors.background }]}
      edges={['bottom']}
    >
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.weekHeader}>
          <TouchableOpacity
            style={[styles.arrowButton, { borderColor: colors.border }]}
            onPress={() => moveWeek(-1)}
            accessibilityLabel="Tuần trước"
          >
            <Ionicons name="chevron-back" size={19} color={colors.text} />
          </TouchableOpacity>
          <Text style={[styles.weekLabel, { color: colors.text }]}>{weekLabel}</Text>
          <TouchableOpacity
            style={[styles.arrowButton, { borderColor: colors.border }]}
            onPress={() => moveWeek(1)}
            accessibilityLabel="Tuần sau"
          >
            <Ionicons name="chevron-forward" size={19} color={colors.text} />
          </TouchableOpacity>
        </View>

        <View style={styles.dayRow}>
          {days.map(({ date, key }) => {
            const selected = key === selectedDate;
            const count = bookings.filter((booking) => booking.date === key).length;
            return (
              <TouchableOpacity
                key={key}
                style={[
                  styles.dayButton,
                  {
                    backgroundColor: selected ? colors.primary : colors.surface,
                    borderColor: selected ? colors.primary : colors.border,
                  },
                ]}
                onPress={() => setSelectedDate(key)}
              >
                <Text style={[styles.weekday, { color: selected ? '#DBEAFE' : colors.mutedText }]}>
                  {date.toLocaleDateString('vi-VN', { weekday: 'short' })}
                </Text>
                <Text style={[styles.dayNumber, { color: selected ? '#FFFFFF' : colors.text }]}>
                  {date.getDate()}
                </Text>
                <View
                  style={[
                    styles.bookingDot,
                    {
                      backgroundColor:
                        count > 0
                          ? selected
                            ? '#FFFFFF'
                            : '#2563EB'
                          : 'transparent',
                    },
                  ]}
                />
              </TouchableOpacity>
            );
          })}
        </View>

        <Text style={[styles.sectionTitle, { color: colors.text }]}>
          Lịch đặt · {new Date(`${selectedDate}T00:00:00`).toLocaleDateString('vi-VN', {
            weekday: 'long',
            day: 'numeric',
            month: 'long',
          })}
        </Text>
        {selectedBookings.length === 0 ? (
          <View
            style={[
              styles.emptyCard,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <Ionicons name="calendar-clear-outline" size={27} color={colors.mutedText} />
            <Text style={[styles.emptyText, { color: colors.mutedText }]}>
              Không có lịch đặt trong ngày này.
            </Text>
          </View>
        ) : (
          <View style={styles.bookingList}>
            {selectedBookings.map((booking) => (
              <View
                key={booking.id}
                style={[
                  styles.bookingCard,
                  { backgroundColor: colors.surface, borderColor: colors.border },
                ]}
              >
                <View style={styles.timeColumn}>
                  <Text style={[styles.startTime, { color: colors.primary }]}>
                    {new Date(booking.startTime).toLocaleTimeString('vi-VN', {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </Text>
                  <View style={styles.timeline} />
                  <Text style={[styles.endTime, { color: colors.mutedText }]}>
                    {new Date(booking.endTime).toLocaleTimeString('vi-VN', {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </Text>
                </View>
                <View style={styles.bookingDetails}>
                  <Text style={[styles.roomName, { color: colors.text }]}>
                    {booking.roomName}
                  </Text>
                  <Text style={[styles.building, { color: colors.mutedText }]}>
                    {booking.building}
                  </Text>
                  <Text style={[styles.status, { color: colors.secondaryText }]}>
                    {booking.status === 'IN_USE'
                      ? 'Đang sử dụng'
                      : booking.status === 'CONFIRMED'
                        ? 'Đã đặt'
                        : booking.status === 'COMPLETED'
                          ? 'Đã hoàn tất'
                          : 'Không check-in'}
                  </Text>
                </View>
              </View>
            ))}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  content: { padding: 16, paddingBottom: 28 },
  weekHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  arrowButton: {
    width: 36,
    height: 36,
    borderWidth: 1,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  weekLabel: { fontSize: 15, fontWeight: '700' },
  dayRow: { flexDirection: 'row', gap: 6, marginTop: 18 },
  dayButton: {
    flex: 1,
    minHeight: 75,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderRadius: 13,
  },
  weekday: { fontSize: 9, textTransform: 'capitalize' },
  dayNumber: { marginTop: 5, fontSize: 15, fontWeight: '700' },
  bookingDot: { width: 5, height: 5, borderRadius: 3, marginTop: 5 },
  sectionTitle: { marginTop: 25, marginBottom: 12, fontSize: 16, fontWeight: '700' },
  emptyCard: {
    minHeight: 130,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 9,
    borderWidth: 1,
    borderRadius: 15,
    padding: 18,
  },
  emptyText: { fontSize: 13, textAlign: 'center' },
  bookingList: { gap: 10 },
  bookingCard: {
    flexDirection: 'row',
    gap: 13,
    padding: 14,
    borderWidth: 1,
    borderRadius: 15,
  },
  timeColumn: { width: 48, alignItems: 'center' },
  startTime: { fontSize: 12, fontWeight: '700' },
  timeline: { width: 1, height: 16, marginVertical: 3, backgroundColor: '#CBD5E1' },
  endTime: { fontSize: 11 },
  bookingDetails: { flex: 1 },
  roomName: { fontSize: 14, fontWeight: '700' },
  building: { marginTop: 3, fontSize: 12 },
  status: { marginTop: 7, fontSize: 11, fontWeight: '600' },
});

export default BookingCalendarScreen;
