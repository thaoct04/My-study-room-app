import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useAppState } from '../context/AppStateContext';
import type { Booking } from '../context/AppStateContext';
import {
  cancelBookingAsAdmin,
  completeBookingAsAdmin,
  deleteAdminComment,
  deleteRoomComments,
  subscribeToAdminComments,
} from '../services/adminService';
import type { AdminComment } from '../services/adminService';
import {
  getBookingTimeRange,
  subscribeToAllBookings,
} from '../services/bookingService';
import { subscribeToRoomInventory } from '../services/roomService';
import type { Room } from '../types/room';
import { useAppTheme } from '../presentation/theme/useAppTheme';

type RoomDraft = {
  name: string;
  building: string;
  capacity: string;
  status: 'available' | 'maintenance';
  roomType: string;
  facilities: string;
  description: string;
  imageUrl: string;
  timeSlots: string;
};

const EMPTY_ROOM_DRAFT: RoomDraft = {
  name: '',
  building: '',
  capacity: '1',
  status: 'available',
  roomType: 'Phòng học',
  facilities: 'Wi-Fi, Ổ cắm, Bảng trắng, Máy chiếu',
  description: '',
  imageUrl: '',
  timeSlots: '09:00 - 11:00, 13:00 - 15:00, 15:00 - 17:00',
};

const formatDate = (timestamp: number): string =>
  new Date(timestamp).toLocaleString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });

