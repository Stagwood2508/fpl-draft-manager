import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import LivePlayerBreakdownModal, { LivePlayerScore } from '@/components/LivePlayerBreakdownModal';
import { useAppTheme } from '@/features/appearance/hooks/useAppTheme';
import { supabase } from '@/utils/supabase';
import { ClubFixture, compareStartingPlayers } from '@/features/home/liveMatchComparison';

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
  const [fixtures, setFixtures] = useState<ClubFixture[]>([]);
  const [playerTeams, setPlayerTeams] = useState<Record<number, number | null>>({});
  const [comparisonError, setComparisonError] = useState(false);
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
    comparison: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: 8, padding: 10, marginBottom: 12 },
    comparisonHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: 6 },
    comparisonTeam: { flex: 1, color: colors.textPrimary, fontSize: 11, fontWeight: '800' },
    comparisonLabel: { width: 112, color: colors.textMuted, fontSize: 10, textAlign: 'center' },
    comparisonValue: { flex: 1, color: colors.textPrimary, fontSize: 12, fontWeight: '800', textAlign: 'center' },
    comparisonRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 4 },
    comparisonNote: { color: colors.textMuted, fontSize: 10, lineHeight: 15, marginTop: 8 },
  }), [colors]);

  useEffect(() => {
    let active = true;
    const load = async (initial: boolean) => {
      if (initial) setLoading(true);
      const [{ data, error: requestError }, fixtureResult] = await Promise.all([
        supabase.rpc('get_league_gameweek_player_scores', { p_league_id: leagueId, p_gameweek: gameweek }),
        supabase.from('fixtures').select('home_team_id, away_team_id, home_score, away_score, kickoff_time, is_finished, is_finished_provisional').eq('gameweek', gameweek),
      ]);
      if (!active) return;
      if (requestError) setError(true);
      else {
        setError(false);
        const rows = (data || []).filter((row: LivePlayerScore) => String(row.fixture_id) === String(fixtureId)) as LivePlayerScore[];
        const ids = [...new Set(rows.map(row => Number(row.player_id)).filter(Number.isFinite))];
        const teamResult = ids.length ? await supabase.from('players').select('id, team_id').in('id', ids) : { data: [], error: null };
        if (!active) return;
        setComparisonError(Boolean(fixtureResult.error || teamResult.error));
        if (!fixtureResult.error && !teamResult.error) {
          setFixtures((fixtureResult.data || []) as ClubFixture[]);
          setPlayerTeams(Object.fromEntries((teamResult.data || []).map((player: any) => [Number(player.id), player.team_id == null ? null : Number(player.team_id)])));
        }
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
  const homePlayers = players.filter(player => player.fixture_side === 'HOME');
  const awayPlayers = players.filter(player => player.fixture_side === 'AWAY');
  const calculate = (rows: LivePlayerScore[]) => compareStartingPlayers(rows.map(player => ({ teamId: playerTeams[Number(player.player_id)] ?? null, minutes: Number(player.minutes || 0), lineupStatus: String(player.lineup_status || '').toUpperCase() })), fixtures, Date.now());
  const home = calculate(homePlayers);
  const away = calculate(awayPlayers);
  const lastUpdated = players.map(player => player.stats_updated_at).filter((value): value is string => !!value && Number.isFinite(Date.parse(value))).sort().at(-1);
  const comparisonRows: { label: string; key: keyof typeof home }[] = [
    { label: 'PLAYED', key: 'played' }, { label: 'CLUB PLAYING', key: 'clubPlaying' }, { label: 'STILL TO PLAY', key: 'upcoming' },
    ...((home.noAppearance || away.noAppearance) ? [{ label: 'NO APPEARANCE', key: 'noAppearance' as const }] : []),
    ...((home.unknown || away.unknown) ? [{ label: 'STATUS UNKNOWN', key: 'unknown' as const }] : []),
    ...((home.anotherFixture || away.anotherFixture) ? [{ label: 'ANOTHER FIXTURE', key: 'anotherFixture' as const }] : []),
  ];
  return <View style={styles.container}>
    {!loading && !error && <View style={styles.comparison}>
      <View style={styles.comparisonHeader}><Text style={styles.comparisonTeam} numberOfLines={1}>{homeName}</Text><Text style={styles.comparisonLabel}>STARTING XI</Text><Text style={[styles.comparisonTeam, { textAlign: 'right' }]} numberOfLines={1}>{awayName}</Text></View>
      {comparisonError ? <Text style={styles.comparisonNote}>Player statuses are temporarily unavailable.</Text> : comparisonRows.map(row => <View key={row.key} style={styles.comparisonRow}><Text style={styles.comparisonValue}>{homePlayers.length ? home[row.key] : '—'}</Text><Text style={styles.comparisonLabel}>{row.label}</Text><Text style={styles.comparisonValue}>{!isLeagueAverage && awayPlayers.length ? away[row.key] : '—'}</Text></View>)}
      <Text style={styles.comparisonNote}>Club playing indicates a live club fixture; individual players may have been substituted. Points are provisional.{lastUpdated ? ` Updated ${new Date(lastUpdated).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.` : ' Awaiting a live points update.'}</Text>
    </View>}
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
