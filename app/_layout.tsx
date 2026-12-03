import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as Notifications from 'expo-notifications';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { Stack, useGlobalSearchParams, usePathname, useRouter, useSegments } from 'expo-router';
import Head from 'expo-router/head';
import {
  AppState,
  Platform,
  StyleSheet,
  StatusBar,
  View,
} from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useFonts } from 'expo-font';
import {
  Ionicons,
  MaterialCommunityIcons,
  FontAwesome,
} from '@expo/vector-icons';

import {
  AppSessionProvider,
} from '@/features/account/context/AppSessionContext';
import { useAppSession } from '@/features/account/hooks/useAppSession';
import { AppColors } from '@/constants/theme';
import { AppearanceProvider } from '@/features/appearance/context/AppearanceContext';
import { useAppTheme } from '@/features/appearance/hooks/useAppTheme';
import { AppErrorBoundary } from '@/components/AppErrorBoundary';
import { installGlobalErrorReporting } from '@/utils/errorReporting';
import AppLaunchScreen from '@/components/AppLaunchScreen';
import FloatingLiveButton from '@/features/live/components/FloatingLiveButton';
import { configurePushPresentation, notificationDestination, refreshPushRegistration } from '@/features/notifications/services/pushNotifications';
import {
  configureTradeNotificationActions,
  handleTradeNotificationAction,
  isTradeNotificationAction,
} from '@/features/notifications/services/tradeNotificationActions';
import { supabase } from '@/utils/supabase';

configurePushPresentation();

export default function RootLayout() {
  return (
    <AppearanceProvider>
      <AppSessionProvider>
        <AppErrorBoundary>
          <RootLayoutContent />
        </AppErrorBoundary>
      </AppSessionProvider>
    </AppearanceProvider>
  );
}

