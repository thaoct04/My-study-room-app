import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useAppState } from '../context/AppStateContext';
import { useAppTheme } from '../presentation/theme/useAppTheme';
import RoomFloorPlan2D from '../components/RoomFloorPlan2D';
import {
  BookingConflictError,
  getBookingTimeRange,
  getDateKey,
} from '../services/bookingService';
import type { RoomComment } from '../services/roomCommentService';
import { DEFAULT_ROOM_TIME_SLOTS, Room } from '../types/room';
import { showBookingFailure, showBookingSuccess } from '../utils/bookingAlert';

const DEFAULT_FACILITIES = ['Wi-Fi', 'Ổ cắm', 'Bảng trắng', 'Máy chiếu'];
const COMMENT_QUICK_TAGS = [
  'Wifi mạnh',
  'Yên tĩnh',
  'Nhiều ổ cắm',
  'Điều hòa mát',
];
const FALLBACK_IMAGE =
  'https://via.placeholder.com/900x600?text=Study+Room';

interface RoomDetailScreenProps {
  room: Room;
  onClose: () => void;
}

const getDateOptions = () => {
  const today = new Date();
  const tomorrow = new Date();
  tomorrow.setDate(today.getDate() + 1);
  return [
    { key: getDateKey(today), label: 'Hôm nay' },
    { key: getDateKey(tomorrow), label: 'Ngày mai' },
  ];
};

const formatCommentDate = (timestamp: number): string => {
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return 'Vừa xong';
  return date.toLocaleString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
};

