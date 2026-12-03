import { createMaterialTopTabNavigator } from 'expo-router/js-top-tabs';
import { withLayoutContext } from 'expo-router';
import { useAppTheme } from '@/features/appearance/hooks/useAppTheme';

const { Navigator } = createMaterialTopTabNavigator();

// Create an Expo Router-compatible Material Top Tabs component
export const MaterialTopTabs = withLayoutContext(Navigator);

export default function LeagueLayout() {
  const { colors } = useAppTheme();
  return (
    <MaterialTopTabs
      screenOptions={{
        tabBarStyle: { 
          backgroundColor: colors.backgroundDeep,
          borderBottomWidth: 1, 
          borderBottomColor: colors.border,
        },
        tabBarLabelStyle: { 
          fontSize: 10,
          fontWeight: '900',
          letterSpacing: 0.5
        },
        tabBarActiveTintColor: colors.accent,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarIndicatorStyle: { 
          backgroundColor: colors.accentFill,
          height: 3, 
          borderRadius: 2 
        },
      }}
    >
      <MaterialTopTabs.Screen
        name="index"
        options={{
          title: 'STANDINGS',
        }}
      />
      <MaterialTopTabs.Screen
        name="matches"
        options={{
          title: 'MATCHES',
        }}
      />
      <MaterialTopTabs.Screen
        name="squads"
        options={{ title: 'SQUADS' }}
      />
      <MaterialTopTabs.Screen
        name="cups"
        options={{
          title: 'CUPS',
        }}
      />
      <MaterialTopTabs.Screen
        name="stats"
        options={{
          title: 'STATS',
        }}
      />
    </MaterialTopTabs>
  );
}
