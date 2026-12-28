import assert from 'node:assert/strict';
import { wakeAtDistance, maxDragReduction, padSpeedBonus, towAcceleration } from '../src/slipstream.js?v=224';

assert.equal(wakeAtDistance(6.5), 1);
assert.equal(wakeAtDistance(40), 0.2);
assert.equal(wakeAtDistance(52), 0);
for (let i = 651; i <= 5200; i++) {
  assert.ok(wakeAtDistance(i / 100) < wakeAtDistance((i - 1) / 100));
}
assert.equal(maxDragReduction, 0.32);
assert.equal(padSpeedBonus * 3.6, 12);
assert.equal(towAcceleration(150, 3, 1), 4);
assert.equal(towAcceleration(150, 3, wakeAtDistance(40)), 0.8);
assert.equal(towAcceleration(150, 3, 0), 0);
