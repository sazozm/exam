import { QUESTIONS, SECTIONS } from './data/questions';
import { EXTRA_QUESTIONS } from './data/extraQuestions';
import { DETAIL, CONSPEKT, CONSPEKT_EXTRA, EXTRA_SOURCES } from './data/extras';
import type { Hotkeys, Progress, Question, ReviewState, Section, Status, StoreState } from './types';
import { createReview, isDue, scheduleReview, type Rating } from './lib/spaced';
import { buildGlossary, searchGlossary } from './lib/glossary';
import { TIMELINE } from './data/timeline';
import { SOURCES } from './data/sources';
import {
  buildQuestionsDocx,
  buildQuestionsHtml,
  buildQuestionsMarkdown,
  type ExportFormat,
  type ExportOptions,
} from './lib/export';

// Все вопросы (базовые 1–60 + углублённые 101–122).
const ALL_Q: Question[] = [...QUESTIONS, ...EXTRA_QUESTIONS];

const STORAGE_KEY = 'oma_exam_state_v1';

// Защита от повторов: последний набор вопросов теста.
let lastTestIds: number[] = [];

// Все активные таймеры теста/блица: сбрасываются при уходе со страницы.
const activeIntervals = new Set<number>();

function startInterval(fn: () => void, ms: number): number {
  const id = window.setInterval(fn, ms);
  activeIntervals.add(id);
  return id;
}

function stopInterval(id: number | null): void {
  if (id === null) return;
  window.clearInterval(id);
  activeIntervals.delete(id);
}

function stopAllIntervals(): void {
  for (const id of activeIntervals) window.clearInterval(id);
  activeIntervals.clear();
}

const STATUS_LABEL: Record<Status, string> = {
  unknown: 'Не изучено',
  learning: 'В процессе',
  known: 'Знаю',
};

const STATUS_CLASS: Record<Status, string> = {
  unknown: 'badge-unknown',
  learning: 'badge-learning',
  known: 'badge-known',
};

// ---------- Icons (inline SVG, no dependencies) ----------

const ICONS = {
  home: '<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  sections: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
  cards: '<rect x="7" y="4" width="13" height="16" rx="2"/><path d="M4 7v12a2 2 0 0 0 2 2h9"/>',
  test: '<path d="M9 11l2 2 4-4"/><rect x="3" y="4" width="18" height="17" rx="2"/><path d="M8 4V2h8v2"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M2 12h2m16 0h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M20 15.5A8.5 8.5 0 0 1 8.5 4a8.5 8.5 0 1 0 11.5 11.5z"/>',
  left: '<path d="M19 12H5m6 6-6-6 6-6"/>',
  right: '<path d="M5 12h14m-6-6 6 6-6 6"/>',
  flip: '<path d="M20 11a8 8 0 1 0-2.3 6.2M20 4v7h-7"/>',
  copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1"/>',
  book: '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/>',
  reset: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8m0-5v5h5"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
  check: '<path d="m4 12 5 5L20 6"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  bookmark: '<path d="M6 4h12v17l-6-4-6 4z"/>',
  printer: '<path d="M6 9V3h12v6"/><rect x="5" y="9" width="14" height="8" rx="2"/><path d="M6 14h14v8H6z"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M12 3v2m0 14v2M4.2 7.6l1.5 1.5m8.6 8.6 1.5 1.5M19.8 7.6l-1.5 1.5M7 12H5m14 0h-2M5.6 16.4l-1.5 1.5M17.9 8.1l-1.5 1.5"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  download: '<path d="M12 4v11m0 0 4-4m-4 4-4-4M5 19h14"/>',
};

function icon(name: keyof typeof ICONS, size = 18): string {
  return `<svg class="icon" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name]}</svg>`;
}

// ---------- Store ----------

const DEFAULT_HOTKEYS: Hotkeys = { enabled: true, flip: 'f', back: 'Escape', next: 'ArrowRight', prev: 'ArrowLeft', rates: true };

function defaultStore(): StoreState {
  return { theme: 'dark', status: {}, bookmarks: [], history: [], reviews: {}, settings: { themeMode: 'system', compact: false, autoMistakes: false, scale: 100, hotkeys: DEFAULT_HOTKEYS } };
}

function loadStore(): StoreState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultStore();
    const parsed = JSON.parse(raw) as Partial<StoreState>;
    const status: Record<string, Status> = {};
    if (parsed.status && typeof parsed.status === 'object') {
      for (const [key, value] of Object.entries(parsed.status)) {
        if (value === 'unknown' || value === 'learning' || value === 'known') {
          status[key] = value;
        }
      }
    }
    const rawSettings = (parsed.settings && typeof parsed.settings === 'object' ? parsed.settings : {}) as Partial<StoreState['settings']>;
    const rawHotkeys = (rawSettings.hotkeys && typeof rawSettings.hotkeys === 'object' ? rawSettings.hotkeys : {}) as Partial<Hotkeys>;
    const keyOr = (value: unknown, fallback: string): string =>
      typeof value === 'string' && value.trim() ? value.trim().slice(0, 24) : fallback;
    const rawScale = typeof rawSettings.scale === 'number' && Number.isFinite(rawSettings.scale) ? Math.round(rawSettings.scale) : 100;
    // Migrate older saves that only stored `theme` and had no `settings.themeMode`.
    const legacyTheme = parsed.theme === 'light' ? 'light' : parsed.theme === 'dark' ? 'dark' : null;
    const themeMode = rawSettings.themeMode === 'light' || rawSettings.themeMode === 'dark'
      ? rawSettings.themeMode
      : rawSettings.themeMode === 'system' ? 'system' : (legacyTheme ?? 'system');
    const settings: StoreState['settings'] = {
      themeMode,
      compact: rawSettings.compact === true,
      autoMistakes: rawSettings.autoMistakes === true,
      scale: Math.min(150, Math.max(80, rawScale)),
      hotkeys: {
        enabled: rawHotkeys.enabled !== false,
        flip: keyOr(rawHotkeys.flip, DEFAULT_HOTKEYS.flip),
        back: keyOr(rawHotkeys.back, DEFAULT_HOTKEYS.back),
        next: keyOr(rawHotkeys.next, DEFAULT_HOTKEYS.next),
        prev: keyOr(rawHotkeys.prev, DEFAULT_HOTKEYS.prev),
        rates: rawHotkeys.rates !== false,
      },
    };
    const reviews: Record<string, ReviewState> = {};
    if (parsed.reviews && typeof parsed.reviews === 'object') {
      for (const [key, value] of Object.entries(parsed.reviews)) {
        if (!value || typeof value !== 'object') continue;
        const r = value as Partial<ReviewState>;
        if (typeof r.due !== 'number' || !Number.isFinite(r.due)
          || typeof r.ease !== 'number' || !Number.isFinite(r.ease)) continue;
        reviews[key] = {
          ease: r.ease,
          intervalDays: typeof r.intervalDays === 'number' && Number.isFinite(r.intervalDays) ? r.intervalDays : 0,
          reps: typeof r.reps === 'number' && Number.isFinite(r.reps) ? r.reps : 0,
          lapses: typeof r.lapses === 'number' && Number.isFinite(r.lapses) ? r.lapses : 0,
          due: r.due,
        };
      }
    }
    const knownIds = new Set(ALL_Q.map(q => q.id));
    const bookmarks: number[] = [];
    if (Array.isArray(parsed.bookmarks)) {
      for (const id of parsed.bookmarks) {
        if (typeof id === 'number' && knownIds.has(id) && !bookmarks.includes(id)) bookmarks.push(id);
      }
    }
    const history: StoreState['history'] = [];
    if (Array.isArray(parsed.history)) {
      for (const item of parsed.history) {
        if (!item || typeof item !== 'object') continue;
        const h = item as Partial<StoreState['history'][number]>;
        if (typeof h.t === 'number' && Number.isFinite(h.t)
          && typeof h.id === 'number' && knownIds.has(h.id)
          && (h.status === 'unknown' || h.status === 'learning' || h.status === 'known')) {
          history.push({ t: h.t, id: h.id, status: h.status });
        }
      }
    }
    return {
      theme: parsed.theme === 'light' ? 'light' : 'dark',
      status,
      bookmarks,
      history: history.slice(-500),
      reviews,
      settings,
    };
  } catch {
    return defaultStore();
  }
}

class Store {
  private state: StoreState = loadStore();
  private listeners: (() => void)[] = [];

  constructor() {
    this.applySettings();
  }

  private save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.state));
    } catch {
      // Storage unavailable (private mode / quota): keep in-memory state.
    }
    this.listeners.forEach(fn => fn());
  }

  subscribe(fn: () => void) {
    this.listeners.push(fn);
  }

  get theme() {
    return this.state.theme;
  }

  toggleTheme() {
    this.state.theme = this.state.theme === 'light' ? 'dark' : 'light';
    this.state.settings.themeMode = this.state.theme;
    this.applySettings();
    this.save();
  }

  setStatus(id: number, status: Status) {
    if (this.state.status[String(id)] === status) return;
    this.state.status[String(id)] = status;
    this.logHistory(id, status);
    this.save();
  }

  getStatus(id: number): Status {
    return this.state.status[String(id)] ?? 'unknown';
  }

  getReview(id: number): ReviewState {
    return this.state.reviews[String(id)] ?? createReview(Date.now());
  }

  /** True if the question is due for review (no review yet counts as due). */
  isReviewDue(id: number, now = Date.now()): boolean {
    const r = this.state.reviews[String(id)];
    return !r || isDue(r, now);
  }

  /** IDs due for spaced-repetition review (including never-reviewed). */
  dueQuestionIds(now = Date.now()): number[] {
    return QUESTIONS.filter(q => this.isReviewDue(q.id, now)).map(q => q.id);
  }

  /** Record a spaced-repetition rating, syncing the simple status too. */
  recordReview(id: number, rating: Rating): void {
    const now = Date.now();
    const prev = this.state.reviews[String(id)] ?? createReview(now);
    const next = scheduleReview(prev, rating, now);
    this.state.reviews[String(id)] = next;
    const status: Status = rating === 'good' || rating === 'easy' ? 'known' : rating === 'hard' ? 'learning' : 'unknown';
    this.state.status[String(id)] = status;
    this.logHistory(id, status);
    this.save();
  }

  reset() {
    this.state.status = {};
    this.state.reviews = {};
    this.state.history = [];
    lastTestIds = [];
    this.save();
  }

  toggleBookmark(id: number) {
    const i = this.state.bookmarks.indexOf(id);
    if (i >= 0) this.state.bookmarks.splice(i, 1);
    else this.state.bookmarks.push(id);
    this.save();
  }

  isBookmarked(id: number): boolean {
    return this.state.bookmarks.includes(id);
  }

  get bookmarks(): number[] {
    return this.state.bookmarks;
  }

  logHistory(id: number, status: Status) {
    this.state.history.push({ t: Date.now(), id, status });
    if (this.state.history.length > 500) this.state.history = this.state.history.slice(-500);
  }

  getHistory() {
    return this.state.history;
  }

  getSettings() {
    return this.state.settings;
  }

  updateSettings(patch: Partial<StoreState['settings']>) {
    this.state.settings = { ...this.state.settings, ...patch };
    this.applySettings();
    this.save();
  }

  private resolveTheme(): 'light' | 'dark' {
    const mode = this.state.settings.themeMode;
    if (mode === 'light' || mode === 'dark') return mode;
    return window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
  }

  applySettings() {
    const theme = this.resolveTheme();
    this.state.theme = theme;
    document.documentElement.setAttribute('data-theme', theme);
    const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (meta) meta.content = theme === 'light' ? '#f4f5fa' : '#080a16';
    if (document.body) document.body.classList.toggle('compact', this.state.settings.compact);
    // Font scale applies to the main content only (not the shell/header).
    const view = document.getElementById('view');
    if (view) view.style.zoom = String(this.state.settings.scale / 100);
  }

  progress(sectionKey?: string): Progress {
    const qs = sectionKey ? QUESTIONS.filter(q => q.sectionKey === sectionKey) : QUESTIONS;
    const known = qs.filter(q => this.getStatus(q.id) === 'known').length;
    const learning = qs.filter(q => this.getStatus(q.id) === 'learning').length;
    return {
      known,
      learning,
      total: qs.length,
      pct: qs.length ? Math.round((known / qs.length) * 100) : 0,
    };
  }
}

const store = new Store();

// ---------- DOM helpers (root is mandatory — prevents detached-document bugs) ----------

function qs<T extends Element = Element>(root: ParentNode, selector: string): T {
  const found = root.querySelector<T>(selector);
  if (!found) throw new Error(`Элемент не найден: ${selector}`);
  return found;
}

function qsa<T extends Element = Element>(root: ParentNode, selector: string): T[] {
  return Array.from(root.querySelectorAll<T>(selector));
}

function html<T extends Element = HTMLElement>(fragment: string): T {
  const t = document.createElement('template');
  t.innerHTML = fragment.trim();
  const node = t.content.firstElementChild;
  if (!node) throw new Error('Пустой HTML-фрагмент');
  return node as T;
}

