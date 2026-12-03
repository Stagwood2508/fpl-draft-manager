import assert from 'node:assert/strict';
import { compareStartingPlayers } from '../features/home/liveMatchComparison.ts';

const now = Date.parse('2026-12-03T15:00:00Z');
const fixture = (team, values = {}) => ({ home_team_id: team, away_team_id: 99, home_score: null, away_score: null, kickoff_time: '2026-12-04T15:00:00Z', is_finished: false, is_finished_provisional: false, ...values });
const player = (team, minutes = 0, lineupStatus = 'STARTING') => ({ teamId: team, minutes, lineupStatus });
const result = compareStartingPlayers([
  player(1, 90), player(2, 30), player(3), player(4), player(5), player(6, 70), player(7), player(3, 0, 'BENCH'),
], [
  fixture(1, { is_finished: true }), fixture(2, { home_score: 1, away_score: 0 }), fixture(3),
  fixture(4, { is_finished_provisional: true }), fixture(5, { kickoff_time: null }),
  fixture(6, { is_finished: true }), fixture(6),
], now);
assert.deepEqual(result, { played: 1, clubPlaying: 1, upcoming: 2, noAppearance: 1, unknown: 2, anotherFixture: 1 });
assert.equal(compareStartingPlayers([player(1)], [fixture(1, { kickoff_time: '2026-12-03T14:00:00Z' })], now).unknown, 1);
console.log('Live match comparison checks passed.');
