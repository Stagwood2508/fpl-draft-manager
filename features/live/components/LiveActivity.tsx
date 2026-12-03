import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import PlayerCardModal from '@/components/PlayerCardModal';
import PlayerHeadshot from '@/components/PlayerHeadshot';
import { AppColors } from '@/constants/theme';
import { useAppSession } from '@/features/account/hooks/useAppSession';
import { useAppTheme } from '@/features/appearance/hooks/useAppTheme';
import { supabase } from '@/utils/supabase';

type EventKind = 'GOAL' | 'ASSIST' | 'SAVE_POINT' | 'DEFCON' | 'YELLOW_CARD' | 'RED_CARD';
type Activity = { event_id: number; detected_at: string; player_id: number; player_name: string; player_code: number | null; photo_code: number | null; team_id: number | null; manager_id: string; manager_name: string; event_type: EventKind; points_value: number; was_starting: boolean | null };
const eventLabels: Record<EventKind, string> = { GOAL: 'GOAL', ASSIST: 'ASSIST', SAVE_POINT: 'SAVE POINT', DEFCON: 'DEFCON MILESTONE', YELLOW_CARD: 'YELLOW CARD', RED_CARD: 'RED CARD' };

export default function LiveActivity() {
  const { activeLeagueId, currentUserId } = useAppSession();
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [events, setEvents] = useState<Activity[]>([]);
  const [week, setWeek] = useState<number | null>(null);
  const [filter, setFilter] = useState<'ALL' | 'MINE'>('ALL');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const request = useRef(0);

  const load = useCallback(async (background = false) => {
    const id = ++request.current;
    if (!activeLeagueId) { setEvents([]); setLoading(false); return; }
    if (!background) setLoading(true);
    try {
      const { data: weeks, error: weekError } = await supabase.from('league_gameweeks').select('gameweek, is_current, is_finished, gw_deadline').eq('league_id', activeLeagueId).order('gameweek');
      if (weekError) throw weekError;
      const now = Date.now();
      const active = (weeks || []).find(row => row.is_current) || (weeks || []).find(row => !row.is_finished && row.gw_deadline && Date.parse(row.gw_deadline) <= now) || (weeks || []).find(row => !row.is_finished);
      if (!active) { if (id === request.current) { setEvents([]); setWeek(null); setError(null); } return; }
      const gameweek = Number(active.gameweek);
      const { data, error: activityError } = await supabase.rpc('get_league_live_activity', { p_league_id: activeLeagueId, p_gameweek: gameweek });
      if (activityError) throw activityError;
      if (id !== request.current) return;
      setWeek(gameweek); setEvents((data || []) as Activity[]); setError(null);
    } catch (cause: any) { if (id === request.current) setError(cause?.message || 'Activity could not be loaded.'); }
    finally { if (id === request.current) { setLoading(false); setRefreshing(false); } }
  }, [activeLeagueId]);

  useEffect(() => {
    setEvents([]); setWeek(null); void load();
    const timer = setInterval(() => void load(true), 30000);
    return () => { request.current++; clearInterval(timer); };
  }, [load]);

  const visible = filter === 'MINE' ? events.filter(event => event.manager_id === currentUserId) : events;
  const renderEvent = ({ item }: { item: Activity }) => {
    const isCard = item.event_type === 'YELLOW_CARD' || item.event_type === 'RED_CARD';
    const icon = item.event_type === 'GOAL' ? 'football-outline' : item.event_type === 'ASSIST' ? 'arrow-redo-outline' : item.event_type === 'DEFCON' ? 'shield-checkmark-outline' : item.event_type === 'SAVE_POINT' ? 'hand-left-outline' : 'stop';
    const iconColor = item.event_type === 'YELLOW_CARD' ? '#e5b327' : item.event_type === 'RED_CARD' ? colors.danger : colors.accent;
    const time = new Date(item.detected_at);
    const points = Number(item.points_value || 0);
    const milestone = item.event_type === 'SAVE_POINT' || item.event_type === 'DEFCON';
    return <TouchableOpacity style={styles.event} onPress={() => setSelected(item.player_id)} accessibilityLabel={`${eventLabels[item.event_type]}, ${item.player_name}, ${item.manager_name}, ${points} points`}>
      <View style={styles.timeline}><View style={[styles.icon, isCard && { backgroundColor: colors.surfaceMuted }]}><Ionicons name={icon} size={17} color={iconColor} /></View><View style={styles.line} /></View>
      <View style={styles.card}><View style={styles.eventTop}><Text style={[styles.eventType, { color: iconColor }]}>{eventLabels[item.event_type]}</Text><Text style={styles.time}>{Number.isNaN(time.getTime()) ? 'UPDATE' : time.toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</Text></View>
        <View style={styles.playerRow}><View style={styles.photo}><PlayerHeadshot code={item.player_code} photoCode={item.photo_code} teamId={item.team_id} style={styles.headshot} fallbackSize={30} /></View><View style={styles.identity}><Text style={styles.playerName} numberOfLines={1}>{item.player_name}</Text><Text style={styles.owner} numberOfLines={1}>{item.manager_name}{item.manager_id === currentUserId ? ' · YOU' : ''}{item.was_starting === null ? '' : item.was_starting ? ' · STARTING XI' : ' · BENCH'}</Text></View><View style={styles.points}><Text style={[styles.pointsText, { color: points < 0 ? colors.danger : colors.accent }]}>{points > 0 ? '+' : ''}{points}</Text><Text style={styles.pointsLabel}>{milestone ? 'PTS TOTAL' : 'PTS'}</Text></View></View>
      </View>
    </TouchableOpacity>;
  };
  return <View style={styles.container}>
    <View style={styles.filterRow}><View style={styles.filterGroup}>{([{ key: 'ALL', label: 'ALL MANAGERS' }, { key: 'MINE', label: 'MY TEAM' }] as const).map(option => <TouchableOpacity key={option.key} style={[styles.filter, filter === option.key && styles.filterActive]} onPress={() => setFilter(option.key)} accessibilityRole="button" accessibilityState={{ selected: filter === option.key }}><Text style={[styles.filterText, filter === option.key && styles.filterTextActive]}>{option.label}</Text></TouchableOpacity>)}</View><Text style={styles.gw}>{week ? `GW ${week}` : ''}</Text></View>
    <Text style={styles.explainer}>Newest updates first. Times show when the app received an update, not the minute it happened. Cards are recorded from when this feature was introduced. Scores may change after corrections.</Text>
    {error && <TouchableOpacity style={styles.error} onPress={() => void load()} accessibilityRole="button"><Text style={styles.errorText}>Activity couldn’t refresh. Tap to retry.</Text></TouchableOpacity>}
    {loading ? <View style={styles.center}><ActivityIndicator color={colors.accent} /></View> : <FlatList data={visible} keyExtractor={item => String(item.event_id)} renderItem={renderEvent} contentContainerStyle={visible.length ? styles.list : styles.emptyList} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); void load(true); }} tintColor={colors.accent} />} ListEmptyComponent={<View style={styles.empty}><Ionicons name="pulse-outline" size={28} color={colors.textMuted} /><Text style={styles.emptyTitle}>{filter === 'MINE' ? 'No updates for your team yet' : 'No scoring activity yet'}</Text><Text style={styles.emptyText}>Events will appear here as updates arrive.</Text></View>} />}
    <PlayerCardModal visible={selected !== null} playerId={selected} leagueId={activeLeagueId} currentGameweek={week || 1} onClose={() => setSelected(null)} />
  </View>;
}

