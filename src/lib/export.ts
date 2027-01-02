// Export all questions and answers in convenient offline formats:
// Word (.docx), Markdown (.md) and standalone HTML (.html).
// Pure and dependency-free (including a tiny ZIP writer for .docx).

import type { Question, Section } from '../types';

export type ExportFormat = 'docx' | 'markdown' | 'html';

export interface ExportOptions {
  includeShort: boolean;
  includeAnswer: boolean;
  includeDetail: boolean;
  includeFacts: boolean;
  includeSources: boolean;
}

export const DEFAULT_EXPORT_OPTIONS: ExportOptions = {
  includeShort: true,
  includeAnswer: true,
  includeDetail: true,
  includeFacts: true,
  includeSources: true,
};

export interface QuestionsExportInput {
  questions: readonly Question[];
  sections: readonly Section[];
  detail?: Readonly<Record<number, string>>;
  options?: Partial<ExportOptions>;
  title?: string;
  generatedAt?: Date;
}

const DEFAULT_TITLE = 'История белорусской государственности — вопросы и ответы';

interface ExportGroup {
  key: string;
  title: string;
  questions: Question[];
}

function resolveOptions(input: QuestionsExportInput): ExportOptions {
  return { ...DEFAULT_EXPORT_OPTIONS, ...(input.options ?? {}) };
}

/** Group questions by section (in section order), sorting questions by id. */
export function groupQuestions(
  questions: readonly Question[],
  sections: readonly Section[],
): ExportGroup[] {
  const byKey = new Map<string, ExportGroup>();
  const groups: ExportGroup[] = [];
  for (const s of sections) {
    const g: ExportGroup = { key: s.key, title: s.title, questions: [] };
    byKey.set(s.key, g);
    groups.push(g);
  }
  for (const q of [...questions].sort((a, b) => a.id - b.id)) {
    let g = byKey.get(q.sectionKey);
    if (!g) {
      g = { key: q.sectionKey, title: q.section || 'Прочие вопросы', questions: [] };
      byKey.set(q.sectionKey, g);
      groups.push(g);
    }
    g.questions.push(q);
  }
  return groups.filter(g => g.questions.length > 0);
}

function formatDate(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(date.getDate())}.${pad(date.getMonth() + 1)}.${date.getFullYear()}`;
}

function countQuestions(groups: readonly ExportGroup[]): number {
  return groups.reduce((n, g) => n + g.questions.length, 0);
}

// ---------- Markdown ----------

export function buildQuestionsMarkdown(input: QuestionsExportInput): string {
  const opts = resolveOptions(input);
  const groups = groupQuestions(input.questions, input.sections);
  const total = countQuestions(groups);
  const title = input.title ?? DEFAULT_TITLE;
  const date = formatDate(input.generatedAt ?? new Date());
  const lines: string[] = [`# ${title}`, '', `**Всего вопросов:** ${total} · **Дата:** ${date}`, ''];

  if (!total) {
    lines.push('_Вопросов не найдено._', '');
    return lines.join('\n');
  }

  for (const g of groups) {
    lines.push(`## ${g.title}`, '');
    for (const q of g.questions) {
      lines.push(`### ${q.id}. ${q.question}`, '');
      if (opts.includeShort && q.short) lines.push(`**Краткий ответ:** ${q.short}`, '');
      if (opts.includeAnswer && q.answer) lines.push('**Развёрнутый ответ:**', '', q.answer, '');
      const detail = opts.includeDetail ? input.detail?.[q.id] : undefined;
      if (detail) lines.push(`**По источникам:** ${detail}`, '');
      if (opts.includeFacts && q.facts.length) {
        lines.push('**Ключевые даты и термины:**', '');
        for (const f of q.facts) lines.push(`- **${f.label}:** ${f.value}`);
        lines.push('');
      }
      if (opts.includeSources && q.sources.length) {
        lines.push('**Источники:**', '');
        for (const s of q.sources) lines.push(`- ${s.title}`);
        lines.push('');
      }
      lines.push('---', '');
    }
  }

  // Drop the trailing separator after the last question.
  if (lines.length >= 2 && lines[lines.length - 1] === '' && lines[lines.length - 2] === '---') {
    lines.splice(-2, 2);
  }
  return lines.join('\n') + '\n';
}

// ---------- HTML ----------