const AdminDashboardScreen: React.FC = () => {
  const {
    userRole,
    roleLoading,
    addRoom,
    updateRoom,
    deleteRoom,
    refreshRooms,
    availabilityDate,
    availabilitySlot,
  } = useAppState();
  const { colors } = useAppTheme();
  const [rooms, setRooms] = useState<Room[]>([]);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [comments, setComments] = useState<AdminComment[]>([]);
  const [dashboardError, setDashboardError] = useState<string | null>(null);
  const [editingRoom, setEditingRoom] = useState<Room | null>(null);
  const [roomDialogVisible, setRoomDialogVisible] = useState(false);
  const [roomDraft, setRoomDraft] = useState<RoomDraft>(EMPTY_ROOM_DRAFT);
  const [roomSaving, setRoomSaving] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const authorized = Platform.OS === 'web' && userRole === 'admin';
  const inUseBookings = useMemo(
    () =>
      bookings.filter(
        (booking) =>
          booking.status === 'IN_USE' &&
          Date.parse(booking.endTime) > Date.now(),
      ),
    [bookings],
  );
  const activeRoomIds = useMemo(() => {
    const counts = new Map<string, number>();
    inUseBookings.forEach((booking) => {
      counts.set(booking.roomId, (counts.get(booking.roomId) ?? 0) + 1);
    });
    return counts;
  }, [inUseBookings]);
  const sortedBookings = useMemo(
    () =>
      [...bookings].sort(
        (first, second) =>
          Date.parse(second.startTime) - Date.parse(first.startTime),
      ),
    [bookings],
  );

  useEffect(() => {
    if (!authorized) return undefined;
    const onError = (error: Error) => setDashboardError(error.message);
    const unsubscribers = [
      subscribeToRoomInventory(setRooms, onError),
      subscribeToAllBookings(setBookings, onError),
      subscribeToAdminComments(setComments, onError),
    ];
    return () => unsubscribers.forEach((unsubscribe) => unsubscribe());
  }, [authorized]);

  const getRoomStatus = (room: Room): Room['status'] => {
    if (room.status === 'maintenance') return 'maintenance';
    return (activeRoomIds.get(room.id) ?? 0) > 0
      ? 'occupied'
      : 'available';
  };

  const openNewRoom = () => {
    setEditingRoom(null);
    setRoomDraft(EMPTY_ROOM_DRAFT);
    setRoomDialogVisible(true);
    setDashboardError(null);
  };

  const openEditRoom = (room: Room) => {
    setEditingRoom(room);
    setRoomDialogVisible(true);
    setRoomDraft({
      name: room.name,
      building: room.building,
      capacity: String(room.capacity),
      status: room.status === 'maintenance' ? 'maintenance' : 'available',
      roomType: room.roomType ?? 'Phòng học',
      facilities: (room.facilities ?? []).join(', '),
      description: room.description ?? '',
      imageUrl: room.imageUrl ?? '',
      timeSlots: (room.timeSlots ?? []).join(', '),
    });
    setDashboardError(null);
  };

  const saveRoom = async () => {
    const capacity = Number(roomDraft.capacity);
    if (
      !roomDraft.name.trim() ||
      !roomDraft.building.trim() ||
      !Number.isSafeInteger(capacity) ||
      capacity < 1
    ) {
      setDashboardError('Vui lòng nhập tên, tòa nhà và sức chứa hợp lệ.');
      return;
    }
    const timeSlots = roomDraft.timeSlots
      .split(',')
      .map((slot) => slot.trim())
      .filter(Boolean);
    try {
      timeSlots.forEach((slot) => getBookingTimeRange('2026-01-01', slot));
    } catch (error: unknown) {
      setDashboardError(
        error instanceof Error ? error.message : 'Khung giờ phòng không hợp lệ.',
      );
      return;
    }

    const changes: Omit<Room, 'id' | 'bookingCount'> = {
      name: roomDraft.name.trim(),
      building: roomDraft.building.trim(),
      capacity,
      status: roomDraft.status,
      roomType: roomDraft.roomType.trim() || 'Phòng học',
      facilities: roomDraft.facilities
        .split(',')
        .map((facility) => facility.trim())
        .filter(Boolean),
      description: roomDraft.description.trim(),
      imageUrl: roomDraft.imageUrl.trim(),
      timeSlots,
      likeCount: editingRoom?.likeCount ?? 0,
      bookingRevision: editingRoom?.bookingRevision ?? 0,
    };

    setRoomSaving(true);
    setDashboardError(null);
    try {
      if (editingRoom) await updateRoom(editingRoom.id, changes);
      else await addRoom(changes);
      setRoomDialogVisible(false);
    } catch (error: unknown) {
      setDashboardError(
        error instanceof Error ? error.message : 'Không thể lưu thông tin phòng.',
      );
    } finally {
      setRoomSaving(false);
    }
  };

  const toggleMaintenance = async (room: Room) => {
    const nextStatus =
      room.status === 'maintenance' ? 'available' : 'maintenance';
    setBusyAction(`room:${room.id}`);
    setDashboardError(null);
    try {
      await updateRoom(room.id, { status: nextStatus });
    } catch (error: unknown) {
      setDashboardError(
        error instanceof Error ? error.message : 'Không thể cập nhật trạng thái phòng.',
      );
    } finally {
      setBusyAction(null);
    }
  };

  const removeRoom = async (room: Room) => {
    if (
      bookings.some(
        (booking) =>
          booking.roomId === room.id &&
          (booking.status === 'CONFIRMED' || booking.status === 'IN_USE'),
      )
    ) {
      setDashboardError(
        'Không thể xóa phòng còn lượt đặt đang hoạt động. Hãy hủy hoặc kết thúc lượt đặt trước.',
      );
      return;
    }
    if (!window.confirm(`Xóa phòng "${room.name}"?`)) return;
    setBusyAction(`room:${room.id}`);
    setDashboardError(null);
    try {
      await deleteRoomComments(room.id);
      await deleteRoom(room.id);
    } catch (error: unknown) {
      setDashboardError(
        error instanceof Error ? error.message : 'Không thể xóa phòng.',
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleBookingAction = async (
    booking: Booking,
    action: 'cancel' | 'complete',
  ) => {
    const actionId = `${action}:${booking.id}`;
    setBusyAction(actionId);
    setDashboardError(null);
    try {
      if (action === 'cancel') await cancelBookingAsAdmin(booking.id);
      else await completeBookingAsAdmin(booking.id);
      await refreshRooms(availabilityDate, availabilitySlot);
    } catch (error: unknown) {
      setDashboardError(
        error instanceof Error ? error.message : 'Không thể cập nhật lượt đặt.',
      );
    } finally {
      setBusyAction(null);
    }
  };

  const removeComment = async (comment: AdminComment) => {
    if (!window.confirm('Xóa bình luận này?')) return;
    setBusyAction(`comment:${comment.id}`);
    setDashboardError(null);
    try {
      await deleteAdminComment(comment.roomId, comment.id);
    } catch (error: unknown) {
      setDashboardError(
        error instanceof Error ? error.message : 'Không thể xóa bình luận.',
      );
    } finally {
      setBusyAction(null);
    }
  };

  if (Platform.OS !== 'web') {
    return (
      <SafeAreaView style={styles.accessDenied}>
        <Text>Trang quản trị chỉ có trên trình duyệt máy tính.</Text>
      </SafeAreaView>
    );
  }
  if (roleLoading) {
    return (
      <SafeAreaView style={styles.accessDenied}>
        <ActivityIndicator color="#2563EB" />
      </SafeAreaView>
    );
  }
  if (userRole !== 'admin') {
    return (
      <SafeAreaView style={styles.accessDenied}>
        <Ionicons name="lock-closed-outline" size={30} color="#B91C1C" />
        <Text style={styles.accessDeniedText}>Bạn không có quyền truy cập Admin.</Text>
      </SafeAreaView>
    );
  }

  const availableCount = rooms.filter((room) => getRoomStatus(room) === 'available').length;
  const occupiedCount = rooms.length - availableCount;

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.background }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.pageHeader}>
          <View>
            <Text style={[styles.pageTitle, { color: colors.text }]}>
              Admin Dashboard
            </Text>
            <Text style={[styles.pageSubtitle, { color: colors.mutedText }]}>
              Quản trị phòng học, lượt đặt và bình luận
            </Text>
          </View>
          <View style={styles.adminBadge}>
            <Ionicons name="shield-checkmark" size={15} color="#1D4ED8" />
            <Text style={styles.adminBadgeText}>Admin</Text>
          </View>
        </View>

        <View style={styles.statsGrid}>
          <StatCard label="Tổng số phòng" value={rooms.length} icon="business-outline" />
          <StatCard label="Available" value={availableCount} icon="checkmark-circle-outline" />
          <StatCard label="Occupied / Maintenance" value={occupiedCount} icon="construct-outline" />
          <StatCard label="Tổng lượt đặt" value={bookings.length} icon="calendar-outline" />
        </View>

        {dashboardError && (
          <View style={styles.errorBanner}>
            <Ionicons name="alert-circle-outline" size={18} color="#B91C1C" />
            <Text style={styles.errorText}>{dashboardError}</Text>
            <TouchableOpacity onPress={() => setDashboardError(null)}>
              <Ionicons name="close" size={18} color="#B91C1C" />
            </TouchableOpacity>
          </View>
        )}

        <Panel
          title="Quản lý phòng"
          subtitle={`${rooms.length} phòng`}
          colors={colors}
          action={
            <TouchableOpacity style={styles.primaryButton} onPress={openNewRoom}>
              <Ionicons name="add" size={18} color="#FFFFFF" />
              <Text style={styles.primaryButtonText}>Thêm phòng</Text>
            </TouchableOpacity>
          }
        >
          {rooms.map((room) => {
            const status = getRoomStatus(room);
            return (
              <View
                key={room.id}
                style={[styles.listRow, { borderBottomColor: colors.border }]}
              >
                <View style={styles.roomIcon}>
                  <Ionicons name="business-outline" size={19} color="#2563EB" />
                </View>
                <View style={styles.rowCopy}>
                  <Text style={[styles.rowTitle, { color: colors.text }]}>
                    {room.name}
                  </Text>
                  <Text style={[styles.rowSubtitle, { color: colors.mutedText }]}>
                    {room.building} · {room.capacity} chỗ
                  </Text>
                </View>
                <StatusPill status={status} />
                <View style={styles.rowActions}>
                  <ActionIcon
                    label="Đổi trạng thái bảo trì"
                    icon={status === 'maintenance' ? 'checkmark-circle-outline' : 'construct-outline'}
                    onPress={() => void toggleMaintenance(room)}
                    disabled={busyAction === `room:${room.id}`}
                  />
                  <ActionIcon
                    label="Sửa phòng"
                    icon="create-outline"
                    onPress={() => openEditRoom(room)}
                  />
                  <ActionIcon
                    label="Xóa phòng"
                    icon="trash-outline"
                    destructive
                    onPress={() => void removeRoom(room)}
                    disabled={busyAction === `room:${room.id}`}
                  />
                </View>
              </View>
            );
          })}
          {rooms.length === 0 && (
            <EmptyMessage text="Chưa có phòng nào được cấu hình." />
          )}
        </Panel>

        <Panel
          title="Quản lý đặt phòng"
          subtitle={`${bookings.length} lượt đặt`}
          colors={colors}
        >
          {sortedBookings.map((booking) => {
            const active =
              booking.status === 'CONFIRMED' || booking.status === 'IN_USE';
            return (
              <View
                key={booking.id}
                style={[styles.listRow, { borderBottomColor: colors.border }]}
              >
                <View style={styles.rowCopy}>
                  <Text style={[styles.rowTitle, { color: colors.text }]}>
                    {booking.roomName}
                  </Text>
                  <Text style={[styles.rowSubtitle, { color: colors.mutedText }]}>
                    {booking.date} · {booking.slot} · SV {booking.userId.slice(0, 10)}
                  </Text>
                </View>
                <Text
                  style={[
                    styles.bookingStatus,
                    { color: booking.status === 'IN_USE' ? '#B45309' : '#475569' },
                  ]}
                >
                  {booking.status}
                </Text>
                {active && (
                  <View style={styles.rowActions}>
                    <ActionIcon
                      label="Kết thúc lượt đặt"
                      icon="checkmark-done-outline"
                      onPress={() => void handleBookingAction(booking, 'complete')}
                      disabled={busyAction === `complete:${booking.id}`}
                    />
                    <ActionIcon
                      label="Hủy lượt đặt"
                      icon="close-circle-outline"
                      destructive
                      onPress={() => void handleBookingAction(booking, 'cancel')}
                      disabled={busyAction === `cancel:${booking.id}`}
                    />
                  </View>
                )}
              </View>
            );
          })}
          {bookings.length === 0 && <EmptyMessage text="Chưa có lượt đặt nào." />}
        </Panel>

        <Panel
          title="Bình luận phòng"
          subtitle={`${comments.length} bình luận`}
          colors={colors}
        >
          {comments.map((comment) => (
            <View
              key={`${comment.roomId}:${comment.id}`}
              style={[styles.listRow, { borderBottomColor: colors.border }]}
            >
              <View style={styles.rowCopy}>
                <Text style={[styles.rowTitle, { color: colors.text }]}>
                  {comment.studentName} · Phòng {comment.roomId}
                </Text>
                <Text style={[styles.commentBody, { color: colors.secondaryText }]}>
                  {comment.tags.length > 0 ? `[${comment.tags.join(', ')}] ` : ''}
                  {comment.content}
                </Text>
                <Text style={[styles.rowSubtitle, { color: colors.mutedText }]}>
                  {formatDate(comment.createdAt)} · {comment.userId.slice(0, 10)}
                </Text>
              </View>
              <ActionIcon
                label="Xóa bình luận"
                icon="trash-outline"
                destructive
                onPress={() => void removeComment(comment)}
                disabled={busyAction === `comment:${comment.id}`}
              />
            </View>
          ))}
          {comments.length === 0 && <EmptyMessage text="Chưa có bình luận." />}
        </Panel>
      </ScrollView>

      <Modal
        visible={roomDialogVisible}
        animationType="fade"
        transparent
        onRequestClose={() => {
          if (!roomSaving) setRoomDialogVisible(false);
        }}
      >
        <View style={styles.modalBackdrop}>
          <View style={[styles.roomDialog, { backgroundColor: colors.surface }]}>
            <View style={styles.dialogHeader}>
              <Text style={[styles.dialogTitle, { color: colors.text }]}>
                {editingRoom ? 'Sửa thông tin phòng' : 'Thêm phòng mới'}
              </Text>
              <TouchableOpacity
                onPress={() => setRoomDialogVisible(false)}
                disabled={roomSaving}
              >
                <Ionicons name="close" size={23} color={colors.mutedText} />
              </TouchableOpacity>
            </View>
            <ScrollView contentContainerStyle={styles.formGrid}>
              <FormField
                label="Tên phòng"
                value={roomDraft.name}
                onChangeText={(name) => setRoomDraft((current) => ({ ...current, name }))}
                colors={colors}
              />
              <FormField
                label="Tòa nhà"
                value={roomDraft.building}
                onChangeText={(building) => setRoomDraft((current) => ({ ...current, building }))}
                colors={colors}
              />
              <FormField
                label="Sức chứa"
                value={roomDraft.capacity}
                onChangeText={(capacity) => setRoomDraft((current) => ({ ...current, capacity }))}
                colors={colors}
                keyboardType="number-pad"
              />
              <FormField
                label="Loại phòng"
                value={roomDraft.roomType}
                onChangeText={(roomType) => setRoomDraft((current) => ({ ...current, roomType }))}
                colors={colors}
              />
              <Text style={[styles.formLabel, { color: colors.secondaryText }]}>
                Trạng thái vận hành
              </Text>
              <View style={styles.statusChoices}>
                {([
                  ['available', 'Sẵn sàng'],
                  ['maintenance', 'Bảo trì'],
                ] as const).map(([status, label]) => (
                  <TouchableOpacity
                    key={status}
                    style={[
                      styles.statusChoice,
                      { borderColor: roomDraft.status === status ? '#2563EB' : colors.border },
                      roomDraft.status === status && styles.statusChoiceSelected,
                    ]}
                    onPress={() => setRoomDraft((current) => ({ ...current, status }))}
                  >
                    <Text
                      style={[
                        styles.statusChoiceText,
                        { color: roomDraft.status === status ? '#1D4ED8' : colors.secondaryText },
                      ]}
                    >
                      {label}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
              <FormField
                label="Tiện ích (phân cách bằng dấu phẩy)"
                value={roomDraft.facilities}
                onChangeText={(facilities) => setRoomDraft((current) => ({ ...current, facilities }))}
                colors={colors}
              />
              <FormField
                label="Khung giờ (phân cách bằng dấu phẩy)"
                value={roomDraft.timeSlots}
                onChangeText={(timeSlots) => setRoomDraft((current) => ({ ...current, timeSlots }))}
                colors={colors}
              />
              <FormField
                label="URL ảnh"
                value={roomDraft.imageUrl}
                onChangeText={(imageUrl) => setRoomDraft((current) => ({ ...current, imageUrl }))}
                colors={colors}
              />
              <FormField
                label="Mô tả"
                value={roomDraft.description}
                onChangeText={(description) => setRoomDraft((current) => ({ ...current, description }))}
                colors={colors}
                multiline
              />
              <View style={styles.dialogActions}>
                <TouchableOpacity
                  style={styles.secondaryButton}
                  onPress={() => setRoomDialogVisible(false)}
                  disabled={roomSaving}
                >
                  <Text style={[styles.secondaryButtonText, { color: colors.secondaryText }]}>
                    Đóng
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.primaryButton}
                  onPress={() => void saveRoom()}
                  disabled={roomSaving}
                >
                  {roomSaving ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <Ionicons name="save-outline" size={17} color="#FFFFFF" />
                  )}
                  <Text style={styles.primaryButtonText}>Lưu phòng</Text>
                </TouchableOpacity>
              </View>
              {dashboardError && (
                <Text style={styles.formError}>{dashboardError}</Text>
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
};

const Panel: React.FC<{
  title: string;
  subtitle: string;
  colors: ReturnType<typeof useAppTheme>['colors'];
  action?: React.ReactNode;
  children: React.ReactNode;
}> = ({ title, subtitle, colors, action, children }) => (
  <View
    style={[
      styles.panel,
      { backgroundColor: colors.surface, borderColor: colors.border },
    ]}
  >
    <View style={styles.panelHeader}>
      <View>
        <Text style={[styles.panelTitle, { color: colors.text }]}>{title}</Text>
        <Text style={[styles.panelSubtitle, { color: colors.mutedText }]}>
          {subtitle}
        </Text>
      </View>
      {action}
    </View>
    {children}
  </View>
);

const StatCard: React.FC<{
  label: string;
  value: number;
  icon: keyof typeof Ionicons.glyphMap;
}> = ({ label, value, icon }) => (
  <View style={styles.statCard}>
    <View style={styles.statIcon}>
      <Ionicons name={icon} size={19} color="#2563EB" />
    </View>
    <Text style={styles.statValue}>{value}</Text>
    <Text style={styles.statLabel}>{label}</Text>
  </View>
);

const StatusPill: React.FC<{ status: Room['status'] }> = ({ status }) => {
  const palette =
    status === 'available'
      ? { background: '#DCFCE7', text: '#15803D', label: 'Available' }
      : status === 'maintenance'
        ? { background: '#FEF3C7', text: '#92400E', label: 'Maintenance' }
        : { background: '#FEE2E2', text: '#B91C1C', label: 'Occupied' };
  return (
    <View style={[styles.statusPill, { backgroundColor: palette.background }]}>
      <Text style={[styles.statusPillText, { color: palette.text }]}>
        {palette.label}
      </Text>
    </View>
  );
};

const ActionIcon: React.FC<{
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  onPress: () => void;
  disabled?: boolean;
  destructive?: boolean;
}> = ({ label, icon, onPress, disabled = false, destructive = false }) => (
  <TouchableOpacity
    style={[styles.actionIcon, disabled && styles.actionDisabled]}
    onPress={onPress}
    disabled={disabled}
    accessibilityLabel={label}
  >
    <Ionicons
      name={icon}
      size={18}
      color={destructive ? '#DC2626' : '#475569'}
    />
  </TouchableOpacity>
);

const FormField: React.FC<{
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  colors: ReturnType<typeof useAppTheme>['colors'];
  keyboardType?: 'default' | 'number-pad';
  multiline?: boolean;
}> = ({ label, value, onChangeText, colors, keyboardType = 'default', multiline }) => (
  <View style={styles.formField}>
    <Text style={[styles.formLabel, { color: colors.secondaryText }]}>{label}</Text>
    <TextInput
      value={value}
      onChangeText={onChangeText}
      keyboardType={keyboardType}
      multiline={multiline}
      textAlignVertical={multiline ? 'top' : 'center'}
      style={[
        styles.formInput,
        multiline && styles.formInputMultiline,
        {
          color: colors.text,
          borderColor: colors.border,
          backgroundColor: colors.background,
        },
      ]}
    />
  </View>
);

const EmptyMessage: React.FC<{ text: string }> = ({ text }) => (
  <Text style={styles.emptyMessage}>{text}</Text>
);

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  content: {
    width: '100%',
    maxWidth: 1320,
    alignSelf: 'center',
    paddingHorizontal: 28,
    paddingVertical: 24,
    gap: 18,
  },
  pageHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  pageTitle: { fontSize: 28, fontWeight: '800' },
  pageSubtitle: { fontSize: 13, marginTop: 5 },
  adminBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 18,
    backgroundColor: '#DBEAFE',
  },
  adminBadgeText: { color: '#1D4ED8', fontSize: 12, fontWeight: '700' },
  statsGrid: { flexDirection: 'row', gap: 14 },
  statCard: {
    flex: 1,
    minHeight: 118,
    justifyContent: 'center',
    padding: 16,
    borderRadius: 16,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  statIcon: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 11,
    backgroundColor: '#EFF6FF',
  },
  statValue: { color: '#111827', fontSize: 25, fontWeight: '800', marginTop: 9 },
  statLabel: { color: '#64748B', fontSize: 12, marginTop: 2 },
  panel: { paddingHorizontal: 18, paddingTop: 16, borderWidth: 1, borderRadius: 16 },
  panelHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  panelTitle: { fontSize: 17, fontWeight: '700' },
  panelSubtitle: { fontSize: 12, marginTop: 4 },
  listRow: {
    minHeight: 66,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingVertical: 9,
  },
  roomIcon: {
    width: 38,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 11,
    backgroundColor: '#EFF6FF',
  },
  rowCopy: { flex: 1, minWidth: 100 },
  rowTitle: { fontSize: 13, fontWeight: '700' },
  rowSubtitle: { fontSize: 11, marginTop: 4 },
  rowActions: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  actionIcon: {
    width: 34,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 9,
    backgroundColor: '#F8FAFC',
  },
  actionDisabled: { opacity: 0.4 },
  statusPill: { borderRadius: 12, paddingHorizontal: 9, paddingVertical: 6 },
  statusPillText: { fontSize: 10, fontWeight: '700' },
  bookingStatus: { fontSize: 10, fontWeight: '700' },
  commentBody: { fontSize: 12, lineHeight: 18, marginTop: 5 },
  primaryButton: {
    minHeight: 38,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingHorizontal: 12,
    borderRadius: 9,
    backgroundColor: '#2563EB',
  },
  primaryButtonText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    padding: 12,
    borderRadius: 11,
    backgroundColor: '#FEF2F2',
  },
  errorText: { flex: 1, color: '#991B1B', fontSize: 12 },
  emptyMessage: { color: '#64748B', fontSize: 13, paddingVertical: 17 },
  accessDenied: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    padding: 24,
    backgroundColor: '#F8FAFC',
  },
  accessDeniedText: { color: '#991B1B', fontWeight: '700' },
  modalBackdrop: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    backgroundColor: '#0F172A88',
  },
  roomDialog: {
    width: '100%',
    maxWidth: 720,
    maxHeight: '90%',
    padding: 22,
    borderRadius: 18,
  },
  dialogHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  dialogTitle: { fontSize: 20, fontWeight: '800' },
  formGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, paddingBottom: 10 },
  formField: { width: '48%', minWidth: 220 },
  formLabel: { fontSize: 12, fontWeight: '600', marginBottom: 6 },
  formError: { width: '100%', color: '#B91C1C', fontSize: 12 },
  formInput: {
    minHeight: 42,
    borderWidth: 1,
    borderRadius: 9,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 13,
  },
  formInputMultiline: { minHeight: 74 },
  statusChoices: { width: '100%', flexDirection: 'row', gap: 10 },
  statusChoice: {
    paddingHorizontal: 15,
    paddingVertical: 9,
    borderWidth: 1,
    borderRadius: 18,
  },
  statusChoiceSelected: { backgroundColor: '#EFF6FF' },
  statusChoiceText: { fontSize: 12, fontWeight: '600' },
  dialogActions: {
    width: '100%',
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 9,
    marginTop: 8,
  },
  secondaryButton: {
    minHeight: 38,
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  secondaryButtonText: { fontSize: 12, fontWeight: '700' },
});

export default AdminDashboardScreen;
