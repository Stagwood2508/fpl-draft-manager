import React, { useMemo, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import LeagueStatsScreen from '@/features/analysis/components/LeagueStatsScreen';
import PlayerAnalysisScreen from '@/features/analysis/components/PlayerAnalysisScreen';
import { AppColors } from '@/constants/theme';
import { useAppTheme } from '@/features/appearance/hooks/useAppTheme';

type Section = 'LEAGUE' | 'PLAYERS';

export default function StatsAndAnalysisScreen() {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [section, setSection] = useState<Section>('LEAGUE');

  return <View style={styles.container}>
    <View style={styles.tabs} accessibilityRole="tablist">
      {([{ key: 'LEAGUE', title: 'LEAGUE STATS' }, { key: 'PLAYERS', title: 'PLAYER ANALYSIS' }] as const).map(item => (
        <TouchableOpacity key={item.key} style={[styles.tab, section === item.key && styles.activeTab]} onPress={() => setSection(item.key)} accessibilityRole="tab" accessibilityState={{ selected: section === item.key }}>
          <Text style={[styles.label, section === item.key && styles.activeLabel]}>{item.title}</Text>
        </TouchableOpacity>
      ))}
    </View>
    <View style={styles.content}>{section === 'LEAGUE' ? <LeagueStatsScreen /> : <PlayerAnalysisScreen />}</View>
  </View>;
}

const createStyles = (colors: AppColors) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  tabs: { flexDirection: 'row', backgroundColor: colors.backgroundDeep, borderBottomWidth: 1, borderBottomColor: colors.border },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 46, borderBottomWidth: 3, borderBottomColor: 'transparent' },
  activeTab: { borderBottomColor: colors.accentFill },
  label: { color: colors.textMuted, fontSize: 10, fontWeight: '900', letterSpacing: 0.3 },
  activeLabel: { color: colors.accent },
  content: { flex: 1 },
});
