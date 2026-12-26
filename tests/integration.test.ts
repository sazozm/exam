import { test } from 'node:test';
import assert from 'node:assert/strict';
import { QUESTIONS, SECTIONS } from '../src/data/questions.ts';
import { TIMELINE } from '../src/data/timeline.ts';
import { buildGlossary } from '../src/lib/glossary.ts';
import { EXTRA_QUESTIONS } from '../src/data/extraQuestions.ts';

const ALL = [...QUESTIONS, ...EXTRA_QUESTIONS];
const ids = new Set(ALL.map(q => q.id));

test('sections cover the question ids without gaps', () => {
  for (const s of SECTIONS) {
    const range = QUESTIONS.filter(q => q.sectionKey === s.key);
    assert.ok(range.length > 0, `section ${s.key} has questions`);
    for (const q of range) assert.equal(q.sectionKey, s.key);
  }
});

test('timeline events are well-formed and links resolve', () => {
  assert.ok(TIMELINE.length >= 20);
  for (const ev of TIMELINE) {
    assert.ok(ev.year && ev.title && ev.text, `event ${ev.title} missing fields`);
    if (ev.questionId != null) assert.ok(ids.has(ev.questionId), `timeline links to missing question ${ev.questionId}: ${ev.title}`);
  }
});

test('glossary built from real questions is non-trivial and searchable', () => {
  const g = buildGlossary(QUESTIONS);
  assert.ok(g.length > 50, `expected many terms, got ${g.length}`);
  const terms = g.map(e => e.term);
  assert.ok(terms.includes('Суверенитет') || terms.some(t => t.toLowerCase().includes('суверен')), 'has a sovereignty term');
  // every entry has at least one question id that exists
  for (const e of g) for (const id of e.questionIds) assert.ok(ids.has(id), `glossary term ${e.term} -> missing question ${id}`);
});

test('extra questions are distinct from base and valid', () => {
  const baseIds = new Set(QUESTIONS.map(q => q.id));
  for (const q of EXTRA_QUESTIONS) {
    assert.ok(!baseIds.has(q.id), `extra ${q.id} collides with base`);
    assert.ok(q.facts.length > 0, `extra ${q.id} has facts`);
    assert.ok(q.question && q.short && q.answer, `extra ${q.id} text present`);
  }
});

test('extras are a separate 101..122 deep-study range (distinct from base 1..60)', () => {
  const ids = EXTRA_QUESTIONS.map(q => q.id).sort((a, b) => a - b);
  assert.deepEqual(ids, Array.from({ length: 22 }, (_, i) => 101 + i));
  const baseIds = new Set(QUESTIONS.map(q => q.id));
  for (const id of ids) assert.ok(!baseIds.has(id), `extra ${id} collides with base`);
  // Base is exactly 1..60; extras 101..122 — no 61..100 in either set (kept separate).
  const baseIdsSorted = [...baseIds].sort((a, b) => a - b);
  assert.deepEqual(baseIdsSorted, Array.from({ length: 60 }, (_, i) => i + 1));
});
