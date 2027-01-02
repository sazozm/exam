import { test } from 'node:test';
import assert from 'node:assert/strict';
import { QUESTIONS, SECTIONS } from '../src/data/questions.ts';
import { EXTRA_QUESTIONS } from '../src/data/extraQuestions.ts';
import { DETAIL } from '../src/data/extras.ts';
import {
  buildQuestionsDocx,
  buildQuestionsHtml,
  buildQuestionsMarkdown,
  DEFAULT_EXPORT_OPTIONS,
  groupQuestions,
} from '../src/lib/export.ts';
import type { Question, Section } from '../src/types.ts';

const ALL = [...QUESTIONS, ...EXTRA_QUESTIONS];
const DATE = new Date(2027, 0, 2);

test('groupQuestions orders by section then id and keeps all questions', () => {
  const groups = groupQuestions(ALL, SECTIONS);
  assert.equal(groups.reduce((n, g) => n + g.questions.length, 0), ALL.length);
  const keys = groups.map(g => g.key);
  assert.deepEqual(keys, SECTIONS.map(s => s.key).filter(k => ALL.some(q => q.sectionKey === k)));
  for (const g of groups) {
    const ids = g.questions.map(q => q.id);
    assert.deepEqual(ids, [...ids].sort((a, b) => a - b));
  }
});

test('markdown export includes all questions, answers, facts, sources and details', () => {
  const md = buildQuestionsMarkdown({ questions: ALL, sections: SECTIONS, detail: DETAIL, generatedAt: DATE });
  assert.match(md, /Всего вопросов:\*\* 82/);
  for (const q of ALL) {
    assert.ok(md.includes(`${q.id}. ${q.question}`), `missing question ${q.id}`);
    assert.ok(md.includes(q.short), `missing short answer ${q.id}`);
    assert.ok(md.includes(q.answer), `missing full answer ${q.id}`);
    assert.ok(md.includes(q.facts[0].label), `missing fact ${q.id}`);
  }
  const detailed = QUESTIONS.find(q => DETAIL[q.id]);
  assert.ok(detailed, 'expected at least one detail entry');
  assert.ok(md.includes(DETAIL[detailed.id]), 'detail text included');
  for (const section of SECTIONS) assert.ok(md.includes(`## ${section.title}`), `missing section ${section.key}`);
});

test('markdown export respects content options and section filtering', () => {
  const s1 = SECTIONS[0];
  const qs = ALL.filter(q => q.sectionKey === s1.key);
  const md = buildQuestionsMarkdown({
    questions: qs,
    sections: SECTIONS,
    detail: DETAIL,
    generatedAt: DATE,
    options: {
      ...DEFAULT_EXPORT_OPTIONS,
      includeShort: false,
      includeAnswer: false,
      includeDetail: false,
      includeFacts: false,
      includeSources: false,
    },
  });
  const q = qs[0];
  assert.ok(md.includes(q.question));
  assert.ok(!md.includes(q.short));
  assert.ok(!md.includes(q.answer));
  assert.ok(!md.includes('Ключевые даты и термины'));
  for (const s of SECTIONS.slice(1)) assert.ok(!md.includes(`## ${s.title}`));
});

test('html export escapes user text and contains print-friendly document', () => {
  const section: Section = { key: 'sx', title: 'Раздел <X>', subtitle: '', lecture: '', start: 1, end: 1, sources: [] };
  const q: Question = {
    id: 999,
    sectionKey: 'sx',
    section: 'Раздел <X>',
    lecture: 'Лекция',
    question: 'Что такое <script>alert(1)</script> & "кавычки"?',
    short: 'Коротко & <b>жирно</b>',
    answer: 'Ответ > 0 и <теги>',
    facts: [{ label: 'A&B', value: '<значение>' }],
    sources: [{ title: 'Источник <1>', file: 'x.pdf' }],
  };
  const html = buildQuestionsHtml({ questions: [q], sections: [section], generatedAt: DATE });
  assert.ok(html.startsWith('<!doctype html>'));
  assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.ok(html.includes('&amp;'));
  assert.ok(!html.includes('<script>alert(1)</script>'));
  assert.ok(html.includes('@media print'));
  assert.ok(html.includes('id="q-999"'));
  // Print CSS guarantees one question per page (no next heading on the previous page).
  assert.ok(html.includes('section { break-before: page; page-break-before: always; }'));
  assert.ok(html.includes('.q + .q { break-before: page; page-break-before: always; }'));
});

test('docx export is a valid ZIP package with document.xml contents', () => {
  const bytes = buildQuestionsDocx({ questions: ALL, sections: SECTIONS, detail: DETAIL, generatedAt: DATE });
  // Local file header magic "PK\x03\x04"
  assert.deepEqual([...bytes.slice(0, 4)], [0x50, 0x4b, 0x03, 0x04]);
  // End of central directory magic "PK\x05\x06" at the tail.
  assert.deepEqual([...bytes.slice(-22, -18)], [0x50, 0x4b, 0x05, 0x06]);
  const decoded = new TextDecoder().decode(bytes);
  assert.ok(decoded.includes('[Content_Types].xml'));
  assert.ok(decoded.includes('word/document.xml'));
  assert.ok(decoded.includes('word/styles.xml'));
  assert.ok(decoded.includes('<w:document'));
  assert.ok(decoded.includes('Ключевые даты и термины:'));
  const q = ALL[0];
  assert.ok(decoded.includes(q.question.slice(0, 30)));
  assert.ok(decoded.includes('Heading1'));
  assert.ok(decoded.includes(q.answer.slice(0, 30)));
  // One page break per question (section break + each question except the first in a section).
  const pageBreaks = decoded.match(/<w:pageBreakBefore\/>/g) ?? [];
  assert.equal(pageBreaks.length, ALL.length);
});
