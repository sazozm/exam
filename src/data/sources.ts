// Source library: all uploaded lecture/study materials (originals + converted PDF/Word).
// Generated from the `study/` folder. PDFs are for in-browser viewing; Word (.docx) for office docs
// (PPT/PPTX/DOCX) so they can be edited. Pure PDFs are viewable/downloadable as-is.
export type SourceKind = 'ppt' | 'pptx' | 'docx' | 'pdf';
export interface SourceItem {
  id: string;
  title: string;
  kind: SourceKind;
  hasPdf: boolean;
  hasWord: boolean;
  pdfSize: number;
  wordSize: number;
}
export const SOURCES: SourceItem[] = [
  {
    id: '01',
    title: "1. Государство и его признаки. Периодизация.ppt",
    kind: 'ppt',
    hasPdf: true,
    hasWord: true,
    pdfSize: 184460,
    wordSize: 37320,
  },
  {
    id: '02',
    title: "2. Древнерусский период.ppt",
    kind: 'ppt',
    hasPdf: true,
    hasWord: true,
    pdfSize: 1344468,
    wordSize: 39690,
  },
  {
    id: '03',
    title: "3. Белорусские земли в ВКЛ.ppt",
    kind: 'ppt',
    hasPdf: true,
    hasWord: true,
    pdfSize: 1572826,
    wordSize: 40534,
  },
  {
    id: '04',
    title: "4. Белорусские земли в составе Речи Посполитой.ppt",
    kind: 'ppt',
    hasPdf: true,
    hasWord: true,
    pdfSize: 1269841,
    wordSize: 40073,
  },
  {
    id: '05',
    title: "5. Белорусские земли в составе Российской империи.ppt",
    kind: 'ppt',
    hasPdf: true,
    hasWord: true,
    pdfSize: 1009974,
    wordSize: 42225,
  },
  {
    id: '06',
    title: "6. Национально-государственное строительство. 1917-1941.ppt",
    kind: 'ppt',
    hasPdf: true,
    hasWord: true,
    pdfSize: 2174876,
    wordSize: 43556,
  },
  {
    id: '07',
    title: "7. Великая Отечественная война. 1941-1945.ppt",
    kind: 'ppt',
    hasPdf: true,
    hasWord: true,
    pdfSize: 3164704,
    wordSize: 42041,
  },
  {
    id: '08',
    title: "8. БССР. 1945-1991 гг..ppt",
    kind: 'ppt',
    hasPdf: true,
    hasWord: true,
    pdfSize: 2431123,
    wordSize: 40476,
  },
  {
    id: '09',
    title: "9. Распад СССР. Становление и развитие Республики Беларусь.ppt",
    kind: 'ppt',
    hasPdf: true,
    hasWord: true,
    pdfSize: 2714535,
    wordSize: 46196,
  },
  {
    id: '10',
    title: "Вопросы к экзамену на 2026-2027 учебный год.docx",
    kind: 'docx',
    hasPdf: true,
    hasWord: true,
    pdfSize: 105428,
    wordSize: 22111,
  },
  {
    id: '11',
    title: "Гістрыя беларускай дзяржаўнасці - Вучэбны дапаможнік.pdf",
    kind: 'pdf',
    hasPdf: true,
    hasWord: false,
    pdfSize: 40151928,
    wordSize: 0,
  },
  {
    id: '12',
    title: "ЛЕКЦИЯ 10. НАРОДЫ И РЕЛИГИИ БЕЛАРУСИ.ppt",
    kind: 'ppt',
    hasPdf: true,
    hasWord: true,
    pdfSize: 1987468,
    wordSize: 38971,
  },
  {
    id: '13',
    title: "Лекция 11. Государственные символы Республики Беларусь.pptx",
    kind: 'pptx',
    hasPdf: true,
    hasWord: true,
    pdfSize: 2591124,
    wordSize: 44627,
  },
  {
    id: '14',
    title: "РАЗДЕЛ 1. ОСНОВНЫЕ ЭТАПЫ РАЗВИТИЯ БЕЛОРУССКОЙ ГОСУДАРСТВЕННОСТИ.pdf",
    kind: 'pdf',
    hasPdf: true,
    hasWord: false,
    pdfSize: 7481457,
    wordSize: 0,
  },
  {
    id: '15',
    title: "РАЗДЕЛ 2. ОСНОВЫ ГОСУДАРСТВЕННОГО УСТРОЙСТВА РЕСПУБЛИКИ БЕЛАРУСЬ.pdf",
    kind: 'pdf',
    hasPdf: true,
    hasWord: false,
    pdfSize: 915028,
    wordSize: 0,
  },
  {
    id: '16',
    title: "Раздел 3.pdf",
    kind: 'pdf',
    hasPdf: true,
    hasWord: false,
    pdfSize: 65279,
    wordSize: 0,
  },
];