function esc(value: string): string {
  const d = document.createElement('div');
  d.textContent = value;
  return d.innerHTML.replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function truncate(value: string, max: number): string {
  return value.length > max ? `${value.slice(0, max - 1)}…` : value;
}

function progressBar(pct: number, label: string): string {
  return `
    <div class="progress-card">
      <div class="progress-head"><span>${esc(label)}</span><strong>${pct}%</strong></div>
      <div class="progress-track" role="progressbar" aria-label="${esc(label)}" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100">
        <div class="progress-fill" style="width:${pct}%"></div>
      </div>
    </div>
  `;
}

function statusButtons(active: Status): string {
  return (['unknown', 'learning', 'known'] as Status[]).map(s => `
    <button type="button" class="status-btn ${active === s ? 'active' : ''}" data-status="${s}" aria-pressed="${active === s}">${STATUS_LABEL[s]}</button>
  `).join('');
}

function sectionOptions(selected = ''): string {
  return `<option value="">Все разделы</option>` + SECTIONS.map(s =>
    `<option value="${s.key}" ${selected === s.key ? 'selected' : ''}>${esc(s.title)}</option>`
  ).join('');
}

function shuffle<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function normalizeHotkey(key: string): string {
  if (key === ' ') return 'Space';
  return key.length === 1 ? key.toLowerCase() : key;
}

/** Add real hrefs to dynamically inserted `a[data-go]` links for keyboard access. */
function syncGoHrefs(root: ParentNode): void {
  qsa<HTMLAnchorElement>(root, 'a[data-go]:not([href])').forEach(a => {
    const target = a.dataset.go;
    if (target) a.setAttribute('href', '#' + target);
  });
}

function navigate(path: string) {
  if (location.hash === '#' + path) {
    router();
  } else {
    location.hash = path;
  }
}

// ---------- Toasts (discriminated union) ----------

type Notice =
  | { kind: 'success'; message: string }
  | { kind: 'error'; message: string }
  | { kind: 'info'; message: string };

let toastTimer: number | null = null;

function showToast(notice: Notice): void {
  const container = qs<HTMLDivElement>(appRoot, '#toast-container');
  if (!container) return;
  if (toastTimer !== null) window.clearTimeout(toastTimer);
  const box = html('<div class="toast" role="status"></div>');
  switch (notice.kind) {
    case 'success': box.classList.add('toast-success'); break;
    case 'error': box.classList.add('toast-error'); break;
    case 'info': box.classList.add('toast-info'); break;
  }
  box.textContent = notice.message;
  container.replaceChildren(box);
  toastTimer = window.setTimeout(() => container.replaceChildren(), 3200);
}

// ---------- Shell & Router ----------

const appRoot = qs<HTMLElement>(document, '#app');

function buildShell() {
  appRoot.innerHTML = `
    <header class="site-header">
      <div class="header-inner">
        <a href="#/" class="logo" data-go="/">${icon('book', 22)}<span>OMA</span></a>
        <nav class="nav" id="primary-nav" aria-label="Основная навигация">
          <a class="nav-link" data-go="/" data-nav="/">${icon('home', 17)}<span>Главная</span></a>
          <a class="nav-link" data-go="/sections" data-nav="/sections">${icon('sections', 17)}<span>Разделы</span></a>
          <a class="nav-link" data-go="/questions" data-nav="/questions">${icon('list', 17)}<span>Вопросы</span></a>
          <a class="nav-link" data-go="/flashcards" data-nav="/flashcards">${icon('cards', 17)}<span>Карточки</span></a>
          <a class="nav-link" data-go="/conspect" data-nav="/conspect">${icon('book', 17)}<span>Конспект</span></a>
          <a class="nav-link" data-go="/shpargalka" data-nav="/shpargalka">${icon('book', 17)}<span>Шпаргалка</span></a>
          <a class="nav-link" data-go="/bookmarks" data-nav="/bookmarks">${icon('bookmark', 17)}<span>Закладки</span></a>
          <a class="nav-link" data-go="/settings" data-nav="/settings">${icon('settings', 17)}<span>Настройки</span></a>
          <a class="nav-link" data-go="/test" data-nav="/test">${icon('test', 17)}<span>Тест</span></a>
          <a class="nav-link" data-go="/glossary" data-nav="/glossary">${icon('book', 17)}<span>Словарь</span></a>
          <a class="nav-link" data-go="/timeline" data-nav="/timeline">${icon('sections', 17)}<span>Хронология</span></a>
          <a class="nav-link" data-go="/review" data-nav="/review">${icon('flip', 17)}<span>Повторение</span></a>
          <a class="nav-link" data-go="/sources" data-nav="/sources">${icon('book', 17)}<span>Источники</span></a>
        </nav>
        <div class="header-actions">
          <button class="icon-btn nav-toggle" id="nav-toggle" type="button" aria-expanded="false" aria-controls="primary-nav" aria-label="Меню навигации" title="Меню">${icon('menu', 20)}</button>
          <button class="icon-btn" id="btn-theme" type="button" title="Переключить тему" aria-label="Переключить тему"></button>
        </div>
      </div>
    </header>
    <div class="nav-backdrop" id="nav-backdrop"></div>
    <div class="edge-bar" id="edge-bar" role="complementary" aria-label="Последние действия и сброс">
      <div class="edge-actions">
        <span class="edge-label">Последние действия:</span>
        <span class="edge-history" id="edge-history">—</span>
      </div>
      <button type="button" class="btn btn-warn edge-reset" id="edge-reset">${icon('reset', 15)} Сбросить прогресс</button>
    </div>
    <div class="toast-container" id="toast-container" role="status" aria-live="polite" aria-atomic="true"></div>
    <main id="view" class="view"></main>
  `;
  // Give every shell link a real href (keyboard access, open-in-new-tab, status bar).
  syncGoHrefs(appRoot);
  updateThemeButton();
  qs<HTMLButtonElement>(appRoot, '#btn-theme').addEventListener('click', () => store.toggleTheme());
  store.subscribe(updateThemeButton);

  // Mobile nav: hamburger toggles a dropdown drawer; closes on link, backdrop, Escape, or resize.
  const navToggle = qs<HTMLButtonElement>(appRoot, '#nav-toggle');
  const backdrop = qs<HTMLDivElement>(appRoot, '#nav-backdrop');
  const header = qs<HTMLElement>(appRoot, '.site-header');

  // Keep sticky question navigation below the (possibly wrapped) sticky header.
  const syncHeaderHeight = () => {
    document.documentElement.style.setProperty('--header-h', `${header.offsetHeight}px`);
  };
  syncHeaderHeight();
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(syncHeaderHeight).observe(header);
  else window.addEventListener('resize', syncHeaderHeight);

  function setNavOpen(open: boolean) {
    header.classList.toggle('nav-open', open);
    navToggle.setAttribute('aria-expanded', String(open));
    navToggle.innerHTML = icon(open ? 'close' : 'menu', 20);
    backdrop.classList.toggle('on', open);
  }
  navToggle.addEventListener('click', () => setNavOpen(!header.classList.contains('nav-open')));
  backdrop.addEventListener('click', () => setNavOpen(false));
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && header.classList.contains('nav-open')) {
      e.preventDefault();
      e.stopPropagation();
      setNavOpen(false);
    }
  });
  window.addEventListener('resize', () => {
    if (window.innerWidth > 720 && header.classList.contains('nav-open')) setNavOpen(false);
  });

  // One delegated listener for every [data-go] link/button in the shell.
  appRoot.addEventListener('click', (e) => {
    // Let the browser handle modified clicks on real links (new tab/window).
    if (e instanceof MouseEvent && (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0)) return;
    const target = (e.target as Element).closest<HTMLElement>('[data-go]');
    if (!target || target.hasAttribute('disabled')) return;
    e.preventDefault();
    if (header.classList.contains('nav-open')) setNavOpen(false);
    navigate(target.dataset.go!);
  });

  view = qs(appRoot, '#view');

  function updateEdgeBar() {
    const hist = store.getHistory().slice(-4).reverse();
    const el = qs<HTMLSpanElement>(appRoot, '#edge-history');
    if (el) {
      el.textContent = hist.length
        ? hist.map(h => `№${h.id}: ${STATUS_LABEL[h.status]}`).join(' · ')
        : '—';
    }
  }

  qs<HTMLButtonElement>(appRoot, '#edge-reset').addEventListener('click', () => {
    if (confirm('Сбросить отметки, историю и расписание повторений? Закладки сохранятся.')) {
      store.reset();
      updateEdgeBar();
      showToast({ kind: 'info', message: 'Прогресс сброшен' });
      router();
    }
  });

  store.subscribe(updateEdgeBar);
  updateEdgeBar();
}

function updateThemeButton() {
  const btn = qs<HTMLButtonElement>(appRoot, '#btn-theme');
  const dark = store.theme === 'dark';
  btn.innerHTML = icon(dark ? 'sun' : 'moon', 19);
  btn.setAttribute('aria-label', dark ? 'Включить светлую тему' : 'Включить тёмную тему');
  btn.title = dark ? 'Светлая тема' : 'Тёмная тема';
}

let view: HTMLElement;

function renderView(content: Node) {
  view.replaceChildren(content);
  // Real hrefs make all data-go anchors keyboard-accessible and shareable.
  syncGoHrefs(view);
  window.scrollTo({ top: 0, behavior: 'instant' });
}

