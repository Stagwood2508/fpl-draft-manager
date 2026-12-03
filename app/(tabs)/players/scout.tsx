import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { 
  StyleSheet, 
  Text, 
  View, 
  TextInput, 
  FlatList, 
  TouchableOpacity, 
  ActivityIndicator,
  Alert,
  Modal,
  ScrollView,
  RefreshControl,
  Platform,
  useWindowDimensions
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useIsFocused } from 'expo-router/react-navigation';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '@/utils/supabase';
import PlayerCardModal from '@/components/PlayerCardModal';
import PlayerHeadshot from '@/components/PlayerHeadshot';
import FirstVisitGuide from '@/components/FirstVisitGuide';
import TradeDeskModal from '@/features/market/components/TradeDeskModal';
import FreeAgentClaimModal from '@/components/FreeAgentClaimModal';
import { AppColors } from '@/constants/theme';
import { useAppTheme } from '@/features/appearance/hooks/useAppTheme';
import { getPlayerAvailabilityMarker } from '@/utils/playerAvailability';

interface PlayerAsset {
  id: number;
  code?: number;
  photo_code?: number | null;
  team_id?: number | null;
  web_name: string;
  first_name: string;
  second_name: string;
  team_name: string;
  team_short_name?: string;
  element_type: string;
  draft_rank: number;
  status?: string | null;
  news?: string | null;
  chance_of_playing_this_round?: number | null;
  chance_of_playing_next_round?: number | null;
  current_stats: PlayerStatLine;
  last_season_stats: PlayerStatLine | null;
}

interface PlayerStatLine {
  total_points: number;
  minutes: number;
  starts: number;
  appearances: number;
  goals_scored: number;
  assists: number;
  clean_sheets: number;
  saves: number;
  penalties_saved: number;
  bonus: number;
  defensive_contribution: number;
  ict_index: number;
  expected_goals: number;
  expected_assists: number;
  expected_goal_involvements: number;
  recent_form: number;
}

type StatsPeriod = 'CURRENT' | 'LAST_SEASON';
type OwnershipFilter = 'ALL' | 'AVAILABLE' | 'MINE' | 'OTHERS';
type SortKey =
  | 'DRAFT_RANK' | 'TOTAL_POINTS' | 'FORM' | 'POINTS_PER_START' | 'MINUTES' | 'STARTS'
  | 'GOALS' | 'ASSISTS' | 'GOAL_INVOLVEMENTS' | 'CLEAN_SHEETS'
  | 'SAVES' | 'PENALTIES_SAVED' | 'BONUS' | 'DEFCON' | 'ICT'
  | 'EXPECTED_GOALS' | 'EXPECTED_ASSISTS' | 'EXPECTED_INVOLVEMENTS';

interface SortOption {
  key: SortKey;
  label: string;
  shortLabel: string;
  positions?: string[];
  currentOnly?: boolean;
  decimals?: number;
  ascending?: boolean;
}

const SORT_OPTIONS: SortOption[] = [
  { key: 'DRAFT_RANK', label: 'Draft rank', shortLabel: 'RANK', ascending: true },
  { key: 'TOTAL_POINTS', label: 'Total points', shortLabel: 'PTS' },
  { key: 'FORM', label: 'Recent form (last 5)', shortLabel: 'FORM', currentOnly: true, decimals: 1 },
  { key: 'POINTS_PER_START', label: 'Points per start', shortLabel: 'PTS/ST', decimals: 1 },
  { key: 'MINUTES', label: 'Minutes played', shortLabel: 'MINS' },
  { key: 'STARTS', label: 'Starts', shortLabel: 'STARTS' },
  { key: 'GOALS', label: 'Goals', shortLabel: 'GOALS', positions: ['DEF', 'MID', 'FWD'] },
  { key: 'ASSISTS', label: 'Assists', shortLabel: 'AST', positions: ['DEF', 'MID', 'FWD'] },
  { key: 'GOAL_INVOLVEMENTS', label: 'Goal involvements', shortLabel: 'G+A', positions: ['DEF', 'MID', 'FWD'] },
  { key: 'CLEAN_SHEETS', label: 'Clean sheets', shortLabel: 'CS', positions: ['GKP', 'DEF'] },
  { key: 'SAVES', label: 'Saves', shortLabel: 'SAVES', positions: ['GKP'] },
  { key: 'PENALTIES_SAVED', label: 'Penalties saved', shortLabel: 'PENS', positions: ['GKP'] },
  { key: 'BONUS', label: 'Bonus points', shortLabel: 'BONUS' },
  { key: 'DEFCON', label: 'Defensive contributions', shortLabel: 'DEFCON', positions: ['DEF', 'MID', 'FWD'] },
  { key: 'ICT', label: 'ICT Index', shortLabel: 'ICT', decimals: 1 },
  { key: 'EXPECTED_GOALS', label: 'Expected goals', shortLabel: 'xG', decimals: 2 },
  { key: 'EXPECTED_ASSISTS', label: 'Expected assists', shortLabel: 'xA', decimals: 2 },
  { key: 'EXPECTED_INVOLVEMENTS', label: 'Expected goal involvements', shortLabel: 'xGI', decimals: 2 },
];

const EMPTY_STAT_LINE: PlayerStatLine = {
  total_points: 0, minutes: 0, starts: 0, appearances: 0, goals_scored: 0,
  assists: 0, clean_sheets: 0, saves: 0, penalties_saved: 0, bonus: 0,
  defensive_contribution: 0, ict_index: 0, expected_goals: 0,
  expected_assists: 0, expected_goal_involvements: 0, recent_form: 0,
};

const numeric = (value: unknown) => Number(value || 0);

const toStatLine = (row: any): PlayerStatLine => ({
  total_points: numeric(row?.total_points),
  minutes: numeric(row?.minutes),
  starts: numeric(row?.starts),
  appearances: numeric(row?.appearances ?? row?.starts),
  goals_scored: numeric(row?.goals_scored),
  assists: numeric(row?.assists),
  clean_sheets: numeric(row?.clean_sheets),
  saves: numeric(row?.saves),
  penalties_saved: numeric(row?.penalties_saved),
  bonus: numeric(row?.bonus),
  defensive_contribution: numeric(row?.defensive_contribution),
  ict_index: numeric(row?.ict_index),
  expected_goals: numeric(row?.expected_goals),
  expected_assists: numeric(row?.expected_assists),
  expected_goal_involvements: numeric(row?.expected_goal_involvements),
  recent_form: numeric(row?.recent_form),
});

const getPreviousSeasonLabel = () => {
  const now = new Date();
  const currentSeasonStart = now.getMonth() >= 6 ? now.getFullYear() : now.getFullYear() - 1;
  const previousStart = currentSeasonStart - 1;
  return `${previousStart}/${String(previousStart + 1).slice(-2)}`;
};

const getManagerInitials = (firstName?: string | null, lastName?: string | null, displayName?: string | null) => {
  const firstInitial = firstName?.trim().charAt(0) || '';
  const lastInitial = lastName?.trim().charAt(0) || '';
  if (firstInitial || lastInitial) return `${firstInitial}${lastInitial}`.toUpperCase();

  const nameParts = (displayName || '').trim().split(/\s+/).filter(Boolean);
  if (nameParts.length >= 2) return `${nameParts[0].charAt(0)}${nameParts[nameParts.length - 1].charAt(0)}`.toUpperCase();
  if (nameParts.length === 1) return nameParts[0].slice(0, 2).toUpperCase();
  return 'M';
};

const getMetricValue = (player: PlayerAsset, period: StatsPeriod, key: SortKey) => {
  if (key === 'DRAFT_RANK') return Number(player.draft_rank || 999999);
  const stats = period === 'CURRENT' ? player.current_stats : (player.last_season_stats || EMPTY_STAT_LINE);
  switch (key) {
    case 'FORM': return stats.recent_form;
    case 'POINTS_PER_START': return stats.total_points / Math.max(stats.starts || stats.appearances, 1);
    case 'MINUTES': return stats.minutes;
    case 'STARTS': return stats.starts;
    case 'GOALS': return stats.goals_scored;
    case 'ASSISTS': return stats.assists;
    case 'GOAL_INVOLVEMENTS': return stats.goals_scored + stats.assists;
    case 'CLEAN_SHEETS': return stats.clean_sheets;
    case 'SAVES': return stats.saves;
    case 'PENALTIES_SAVED': return stats.penalties_saved;
    case 'BONUS': return stats.bonus;
    case 'DEFCON': return stats.defensive_contribution;
    case 'ICT': return stats.ict_index;
    case 'EXPECTED_GOALS': return stats.expected_goals;
    case 'EXPECTED_ASSISTS': return stats.expected_assists;
    case 'EXPECTED_INVOLVEMENTS': return stats.expected_goal_involvements;
    default: return stats.total_points;
  }
};

