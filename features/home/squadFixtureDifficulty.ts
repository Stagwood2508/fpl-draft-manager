// Average each player's fixtures first, so a double gameweek does not count that player twice.
export function averageSquadDifficulty(fixturesByPlayer: (number | null)[][]): { average: number | null; ratedPlayers: number } {
  const players = fixturesByPlayer.map(fixtures => {
    const ratings = fixtures.filter((value): value is number => value !== null && Number.isFinite(value) && value >= 1 && value <= 5);
    return ratings.length ? ratings.reduce((sum, value) => sum + value, 0) / ratings.length : null;
  }).filter((value): value is number => value !== null);
  return { average: players.length ? players.reduce((sum, value) => sum + value, 0) / players.length : null, ratedPlayers: players.length };
}
