export type ClubFixture = { home_team_id: number; away_team_id: number; home_score: number | null; away_score: number | null; kickoff_time: string | null; is_finished: boolean; is_finished_provisional: boolean };
export type ComparisonPlayer = { teamId: number | null; minutes: number; lineupStatus: string };
export type Comparison = { played: number; clubPlaying: number; upcoming: number; noAppearance: number; unknown: number; anotherFixture: number };

export function compareStartingPlayers(players: ComparisonPlayer[], fixtures: ClubFixture[], now: number): Comparison {
  const result: Comparison = { played: 0, clubPlaying: 0, upcoming: 0, noAppearance: 0, unknown: 0, anotherFixture: 0 };
  for (const player of players.filter(item => item.lineupStatus !== 'BENCH')) {
    const clubFixtures = fixtures.filter(fixture => player.teamId != null && (fixture.home_team_id === player.teamId || fixture.away_team_id === player.teamId));
    const upcoming = clubFixtures.some(fixture => !fixture.is_finished && !fixture.is_finished_provisional && fixture.home_score == null && fixture.away_score == null && fixture.kickoff_time != null && Date.parse(fixture.kickoff_time) > now);
    const live = clubFixtures.some(fixture => !fixture.is_finished && !fixture.is_finished_provisional && (fixture.home_score != null || fixture.away_score != null));
    const uncertain = clubFixtures.length === 0 || clubFixtures.some(fixture => !fixture.is_finished && !fixture.is_finished_provisional && fixture.home_score == null && fixture.away_score == null && (!fixture.kickoff_time || !Number.isFinite(Date.parse(fixture.kickoff_time)) || Date.parse(fixture.kickoff_time) <= now));
    if (player.minutes > 0 && upcoming) result.anotherFixture++;
    if (live) result.clubPlaying++;
    else if (uncertain) result.unknown++;
    else if (upcoming) result.upcoming++;
    else if (player.minutes > 0) result.played++;
    else result.noAppearance++;
  }
  return result;
}
