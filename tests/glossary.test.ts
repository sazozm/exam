import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildGlossary, searchGlossary } from '../src/lib/glossary.ts';

const src = [
  { id: 1, facts: [{ label: 'Крещение Руси', value: '988 год' }, { label: 'Вече', value: 'городское собрание' }] },
  { id: 2, facts: [{ label: 'Вече', value: 'городское собрание' }, { label: 'ВКЛ', value: 'Великое княжество Литовское' }] },
];

test('buildGlossary dedupes terms and collects source ids', () => {
  const g = buildGlossary(src);
  const veche = g.find(e => e.term === 'Вече');
  assert.ok(veche);
  assert.deepEqual(veche.questionIds, [1, 2]);
  assert.equal(veche.definition, 'городское собрание');
  assert.equal(g.length, 3); // Крещение Руси, Вече, ВКЛ
});

test('buildGlossary skips empty labels', () => {
  const g = buildGlossary([{ id: 1, facts: [{ label: '   ', value: 'x' }, { label: 'А', value: 'б' }] }]);
  assert.equal(g.length, 1);
  assert.equal(g[0].term, 'А');
});

test('searchGlossary matches term or definition, empty returns all', () => {
  const g = buildGlossary(src);
  assert.equal(searchGlossary(g, 'вече').length, 1);
  assert.equal(searchGlossary(g, '988').length, 1);
  assert.equal(searchGlossary(g, '').length, 3);
  assert.equal(searchGlossary(g, 'нет-такого').length, 0);
});

test('buildGlossary numbers terms 1..N in input (section) order, not alphabetical', () => {
  // Input intentionally out of alphabetical order; numbering must follow input order.
  const g = buildGlossary([
    { id: 1, facts: [{ label: 'Москва', value: 'm' }, { label: 'Абы', value: 'a' }, { label: 'Вече', value: 'v' }] },
    { id: 2, facts: [{ label: 'ГДЕ', value: 'g' }] },
  ]);
  assert.deepEqual(g.map(e => e.num), [1, 2, 3, 4]);
  assert.deepEqual(g.map(e => e.term), ['Москва', 'Абы', 'Вече', 'ГДЕ']);
  // Existing term keeps its original number and gains a second id.
  const veche = g.find(e => e.term === 'Вече')!;
  assert.equal(veche.num, 3);
  assert.deepEqual(veche.questionIds, [1]);
});
