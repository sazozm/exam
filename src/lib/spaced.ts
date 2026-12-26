// Spaced repetition (SM-2 lite) — pure, dependency-free, testable.
// Ratings: again (fail), hard (struggled), good (recalled), easy (easy).

export type Rating = 'again' | 'hard' | 'good' | 'easy';

export interface ReviewState {
  /** Ease factor (SM-2 style), clamped. */
  ease: number;
  /** Current interval in days. */
  intervalDays: number;
  /** Number of successful (non-again) reviews. */
  reps: number;
  /** Number of lapses (times rated "again"). */
  lapses: number;
  /** Epoch ms when the next review is due. */
  due: number;
}

export const MIN_EASE = 1.3;
export const MAX_EASE = 3.0;
export const DEFAULT_EASE = 2.5;
const DAY_MS = 86_400_000;
const AGAIN_DELAY_MS = 10 * 60 * 1000; // relearn in 10 minutes

export function createReview(now: number): ReviewState {
  return { ease: DEFAULT_EASE, intervalDays: 0, reps: 0, lapses: 0, due: now };
}

export function scheduleReview(prev: ReviewState, rating: Rating, now: number): ReviewState {
  const next: ReviewState = { ...prev };
  switch (rating) {
    case 'again':
      next.lapses += 1;
      next.reps = 0;
      next.intervalDays = 0;
      next.ease = Math.max(MIN_EASE, next.ease - 0.2);
      next.due = now + AGAIN_DELAY_MS;
      return next;
    case 'hard':
      next.ease = Math.max(MIN_EASE, next.ease - 0.15);
      next.intervalDays = prev.reps === 0 ? 1 : Math.max(1, Math.round(prev.intervalDays * 1.2));
      next.reps += 1;
      next.due = now + next.intervalDays * DAY_MS;
      return next;
    case 'good':
      next.intervalDays = prev.reps === 0 ? 1 : Math.max(1, Math.round(prev.intervalDays * prev.ease));
      next.reps += 1;
      next.due = now + next.intervalDays * DAY_MS;
      return next;
    case 'easy':
      next.ease = Math.min(MAX_EASE, next.ease + 0.15);
      next.intervalDays = prev.reps === 0 ? 1 : Math.max(1, Math.round(prev.intervalDays * prev.ease * 1.3));
      next.reps += 1;
      next.due = now + next.intervalDays * DAY_MS;
      return next;
    }
  return prev;
}

export function isDue(state: ReviewState, now: number): boolean {
  return state.due <= now;
}

export function intervalLabel(days: number): string {
  if (days <= 0) return 'сейчас';
  if (days === 1) return 'завтра';
  if (days < 30) return `через ${days} дн.`;
  if (days < 365) return `через ${Math.round(days / 30)} мес.`;
  return `через ${Math.round(days / 365)} г.`;
}
