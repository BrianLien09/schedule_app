import assert from 'node:assert/strict';
import test from 'node:test';
import { lensStyles, restingLens, simulateLens } from '@/lib/liquidLens';

const ITEM = 65;

test('鏡片移動時會拉長，最後準確停在目標格', () => {
  const frames = simulateLens(restingLens(0, ITEM), 3, ITEM);
  const widest = Math.max(...frames.map(({ left, right }) => right - left));

  assert.ok(widest > ITEM * 1.3);
  assert.deepEqual(frames.at(-1), restingLens(3, ITEM));

  // 倒數第二格要已經很接近，不然最後一格看起來會跳一下
  const beforeEnd = frames.at(-2);
  assert.ok(beforeEnd && Math.abs(beforeEnd.left - ITEM * 3) < 0.5);
});

test('滑到一半改去別格時，從目前位置接著走', () => {
  const halfway = simulateLens(restingLens(0, ITEM), 3, ITEM)[6];
  const frames = simulateLens(halfway, 1, ITEM);

  assert.equal(frames[0], halfway);
  assert.ok(Math.abs(frames[1].left - halfway.left) < 20);
  assert.deepEqual(frames.at(-1), restingLens(1, ITEM));
});

test('靜止時圖示不位移也不縮放', () => {
  const styles = lensStyles(restingLens(1, ITEM), { itemWidth: ITEM, trackWidth: ITEM * 4 });

  assert.equal(styles['lens-start'].transform, 'translate3d(65.00px, 0, 0) scale(1, 1.0000)');
  assert.equal(styles['lens-end'].transform, 'translate3d(-195.00px, 0, 0)');
  // 65 - 195 + 130 = 0，三層位移剛好抵銷
  assert.equal(styles['lens-faces'].transform, 'translate3d(130.00px, 0, 0) scale(1.0000, 1.0000)');
  assert.equal(styles.solid.opacity, '1.000');
});
