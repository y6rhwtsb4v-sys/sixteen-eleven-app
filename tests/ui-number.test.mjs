import test from 'node:test';
import assert from 'node:assert/strict';
import { heightFor, shareLeft, fit, figures, easeOut, WIDTH_MIN, WIDTH_MAX } from '../src/number.js';

test('height is 60 plus the share of 130', () => {
  assert.equal(heightFor(0), 60);
  assert.equal(heightFor(1), 190);
  assert.equal(heightFor(0.5), 125);
  assert.equal(heightFor(1.4), 190);
  assert.equal(heightFor(-1), 60);
  assert.equal(heightFor(NaN), 60);
});
test('short screens cap at 24% and never go under 52', () => {
  assert.equal(heightFor(1, 568), 568 * 0.24);
  assert.equal(heightFor(1, 852), 190);
  assert.equal(heightFor(0, 150), 52);
});
test('share of the day left', () => {
  assert.equal(shareLeft(2000, 2000, 0), 1);
  assert.ok(Math.abs(shareLeft(862, 2000, 512) - 0.343) < 0.001);
  assert.equal(shareLeft(-85, 2000, 0), 0);
  assert.equal(shareLeft(0, 0, 0), 0);
});

// A made-up face: each figure is wide in proportion to size and width axis.
const measure = chars => (size, axis) => chars * size * axis / 200;
const cap = 0.7;
test('the width axis fills the line', () => {
  const r = fit({ height: 130, width: 357, cap, measure: measure(3) });
  assert.equal(r.height, 130);
  assert.ok(r.axis > WIDTH_MIN && r.axis < WIDTH_MAX);
  assert.ok(Math.abs(measure(3)(r.size, r.axis) - 357) < 1);
});
test('too long even when narrowest: the size comes down', () => {
  const r = fit({ height: 190, width: 357, cap, measure: measure(9) });
  assert.equal(r.axis, WIDTH_MIN);
  assert.ok(r.height < 190);
  assert.ok(Math.abs(measure(9)(r.size, r.axis) - 357) < 1);
});
test('short even when widest: left as it is', () => {
  const r = fit({ height: 60, width: 357, cap, measure: measure(1) });
  assert.equal(r.axis, WIDTH_MAX);
  assert.equal(r.height, 60);
});
test('no comma, true minus, whole figures', () => {
  assert.equal(figures(2000), '2000');
  assert.equal(figures(861.6), '862');
  assert.equal(figures(-3), '\u22123');
});
test('ease out ends where it should', () => {
  assert.equal(easeOut(0), 0);
  assert.equal(easeOut(1), 1);
  assert.ok(easeOut(0.5) > 0.5);
});
