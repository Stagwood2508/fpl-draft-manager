import assert from 'node:assert/strict';
import { averageSquadDifficulty, relativeDifficultyBands } from '../features/home/squadFixtureDifficulty.ts';

assert.deepEqual(averageSquadDifficulty([[2, 4], [5], [], [null]]), { average: 4, ratedPlayers: 2 });
assert.deepEqual(averageSquadDifficulty([[], [null], [0, 6]]), { average: null, ratedPlayers: 0 });
assert.deepEqual(averageSquadDifficulty([[1], [2], [3], [4], [5]]), { average: 3, ratedPlayers: 5 });
assert.deepEqual(relativeDifficultyBands([2.6, 2.8, 3, null]), [0, 2, 4, null]);
assert.deepEqual(relativeDifficultyBands([3, 3, null]), [2, 2, null]);
assert.deepEqual(relativeDifficultyBands([2.81, 2.84, 3.2]), [0, 0, 4]);
assert.deepEqual(relativeDifficultyBands([null]), [null]);
console.log('Squad fixture difficulty checks passed.');
