import React, { useState } from 'react';
import {
  ImageBackground,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaView } from 'react-native-safe-area-context';

interface WelcomeScreenProps {
  onGetStarted: () => void;
}

const WelcomeScreen: React.FC<WelcomeScreenProps> = ({ onGetStarted }) => {
  const [imageFailed, setImageFailed] = useState(false);

  return (
    <ImageBackground
      source={{
        uri: 'https://images.unsplash.com/photo-1497366754035-f200968a6e72?auto=format&fit=crop&w=1400&q=85',
      }}
      resizeMode="cover"
      style={styles.background}
      onError={() => setImageFailed(true)}
    >
      <View style={styles.shade} />
      {imageFailed && (
        <View style={styles.imageFallback}>
          <Ionicons name="library-outline" size={120} color="rgba(255,255,255,0.12)" />
        </View>
      )}
      <SafeAreaView style={styles.safeArea}>
        <StatusBar style="light" />
        <View style={styles.brand}>
          <View style={styles.brandIcon}>
            <Ionicons name="library" size={19} color="#FFFFFF" />
          </View>
          <Text style={styles.brandName}>STUDY ROOM</Text>
        </View>

        <View style={styles.bottomContent}>
          <View style={styles.card}>
            <View style={styles.eyebrow}>
              <View style={styles.eyebrowDot} />
              <Text style={styles.eyebrowText}>KHÔNG GIAN CỦA BẠN</Text>
            </View>
            <Text style={styles.title}>
              Học tập tốt hơn,{'\n'}bắt đầu từ đây.
            </Text>
            <Text style={styles.description}>
              Tìm và đặt phòng học phù hợp để mỗi giờ học đều thật tập trung.
            </Text>

            <Pressable
              style={({ pressed }) => [
                styles.button,
                pressed && styles.buttonPressed,
              ]}
              onPress={onGetStarted}
              accessibilityRole="button"
              accessibilityLabel="Bắt đầu khám phá phòng học"
            >
              <Text style={styles.buttonText}>Bắt đầu khám phá</Text>
              <Ionicons name="arrow-forward" size={19} color="#FFFFFF" />
            </Pressable>
            <Text style={styles.footerText}>Không gian tốt. Ý tưởng lớn.</Text>
          </View>
        </View>
      </SafeAreaView>
    </ImageBackground>
  );
};

const styles = StyleSheet.create({
  background: {
    flex: 1,
    backgroundColor: '#123E3C',
  },
  shade: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(5, 23, 30, 0.3)',
  },
  imageFallback: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#123E3C',
  },
  safeArea: {
    flex: 1,
    justifyContent: 'space-between',
    paddingHorizontal: 22,
    paddingBottom: 10,
  },
  brand: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    marginTop: 8,
    paddingHorizontal: 13,
    paddingVertical: 9,
    borderRadius: 24,
    backgroundColor: 'rgba(7, 27, 31, 0.45)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.24)',
  },
  brandIcon: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#1C8C7A',
    marginRight: 9,
  },
  brandName: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 1.5,
  },
  bottomContent: {
    width: '100%',
  },
  card: {
    padding: 23,
    borderRadius: 26,
    backgroundColor: 'rgba(5, 29, 34, 0.78)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.2)',
  },
  eyebrow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 15,
  },
  eyebrowDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: '#61D9B6',
    marginRight: 8,
  },
  eyebrowText: {
    color: '#B9E9DA',
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.4,
  },
  title: {
    color: '#FFFFFF',
    fontSize: 37,
    lineHeight: 43,
    fontWeight: '800',
    letterSpacing: -0.8,
  },
  description: {
    color: 'rgba(255,255,255,0.78)',
    fontSize: 15,
    lineHeight: 23,
    marginTop: 12,
    marginBottom: 21,
  },
  button: {
    minHeight: 54,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    borderRadius: 16,
    backgroundColor: '#168A78',
  },
  buttonPressed: {
    opacity: 0.82,
  },
  buttonText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  footerText: {
    color: 'rgba(255,255,255,0.58)',
    fontSize: 12,
    textAlign: 'center',
    marginTop: 17,
  },
});

export default WelcomeScreen;
