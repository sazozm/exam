import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createReview, scheduleReview, isDue, intervalLabel, type Rating } from '../src/lib/spaced.ts';

const NOW = 1_700_000_000_000;
const DAY = 86_400_000;

test('first good review schedules 1 day', () => {
  const s = scheduleReview(createReview(NOW), 'good', NOW);
  assert.equal(s.intervalDays, 1);
  assert.equal(s.reps, 1);
  assert.equal(s.due, NOW + DAY);
  assert.equal(isDue(s, NOW), false);
  assert.equal(isDue(s, NOW + DAY), true);
});

test('again resets reps and is due in 10 minutes', () => {
  const s0 = scheduleReview(createReview(NOW), 'good', NOW);
  const s1 = scheduleReview(s0, 'again', NOW + DAY);
  assert.equal(s1.reps, 0);
  assert.equal(s1.lapses, 1);
  assert.equal(s1.due, NOW + DAY + 10 * 60_000);
  assert.ok(s1.ease < 2.5);
});

test('ease stays within bounds under repeated ratings', () => {
  let s = createReview(NOW);
  for (let i = 0; i < 200; i++) s = scheduleReview(s, 'easy', NOW + i * DAY);
  assert.ok(s.ease <= 3.0);
  for (let i = 0; i < 200; i++) s = scheduleReview(s, 'again', NOW + i * DAY);
  assert.ok(s.ease >= 1.3);
});

test('intervalLabel formats human-readable intervals', () => {
  assert.equal(intervalLabel(0), 'сейчас');
  assert.equal(intervalLabel(1), 'завтра');
  assert.equal(intervalLabel(5), 'через 5 дн.');
  assert.equal(intervalLabel(60), 'через 2 мес.');
});

test('every rating is handled (returns a valid state)', () => {
  const ratings: Rating[] = ['again', 'hard', 'good', 'easy'];
  for (const r of ratings) {
    const s = scheduleReview(createReview(NOW), r, NOW);
    assert.equal(typeof s.due, 'number');
    assert.ok(Number.isFinite(s.ease));
  }
});