function markActiveNav(path: string) {
  const rootPath = path.startsWith('/question/') ? '/questions' : '/' + (path.split('/')[1] || '');
  qsa<HTMLElement>(appRoot, '[data-nav]').forEach(a => {
    const active = a.dataset.nav === rootPath;
    a.classList.toggle('active', active);
    if (active) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
}

function router() {
  stopAllIntervals();
  closePdfViewer();
  let path = location.hash.slice(1).split('?')[0] || '/';
  markActiveNav(path);

  // Normalize path: strip trailing slash
  if (path.length > 1 && path.endsWith('/')) path = path.slice(0, -1);

  let output: DocumentFragment | HTMLElement;
  const sectionMatch = path.match(/^\/questions\/(s\d+)$/);
  const questionMatch = path.match(/^\/question\/(\d+)$/);
  const flashMatch = path.match(/^\/flashcards(?:\/(s\d+))?$/);
  const conspectMatch = path.match(/^\/conspect(?:\/(s\d+))?$/);
  const shpargalkaMatch = path.match(/^\/shpargalka(?:\/(s\d+))?$/);

  if (path === '/') output = homePage();
  else if (path === '/sections') output = sectionsPage();
  else if (path === '/settings') output = settingsPage();
  else if (path === '/bookmarks') output = bookmarksPage();
  else if (path === '/shpargalka' || shpargalkaMatch) {
    const key = shpargalkaMatch?.[1] ?? 'all';
    output = key === 'all' || SECTIONS.some(s => s.key === key) ? shpargalkaPage(key) : notFoundPage();
  } else if (path === '/conspect' || conspectMatch) {
    const key = conspectMatch?.[1] ?? 'all';
    output = key === 'all' || SECTIONS.some(s => s.key === key) ? conspectPage(key) : notFoundPage();
  } else if (path === '/questions' || sectionMatch) {
    const key = sectionMatch ? sectionMatch[1] : 'all';
    output = key === 'all' || SECTIONS.some(s => s.key === key) ? questionsPage(key) : notFoundPage();
  } else if (questionMatch) {
    const id = Number(questionMatch[1]);
    output = ALL_Q.some(q => q.id === id) ? questionPage(id) : notFoundPage();
  } else if (flashMatch) {
    const key = flashMatch[1] ?? 'all';
    output = key === 'all' || SECTIONS.some(s => s.key === key) ? flashcardsPage(key) : notFoundPage();
  } else if (path === '/test') output = testStartPage();
  else if (path === '/glossary') output = glossaryPage();
  else if (path === '/timeline') output = timelinePage();
  else if (path === '/review') output = reviewPage();
  else if (path === '/sources') output = sourcesPage();
  else output = notFoundPage();

  renderView(output);
}

function notFoundPage() {
  return html(`
    <section class="page empty-page">
      <h2>Страница не найдена</h2>
      <p class="muted">Проверьте адрес или вернитесь к списку вопросов.</p>
      <a class="btn btn-primary" data-go="/questions">К вопросам</a>
    </section>
  `);
}

// ---------- Home ----------

function sectionCard(s: Section, index: number): HTMLElement {
  const { known, total, pct } = store.progress(s.key);
  return html(`
    <a class="section-card" href="#/questions/${s.key}" data-go="/questions/${s.key}">
      <div class="section-card-top">
        <span class="section-num">${String(index + 1).padStart(2, '0')}</span>
        <span class="section-count">${known}/${total}</span>
      </div>
      <h3 class="section-card-title">${esc(s.title)}</h3>
      <p class="section-card-sub">${esc(s.subtitle)}</p>
      <p class="section-card-meta">${esc(s.lecture)}</p>
      ${progressBar(pct, 'Выучено')}
    </a>
  `);
}

function homePage() {
  const { known, learning, total, pct } = store.progress();
  const frag = document.createDocumentFragment();

  frag.appendChild(html(`
    <section class="hero">
      <div class="hero-inner">
        <h1>История белорусской государственности</h1>
        <p class="hero-sub">От древнерусских княжеств до современной Республики Беларусь: ${total} экзаменационных вопросов, ответы по лекциям и учебнику, карточки для заучивания и самопроверка.</p>
        <div class="hero-actions">
          <a class="btn btn-primary btn-lg" data-go="/questions">Разобрать вопросы ${icon('right', 18)}</a>
          <a class="btn btn-outline btn-lg" data-go="/flashcards">Карточки</a>
          <a class="btn btn-outline btn-lg" data-go="/test">Пройти тест</a>
          <button type="button" class="btn btn-outline btn-lg" id="home-download">${icon('download', 18)} Скачать все вопросы и ответы</button>
        </div>
      </div>
    </section>
  `));
  frag.querySelector<HTMLButtonElement>('#home-download')?.addEventListener('click', () => openExportDialog('all'));

  frag.appendChild(html(`
    <section class="stats" aria-label="Статистика прогресса">
      <div class="stat"><div class="stat-value">${total}</div><div class="stat-label">Всего вопросов</div></div>
      <div class="stat"><div class="stat-value accent-green">${known}</div><div class="stat-label">Выучено</div></div>
      <div class="stat"><div class="stat-value">${learning}</div><div class="stat-label">В процессе</div></div>
      <div class="stat"><div class="stat-value accent-red">${pct}%</div><div class="stat-label">Прогресс</div></div>
    </section>
  `));

  const sectionsBlock = html(`
    <section class="page">
      <div class="page-head">
        <div><h2 class="section-title">Разделы курса</h2><p class="page-sub">Выберите тему, чтобы открыть вопросы и прогресс по ней</p></div>
        <a class="btn btn-outline" data-go="/sections">Все разделы</a>
      </div>
      <div class="section-grid"></div>
    </section>
  `);
  const grid = qs(sectionsBlock, '.section-grid');
  SECTIONS.forEach((s, i) => grid.appendChild(sectionCard(s, i)));
  frag.appendChild(sectionsBlock);

  const bookmarked = store.bookmarks.length;
  const history = store.getHistory().slice(-8).reverse();
  const questionById = new Map(ALL_Q.map(q => [q.id, q]));
  const historyRows = history.map(h => {
    const q = questionById.get(h.id);
    const text = q ? q.question : `Вопрос №${h.id}`;
    return `<li><a data-go="/question/${h.id}"><span class="wrong-num">№${h.id}</span> ${esc(truncate(text, 70))}</a><span class="badge badge-status badge-${h.status}">${esc(STATUS_LABEL[h.status])}</span></li>`;
  }).join('');

  const resetPage = html(`
    <section class="page reset-block">
      <div class="card-panel reset-panel">
        <div class="reset-panel-head">
          <div>
            <h3>Прогресс и данные</h3>
            <p class="muted">Отметки и закладки хранятся в браузере на этом устройстве.</p>
          </div>
          <button type="button" class="btn btn-ghost btn-sm" id="home-reset">${icon('reset', 16)} Сбросить прогресс</button>
        </div>
        <div class="reset-panel-meta">
          <span class="muted small">Закладок: <strong>${bookmarked}</strong></span>
          <span class="muted small">Последние действия: <strong>${history.length}</strong></span>
        </div>
        ${history.length
          ? `<div class="reset-history">
               <div class="reset-history-h">Последние действия</div>
               <ul class="reset-history-list">${historyRows}</ul>
             </div>`
          : `<p class="muted small">Пока нет действий — отметьте первый вопрос, чтобы увидеть сюда лог.</p>`}
        <div class="reset-quick">
          <span class="muted small">Быстрые переходы:</span>
          <a class="chip" data-go="/review">Повторение</a>
          <a class="chip" data-go="/glossary">Словарь</a>
          <a class="chip" data-go="/timeline">Хронология</a>
          <a class="chip" data-go="/bookmarks">Закладки</a>
        </div>
      </div>
    </section>
  `);

  qs<HTMLButtonElement>(resetPage, '#home-reset')?.addEventListener('click', () => {
    if (confirm('Сбросить отметки, историю и расписание повторений? Закладки сохранятся.')) {
      store.reset();
      showToast({ kind: 'info', message: 'Прогресс сброшен' });
      router();
    }
  });

  frag.appendChild(resetPage);

  return frag;
}

// ---------- Sections ----------

function sectionsPage() {
  const frag = document.createDocumentFragment();
  const { known, total, pct } = store.progress();
  const page = html(`
    <section class="page">
      <div class="page-head">
        <div><h2 class="section-title">Все разделы</h2><p class="page-sub">${known} из ${total} вопросов выучено · ${pct}%</p></div>
        <a class="btn btn-outline" data-go="/">${icon('left', 16)} На главную</a>
      </div>
      ${progressBar(pct, 'Общий прогресс')}
      <div class="stats-grid" style="margin-top:20px"></div>
      <div class="section-grid" style="margin-top:20px"></div>
    </section>
  `);
  const statsGrid = qs(page, '.stats-grid');
  SECTIONS.forEach(s => {
    const p = store.progress(s.key);
    const bar = html(`
      <div class="stat-section">
        <div class="stat-section-head"><span>${esc(s.title)}</span><span>${p.known}/${p.total} · ${p.pct}%</span></div>
        <div class="progress-track"><div class="progress-fill" style="width:${p.pct}%"></div></div>
      </div>
    `);
    statsGrid.appendChild(bar);
  });
  const grid = qs(page, '.section-grid');
  SECTIONS.forEach((s, i) => grid.appendChild(sectionCard(s, i)));
  frag.appendChild(page);
  return frag;
}

// ---------- Questions list ----------

function questionsPage(sectionKey: string) {
  const section = sectionKey === 'all' ? null : SECTIONS.find(s => s.key === sectionKey)!;
  const frag = document.createDocumentFragment();
  const page = html(`
    <section class="page">
      <div class="page-head">
        <div>
          <h2 class="section-title">${section ? esc(section.title) : 'Все вопросы'}</h2>
          <p class="page-sub">${section ? esc(section.subtitle) : 'Поиск, фильтры и быстрая отметка статуса'}</p>
        </div>
        <div class="page-actions">
          <button type="button" class="btn btn-primary" id="btn-download-qa">${icon('download', 16)} Скачать вопросы и ответы</button>
          <a class="btn btn-outline" data-go="/flashcards${section ? '/' + section.key : ''}">${icon('cards', 16)} Карточки</a>
        </div>
      </div>
      <div class="filter-bar">
        <label class="search-box">${icon('search', 17)}<input type="search" id="q-search" placeholder="Поиск: вопрос, ответ, факты…" autocomplete="off" aria-label="Поиск по вопросам" /></label>
        <select id="q-section" aria-label="Фильтр по разделу">${sectionOptions(sectionKey)}</select>
        <select id="q-scope" aria-label="Что искать">
          <option value="all">Всё (вопрос/ответ/факты)</option>
          <option value="question">Вопрос</option>
          <option value="answer">Ответ</option>
          <option value="facts">Факты/термины</option>
        </select>
        <select id="q-status" aria-label="Фильтр по статусу">
          <option value="">Все статусы</option>
          <option value="unknown">Не изучено</option>
          <option value="learning">В процессе</option>
          <option value="known">Знаю</option>
          <option value="mistakes">Только повторение (не знаю/в процессе)</option>
          <option value="bookmarks">Только закладки</option>
        </select>
        <button type="button" class="btn btn-ghost" id="btn-shuffle">${icon('flip', 16)} Перемешать</button>
        <label class="check-label"><input type="checkbox" id="q-extras" /> Углублённые (101+)</label>
        <button type="button" class="btn btn-ghost" id="btn-reset-filters">Сбросить</button>
      </div>
      <div class="list-summary" id="q-summary"></div>
      <div class="question-list" id="q-list"></div>
    </section>
  `);

  const search = qs<HTMLInputElement>(page, '#q-search');
  const scopeSel = qs<HTMLSelectElement>(page, '#q-scope');
  const sectionSel = qs<HTMLSelectElement>(page, '#q-section');
  const statusSel = qs<HTMLSelectElement>(page, '#q-status');
  const summary = qs(page, '#q-summary');
  const list = qs(page, '#q-list');
  const extrasChk = qs<HTMLInputElement>(page, '#q-extras');
  let shuffleOn = false;
  let showExtras = false;
  let shuffleOrder: number[] = [];
  let shuffleKey = '';

  function baseList(): Question[] {
    return showExtras ? ALL_Q : QUESTIONS;
  }

  function termMatches(q: Question, term: string, scope: string): boolean {
    if (scope === 'question') return q.question.toLowerCase().includes(term);
    if (scope === 'answer') return (q.short + ' ' + q.answer).toLowerCase().includes(term);
    if (scope === 'facts') return q.facts.some(f => (f.label + ' ' + f.value).toLowerCase().includes(term));
    return q.question.toLowerCase().includes(term) || (q.short + ' ' + q.answer).toLowerCase().includes(term)
      || q.facts.some(f => (f.label + ' ' + f.value).toLowerCase().includes(term));
  }

  function render() {
    const term = search.value.trim().toLowerCase();
    const st = statusSel.value as Status | 'mistakes' | 'bookmarks' | '';
    const sec = sectionSel.value;
    const scope = scopeSel.value;

    // Persist filters
    try {
      localStorage.setItem('oma-filters', JSON.stringify({ q: search.value, sec, st, scope, shuffle: shuffleOn, extras: showExtras }));
    } catch { /* ignore */ }

    const filtered = baseList().filter(q => {
      if (sec !== '' && sec !== 'all' && q.sectionKey !== sec) return false;
      if (st === 'bookmarks') { if (!store.isBookmarked(q.id)) return false; }
      else if (st === 'mistakes') {
        const s = store.getStatus(q.id);
        if (s === 'known') return false;
      } else if (st && store.getStatus(q.id) !== st) {
        return false;
      }
      if (!term) return true;
      return termMatches(q, term, scope);
    });
    let listItems = filtered;
    const filterKey = JSON.stringify([term, st, sec, scope, showExtras]);
    if (listItems.length && shuffleOn) {
      if (shuffleKey !== filterKey) {
        shuffleOrder = shuffle(baseList().map(q => q.id));
        shuffleKey = filterKey;
      }
      const pos = new Map(shuffleOrder.map((id, i) => [id, i]));
      listItems = [...listItems].sort((a, b) =>
        (pos.get(a.id) ?? Number.MAX_SAFE_INTEGER) - (pos.get(b.id) ?? Number.MAX_SAFE_INTEGER)
      );
    } else if (!shuffleOn) {
      shuffleKey = '';
    }
    const pool = baseList().filter(q => sec === '' || sec === 'all' || q.sectionKey === sec);
    const known = pool.filter(q => store.getStatus(q.id) === 'known').length;
    const totalBase = pool.length;
    summary.textContent = `${listItems.length} из ${totalBase} вопросов · выучено ${known} (${totalBase ? Math.round((known / totalBase) * 100) : 0}%)`;
    list.innerHTML = '';
    if (!listItems.length) {
      list.appendChild(html('<div class="empty">По вашему запросу вопросов не найдено</div>'));
      return;
    }
    listItems.forEach(q => {
      const status = store.getStatus(q.id);
      const row = html(`
        <article class="question-row">
          <span class="row-num">${q.id}</span>
          <div class="row-main">
            <a class="row-text" href="#/question/${q.id}" data-go="/question/${q.id}">${esc(q.question)}</a>
            <span class="row-meta">${esc(q.section)} · ${esc(q.lecture)}</span>
          </div>
          <button type="button" class="badge ${STATUS_CLASS[status]}" data-toggle="${q.id}" title="Нажмите, чтобы переключить статус">${STATUS_LABEL[status]}</button>
        </article>
      `);
      qs<HTMLButtonElement>(row, '[data-toggle]').addEventListener('click', (e) => {
        e.stopPropagation();
        store.setStatus(q.id, status === 'known' ? 'unknown' : 'known');
        render();
      });
      row.addEventListener('click', (e) => {
        if ((e.target as Element).closest('a, button')) return;
        navigate(`/question/${q.id}`);
      });
      list.appendChild(row);
    });
  }

  qs<HTMLButtonElement>(page, '#btn-download-qa').addEventListener('click', () => openExportDialog(sectionKey));
  search.addEventListener('input', render);
  scopeSel.addEventListener('change', render);
  sectionSel.addEventListener('change', () => {
    const target = sectionSel.value === '' || sectionSel.value === 'all' ? '/questions' : `/questions/${sectionSel.value}`;
    if (target !== location.hash.slice(1)) navigate(target);
  });
  statusSel.addEventListener('change', render);
  qs<HTMLButtonElement>(page, '#btn-shuffle').addEventListener('click', () => {
    shuffleOn = !shuffleOn;
    shuffleKey = '';
    render();
  });
  qs<HTMLButtonElement>(page, '#btn-reset-filters').addEventListener('click', () => {
    search.value = '';
    sectionSel.value = sectionKey === 'all' ? '' : sectionKey;
    statusSel.value = '';
    scopeSel.value = 'all';
    shuffleOn = false;
    shuffleKey = '';
    if (extrasChk) extrasChk.checked = false;
    showExtras = false;
    render();
  });

  if (extrasChk) extrasChk.addEventListener('change', () => {
    showExtras = extrasChk.checked;
    render();
  });

  // Restore saved filters (the section itself always comes from the route).
  try {
    const saved = JSON.parse(localStorage.getItem('oma-filters') || 'null');
    if (saved) {
      search.value = saved.q || '';
      statusSel.value = saved.st || '';
      scopeSel.value = saved.scope || 'all';
      shuffleOn = !!saved.shuffle;
      showExtras = !!saved.extras;
      if (extrasChk) extrasChk.checked = showExtras;
    }
  } catch { /* ignore */ }

  render();
  frag.appendChild(page);
  return frag;
}

// ---------- Question detail ----------

function questionPage(id: number) {
  const q = ALL_Q.find(x => x.id === id)!;
  const idx = ALL_Q.findIndex(x => x.id === id);
  const prev = ALL_Q[idx - 1];
  const next = ALL_Q[idx + 1];
  const status = store.getStatus(q.id);

  const page = html(`
    <section class="page question-page">
      <div class="sticky-qnav">
        <button type="button" class="btn btn-outline" id="qnav-prev" ${prev ? '' : 'disabled'}>${icon('left', 16)} Предыдущий</button>
        <span class="page-meta">Вопрос ${q.id} · ${idx + 1} из ${ALL_Q.length}</span>
        <button type="button" class="btn btn-outline" id="qnav-next" ${next ? '' : 'disabled'}>Следующий ${icon('right', 16)}</button>
      </div>
      <div class="page-head">
        <a class="btn btn-outline" data-go="/questions/${q.sectionKey}">${icon('left', 16)} К списку</a>
        <span class="page-meta">Вопрос №${q.id} · ${idx + 1} из ${ALL_Q.length} · ${esc(q.lecture)}</span>
      </div>
      <article class="card-panel">
        <p class="card-section">${esc(q.section)}</p>
        <h2 class="card-question">${esc(q.question)}</h2>

        <div class="card-status" role="group" aria-label="Статус изучения">
          <span class="card-status-label">Ваш статус:</span>
          ${statusButtons(status)}
        </div>

        <div class="answer-block">
          <div class="answer-label">Краткий ответ</div>
          <p class="answer-short">${esc(q.short)}</p>
        </div>

        <div class="answer-block">
          <div class="answer-label">Развёрнутый ответ</div>
          <div class="answer-full" id="answer-full" hidden>
            <p>${esc(q.answer)}</p>
            ${DETAIL[q.id] ? `<hr class="answer-sep" /><p class="answer-src"><strong>По источникам (лекции, разделы, учебник):</strong> ${esc(DETAIL[q.id])}</p>` : ''}
          </div>
          <button type="button" class="btn btn-outline" id="btn-toggle-answer" aria-expanded="false" aria-controls="answer-full">
            ${icon('flip', 16)} Показать развёрнутый ответ
          </button>
        </div>

        ${q.facts.length ? `
          <div class="card-facts">
            <h3>Ключевые даты и термины</h3>
            <div class="facts-grid">
              ${q.facts.map(f => `<div class="fact" data-fact><strong>${esc(f.label)}:</strong> <span>${esc(f.value)}</span></div>`).join('')}
            </div>
          </div>
        ` : ''}

        ${q.sources.length || EXTRA_SOURCES.length ? `
          <div class="card-sources">
            <h3>Источники</h3>
            <ul class="sources-list">
              ${q.sources.map(s => `<li><span class="source-title">${icon('book', 15)} ${esc(s.title)}</span></li>`).join('')}
              ${EXTRA_SOURCES.map(s => `<li><span class="source-title">${icon('book', 15)} ${esc(s.title)}</span></li>`).join('')}
            </ul>
          </div>
        ` : ''}

        <div class="card-nav">
          <button type="button" class="btn btn-outline" id="btn-print">${icon('printer', 16)} Печать / PDF</button>
          <button type="button" class="btn btn-outline ${store.isBookmarked(q.id) ? 'active' : ''}" id="btn-bookmark">${icon('book', 16)} ${store.isBookmarked(q.id) ? 'В закладках' : 'В закладки'}</button>
          <a class="btn btn-outline" data-go="/flashcards/${q.sectionKey}">${icon('cards', 16)} Карточки раздела</a>
          ${prev ? `<a class="btn btn-outline" data-go="/question/${prev.id}">${icon('left', 16)} Предыдущий</a>` : '<span></span>'}
          ${next ? `<a class="btn btn-outline" data-go="/question/${next.id}">Следующий ${icon('right', 16)}</a>` : '<span></span>'}
        </div>
      </article>
    </section>
  `);

  qsa<HTMLButtonElement>(page, '.status-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      store.setStatus(q.id, btn.dataset.status as Status);
      qsa<HTMLButtonElement>(page, '.status-btn').forEach(b => {
        const active = b === btn;
        b.classList.toggle('active', active);
        b.setAttribute('aria-pressed', String(active));
      });
    });
  });

  const toggle = qs<HTMLButtonElement>(page, '#btn-toggle-answer');
  const full = qs<HTMLElement>(page, '#answer-full');
  toggle.addEventListener('click', () => {
    const open = full.hidden;
    full.hidden = !open;
    toggle.setAttribute('aria-expanded', String(open));
    toggle.innerHTML = `${icon('flip', 16)} ${open ? 'Скрыть развёрнутый ответ' : 'Показать развёрнутый ответ'}`;
  });

  const bookmarkBtn = qs<HTMLButtonElement>(page, '#btn-bookmark');
  bookmarkBtn.addEventListener('click', () => {
    const on = store.isBookmarked(q.id);
    store.toggleBookmark(q.id);
    bookmarkBtn.classList.toggle('active', !on);
    bookmarkBtn.innerHTML = `${icon('book', 16)} ${on ? 'В закладки' : 'В закладках'}`;
    showToast(on ? { kind: 'info', message: 'Убрано из закладок' } : { kind: 'success', message: 'Добавлено в закладки' });
  });

  qs<HTMLButtonElement>(page, '#btn-print').addEventListener('click', () => window.print());

  const qprev = qs<HTMLButtonElement>(page, '#qnav-prev');
  if (prev) qprev.addEventListener('click', () => navigate(`/question/${prev.id}`));
  const qnext = qs<HTMLButtonElement>(page, '#qnav-next');
  if (next) qnext.addEventListener('click', () => navigate(`/question/${next.id}`));

  return page;
}

