export type Status = 'unknown' | 'learning' | 'known';

import type { Rating, ReviewState } from './lib/spaced';

export type { ReviewState };

/** Map a simple Status to a spaced-repetition Rating. */
export function statusToRating(status: Status): Rating {
  switch (status) {
    case 'known': return 'good';
    case 'learning': return 'hard';
    case 'unknown':
    default: return 'again';
  }
}

export interface Fact {
  label: string;
  value: string;
}

export interface Source {
  title: string;
  file: string;
}

export interface Question {
  id: number;
  sectionKey: string;
  section: string;
  lecture: string;
  question: string;
  short: string;
  answer: string;
  facts: Fact[];
  sources: Source[];
}

export interface Section {
  key: string;
  title: string;
  subtitle: string;
  lecture: string;
  start: number;
  end: number;
  sources: Source[];
}

export interface Hotkeys {
  enabled: boolean;
  flip: string;      // key to flip/reveal
  back: string;      // key to go back
  next: string;      // key for next
  prev: string;      // key for prev
  rates: boolean;    // 1/2/3 for ratings
}

export interface StoreState {
  theme: 'light' | 'dark';
  status: Record<string, Status>;
  bookmarks: number[];
  history: { t: number; id: number; status: Status }[];
  reviews: Record<string, ReviewState>;
  settings: { themeMode: 'system' | 'light' | 'dark'; compact: boolean; autoMistakes: boolean; scale: number; hotkeys: Hotkeys };
}

export interface Progress {
  known: number;
  learning: number;
  total: number;
  pct: number;
}
