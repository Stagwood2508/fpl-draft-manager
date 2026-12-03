// Average each player's fixtures first, so a double gameweek does not count that player twice.
export function averageSquadDifficulty(fixturesByPlayer: (number | null)[][]): { average: number | null; ratedPlayers: number } {
  const players = fixturesByPlayer.map(fixtures => {
    const ratings = fixtures.filter((value): value is number => value !== null && Number.isFinite(value) && value >= 1 && value <= 5);
    return ratings.length ? ratings.reduce((sum, value) => sum + value, 0) / ratings.length : null;
  }).filter((value): value is number => value !== null);
  return { average: players.length ? players.reduce((sum, value) => sum + value, 0) / players.length : null, ratedPlayers: players.length };
}

// Compare the displayed averages so visually identical scores receive the same colour.
export function relativeDifficultyBands(averages: (number | null)[]): (number | null)[] {
  const rounded = averages.map(value => value === null || !Number.isFinite(value) ? null : Number(value.toFixed(1)));
  const values = rounded.filter((value): value is number => value !== null);
  if (!values.length) return rounded.map(() => null);
  const min = Math.min(...values);
  const max = Math.max(...values);
  return rounded.map(value => value === null ? null : min === max ? 2 : Math.round(((value - min) / (max - min)) * 4));
}