const createStyles = (c: AppColors) => StyleSheet.create({
  container: { flex: 1, backgroundColor: c.background }, filterRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 12, paddingTop: 10 }, filterGroup: { flexDirection: 'row', backgroundColor: c.surface, borderWidth: 1, borderColor: c.border, borderRadius: 8, padding: 3 }, filter: { paddingHorizontal: 11, paddingVertical: 8, borderRadius: 6 }, filterActive: { backgroundColor: c.accentSoft }, filterText: { color: c.textMuted, fontWeight: '900', fontSize: 9 }, filterTextActive: { color: c.accent }, gw: { color: c.textMuted, fontWeight: '900', fontSize: 10 }, explainer: { color: c.textMuted, fontSize: 10, lineHeight: 15, paddingHorizontal: 14, paddingVertical: 9 }, center: { flex: 1, alignItems: 'center', justifyContent: 'center' }, list: { paddingHorizontal: 12, paddingTop: 4, paddingBottom: 25 }, emptyList: { flexGrow: 1 }, empty: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 25, gap: 8 }, emptyTitle: { color: c.textPrimary, fontSize: 15, fontWeight: '900', textAlign: 'center' }, emptyText: { color: c.textMuted, fontSize: 12, textAlign: 'center' }, error: { marginHorizontal: 12, padding: 10, backgroundColor: c.dangerSoft, borderRadius: 8 }, errorText: { color: c.danger, fontSize: 11, fontWeight: '700' }, event: { flexDirection: 'row', gap: 9 }, timeline: { width: 30, alignItems: 'center' }, icon: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: c.accentSoft }, line: { width: 1, flex: 1, backgroundColor: c.border, minHeight: 10 }, card: { flex: 1, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border, borderRadius: 10, padding: 10, marginBottom: 9 }, eventTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }, eventType: { fontWeight: '900', fontSize: 10, letterSpacing: 0.4 }, time: { color: c.textMuted, fontSize: 9, fontWeight: '700' }, playerRow: { flexDirection: 'row', alignItems: 'center', marginTop: 8, gap: 8 }, photo: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'flex-end', overflow: 'hidden', backgroundColor: c.surfaceMuted }, headshot: { width: 38, height: 38 }, identity: { flex: 1, minWidth: 0 }, playerName: { color: c.textPrimary, fontSize: 13, fontWeight: '900' }, owner: { color: c.textMuted, fontSize: 10, fontWeight: '700', marginTop: 3 }, points: { alignItems: 'center' }, pointsText: { fontSize: 16, fontWeight: '900' }, pointsLabel: { color: c.textMuted, fontSize: 8, fontWeight: '800' },
});
