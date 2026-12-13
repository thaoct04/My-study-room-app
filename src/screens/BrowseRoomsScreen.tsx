import React, { useCallback, useEffect, useMemo, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  Alert,
  ActivityIndicator,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { FlashList } from '@shopify/flash-list';

import SearchBar from '../components/SearchBar';
import FilterButton from '../components/FilterButton';
import NotificationBadge from '../components/NotificationBadge';
import RoomCard from '../components/RoomCard';
import NotificationScreen from './NotificationScreen';
import RoomDetailScreen from './RoomDetailScreen';
import { useAppState } from '../context/AppStateContext';
import { Room } from '../types/room';
import { auth } from '../config/firebase';
import { useAppTheme } from '../presentation/theme/useAppTheme';

const NUM_COLUMNS = 2;
type RoomFilter = 'all' | 'available' | 'unavailable' | 'liked';
const ROOM_FILTER_STORAGE_KEY = 'room-list-filter';

const isRoomFilter = (value: unknown): value is RoomFilter =>
  value === 'all' ||
  value === 'available' ||
  value === 'unavailable' ||
  value === 'liked';

const BrowseRoomsScreen: React.FC = () => {
  const {
    rooms,
    favoriteRoomIds,
    profile,
    loading,
    error,
    refreshData,
    toggleFavoriteRoom,
  } = useAppState();
  const { colors } = useAppTheme();
  const [searchQuery, setSearchQuery] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  const [showNotifications, setShowNotifications] = useState(false);
  const [availabilityFilter, setAvailabilityFilter] = useState<RoomFilter>('all');
  const [capacityFilter, setCapacityFilter] = useState(0);
  const [draftAvailability, setDraftAvailability] = useState<RoomFilter>('all');
  const [draftCapacity, setDraftCapacity] = useState(0);
  const [selectedRoom, setSelectedRoom] = useState<Room | null>(null);
  const [filtersLoaded, setFiltersLoaded] = useState(false);

  const favoriteRoomSet = useMemo(
    () => new Set(favoriteRoomIds),
    [favoriteRoomIds],
  );
  const highestLikeCount = useMemo(
    () => Math.max(0, ...rooms.map((room) => room.likeCount ?? 0)),
    [rooms],
  );
  const getMatchingRooms = useCallback((filter: RoomFilter, minCapacity: number) => {
    const query = searchQuery.trim().toLocaleLowerCase();
    return rooms.filter((room) => {
      const matchesQuery =
        !query ||
        room.name.toLocaleLowerCase().includes(query) ||
        room.building.toLocaleLowerCase().includes(query);
      const matchesAvailability =
        filter === 'all' ||
        filter === 'liked' ||
        (filter === 'available'
          ? room.status === 'available'
          : room.status !== 'available');
      return (
        matchesQuery &&
        matchesAvailability &&
        (filter !== 'liked' || favoriteRoomSet.has(room.id)) &&
        room.capacity >= minCapacity
      );
    });
  }, [favoriteRoomSet, rooms, searchQuery]);
  const filteredRooms = useMemo(() => {
    const matches = getMatchingRooms(availabilityFilter, capacityFilter);
    if (availabilityFilter !== 'all') return matches;
    return [...matches].sort(
      (first, second) =>
        (second.likeCount ?? 0) - (first.likeCount ?? 0),
    );
  }, [
    availabilityFilter,
    capacityFilter,
    getMatchingRooms,
  ]);
  const draftResultCount = useMemo(() => {
    return getMatchingRooms(draftAvailability, draftCapacity).length;
  }, [draftAvailability, draftCapacity, getMatchingRooms]);

  const openRoom = useCallback((room: Room) => setSelectedRoom(room), []);
  const toggleRoomLike = useCallback(
    (room: Room) => {
      void toggleFavoriteRoom(room.id).catch((likeError: unknown) => {
        Alert.alert(
          'Không thể cập nhật yêu thích',
          likeError instanceof Error ? likeError.message : 'Vui lòng thử lại.',
        );
      });
    },
    [toggleFavoriteRoom],
  );

  const openFilters = () => {
    setDraftAvailability(availabilityFilter);
    setDraftCapacity(capacityFilter);
    setShowFilters(true);
  };

  const firstName = profile.name.trim().split(/\s+/)[0] || 'there';
  const currentUserId = auth.currentUser?.uid;

  useEffect(() => {
    if (!currentUserId) {
      setFiltersLoaded(true);
      return undefined;
    }

    let active = true;
    void AsyncStorage.getItem(`${ROOM_FILTER_STORAGE_KEY}:${currentUserId}`)
      .then((stored) => {
        if (!active || !stored) return;
        const parsed: unknown = JSON.parse(stored);
        if (typeof parsed !== 'object' || parsed === null) return;
        const preferences = parsed as Record<string, unknown>;
        if (
          isRoomFilter(preferences.filter) &&
          typeof preferences.capacity === 'number' &&
          [0, 10, 25, 50].includes(preferences.capacity)
        ) {
          setAvailabilityFilter(preferences.filter);
          setCapacityFilter(preferences.capacity);
        }
      })
      .catch((storageError: unknown) => {
        console.error('Could not load room list filters:', storageError);
      })
      .finally(() => {
        if (active) setFiltersLoaded(true);
      });

    return () => {
      active = false;
    };
  }, [currentUserId]);

  useEffect(() => {
    if (!filtersLoaded || !currentUserId) return;
    void AsyncStorage.setItem(
      `${ROOM_FILTER_STORAGE_KEY}:${currentUserId}`,
      JSON.stringify({
        filter: availabilityFilter,
        capacity: capacityFilter,
      }),
    ).catch((storageError: unknown) => {
      console.error('Could not save room list filters:', storageError);
    });
  }, [availabilityFilter, capacityFilter, currentUserId, filtersLoaded]);

  const renderRoom = useCallback(
    ({ item }: { item: Room }) => (
      <RoomCard
        room={item}
        onPress={openRoom}
        isLiked={favoriteRoomSet.has(item.id)}
        isMostLiked={
          highestLikeCount > 0 && (item.likeCount ?? 0) === highestLikeCount
        }
        onToggleLike={toggleRoomLike}
      />
    ),
    [favoriteRoomSet, highestLikeCount, openRoom, toggleRoomLike],
  );

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.background }]} edges={['top']}>
      <View style={[styles.header, { backgroundColor: colors.surface, borderBottomColor: colors.border }]}>
        <View style={styles.greetingRow}>
          <View style={styles.avatar}>
            <Ionicons name="person" size={20} color="#2563EB" />
          </View>
          <View style={styles.greetingCopy}>
            <Text style={[styles.greeting, { color: colors.text }]}>Hi, {firstName}</Text>
            <Text style={[styles.greetingSubtitle, { color: colors.mutedText }]}>Let’s find your study space</Text>
          </View>
          {currentUserId && (
            <NotificationBadge
              userId={currentUserId}
              onPress={() => setShowNotifications(true)}
            />
          )}
        </View>

        <View style={styles.categoryRow}>
          {([
            ['all', 'All rooms'],
            ['available', 'Available'],
            ['unavailable', 'Occupied'],
            ['liked', 'Đã thích'],
          ] as [RoomFilter, string][]).map(([value, label]) => (
            <TouchableOpacity
              key={value}
              style={[
                styles.categoryTab,
                availabilityFilter === value && styles.categoryTabSelected,
              ]}
              onPress={() => setAvailabilityFilter(value)}
              activeOpacity={0.75}
            >
              <Text
                style={[
                  styles.categoryText,
                  availabilityFilter === value && styles.categoryTextSelected,
                ]}
              >
                {label}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        <View style={styles.searchRow}>
          <SearchBar
            value={searchQuery}
            onChangeText={setSearchQuery}
            placeholder="Search rooms..."
          />
          <FilterButton
            onPress={openFilters}
            active={availabilityFilter !== 'all' || capacityFilter > 0}
          />
        </View>
      </View>

      {loading && (
        <View style={styles.loadingRow}>
          <ActivityIndicator color="#2563EB" />
          <Text style={styles.loadingText}>Loading rooms from Firestore...</Text>
        </View>
      )}
      {error && (
        <View style={styles.errorBox}>
          <Text style={styles.errorText}>{error}</Text>
          <TouchableOpacity onPress={() => void refreshData().catch(() => undefined)}>
            <Text style={styles.retryText}>Retry</Text>
          </TouchableOpacity>
        </View>
      )}

      <FlashList
        data={filteredRooms}
        // estimatedItemSize={160}
        keyExtractor={(item) => item.id}
        numColumns={NUM_COLUMNS}
        contentContainerStyle={{
          paddingHorizontal: 9,
          paddingTop: 12,
          paddingBottom: 20,
        }}
        showsVerticalScrollIndicator={false}
        renderItem={renderRoom}
        ListEmptyComponent={
          <View style={styles.emptyContainer}>
            <Ionicons name="search-outline" size={38} color="#9CA3AF" />
            <Text style={[styles.emptyTitle, { color: colors.text }]}>
              {loading
                ? 'Loading rooms'
                : error
                  ? 'Could not load rooms'
                  : availabilityFilter === 'liked'
                    ? 'Chưa có phòng yêu thích'
                    : 'No rooms found'}
            </Text>
            {!loading && !error && (
              <Text style={[styles.emptyText, { color: colors.mutedText }]}>
                {availabilityFilter === 'liked'
                  ? 'Nhấn biểu tượng trái tim trên thẻ phòng để lưu phòng.'
                  : 'Try changing your search or filters.'}
              </Text>
            )}
          </View>
        }
      />

      {currentUserId && (
        <NotificationScreen
          visible={showNotifications}
          userId={currentUserId}
          onClose={() => setShowNotifications(false)}
        />
      )}

      <Modal
        visible={showFilters}
        transparent
        animationType="slide"
        onRequestClose={() => setShowFilters(false)}
      >
        <View style={styles.modalBackdrop}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setShowFilters(false)} />
          <View style={[styles.sheet, { backgroundColor: colors.surface }]}>
            <View style={styles.sheetHandle} />
            <Text style={[styles.sheetTitle, { color: colors.text }]}>Filter rooms</Text>
            <Text style={[styles.sectionLabel, { color: colors.secondaryText }]}>Show rooms</Text>
            <View style={styles.optionsRow}>
              {([
                ['all', 'All rooms'],
                ['available', 'Available'],
                ['unavailable', 'Unavailable'],
                ['liked', 'Đã thích'],
              ] as [RoomFilter, string][]).map(([value, label]) => (
                <ChoiceChip
                  key={value}
                  label={label}
                  selected={draftAvailability === value}
                  onPress={() => setDraftAvailability(value)}
                />
              ))}
            </View>
            <Text style={[styles.sectionLabel, { color: colors.secondaryText }]}>Minimum capacity</Text>
            <View style={styles.optionsRow}>
              {[0, 10, 25, 50].map((value) => (
                <ChoiceChip
                  key={value}
                  label={value === 0 ? 'Any' : `${value}+`}
                  selected={draftCapacity === value}
                  onPress={() => setDraftCapacity(value)}
                />
              ))}
            </View>
            <View style={styles.actionsRow}>
              <TouchableOpacity
                style={styles.resetButton}
                onPress={() => {
                  setDraftAvailability('all');
                  setDraftCapacity(0);
                }}
              >
                <Text style={styles.resetText}>Reset</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.primaryButton}
                onPress={() => {
                  setAvailabilityFilter(draftAvailability);
                  setCapacityFilter(draftCapacity);
                  setShowFilters(false);
                }}
              >
                <Text style={styles.primaryButtonText}>Show {draftResultCount} rooms</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {selectedRoom && (
        <RoomDetailScreen
          room={rooms.find((room) => room.id === selectedRoom.id) ?? selectedRoom}
          onClose={() => setSelectedRoom(null)}
        />
      )}
    </SafeAreaView>
  );
};