// ---------- Flashcards (question -> answer, flip) ----------

function flashcardsPage(sectionKey: string) {
  const frag = document.createDocumentFragment();

  const page = html(`
    <section class="page flashcards-page">
      <div class="page-head">
        <div><h2 class="section-title">Карточки для заучивания</h2><p class="page-sub">Нажмите на карточку, чтобы перевернуть и увидеть ответ</p></div>
        <a class="btn btn-outline" data-go="/">${icon('left', 16)} На главную</a>
      </div>
      <div class="filter-bar">
        <select id="fc-section" aria-label="Раздел">${sectionOptions(sectionKey)}</select>
        <select id="fc-count" aria-label="Количество карточек">
          <option value="10">10 карточек</option>
          <option value="20">20 карточек</option>
          <option value="0">Все карточки</option>
        </select>
        <label class="check-label">Своё количество:
          <input type="number" id="fc-custom" min="1" placeholder="напр. 15" style="width:100px;padding:8px;border-radius:8px;border:1px solid var(--border);background:var(--surface-2);color:var(--ink)" />
        </label>
        <label class="check-label"><input type="checkbox" id="fc-unknown" /> Только невыученные</label>
        <label class="check-label"><input type="checkbox" id="fc-due" /> Только к повторению (по интервалам)</label>
        <button type="button" class="btn btn-ghost" id="fc-shuffle">Перемешать</button>
      </div>
      <div id="fc-area"></div>
    </section>
  `);

  const sectionSel = qs<HTMLSelectElement>(page, '#fc-section');
  const countSel = qs<HTMLSelectElement>(page, '#fc-count');
  const unknownOnly = qs<HTMLInputElement>(page, '#fc-unknown');
  const dueOnly = qs<HTMLInputElement>(page, '#fc-due');
  const fcCustom = qs<HTMLInputElement>(page, '#fc-custom');
  const area = qs(page, '#fc-area');
  let index = 0;
  let flipped = false;
  let deck: Question[] = [];

  function currentBase(): Question[] {
    const sec = sectionSel.value;
    return sec === '' || sec === 'all'
      ? QUESTIONS
      : QUESTIONS.filter(q => q.sectionKey === sec);
  }

  function buildDeck(): Question[] {
    let pool = currentBase();
    if (dueOnly.checked) pool = pool.filter(q => store.isReviewDue(q.id));
    if (unknownOnly.checked) pool = pool.filter(q => store.getStatus(q.id) !== 'known');
    const rawCustom = fcCustom.value.trim();
    const custom = rawCustom === '' ? 0 : Math.max(0, Number(rawCustom) || 0);
    const count = custom > 0 ? custom : Number(countSel.value);
    const ordered = shuffle(pool);
    return count === 0 ? ordered : ordered.slice(0, Math.min(count, ordered.length));
  }

  function resetDeck() {
    deck = buildDeck();
    index = 0;
    flipped = false;
  }

  function render() {
    if (!deck.length) {
      area.innerHTML = `
        <div class="card-panel empty-card">
          <h3>Нет карточек для показа</h3>
          <p class="muted">Снимите фильтры или выберите другой раздел.</p>
          <button type="button" class="btn btn-primary" id="fc-restart">Показать все карточки</button>
        </div>
      `;
      qs<HTMLButtonElement>(area, '#fc-restart').addEventListener('click', () => {
        unknownOnly.checked = false;
        dueOnly.checked = false;
        fcCustom.value = '';
        countSel.value = '0';
        resetDeck();
        render();
      });
      return;
    }
    const q = deck[index];
    const pct = Math.round((index / deck.length) * 100);
    area.innerHTML = `
      <div class="fc-meta"><span>Карточка ${index + 1} из ${deck.length} · ${esc(q.section)}</span><span>Вопрос №${q.id}</span></div>
      <div class="progress-track fc-progress"><div class="progress-fill" style="width:${pct}%"></div></div>
      <div class="flip-card ${flipped ? 'is-flipped' : ''}" id="fc-card" tabindex="0" role="button" aria-label="Перевернуть карточку">
        <div class="flip-inner">
          <div class="flip-face flip-front">
            <span class="flip-hint">${icon('flip', 15)} Вопрос — нажмите для ответа</span>
            <h3>${esc(q.question)}</h3>
          </div>
          <div class="flip-face flip-back">
            <span class="flip-hint">Краткий ответ</span>
            <p class="fc-short">${esc(q.short)}</p>
            <p class="fc-full">${esc(q.answer)}</p>
          </div>
        </div>
      </div>
      <div class="fc-actions">
        <button type="button" class="btn btn-outline" id="fc-prev" ${index === 0 ? 'disabled' : ''}>${icon('left', 16)} Назад</button>
        <div class="fc-rate">
          <button type="button" class="btn btn-outline" data-rate="unknown">Не знаю</button>
          <button type="button" class="btn btn-warn" data-rate="learning">В процессе</button>
          <button type="button" class="btn btn-primary" data-rate="known">${icon('check', 16)} Знаю</button>
        </div>
        <button type="button" class="btn btn-outline" id="fc-next">Далее ${icon('right', 16)}</button>
      </div>
      <div class="fc-link"><a data-go="/question/${q.id}">Открыть полный разбор вопроса →</a></div>
    `;
    syncGoHrefs(area);

    const card = qs<HTMLElement>(area, '#fc-card');
    const flip = () => {
      flipped = !flipped;
      card.classList.toggle('is-flipped', flipped);
    };
    card.addEventListener('click', flip);
    card.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        e.stopPropagation();
        flip();
      }
    });

    qs<HTMLButtonElement>(area, '#fc-prev').addEventListener('click', () => {
      if (index > 0) { index--; flipped = false; render(); }
    });
    qs<HTMLButtonElement>(area, '#fc-next').addEventListener('click', () => {
      index = (index + 1) % deck.length; flipped = false; render();
    });
    qsa<HTMLButtonElement>(area, '[data-rate]').forEach(btn => {
      btn.addEventListener('click', () => {
        const rate = btn.dataset.rate;
        const rating: Rating = rate === 'known' ? 'good' : rate === 'learning' ? 'hard' : 'again';
        store.recordReview(q.id, rating);
        const filterActive = unknownOnly.checked || dueOnly.checked;
        const matchesNow = (!dueOnly.checked || store.isReviewDue(q.id))
          && (!unknownOnly.checked || store.getStatus(q.id) !== 'known');
        if (filterActive && !matchesNow) {
          // The card dropped out of the active filter — remove it from the deck.
          deck.splice(index, 1);
          if (!deck.length) {
            index = 0; flipped = false; render(); return;
          }
          if (index >= deck.length) index = 0;
        } else if (store.getSettings().autoMistakes && rating !== 'good') {
          // Автоповтор ошибок: вернуть карточку в конец текущей колоды.
          const [card] = deck.splice(index, 1);
          if (index >= deck.length) index = 0;
          deck.push(card);
        } else {
          index = (index + 1) % deck.length;
        }
        flipped = false; render();
      });
    });
  }

  sectionSel.addEventListener('change', () => {
    const target = sectionSel.value === '' || sectionSel.value === 'all' ? '/flashcards' : `/flashcards/${sectionSel.value}`;
    if (target !== location.hash.slice(1)) navigate(target);
    else { resetDeck(); render(); }
  });
  countSel.addEventListener('change', () => { fcCustom.value = ''; resetDeck(); render(); });
  fcCustom.addEventListener('input', () => { resetDeck(); render(); });
  unknownOnly.addEventListener('change', () => { resetDeck(); render(); });
  dueOnly.addEventListener('change', () => { resetDeck(); render(); });
  qs<HTMLButtonElement>(page, '#fc-shuffle').addEventListener('click', () => {
    resetDeck();
    render();
  });

  resetDeck();
  render();
  frag.appendChild(page);
  return frag;
}

// ---------- Conspect (study guide from sources) ----------

function conspectPage(sectionKey: string) {
  const frag = document.createDocumentFragment();
  const page = html(`
    <section class="page">
      <div class="page-head">
        <div><h2 class="section-title">Конспекты по источникам</h2><p class="page-sub">Сводка по лекциям, разделам 1–3 и учебнику — для глубокого изучения</p></div>
        <div class="page-actions">
          <a class="btn btn-outline" data-go="/sections">${icon('sections', 16)} Разделы</a>
          <button type="button" class="btn btn-outline" id="btn-print">${icon('printer', 16)} Печать</button>
        </div>
      </div>
      <div class="filter-bar">
        <select id="cp-section" aria-label="Раздел">${sectionOptions(sectionKey)}</select>
      </div>
      <div id="cp-area"></div>
    </section>
  `);
  const area = qs(page, '#cp-area');
  const sectionSel = qs<HTMLSelectElement>(page, '#cp-section');

  function render() {
    const list = sectionSel.value === 'all' || sectionSel.value === '' ? SECTIONS : SECTIONS.filter(s => s.key === sectionSel.value);
    area.innerHTML = '';
    if (!list.length) { area.appendChild(html('<div class="empty">Нет данных</div>')); return; }
    list.forEach((s, i) => {
      const data = CONSPEKT[s.key];
      const extra = CONSPEKT_EXTRA[s.key];
      const blocks = [...(data?.blocks ?? []), ...(extra?.blocks ?? [])];
      const block = html(`
        <article class="card-panel conspect-block">
          <div class="conspect-head">
            <span class="section-num">${String(i + 1).padStart(2, '0')}</span>
            <div><h3 class="section-card-title">${esc(s.title)}</h3><p class="section-card-meta">${esc(s.subtitle)}</p></div>
          </div>
          ${blocks.length ? blocks.map(b => `
            <div class="conspect-item">
              <h4>${esc(b.h)}</h4>
              <p>${esc(b.p)}</p>
            </div>
          `).join('') : `<p class="muted">Конспект не добавлен для этого раздела.</p>`}
          <div class="card-sources">
            <h4>Источники</h4>
            <ul class="sources-list">
              ${s.sources.map(src => `<li><span class="source-title">${icon('book', 15)} ${esc(src.title)}</span></li>`).join('')}
            </ul>
          </div>
        </article>
      `);
      area.appendChild(block);
    });
  }

  sectionSel.addEventListener('change', () => {
    const target = sectionSel.value === '' || sectionSel.value === 'all' ? '/conspect' : `/conspect/${sectionSel.value}`;
    if (target !== location.hash.slice(1)) navigate(target);
    else render();
  });

  qs<HTMLButtonElement>(page, '#btn-print').addEventListener('click', () => window.print());

  render();
  frag.appendChild(page);
  return frag;
}

// ---------- Shpargalka (tables of dates/terms/names) ----------

