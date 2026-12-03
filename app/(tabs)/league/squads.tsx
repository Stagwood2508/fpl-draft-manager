import React, { useCallback, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from 'expo-router/react-navigation';
import PlayerCardModal from '@/components/PlayerCardModal';
import PlayerHeadshot from '@/components/PlayerHeadshot';
import { AppColors } from '@/constants/theme';
import { useAppSession } from '@/features/account/hooks/useAppSession';
import { useAppTheme } from '@/features/appearance/hooks/useAppTheme';
import { supabase } from '@/utils/supabase';
import { getPlayerAvailabilityMarker } from '@/utils/playerAvailability';
import { averageSquadDifficulty, relativeDifficultyBands } from '@/features/home/squadFixtureDifficulty';

type Player = { id: number; web_name: string; element_type: string; team_id: number | null; team_short_name: string | null; code: number | null; photo_code: number | null; status: string | null; chance_of_playing_next_round: number | null; news: string | null };
type Team = { user_id: string; team_name: string; rank: number | null; players: Player[] };
type Fixture = { id: number; gameweek: number; home_team_id: number; away_team_id: number; home_team_short: string; away_team_short: string; home_difficulty: number | null; away_difficulty: number | null; kickoff_time: string | null };
const order: Record<string, number> = { GKP: 0, GK: 0, DEF: 1, MID: 2, FWD: 3 };
const groups = [{ key: 'GKP', title: 'GOALKEEPERS' }, { key: 'DEF', title: 'DEFENDERS' }, { key: 'MID', title: 'MIDFIELDERS' }, { key: 'FWD', title: 'FORWARDS' }];

export default function LeagueSquadsScreen() {
  const { colors, resolvedMode } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { activeLeagueId, currentUserId } = useAppSession();
  const [teams, setTeams] = useState<Team[]>([]);
  const [fixtures, setFixtures] = useState<Fixture[]>([]);
  const [gameweeks, setGameweeks] = useState<number[]>([]);
  const [gameweek, setGameweek] = useState<number | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [playerId, setPlayerId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requestId = useRef(0);

  const load = useCallback(async (refresh = false) => {
    const currentRequest = ++requestId.current;
    if (!activeLeagueId) { setLoading(false); setTeams([]); return; }
    if (refresh) setRefreshing(true); else setLoading(true);
    setError(null);
    try {
      const [members, rosters, overrides, fixtureData, weeks] = await Promise.all([
        supabase.from('league_members').select('user_id, team_name').eq('league_id', activeLeagueId),
        supabase.from('rosters').select('user_id, players(id, web_name, element_type, team_id, team_short_name, code, photo_code, status, chance_of_playing_next_round, news)').eq('league_id', activeLeagueId),
        supabase.from('league_player_overrides').select('player_id, custom_position').eq('league_id', activeLeagueId),
        supabase.from('fixtures').select('id, gameweek, home_team_id, away_team_id, home_team_short, away_team_short, home_difficulty, away_difficulty, kickoff_time').order('kickoff_time', { ascending: true, nullsFirst: false }),
        supabase.from('league_gameweeks').select('gameweek, gw_deadline, is_current, is_finished').eq('league_id', activeLeagueId).order('gameweek'),
      ]);
      const failure = members.error || rosters.error || overrides.error || fixtureData.error || weeks.error;
      if (failure) throw failure;
      const weekRows = weeks.data || [];
      const defaultWeek = weekRows.find((week: any) => !week.is_finished && week.gw_deadline && Date.parse(week.gw_deadline) > Date.now()) || weekRows.find((week: any) => week.is_current) || weekRows.find((week: any) => !week.is_finished) || weekRows[weekRows.length - 1];
      const weekNumbers = weekRows.map((week: any) => Number(week.gameweek)).filter((week: number) => Number.isInteger(week) && week >= 1 && week <= 38);
      const defaultNumber = Number(defaultWeek?.gameweek || 1);
      const rankings = await supabase.rpc('get_league_standings_v2', { p_league_id: activeLeagueId, p_gameweek: defaultNumber, p_is_live: false });
      if (currentRequest !== requestId.current) return;
      const rankByUser = new Map<string, number>((rankings.data || []).map((row: any) => [String(row.user_id), Number(row.rank)]));
      const positions = new Map((overrides.data || []).map((row: any) => [Number(row.player_id), row.custom_position]));
      const rosterByUser = new Map<string, Player[]>();
      (rosters.data || []).forEach((row: any) => {
        const raw = Array.isArray(row.players) ? row.players[0] : row.players;
        if (!raw) return;
        const player: Player = { ...raw, element_type: positions.get(Number(raw.id)) || raw.element_type };
        const roster = rosterByUser.get(String(row.user_id)) || [];
        roster.push(player); rosterByUser.set(String(row.user_id), roster);
      });
      const nextTeams: Team[] = (members.data || []).map((member: any) => ({ user_id: String(member.user_id), team_name: member.team_name || 'Manager', rank: rankByUser.get(String(member.user_id)) || null, players: (rosterByUser.get(String(member.user_id)) || []).sort((a, b) => (order[a.element_type] ?? 99) - (order[b.element_type] ?? 99) || a.web_name.localeCompare(b.web_name)) }));
      nextTeams.sort((a, b) => Number(b.user_id === currentUserId) - Number(a.user_id === currentUserId) || (a.rank ?? 999) - (b.rank ?? 999) || a.team_name.localeCompare(b.team_name));
      setTeams(nextTeams); setFixtures((fixtureData.data || []) as Fixture[]); setGameweeks(weekNumbers);
      setGameweek(current => current && weekNumbers.includes(current) ? current : defaultNumber);
    } catch (err: any) { if (currentRequest === requestId.current) setError(err?.message || 'Unable to load squads.'); }
    finally { if (currentRequest === requestId.current) { setLoading(false); setRefreshing(false); } }
  }, [activeLeagueId, currentUserId]);
  useFocusEffect(useCallback(() => { void load(); return () => { requestId.current += 1; }; }, [load]));

  const fixturesFor = useCallback((player: Player) => fixtures.filter(f => f.gameweek === gameweek && player.team_id != null && (f.home_team_id === player.team_id || f.away_team_id === player.team_id)).map(f => {
    const home = f.home_team_id === player.team_id;
    const difficulty = Number(home ? f.home_difficulty : f.away_difficulty);
    return { id: f.id, label: `${(home ? f.away_team_short : f.home_team_short) || 'TBC'} (${home ? 'H' : 'A'})`, difficulty: difficulty >= 1 && difficulty <= 5 ? difficulty : null };
  }), [fixtures, gameweek]);
  const weekIndex = gameweeks.indexOf(gameweek || 0);
  const difficultyTone = (value: number) => value <= 2 ? { backgroundColor: colors.accentSoft, color: colors.accent } : value >= 4 ? { backgroundColor: colors.dangerSoft, color: colors.danger } : { backgroundColor: colors.surfaceMuted, color: colors.textPrimary };
  const averageTones = resolvedMode === 'dark'
    ? ['#68e5ba', '#b7de78', '#f4cb72', '#ffa47b', '#ff8290']
    : ['#087451', '#577317', '#805300', '#a4431c', '#b22940'];
  const averageLabels = ['EASIEST', 'EASIER', 'MODERATE', 'HARDER', 'HARDEST'];
  const squadAverages = teams.map(team => averageSquadDifficulty(team.players.map(player => fixturesFor(player).map(fixture => fixture.difficulty))));
  const relativeBands = relativeDifficultyBands(squadAverages.map(result => result.average));
  const displayedAverages = squadAverages.map(result => result.average === null ? null : Number(result.average.toFixed(1))).filter((value): value is number => value !== null);
  const allAveragesEqual = new Set(displayedAverages).size <= 1;

  if (loading) return <View style={styles.center}><ActivityIndicator color={colors.accent} /></View>;
  return <View style={styles.container}>
    <ScrollView contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void load(true)} />}>
      <View style={styles.intro}><View style={styles.introText}><Text style={styles.eyebrow}>LEAGUE SCOUT</Text><Text style={styles.title}>Squad fixtures</Text><Text style={styles.subtitle}>Compare your league’s squads for the gameweek ahead.</Text></View><Ionicons name="people-outline" size={26} color={colors.accent} /></View>
      <View style={styles.weekBar}><Text style={styles.weekLabel}>GAMEWEEK</Text><View style={styles.weekControls}><TouchableOpacity disabled={weekIndex <= 0} onPress={() => setGameweek(gameweeks[weekIndex - 1])} accessibilityLabel="Previous gameweek" style={styles.weekButton}><Ionicons name="chevron-back" size={19} color={weekIndex <= 0 ? colors.textDisabled : colors.accent} /></TouchableOpacity><Text style={styles.weekValue}>GW {gameweek || '—'}</Text><TouchableOpacity disabled={weekIndex < 0 || weekIndex >= gameweeks.length - 1} onPress={() => setGameweek(gameweeks[weekIndex + 1])} accessibilityLabel="Next gameweek" style={styles.weekButton}><Ionicons name="chevron-forward" size={19} color={weekIndex < 0 || weekIndex >= gameweeks.length - 1 ? colors.textDisabled : colors.accent} /></TouchableOpacity></View></View>
      <Text style={styles.explainer}>Colours compare squad averages in this league for the selected gameweek. Players without a rated fixture are excluded; multiple fixtures are averaged per player.</Text>
      <View style={styles.scale} accessibilityLabel="Average difficulty colour scale, easiest to hardest"><Text style={styles.scaleLabel}>EASIEST</Text>{averageTones.map((color, index) => <View key={index} style={[styles.scaleMark, { backgroundColor: color }]} />)}<Text style={styles.scaleLabel}>HARDEST</Text></View>
      {error ? <TouchableOpacity onPress={() => void load()}><Text style={styles.message}>{error} Tap to retry.</Text></TouchableOpacity> : teams.length === 0 ? <Text style={styles.message}>No league squads are available yet.</Text> : teams.map((team, teamIndex) => {
        const { average: avg, ratedPlayers } = squadAverages[teamIndex];
        const difficultyIndex = relativeBands[teamIndex];
        const displayedAverage = avg === null ? null : Number(avg.toFixed(1));
        const difficultyLabel = difficultyIndex === null || displayedAverage === null ? 'NO DATA' : allAveragesEqual ? 'EQUAL' : displayedAverage === Math.min(...displayedAverages) ? 'EASIEST' : displayedAverage === Math.max(...displayedAverages) ? 'HARDEST' : averageLabels[Math.max(1, Math.min(3, difficultyIndex))];
        const isOpen = expanded === team.user_id;
        return <View key={team.user_id} style={[styles.card, team.user_id === currentUserId && styles.ownCard]}>
          <TouchableOpacity style={styles.cardHeader} onPress={() => setExpanded(isOpen ? null : team.user_id)} accessibilityRole="button" accessibilityState={{ expanded: isOpen }} accessibilityLabel={`${team.team_name}, ${isOpen ? 'collapse' : 'expand'} squad fixtures`}>
            <View style={styles.teamCopy}><Text style={styles.teamEyebrow}>{team.user_id === currentUserId ? 'YOUR SQUAD' : team.rank ? `LEAGUE POSITION ${team.rank}` : 'LEAGUE SQUAD'}</Text><Text style={styles.teamName} numberOfLines={1}>{team.team_name}</Text><Text style={styles.teamMeta}>{ratedPlayers}/{team.players.length} players with rated fixtures</Text></View>
            <View style={styles.average} accessibilityLabel={avg === null || difficultyIndex === null ? 'Average fixture difficulty unavailable' : `Average fixture difficulty ${avg.toFixed(1)}, ${difficultyLabel.toLowerCase()} in this league`}><Text style={styles.averageLabel}>AVG FDR</Text><Text style={[styles.averageValue, difficultyIndex !== null && { color: averageTones[difficultyIndex] }]}>{avg === null ? '—' : avg.toFixed(1)}</Text><Text style={[styles.averageCategory, difficultyIndex !== null && { color: averageTones[difficultyIndex] }]}>{difficultyLabel}</Text></View><Ionicons name={isOpen ? 'chevron-up' : 'chevron-down'} size={18} color={colors.textMuted} />
          </TouchableOpacity>
          {isOpen ? <View style={styles.playerList}>{team.players.length === 0 ? <Text style={styles.message}>No players in this squad yet.</Text> : groups.map(group => {
            const players = team.players.filter(player => (player.element_type === 'GK' ? 'GKP' : player.element_type) === group.key);
            if (!players.length) return null;
            return <View key={group.key}><Text style={styles.positionHeading}>{group.title}</Text>{players.map(player => {
              const playerFixtures = fixturesFor(player);
              const availability = getPlayerAvailabilityMarker(player);
              return <TouchableOpacity key={player.id} style={styles.playerRow} onPress={() => setPlayerId(player.id)} accessibilityLabel={`View ${player.web_name} details`}>
                <View style={styles.photo}><PlayerHeadshot code={player.code} photoCode={player.photo_code} teamId={player.team_id} style={styles.headshot} fallbackSize={24} /></View><View style={styles.playerIdentity}><Text style={styles.playerName} numberOfLines={1}>{player.web_name}</Text><Text style={styles.playerClub} numberOfLines={1}>{player.team_short_name || 'CLUB'}{availability ? ` · ${availability.label}` : ''}</Text></View>
                <View style={styles.fixtureItems}>{playerFixtures.length ? playerFixtures.map(f => <View key={f.id} style={styles.fixtureItem}><Text style={styles.fixtureName}>{f.label}</Text><View style={[styles.fdrBadge, f.difficulty !== null && { backgroundColor: difficultyTone(f.difficulty).backgroundColor }]}><Text style={[styles.fdrText, f.difficulty !== null && { color: difficultyTone(f.difficulty).color }]}>{f.difficulty ?? '—'}</Text></View></View>) : <Text style={styles.noFixture}>No fixture</Text>}</View><Ionicons name="chevron-forward" size={14} color={colors.textDisabled} />
              </TouchableOpacity>;
            })}</View>;
          })}</View> : null}
        </View>;
      })}
    </ScrollView>
    <PlayerCardModal visible={playerId !== null} playerId={playerId} leagueId={activeLeagueId} currentGameweek={gameweek || 1} onClose={() => setPlayerId(null)} />
  </View>;
}