interface OwnershipInfo {
  userId: string;
  display_name: string;
  short_initials?: string;
}

const POSITION_COLORS: Record<string, string> = {
  GKP: '#FFC107',
  DEF: '#00A2FF',
  MID: '#00FF87',
  FWD: '#FF0055',
};

export default function PlayerPoolScreen() {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { width } = useWindowDimensions();
  const safeArea = useSafeAreaInsets();
  const isMobileLayout = width < 700;
  const isFocused = useIsFocused();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [activeLeagueId, setActiveLeagueId] = useState<string | null>(null);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [currentGameweek, setCurrentGameweek] = useState<number>(1);
  const [rosterType, setRosterType] = useState<'STRICT' | 'FLEXIBLE'>('STRICT');
  
  // Market Window State: 'WAIVERS_OPEN' | 'FREE_AGENCY' | 'IN_PLAY'
  const [marketStatus, setMarketStatus] = useState<'WAIVERS_OPEN' | 'FREE_AGENCY' | 'IN_PLAY'>('WAIVERS_OPEN');

  const [allPlayers, setAllPlayers] = useState<PlayerAsset[]>([]);
  const [watchlistIds, setWatchlistIds] = useState<Set<number>>(new Set()); 
  const [ownershipMap, setOwnershipMap] = useState<Record<number, OwnershipInfo>>({});
  const [waiverLockedPlayerIds, setWaiverLockedPlayerIds] = useState<Set<number>>(new Set());

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedPosition, setSelectedPosition] = useState<string>('ALL');
  const [filtersVisible, setFiltersVisible] = useState(false);
  const [statsPeriod, setStatsPeriod] = useState<StatsPeriod>('CURRENT');
  const [sortKey, setSortKey] = useState<SortKey>('TOTAL_POINTS');
  const [selectedClubs, setSelectedClubs] = useState<string[]>([]);
  const [ownershipFilters, setOwnershipFilters] = useState<OwnershipFilter[]>([]);
  const [watchlistOnly, setWatchlistOnly] = useState(false);
  const [minimumMinutes, setMinimumMinutes] = useState(0);

  const [selectedModalPlayerId, setSelectedModalPlayerId] = useState<number | null>(null);
  const [detailsVisible, setDetailsVisible] = useState(false);
  const [returnToWaiverAfterDetails, setReturnToWaiverAfterDetails] = useState(false);

  // Waiver Queue Modal State
  const [isWaiverModalVisible, setIsWaiverModalVisible] = useState(false);
  const [selectedPoolPlayer, setSelectedPoolPlayer] = useState<PlayerAsset | null>(null);
  const [eligibleRosterPlayers, setEligibleRosterPlayers] = useState<any[]>([]);
  const [selectedRosterPlayerId, setSelectedRosterPlayerId] = useState<number | null>(null);
  const [submittingWaiver, setSubmittingWaiver] = useState(false);
  const [waiverSubmitError, setWaiverSubmitError] = useState<string | null>(null);

  // Free Agent Instant Swap Modal State
  const [isFreeAgentModalVisible, setIsFreeAgentModalVisible] = useState(false);
  const [freeAgentTargetPlayer, setFreeAgentTargetPlayer] = useState<PlayerAsset | null>(null);

  // Trade Desk Modal State
  const [isTradeModalVisible, setIsTradeModalVisible] = useState(false);
  const [tradeTargetPlayer, setTradeTargetPlayer] = useState<PlayerAsset | null>(null);
  const [tradeOwnerInfo, setTradeOwnerInfo] = useState<OwnershipInfo | null>(null);

  const positions = ['ALL', 'GKP', 'DEF', 'MID', 'FWD'];

  useEffect(() => {
    if (isFocused) {
      loadScoutEngineContext();
    }
  }, [isFocused]);

  const availableSortOptions = useMemo(() => SORT_OPTIONS.filter(option => {
    if (statsPeriod === 'LAST_SEASON' && option.currentOnly) return false;
    return selectedPosition === 'ALL' || !option.positions || option.positions.includes(selectedPosition);
  }), [selectedPosition, statsPeriod]);

  useEffect(() => {
    if (!availableSortOptions.some(option => option.key === sortKey)) setSortKey('TOTAL_POINTS');
  }, [availableSortOptions, sortKey]);

  const clubs = useMemo(() => Array.from(new Set(allPlayers.map(player => player.team_name).filter(Boolean))).sort(), [allPlayers]);
  const selectedSort = SORT_OPTIONS.find(option => option.key === sortKey) || SORT_OPTIONS[0];
  const activeFilterCount = (statsPeriod === 'LAST_SEASON' ? 1 : 0) + (selectedClubs.length > 0 ? 1 : 0) +
    (ownershipFilters.length > 0 ? 1 : 0) + (watchlistOnly ? 1 : 0) + (minimumMinutes > 0 ? 1 : 0);

  const filteredPlayers = useMemo(() => {
    const normalizedQuery = searchQuery.trim().toLowerCase();
    return allPlayers
      .filter(player => selectedPosition === 'ALL' || player.element_type === selectedPosition)
      .filter(player => selectedClubs.length === 0 || selectedClubs.includes(player.team_name))
      .filter(player => !normalizedQuery || `${player.web_name} ${player.first_name} ${player.second_name} ${player.team_name}`.toLowerCase().includes(normalizedQuery))
      .filter(player => !watchlistOnly || watchlistIds.has(player.id))
      .filter(player => {
        const owner = ownershipMap[player.id];
        if (ownershipFilters.length === 0) return true;
        return ownershipFilters.some(filter => {
          if (filter === 'AVAILABLE') return !owner;
          if (filter === 'MINE') return owner?.userId === currentUserId;
          if (filter === 'OTHERS') return Boolean(owner && owner.userId !== currentUserId);
          return true;
        });
      })
      .filter(player => {
        const stats = statsPeriod === 'CURRENT' ? player.current_stats : player.last_season_stats;
        return minimumMinutes === 0 || Boolean(stats && stats.minutes >= minimumMinutes);
      })
      .sort((a, b) => {
        const aValue = getMetricValue(a, statsPeriod, sortKey);
        const bValue = getMetricValue(b, statsPeriod, sortKey);
        return (selectedSort.ascending ? aValue - bValue : bValue - aValue) || a.web_name.localeCompare(b.web_name);
      });
  }, [allPlayers, selectedPosition, selectedClubs, searchQuery, watchlistOnly, watchlistIds, ownershipMap, ownershipFilters, currentUserId, minimumMinutes, statsPeriod, sortKey, selectedSort.ascending]);

  const loadScoutEngineContext = async () => {
    try {
      setLoading(true);
      const { data: { user }, error: authErr } = await supabase.auth.getUser();
      if (authErr || !user) throw new Error('User authentication token invalid.');
      setCurrentUserId(user.id);

      // 1. Read Active League ID from AsyncStorage
      let currentLeagueId = await AsyncStorage.getItem('active_league_id');

      if (!currentLeagueId) {
        const { data: memberData, error: memberErr } = await supabase
          .from('league_members')
          .select('league_id')
          .eq('user_id', user.id)
          .limit(1)
          .maybeSingle();

        if (!memberErr && memberData?.league_id) {
          const membershipLeagueId = memberData.league_id;
          currentLeagueId = membershipLeagueId;
          await AsyncStorage.setItem('active_league_id', membershipLeagueId);
        }
      }

      setActiveLeagueId(currentLeagueId);

      if (currentLeagueId) {
        const { data: rosterSettings, error: rosterSettingsError } = await supabase
          .from('league_settings')
          .select('roster_type')
          .eq('league_id', currentLeagueId)
          .maybeSingle();

        if (rosterSettingsError) throw rosterSettingsError;
        setRosterType(rosterSettings?.roster_type === 'FLEXIBLE' ? 'FLEXIBLE' : 'STRICT');
      }

      // 2. Fetch Market Window Status & Active Gameweek
      let resolvedGameweek = 1;
      if (currentLeagueId) {
        const { data: waiverWindow } = await supabase.rpc('get_my_waiver_status', {
          p_league_id: currentLeagueId,
        });

        if (waiverWindow?.success && waiverWindow.gameweek) {
          resolvedGameweek = waiverWindow.gameweek;
          setCurrentGameweek(waiverWindow.gameweek);
          setMarketStatus(waiverWindow.market_status as any);
        }
      }

      // Query the compact pool, its current aggregates, and durable previous-season figures together.
      const [playersResponse, currentStatsResponse, previousStatsResponse] = await Promise.all([
        supabase
          .from('players')
          .select('id, code, photo_code, team_id, web_name, first_name, second_name, team_name, team_short_name, element_type, draft_rank, status, news, chance_of_playing_this_round, chance_of_playing_next_round')
          .eq('is_active', true)
          .order('web_name', { ascending: true }),
        supabase.rpc('get_player_pool_current_stats', { p_through_gameweek: resolvedGameweek }),
        supabase
          .from('player_season_stats')
          .select('current_player_id, player_code, total_points, minutes, starts, goals_scored, assists, clean_sheets, saves, penalties_saved, bonus, defensive_contribution, ict_index, expected_goals, expected_assists, expected_goal_involvements')
          .eq('season_name', getPreviousSeasonLabel()),
      ]);

      if (playersResponse.error) throw playersResponse.error;
      const playersData = playersResponse.data || [];
      if (currentStatsResponse.error) {
        console.warn('Current player-pool aggregates unavailable; current-season values will remain zero:', currentStatsResponse.error.message);
      }
      if (previousStatsResponse.error) {
        console.warn('Previous-season player-pool figures unavailable:', previousStatsResponse.error.message);
      }

      const currentStatsById = new Map<number, any>((currentStatsResponse.data || []).map((row: any) => [Number(row.player_id), row]));
      const previousStatsByCode = new Map<number, any>((previousStatsResponse.data || []).map((row: any) => [Number(row.player_code), row]));

      let overridesMap: Record<number, string> = {};
      if (currentLeagueId) {
        const { data: overridesData, error: overridesError } = await supabase
          .from('league_player_overrides')
          .select('player_id, custom_position')
          .eq('league_id', currentLeagueId);

        if (overridesError) throw overridesError;

        if (overridesData) {
          overridesData.forEach(o => { overridesMap[o.player_id] = o.custom_position; });
        }
      }

      const finalizedPool: PlayerAsset[] = (playersData || []).map(player => ({
        ...player,
        element_type: overridesMap[player.id] || player.element_type,
        // Current-season figures come exclusively from current Gameweek rows.
        current_stats: toStatLine(currentStatsById.get(Number(player.id))),
        last_season_stats: previousStatsByCode.has(Number(player.code))
          ? toStatLine(previousStatsByCode.get(Number(player.code)))
          : null,
      }));

      let owners: Record<number, OwnershipInfo> = {};
      if (currentLeagueId) {
        const { data: rosterOwners, error: rosterOwnersErr } = await supabase
          .from('rosters')
          .select('player_id, user_id')
          .eq('league_id', currentLeagueId);

        if (!rosterOwnersErr && rosterOwners) {
          rosterOwners.forEach((r: any) => {
            owners[Number(r.player_id)] = {
              userId: r.user_id,
              display_name: `Manager ${r.user_id.slice(0, 5).toUpperCase()}`,
              short_initials: 'M'
            };
          });

          // Fetch member names from league_members first, then fall back to profiles
          const { data: membersData } = await supabase
            .from('league_members')
            .select('user_id, team_name')
            .eq('league_id', currentLeagueId);

          if (membersData) {
            const memberMap: Record<string, string> = {};
            membersData.forEach((m: any) => {
              if (m.team_name) memberMap[m.user_id] = m.team_name;
            });

            Object.keys(owners).forEach((key: any) => {
              const ownerUserId = owners[key].userId;
              if (memberMap[ownerUserId]) {
                const name = memberMap[ownerUserId];
                owners[key].display_name = name;
              }
            });
          }

          const { data: profilesData } = await supabase.from('profiles').select('id, display_name, first_name, last_name');
          if (profilesData) {
            const profileMap: Record<string, { full: string; short: string }> = {};
            profilesData.forEach((p: any) => {
              profileMap[p.id] = {
                full: p.display_name || `Manager ${p.id.slice(0, 4)}`,
                short: getManagerInitials(p.first_name, p.last_name, p.display_name),
              };
            });

            Object.keys(owners).forEach((key: any) => {
              const ownerUserId = owners[key].userId;
              if (profileMap[ownerUserId]) {
                // Keep the team name as the longer ownership/trade label, but
                // always use the manager's own initials in the compact badge.
                owners[key].short_initials = profileMap[ownerUserId].short;
                if (owners[key].display_name.startsWith('Manager')) {
                  owners[key].display_name = profileMap[ownerUserId].full;
                }
              }
            });
          }
        }
      }
      setOwnershipMap(owners);

      if (currentLeagueId) {
        const { data: watchlistData } = await supabase.from('watchlists').select('player_id').eq('user_id', user.id).eq('league_id', currentLeagueId);
        if (watchlistData) setWatchlistIds(new Set<number>(watchlistData.map(w => w.player_id)));

        const { data: lockedPlayers, error: lockError } = await supabase
          .from('waiver_player_locks')
          .select('player_id, available_gameweek')
          .eq('league_id', currentLeagueId)
          .gt('available_gameweek', resolvedGameweek);
        if (!lockError && lockedPlayers) {
          setWaiverLockedPlayerIds(new Set<number>(lockedPlayers.map(row => Number(row.player_id))));
        } else if (lockError?.code !== 'PGRST205' && lockError?.code !== '42P01') {
          console.warn('Unable to load waiver player locks:', lockError?.message);
        }
      }

      setAllPlayers(finalizedPool);
    } catch (err: any) {
      Alert.alert('Scout Engine Load Failure', err.message);
    } finally {
      setLoading(false);
    }
  };

  // Pull to refresh callback
  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await loadScoutEngineContext();
    setRefreshing(false);
  }, []);

  const handleWatchlistToggle = async (playerId: number) => {
    try {
      if (!activeLeagueId) return Alert.alert('Context Missing', 'Cannot update target watchlist outside league space.');
      const isCurrentlySaved = watchlistIds.has(playerId);
      const nextWatchlistState = new Set(watchlistIds);

      if (isCurrentlySaved) {
        await supabase.from('watchlists').delete().eq('user_id', currentUserId).eq('league_id', activeLeagueId).eq('player_id', playerId);
        nextWatchlistState.delete(playerId);
      } else {
        await supabase.from('watchlists').insert({ user_id: currentUserId, league_id: activeLeagueId, player_id: playerId });
        nextWatchlistState.add(playerId);
      }
      setWatchlistIds(nextWatchlistState); 
    } catch (err: any) {
      Alert.alert('Watchlist Transaction Failed', err.message);
    }
  };

  const handlePlusButtonPress = (poolPlayer: PlayerAsset) => {
    if (marketStatus === 'WAIVERS_OPEN') {
      handleOpenWaiverModal(poolPlayer);
    } else if (marketStatus === 'FREE_AGENCY') {
      if (waiverLockedPlayerIds.has(poolPlayer.id)) {
        Alert.alert(
          'Waiver Protected',
          'This player was released through waivers and cannot be signed as a free agent until the next waiver round.'
        );
        return;
      }
      setFreeAgentTargetPlayer(poolPlayer);
      setIsFreeAgentModalVisible(true);
    } else {
      Alert.alert(
        'Market Locked',
        'Transactions are disabled while gameweek fixtures are currently in play.'
      );
    }
  };

  const handleOpenWaiverModal = async (poolPlayer: PlayerAsset) => {
    try {
      setSelectedPoolPlayer(poolPlayer);
      setSelectedRosterPlayerId(null);
      setWaiverSubmitError(null);
      setLoading(true);
      
      const { data: rosterData, error: rosterError } = await supabase
        .from('rosters')
        .select('player_id, players(id, first_name, second_name, web_name, element_type, team_name, team_short_name, code, photo_code, team_id)')
        .eq('user_id', currentUserId)
        .eq('league_id', activeLeagueId);
      if (rosterError) throw rosterError;

      const structured = (rosterData || [])
        .map((r: any) => Array.isArray(r.players) ? r.players[0] : r.players)
        .filter(Boolean)
        .map((player: any) => ({
          ...player,
          element_type: allPlayers.find(candidate => candidate.id === player.id)?.element_type || player.element_type,
        }));

      const positionCounts = structured.reduce<Record<string, number>>((counts, player: any) => {
        counts[player.element_type] = (counts[player.element_type] || 0) + 1;
        return counts;
      }, {});
      const isEligibleDrop = (dropPlayer: any) => {
        if (rosterType === 'STRICT') return dropPlayer.element_type === poolPlayer.element_type;
        if ((dropPlayer.element_type === 'GKP') !== (poolPlayer.element_type === 'GKP')) return false;

        const projected = { ...positionCounts };
        projected[dropPlayer.element_type] = (projected[dropPlayer.element_type] || 0) - 1;
        projected[poolPlayer.element_type] = (projected[poolPlayer.element_type] || 0) + 1;

        return projected.GKP === 2
          && (projected.DEF || 0) >= 4 && (projected.DEF || 0) <= 6
          && (projected.MID || 0) >= 4 && (projected.MID || 0) <= 6
          && (projected.FWD || 0) >= 2 && (projected.FWD || 0) <= 4;
      };

      const positionOrder: Record<string, number> = { GKP: 0, DEF: 1, MID: 2, FWD: 3 };
      const eligiblePlayers = structured
        .filter(isEligibleDrop)
        .sort((a: any, b: any) => {
          const positionDifference = (positionOrder[a.element_type] ?? 99) - (positionOrder[b.element_type] ?? 99);
          if (positionDifference !== 0) return positionDifference;
          return String(a.web_name || a.second_name || '').localeCompare(String(b.web_name || b.second_name || ''));
        });

      setEligibleRosterPlayers(eligiblePlayers);
      setIsWaiverModalVisible(true);
    } catch (err: any) {
      Alert.alert('Roster Query Error', err.message);
    } finally {
      setLoading(false);
    }
  };

  const openPlayerDetails = (playerId: number, fromWaiver = false) => {
    setSelectedModalPlayerId(playerId);
    setReturnToWaiverAfterDetails(fromWaiver);

    if (fromWaiver) {
      setIsWaiverModalVisible(false);
      setTimeout(() => setDetailsVisible(true), 120);
      return;
    }

    setDetailsVisible(true);
  };

  const closePlayerDetails = () => {
    const shouldReturnToWaiver = returnToWaiverAfterDetails;
    setDetailsVisible(false);
    setSelectedModalPlayerId(null);
    setReturnToWaiverAfterDetails(false);

    if (shouldReturnToWaiver) {
      setTimeout(() => setIsWaiverModalVisible(true), 120);
    }
  };

  const handleSubmitWaiverClaim = async () => {
    if (!selectedPoolPlayer || !selectedRosterPlayerId || !activeLeagueId) return;
    try {
      setWaiverSubmitError(null);
      setSubmittingWaiver(true);
      const { data, error } = await supabase.rpc('submit_waiver_claim', {
        p_league_id: activeLeagueId,
        p_add_player_id: selectedPoolPlayer.id,
        p_drop_player_id: selectedRosterPlayerId,
        p_gameweek: currentGameweek,
      });
      if (error) throw error;
      if (!data?.success) {
        const messages: Record<string, string> = {
          WAIVER_WINDOW_CLOSED: 'The waiver deadline has passed, so this claim was not submitted.',
          WAIVER_WINDOW_NOT_FOUND: 'There is no open waiver window for this Gameweek.',
          TARGET_PLAYER_TAKEN: 'Another manager already owns this player.',
          DROP_PLAYER_NOT_OWNED: 'The player you selected to drop is no longer in your squad.',
          DUPLICATE_PENDING_CLAIM: 'You already have this exact player swap in your waiver queue.',
          POSITION_MISMATCH: 'That swap does not comply with this league’s roster rules.',
          INVALID_ROSTER: 'That swap would leave your squad outside the flexible roster limits.',
          CLAIM_CONFLICT: 'Your waiver queue changed at the same time. Refresh it and try again.',
        };
        throw new Error(messages[data?.error] || 'The server rejected this waiver claim.');
      }

      const successMessage = `Waiver request successfully filed under Priority #${data.priority_order}.`;
      if (Platform.OS === 'web') {
        window.alert(`Claim submitted\n\n${successMessage}`);
      } else {
        Alert.alert('Claim Submitted', successMessage);
      }
      setIsWaiverModalVisible(false);
    } catch (err: any) {
      const message = err?.message || 'The waiver claim could not be submitted. Please try again.';
      // React Native Alert does not reliably surface on Expo Web. Keep the
      // message in the modal so the user can correct the selection in place.
      setWaiverSubmitError(message);
      if (Platform.OS !== 'web') {
        Alert.alert('Claim Failed', message);
      }
    } finally {
      setSubmittingWaiver(false);
    }
  };

  const handleOpenTradeModal = (targetPlayer: PlayerAsset, owner: OwnershipInfo) => {
    setTradeTargetPlayer(targetPlayer);
    setTradeOwnerInfo(owner);
    setIsTradeModalVisible(true);
  };

  const getShortTeamCode = (player: PlayerAsset) => {
    if (player.team_short_name) return player.team_short_name.toUpperCase();
    if (player.team_name) return player.team_name.slice(0, 3).toUpperCase();
    return 'FA';
  };

  const renderPlayerItem = ({ item }: { item: PlayerAsset }) => {
    const isSaved = watchlistIds.has(item.id);
    const owner = ownershipMap[Number(item.id)];
    const isOwnedByMe = owner?.userId === currentUserId;
    const isWaiverLocked = !owner && marketStatus === 'FREE_AGENCY' && waiverLockedPlayerIds.has(item.id);
    const mappedPositionColor = POSITION_COLORS[item.element_type] || '#222';
    const availabilityMarker = getPlayerAvailabilityMarker(item);
    const metricValue = getMetricValue(item, statsPeriod, sortKey);
    const metricDisplay = sortKey === 'DRAFT_RANK'
      ? (metricValue >= 999 ? 'N/A' : `#${Math.round(metricValue)}`)
      : (selectedSort.decimals !== undefined ? metricValue.toFixed(selectedSort.decimals) : Math.round(metricValue).toString());

    return (
      <View style={styles.playerRow}>
        <TouchableOpacity
          style={styles.playerCardMainTrigger}
          onPress={() => openPlayerDetails(item.id)}
          activeOpacity={0.7}
          accessibilityRole="button"
          accessibilityLabel={`View ${item.web_name} player information`}
        >
          <View style={styles.playerMeta}>
            <View style={styles.playerRowFlow}>
              {availabilityMarker && (
                <View
                  style={[
                    styles.availabilityBadge,
                    { backgroundColor: availabilityMarker.backgroundColor },
                  ]}
                  accessibilityLabel={`Player availability ${availabilityMarker.label}`}
                >
                  <Ionicons
                    name={['out', 'critical', 'suspended'].includes(availabilityMarker.tone) ? 'alert-circle' : 'warning'}
                    size={9}
                    color={availabilityMarker.foregroundColor}
                  />
                  <Text style={[styles.availabilityBadgeText, { color: availabilityMarker.foregroundColor }]}>{availabilityMarker.label}</Text>
                </View>
              )}
              <Ionicons
                name="information-circle-outline"
                size={16}
                color={colors.accent}
                style={styles.playerNameInfoIcon}
                accessibilityLabel={`View ${item.web_name} player information`}
              />
              <Text style={styles.playerName} numberOfLines={1}>{item.web_name}</Text>
              <Text style={styles.playerClubShort}>{getShortTeamCode(item)}</Text>
              <View style={[styles.positionBadgeChip, { backgroundColor: mappedPositionColor }]}>
                <Text style={styles.positionChipText}>{item.element_type}</Text>
              </View>
            </View>
          </View>
          <View style={styles.pointsColumn}>
            <Text style={styles.pointsValueText}>{metricDisplay}</Text>
            <Text style={styles.pointsLabelText}>{selectedSort.shortLabel}</Text>
          </View>
        </TouchableOpacity>

        <TouchableOpacity style={[styles.watchlistBtn, isSaved && styles.watchlistBtnActive]} onPress={() => handleWatchlistToggle(item.id)}>
          <Ionicons name={isSaved ? "star" : "star-outline"} size={14} color={isSaved ? colors.black : colors.accent} />
        </TouchableOpacity>

        {owner ? (
          <TouchableOpacity style={[styles.ownerBadge, isOwnedByMe && styles.myOwnerBadge]} onPress={() => isOwnedByMe ? Alert.alert("Squad Lock", "Already on your team!") : handleOpenTradeModal(item, owner)}>
            <Text style={[styles.ownerBadgeText, isOwnedByMe && styles.myOwnerBadgeText]} numberOfLines={1}>
              {owner.short_initials || owner.display_name}
            </Text>
          </TouchableOpacity>
        ) : (
          <TouchableOpacity style={[styles.waiverClaimAddBtn, isWaiverLocked && { backgroundColor: colors.surfacePressed }]} onPress={() => handlePlusButtonPress(item)}>
            <Ionicons name={isWaiverLocked ? "lock-closed" : "add"} size={isWaiverLocked ? 13 : 16} color={isWaiverLocked ? colors.textSecondary : colors.black} />
          </TouchableOpacity>
        )}
      </View>
    );
  };

  return (
    <SafeAreaView style={styles.safeContainer} edges={['bottom', 'left', 'right']}>
      <FirstVisitGuide
        guideId="players"
        title="Finding your next player"
        cards={[
          { icon: 'search-outline', title: 'Scout the pool', message: 'Search by name, then use the position and Available filters to narrow down every Premier League player.' },
          { icon: 'stats-chart-outline', title: 'Open the player card', message: 'Tap a player to see form, fixtures, availability and scoring history before making a move.' },
          { icon: 'add-circle-outline', title: 'Make your move', message: 'An add button starts a waiver claim or free-agent move. An owner badge shows who owns a player and can lead to a trade offer.' },
        ]}
      />
      {/* Top Search Input */}
      <View style={styles.searchBoxRow}>
        <Ionicons name="search" size={16} color={colors.textMuted} style={{ marginRight: 8 }} />
        <TextInput style={styles.searchInputField} placeholder="Search player name..." placeholderTextColor={colors.textMuted} value={searchQuery} onChangeText={setSearchQuery} />
        {searchQuery.length > 0 && (
          <TouchableOpacity
            style={styles.clearSearchButton}
            onPress={() => setSearchQuery('')}
            accessibilityRole="button"
            accessibilityLabel="Clear player search"
          >
            <Ionicons name="close-circle" size={18} color={colors.textMuted} />
          </TouchableOpacity>
        )}
        <TouchableOpacity style={[styles.filterButton, activeFilterCount > 0 && styles.filterButtonActive]} onPress={() => setFiltersVisible(true)}>
          <Ionicons name="options-outline" size={15} color={activeFilterCount > 0 ? colors.black : colors.accent} />
          <Text style={[styles.filterButtonText, activeFilterCount > 0 && styles.filterButtonTextActive]}>SORT & FILTER</Text>
          {activeFilterCount > 0 && <View style={styles.filterCount}><Text style={styles.filterCountText}>{activeFilterCount}</Text></View>}
        </TouchableOpacity>
      </View>

      {/* Position Filters */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.pillsScroll} contentContainerStyle={styles.pillsContainerRow}>
        {positions.map(pos => (
          <TouchableOpacity key={pos} style={[styles.pillBtn, selectedPosition === pos && styles.pillBtnActive]} onPress={() => setSelectedPosition(pos)}>
            <Text style={[styles.pillText, selectedPosition === pos && styles.pillTextActive]}>{pos}</Text>
          </TouchableOpacity>
        ))}
        <View style={styles.quickFilterDivider} />
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Show available players"
          accessibilityState={{ selected: ownershipFilters.includes('AVAILABLE') }}
          style={[styles.pillBtn, styles.availablePillBtn, ownershipFilters.includes('AVAILABLE') && styles.pillBtnActive]}
          onPress={() => setOwnershipFilters(current => current.includes('AVAILABLE')
            ? current.filter(item => item !== 'AVAILABLE')
            : [...current, 'AVAILABLE'])}
        >
          <Text style={[styles.pillText, styles.availablePillText, ownershipFilters.includes('AVAILABLE') && styles.pillTextActive]}>AVAILABLE</Text>
        </TouchableOpacity>
      </ScrollView>

      {/* Main List with Pull-To-Refresh */}
      {loading && allPlayers.length === 0 ? (
        <View style={styles.centered}><ActivityIndicator size="large" color={colors.accent} /></View>
      ) : (
        <FlatList 
          data={filteredPlayers} 
          keyExtractor={(item) => item.id.toString()} 
          renderItem={renderPlayerItem} 
          initialNumToRender={15} 
          maxToRenderPerBatch={20} 
          windowSize={10} 
          contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 5 }} 
          ListEmptyComponent={<Text style={styles.emptyText}>No matching assets found.</Text>}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={colors.accent}
              colors={[colors.accent]}
            />
          }
        />
      )}

      {/* Compact desktop popover / mobile bottom sheet for scouting controls */}
      <Modal visible={filtersVisible} animationType="slide" transparent presentationStyle="overFullScreen" statusBarTranslucent onRequestClose={() => setFiltersVisible(false)}>
        <View style={[styles.filterOverlay, Platform.OS === 'web' && styles.filterOverlayWeb]}>
          <View style={[styles.filterSheet, isMobileLayout && { paddingBottom: Math.max(safeArea.bottom, 8) }]}>
            <View style={styles.filterHeader}>
              <View>
                <Text style={styles.filterEyebrow}>PLAYER POOL</Text>
                <Text style={styles.filterTitle}>Sort & filter</Text>
              </View>
              <TouchableOpacity style={styles.filterClose} onPress={() => setFiltersVisible(false)}>
                <Ionicons name="close" size={20} color={colors.textPrimary} />
              </TouchableOpacity>
            </View>

            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.filterScrollContent}>
              <Text style={styles.filterSectionLabel}>Statistics period</Text>
              <View style={styles.segmentRow}>
                {(['CURRENT', 'LAST_SEASON'] as StatsPeriod[]).map(period => (
                  <TouchableOpacity key={period} style={[styles.segmentButton, statsPeriod === period && styles.segmentButtonActive]} onPress={() => setStatsPeriod(period)}>
                    <Text style={[styles.segmentButtonText, statsPeriod === period && styles.segmentButtonTextActive]}>
                      {period === 'CURRENT' ? 'Current season' : `Last season · ${getPreviousSeasonLabel()}`}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              <Text style={styles.filterSectionLabel}>Sort by</Text>
              <View style={styles.optionGrid}>
                {availableSortOptions.map(option => (
                  <TouchableOpacity key={option.key} style={[styles.optionButton, sortKey === option.key && styles.optionButtonActive]} onPress={() => setSortKey(option.key)}>
                    <Text style={[styles.optionButtonText, sortKey === option.key && styles.optionButtonTextActive]}>{option.label}</Text>
                  </TouchableOpacity>
                ))}
              </View>

              <Text style={styles.filterSectionLabel}>Availability</Text>
              <View style={styles.optionGrid}>
                {([
                  ['ALL', 'All players'], ['AVAILABLE', 'Available'], ['MINE', 'My squad'], ['OTHERS', 'Other squads'],
                ] as [OwnershipFilter, string][]).map(([value, label]) => (
                  <TouchableOpacity
                    key={value}
                    style={[styles.optionButton, (value === 'ALL' ? ownershipFilters.length === 0 : ownershipFilters.includes(value)) && styles.optionButtonActive]}
                    onPress={() => setOwnershipFilters(current => value === 'ALL' ? [] : current.includes(value) ? current.filter(item => item !== value) : [...current, value])}
                  >
                    <Text style={[styles.optionButtonText, (value === 'ALL' ? ownershipFilters.length === 0 : ownershipFilters.includes(value)) && styles.optionButtonTextActive]}>{label}</Text>
                  </TouchableOpacity>
                ))}
                <TouchableOpacity style={[styles.optionButton, watchlistOnly && styles.optionButtonActive]} onPress={() => setWatchlistOnly(value => !value)}>
                  <Text style={[styles.optionButtonText, watchlistOnly && styles.optionButtonTextActive]}>Watchlist only</Text>
                </TouchableOpacity>
              </View>

              <Text style={styles.filterSectionLabel}>Minimum minutes</Text>
              <View style={styles.optionGrid}>
                {[0, 90, 300, 600].map(value => (
                  <TouchableOpacity key={value} style={[styles.smallOptionButton, minimumMinutes === value && styles.optionButtonActive]} onPress={() => setMinimumMinutes(value)}>
                    <Text style={[styles.optionButtonText, minimumMinutes === value && styles.optionButtonTextActive]}>{value === 0 ? 'Any' : `${value}+`}</Text>
                  </TouchableOpacity>
                ))}
              </View>

              <Text style={styles.filterSectionLabel}>Club</Text>
              <View style={styles.clubGrid}>
                {['ALL', ...clubs].map(club => (
                  <TouchableOpacity
                    key={club}
                    style={[styles.clubButton, (club === 'ALL' ? selectedClubs.length === 0 : selectedClubs.includes(club)) && styles.optionButtonActive]}
                    onPress={() => setSelectedClubs(current => club === 'ALL' ? [] : current.includes(club) ? current.filter(item => item !== club) : [...current, club])}
                  >
                    <Text style={[styles.clubButtonText, (club === 'ALL' ? selectedClubs.length === 0 : selectedClubs.includes(club)) && styles.optionButtonTextActive]} numberOfLines={1}>{club === 'ALL' ? 'All clubs' : club}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </ScrollView>

            <View style={styles.filterFooter}>
              <TouchableOpacity style={styles.resetButton} onPress={() => {
                setStatsPeriod('CURRENT'); setSortKey('TOTAL_POINTS'); setSelectedClubs([]);
                setOwnershipFilters([]); setWatchlistOnly(false); setMinimumMinutes(0);
              }}>
                <Text style={styles.resetButtonText}>Reset</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.applyButton} onPress={() => setFiltersVisible(false)}>
                <Text style={styles.applyButtonText}>Show {filteredPlayers.length} players</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Player Details Card Modal */}
      <PlayerCardModal 
        visible={detailsVisible} 
        playerId={selectedModalPlayerId} 
        leagueId={activeLeagueId}
        currentGameweek={currentGameweek}
        onClose={closePlayerDetails}
      />

      {/* ROSTER-VALID WAIVER QUEUE MODAL (WAIVERS_OPEN) */}
      <Modal visible={isWaiverModalVisible} animationType="slide" transparent={true} presentationStyle="overFullScreen" statusBarTranslucent onRequestClose={() => !submittingWaiver && setIsWaiverModalVisible(false)}>
        <View style={[styles.modalOverlay, isMobileLayout && styles.modalOverlayMobile]}>
          <View style={[styles.modalContent, isMobileLayout && styles.modalContentMobile, isMobileLayout && { paddingTop: Math.max(safeArea.top, 8), paddingBottom: Math.max(safeArea.bottom, 8) }]}>
            <View style={styles.waiverModalHeaderRow}>
              <View>
                <Text style={styles.waiverModalEyebrow}>WAIVER CLAIM</Text>
                <Text style={styles.modalHeader}>Build your claim</Text>
              </View>
              <TouchableOpacity
                style={styles.waiverCloseButton}
                disabled={submittingWaiver}
                onPress={() => setIsWaiverModalVisible(false)}
                accessibilityLabel="Close waiver claim"
              >
                <Ionicons name="close" size={20} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>
            {selectedPoolPlayer && (
              <View style={styles.waiverSelectionDeck}>
                <View style={[styles.waiverSelectionCard, styles.waiverAddCard]}>
                  <TouchableOpacity
                    style={styles.waiverCardInfoButton}
                    onPress={() => openPlayerDetails(selectedPoolPlayer.id, true)}
                    accessibilityRole="button"
                    accessibilityLabel={`View ${selectedPoolPlayer.web_name} stats`}
                  >
                    <Ionicons name="information-circle-outline" size={18} color={colors.accent} />
                  </TouchableOpacity>
                  <Text style={styles.waiverCardLabel}>CLAIM</Text>
                  <View style={styles.waiverPlayerPhoto}>
                    <PlayerHeadshot code={selectedPoolPlayer.code} photoCode={selectedPoolPlayer.photo_code} teamId={selectedPoolPlayer.team_id} style={styles.waiverHeadshot} fallbackSize={44} />
                  </View>
                  <Text style={styles.waiverCardPlayerName} numberOfLines={1}>{selectedPoolPlayer.web_name}</Text>
                  <View style={styles.waiverCardMetaRow}>
                    <Text style={styles.waiverCardMeta} numberOfLines={1}>{selectedPoolPlayer.team_short_name || selectedPoolPlayer.team_name}</Text>
                    <View style={[styles.waiverPositionBadge, { backgroundColor: POSITION_COLORS[selectedPoolPlayer.element_type] || colors.accent }]}>
                      <Text style={styles.waiverPositionBadgeText}>{selectedPoolPlayer.element_type}</Text>
                    </View>
                  </View>
                </View>
                <View style={styles.waiverSwapArrow}>
                  <Ionicons name="swap-horizontal" size={20} color={colors.accent} />
                </View>
                <View style={[styles.waiverSelectionCard, styles.waiverDropCard, !selectedRosterPlayerId && styles.waiverDropCardEmpty]}>
                  <Text style={styles.waiverCardLabel}>RELEASE</Text>
                  {selectedRosterPlayerId ? (
                    (() => {
                      const p = eligibleRosterPlayers.find(x => x.id === selectedRosterPlayerId);
                      return (
                        <>
                          <View style={styles.waiverPlayerPhoto}>
                            <PlayerHeadshot code={p?.code} photoCode={p?.photo_code} teamId={p?.team_id} style={styles.waiverHeadshot} fallbackSize={44} />
                          </View>
                          <Text style={[styles.waiverCardPlayerName, { color: colors.danger }]} numberOfLines={1}>{p?.web_name}</Text>
                          <View style={styles.waiverCardMetaRow}>
                            <Text style={styles.waiverCardMeta} numberOfLines={1}>{p?.team_short_name || p?.team_name}</Text>
                            <View style={[styles.waiverPositionBadge, { backgroundColor: POSITION_COLORS[p?.element_type || ''] || colors.danger }]}>
                              <Text style={styles.waiverPositionBadgeText}>{p?.element_type}</Text>
                            </View>
                          </View>
                        </>
                      );
                    })()
                  ) : (
                    <View style={styles.waiverDropPlaceholder}>
                      <Ionicons name="person-remove-outline" size={25} color={colors.textMuted} />
                      <Text style={styles.emptySwapText}>Choose a player below</Text>
                    </View>
                  )}
                </View>
              </View>
            )}

            <View style={styles.waiverSelectionHeading}>
              <View>
                <Text style={styles.selectionTitle}>Choose a player to release</Text>
                <Text style={styles.waiverSelectionHint}>
                  {rosterType === 'FLEXIBLE' ? 'Only valid squad swaps are shown.' : `Select a ${selectedPoolPlayer?.element_type} from your squad.`}
                </Text>
              </View>
              <Text style={styles.waiverSelectionCount}>{eligibleRosterPlayers.length} eligible</Text>
            </View>
            <View style={styles.rosterSelectorViewport}>
              <ScrollView
                style={styles.rosterSelectorList}
                contentContainerStyle={styles.rosterSelectorGrid}
                showsVerticalScrollIndicator={eligibleRosterPlayers.length > 12}
              >
                {eligibleRosterPlayers.length === 0 ? (
                  <Text style={styles.noPlayersText}>No squad player can be dropped while keeping a valid roster.</Text>
                ) : (
                  eligibleRosterPlayers.map((player) => {
                    const isSelected = selectedRosterPlayerId === player.id;
                    return (
                      <View
                        key={player.id}
                        style={[
                          styles.waiverPlayerSelectCard,
                          isMobileLayout ? styles.waiverPlayerSelectCardMobile : styles.waiverPlayerSelectCardDesktop,
                          isSelected && styles.waiverPlayerSelectCardActive,
                        ]}
                      >
                        <TouchableOpacity
                          style={styles.waiverPlayerSelectTrigger}
                        onPress={() => {
                          setSelectedRosterPlayerId(player.id);
                          setWaiverSubmitError(null);
                        }}
                        accessibilityRole="button"
                        accessibilityState={{ selected: isSelected }}
                        accessibilityLabel={`Select ${player.web_name} to release`}
                      >
                        <View style={styles.waiverPlayerSelectPhoto}>
                          <PlayerHeadshot code={player.code} photoCode={player.photo_code} teamId={player.team_id} style={styles.waiverListHeadshot} fallbackSize={30} />
                        </View>
                        <View style={styles.waiverPlayerSelectIdentity}>
                          <Text style={[styles.rosterSelectName, isSelected && styles.rosterSelectNameActive]} numberOfLines={1}>{player.web_name}</Text>
                          <View style={styles.waiverPlayerSelectMetaRow}>
                            <Text style={styles.rosterSelectTeam} numberOfLines={1}>{player.team_short_name || player.team_name}</Text>
                            <View style={[styles.waiverPositionBadge, styles.waiverPositionBadgeCompact, { backgroundColor: POSITION_COLORS[player.element_type] || colors.accent }]}>
                              <Text style={styles.waiverPositionBadgeText}>{player.element_type}</Text>
                            </View>
                          </View>
                        </View>
                        {isSelected && <Ionicons name="checkmark-circle" size={18} color={colors.accent} />}
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={styles.rosterInfoButton}
                          onPress={() => openPlayerDetails(player.id, true)}
                          accessibilityRole="button"
                          accessibilityLabel={`View ${player.web_name} stats`}
                        >
                          <Ionicons name="information-circle-outline" size={20} color={colors.accent} />
                        </TouchableOpacity>
                      </View>
                    );
                  })
                )}
              </ScrollView>
            </View>

            {waiverSubmitError && (
              <View style={styles.waiverSubmitError} accessibilityRole="alert">
                <Ionicons name="alert-circle" size={18} color={colors.danger} />
                <Text style={styles.waiverSubmitErrorText}>{waiverSubmitError}</Text>
              </View>
            )}

            <View style={styles.modalActionRow}>
              <TouchableOpacity style={[styles.modalButton, styles.modalButtonCancel]} disabled={submittingWaiver} onPress={() => setIsWaiverModalVisible(false)}>
                <Text style={styles.modalButtonCancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.modalButton, styles.modalButtonConfirm, !selectedRosterPlayerId && styles.modalButtonDisabled]} disabled={!selectedRosterPlayerId || submittingWaiver} onPress={handleSubmitWaiverClaim}>
                {submittingWaiver ? <ActivityIndicator size="small" color={colors.accentForeground} /> : <Text style={styles.modalButtonConfirmText}>Create Claim</Text>}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* INSTANT FREE AGENT SWAP MODAL (FREE_AGENCY) */}
      {activeLeagueId && (
        <FreeAgentClaimModal
          visible={isFreeAgentModalVisible}
          leagueId={activeLeagueId}
          currentGameweek={currentGameweek}
          targetPlayer={freeAgentTargetPlayer}
          onClose={() => {
            setIsFreeAgentModalVisible(false);
            setFreeAgentTargetPlayer(null);
          }}
          onSuccess={loadScoutEngineContext}
        />
      )}

      {/* SHARED TRADE DESK MODAL INSTANCE */}
      <TradeDeskModal
        visible={isTradeModalVisible}
        onClose={() => setIsTradeModalVisible(false)}
        targetPlayer={tradeTargetPlayer}
        tradePartner={tradeOwnerInfo}
        leagueId={activeLeagueId}
        currentUserId={currentUserId}
        currentGameweek={currentGameweek}
        onSuccess={loadScoutEngineContext}
      />

    </SafeAreaView>
  );
}

