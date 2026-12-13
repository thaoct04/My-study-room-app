import React, { useState } from 'react';
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNetInfo } from '@react-native-community/netinfo';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useAppState } from '../context/AppStateContext';
import { useAppTheme } from '../presentation/theme/useAppTheme';

const OfflineSyncScreen: React.FC = () => {
  const { pendingSyncCount, syncPendingData } = useAppState();
  const { colors } = useAppTheme();
  const network = useNetInfo();
  const [syncing, setSyncing] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const online =
    network.isConnected === true && network.isInternetReachable !== false;

  const syncNow = async () => {
    setSyncing(true);
    setMessage(null);
    try {
      await syncPendingData();
      setMessage('Đồng bộ dữ liệu hoàn tất.');
    } catch (error: unknown) {
      setMessage(
        error instanceof Error ? error.message : 'Không thể đồng bộ dữ liệu.',
      );
    } finally {
      setSyncing(false);
    }
  };

  return (
    <SafeAreaView
      style={[styles.safeArea, { backgroundColor: colors.background }]}
      edges={['bottom']}
    >
      <View style={styles.content}>
        <View
          style={[
            styles.statusCard,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <View
            style={[
              styles.statusIcon,
              { backgroundColor: online ? '#DCFCE7' : '#FEF3C7' },
            ]}
          >
            <Ionicons
              name={online ? 'cloud-done-outline' : 'cloud-offline-outline'}
              size={24}
              color={online ? '#15803D' : '#B45309'}
            />
          </View>
          <View style={styles.statusInfo}>
            <Text style={[styles.statusTitle, { color: colors.text }]}>
              {online ? 'Đang Online' : 'Đang Offline'}
            </Text>
            <Text style={[styles.statusCaption, { color: colors.mutedText }]}>
              {online
                ? 'Có thể đồng bộ dữ liệu với máy chủ.'
                : 'Thay đổi sẽ được giữ trên thiết bị cho đến khi có mạng.'}
            </Text>
          </View>
        </View>

        <View
          style={[
            styles.queueCard,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <Text style={[styles.queueCount, { color: colors.text }]}>
            {pendingSyncCount}
          </Text>
          <Text style={[styles.queueLabel, { color: colors.secondaryText }]}>
            tác vụ đang chờ đồng bộ
          </Text>
          <Text style={[styles.queueHint, { color: colors.mutedText }]}>
            Bao gồm lượt đặt phòng, phòng yêu thích và bình luận chưa được gửi lên
            Firestore.
          </Text>
        </View>

        <TouchableOpacity
          style={[
            styles.syncButton,
            (!online || pendingSyncCount === 0 || syncing) && styles.disabledButton,
          ]}
          onPress={() => void syncNow()}
          disabled={!online || pendingSyncCount === 0 || syncing}
        >
          {syncing ? (
            <ActivityIndicator color="#FFFFFF" />
          ) : (
            <Ionicons name="sync-outline" size={19} color="#FFFFFF" />
          )}
          <Text style={styles.syncButtonText}>
            {syncing ? 'Đang đồng bộ...' : 'Đồng bộ ngay'}
          </Text>
        </TouchableOpacity>
        {message && (
          <Text style={[styles.message, { color: colors.secondaryText }]}>
            {message}
          </Text>
        )}
      </View>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  content: { padding: 16, gap: 14 },
  statusCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 15,
    borderWidth: 1,
    borderRadius: 16,
  },
  statusIcon: {
    width: 46,
    height: 46,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusInfo: { flex: 1 },
  statusTitle: { fontSize: 15, fontWeight: '700' },
  statusCaption: { marginTop: 4, fontSize: 12, lineHeight: 17 },
  queueCard: {
    alignItems: 'center',
    padding: 23,
    borderWidth: 1,
    borderRadius: 16,
  },
  queueCount: { fontSize: 38, fontWeight: '800' },
  queueLabel: { marginTop: 3, fontSize: 14, fontWeight: '600' },
  queueHint: { marginTop: 12, fontSize: 12, lineHeight: 18, textAlign: 'center' },
  syncButton: {
    minHeight: 50,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 9,
    borderRadius: 13,
    backgroundColor: '#2563EB',
  },
  disabledButton: { backgroundColor: '#9CA3AF' },
  syncButtonText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
  message: { fontSize: 13, textAlign: 'center' },
});

export default OfflineSyncScreen;
