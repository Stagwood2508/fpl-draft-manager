import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import LivePlayerBreakdownModal, { LivePlayerScore } from '@/components/LivePlayerBreakdownModal';
import { useAppTheme } from '@/features/appearance/hooks/useAppTheme';
import { supabase } from '@/utils/supabase';

type Props = { leagueId: string; gameweek: number; fixtureId: string; homeName: string; awayName: string; initialSide?: 'HOME' | 'AWAY'; isLeagueAverage?: boolean };
const positions: Record<string, number> = { '1': 1, GK: 1, GKP: 1, '2': 2, DEF: 2, '3': 3, MID: 3, '4': 4, FWD: 4 };

export default function DashboardMatchPoints({ leagueId, gameweek, fixtureId, homeName, awayName, initialSide = 'HOME', isLeagueAverage }: Props) {
  const { colors } = useAppTheme();
  const [side, setSide] = useState<'HOME' | 'AWAY'>(initialSide);
  const [players, setPlayers] = useState<LivePlayerScore[]>([]);
  const [selected, setSelected] = useState<LivePlayerScore | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  const styles = useMemo(() => StyleSheet.create({
    container: { backgroundColor: colors.backgroundElevated, borderTopWidth: 1, borderColor: colors.border, padding: 12 },
    tabs: { flexDirection: 'row', gap: 8, marginBottom: 10 },
    tab: { flex: 1, padding: 9, borderRadius: 7, backgroundColor: colors.surfaceMuted, alignItems: 'center' },
    active: { backgroundColor: colors.accentSoft, borderWidth: 1, borderColor: colors.accent },
    tabText: { color: colors.textMuted, fontSize: 11, fontWeight: '800' },
    activeText: { color: colors.accent },
    row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: colors.border },
    copy: { flex: 1 }, name: { color: colors.textPrimary, fontWeight: '700', fontSize: 13 },
    detail: { color: colors.textMuted, fontSize: 10, marginTop: 2 },
    points: { color: colors.accent, fontWeight: '900', fontSize: 14 },
    note: { color: colors.textMuted, textAlign: 'center', padding: 12, fontSize: 12 },
    bench: { color: colors.textMuted, fontSize: 10, fontWeight: '800', marginTop: 12 },
  }), [colors]);

  useEffect(() => {
    let active = true;
    const load = async (initial: boolean) => {
      if (initial) setLoading(true);
      const { data, error: requestError } = await supabase.rpc('get_league_gameweek_player_scores', { p_league_id: leagueId, p_gameweek: gameweek });
      if (!active) return;
      if (requestError) setError(true);
      else {
        setError(false);
        const rows = (data || []).filter((row: LivePlayerScore) => String(row.fixture_id) === String(fixtureId)) as LivePlayerScore[];
        setPlayers(rows);
        setSelected(current => current ? rows.find(row => row.player_id === current.player_id && row.fixture_side === current.fixture_side) || current : null);
      }
      setLoading(false);
    };
    void load(true);
    const interval = setInterval(() => void load(false), 30000);
    return () => { active = false; clearInterval(interval); };
  }, [leagueId, gameweek, fixtureId, retry]);

  const squad = players.filter(player => player.fixture_side === side).sort((a, b) =>
    Number(a.lineup_status === 'BENCH') - Number(b.lineup_status === 'BENCH') ||
    (positions[String(a.position).toUpperCase()] || 99) - (positions[String(b.position).toUpperCase()] || 99) || a.player_name.localeCompare(b.player_name));
  return <View style={styles.container}>
    <View style={styles.tabs}>{(['HOME', 'AWAY'] as const).map(value => <TouchableOpacity key={value} onPress={() => setSide(value)} accessibilityRole="button" accessibilityState={{ selected: side === value }} style={[styles.tab, side === value && styles.active]}><Text numberOfLines={1} style={[styles.tabText, side === value && styles.activeText]}>{value === 'HOME' ? homeName : awayName}</Text></TouchableOpacity>)}</View>
    {loading ? <ActivityIndicator color={colors.accent} /> : error ? <TouchableOpacity onPress={() => setRetry(value => value + 1)}><Text style={styles.note}>Could not load player points. Tap to try again.</Text></TouchableOpacity> : side === 'AWAY' && isLeagueAverage ? <Text style={styles.note}>League average is calculated from the other managers' scores.</Text> : squad.length === 0 ? <Text style={styles.note}>Player points are not available yet.</Text> : squad.map((player, index) => <React.Fragment key={`${player.fixture_side}-${player.player_id}`}>
      {player.lineup_status === 'BENCH' && (index === 0 || squad[index - 1].lineup_status !== 'BENCH') ? <Text style={styles.bench}>SUBSTITUTES</Text> : null}
      <TouchableOpacity style={styles.row} onPress={() => setSelected(player)} accessibilityLabel={`${player.player_name}, ${player.combined_points} points. View scoring breakdown`}>
        <View style={styles.copy}><Text style={styles.name}>{player.player_name}</Text><Text style={styles.detail}>{player.position} · {player.fpl_points} FPL + {player.defcon_points} DC</Text></View><Text style={styles.points}>{player.combined_points} pts</Text>
      </TouchableOpacity>
    </React.Fragment>)}
    <LivePlayerBreakdownModal visible={!!selected} player={selected} gameweek={gameweek} onClose={() => setSelected(null)} />
  </View>;
}