interface ChoiceChipProps {
  label: string;
  selected: boolean;
  disabled?: boolean;
  onPress: () => void;
}

const ChoiceChip: React.FC<ChoiceChipProps> = React.memo(({
  label,
  selected,
  disabled = false,
  onPress,
}) => {
  const { colors } = useAppTheme();
  return (
  <TouchableOpacity
    style={[
      styles.chip,
      { backgroundColor: colors.surface, borderColor: colors.border },
      selected && styles.chipSelected,
      disabled && styles.chipDisabled,
    ]}
    onPress={onPress}
    disabled={disabled}
  >
    <Text
      style={[
        styles.chipText,
        { color: colors.secondaryText },
        selected && styles.chipTextSelected,
        disabled && styles.chipTextDisabled,
      ]}
    >
      {label}
    </Text>
  </TouchableOpacity>
  );
});

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#F8FAFC' },
  header: {
    paddingHorizontal: 16,
    paddingTop: 8,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  greetingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingBottom: 16,
  },
  avatar: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#DBEAFE',
  },
  greetingCopy: { flex: 1, marginLeft: 11 },
  greeting: { color: '#111827', fontSize: 16, fontWeight: '700' },
  greetingSubtitle: { color: '#6B7280', fontSize: 12, marginTop: 2 },
  categoryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 22,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  categoryTab: {
    paddingTop: 5,
    paddingBottom: 11,
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
  },
  categoryTabSelected: { borderBottomColor: '#2563EB' },
  categoryText: { color: '#6B7280', fontSize: 13, fontWeight: '500' },
  categoryTextSelected: { color: '#2563EB', fontWeight: '700' },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingTop: 12,
    paddingBottom: 13,
  },
  columnWrapper: { gap: 10 },
  listContent: { paddingHorizontal: 14, paddingTop: 12, paddingBottom: 20, flexGrow: 1 },
  emptyContainer: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingTop: 70 },
  emptyTitle: { marginTop: 12, fontSize: 16, fontWeight: '700', color: '#374151' },
  emptyText: { marginTop: 5, fontSize: 13, color: '#9CA3AF', textAlign: 'center' },
  loadingRow: { flexDirection: 'row', alignItems: 'center', gap: 9, paddingHorizontal: 18, paddingBottom: 10 },
  loadingText: { color: '#6B7280', fontSize: 13 },
  errorBox: { marginHorizontal: 16, marginBottom: 10, padding: 12, borderRadius: 10, backgroundColor: '#FEF2F2' },
  errorText: { color: '#B91C1C', fontSize: 13 },
  retryText: { color: '#2563EB', fontWeight: '700', marginTop: 8 },
  modalBackdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: '#0006' },
  sheet: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 20,
    paddingBottom: 30,
    maxHeight: '90%',
  },
  sheetHandle: {
    alignSelf: 'center',
    width: 38,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#D1D5DB',
    marginBottom: 18,
  },
  sheetTitle: { fontSize: 21, fontWeight: '700', color: '#111827', marginBottom: 8 },
  sectionLabel: { fontSize: 14, fontWeight: '700', color: '#374151', marginTop: 18, marginBottom: 10 },
  optionsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    borderWidth: 1,
    borderColor: '#E5E7EB',
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 9,
  },
  chipSelected: { borderColor: '#2563EB', backgroundColor: '#EFF6FF' },
  chipDisabled: { backgroundColor: '#F3F4F6', borderColor: '#E5E7EB' },
  chipText: { fontSize: 13, color: '#4B5563', fontWeight: '500' },
  chipTextSelected: { color: '#2563EB', fontWeight: '700' },
  chipTextDisabled: { color: '#9CA3AF' },
  actionsRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 28 },
  resetButton: { paddingHorizontal: 14, paddingVertical: 13 },
  resetText: { fontWeight: '700', color: '#4B5563' },
  primaryButton: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
    borderRadius: 12,
    backgroundColor: '#2563EB',
  },
  primaryButtonText: { color: '#FFFFFF', fontWeight: '700', fontSize: 15 },
});

export default BrowseRoomsScreen;
