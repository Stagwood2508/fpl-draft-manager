import assert from 'node:assert/strict';
import { averageSquadDifficulty } from '../features/home/squadFixtureDifficulty.ts';

assert.deepEqual(averageSquadDifficulty([[2, 4], [5], [], [null]]), { average: 4, ratedPlayers: 2 });
assert.deepEqual(averageSquadDifficulty([[], [null], [0, 6]]), { average: null, ratedPlayers: 0 });
assert.deepEqual(averageSquadDifficulty([[1], [2], [3], [4], [5]]), { average: 3, ratedPlayers: 5 });
console.log('Squad fixture difficulty checks passed.');
