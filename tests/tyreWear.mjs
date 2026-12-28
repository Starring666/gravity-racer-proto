import assert from 'node:assert/strict';
import { lapLoss, tyreSeverity } from '../src/tyreWear.js?v=222';

for (const [remaining, percent] of [
  [100, 0], [80, 0.75], [60, 2.25], [50, 3.75], [40, 6],
  [30, 9], [20, 15], [10, 25.5], [0, 36],
]) {
  assert.ok(Math.abs(lapLoss(remaining / 100) * 100 - percent) < 1e-9);
}
for (const sample of [lapLoss, tyreSeverity]) {
  assert.equal(sample(1), 0);
  assert.equal(sample(1.1), 0);
  assert.equal(sample(-0.1), sample(0));
  for (let i = 1; i <= 1000; i++) {
    assert.ok(sample(i / 1000) < sample((i - 1) / 1000));
  }
}