const createStyles = (c: AppColors) => StyleSheet.create({
  container: { flex: 1, backgroundColor: c.background }, center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: c.background }, content: { padding: 12, paddingBottom: 28, gap: 10 },
  intro: { flexDirection: 'row', alignItems: 'center', padding: 15, borderRadius: 12, backgroundColor: c.accentSoft, borderWidth: 1, borderColor: c.accentBorder }, introText: { flex: 1 }, eyebrow: { color: c.accent, fontSize: 10, fontWeight: '900', letterSpacing: 0.8 }, title: { color: c.textPrimary, fontSize: 21, fontWeight: '900', marginTop: 2 }, subtitle: { color: c.textSecondary, fontSize: 12, marginTop: 4 },
  weekBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: c.surface, paddingHorizontal: 12, borderRadius: 10, borderWidth: 1, borderColor: c.border }, weekLabel: { color: c.textMuted, fontWeight: '900', fontSize: 10 }, weekControls: { flexDirection: 'row', alignItems: 'center' }, weekButton: { width: 40, height: 42, alignItems: 'center', justifyContent: 'center' }, weekValue: { color: c.textPrimary, fontWeight: '900', fontSize: 14 }, explainer: { color: c.textMuted, fontSize: 11, lineHeight: 16, paddingHorizontal: 2 }, message: { color: c.textSecondary, fontSize: 12, padding: 15, textAlign: 'center' },
  scale: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 2 }, scaleLabel: { color: c.textMuted, fontSize: 9, fontWeight: '800' }, scaleMark: { width: 15, height: 5, borderRadius: 3 }, averageCategory: { color: c.textMuted, fontSize: 8, fontWeight: '900', marginTop: 1 },
  card: { backgroundColor: c.surface, borderWidth: 1, borderColor: c.border, borderRadius: 11, overflow: 'hidden' }, ownCard: { borderColor: c.accentBorder }, cardHeader: { flexDirection: 'row', alignItems: 'center', padding: 13, gap: 12 }, teamCopy: { flex: 1, minWidth: 0 }, teamEyebrow: { color: c.accent, fontSize: 9, fontWeight: '900', letterSpacing: 0.5 }, teamName: { color: c.textPrimary, fontSize: 15, fontWeight: '900', marginTop: 3 }, teamMeta: { color: c.textMuted, fontSize: 10, marginTop: 4 }, average: { alignItems: 'center', minWidth: 56 }, averageLabel: { color: c.textMuted, fontSize: 9, fontWeight: '800' }, averageValue: { color: c.textMuted, fontSize: 21, fontWeight: '900', marginTop: 2 }, playerList: { borderTopWidth: 1, borderColor: c.border, paddingHorizontal: 12, paddingBottom: 10 }, positionHeading: { color: c.textMuted, fontWeight: '900', fontSize: 9, letterSpacing: 0.6, paddingTop: 12, paddingBottom: 5 }, playerRow: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 7, borderBottomWidth: 1, borderColor: c.borderSubtle, paddingVertical: 5 }, photo: { width: 34, height: 34, borderRadius: 17, overflow: 'hidden', alignItems: 'center', justifyContent: 'flex-end', backgroundColor: c.surfaceMuted }, headshot: { width: 34, height: 34 }, playerIdentity: { flex: 1, minWidth: 0 }, playerName: { color: c.textPrimary, fontWeight: '800', fontSize: 12 }, playerClub: { color: c.textMuted, fontSize: 9, marginTop: 2 }, fixtureItems: { alignItems: 'flex-end', gap: 4 }, fixtureItem: { flexDirection: 'row', alignItems: 'center', gap: 6 }, fixtureName: { color: c.textSecondary, fontSize: 10, fontWeight: '800' }, noFixture: { color: c.textMuted, fontSize: 10 }, fdrBadge: { minWidth: 27, height: 26, alignItems: 'center', justifyContent: 'center', borderRadius: 5, backgroundColor: c.surfaceMuted }, fdrText: { color: c.textMuted, fontSize: 12, fontWeight: '900' },
});