interface ShpRow { term: string; value: string; }
interface ShpSec { key: string; title: string; dates: ShpRow[]; terms: ShpRow[]; people?: ShpRow[]; }
const SHPARGALKA: ShpSec[] = [
  { key: 's1', title: 'Древняя Русь', dates: [
    { term: '980', value: 'Владимир становится князем' }, { term: '988', value: 'Крещение Руси' }, { term: '1054', value: 'смерть Ярослава; раздробленность' }, ],
    terms: [ { term: 'Князь', value: 'верховная власть' }, { term: 'Дружина', value: 'воинское сопротивление/совет' }, { term: 'Вече', value: 'городское собрание' }, { term: 'Русская Правда', value: 'первый свод законов' } ],
  },
  { key: 's2', title: 'ВКЛ', dates: [
    { term: '1253', value: 'коронация Миндовга' }, { term: '1307', value: 'присоединение Полоцка' }, { term: '1362', value: 'битва на Синих Водах (Киев)' }, { term: '1385', value: 'Кревская уния' }, { term: '1569', value: 'Люблинская уния' }, ],
    terms: [ { term: 'Магдебурга', value: 'городское право' }, { term: 'Древнебелорусский язык', value: 'государственный язык ВКЛ' }, { term: 'Шляхта', value: 'поместное сословие' } ],
  },
  { key: 's3', title: 'Речь Посполитая', dates: [
    { term: '1596', value: 'Брестская уния' }, { term: '1772/1793/1795', value: 'разделы Речи Посполитой' }, ],
    terms: [ { term: 'Полонизация', value: 'навязывание польского языка/культуры' }, { term: 'Liberum veto', value: 'право отмены сеймского решения' }, { term: 'Униатство', value: 'признание Рима, свой обряд' } ],
  },
  { key: 's4', title: 'Российская империя', dates: [
    { term: '1830–1831', value: 'ноябрьское восстание' }, { term: '1861', value: 'отмена крепостного права' }, { term: '1863–1864', value: 'январское восстание' }, ],
    terms: [ { term: 'Казённая ведомость', value: 'реестр крестьян/повинностей' }, { term: 'Западнорусизм', value: 'трактовка как части русского народа' }, { term: 'Краеведение', value: 'изучение своей истории/культуры' } ],
  },
  { key: 's5', title: '1917–1941', dates: [
    { term: '1917.12', value: 'Всебелорусский съезд' }, { term: '1918.03.25', value: 'провозглашение БНР' }, { term: '1919.01.01', value: 'провозглашение СССРБ' }, { term: '1921.03.18', value: 'Рижский мир' }, { term: '1922.12.30', value: 'образование СССР' }, { term: '1939.09.17', value: 'присоединение Западной Белоруссии' }, ],
    terms: [ { term: 'Белнацком', value: 'Белорусский национальный комитет' }, { term: 'БССР/СССРБ', value: 'советская республика' }, { term: 'Белорусизация', value: 'национально-государственная политика' } ],
  },
  { key: 's6', title: 'Великая Отечественная война', dates: [
    { term: '1941.06.22', value: 'нападение Германии; Брестская крепость' }, { term: '1944.06.23–08.29', value: 'операция «Багратион»' }, { term: '1944.07.03', value: 'освобождение Минска' }, ],
    terms: [ { term: 'Геноцид/Холокост', value: 'уничтожение населения' }, { term: 'Партизанское движение', value: 'сопротивление в тылу' }, { term: 'Генкомиссариат Белоруссия', value: 'оккупационная администрация' } ],
  },
  { key: 's7', title: 'БССР 1945–1991', dates: [
    { term: '1945', value: 'БССР — учредительница ООН' }, { term: '1986.04.26', value: 'Чернобыльская авария' }, { term: '1989', value: 'начало перестройки/активизация' }, ],
    terms: [ { term: 'Специализация', value: 'фокус на отраслях' }, { term: 'Стагнация', value: 'замедление роста' }, { term: 'Перестройка', value: 'гласность/демократизация' } ],
  },
  { key: 's8', title: 'Распад СССР/Независимость', dates: [
    { term: '1990.07.27', value: 'Декларация о суверенитете БССР' }, { term: '1991.12.08', value: 'Беловежские соглашения' }, { term: '1994.03.15', value: 'Конституция РБ' }, { term: '1994', value: 'первые президентские выборы' }, ],
    terms: [ { term: 'Независимость', value: 'с 1991' }, { term: 'Республика Беларусь', value: 'официальное название' }, { term: 'Референдумы', value: '1995/1996/2004/2022' } ],
  },
  { key: 's9', title: 'Государственное устройство', dates: [
    { term: '1994.03.15', value: 'Конституция' }, { term: '1994', value: 'выборы Президента' }, { term: '2022', value: 'изменения Конституции/ВНС' }, ],
    terms: [ { term: 'Президент', value: 'глава государства/гарант' }, { term: 'Национальное собрание', value: 'двухпалатный парламент' }, { term: 'Совет Министров', value: 'Правительство' }, { term: 'ВНС', value: 'Всебелорусское народное собрание' } ],
  },
  { key: 's10', title: 'Народы/символы', dates: [
    { term: '1995', value: 'флаг/герб на референдуме' }, { term: '2-е воскресенье мая', value: 'День флага/герба/гимна' }, { term: '03.07', value: 'День Независимости' }, { term: '09.05', value: 'День Победы' }, ],
    terms: [ { term: 'Белорусский/русский язык', value: 'государственные языки' }, { term: 'Билингвизм', value: 'два языка' }, { term: 'Погоня/бело-красный', value: 'историческая символика' } ],
  },
  { key: 's11', title: 'Экономика/внешняя политика', dates: [
    { term: '1999', value: 'Союзное государство с РФ' }, { term: 'с 1991', value: 'многовекторная политика' }, ],
    terms: [ { term: 'Союзное государство', value: 'интеграция РФ/РБ' }, { term: 'Многовекторность', value: 'баланс с регионами' }, { term: 'ЕАЭС/ОДКБ/СНГ', value: 'интеграционные структуры' } ],
  },
];

function shpargalkaPage(sectionKey: string) {
  const frag = document.createDocumentFragment();
  const page = html(`
    <section class="page">
      <div class="page-head">
        <div><h2 class="section-title">Шпаргалка</h2><p class="page-sub">Ключевые даты и термины по разделам (по лекциям/учебнику)</p></div>
        <div class="page-actions"><a class="btn btn-outline" data-go="/conspect">${icon('book', 16)} Конспект</a><button type="button" class="btn btn-outline" id="btn-print">${icon('printer', 16)} Печать</button></div>
      </div>
      <div class="filter-bar">
        <select id="sp-section" aria-label="Раздел">${sectionOptions(sectionKey)}</select>
      </div>
      <div id="sp-area"></div>
    </section>
  `);
  const area = qs(page, '#sp-area');
  const sectionSel = qs<HTMLSelectElement>(page, '#sp-section');

  function render() {
    const list = sectionSel.value === 'all' || sectionSel.value === '' ? SHPARGALKA : SHPARGALKA.filter(s => s.key === sectionSel.value);
    area.innerHTML = '';
    list.forEach(s => {
      const extras = EXTRA_QUESTIONS.filter(q => q.sectionKey === s.key);
      const datesHtml = s.dates.map(d => '<li><strong>' + esc(d.term) + '</strong> — ' + esc(d.value) + '</li>').join('');
      const termsHtml = s.terms.map(t => '<li><strong>' + esc(t.term) + '</strong> — ' + esc(t.value) + '</li>').join('');
      let peopleHtml = '';
      if (s.people && s.people.length) {
        peopleHtml = '<div><h4>Лица и места</h4><ul class="shp-list">' +
          s.people.map(p => '<li><strong>' + esc(p.term) + '</strong> — ' + esc(p.value) + '</li>').join('') +
          '</ul></div>';
      }
      let extrasHtml = '';
      if (extras.length) {
        extrasHtml = '<div class="shp-extras"><h4>Углублённое изучение (дополнительные вопросы)</h4><ul class="shp-list">' +
          extras.map(q => '<li><strong>Вопрос №' + q.id + '.</strong> ' + esc(q.question) + ' <span class="muted">— ' + esc(q.short) + '</span></li>').join('') +
          '</ul></div>';
      }
      const block = html(`
        <article class="card-panel shp-block">
          <h3 class="section-card-title">${esc(s.title)}</h3>
          <div class="shp-columns">
            <div>
              <h4>Даты</h4>
              <ul class="shp-list">${datesHtml}</ul>
            </div>
            <div>
              <h4>Термины</h4>
              <ul class="shp-list">${termsHtml}</ul>
            </div>
            ${peopleHtml}
          </div>
          ${extrasHtml}
        </article>
      `);
      area.appendChild(block);
    });
  }

  sectionSel.addEventListener('change', () => {
    const target = sectionSel.value === '' || sectionSel.value === 'all' ? '/shpargalka' : `/shpargalka/${sectionSel.value}`;
    if (target !== location.hash.slice(1)) navigate(target);
    else render();
  });

  qs<HTMLButtonElement>(page, '#btn-print').addEventListener('click', () => window.print());

  render();
  frag.appendChild(page);
  return frag;
}

// ---------- Settings ----------

function settingsPage() {
  const frag = document.createDocumentFragment();
  const s = store.getSettings();
  const page = html(`
    <section class="page">
      <div class="page-head">
        <div><h2 class="section-title">Настройки</h2><p class="page-sub">Тема, компактный вид, масштаб текста и автоповтор ошибок</p></div>
        <a class="btn btn-outline" data-go="/">${icon('left', 16)} На главную</a>
      </div>
      <div class="card-panel settings-panel">
        <div class="setting-row">
          <div><h3>Тема</h3><p class="muted">Системная / светлая / тёмная</p></div>
          <select id="set-theme">
            <option value="system" ${s.themeMode === 'system' ? 'selected' : ''}>Системная</option>
            <option value="light" ${s.themeMode === 'light' ? 'selected' : ''}>Светлая</option>
            <option value="dark" ${s.themeMode === 'dark' ? 'selected' : ''}>Тёмная</option>
          </select>
        </div>
        <label class="check-row"><input type="checkbox" id="set-compact" ${s.compact ? 'checked' : ''} /> Компактный вид (плотнее)</label>
        <div class="setting-row">
          <div><h3>Масштаб текста контента</h3><p class="muted">Меняет только содержимое, не шапку</p></div>
          <div class="scale-controls">
            <button type="button" class="btn btn-outline" id="set-scale-down">А−</button>
            <span id="set-scale-val">${s.scale}%</span>
            <button type="button" class="btn btn-outline" id="set-scale-up">А+</button>
          </div>
        </div>
        <label class="check-row"><input type="checkbox" id="set-automistakes" ${s.autoMistakes ? 'checked' : ''} /> Автоповтор ошибок (тест/карточки)</label>
      </div>

      <div class="card-panel settings-panel" style="margin-top:18px">
        <div class="setting-row">
          <div><h3>Горячие клавиши</h3><p class="muted">Работают на всех страницах. Выберите клавиши и включите/выключите.</p></div>
          <label class="check-row"><input type="checkbox" id="set-hk-enabled" ${s.hotkeys.enabled ? 'checked' : ''} /> Включить</label>
        </div>
        <div class="hk-grid">
          <label class="check-row">Развернуть/перевернуть (<input type="text" id="hk-flip" class="hk-key" value="${esc(s.hotkeys.flip)}" maxlength="12" readonly data-hotkey="flip" />)</label>
          <label class="check-row">Назад (<input type="text" id="hk-back" class="hk-key" value="${esc(s.hotkeys.back)}" maxlength="12" readonly data-hotkey="back" />)</label>
          <label class="check-row">Далее (<input type="text" id="hk-next" class="hk-key" value="${esc(s.hotkeys.next)}" maxlength="12" readonly data-hotkey="next" />)</label>
          <label class="check-row">Предыдущий (<input type="text" id="hk-prev" class="hk-key" value="${esc(s.hotkeys.prev)}" maxlength="12" readonly data-hotkey="prev" />)</label>
          <label class="check-row">Оценки 1/2/3 (<input type="checkbox" id="hk-rates" ${s.hotkeys.rates ? 'checked' : ''} />)</label>
        </div>
        <p class="muted hk-hint">Нажмите на поле и затем клавишу — она сохранится сразу.</p>
        <div class="hk-legend" id="hk-legend"></div>
        <div class="reset-actions">
          <button type="button" class="btn btn-ghost" id="hk-reset">${icon('reset', 15)} Сбросить горячие клавиши</button>
        </div>
      </div>
    </section>
  `);

  const hkEnabled = qs<HTMLInputElement>(page, '#set-hk-enabled');
  function renderLegend() {
    const legend = qs<HTMLDivElement>(page, '#hk-legend');
    if (!legend) return;
    const hk = store.getSettings().hotkeys;
    const rows: [string, string][] = [
      ['Развернуть ответ / перевернуть карточку', hk.flip],
      ['Назад', hk.back],
      ['Далее (карточки/вопрос/тест)', hk.next],
      ['Предыдущий (карточки/вопрос/тест)', hk.prev],
      ['Оценки 1/2/3 (карточки/тест)', hk.rates ? 'вкл' : 'выкл'],
    ];
    legend.innerHTML = rows.map(([label, key]) => `<div class="hk-row"><span>${esc(label)}</span><kbd>${esc(key)}</kbd></div>`).join('');
  }

  hkEnabled.addEventListener('change', () => {
    store.updateSettings({ hotkeys: { ...store.getSettings().hotkeys, enabled: hkEnabled.checked } });
  });

  // Key-capture: press a key while a hotkey field is focused to set it immediately.
  page.querySelectorAll<HTMLInputElement>('input[data-hotkey]').forEach(el => {
    el.addEventListener('keydown', (e) => {
      if (e.key === 'Tab') return;
      if (e.key === 'Escape') { e.preventDefault(); el.blur(); return; }
      e.preventDefault();
      e.stopPropagation();
      if (e.repeat || e.key === 'Control' || e.key === 'Shift' || e.key === 'Alt' || e.key === 'Meta') return;
      const key = normalizeHotkey(e.key);
      const field = el.dataset.hotkey as keyof Hotkeys;
      store.updateSettings({ hotkeys: { ...store.getSettings().hotkeys, [field]: key } });
      el.value = key;
      renderLegend();
    });
  });
  renderLegend();

  const hkRates = qs<HTMLInputElement>(page, '#hk-rates');
  hkRates.addEventListener('change', () => {
    store.updateSettings({ hotkeys: { ...store.getSettings().hotkeys, rates: hkRates.checked } });
    renderLegend();
  });
  qs<HTMLButtonElement>(page, '#hk-reset').addEventListener('click', () => {
    store.updateSettings({ hotkeys: { ...DEFAULT_HOTKEYS } });
    const hk = store.getSettings().hotkeys;
    page.querySelectorAll<HTMLInputElement>('input[data-hotkey]').forEach(el => {
      const field = el.dataset.hotkey as keyof Hotkeys;
      const value = hk[field];
      if (typeof value === 'string') el.value = value;
    });
    hkEnabled.checked = hk.enabled;
    hkRates.checked = hk.rates;
    renderLegend();
  });

  const themeSel = qs<HTMLSelectElement>(page, '#set-theme');
  themeSel.addEventListener('change', () => {
    store.updateSettings({ themeMode: themeSel.value as 'system' | 'light' | 'dark' });
  });
  qs<HTMLInputElement>(page, '#set-compact').addEventListener('change', (e) => {
    store.updateSettings({ compact: (e.target as HTMLInputElement).checked });
  });
  qs<HTMLInputElement>(page, '#set-automistakes').addEventListener('change', (e) => {
    store.updateSettings({ autoMistakes: (e.target as HTMLInputElement).checked });
  });

  const scaleVal = qs<HTMLSpanElement>(page, '#set-scale-val');
  const scaleDown = qs<HTMLButtonElement>(page, '#set-scale-down');
  const scaleUp = qs<HTMLButtonElement>(page, '#set-scale-up');
  const syncScaleControls = () => {
    const scale = store.getSettings().scale;
    scaleVal.textContent = `${scale}%`;
    scaleDown.disabled = scale <= 80;
    scaleUp.disabled = scale >= 150;
  };
  const applyScale = (delta: number) => {
    const next = Math.min(150, Math.max(80, store.getSettings().scale + delta));
    if (next !== store.getSettings().scale) store.updateSettings({ scale: next });
    syncScaleControls();
  };
  scaleDown.addEventListener('click', () => applyScale(-10));
  scaleUp.addEventListener('click', () => applyScale(10));
  syncScaleControls();

  frag.appendChild(page);
  return frag;
}