function RootLayoutContent() {
  const { colors, resolvedMode, appearanceReady } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const rawSegments = useSegments();
  const globalParams = useGlobalSearchParams<{ inviteCode?: string }>();
  const pathname = usePathname();
  const router = useRouter();
  const [pendingNotificationDestination, setPendingNotificationDestination] = useState<{ route: string; leagueId: string | null } | null>(null);
  const handledNotificationIdsRef = useRef(new Set<string>());

  const {
    authInitialized,
    sessionActive,
    hasLeague,
    currentUserId,
    activeLeagueId,
    selectActiveLeague,
  } = useAppSession();

  const [fontsLoaded, fontError] = useFonts({
    ...Ionicons.font,
    ...MaterialCommunityIcons.font,
    ...FontAwesome.font,
  });

  // These must be declared here, inside RootLayoutContent,
  // but outside every useEffect.
  const fontsReady = fontsLoaded || Boolean(fontError);
  const membershipReady = !sessionActive || hasLeague !== null;

  const appReady =
    appearanceReady &&
    authInitialized &&
    fontsReady &&
    membershipReady;

  useEffect(() => {
    if (Platform.OS === 'web') return;

    const handleAppStateChange = (nextState: string) => {
      if (nextState === 'active') {
        supabase.auth.startAutoRefresh();
        if (!supabase.realtime.isConnected()) {
          supabase.realtime.connect();
        }
      } else {
        supabase.auth.stopAutoRefresh();
      }
    };

    handleAppStateChange(AppState.currentState);
    const subscription = AppState.addEventListener('change', handleAppStateChange);

    return () => {
      subscription.remove();
      supabase.auth.stopAutoRefresh();
    };
  }, []);

  useEffect(() => {
    if (!appReady || !sessionActive || !currentUserId) return;
    void refreshPushRegistration(currentUserId);
  }, [appReady, currentUserId, sessionActive]);

  useEffect(() => {
    if (Platform.OS === 'web') return;
    void configureTradeNotificationActions().catch(error => {
      console.warn('[TRADE NOTIFICATION ACTIONS] Setup failed', error);
    });

    const queueNotificationRoute = (notification: Notifications.Notification) => {
      const notificationId = notification.request.identifier;
      if (handledNotificationIdsRef.current.has(notificationId)) return;
      const destination = notificationDestination(notification);
      if (!destination) return;
      handledNotificationIdsRef.current.add(notificationId);
      setPendingNotificationDestination(destination);
    };
    const handleNotificationResponse = (response: Notifications.NotificationResponse) => {
      if (isTradeNotificationAction(response)) {
        void handleTradeNotificationAction(response);
        Notifications.clearLastNotificationResponse();
        return;
      }
      queueNotificationRoute(response.notification);
      Notifications.clearLastNotificationResponse();
    };
    const initialResponse = Notifications.getLastNotificationResponse();
    if (initialResponse?.notification) {
      handleNotificationResponse(initialResponse);
    }
    const subscription = Notifications.addNotificationResponseReceivedListener(response => {
      handleNotificationResponse(response);
    });
    return () => subscription.remove();
  }, []);

  // A notification can wake the app before authentication, league membership and
  // tab navigation are ready. It can also belong to another one of the user's
  // leagues, so switch that context before navigating. This keeps every screen
  // in the destination tree aligned with the notification's league.
  useEffect(() => {
    if (!appReady || !sessionActive || !hasLeague) return;
    const destination = pendingNotificationDestination;
    if (!destination) return;

    let cancelled = false;
    let navigationFrame: ReturnType<typeof requestAnimationFrame> | null = null;

    const navigateFromNotification = async () => {
      try {
        if (destination.leagueId && destination.leagueId !== activeLeagueId) {
          await selectActiveLeague(destination.leagueId);
        }

        if (cancelled) return;
        setPendingNotificationDestination(null);
        // navigate reuses the existing tab navigator. replace can instead
        // mount a second tab tree when a notification opens a nested screen.
        navigationFrame = requestAnimationFrame(() => router.navigate(destination.route as any));
      } catch (error) {
        // A stale membership must not leave navigation wedged or surface as a
        // rendering failure. The user remains safely in their current league.
        console.warn('[NOTIFICATION NAVIGATION] Unable to open destination', error);
        if (!cancelled) setPendingNotificationDestination(null);
      }
    };

    void navigateFromNotification();
    return () => {
      cancelled = true;
      if (navigationFrame) cancelAnimationFrame(navigationFrame);
    };
  }, [activeLeagueId, appReady, hasLeague, pendingNotificationDestination, router, selectActiveLeague, sessionActive]);

  useEffect(() => installGlobalErrorReporting(() => pathname), [pathname]);

  // Inject vector icon font declarations for Expo Web.
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') {
      return;
    }

    const existingStyle = document.getElementById(
      'expo-vector-icon-font-styles'
    );

    if (existingStyle) {
      return;
    }

    const iconFontStyles = `
      @font-face {
        font-family: 'Ionicons';
        src: url(${require('@expo/vector-icons/build/vendor/react-native-vector-icons/Fonts/Ionicons.ttf')}) format('truetype');
      }

      @font-face {
        font-family: 'MaterialCommunityIcons';
        src: url(${require('@expo/vector-icons/build/vendor/react-native-vector-icons/Fonts/MaterialCommunityIcons.ttf')}) format('truetype');
      }

      @font-face {
        font-family: 'FontAwesome';
        src: url(${require('@expo/vector-icons/build/vendor/react-native-vector-icons/Fonts/FontAwesome.ttf')}) format('truetype');
      }
    `;

    const style = document.createElement('style');
    style.id = 'expo-vector-icon-font-styles';
    style.type = 'text/css';
    style.appendChild(document.createTextNode(iconFontStyles));

    document.head.appendChild(style);
  }, []);

  // Global authentication and league-membership route guard.
  useEffect(() => {
    if (!appReady) {
      return;
    }

    const segments = rawSegments as string[];
    const currentSegment = segments[0] ?? '';
    const currentSubSegment = segments[1] ?? '';

    const inAuthGroup = currentSegment === '(auth)';
    const isPublicLegalRoute =
      currentSegment === 'privacy' ||
      currentSegment === 'delete-account' ||
      currentSegment === 'community-guidelines' ||
      currentSegment === 'help';

    if (isPublicLegalRoute) {
      return;
    }

    const isActivelyOnboarding =
      currentSubSegment === 'onboarding' ||
      currentSubSegment === 'league-onboarding' ||
      currentSubSegment === 'create-league' ||
      currentSubSegment === 'join-league' ||
      currentSubSegment === 'register' ||
      (currentSubSegment === 'login' && Boolean(globalParams.inviteCode)) ||
      currentSubSegment === 'forgot-password' ||
      currentSubSegment === 'reset-password';

    if (!sessionActive) {
      // A signed-out visitor following a league invitation needs an account
      // before the join form can submit. Preserve the code throughout auth.
      if (globalParams.inviteCode && currentSubSegment === 'join-league') {
        router.replace({
          pathname: '/(auth)/register',
          params: { inviteCode: String(globalParams.inviteCode) },
        });
        return;
      }

      if (!inAuthGroup) {
        router.replace({
          pathname: '/(auth)/login',
          params: globalParams.inviteCode ? { inviteCode: String(globalParams.inviteCode) } : {},
        });
      }

      return;
    }

    if (!hasLeague) {
      if (!isActivelyOnboarding) {
        router.replace('/(auth)/onboarding');
      }

      return;
    }

   if (inAuthGroup && !isActivelyOnboarding) {
      router.replace('/(tabs)/dashboard');
    }
  }, [
    appReady,
    hasLeague,
    globalParams.inviteCode,
    rawSegments,
    router,
    sessionActive,
  ]);

  return (
    <GestureHandlerRootView style={styles.root}>
      <SafeAreaProvider>
        <Head>
          <link rel="manifest" href="/manifest.webmanifest?v=20260814" />
          <link rel="icon" type="image/png" sizes="32x32" href="/favicon-32.png?v=20260814" />
          <link rel="icon" type="image/png" sizes="16x16" href="/favicon-16.png?v=20260814" />
          <link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon-20260813.png" />
          <meta name="theme-color" content="#0A1F14" />
          <meta name="apple-mobile-web-app-capable" content="yes" />
          <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
        </Head>
        <StatusBar
          barStyle={resolvedMode === 'dark' ? 'light-content' : 'dark-content'}
          backgroundColor={colors.backgroundDeep}
        />
        <Stack
          screenOptions={{
            headerStyle: {
              backgroundColor: colors.backgroundDeep,
            },
            headerShadowVisible: false,
            headerTintColor: colors.textPrimary,
            contentStyle: { backgroundColor: colors.background },
            headerTitleStyle: {
              fontWeight: '900',
              fontSize: 15,
            },
            animation: 'slide_from_right',
          }}
        >
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="live-centre" options={{ headerShown: false }} />
          <Stack.Screen name="notifications" options={{ headerShown: false }} />
          <Stack.Screen name="privacy" options={{ headerShown: false }} />
          <Stack.Screen name="delete-account" options={{ headerShown: false }} />
          <Stack.Screen name="community-guidelines" options={{ headerShown: false }} />
          <Stack.Screen name="help" options={{ headerShown: false }} />
          <Stack.Screen name="league-lounge" options={{ headerShown: false }} />
          <Stack.Screen name="league-selector" options={{ headerShown: false, presentation: 'transparentModal', animation: 'fade' }} />
          <Stack.Screen name="league-chronicle" options={{ headerShown: false }} />
          <Stack.Screen name="scoring-guide" options={{ headerShown: false }} />
          <Stack.Screen name="(auth)/create-league" options={{ title: 'CREATE LEAGUE' }} />
          <Stack.Screen name="(auth)/join-league" options={{ title: 'JOIN LEAGUE' }} />
          <Stack.Screen name="(auth)/forgot-password" options={{ title: 'RESET PASSWORD' }} />
          <Stack.Screen name="(auth)/reset-password" options={{ title: 'RESET PASSWORD' }} />
          <Stack.Screen name="(admin)/league-announcements" options={{ headerShown: false }} />
          <Stack.Screen name="(admin)/cup-wizard" options={{ title: 'CREATE CUP' }} />
          <Stack.Screen name="draft-room/index" options={{ headerShown: false }} />
        </Stack>

        {appReady && <FloatingLiveButton />}

        {resolvedMode === 'dark' && (
          <View pointerEvents="none" style={styles.edgeHighlight} />
        )}

        {!appReady && (
          <AppLaunchScreen />
        )}
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const createStyles = (colors: AppColors) => StyleSheet.create({
  root: {
    flex: 1,
    position: 'relative',
  },
  // Keep this at the screen level: one quiet premium edge rather than a
  // distracting outline around every card. Light mode remains untouched.
  edgeHighlight: {
    position: 'absolute',
    top: 5,
    right: 5,
    bottom: 5,
    left: 5,
    borderWidth: 1,
    borderColor: 'rgba(0, 242, 122, 0.24)',
    borderRadius: 22,
    shadowColor: colors.accent,
    shadowOpacity: 0.2,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 0 },
    opacity: 0.85,
    zIndex: 1000,
  },
});
