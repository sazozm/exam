// Builds a searchable glossary from question facts. Pure and testable.

export interface GlossaryFact {
  label: string;
  value: string;
}

export interface GlossarySource {
  id: number;
  facts: readonly GlossaryFact[];
}

export interface GlossaryEntry {
  /** Sequential number (1-based) in the order terms first appear (section/question order). */
  num: number;
  term: string;
  definition: string;
  questionIds: number[];
}

/**
 * Group facts by label across questions, in the order the sources are provided
 * (pass questions sorted by section then id so terms are numbered 1..N by section).
 * Terms are NOT alphabetized: they keep first-appearance order and get a sequential num.
 */
export function buildGlossary(sources: readonly GlossarySource[]): GlossaryEntry[] {
  const byTerm = new Map<string, GlossaryEntry>();
  let num = 0;
  for (const src of sources) {
    for (const fact of src.facts) {
      const term = fact.label.trim();
      if (!term) continue;
      const existing = byTerm.get(term);
      if (existing) {
        if (!existing.questionIds.includes(src.id)) existing.questionIds.push(src.id);
      } else {
        byTerm.set(term, { num: ++num, term, definition: fact.value, questionIds: [src.id] });
      }
    }
  }
  return [...byTerm.values()];
}

export function searchGlossary(entries: readonly GlossaryEntry[], query: string): GlossaryEntry[] {
  const q = query.trim().toLowerCase();
  if (!q) return entries.slice();
  return entries.filter(e => e.term.toLowerCase().includes(q) || e.definition.toLowerCase().includes(q));
}