// ---------- Bookmarks ----------

function bookmarksPage() {
  const frag = document.createDocumentFragment();
  const page = html(`
    <section class="page">
      <div class="page-head">
        <div><h2 class="section-title">Закладки</h2><p class="page-sub">Вопросы, которые вы отмечали</p></div>
        <a class="btn btn-outline" data-go="/">${icon('left', 16)} На главную</a>
      </div>
      <div class="question-list" id="bm-list"></div>
    </section>
  `);
  const list = qs(page, '#bm-list');
  const bookmarked = ALL_Q.filter(q => store.isBookmarked(q.id));

  if (!bookmarked.length) {
    list.appendChild(html('<div class="empty">Закладок пока нет. Отмечайте вопросы кнопкой «В закладки» на карточке.</div>'));
  } else {
    bookmarked.forEach(q => {
      const status = store.getStatus(q.id);
      const row = html(`
        <article class="question-row">
          <span class="row-num">${q.id}</span>
          <div class="row-main">
            <a class="row-text" href="#/question/${q.id}" data-go="/question/${q.id}">${esc(q.question)}</a>
            <span class="row-meta">${esc(q.section)} · ${esc(q.lecture)}</span>
          </div>
          <button type="button" class="badge ${STATUS_CLASS[status]}" data-toggle="${q.id}" title="Нажмите, чтобы переключить статус">${STATUS_LABEL[status]}</button>
        </article>
      `);
      qs<HTMLButtonElement>(row, '[data-toggle]').addEventListener('click', (e) => {
        e.stopPropagation();
        store.setStatus(q.id, status === 'known' ? 'unknown' : 'known');
        renderView(bookmarksPage());
      });
      row.addEventListener('click', (e) => {
        if ((e.target as Element).closest('a, button')) return;
        navigate(`/question/${q.id}`);
      });
      list.appendChild(row);
    });
  }
  frag.appendChild(page);
  return frag;
}

// ---------- Glossary (searchable key terms) ----------

function glossaryPage() {
  const frag = document.createDocumentFragment();
  const page = html(`
    <section class="page">
      <div class="page-head">
        <div><h2 class="section-title">Словарь</h2><p class="page-sub">Ключевые термины и даты из вопросов — клик по вопросу откроет его</p></div>
        <a class="btn btn-outline" data-go="/">${icon('left', 16)} На главную</a>
      </div>
      <div class="filter-bar">
        <label class="search-box">${icon('search', 17)}<input type="search" id="glossary-q" placeholder="Поиск термина или определения…" autocomplete="off" aria-label="Поиск по словарю" /></label>
        <span class="page-meta" id="glossary-count"></span>
      </div>
      <div class="glossary-list" id="glossary-area"></div>
    </section>
  `);
  const input = qs<HTMLInputElement>(page, '#glossary-q');
  const area = qs(page, '#glossary-area');
  const count = qs<HTMLSpanElement>(page, '#glossary-count');
  // Order all questions by section (s1..s11) then id so glossary numbering follows sections.
  const sectionOrder = new Map(SECTIONS.map((s, i) => [s.key, i]));
  const ordered = [...QUESTIONS, ...EXTRA_QUESTIONS].sort((a, b) => {
    const sa = sectionOrder.get(a.sectionKey) ?? 99;
    const sb = sectionOrder.get(b.sectionKey) ?? 99;
    return sa - sb || a.id - b.id;
  });
  const terms = buildGlossary(ordered);

  function render() {
    const list = searchGlossary(terms, input.value);
    if (count) count.textContent = `${list.length} ${pluralRu(list.length, 'термин', 'термина', 'терминов')}`;
    area.innerHTML = '';
    if (!list.length) {
      area.appendChild(html('<div class="empty">Ничего не найдено. Попробуйте другой термин.</div>'));
      return;
    }
    const frag = document.createDocumentFragment();
    list.forEach(e => {
      const item = html(`
        <article class="glossary-item">
          <span class="glossary-num">№${e.num}</span>
          <div class="glossary-body">
            <h3 class="glossary-term">${esc(e.term)}</h3>
            <p class="glossary-def">${esc(e.definition)}</p>
            <div class="glossary-links">
              ${e.questionIds.slice(0, 3).map(id => `<a class="btn btn-ghost" data-go="/question/${id}">№${id}</a>`).join('')}
            </div>
          </div>
        </article>
      `);
      frag.appendChild(item);
    });
    area.appendChild(frag);
    syncGoHrefs(area);
  }

  input.addEventListener('input', render);
  render();
  frag.appendChild(page);
  return frag;
}

// ---------- Timeline (interactive milestones) ----------

function timelinePage() {
  const frag = document.createDocumentFragment();
  const page = html(`
    <section class="page">
      <div class="page-head">
        <div><h2 class="section-title">Хронология</h2><p class="page-sub">Ключевые вехи белорусской государственности — выберите событие</p></div>
        <a class="btn btn-outline" data-go="/">${icon('left', 16)} На главную</a>
      </div>
      <ol class="timeline" id="timeline"></ol>
    </section>
  `);
  const list = qs(page, '#timeline');
  const frag2 = document.createDocumentFragment();
  TIMELINE.forEach((ev, i) => {
    const li = html('<li class="tl-event"></li>');
    const isLink = ev.questionId != null;
    const inner = html(`
      <span class="tl-year">${esc(ev.year)}</span>
      <div class="tl-body">
        <h3 class="tl-title">${esc(ev.title)}</h3>
        <p class="tl-text">${esc(ev.text)}</p>
        ${isLink ? `<a class="btn btn-outline tl-link" data-go="/question/${ev.questionId}">${icon('right', 14)} Вопрос №${ev.questionId}</a>` : (ev.sectionKey ? `<a class="btn btn-outline tl-link" data-go="/questions/${ev.sectionKey}">Раздел</a>` : '')}
      </div>
    `);
    li.appendChild(inner);
    frag2.appendChild(li);
    void i;
  });
  list.appendChild(frag2);
  frag.appendChild(page);
  return frag;
}

// ---------- Sources (library of uploaded materials) ----------

const BASE = import.meta.env.BASE_URL;
const sourcePdfUrl = (id: string) => `${BASE}sources/pdf/${id}.pdf`;
const sourceWordUrl = (id: string) => `${BASE}sources/word/${id}.docx`;

