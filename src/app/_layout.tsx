import React, { useEffect, useState } from 'react';
import { View, Platform, AppState } from 'react-native';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useFonts } from 'expo-font';
import { ReadexPro_400Regular, ReadexPro_500Medium, ReadexPro_600SemiBold, ReadexPro_700Bold } from '@expo-google-fonts/readex-pro';
import { BalooBhaijaan2_800ExtraBold } from '@expo-google-fonts/baloo-bhaijaan-2';
import { AmiriQuran_400Regular } from '@expo-google-fonts/amiri-quran';
import { useApp } from '../store/useApp';
import { useTheme } from '../theme';
import { startAuthListeners } from '../lib/authLinks';
import { startHabitsWidgetSync } from '../widgets/syncHabitsWidget';

SplashScreen.preventAutoHideAsync().catch(() => {});

export default function RootLayout() {
  const [loaded] = useFonts({
    ReadexPro_400Regular, ReadexPro_500Medium, ReadexPro_600SemiBold, ReadexPro_700Bold, BalooBhaijaan2_800ExtraBold, AmiriQuran_400Regular,
  });
  const [hydrated, setHydrated] = useState(useApp.persist.hasHydrated());
  useEffect(() => {
    const unsub = useApp.persist.onFinishHydration(() => setHydrated(true));
    if (useApp.persist.hasHydrated()) setHydrated(true);
    return unsub;
  }, []);
  const onboarded = useApp((s) => s.onboarded);
  const lang = useApp((s) => s.settings.lang);
  const purge = useApp((s) => s.purgeExpired);
  const th = useTheme();

  useEffect(() => { if (loaded && hydrated) SplashScreen.hideAsync().catch(() => {}); }, [loaded, hydrated]);
  useEffect(() => { if (hydrated) purge(); }, [hydrated]);
  // home-screen habits widget (iOS / Android; no-op on web)
  useEffect(() => { if (hydrated) startHabitsWidgetSync(); }, [hydrated]);
  const resetApp = useApp((s) => s.reset);
  useEffect(() => { if (hydrated && onboarded) useApp.getState().refreshSocial(); }, [hydrated, onboarded]);
  // a new day re-plans today and the coming days from what was actually done (missed or extra pages)
  useEffect(() => {
    if (!hydrated || !onboarded) return;
    useApp.getState().rebalance();
    const sub = AppState.addEventListener('change', (st) => { if (st === 'active') useApp.getState().rebalance(); });
    return () => sub.remove();
  }, [hydrated, onboarded]);
  useEffect(() => (hydrated ? startAuthListeners(() => { if (!useApp.getState().demoMode) resetApp(); }) : undefined), [hydrated]);
  useEffect(() => {
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      document.documentElement.lang = lang;
      document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
    }
  }, [lang]);

  if (!loaded || !hydrated) return <View style={{ flex: 1, backgroundColor: '#FFFBF3' }} />;

  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: th.bg }, animation: 'slide_from_right' }}>
        <Stack.Screen name="reset-password" />
        <Stack.Protected guard={!onboarded}>
          <Stack.Screen name="onboarding" />
        </Stack.Protected>
        <Stack.Protected guard={onboarded}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="day/[day]" />
          <Stack.Screen name="quran" />
          <Stack.Screen name="session/read" options={{ gestureEnabled: false }} />
          <Stack.Screen name="session/memorize" options={{ gestureEnabled: false }} />
          <Stack.Screen name="prayer" />
          <Stack.Screen name="plan" />
          <Stack.Screen name="new-month" />
          <Stack.Screen name="settings" />
          <Stack.Screen name="challenge/new" options={{ presentation: 'modal' }} />
          <Stack.Screen name="challenge/[id]" />
          <Stack.Screen name="moment/new" options={{ presentation: 'fullScreenModal', animation: 'slide_from_bottom' }} />
          <Stack.Screen name="moment/[id]" options={{ presentation: 'fullScreenModal', animation: 'fade' }} />
          <Stack.Screen name="friend/[id]" />
          <Stack.Screen name="add-friends" />
        </Stack.Protected>
      </Stack>
    </SafeAreaProvider>
  );
}
