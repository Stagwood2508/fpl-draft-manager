import React, { useMemo, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import LeagueMatches from '@/features/live/components/LeagueMatches';
import LeagueStandings from '@/features/live/components/LeagueStandings';
import LiveActivity from '@/features/live/components/LiveActivity';
import { useAppTheme } from '@/features/appearance/hooks/useAppTheme';
import { AppColors } from '@/constants/theme';

export default function LiveCentreScreen() {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { state } = useLocalSearchParams<{ state?: string }>();
  const [section, setSection] = useState<'MATCHES' | 'TABLE' | 'ACTIVITY'>('MATCHES');
  return <View style={[styles.container, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
    <View style={styles.header}>
      <TouchableOpacity onPress={() => router.canGoBack() ? router.back() : router.replace('/(tabs)/dashboard')} accessibilityLabel="Close live centre" style={styles.back}><Ionicons name="arrow-back" size={22} color={colors.textPrimary} /></TouchableOpacity>
      <View style={styles.titleArea}><Text style={styles.eyebrow}>MATCHDAY</Text><Text style={styles.title}>Live centre</Text></View>
      <View style={styles.badge}><View style={styles.dot} /><Text style={styles.badgeText}>{state === 'checking' ? 'SCORES CHECKING' : 'LIVE SCORES'}</Text></View>
    </View>
    <Text style={styles.caption}>Scores and standings remain provisional until confirmed.</Text>
    <View style={styles.tabs} accessibilityRole="tablist">
      {([{ key: 'MATCHES', label: 'MATCHES' }, { key: 'TABLE', label: 'LIVE TABLE' }, { key: 'ACTIVITY', label: 'ACTIVITY' }] as const).map(item => <TouchableOpacity key={item.key} accessibilityRole="tab" accessibilityState={{ selected: section === item.key }} onPress={() => setSection(item.key)} style={[styles.tab, section === item.key && styles.activeTab]}><Text style={[styles.tabText, section === item.key && styles.activeText]}>{item.label}</Text></TouchableOpacity>)}
    </View>
    <View style={styles.body}>{section === 'MATCHES' ? <LeagueMatches liveCentre /> : section === 'TABLE' ? <LeagueStandings liveCentre /> : <LiveActivity />}</View>
  </View>;
}

const createStyles = (colors: AppColors) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background }, header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingTop: 8, paddingBottom: 8, gap: 10, backgroundColor: colors.backgroundDeep }, back: { width: 38, height: 40, alignItems: 'center', justifyContent: 'center' }, titleArea: { flex: 1 }, eyebrow: { color: colors.accent, fontSize: 9, fontWeight: '900', letterSpacing: 0.8 }, title: { color: colors.textPrimary, fontSize: 20, fontWeight: '900' }, badge: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingVertical: 6, paddingHorizontal: 8, backgroundColor: colors.dangerSoft, borderRadius: 14 }, dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.danger }, badgeText: { color: colors.danger, fontSize: 9, fontWeight: '900' }, caption: { color: colors.textMuted, fontSize: 10, paddingHorizontal: 16, paddingVertical: 7, backgroundColor: colors.backgroundDeep }, tabs: { flexDirection: 'row', backgroundColor: colors.backgroundDeep, borderBottomWidth: 1, borderBottomColor: colors.border }, tab: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 44, borderBottomWidth: 3, borderBottomColor: 'transparent' }, activeTab: { borderBottomColor: colors.accent }, tabText: { color: colors.textMuted, fontSize: 11, fontWeight: '900' }, activeText: { color: colors.accent }, body: { flex: 1 },
});