function fmtSize(bytes: number): string {
  if (bytes >= 1048576) return `${(bytes / 1048576).toFixed(1)} МБ`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} КБ`;
  return `${bytes} Б`;
}

function kindLabel(kind: string): string {
  return ({ ppt: 'PowerPoint', pptx: 'PowerPoint', docx: 'Word', pdf: 'PDF' } as Record<string, string>)[kind] ?? kind;
}

let pdfReturnFocus: HTMLElement | null = null;

function closePdfViewer(): void {
  const modal = appRoot.querySelector<HTMLDivElement>('#pdf-modal');
  if (!modal || modal.hidden) return;
  modal.hidden = true;
  const frame = modal.querySelector<HTMLIFrameElement>('#pdf-frame');
  if (frame) frame.src = 'about:blank';
  if (!appRoot.querySelector('#export-modal')) document.body.style.overflow = '';
  const target = pdfReturnFocus;
  pdfReturnFocus = null;
  if (target && target.isConnected) target.focus();
}

function sourcesPage() {
  const frag = document.createDocumentFragment();
  const page = html(`
    <section class="page">
      <div class="page-head">
        <div><h2 class="section-title">Источники</h2><p class="page-sub">Исходный материал лекций и разделов: просмотр (PDF) и скачивание (PDF/Word)</p></div>
        <a class="btn btn-outline" data-go="/">${icon('left', 16)} На главную</a>
      </div>
      <div class="sources-toolbar">
        <span class="muted small">Всего материалов: ${SOURCES.length}</span>
        <span class="muted small">PDF — для просмотра и скачивания · Word — для редактирования (создан из PPT/DOCX)</span>
      </div>
      <div class="sources-grid" id="sources-grid"></div>
    </section>
  `);

  const grid = qs(page, '#sources-grid');
  const frag2 = document.createDocumentFragment();

  SOURCES.forEach((s) => {
    const card = html(`
      <article class="source-card">
        <div class="source-card-head">
          <span class="source-kind">${esc(kindLabel(s.kind))}</span>
          <span class="source-num">№${s.id}</span>
        </div>
        <h3 class="source-title" title="${esc(s.title)}">${esc(s.title)}</h3>
        <div class="source-actions">
          ${s.hasPdf ? `<button type="button" class="btn btn-primary btn-sm" data-view-pdf="${s.id}">${icon('book', 15)} Прочитать (PDF)</button>` : ''}
          ${s.hasWord ? `<a class="btn btn-outline btn-sm" href="${sourceWordUrl(s.id)}" download="${esc(s.title.replace(/\.(pptx?|docx)$/, '.docx'))}">${icon('download', 15)} Word (.docx)</a>` : ''}
          ${s.hasPdf ? `<a class="btn btn-ghost btn-sm" href="${sourcePdfUrl(s.id)}" download>${icon('download', 15)} PDF</a>` : ''}
        </div>
        <div class="source-meta">
          ${s.hasPdf ? `<span class="muted small">PDF: ${fmtSize(s.pdfSize)}</span>` : ''}
          ${s.hasWord ? `<span class="muted small">Word: ${fmtSize(s.wordSize)}</span>` : ''}
        </div>
      </article>
    `);
    frag2.appendChild(card);
  });
  grid.appendChild(frag2);

  // PDF viewer modal (create once; non-throwing lookup so first render is safe)
  const modal = appRoot.querySelector<HTMLDivElement>('#pdf-modal')
    ?? (() => {
      const m = html<HTMLDivElement>(`
      <div class="pdf-modal" id="pdf-modal" hidden>
        <div class="pdf-modal-backdrop" data-close-pdf></div>
        <div class="pdf-modal-inner" role="dialog" aria-modal="true" aria-label="Просмотр PDF">
          <div class="pdf-modal-head">
            <span class="pdf-modal-title" id="pdf-modal-title"></span>
            <button type="button" class="icon-btn" id="pdf-modal-close" aria-label="Закрыть">${icon('close', 20)}</button>
          </div>
          <div class="pdf-modal-body"><iframe id="pdf-frame" title="Просмотр PDF" allow="fullscreen"></iframe></div>
          <div class="pdf-modal-foot">
            <a class="btn btn-primary btn-sm" id="pdf-modal-download" download>${icon('download', 15)} Скачать PDF</a>
          </div>
        </div>
      </div>
    `);
      appRoot.appendChild(m);
      return m;
    })();

  const frame = qs<HTMLIFrameElement>(modal, '#pdf-frame');
  const titleEl = qs<HTMLSpanElement>(modal, '#pdf-modal-title');
  const downloadLink = qs<HTMLAnchorElement>(modal, '#pdf-modal-download');

  function openPdf(id: string) {
    const s = SOURCES.find(x => x.id === id);
    if (!s || !s.hasPdf) return;
    pdfReturnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    titleEl.textContent = s.title;
    frame.src = sourcePdfUrl(id);
    downloadLink.href = sourcePdfUrl(id);
    downloadLink.download = s.title.replace(/\.(pptx?|docx)$/, '.pdf');
    modal.hidden = false;
    document.body.style.overflow = 'hidden';
    modal.querySelector<HTMLButtonElement>('#pdf-modal-close')?.focus();
  }
  qsa<HTMLElement>(grid, '[data-view-pdf]').forEach(el => {
    el.addEventListener('click', (e) => { e.preventDefault(); openPdf(el.dataset.viewPdf!); });
  });
  if (modal.dataset.wired !== '1') {
    modal.dataset.wired = '1';
    qs<HTMLButtonElement>(modal, '#pdf-modal-close').addEventListener('click', closePdfViewer);
    modal.addEventListener('click', (e) => {
      if ((e.target as Element).closest('[data-close-pdf]') || e.target === modal) closePdfViewer();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !modal.hidden) {
        e.preventDefault();
        e.stopPropagation();
        closePdfViewer();
      }
    });
  }

  frag.appendChild(page);
  return frag;
}

// ---------- Export dialog (download all questions & answers) ----------

function pluralRu(n: number, one: string, few: string, many: string): string {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
  return many;
}

function downloadBlob(filename: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function openExportDialog(defaultSectionKey = 'all') {
  appRoot.querySelector('#export-modal')?.remove();

  const initialSection = defaultSectionKey !== 'all' && SECTIONS.some(s => s.key === defaultSectionKey)
    ? defaultSectionKey
    : 'all';
  const returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;

  const sectionOpts = [
    `<option value="all" ${initialSection === 'all' ? 'selected' : ''}>Все разделы (${ALL_Q.length} вопр.)</option>`,
    ...SECTIONS.map(s => {
      const count = ALL_Q.filter(q => q.sectionKey === s.key).length;
      return `<option value="${s.key}" ${initialSection === s.key ? 'selected' : ''}>${esc(s.title)} (${count})</option>`;
    }),
  ].join('');

  const modal = html<HTMLDivElement>(`
    <div class="pdf-modal export-modal" id="export-modal">
      <div class="pdf-modal-backdrop" data-close-export></div>
      <div class="pdf-modal-inner export-modal-inner" role="dialog" aria-modal="true" aria-labelledby="export-title">
        <div class="pdf-modal-head">
          <span class="pdf-modal-title" id="export-title">Скачать вопросы и ответы</span>
          <button type="button" class="icon-btn" id="export-close" aria-label="Закрыть">${icon('close', 20)}</button>
        </div>
        <div class="export-body">
          <p class="muted export-lead">Готовый документ со всеми вопросами и ответами: можно читать офлайн, печатать или редактировать.</p>
          <div class="export-grid">
            <label class="export-field">
              <span>Формат файла</span>
              <select id="export-format">
                <option value="docx">Word (.docx) — редактировать и печатать</option>
                <option value="markdown">Markdown (.md) — заметки</option>
                <option value="html">HTML (.html) — открыть в браузере</option>
              </select>
            </label>
            <label class="export-field">
              <span>Раздел</span>
              <select id="export-section">${sectionOpts}</select>
            </label>
          </div>
          <div class="export-field">
            <span>Что включить</span>
            <div class="export-checks">
              <label class="check-row"><input type="checkbox" id="export-extras" checked /> Углублённые вопросы (101–122)</label>
              <label class="check-row"><input type="checkbox" id="export-short" checked /> Краткие ответы</label>
              <label class="check-row"><input type="checkbox" id="export-answer" checked /> Развёрнутые ответы</label>
              <label class="check-row"><input type="checkbox" id="export-detail" checked /> Пояснения по источникам</label>
              <label class="check-row"><input type="checkbox" id="export-facts" checked /> Ключевые даты и термины</label>
              <label class="check-row"><input type="checkbox" id="export-sources" checked /> Список источников</label>
            </div>
          </div>
        </div>
        <div class="pdf-modal-foot export-foot">
          <span class="muted small export-summary" id="export-summary"></span>
          <div class="export-foot-actions">
            <button type="button" class="btn btn-ghost" id="export-print">${icon('printer', 15)} Печать / PDF</button>
            <button type="button" class="btn btn-outline" id="export-cancel">Отмена</button>
            <button type="button" class="btn btn-primary" id="export-download">${icon('download', 15)} Скачать</button>
          </div>
        </div>
      </div>
    </div>
  `);

  const formatSel = qs<HTMLSelectElement>(modal, '#export-format');
  const sectionSel = qs<HTMLSelectElement>(modal, '#export-section');
  const extrasChk = qs<HTMLInputElement>(modal, '#export-extras');
  const summary = qs<HTMLSpanElement>(modal, '#export-summary');

  function collectOptions(): ExportOptions {
    return {
      includeShort: qs<HTMLInputElement>(modal, '#export-short').checked,
      includeAnswer: qs<HTMLInputElement>(modal, '#export-answer').checked,
      includeDetail: qs<HTMLInputElement>(modal, '#export-detail').checked,
      includeFacts: qs<HTMLInputElement>(modal, '#export-facts').checked,
      includeSources: qs<HTMLInputElement>(modal, '#export-sources').checked,
    };
  }

  function collectQuestions(): Question[] {
    const base = extrasChk.checked ? ALL_Q : QUESTIONS;
    return sectionSel.value === 'all' ? base : base.filter(q => q.sectionKey === sectionSel.value);
  }

  function exportInput() {
    return { questions: collectQuestions(), sections: SECTIONS, detail: DETAIL, options: collectOptions() };
  }

  const FORMAT_LABEL: Record<ExportFormat, string> = {
    docx: 'Word (.docx)',
    markdown: 'Markdown (.md)',
    html: 'HTML (.html)',
  };

  function refreshSectionOptions() {
    const source = extrasChk.checked ? ALL_Q : QUESTIONS;
    const current = sectionSel.value;
    for (const opt of Array.from(sectionSel.options)) {
      if (opt.value === 'all') {
        opt.textContent = `Все разделы (${source.length} вопр.)`;
        continue;
      }
      const sec = SECTIONS.find(s => s.key === opt.value);
      if (!sec) continue;
      opt.textContent = `${sec.title} (${source.filter(q => q.sectionKey === sec.key).length})`;
    }
    sectionSel.value = current;
  }

  function updateSummary() {
    refreshSectionOptions();
    const count = collectQuestions().length;
    summary.textContent = `${count} ${pluralRu(count, 'вопрос', 'вопроса', 'вопросов')} · ${FORMAT_LABEL[formatSel.value as ExportFormat]}`;
  }

  function close() {
    modal.remove();
    document.body.style.overflow = '';
    document.removeEventListener('keydown', onKey, true);
    window.removeEventListener('hashchange', close);
    if (returnFocus && returnFocus.isConnected) returnFocus.focus();
  }

  function onKey(e: KeyboardEvent) {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      close();
      return;
    }
    if (e.key === 'Tab') {
      const focusables = Array.from(
        modal.querySelectorAll<HTMLElement>('button:not([disabled]), select:not([disabled]), input:not([disabled]), a[href]'),
      ).filter(el => el.offsetParent !== null);
      if (!focusables.length) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      if (e.shiftKey && (active === first || !modal.contains(active))) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (active === last || !modal.contains(active))) {
        e.preventDefault();
        first.focus();
      }
    }
  }

  qs<HTMLButtonElement>(modal, '#export-download').addEventListener('click', () => {
    const input = exportInput();
    const count = input.questions.length;
    const baseName = sectionSel.value === 'all' ? 'OMA-voprosy-i-otvety' : `OMA-voprosy-${sectionSel.value}`;
    const format = formatSel.value as ExportFormat;
    let filename: string;
    if (format === 'docx') {
      filename = `${baseName}.docx`;
      const bytes = buildQuestionsDocx(input);
      downloadBlob(filename, new Blob([bytes as unknown as BlobPart], {
        type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      }));
    } else if (format === 'markdown') {
      filename = `${baseName}.md`;
      downloadBlob(filename, new Blob([buildQuestionsMarkdown(input)], { type: 'text/markdown;charset=utf-8' }));
    } else {
      filename = `${baseName}.html`;
      downloadBlob(filename, new Blob([buildQuestionsHtml(input)], { type: 'text/html;charset=utf-8' }));
    }
    showToast({
      kind: 'success',
      message: `Скачано: ${filename} (${count} ${pluralRu(count, 'вопрос', 'вопроса', 'вопросов')})`,
    });
    close();
  });

  qs<HTMLButtonElement>(modal, '#export-print').addEventListener('click', () => {
    const htmlDoc = buildQuestionsHtml(exportInput());
    const win = window.open('', '_blank');
    if (!win) {
      showToast({ kind: 'error', message: 'Браузер заблокировал новое окно — разрешите всплывающие окна' });
      return;
    }
    win.document.open();
    win.document.write(htmlDoc);
    win.document.close();
    win.focus();
    window.setTimeout(() => { try { win.print(); } catch { /* окно могло закрыться */ } }, 300);
    close();
  });

  qs<HTMLButtonElement>(modal, '#export-close').addEventListener('click', close);
  qs<HTMLButtonElement>(modal, '#export-cancel').addEventListener('click', close);
  modal.addEventListener('click', (e) => {
    if (e.target === modal || (e.target as Element).closest('[data-close-export]')) close();
  });
  modal.querySelectorAll('select, input[type="checkbox"]').forEach(el => el.addEventListener('change', updateSummary));

  document.body.style.overflow = 'hidden';
  document.addEventListener('keydown', onKey, true);
  window.addEventListener('hashchange', close);
  appRoot.appendChild(modal);
  updateSummary();
  formatSel.focus();
}

// ---------- Review (weak areas / spaced repetition) ----------

function reviewPage() {
  const frag = document.createDocumentFragment();
  const now = Date.now();
  const dueIds = store.dueQuestionIds(now);
  const weak = QUESTIONS.filter(q => store.getStatus(q.id) !== 'known');

  const page = html(`
    <section class="page">
      <div class="page-head">
        <div><h2 class="section-title">Повторение</h2><p class="page-sub">Вопросы к повторению: по расписанию (самопроизвольные интервалы) и невыученные</p></div>
        <a class="btn btn-outline" data-go="/">${icon('left', 16)} На главную</a>
      </div>

      <div class="review-grid">
        <section class="card-panel review-panel">
          <h3 class="review-h">К повторению по расписанию</h3>
          <p class="muted">Вопросы, которые по интервалам подлежат повторению (включая ещё не повторявшиеся).</p>
          <p class="review-count">${dueIds.length} из ${QUESTIONS.length}</p>
          <div class="review-actions">
            <button type="button" class="btn btn-primary" id="review-due" ${dueIds.length ? '' : 'disabled'}>${icon('flip', 16)} Тренировать (${dueIds.length})</button>
            <button type="button" class="btn btn-outline" id="review-due-list" ${dueIds.length ? '' : 'disabled'}>Списком</button>
          </div>
        </section>

        <section class="card-panel review-panel">
          <h3 class="review-h">Не выучено</h3>
          <p class="muted">Вопросы со статусом «Не изучено» или «В процессе».</p>
          <p class="review-count">${weak.length} из ${QUESTIONS.length}</p>
          <div class="review-actions">
            <button type="button" class="btn btn-primary" id="review-weak" ${weak.length ? '' : 'disabled'}>${icon('flip', 16)} Тренировать (${weak.length})</button>
            <button type="button" class="btn btn-outline" id="review-weak-list" ${weak.length ? '' : 'disabled'}>Списком</button>
          </div>
        </section>
      </div>

      <div class="review-detail" id="review-detail"></div>
    </section>
  `);

  const detail = qs<HTMLDivElement>(page, '#review-detail');

  function renderList(title: string, ids: number[]) {
    if (!ids.length) {
      detail.innerHTML = `<div class="empty">Нет вопросов для этого режима.</div>`;
      return;
    }
    const byId = new Map(QUESTIONS.map(q => [q.id, q]));
    const rows = ids.map(id => {
      const q = byId.get(id);
      if (!q) return '';
      return `<a class="wrong-item" data-go="/question/${id}"><span class="wrong-num">${q.id}</span><span>${esc(q.question)}</span></a>`;
    }).join('');
    detail.innerHTML = `<h3 class="review-h">${esc(title)} (${ids.length})</h3><div class="wrong-list">${rows}</div>`;
    syncGoHrefs(detail);
  }

  qs<HTMLButtonElement>(page, '#review-due').addEventListener('click', () => {
    if (!dueIds.length) return;
    startTest(0, false, dueIds);
  });
  qs<HTMLButtonElement>(page, '#review-due-list').addEventListener('click', () => {
    if (!dueIds.length) return;
    renderList('К повторению', dueIds);
    showToast({ kind: 'info', message: `Показаны ${dueIds.length} из ${dueIds.length}` });
  });
  qs<HTMLButtonElement>(page, '#review-weak').addEventListener('click', () => {
    if (!weak.length) return;
    startTest(0, false, weak.map(q => q.id));
  });
  qs<HTMLButtonElement>(page, '#review-weak-list').addEventListener('click', () => {
    if (!weak.length) return;
    renderList('Не выученные', weak.map(q => q.id));
    showToast({ kind: 'info', message: `Показано ${weak.length} из ${weak.length}` });
  });

  // Populate the detail area by default so the page is never empty.
  const today = Array.from(new Set([...dueIds, ...weak.map(q => q.id)]));
  renderList('Повторение сегодня (по расписанию и невыученное)', today);

  frag.appendChild(page);
  return frag;
}

// ---------- Self-test ----------

function testStartPage() {
  const { known, total, pct } = store.progress();
  const page = html(`
    <section class="page test-page">
      <div class="page-head">
        <div><h2 class="section-title">Самопроверка</h2><p class="page-sub">Случайные вопросы с оценкой «Знаю / Не знаю»</p></div>
        <a class="btn btn-outline" data-go="/">${icon('left', 16)} На главную</a>
      </div>
      <div class="card-panel test-start">
        <p>Выберите количество вопросов. В конце покажется балл и список ошибок, которые можно повторить отдельно. Ответы «Знаю» отмечаются как выученные, «Не знаю» — как «Не изучено».</p>
        <div class="test-start-progress">Текущий прогресс: <strong>${known} из ${total} (${pct}%)</strong></div>
        <label class="check-label"><input type="checkbox" id="test-unknown" /> Только невыученные / ошибки (не знаю или в процессе)</label>
        <label class="check-label"><input type="checkbox" id="test-due" /> Только к повторению (по интервалам)</label>
        <div class="test-row">
          <label class="check-label">Таймер на вопрос:
            <select id="test-timer">
              <option value="0">Без таймера</option>
              <option value="10">10 сек</option>
              <option value="30">30 сек</option>
              <option value="60">60 сек</option>
            </select>
          </label>
        </div>
        <div class="test-options">
          <button type="button" class="btn btn-primary btn-lg" data-count="10">10 вопросов</button>
          <button type="button" class="btn btn-primary btn-lg" data-count="20">20 вопросов</button>
          <button type="button" class="btn btn-outline btn-lg" data-count="0">Все вопросы (${total})</button>
        </div>
        <div class="test-row">
          <label class="check-label">Своё количество:
            <input type="number" id="test-custom" min="1" max="${total}" value="10" style="width:80px;padding:8px;border-radius:8px;border:1px solid var(--border);background:var(--surface-2);color:var(--ink)" />
            <button type="button" class="btn btn-outline" id="test-custom-start">Начать</button>
          </label>
        </div>
        <div class="test-options">
          <button type="button" class="btn btn-warn btn-lg" id="btn-blitz">${icon('clock', 16)} Блиц: 5 вопросов за 60 сек</button>
        </div>
      </div>
    </section>
  `);

  qsa<HTMLButtonElement>(page, '[data-count]').forEach(btn => {
    btn.addEventListener('click', () => {
      const count = Number(btn.dataset.count);
      const unknownOnly = qs<HTMLInputElement>(page, '#test-unknown')!.checked;
      const timer = Number(qs<HTMLSelectElement>(page, '#test-timer')!.value);
      const dueOnly = qs<HTMLInputElement>(page, '#test-due')!.checked;
      startTest(count, unknownOnly, undefined, timer, dueOnly);
    });
  });

  qs<HTMLButtonElement>(page, '#test-custom-start').addEventListener('click', () => {
    const custom = Math.max(1, Math.min(total, Number(qs<HTMLInputElement>(page, '#test-custom')!.value) || 10));
    const unknownOnly = qs<HTMLInputElement>(page, '#test-unknown')!.checked;
    const timer = Number(qs<HTMLSelectElement>(page, '#test-timer')!.value);
    const dueOnly = qs<HTMLInputElement>(page, '#test-due')!.checked;
    startTest(custom, unknownOnly, undefined, timer, dueOnly);
  });

  qs<HTMLButtonElement>(page, '#btn-blitz').addEventListener('click', () => startBlitz());

  return page;
}

function startTest(count: number, unknownOnly = false, ids?: number[], timerSec = 0, dueOnly = false) {
  let pool = ids
    ? ids.map(id => QUESTIONS.find(q => q.id === id)!).filter(Boolean)
    : QUESTIONS.slice();
  if (!ids) {
    if (dueOnly) pool = pool.filter(q => store.isReviewDue(q.id));
    if (unknownOnly) pool = pool.filter(q => store.getStatus(q.id) !== 'known');
  }
  // Дубликаты и недавние повторы исключаем, если есть альтернативы.
  const seen = new Set<number>();
  pool = pool.filter(q => { if (seen.has(q.id)) return false; seen.add(q.id); return true; });
  if (!ids) {
    const recent = new Set(lastTestIds);
    const limit = count === 0 ? pool.length : Math.min(count, pool.length);
    const rest = pool.filter(q => !recent.has(q.id));
    if (rest.length >= limit) pool = rest;
  }
  pool = shuffle(pool);
  if (!pool.length) {
    renderView(html(`
      <section class="page test-page">
        <div class="card-panel empty-card">
          <h3>Нет вопросов для теста</h3>
          <p class="muted">Снимите выбранные фильтры или сбросьте прогресс.</p>
          <a class="btn btn-primary" data-go="/test">Назад к настройкам</a>
        </div>
      </section>
    `));
    return;
  }
  const selected = count === 0 ? pool : pool.slice(0, count);
  lastTestIds = selected.map(q => q.id);

  // При включённом «Автоповторе ошибок» сессия может расти: вопрос вернётся в конец.
  const session = selected.slice();
  const repeated = new Set<number>();
  const answers: Record<number, 'yes' | 'no'> = {};
  let index = 0;
  let timeLeft = timerSec;
  let timerId: number | null = null;

  function clearTimer() {
    stopInterval(timerId);
    timerId = null;
  }

  function finish() {
    clearTimer();
    const unique = [...new Map(session.map(q => [q.id, q])).values()];
    showResult(unique, answers);
  }

  function answerCurrent(value: 'yes' | 'no') {
    clearTimer();
    const q = session[index];
    if (!q) return;
    answers[q.id] = value;
    if (value === 'no' && store.getSettings().autoMistakes && !repeated.has(q.id)) {
      repeated.add(q.id);
      session.push(q);
    }
    index++;
    if (index >= session.length) finish();
    else renderView(renderQuestion());
  }

  function tick() {
    timeLeft--;
    const el = document.getElementById('test-timer-display');
    if (el) el.textContent = String(Math.max(0, timeLeft));
    if (timeLeft <= 0) answerCurrent('no');
  }

  function renderQuestion() {
    clearTimer();
    if (timerSec > 0) {
      timeLeft = timerSec;
      timerId = startInterval(tick, 1000);
    }
    const q = session[index];
    const pct = Math.round((index / session.length) * 100);
    const page = html(`
      <section class="page test-page">
        <div class="sticky-qnav">
          <button type="button" class="btn btn-outline" id="test-prev-sticky" ${index === 0 ? 'disabled' : ''}>${icon('left', 16)} Предыдущий</button>
          <span class="page-meta">Вопрос ${index + 1} / ${session.length}</span>
          <button type="button" class="btn btn-outline" id="test-next-sticky" ${index >= session.length - 1 ? 'disabled' : ''}>Следующий ${icon('right', 16)}</button>
        </div>
        <div class="page-head">
          <span class="page-meta">Вопрос ${index + 1} из ${session.length} · ${esc(q.section)}</span>
          ${timerSec > 0 ? `<span class="page-meta" id="test-timer-display">${timeLeft} с</span>` : ''}
          <button type="button" class="btn btn-ghost" id="test-abort">Завершить</button>
        </div>
        <div class="progress-head"><span class="muted">Прогресс теста</span><strong>${pct}%</strong></div>
        <div class="progress-track"><div class="progress-fill" style="width:${pct}%"></div></div>
        <article class="card-panel test-question">
          <h2 class="card-question">${esc(q.question)}</h2>
          <div class="test-actions">
            <button type="button" class="btn btn-primary btn-lg" data-answer="yes">${icon('check', 18)} Знаю</button>
            <button type="button" class="btn btn-outline btn-lg" data-answer="no">Не знаю</button>
          </div>
          <div class="test-bottom">
            <button type="button" class="btn btn-ghost" id="test-prev" ${index === 0 ? 'disabled' : ''}>${icon('left', 16)} Предыдущий</button>
            <button type="button" class="btn btn-ghost" id="test-flip">${icon('flip', 16)} Перевернуть ответ (15 с)</button>
            <a class="btn btn-ghost" data-go="/question/${q.id}">Открыть ответ</a>
          </div>
        </article>
      </section>
    `);

    qsa<HTMLButtonElement>(page, '[data-answer]').forEach(btn => {
      btn.addEventListener('click', () => answerCurrent(btn.dataset.answer as 'yes' | 'no'));
    });
    qs<HTMLButtonElement>(page, '#test-prev').addEventListener('click', () => {
      if (index > 0) { clearTimer(); index--; renderView(renderQuestion()); }
    });
    const tprev = qs<HTMLButtonElement>(page, '#test-prev-sticky');
    tprev.addEventListener('click', () => { if (index > 0) { clearTimer(); index--; renderView(renderQuestion()); } });
    const tnext = qs<HTMLButtonElement>(page, '#test-next-sticky');
    tnext.addEventListener('click', () => {
      if (index < session.length - 1) { clearTimer(); index++; renderView(renderQuestion()); }
    });
    qs<HTMLButtonElement>(page, '#test-flip').addEventListener('click', () => {
      clearTimer();
      // Show short answer for ~15s, then auto-advance; current counts as unanswered.
      let remain = 15;
      const flipPage = html(`
        <section class="page test-page">
          <div class="page-head">
            <span class="page-meta">Ответ · вопрос ${index + 1} из ${session.length}</span>
            <span class="page-meta" id="flip-time">${remain} с</span>
          </div>
          <article class="card-panel test-question">
            <h2 class="card-question">${esc(q.question)}</h2>
            <div class="answer-block">
              <div class="answer-label">Краткий ответ</div>
              <p class="answer-short">${esc(q.short)}</p>
            </div>
            <div class="test-bottom">
              <span class="muted">Автопереход через 15 секунд…</span>
              <button type="button" class="btn btn-outline" id="flip-next">К следующему ${icon('right', 16)}</button>
            </div>
          </article>
        </section>
      `);
      renderView(flipPage);
      timerId = startInterval(() => {
        remain--;
        const t = document.getElementById('flip-time');
        if (t) t.textContent = String(Math.max(0, remain));
        if (remain <= 0) answerCurrent('no');
      }, 1000);
      qs<HTMLButtonElement>(flipPage, '#flip-next').addEventListener('click', () => answerCurrent('no'));
    });
    qs<HTMLButtonElement>(page, '#test-abort').addEventListener('click', () => {
      const answered = [...new Map(session.filter(item => answers[item.id] !== undefined).map(item => [item.id, item])).values()];
      if (answered.length && !confirm('Завершить тест досрочно и показать результат?')) return;
      clearTimer();
      if (answered.length) showResult(answered, answers);
      else renderView(testStartPage());
    });
    return page;
  }

  renderView(renderQuestion());
}

function showResult(selected: Question[], answers: Record<number, 'yes' | 'no'>, note?: string) {
  if (!selected.length) {
    renderView(testStartPage());
    return;
  }
  const wrong = selected.filter(q => answers[q.id] !== 'yes');
  const correct = selected.length - wrong.length;
  const pct = Math.round((correct / selected.length) * 100);

  selected.forEach(q => {
    store.recordReview(q.id, answers[q.id] === 'yes' ? 'good' : 'again');
  });

  const page = html(`
    <section class="page test-page result-page">
      <div class="page-head">
        <h2 class="section-title">Результат теста</h2>
        <a class="btn btn-outline" data-go="/">${icon('left', 16)} На главную</a>
      </div>
      <div class="result-summary">
        <div class="result-big">${pct}%</div>
        <div class="result-details">${correct} из ${selected.length} вопросов «Знаю»</div>
        <p class="result-note">${note ?? (pct === 100 ? 'Отличный результат!' : wrong.length ? 'Эти вопросы стоит повторить:' : 'Хорошая работа!')}</p>
      </div>
      ${wrong.length ? `
        <div class="result-wrong">
          <h3>Ошибки (${wrong.length})</h3>
          <div class="wrong-list">
            ${wrong.map(q => `
              <a class="wrong-item" data-go="/question/${q.id}">
                <span class="wrong-num">${q.id}</span><span>${esc(q.question)}</span>
              </a>
            `).join('')}
          </div>
        </div>
      ` : ''}
      <div class="result-actions">
        ${wrong.length ? `<button type="button" class="btn btn-primary" id="btn-wrong">${icon('flip', 16)} Повторить ошибки (${wrong.length})</button>` : ''}
        <button type="button" class="btn btn-outline" id="btn-retake">Пройти снова</button>
        <a class="btn btn-outline" data-go="/flashcards">Карточки</a>
      </div>
    </section>
  `);

  qs<HTMLButtonElement>(page, '#btn-retake').addEventListener('click', () => renderView(testStartPage()));
  const wrongBtn = page.querySelector<HTMLButtonElement>('#btn-wrong');
  if (wrongBtn) wrongBtn.addEventListener('click', () => startTest(0, false, wrong.map(q => q.id)));

  renderView(page);
}

// ---------- Blitz (timed 5-question sprint) ----------

function startBlitz() {
  const pool = shuffle(QUESTIONS).slice(0, 5);
  const answers: Record<number, 'yes' | 'no'> = {};
  let index = 0;
  let timeLeft = 60;
  let timerId: number | null = null;

  function clearTimer() {
    stopInterval(timerId);
    timerId = null;
  }

  function tick() {
    timeLeft--;
    const el = document.getElementById('blitz-time');
    if (el) el.textContent = String(Math.max(0, timeLeft));
    if (timeLeft <= 0) {
      clearTimer();
      showResult(pool, answers, 'Время вышло!');
    }
  }

  function renderQuestion() {
    const q = pool[index];
    const page = html(`
      <section class="page test-page">
        <div class="page-head">
          <span class="page-meta">Блиц · вопрос ${index + 1} из ${pool.length}</span>
          <span class="page-meta" id="blitz-time">${timeLeft} с</span>
        </div>
        <article class="card-panel test-question">
          <h2 class="card-question">${esc(q.question)}</h2>
          <div class="test-actions">
            <button type="button" class="btn btn-primary btn-lg" data-answer="yes">${icon('check', 18)} Знаю</button>
            <button type="button" class="btn btn-outline btn-lg" data-answer="no">Не знаю</button>
          </div>
        </article>
      </section>
    `);
    qsa<HTMLButtonElement>(page, '[data-answer]').forEach(btn => {
      btn.addEventListener('click', () => {
        clearTimer();
        answers[q.id] = btn.dataset.answer as 'yes' | 'no';
        index++;
        if (index >= pool.length) showResult(pool, answers);
        else renderQuestion();
      });
    });
    renderView(page);
  }

  if (!pool.length) { renderView(testStartPage()); return; }
  timerId = startInterval(tick, 1000);
  renderQuestion();
}

// ---------- Init ----------

export function initApp() {
  buildShell();
  // Apply saved theme/scale once #view exists (constructor ran before the shell).
  store.applySettings();
  const themeQuery = window.matchMedia('(prefers-color-scheme: light)');
  const onSystemThemeChange = () => {
    if (store.getSettings().themeMode === 'system') store.updateSettings({});
  };
  themeQuery.addEventListener('change', onSystemThemeChange);

  window.addEventListener('hashchange', router);
  window.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const t = e.target as HTMLElement | null;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
    if (document.querySelector('#export-modal')) return;
    const pdfModal = document.querySelector<HTMLDivElement>('#pdf-modal');
    if (pdfModal && !pdfModal.hidden) return;
    const hk = store.getSettings().hotkeys;
    if (!hk.enabled) return;
    const key = normalizeHotkey(e.key);
    const path = location.hash.slice(1).split('?')[0] || '/';
    const isFlash = path === '/flashcards' || path.startsWith('/flashcards/');
    const isQuestion = path.startsWith('/question/');
    const isTest = path === '/test';

    // Back
    if (key === normalizeHotkey(hk.back)) {
      e.preventDefault();
      if (isQuestion) navigate('/questions');
      else if (isTest) navigate('/test');
      else if (isFlash) navigate('/flashcards');
      else if (path.startsWith('/questions/')) navigate('/questions');
      else if (path.startsWith('/conspect/')) navigate('/conspect');
      else if (path.startsWith('/shpargalka/')) navigate('/shpargalka');
      else if (path !== '/' && path !== '/sections') navigate('/');
      return;
    }
    // Flip / reveal
    if (key === normalizeHotkey(hk.flip)) {
      if (isFlash) {
        const c = document.querySelector<HTMLElement>('#fc-card');
        if (c) { e.preventDefault(); c.click(); }
      } else if (isQuestion) {
        const btn = document.querySelector<HTMLButtonElement>('#btn-toggle-answer');
        if (btn) { e.preventDefault(); btn.click(); }
      } else if (isTest) {
        const btn = document.querySelector<HTMLButtonElement>('#test-flip');
        if (btn) { e.preventDefault(); btn.click(); }
      }
      return;
    }
    // Next / Prev
    if (key === normalizeHotkey(hk.next)) {
      let btn: HTMLButtonElement | null = null;
      if (isFlash) btn = document.querySelector('#fc-next');
      else if (isQuestion) btn = document.querySelector('#qnav-next');
      else if (isTest) btn = document.querySelector('#test-next-sticky');
      if (btn && !btn.disabled) { e.preventDefault(); btn.click(); }
      return;
    }
    if (key === normalizeHotkey(hk.prev)) {
      let btn: HTMLButtonElement | null = null;
      if (isFlash) btn = document.querySelector('#fc-prev');
      else if (isQuestion) btn = document.querySelector('#qnav-prev');
      else if (isTest) btn = document.querySelector('#test-prev-sticky');
      if (btn && !btn.disabled) { e.preventDefault(); btn.click(); }
      return;
    }
    // Rates 1/2/3
    if (hk.rates) {
      if (isFlash) {
        const rate = key === '1' ? 'unknown' : key === '2' ? 'learning' : key === '3' ? 'known' : null;
        if (rate) {
          const btn = document.querySelector<HTMLButtonElement>(`[data-rate="${rate}"]`);
          if (btn) { e.preventDefault(); btn.click(); }
        }
      } else if (isTest) {
        if (key === '1' || key === '2') {
          const btn = document.querySelector<HTMLButtonElement>(`[data-answer="${key === '1' ? 'yes' : 'no'}"]`);
          if (btn) { e.preventDefault(); btn.click(); }
        }
      }
    }
  });
  router();
}
