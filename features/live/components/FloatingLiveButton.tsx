import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, AppState, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { usePathname, useRouter, useSegments } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppSession } from '@/features/account/hooks/useAppSession';
import { useAppTheme } from '@/features/appearance/hooks/useAppTheme';
import { supabase } from '@/utils/supabase';
import { GameweekPresentationState, resolveGameweekPresentationState } from '@/utils/gameweekPresentation';

export default function FloatingLiveButton() {
  const { sessionActive, activeLeagueId } = useAppSession();
  const { colors } = useAppTheme();
  const router = useRouter();
  const pathname = usePathname();
  const segments = useSegments() as string[];
  const insets = useSafeAreaInsets();
  const [status, setStatus] = useState<GameweekPresentationState | null>(null);
  const [reducedMotion, setReducedMotion] = useState(true);
  const pulse = useRef(new Animated.Value(1)).current;
  const styles = useMemo(() => StyleSheet.create({
    button: { position: 'absolute', right: 14, width: 58, height: 58, borderRadius: 29, backgroundColor: colors.danger, borderWidth: 2, borderColor: colors.background, alignItems: 'center', justifyContent: 'center', elevation: 8, shadowColor: '#000', shadowOpacity: 0.35, shadowRadius: 8, shadowOffset: { width: 0, height: 3 } },
    checking: { backgroundColor: colors.warning },
    inner: { alignItems: 'center', justifyContent: 'center', gap: 3 },
    dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#fff' },
    text: { color: '#fff', fontSize: 10, fontWeight: '900', letterSpacing: 0.4 },
    checkingText: { color: colors.backgroundDeep, fontSize: 8 },
  }), [colors]);

  useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled().then(value => { if (mounted) setReducedMotion(value); }).catch(() => {});
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setReducedMotion);
    return () => { mounted = false; subscription.remove(); };
  }, []);

  useEffect(() => {
    if (status !== 'LIVE' || reducedMotion) { pulse.setValue(1); return; }
    const animation = Animated.loop(Animated.sequence([
      Animated.timing(pulse, { toValue: 0.35, duration: 900, useNativeDriver: true }),
      Animated.timing(pulse, { toValue: 1, duration: 900, useNativeDriver: true }),
    ]));
    animation.start();
    return () => animation.stop();
  }, [pulse, reducedMotion, status]);

  useEffect(() => {
    let active = true;
    let request = 0;
    setStatus(null);
    if (!sessionActive || !activeLeagueId) return;
    const refresh = async () => {
      const id = ++request;
      const { data: weeks, error } = await supabase.from('league_gameweeks').select('gameweek, gw_deadline, is_current, is_finished').eq('league_id', activeLeagueId).order('gameweek');
      if (!active || id !== request || error) return;
      const now = Date.now();
      const week = (weeks || []).find(row => row.is_current) || (weeks || []).find(row => !row.is_finished && row.gw_deadline && Date.parse(row.gw_deadline) <= now) || (weeks || []).find(row => !row.is_finished);
      if (!week) { setStatus(null); return; }
      const { data: fixtures, error: fixtureError } = await supabase.from('fixtures').select('is_finished, is_finished_provisional').eq('gameweek', week.gameweek);
      if (!active || id !== request || fixtureError) return;
      setStatus(resolveGameweekPresentationState({ deadline: week.gw_deadline, isFinished: Boolean(week.is_finished), fixtures: fixtures || [], now }));
    };
    void refresh();
    const timer = setInterval(() => { if (AppState.currentState === 'active') void refresh(); }, 60000);
    const subscription = AppState.addEventListener('change', value => { if (value === 'active') void refresh(); });
    return () => { active = false; clearInterval(timer); subscription.remove(); };
  }, [activeLeagueId, sessionActive]);

  if (!sessionActive || !activeLeagueId || pathname === '/live-centre' || segments[0] === '(auth)' || (status !== 'LIVE' && status !== 'AWAITING_CONFIRMATION')) return null;
  const checking = status === 'AWAITING_CONFIRMATION';
  const aboveTabs = segments[0] === '(tabs)';
  return <TouchableOpacity onPress={() => router.push({ pathname: '/live-centre', params: { state: checking ? 'checking' : 'live' } } as any)} style={[styles.button, checking && styles.checking, { bottom: aboveTabs ? 70 + Math.max(insets.bottom, 8) : 16 + insets.bottom }]} accessibilityRole="button" accessibilityLabel={checking ? 'Open live centre, scores being checked' : 'Open live match centre'}>
    <View style={styles.inner}>{!checking && <Animated.View style={[styles.dot, { opacity: pulse }]} />}<Text style={[styles.text, checking && styles.checkingText]}>{checking ? 'CHECKING' : 'LIVE'}</Text></View>
  </TouchableOpacity>;
}