const RoomDetailScreen: React.FC<RoomDetailScreenProps> = ({
  room,
  onClose,
}) => {
  const {
    rooms,
    bookings,
    favoriteRoomIds,
    createBooking,
    toggleFavoriteRoom,
    availabilityDate,
    availabilitySlot,
    availabilityLoading,
    getBookedSeats,
    refreshRooms,
    subscribeToRoomComments,
    submitRoomComment,
  } = useAppState();
  const { colors } = useAppTheme();
  const currentRoom = rooms.find((item) => item.id === room.id) ?? room;
  const dateOptions = useMemo(getDateOptions, []);
  const timeSlots = currentRoom.timeSlots ?? DEFAULT_ROOM_TIME_SLOTS;
  const [selectedDate, setSelectedDate] = useState(dateOptions[0].key);
  const [selectedSlot, setSelectedSlot] = useState(timeSlots[0] ?? '');
  const [showBookingOptions, setShowBookingOptions] = useState(false);
  const [bookingSubmitting, setBookingSubmitting] = useState(false);
  const [selectedSeatIds, setSelectedSeatIds] = useState<string[]>([]);
  const [bookedSeatIds, setBookedSeatIds] = useState<string[]>([]);
  const [seatAvailabilityLoading, setSeatAvailabilityLoading] = useState(false);
  const [seatAvailabilityError, setSeatAvailabilityError] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now());
  const [comments, setComments] = useState<RoomComment[]>([]);
  const [commentText, setCommentText] = useState('');
  const [selectedCommentTags, setSelectedCommentTags] = useState<string[]>([]);
  const [commentSubmitting, setCommentSubmitting] = useState(false);
  const [commentError, setCommentError] = useState<string | null>(null);
  const favorite = favoriteRoomIds.includes(currentRoom.id);
  const isMaintenance = currentRoom.status === 'maintenance';

  const availabilityReady =
    availabilityDate === selectedDate &&
    availabilitySlot === selectedSlot &&
    !availabilityLoading;
  const ownBooking = bookings.some(
    (booking) =>
      booking.roomId === currentRoom.id &&
      booking.date === selectedDate &&
      booking.slot === selectedSlot &&
      (booking.status === 'CONFIRMED' || booking.status === 'IN_USE'),
  );
  const slotFull =
    availabilityReady &&
    (currentRoom.bookingCount ?? 0) >= currentRoom.capacity;
  const slotEnded = !selectedSlot || (() => {
    const { endTime } = getBookingTimeRange(selectedDate, selectedSlot);
    return Date.parse(endTime) <= now;
  })();

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    setSelectedSeatIds([]);
  }, [selectedDate, selectedSlot]);

  useEffect(() => {
    if (!showBookingOptions || !selectedSlot) return undefined;
    let active = true;
    setSeatAvailabilityLoading(true);
    setSeatAvailabilityError(null);
    setBookedSeatIds([]);
    void getBookedSeats(currentRoom.id, selectedDate, selectedSlot)
      .then((seatIds) => {
        if (active) {
          setBookedSeatIds(seatIds);
          setSelectedSeatIds((current) =>
            current.filter((seatId) => !seatIds.includes(seatId)),
          );
        }
      })
      .catch((loadError: unknown) => {
        if (!active) return;
        setSeatAvailabilityError(
          loadError instanceof Error
            ? loadError.message
            : 'Không thể tải trạng thái ghế.',
        );
      })
      .finally(() => {
        if (active) setSeatAvailabilityLoading(false);
      });
    return () => {
      active = false;
    };
  }, [
    bookings,
    currentRoom.id,
    getBookedSeats,
    selectedDate,
    selectedSlot,
    showBookingOptions,
  ]);

  useEffect(
    () =>
      subscribeToRoomComments(
        currentRoom.id,
        setComments,
        (loadError) => setCommentError(loadError.message),
      ),
    [currentRoom.id, subscribeToRoomComments],
  );

  useEffect(() => {
    if (!selectedSlot || availabilityReady) return;
    void refreshRooms(selectedDate, selectedSlot).catch(() => undefined);
  }, [
    availabilityReady,
    refreshRooms,
    selectedDate,
    selectedSlot,
  ]);

  const toggleFavorite = () => {
    void toggleFavoriteRoom(currentRoom.id).catch((error: unknown) => {
      Alert.alert(
        'Không thể lưu phòng',
        error instanceof Error ? error.message : 'Vui lòng thử lại.',
      );
    });
  };

  const toggleCommentTag = (tag: string) => {
    setSelectedCommentTags((current) =>
      current.includes(tag)
        ? current.filter((item) => item !== tag)
        : [...current, tag],
    );
  };

  const handleSubmitComment = async () => {
    if (commentSubmitting) return;
    setCommentSubmitting(true);
    setCommentError(null);
    try {
      const comment = await submitRoomComment(
        currentRoom.id,
        commentText,
        selectedCommentTags,
      );
      setComments((current) => {
        const next = [
          comment,
          ...current.filter((item) => item.id !== comment.id),
        ];
        return next.sort((a, b) => b.createdAt - a.createdAt);
      });
      setCommentText('');
      setSelectedCommentTags([]);
    } catch (submitError: unknown) {
      setCommentError(
        submitError instanceof Error
          ? submitError.message
          : 'Không thể gửi nhận xét. Vui lòng thử lại.',
      );
    } finally {
      setCommentSubmitting(false);
    }
  };

  const handleBooking = async () => {
    if (
      !selectedSlot ||
      isMaintenance ||
      slotEnded ||
      ownBooking ||
      slotFull ||
      selectedSeatIds.length === 0 ||
      seatAvailabilityLoading ||
      seatAvailabilityError
    ) {
      return;
    }
    setBookingSubmitting(true);
    try {
      const result = await createBooking(
        currentRoom,
        selectedDate,
        selectedSlot,
        selectedSeatIds,
      );
      setSelectedSeatIds([]);
      setShowBookingOptions(false);
      if (result.syncError?.startsWith('CONFLICT:')) {
        showBookingFailure(
          `Đơn đã lưu cục bộ nhưng ${result.syncError.slice('CONFLICT:'.length)} Hãy hủy đơn xung đột trong Lịch đặt của tôi rồi chọn ghế khác.`,
        );
        return;
      }
      showBookingSuccess(
        currentRoom.name,
        selectedDate,
        selectedSlot,
        result.remindersScheduled,
        result.pendingSync,
      );
    } catch (bookingError: unknown) {
      void refreshRooms(selectedDate, selectedSlot).catch(() => undefined);
      const message =
        bookingError instanceof BookingConflictError
          ? bookingError.message
          : bookingError instanceof Error
            ? bookingError.message
            : 'Không thể đặt phòng. Vui lòng thử lại.';
      showBookingFailure(message);
    } finally {
      setBookingSubmitting(false);
    }
  };

  const statusLabel = isMaintenance
    ? 'Đang bảo trì'
    : currentRoom.status === 'available'
      ? 'Còn trống'
      : 'Đã đặt';
  const description =
    currentRoom.description?.trim() ||
    'Không gian học tập yên tĩnh, phù hợp cho học nhóm và tự học.';
  const facilities =
    currentRoom.facilities && currentRoom.facilities.length > 0
      ? currentRoom.facilities
      : DEFAULT_FACILITIES;
  const disabledBooking =
    isMaintenance ||
    slotEnded ||
    ownBooking ||
    slotFull ||
    selectedSeatIds.length === 0 ||
    seatAvailabilityLoading ||
    seatAvailabilityError !== null;

  return (
    <Modal
      visible
      animationType="slide"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <SafeAreaView
        style={[styles.safeArea, { backgroundColor: colors.background }]}
        edges={['top', 'bottom']}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.hero}>
            <Image
              source={{ uri: currentRoom.imageUrl || FALLBACK_IMAGE }}
              style={styles.coverImage}
              resizeMode="cover"
            />
            <TouchableOpacity
              style={styles.backButton}
              onPress={onClose}
              accessibilityLabel="Quay lại"
            >
              <Ionicons name="arrow-back" size={22} color="#111827" />
            </TouchableOpacity>
            <View
              style={[
                styles.statusBadge,
                currentRoom.status === 'available'
                  ? styles.availableBadge
                  : isMaintenance
                    ? styles.maintenanceBadge
                    : styles.bookedBadge,
              ]}
            >
              <View
                style={[
                  styles.statusDot,
                  currentRoom.status === 'available'
                    ? styles.availableDot
                    : isMaintenance
                      ? styles.maintenanceDot
                      : styles.bookedDot,
                ]}
              />
              <Text
                style={[
                  styles.statusText,
                  currentRoom.status === 'available'
                    ? styles.availableText
                    : isMaintenance
                      ? styles.maintenanceText
                      : styles.bookedText,
                ]}
              >
                {statusLabel}
              </Text>
            </View>
          </View>

          <View style={styles.content}>
            <View style={styles.titleRow}>
              <View style={styles.titleCopy}>
                <Text style={[styles.title, { color: colors.text }]}>
                  {currentRoom.name}
                </Text>
                <View style={styles.locationRow}>
                  <Ionicons
                    name="location-outline"
                    size={16}
                    color={colors.mutedText}
                  />
                  <Text style={[styles.location, { color: colors.mutedText }]}>
                    {currentRoom.building}
                  </Text>
                </View>
              </View>
              <TouchableOpacity
                style={[
                  styles.favoriteButton,
                  { backgroundColor: colors.surface, borderColor: colors.border },
                ]}
                onPress={() => void toggleFavorite()}
                accessibilityLabel={
                  `${favorite ? 'Bỏ thích phòng' : 'Thích phòng'}, ${currentRoom.likeCount ?? 0} lượt thích`
                }
                accessibilityState={{ selected: favorite }}
              >
                <Ionicons
                  name={favorite ? 'heart' : 'heart-outline'}
                  size={22}
                  color={favorite ? '#EF4444' : colors.text}
                />
                <Text
                  style={[
                    styles.favoriteCount,
                    { color: favorite ? '#EF4444' : colors.text },
                  ]}
                >
                  {currentRoom.likeCount ?? 0}
                </Text>
              </TouchableOpacity>
            </View>

            <View style={styles.quickInfoRow}>
              <InfoChip
                icon="people-outline"
                label={`${currentRoom.capacity} chỗ ngồi`}
                colors={colors}
              />
              <InfoChip
                icon="school-outline"
                label={currentRoom.roomType?.trim() || 'Phòng học'}
                colors={colors}
              />
              <InfoChip
                icon="snow-outline"
                label="Máy chiếu & Điều hòa"
                colors={colors}
              />
            </View>

            <View
              style={[
                styles.usageCard,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
            >
              <View style={styles.usageHeading}>
                <View style={styles.usageIcon}>
                  <Ionicons name="time-outline" size={19} color="#2563EB" />
                </View>
                <View style={styles.usageCopy}>
                  <Text style={[styles.sectionTitle, { color: colors.text }]}>
                    Tình trạng sử dụng
                  </Text>
                  <Text
                    style={[
                      styles.usageStatus,
                      {
                        color:
                          currentRoom.status === 'available'
                            ? '#16A34A'
                            : isMaintenance
                              ? '#B45309'
                              : '#DC2626',
                      },
                    ]}
                  >
                    {statusLabel} · {timeSlots.length > 0 ? 'Có thể đặt theo khung giờ' : 'Chưa có khung giờ'}
                  </Text>
                </View>
              </View>
              <View style={[styles.rule, { backgroundColor: colors.border }]} />
              <Text style={[styles.usageNote, { color: colors.mutedText }]}>
                Mỗi lượt sử dụng theo khung giờ đăng ký. Nếu mất kết nối, yêu
                cầu đặt phòng sẽ được lưu trên thiết bị và đồng bộ khi có mạng.
              </Text>
            </View>

            <Text style={[styles.sectionTitle, styles.sectionSpacing, { color: colors.text }]}>
              Mô tả
            </Text>
            <Text style={[styles.description, { color: colors.secondaryText }]}>
              {description}
            </Text>

            <Text style={[styles.sectionTitle, styles.sectionSpacing, { color: colors.text }]}>
              Tiện ích
            </Text>
            <View style={styles.facilityList}>
              {facilities.map((facility) => (
                <View
                  key={facility}
                  style={[
                    styles.facilityChip,
                    { backgroundColor: colors.surface, borderColor: colors.border },
                  ]}
                >
                  <Ionicons
                    name="checkmark-circle-outline"
                    size={15}
                    color="#2563EB"
                  />
                  <Text style={[styles.facilityText, { color: colors.secondaryText }]}>
                    {facility}
                  </Text>
                </View>
              ))}
            </View>

            <View style={styles.notice}>
              <Ionicons name="information-circle-outline" size={18} color="#B45309" />
              <Text style={styles.noticeText}>
                Vui lòng giữ gìn vệ sinh, bảo quản thiết bị và trả phòng đúng giờ.
              </Text>
            </View>

            <View style={styles.commentsHeader}>
              <View style={styles.commentsTitleCopy}>
                <Text style={[styles.sectionTitle, { color: colors.text }]}>
                  Bình luận & ghi chú
                </Text>
                <Text style={[styles.commentCount, { color: colors.mutedText }]}>
                  {comments.length} nhận xét
                </Text>
              </View>
              <Ionicons name="chatbubbles-outline" size={21} color="#2563EB" />
            </View>

            <View
              style={[
                styles.commentComposer,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
            >
              <Text style={[styles.commentPrompt, { color: colors.secondaryText }]}>
                Ghi nhanh tình trạng phòng
              </Text>
              <View style={styles.commentQuickTags}>
                {COMMENT_QUICK_TAGS.map((tag) => {
                  const selected = selectedCommentTags.includes(tag);
                  return (
                    <TouchableOpacity
                      key={tag}
                      style={[
                        styles.commentQuickTag,
                        { borderColor: selected ? '#2563EB' : colors.border },
                        selected && styles.selectedCommentQuickTag,
                      ]}
                      onPress={() => toggleCommentTag(tag)}
                      accessibilityState={{ selected }}
                    >
                      <Text
                        style={[
                          styles.commentQuickTagText,
                          { color: selected ? '#2563EB' : colors.secondaryText },
                        ]}
                      >
                        {tag}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
              <TextInput
                value={commentText}
                onChangeText={setCommentText}
                placeholder="Viết nhận xét về phòng..."
                placeholderTextColor={colors.mutedText}
                multiline
                maxLength={1000}
                textAlignVertical="top"
                style={[
                  styles.commentInput,
                  {
                    color: colors.text,
                    borderColor: colors.border,
                    backgroundColor: colors.background,
                  },
                ]}
              />
              <View style={styles.commentSubmitRow}>
                <Text style={[styles.commentInputHint, { color: colors.mutedText }]}>
                  {commentText.length}/1000
                </Text>
                <TouchableOpacity
                  style={[
                    styles.commentSubmitButton,
                    commentSubmitting && styles.disabledButton,
                  ]}
                  onPress={() => void handleSubmitComment()}
                  disabled={
                    commentSubmitting ||
                    (!commentText.trim() && selectedCommentTags.length === 0)
                  }
                >
                  {commentSubmitting ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <Ionicons name="send" size={15} color="#FFFFFF" />
                  )}
                  <Text style={styles.commentSubmitText}>Gửi</Text>
                </TouchableOpacity>
              </View>
              {commentError && (
                <Text style={styles.commentError}>{commentError}</Text>
              )}
            </View>

            {comments.length === 0 ? (
              <View style={styles.emptyComments}>
                <Text style={[styles.emptyCommentsText, { color: colors.mutedText }]}>
                  Chưa có nhận xét. Hãy chia sẻ tình trạng phòng đầu tiên.
                </Text>
              </View>
            ) : (
              <View style={styles.commentList}>
                {comments.map((comment) => (
                  <View
                    key={comment.id}
                    style={[
                      styles.commentCard,
                      { backgroundColor: colors.surface, borderColor: colors.border },
                    ]}
                  >
                    <View style={styles.commentAuthorRow}>
                      <View
                        style={[
                          styles.commentAvatar,
                          { backgroundColor: colors.background },
                        ]}
                      >
                        <Ionicons name="person-outline" size={16} color="#2563EB" />
                      </View>
                      <View style={styles.commentAuthorCopy}>
                        <Text style={[styles.commentAuthor, { color: colors.text }]}>
                          {comment.studentName}
                        </Text>
                        <Text style={[styles.commentDate, { color: colors.mutedText }]}>
                          {formatCommentDate(comment.createdAt)}
                        </Text>
                      </View>
                      {comment.pending && (
                        <View style={styles.pendingCommentBadge}>
                          <Text style={styles.pendingCommentText}>
                            Đang chờ đồng bộ
                          </Text>
                        </View>
                      )}
                    </View>
                    {comment.tags.length > 0 && (
                      <View style={styles.commentTagList}>
                        {comment.tags.map((tag) => (
                          <View key={tag} style={styles.commentTag}>
                            <Text style={styles.commentTagText}>{tag}</Text>
                          </View>
                        ))}
                      </View>
                    )}
                    {comment.content.length > 0 && (
                      <Text
                        style={[
                          styles.commentContent,
                          { color: colors.secondaryText },
                        ]}
                      >
                        {comment.content}
                      </Text>
                    )}
                  </View>
                ))}
              </View>
            )}
          </View>
        </ScrollView>

        <View
          style={[
            styles.bottomBar,
            {
              backgroundColor: colors.surface,
              borderTopColor: colors.border,
            },
          ]}
        >
          <View style={styles.bottomStatus}>
            <View
              style={[
                styles.bottomDot,
                currentRoom.status === 'available'
                  ? styles.availableDot
                  : isMaintenance
                    ? styles.maintenanceDot
                    : styles.bookedDot,
              ]}
            />
            <View>
              <Text style={[styles.bottomStatusTitle, { color: colors.text }]}>
                {statusLabel}
              </Text>
              <Text style={[styles.bottomStatusSubtitle, { color: colors.mutedText }]}>
                {currentRoom.capacity} chỗ ngồi
              </Text>
            </View>
          </View>
          <TouchableOpacity
            style={styles.bookNowButton}
            onPress={() => {
              setSelectedSeatIds([]);
              setShowBookingOptions(true);
            }}
            activeOpacity={0.85}
          >
            <Text style={styles.bookNowText}>Đặt phòng ngay</Text>
            <Ionicons name="arrow-forward" size={17} color="#FFFFFF" />
          </TouchableOpacity>
        </View>

        <Modal
          visible={showBookingOptions}
          transparent
          animationType="slide"
          onRequestClose={() => setShowBookingOptions(false)}
        >
          <View style={styles.modalBackdrop}>
            <Pressable
              style={StyleSheet.absoluteFill}
              onPress={() => setShowBookingOptions(false)}
            />
            <ScrollView
              style={[
                styles.bookingSheet,
                { backgroundColor: colors.surface },
              ]}
              contentContainerStyle={styles.bookingSheetContent}
              showsVerticalScrollIndicator
            >
              <View style={styles.sheetHandle} />
              <View style={styles.sheetTitleRow}>
                <View style={styles.sheetTitleCopy}>
                  <Text style={[styles.sheetTitle, { color: colors.text }]}>
                    Đặt phòng
                  </Text>
                  <Text style={[styles.sheetSubtitle, { color: colors.mutedText }]}>
                    {currentRoom.name} · {currentRoom.building}
                  </Text>
                </View>
                <TouchableOpacity
                  onPress={() => setShowBookingOptions(false)}
                  accessibilityLabel="Đóng"
                >
                  <Ionicons name="close" size={23} color={colors.mutedText} />
                </TouchableOpacity>
              </View>
              <Text style={[styles.bookingLabel, { color: colors.secondaryText }]}>
                Chọn ngày
              </Text>
              <View style={styles.choiceRow}>
                {dateOptions.map((option) => (
                  <ChoiceChip
                    key={option.key}
                    label={option.label}
                    selected={selectedDate === option.key}
                    onPress={() => setSelectedDate(option.key)}
                    colors={colors}
                  />
                ))}
              </View>
              <Text style={[styles.bookingLabel, { color: colors.secondaryText }]}>
                Chọn khung giờ
              </Text>
              <View style={styles.choiceColumn}>
                {timeSlots.map((slot) => {
                  const isSelected = selectedSlot === slot;
                  return (
                    <ChoiceChip
                      key={slot}
                      label={`${slot}${isSelected && availabilityReady ? ` · ${Math.max(0, currentRoom.capacity - (currentRoom.bookingCount ?? 0))} chỗ còn lại` : ''}`}
                      selected={isSelected}
                      onPress={() => setSelectedSlot(slot)}
                      colors={colors}
                      wide
                    />
                  );
                })}
                {timeSlots.length === 0 && (
                  <Text style={[styles.sheetSubtitle, { color: colors.mutedText }]}>
                    Phòng chưa có khung giờ đặt.
                  </Text>
                )}
              </View>
              <RoomFloorPlan2D
                room={currentRoom}
                selectedSeatIds={selectedSeatIds}
                bookedSeatIds={bookedSeatIds}
                onToggleSeat={(seatId) =>
                  setSelectedSeatIds((current) =>
                    current.includes(seatId)
                      ? current.filter((selectedId) => selectedId !== seatId)
                      : [...current, seatId],
                  )
                }
              />
              {seatAvailabilityLoading && (
                <View style={styles.checkingRow}>
                  <ActivityIndicator size="small" color="#2563EB" />
                  <Text style={[styles.sheetSubtitle, { color: colors.mutedText }]}>
                    Đang kiểm tra ghế đã đặt...
                  </Text>
                </View>
              )}
              {seatAvailabilityError && (
                <Text style={styles.seatError}>{seatAvailabilityError}</Text>
              )}
              {availabilityLoading && (
                <View style={styles.checkingRow}>
                  <ActivityIndicator size="small" color="#2563EB" />
                  <Text style={[styles.sheetSubtitle, { color: colors.mutedText }]}>
                    Đang kiểm tra tình trạng phòng...
                  </Text>
                </View>
              )}
              {!availabilityReady && !availabilityLoading && (
                <Text style={styles.offlineHint}>
                  Có thể đặt khi offline; yêu cầu sẽ chờ đồng bộ khi có mạng.
                </Text>
              )}
              <TouchableOpacity
                style={[
                  styles.confirmButton,
                  disabledBooking && styles.disabledButton,
                ]}
                disabled={bookingSubmitting || disabledBooking}
                onPress={() => void handleBooking()}
              >
                {bookingSubmitting ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <Text style={styles.confirmText}>
                    {isMaintenance
                      ? 'Phòng đang bảo trì'
                      : ownBooking
                      ? 'Bạn đã đặt khung giờ này'
                      : slotFull
                        ? 'Khung giờ đã đủ chỗ'
                        : slotEnded
                          ? 'Khung giờ đã kết thúc'
                          : seatAvailabilityError
                            ? 'Không thể kiểm tra ghế'
                            : seatAvailabilityLoading
                              ? 'Đang kiểm tra ghế...'
                              : selectedSeatIds.length === 0
                                ? 'Chọn ít nhất một ghế'
                                : `Xác nhận ${selectedSeatIds.length} ghế`}
                  </Text>
                )}
              </TouchableOpacity>
            </ScrollView>
          </View>
        </Modal>
      </SafeAreaView>
    </Modal>
  );
};

interface ThemeColors {
  surface: string;
  text: string;
  secondaryText: string;
  mutedText: string;
  border: string;
}

const InfoChip: React.FC<{
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  colors: ThemeColors;
}> = ({ icon, label, colors }) => (
  <View
    style={[
      styles.infoChip,
      { backgroundColor: colors.surface, borderColor: colors.border },
    ]}
  >
    <Ionicons name={icon} size={16} color="#2563EB" />
    <Text
      style={[styles.infoChipText, { color: colors.secondaryText }]}
    >
      {label}
    </Text>
  </View>
);

const ChoiceChip: React.FC<{
  label: string;
  selected: boolean;
  onPress: () => void;
  colors: ThemeColors;
  wide?: boolean;
}> = ({ label, selected, onPress, colors, wide = false }) => (
  <TouchableOpacity
    style={[
      styles.choiceChip,
      wide && styles.wideChoiceChip,
      { backgroundColor: colors.surface, borderColor: colors.border },
      selected && styles.selectedChoiceChip,
    ]}
    onPress={onPress}
  >
    <Text
      style={[
        styles.choiceText,
        { color: colors.secondaryText },
        selected && styles.selectedChoiceText,
      ]}
    >
      {label}
    </Text>
  </TouchableOpacity>
);

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  scrollContent: { paddingBottom: 28 },
  hero: { height: 300, position: 'relative', backgroundColor: '#E5E7EB' },
  coverImage: { width: '100%', height: '100%' },
  backButton: {
    position: 'absolute',
    top: 16,
    left: 16,
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: '#FFFFFFE8',
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusBadge: {
    position: 'absolute',
    left: 16,
    bottom: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 13,
    paddingVertical: 9,
    borderRadius: 20,
  },
  availableBadge: { backgroundColor: '#DCFCE7' },
  bookedBadge: { backgroundColor: '#FEE2E2' },
  maintenanceBadge: { backgroundColor: '#FEF3C7' },
  statusDot: { width: 7, height: 7, borderRadius: 4 },
  availableDot: { backgroundColor: '#16A34A' },
  bookedDot: { backgroundColor: '#DC2626' },
  maintenanceDot: { backgroundColor: '#D97706' },
  statusText: { fontSize: 12, fontWeight: '700' },
  availableText: { color: '#15803D' },
  bookedText: { color: '#B91C1C' },
  maintenanceText: { color: '#92400E' },
  content: { paddingHorizontal: 20, paddingTop: 21 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  titleCopy: { flex: 1 },
  title: { fontSize: 25, lineHeight: 31, fontWeight: '800' },
  locationRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 6 },
  location: { fontSize: 14 },
  favoriteButton: {
    minWidth: 58,
    height: 44,
    paddingHorizontal: 11,
    borderWidth: 1,
    borderRadius: 22,
    flexDirection: 'row',
    gap: 5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  favoriteCount: { fontSize: 13, fontWeight: '700' },
  quickInfoRow: { flexDirection: 'row', gap: 8, marginTop: 22 },
  infoChip: {
    flex: 1,
    minHeight: 58,
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingHorizontal: 5,
    borderWidth: 1,
    borderRadius: 14,
  },
  infoChipText: { fontSize: 10, fontWeight: '600', textAlign: 'center' },
  usageCard: { marginTop: 23, padding: 16, borderWidth: 1, borderRadius: 17 },
  usageHeading: { flexDirection: 'row', alignItems: 'center', gap: 11 },
  usageIcon: {
    width: 39,
    height: 39,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#EFF6FF',
  },
  usageCopy: { flex: 1, gap: 4 },
  sectionTitle: { fontSize: 16, fontWeight: '700' },
  usageStatus: { fontSize: 12, fontWeight: '600' },
  rule: { height: 1, marginVertical: 13 },
  usageNote: { fontSize: 13, lineHeight: 19 },
  sectionSpacing: { marginTop: 24, marginBottom: 9 },
  description: { fontSize: 14, lineHeight: 22 },
  facilityList: { flexDirection: 'row', flexWrap: 'wrap', gap: 9 },
  facilityChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 11,
    paddingVertical: 9,
    borderWidth: 1,
    borderRadius: 18,
  },
  facilityText: { fontSize: 12, fontWeight: '500' },
  notice: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 9,
    marginTop: 22,
    padding: 13,
    borderRadius: 13,
    backgroundColor: '#FFFBEB',
  },
  noticeText: { flex: 1, color: '#92400E', fontSize: 12, lineHeight: 18 },
  commentsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 27,
    marginBottom: 13,
  },
  commentsTitleCopy: { gap: 3 },
  commentCount: { fontSize: 12 },
  commentComposer: {
    padding: 14,
    borderWidth: 1,
    borderRadius: 16,
  },
  commentPrompt: { fontSize: 13, fontWeight: '600', marginBottom: 10 },
  commentQuickTags: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  commentQuickTag: {
    borderWidth: 1,
    borderRadius: 16,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  selectedCommentQuickTag: { backgroundColor: '#EFF6FF' },
  commentQuickTagText: { fontSize: 11, fontWeight: '600' },
  commentInput: {
    minHeight: 82,
    maxHeight: 150,
    borderWidth: 1,
    borderRadius: 11,
    marginTop: 12,
    paddingHorizontal: 11,
    paddingVertical: 9,
    fontSize: 13,
  },
  commentSubmitRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 10,
  },
  commentInputHint: { fontSize: 11 },
  commentSubmitButton: {
    minWidth: 76,
    minHeight: 38,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    borderRadius: 10,
    backgroundColor: '#2563EB',
  },
  commentSubmitText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  commentError: { color: '#B91C1C', fontSize: 12, lineHeight: 17, marginTop: 9 },
  emptyComments: { paddingVertical: 22, alignItems: 'center' },
  emptyCommentsText: { fontSize: 13, textAlign: 'center' },
  commentList: { gap: 10, marginTop: 13 },
  commentCard: {
    padding: 13,
    borderWidth: 1,
    borderRadius: 15,
  },
  commentAuthorRow: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  commentAvatar: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  commentAuthorCopy: { flex: 1 },
  commentAuthor: { fontSize: 13, fontWeight: '700' },
  commentDate: { fontSize: 10, marginTop: 3 },
  pendingCommentBadge: {
    borderRadius: 11,
    paddingHorizontal: 8,
    paddingVertical: 5,
    backgroundColor: '#FEF3C7',
  },
  pendingCommentText: { color: '#92400E', fontSize: 9, fontWeight: '700' },
  commentTagList: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 10,
  },
  commentTag: {
    borderRadius: 11,
    paddingHorizontal: 8,
    paddingVertical: 4,
    backgroundColor: '#EFF6FF',
  },
  commentTagText: { color: '#1D4ED8', fontSize: 10, fontWeight: '600' },
  commentContent: { fontSize: 13, lineHeight: 19, marginTop: 9 },
  bottomBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderTopWidth: 1,
  },
  bottomStatus: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  bottomDot: { width: 9, height: 9, borderRadius: 5 },
  bottomStatusTitle: { fontSize: 13, fontWeight: '700' },
  bottomStatusSubtitle: { fontSize: 11, marginTop: 3 },
  bookNowButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 9,
    paddingHorizontal: 17,
    paddingVertical: 14,
    borderRadius: 13,
    backgroundColor: '#2563EB',
  },
  bookNowText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
  modalBackdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: '#0007' },
  bookingSheet: {
    maxHeight: '90%',
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 28,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
  },
  bookingSheetContent: { paddingBottom: 2 },
  sheetHandle: {
    alignSelf: 'center',
    width: 38,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#D1D5DB',
    marginBottom: 20,
  },
  sheetTitleRow: { flexDirection: 'row', alignItems: 'flex-start' },
  sheetTitleCopy: { flex: 1 },
  sheetTitle: { fontSize: 21, fontWeight: '800' },
  sheetSubtitle: { fontSize: 12, marginTop: 5 },
  bookingLabel: { fontSize: 13, fontWeight: '700', marginTop: 20, marginBottom: 10 },
  choiceRow: { flexDirection: 'row', gap: 9 },
  choiceColumn: { gap: 8 },
  choiceChip: {
    paddingHorizontal: 15,
    paddingVertical: 10,
    borderWidth: 1,
    borderRadius: 20,
  },
  wideChoiceChip: { alignSelf: 'stretch' },
  selectedChoiceChip: { borderColor: '#2563EB', backgroundColor: '#EFF6FF' },
  choiceText: { fontSize: 13, fontWeight: '500' },
  selectedChoiceText: { color: '#2563EB', fontWeight: '700' },
  checkingRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 14 },
  offlineHint: { color: '#6B7280', fontSize: 12, marginTop: 13 },
  seatError: { color: '#B91C1C', fontSize: 12, marginTop: 10 },
  confirmButton: {
    minHeight: 50,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 21,
    borderRadius: 13,
    backgroundColor: '#2563EB',
  },
  disabledButton: { backgroundColor: '#9CA3AF' },
  confirmText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
});

export default RoomDetailScreen;