function htmlEsc(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderQuestionHtml(q: Question, opts: ExportOptions, detail?: string): string {
  const parts: string[] = [];
  parts.push(`<article class="q" id="q-${q.id}">`);
  parts.push(`<h3>${q.id}. ${htmlEsc(q.question)}</h3>`);
  if (opts.includeShort && q.short) {
    parts.push(`<div class="label">Краткий ответ</div><p class="short">${htmlEsc(q.short)}</p>`);
  }
  if (opts.includeAnswer && q.answer) {
    parts.push(`<div class="label">Развёрнутый ответ</div><p>${htmlEsc(q.answer)}</p>`);
  }
  if (detail) {
    parts.push(`<div class="label">По источникам</div><p class="detail">${htmlEsc(detail)}</p>`);
  }
  if (opts.includeFacts && q.facts.length) {
    parts.push('<div class="label">Ключевые даты и термины</div><ul class="facts">');
    for (const f of q.facts) {
      parts.push(`<li><strong>${htmlEsc(f.label)}:</strong> ${htmlEsc(f.value)}</li>`);
    }
    parts.push('</ul>');
  }
  if (opts.includeSources && q.sources.length) {
    parts.push('<div class="label">Источники</div><ul class="src">');
    for (const s of q.sources) parts.push(`<li>${htmlEsc(s.title)}</li>`);
    parts.push('</ul>');
  }
  parts.push('</article>');
  return parts.join('\n');
}

export function buildQuestionsHtml(input: QuestionsExportInput): string {
  const opts = resolveOptions(input);
  const groups = groupQuestions(input.questions, input.sections);
  const total = countQuestions(groups);
  const title = input.title ?? DEFAULT_TITLE;
  const date = formatDate(input.generatedAt ?? new Date());

  const toc = groups.map(g =>
    `<li><a href="#sec-${htmlEsc(g.key)}">${htmlEsc(g.title)}</a> <span class="count">(${g.questions.length})</span></li>`
  ).join('');

  const body = total
    ? groups.map(g => {
        const items = g.questions.map(q => {
          const detail = opts.includeDetail ? input.detail?.[q.id] : undefined;
          return renderQuestionHtml(q, opts, detail);
        }).join('\n');
        return `<section id="sec-${htmlEsc(g.key)}">\n<h2 class="sec">${htmlEsc(g.title)}</h2>\n${items}\n</section>`;
      }).join('\n')
    : '<p class="empty">Вопросов не найдено.</p>';

  return `<!doctype html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="generator" content="OMA">
<title>${htmlEsc(title)}</title>
<style>
  * { box-sizing: border-box; }
  body {
    margin: 0; background: #f4f5fa; color: #1b1e2e;
    font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Noto Sans', Arial, sans-serif;
    line-height: 1.6;
  }
  .doc { max-width: 860px; margin: 0 auto; padding: 32px 24px 64px; background: #fff; }
  .doc-head { border-bottom: 3px solid #d52b1e; padding-bottom: 16px; margin-bottom: 24px; }
  h1 { font-size: 1.8rem; line-height: 1.25; margin: 0 0 8px; }
  .doc-meta { margin: 0; color: #5b6078; font-size: 0.95rem; }
  .toc { background: #f4f5fa; border: 1px solid #e3e6f2; border-radius: 10px; padding: 14px 18px; margin-bottom: 28px; }
  .toc h2 { font-size: 0.85rem; margin: 0 0 8px; text-transform: uppercase; letter-spacing: 0.08em; color: #5b6078; }
  .toc ol { margin: 0; padding-left: 22px; columns: 2; column-gap: 28px; font-size: 0.92rem; }
  .toc a { color: #3b5bdb; text-decoration: none; }
  .toc a:hover { text-decoration: underline; }
  .toc .count { color: #8b90a8; }
  .sec { margin: 36px 0 16px; padding-bottom: 8px; border-bottom: 2px solid #e3e6f2; font-size: 1.35rem; color: #1f3864; break-after: avoid; page-break-after: avoid; }
  .q { margin: 0 0 22px; padding: 16px 18px; border: 1px solid #dfe2ef; border-radius: 10px; break-inside: avoid; page-break-inside: avoid; }
  .q h3 { margin: 0 0 10px; font-size: 1.05rem; line-height: 1.45; break-after: avoid; page-break-after: avoid; }
  .label { font-size: 0.74rem; text-transform: uppercase; letter-spacing: 0.08em; color: #5b6078; font-weight: 700; margin: 12px 0 4px; }
  .q p { margin: 0; }
  .short { font-weight: 600; }
  .detail { border-left: 3px solid #8b5cf6; padding: 6px 12px; background: #f7f4ff; border-radius: 0 6px 6px 0; }
  .facts, .src { margin: 4px 0 0; padding-left: 20px; }
  .src { color: #5b6078; font-size: 0.9rem; }
  .empty { color: #5b6078; }
  @media print {
    @page { margin: 14mm 12mm; }
    body { background: #fff; }
    .doc { max-width: none; padding: 0; }
    .toc { break-inside: avoid; page-break-inside: avoid; }
    a { color: inherit; text-decoration: none; }
    /* Each section starts on a new page; each following question starts on its own page. */
    section { break-before: page; page-break-before: always; }
    .q { border-color: #bbb; break-inside: avoid; page-break-inside: avoid; }
    .q + .q { break-before: page; page-break-before: always; }
    .q p, .q li { orphans: 3; widows: 3; }
  }
</style>
</head>
<body>
<main class="doc">
<header class="doc-head">
  <h1>${htmlEsc(title)}</h1>
  <p class="doc-meta">Всего вопросов: ${total} · Дата: ${date}</p>
</header>
${toc ? `<nav class="toc" aria-label="Содержание"><h2>Разделы</h2><ol>${toc}</ol></nav>` : ''}
${body}
</main>
</body>
</html>
`;
}

// ---------- ZIP (stored, no compression) ----------

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(data: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i++) {
    crc = CRC_TABLE[(crc ^ data[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

interface ZipEntry {
  name: string;
  data: Uint8Array;
}

function buildZip(entries: readonly ZipEntry[], date: Date): Uint8Array {
  const enc = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;

  const dosTime = ((date.getHours() & 31) << 11) | ((date.getMinutes() & 63) << 5) | ((date.getSeconds() >> 1) & 31);
  const dosDate = (((Math.max(1980, date.getFullYear()) - 1980) & 127) << 9)
    | (((date.getMonth() + 1) & 15) << 5) | (date.getDate() & 31);

  for (const entry of entries) {
    const nameBytes = enc.encode(entry.name);
    const data = entry.data;
    const crc = crc32(data);

    const local = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);        // version needed
    lv.setUint16(6, 0x0800, true);    // UTF-8 file names
    lv.setUint16(8, 0, true);         // stored
    lv.setUint16(10, dosTime, true);
    lv.setUint16(12, dosDate, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, data.length, true);
    lv.setUint32(22, data.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    local.set(nameBytes, 30);
    chunks.push(local, data);

    const cd = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(cd.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);        // version made by
    cv.setUint16(6, 20, true);        // version needed
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, dosTime, true);
    cv.setUint16(14, dosDate, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, data.length, true);
    cv.setUint32(24, data.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    cd.set(nameBytes, 46);
    central.push(cd);

    offset += local.length + data.length;
  }

  const centralSize = central.reduce((n, c) => n + c.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const out = new Uint8Array(offset + centralSize + eocd.length);
  let pos = 0;
  for (const part of [...chunks, ...central, eocd]) {
    out.set(part, pos);
    pos += part.length;
  }
  return out;
}

// ---------- DOCX (Office Open XML) ----------

function xmlEsc(value: string): string {
  return value
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function wText(value: string): string {
  return value.split(/\r?\n/).map((line, i) =>
    `${i > 0 ? '<w:br/>' : ''}<w:t xml:space="preserve">${xmlEsc(line)}</w:t>`
  ).join('');
}

function wRun(text: string, props: { bold?: boolean; italic?: boolean; color?: string } = {}): string {
  const rPr = [
    props.bold ? '<w:b/>' : '',
    props.italic ? '<w:i/>' : '',
    props.color ? `<w:color w:val="${props.color}"/>` : '',
  ].join('');
  return `<w:r>${rPr ? `<w:rPr>${rPr}</w:rPr>` : ''}${wText(text)}</w:r>`;
}

function wPara(content: string, style?: string, extraPPr = ''): string {
  const pPr = `${style ? `<w:pStyle w:val="${style}"/>` : ''}${extraPPr}`;
  return `<w:p>${pPr ? `<w:pPr>${pPr}</w:pPr>` : ''}${content}</w:p>`;
}

/** Add keep-with-next/keep-lines to a paragraph so Word does not orphan parts of a question. */
function keepParagraph(paragraph: string): string {
  const open = paragraph.match(/^<w:p><w:pPr>((?:<w:pStyle [^>]*\/>)?)/);
  if (open) {
    const insertAt = `<w:p><w:pPr>${open[1]}`;
    return paragraph.replace(insertAt, `${insertAt}<w:keepNext/><w:keepLines/>`);
  }
  if (paragraph.startsWith('<w:p><w:r')) {
    return paragraph.replace('<w:p>', '<w:p><w:pPr><w:keepNext/><w:keepLines/></w:pPr>');
  }
  return paragraph;
}

function renderQuestionDocx(q: Question, opts: ExportOptions, detail?: string, pageBreakBefore = false): string {
  const parts: string[] = [];
  parts.push(wPara(
    wRun(`${q.id}. ${q.question}`),
    'Heading2',
    pageBreakBefore ? '<w:pageBreakBefore/>' : '',
  ));
  if (opts.includeShort && q.short) {
    parts.push(wPara(`${wRun('Краткий ответ: ', { bold: true })}${wRun(q.short)}`));
  }
  if (opts.includeAnswer && q.answer) {
    parts.push(wPara(wRun('Развёрнутый ответ:', { bold: true })));
    parts.push(wPara(wRun(q.answer)));
  }
  if (detail) {
    parts.push(wPara(`${wRun('По источникам: ', { bold: true })}${wRun(detail)}`, 'Quote'));
  }
  if (opts.includeFacts && q.facts.length) {
    parts.push(wPara(wRun('Ключевые даты и термины:', { bold: true })));
    for (const f of q.facts) {
      parts.push(wPara(
        `${wRun('• ')}${wRun(`${f.label}: `, { bold: true })}${wRun(f.value)}`,
        undefined,
        '<w:ind w:left="360" w:hanging="180"/>',
      ));
    }
  }
  if (opts.includeSources && q.sources.length) {
    parts.push(wPara(wRun('Источники:', { bold: true })));
    for (const s of q.sources) {
      parts.push(wPara(wRun(`• ${s.title}`), undefined, '<w:ind w:left="360" w:hanging="180"/>'));
    }
  }
  // Keep the whole question together on one page (unless it is longer than a page).
  return parts.map((p, i) => (i < parts.length - 1 ? keepParagraph(p) : p)).join('');
}

const STYLES_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:docDefaults>
    <w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/><w:sz w:val="22"/><w:lang w:val="ru-RU"/></w:rPr></w:rPrDefault>
    <w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault>
  </w:docDefaults>
  <w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>
  <w:style w:type="paragraph" w:styleId="Title">
    <w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/>
    <w:pPr><w:spacing w:before="0" w:after="200"/></w:pPr>
    <w:rPr><w:b/><w:color w:val="1F2937"/><w:sz w:val="40"/></w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Heading1">
    <w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/>
    <w:pPr><w:keepNext/><w:spacing w:before="360" w:after="160"/><w:outlineLvl w:val="0"/></w:pPr>
    <w:rPr><w:b/><w:color w:val="1F3864"/><w:sz w:val="30"/></w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Heading2">
    <w:name w:val="heading 2"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/>
    <w:pPr><w:keepNext/><w:spacing w:before="280" w:after="120"/><w:outlineLvl w:val="1"/></w:pPr>
    <w:rPr><w:b/><w:color w:val="2F5496"/><w:sz w:val="24"/></w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Quote">
    <w:name w:val="Quote"/><w:basedOn w:val="Normal"/>
    <w:pPr><w:ind w:left="360"/></w:pPr>
    <w:rPr><w:i/><w:color w:val="404040"/></w:rPr>
  </w:style>
</w:styles>
`;

export function buildQuestionsDocx(input: QuestionsExportInput): Uint8Array {
  const opts = resolveOptions(input);
  const groups = groupQuestions(input.questions, input.sections);
  const total = countQuestions(groups);
  const title = input.title ?? DEFAULT_TITLE;
  const date = formatDate(input.generatedAt ?? new Date());

  const body: string[] = [];
  body.push(wPara(wRun(title), 'Title'));
  body.push(wPara(wRun(`Всего вопросов: ${total} · Дата: ${date}`, { italic: true, color: '595959' })));

  if (!total) {
    body.push(wPara(wRun('Вопросов не найдено.')));
  } else {
    for (const g of groups) {
      // Every section starts on a new page; the first question follows its heading.
      body.push(wPara(wRun(g.title), 'Heading1', '<w:pageBreakBefore/>'));
      g.questions.forEach((q, i) => {
        const detail = opts.includeDetail ? input.detail?.[q.id] : undefined;
        // Every subsequent question starts on a new page, so a heading can never
        // share a page with the previous question.
        body.push(renderQuestionDocx(q, opts, detail, i > 0));
      });
    }
  }

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <w:body>
    ${body.join('\n    ')}
    <w:sectPr>
      <w:pgSz w:w="11906" w:h="16838"/>
      <w:pgMar w:top="1134" w:right="850" w:bottom="1134" w:left="850" w:header="708" w:footer="708" w:gutter="0"/>
    </w:sectPr>
  </w:body>
</w:document>
`;

  const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
</Types>
`;

  const rootRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>
`;

  const documentRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>
`;

  const enc = new TextEncoder();
  return buildZip([
    { name: '[Content_Types].xml', data: enc.encode(contentTypes) },
    { name: '_rels/.rels', data: enc.encode(rootRels) },
    { name: 'word/document.xml', data: enc.encode(documentXml) },
    { name: 'word/styles.xml', data: enc.encode(STYLES_XML) },
    { name: 'word/_rels/document.xml.rels', data: enc.encode(documentRels) },
  ], input.generatedAt ?? new Date());
}
