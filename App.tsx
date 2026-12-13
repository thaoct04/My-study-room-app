// App.tsx - Root component của ứng dụng

// Bao bọc toàn bộ app trong NavigationContainer và SafeAreaProvider
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { DarkTheme, DefaultTheme, NavigationContainer } from '@react-navigation/native';
import { onAuthStateChanged, User } from 'firebase/auth';
import Toast from 'react-native-toast-message';
import AppNavigator from './src/navigation/AppNavigator';
import { AppStateProvider } from './src/context/AppStateContext';
import AuthScreen from './src/screens/AuthScreen';
import WelcomeScreen from './src/screens/WelcomeScreen';
import { auth } from './src/config/firebase';
import { CreateBooking } from './src/domain/UseCases/CreateBooking';
import { LocalBookingRepositoryImpl } from './src/data/repositories/LocalBookingRepositoryImpl';
import { ScanIdCardUseCase } from './src/domain/UseCases/ScanIdCardUseCase';
import { MlKitOcrRepositoryImpl } from './src/data/repositories/MlKitOcrRepositoryImpl';
import { AppThemeProvider, useAppTheme } from './src/presentation/theme/useAppTheme';

import { updateAllRoomsTimeSlots } from './src/utils/seedTimeSlots';

const bookingRepository = new LocalBookingRepositoryImpl();
const createBookingUseCase = new CreateBooking(bookingRepository);
const scanIdCardUseCase = new ScanIdCardUseCase(new MlKitOcrRepositoryImpl());
const WELCOME_STORAGE_KEY = 'has-seen-welcome-screen';

export default function App() {
  return (
    <SafeAreaProvider>
      <AppThemeProvider>
        <AppContent />
      </AppThemeProvider>
    </SafeAreaProvider>
  );
}

const AppContent: React.FC = () => {
  const { isDark, colors } = useAppTheme();
  const [user, setUser] = useState<User | null>(null);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [checkingWelcome, setCheckingWelcome] = useState(true);
  const [showWelcome, setShowWelcome] = useState(false);

  useEffect(() => {
    // updateAllRoomsTimeSlots().catch((err) =>
    //   console.error("Lỗi tự động seed timeSlots:", err)
    // );

    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setCheckingAuth(false);
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    let isMounted = true;
    AsyncStorage.getItem(WELCOME_STORAGE_KEY)
      .then((hasSeenWelcome) => {
        if (isMounted) {
          setShowWelcome(hasSeenWelcome !== 'true');
        }
      })
      .catch((error: unknown) => {
        console.error('Could not load welcome screen preference:', error);
        if (isMounted) {
          setShowWelcome(true);
        }
      })
      .finally(() => {
        if (isMounted) {
          setCheckingWelcome(false);
        }
      });

    return () => {
      isMounted = false;
    };
  }, []);

  const handleGetStarted = () => {
    setShowWelcome(false);
    void AsyncStorage.setItem(WELCOME_STORAGE_KEY, 'true').catch(
      (error: unknown) => {
        console.error('Could not save welcome screen preference:', error);
      },
    );
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      {checkingAuth || checkingWelcome ? (
        <View style={[styles.loading, { backgroundColor: colors.background }]}>
          <ActivityIndicator size="large" color="#2563EB" />
        </View>
      ) : user ? (
        <AppStateProvider
          key={user.uid}
          bookingRepository={bookingRepository}
          createBookingUseCase={createBookingUseCase}
          scanIdCardUseCase={scanIdCardUseCase}
        >
          <NavigationContainer theme={isDark ? DarkTheme : DefaultTheme}>
            <AppNavigator />
          </NavigationContainer>
        </AppStateProvider>
      ) : showWelcome ? (
        <WelcomeScreen onGetStarted={handleGetStarted} />
      ) : (
        <AuthScreen onViewIntroduction={() => setShowWelcome(true)} />
      )}

      {/* ĐẶT TOAST Ở ĐÂY - DÒNG CUỐI CÙNG TRƯỚC SAFEAREAPROVIDER */}
      <Toast />
    </View>
  );
};

const styles = StyleSheet.create({
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F9FAFB' },
});