const createStyles = (colors: AppColors) => StyleSheet.create({
  safeContainer: { flex: 1, backgroundColor: colors.background },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: colors.background },
  searchBoxRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, paddingLeft: 12, paddingRight: 5, marginHorizontal: 16, marginTop: 12, marginBottom: 8, borderRadius: 6, height: 44 },
  searchInputField: { flex: 1, color: colors.textPrimary, fontSize: 13, fontWeight: '600' },
  clearSearchButton: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  filterButton: { height: 32, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, borderRadius: 4, borderWidth: 1, borderColor: colors.borderStrong, backgroundColor: colors.surfaceRaised },
  filterButtonActive: { backgroundColor: colors.accentFill, borderColor: colors.accent },
  filterButtonText: { color: colors.accent, fontSize: 8, fontWeight: '900', marginLeft: 4 },
  filterButtonTextActive: { color: colors.accentForeground },
  filterCount: { minWidth: 16, height: 16, paddingHorizontal: 3, marginLeft: 4, borderRadius: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.black },
  filterCountText: { color: colors.accent, fontSize: 8, fontWeight: '900' },
  pillsScroll: { flexGrow: 0, flexShrink: 0 },
  pillsContainerRow: { flexDirection: 'row', paddingHorizontal: 16, paddingBottom: 8 },
  pillBtn: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, paddingVertical: 6, paddingHorizontal: 12, borderRadius: 20, marginRight: 6 },
  pillBtnActive: { backgroundColor: colors.accentFill, borderColor: colors.accent },
  pillText: { color: colors.textMuted, fontSize: 11, fontWeight: '800' },
  pillTextActive: { color: colors.accentForeground, fontWeight: '900' },
  quickFilterDivider: { width: 1, alignSelf: 'stretch', marginVertical: 3, marginLeft: 1, marginRight: 7, backgroundColor: colors.borderStrong },
  availablePillBtn: { borderColor: colors.accent },
  availablePillText: { color: colors.accent },
  playerRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, paddingRight: 8, borderRadius: 4, marginBottom: 4 },
  playerCardMainTrigger: { flex: 1, flexDirection: 'row', alignItems: 'center', paddingVertical: 6, paddingHorizontal: 8 },
  playerMeta: { flex: 1, marginLeft: 2, paddingRight: 4, justifyContent: 'center' },
  playerRowFlow: { flexDirection: 'row', alignItems: 'center' },
  playerName: { color: colors.textPrimary, fontSize: 14, fontWeight: '800', marginRight: 8 },
  playerNameInfoIcon: { marginRight: 8 },
  playerClubShort: { color: colors.textMuted, fontSize: 10, fontWeight: '800', textTransform: 'uppercase', marginRight: 8 },
  positionBadgeChip: { paddingHorizontal: 4, paddingVertical: 1, borderRadius: 2, justifyContent: 'center', alignItems: 'center' },
  positionChipText: { color: colors.black, fontSize: 8, fontWeight: '900', letterSpacing: 0.1 },
  availabilityBadge: { flexDirection: 'row', alignItems: 'center', gap: 2, marginRight: 6, paddingHorizontal: 4, paddingVertical: 2, borderRadius: 3, minWidth: 30, justifyContent: 'center' },
  availabilityBadgeText: { color: '#FFFFFF', fontSize: 8, lineHeight: 10, fontWeight: '900', letterSpacing: 0.2 },
  pointsColumn: { alignItems: 'center', justifyContent: 'center', marginRight: 8, minWidth: 42 },
  pointsValueText: { color: colors.accent, fontSize: 14, fontWeight: '900' },
  pointsLabelText: { color: colors.textDisabled, fontSize: 7, fontWeight: '900', marginTop: -3 },
  watchlistBtn: { padding: 6, backgroundColor: colors.surfaceMuted, borderRadius: 4, borderWidth: 1, borderColor: colors.border, marginRight: 4 },
  watchlistBtnActive: { backgroundColor: colors.accentFill, borderColor: colors.accent },
  waiverClaimAddBtn: { width: 36, height: 28, backgroundColor: colors.accentFill, borderRadius: 4, justifyContent: 'center', alignItems: 'center' },
  ownerBadge: { width: 36, height: 28, backgroundColor: colors.surfacePressed, borderRadius: 4, borderWidth: 1, borderColor: colors.borderStrong, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 2 },
  myOwnerBadge: { backgroundColor: '#0052cc33', borderColor: '#0052cc' },
  ownerBadgeText: { color: colors.textSecondary, fontSize: 9, fontWeight: '800', textAlign: 'center' },
  myOwnerBadgeText: { color: '#0052cc', fontWeight: '900' },
  emptyText: { color: colors.textMuted, textAlign: 'center', marginTop: 40, fontWeight: '700', fontSize: 13 },
  filterOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.72)', justifyContent: 'flex-end', alignItems: 'center' },
  filterOverlayWeb: { justifyContent: 'center', padding: 24 },
  filterSheet: { width: '100%', maxWidth: 640, maxHeight: '90%', backgroundColor: colors.surface, borderTopLeftRadius: 18, borderTopRightRadius: 18, borderWidth: 1, borderColor: colors.borderStrong, overflow: 'hidden' },
  filterHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 18, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: colors.border },
  filterEyebrow: { color: colors.accent, fontSize: 8, fontWeight: '900', letterSpacing: 0.8 },
  filterTitle: { color: colors.textPrimary, fontSize: 18, fontWeight: '900', textTransform: 'uppercase', marginTop: 2 },
  filterClose: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surfacePressed },
  filterScrollContent: { padding: 16, paddingBottom: 20 },
  filterSectionLabel: { color: colors.textMuted, fontSize: 9, fontWeight: '900', textTransform: 'uppercase', letterSpacing: 0.7, marginTop: 12, marginBottom: 7 },
  segmentRow: { flexDirection: 'row', gap: 6 },
  segmentButton: { flex: 1, minHeight: 36, borderRadius: 5, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8, backgroundColor: colors.surfaceRaised },
  segmentButtonActive: { backgroundColor: colors.accentFill, borderColor: colors.accent },
  segmentButtonText: { color: colors.textSecondary, fontSize: 10, fontWeight: '800', textAlign: 'center' },
  segmentButtonTextActive: { color: colors.accentForeground, fontWeight: '900' },
  optionGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  optionButton: { width: '48%', minHeight: 34, borderRadius: 5, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surfaceRaised, justifyContent: 'center', paddingHorizontal: 10, paddingVertical: 7 },
  smallOptionButton: { minWidth: 62, minHeight: 34, borderRadius: 5, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surfaceRaised, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10 },
  optionButtonActive: { backgroundColor: colors.accentFill, borderColor: colors.accent },
  optionButtonText: { color: colors.textSecondary, fontSize: 10, fontWeight: '800' },
  optionButtonTextActive: { color: colors.accentForeground, fontWeight: '900' },
  clubGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  clubButton: { width: '31%', minHeight: 32, borderRadius: 5, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surfaceRaised, justifyContent: 'center', paddingHorizontal: 8 },
  clubButtonText: { color: colors.textSecondary, fontSize: 9, fontWeight: '800' },
  filterFooter: { flexDirection: 'row', padding: 12, borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.backgroundElevated },
  resetButton: { width: 90, height: 40, borderRadius: 5, borderWidth: 1, borderColor: colors.borderStrong, alignItems: 'center', justifyContent: 'center', marginRight: 8 },
  resetButtonText: { color: colors.textSecondary, fontSize: 11, fontWeight: '900', textTransform: 'uppercase' },
  applyButton: { flex: 1, height: 40, borderRadius: 5, backgroundColor: colors.accentFill, alignItems: 'center', justifyContent: 'center' },
  applyButtonText: { color: colors.accentForeground, fontSize: 11, fontWeight: '900', textTransform: 'uppercase' },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.85)', justifyContent: 'center', alignItems: 'center' },
  modalOverlayMobile: { justifyContent: 'flex-start', alignItems: 'stretch' },
  modalContent: { backgroundColor: colors.backgroundElevated, width: '90%', maxHeight: '80%', borderRadius: 16, padding: 20, borderWidth: 1, borderColor: colors.borderStrong },
  modalContentMobile: { width: '100%', height: '100%', maxHeight: undefined, borderRadius: 0, borderWidth: 0, paddingHorizontal: 12 },
  waiverModalHeaderRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
  waiverModalEyebrow: { color: colors.accent, fontSize: 9, fontWeight: '900', letterSpacing: 0.7 },
  modalHeader: { color: colors.textPrimary, fontSize: 18, fontWeight: '900', textTransform: 'uppercase', marginTop: 2 },
  waiverCloseButton: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: 18 },
  waiverSelectionDeck: { flexDirection: 'row', alignItems: 'stretch', gap: 8, backgroundColor: colors.backgroundDeep, padding: 8, borderRadius: 12, borderWidth: 1, borderColor: colors.border, marginBottom: 14 },
  waiverSelectionCard: { flex: 1, minWidth: 0, minHeight: 142, alignItems: 'center', justifyContent: 'center', padding: 10, backgroundColor: colors.surface, borderRadius: 9, borderWidth: 1, borderColor: colors.borderStrong },
  waiverAddCard: { borderColor: colors.accentBorder, backgroundColor: colors.accentSoft },
  waiverDropCard: { borderColor: colors.dangerBorder },
  waiverDropCardEmpty: { borderStyle: 'dashed', borderColor: colors.borderStrong, backgroundColor: colors.surfaceMuted },
  waiverCardInfoButton: { position: 'absolute', top: 5, left: 5, width: 29, height: 29, alignItems: 'center', justifyContent: 'center', zIndex: 1 },
  waiverCardLabel: { alignSelf: 'flex-start', color: colors.textMuted, fontSize: 8, fontWeight: '900', letterSpacing: 0.6, marginBottom: 4 },
  waiverPlayerPhoto: { width: 48, height: 48, alignItems: 'center', justifyContent: 'flex-end', overflow: 'hidden', borderRadius: 24, backgroundColor: colors.surfaceRaised, marginBottom: 5 },
  waiverHeadshot: { width: 48, height: 48 },
  waiverCardPlayerName: { width: '100%', color: colors.accent, fontSize: 13, fontWeight: '900', textAlign: 'center' },
  waiverCardMetaRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, width: '100%', marginTop: 4 },
  waiverCardMeta: { flexShrink: 1, color: colors.textMuted, fontSize: 9, fontWeight: '800', textTransform: 'uppercase' },
  waiverPositionBadge: { minWidth: 29, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4, paddingVertical: 2, borderRadius: 3 },
  waiverPositionBadgeCompact: { minWidth: 25, paddingHorizontal: 3, paddingVertical: 1 },
  waiverPositionBadgeText: { color: colors.black, fontSize: 7, fontWeight: '900' },
  waiverSwapArrow: { width: 28, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  waiverDropPlaceholder: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 6 },
  emptySwapText: { color: colors.textDisabled, fontSize: 11, fontWeight: '700', textAlign: 'center', paddingHorizontal: 4 },
  waiverSelectionHeading: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: 10, marginBottom: 8 },
  selectionTitle: { color: colors.textPrimary, fontSize: 13, fontWeight: '900', textTransform: 'uppercase', letterSpacing: 0.3 },
  waiverSelectionHint: { color: colors.textMuted, fontSize: 10, fontWeight: '600', marginTop: 3 },
  waiverSelectionCount: { color: colors.accent, fontSize: 9, fontWeight: '900', textTransform: 'uppercase', paddingBottom: 1 },
  rosterSelectorViewport: { flex: 1, minHeight: 180 },
  rosterSelectorList: { flex: 1, borderWidth: 1, borderColor: colors.border, borderRadius: 10, backgroundColor: colors.backgroundDeep },
  rosterSelectorGrid: { padding: 7, gap: 4 },
  waiverPlayerSelectCard: { minHeight: 46, position: 'relative', backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: 6, overflow: 'hidden' },
  waiverPlayerSelectCardMobile: { width: '100%' },
  waiverPlayerSelectCardDesktop: { width: '100%' },
  waiverPlayerSelectCardActive: { backgroundColor: colors.accentSoft, borderColor: colors.accent },
  waiverPlayerSelectTrigger: { flex: 1, flexDirection: 'row', alignItems: 'center', paddingVertical: 7, paddingLeft: 40, paddingRight: 10 },
  waiverPlayerSelectPhoto: { width: 36, height: 36, alignItems: 'center', justifyContent: 'flex-end', overflow: 'hidden', borderRadius: 18, backgroundColor: colors.surfaceRaised, marginRight: 7 },
  waiverListHeadshot: { width: 36, height: 36 },
  waiverPlayerSelectIdentity: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  waiverPlayerSelectMetaRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  rosterInfoButton: { position: 'absolute', top: 7, left: 5, width: 28, height: 28, alignItems: 'center', justifyContent: 'center' },
  rosterSelectName: { color: colors.textPrimary, fontSize: 11, fontWeight: '900' },
  rosterSelectNameActive: { color: colors.accent },
  rosterSelectTeam: { flexShrink: 1, color: colors.textMuted, fontSize: 8, fontWeight: '800', textTransform: 'uppercase' },
  noPlayersText: { color: colors.textMuted, textAlign: 'center', padding: 20, fontSize: 12, fontWeight: '700' },
  waiverSubmitError: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, marginTop: 10, padding: 10, borderWidth: 1, borderColor: colors.dangerBorder, borderRadius: 8, backgroundColor: colors.dangerSoft },
  waiverSubmitErrorText: { flex: 1, color: colors.danger, fontSize: 11, fontWeight: '700', lineHeight: 16 },
  modalActionRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 10 },
  modalButton: { flex: 1, paddingVertical: 12, borderRadius: 8, alignItems: 'center', marginHorizontal: 6, justifyContent: 'center' },
  modalButtonCancel: { backgroundColor: colors.surfacePressed },
  modalButtonConfirm: { backgroundColor: colors.accentFill },
  modalButtonDisabled: { backgroundColor: colors.surfaceMuted },
  modalButtonCancelText: { color: colors.textPrimary, fontWeight: '800', fontSize: 13 },
  modalButtonConfirmText: { color: colors.accentForeground, fontWeight: '800', fontSize: 13 },
});
