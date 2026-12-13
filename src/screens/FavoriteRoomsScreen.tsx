import React, { useCallback, useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { FlashList } from '@shopify/flash-list';
import { SafeAreaView } from 'react-native-safe-area-context';

import RoomCard from '../components/RoomCard';
import { useAppState } from '../context/AppStateContext';
import { useAppTheme } from '../presentation/theme/useAppTheme';
import RoomDetailScreen from './RoomDetailScreen';
import { Room } from '../types/room';

const FavoriteRoomsScreen: React.FC = () => {
  const { rooms, favoriteRoomIds, toggleFavoriteRoom } = useAppState();
  const { colors } = useAppTheme();
  const [selectedRoom, setSelectedRoom] = useState<Room | null>(null);
  const favorites = rooms.filter((room) => favoriteRoomIds.includes(room.id));

  const toggleLike = useCallback(
    (room: Room) => {
      void toggleFavoriteRoom(room.id).catch((error: unknown) => {
        Alert.alert(
          'Không thể cập nhật yêu thích',
          error instanceof Error ? error.message : 'Vui lòng thử lại.',
        );
      });
    },
    [toggleFavoriteRoom],
  );
  const renderRoom = useCallback(
    ({ item }: { item: Room }) => (
      <RoomCard
        room={item}
        isLiked
        onToggleLike={toggleLike}
        onPress={setSelectedRoom}
      />
    ),
    [toggleLike],
  );

  return (
    <SafeAreaView
      style={[styles.safeArea, { backgroundColor: colors.background }]}
      edges={['bottom']}
    >
      <FlashList
        data={favorites}
        keyExtractor={(room) => room.id}
        numColumns={2}
        contentContainerStyle={styles.list}
        renderItem={renderRoom}
        ListEmptyComponent={
          <View style={styles.empty}>
            <Ionicons name="heart-outline" size={38} color="#EF4444" />
            <Text style={[styles.emptyTitle, { color: colors.text }]}>
              Chưa có phòng đã thích
            </Text>
            <Text style={[styles.emptyText, { color: colors.mutedText }]}>
              Phòng đã lưu sẽ hiển thị tại đây, kể cả khi đang offline.
            </Text>
          </View>
        }
      />
      {selectedRoom && (
        <RoomDetailScreen
          room={rooms.find((room) => room.id === selectedRoom.id) ?? selectedRoom}
          onClose={() => setSelectedRoom(null)}
        />
      )}
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  list: { paddingHorizontal: 9, paddingTop: 12, paddingBottom: 24 },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 30, paddingTop: 100 },
  emptyTitle: { marginTop: 12, fontSize: 16, fontWeight: '700' },
  emptyText: { marginTop: 6, fontSize: 13, lineHeight: 19, textAlign: 'center' },
});

export default FavoriteRoomsScreen;
