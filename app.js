'use strict';

/* ============================================================
   Iron Tracker — дневник тренировок
   Локальное приложение: данные в localStorage, бэкенда нет.
   ============================================================ */

/* ---------- утилиты ---------- */
const STORAGE_KEY = 'iron_tracker_v1';
const THEME_KEY = 'iron_tracker_theme';
const APP_VERSION = '2.6.3';
/** версия структуры данных: 5 — в одном дне недели может быть несколько тренировок */
const STATE_VERSION = 5;

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

const esc = (value) => String(value == null ? '' : value).replace(/[&<>"']/g, (ch) => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]
));

const uid = () => 'i' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

const num = (value) => {
  const n = parseFloat(String(value == null ? '' : value).replace(',', '.'));
  return Number.isFinite(n) ? n : 0;
};

const fmtNum = (n) => (Number.isInteger(n) ? String(n) : String(Math.round(n * 10) / 10));

const fmtDate = (iso) => new Date(iso).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' });

const fmtDateLong = (iso) => new Date(iso).toLocaleDateString('ru-RU', {
  day: 'numeric', month: 'long', weekday: 'short'
});

const fmtElapsed = (ms) => {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const mm = String(m).padStart(2, '0');
  const ss = String(s).padStart(2, '0');
  return h ? h + ':' + mm + ':' + ss : mm + ':' + ss;
};

/* время: внутри всегда секунды, человеку показываем «2:30» и «2 мин 30 сек» */
const fmtClock = (sec) => {
  const t = Math.max(0, Math.round(num(sec)));
  return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0');
};

const fmtSecsText = (sec) => {
  const t = Math.max(0, Math.round(num(sec)));
  const m = Math.floor(t / 60);
  const s = t % 60;
  if (!m) return s + ' сек';
  return m + ' мин' + (s ? ' ' + s + ' сек' : '');
};

/* короткая запись для плиток прогресса: «20 с», «1 мин 5 с» — чтобы не упиралось в край */
const fmtSecsShort = (sec) => {
  const t = Math.max(0, Math.round(num(sec)));
  const m = Math.floor(t / 60);
  const s = t % 60;
  if (!m) return s + ' с';
  return m + ' мин' + (s ? ' ' + s + ' с' : '');
};

const secParts = (sec) => {
  const t = Math.max(0, Math.round(num(sec)));
  return { m: Math.floor(t / 60), s: t % 60 };
};

/* дистанция: внутри километры числом, человеку — «3» или «3,25» (запятая) */
const fmtKm = (km) => {
  const v = Math.max(0, Math.round(num(km) * 100) / 100);
  return String(v).replace('.', ',');
};

/* темп: секунды на километр → «6:05» (на экране дописываем «/км») */
const fmtPace = (secPerKm) => (num(secPerKm) > 0 ? fmtClock(secPerKm) : '—');

/* единица темпа одним неразрывным куском: «6:05 /км» не должно рваться по слэшу */
const PACE_UNIT = '\u00A0/км';
const paceText = (secPerKm) => fmtPace(secPerKm) + PACE_UNIT;

/** общее число секунд из двух полей «мин» и «сек» */
const clockTotal = (min, sec) => Math.max(0, (parseInt(min, 10) || 0) * 60 + (parseInt(sec, 10) || 0));

/** жёсткие лимиты числовых полей: повторы, вес (кг), дистанция (км), минуты и секунды «на время» */
const FIELD_LIMITS = { reps: 999, weight: 2000, dist: 200, min: 59, sec: 59 };

/**
 * Приводит значение числового поля к лимиту и возвращает строку для хранения.
 * Повторы и время — целые, вес и дистанция — дробные.
 * Всё, что длиннее лимита, отсекается сразу, чтобы ввод не ломал вёрстку.
 */
function clampFieldValue(input, kind) {
  const raw = String(input.value == null ? '' : input.value).trim();
  if (raw === '') return '';
  if (kind === 'weight' || kind === 'dist') {
    const max = FIELD_LIMITS[kind];
    const n = parseFloat(raw.replace(',', '.'));
    if (!Number.isFinite(n)) return raw;
    if (n > max) {
      input.value = String(max);
      return String(max);
    }
    if (n < 0) {
      input.value = '0';
      return '0';
    }
    return raw;
  }
  const digits = raw.replace(/\D/g, '');
  if (digits === '') {
    input.value = '';
    return '';
  }
  const max = FIELD_LIMITS[kind] || FIELD_LIMITS.reps;
  const n = Math.min(max, parseInt(digits, 10) || 0);
  if (String(n) !== raw) input.value = String(n);
  return String(n);
}

/* тип учёта упражнения */
const EX_TYPES = [
  { id: 'reps', label: 'Повторы', unit: 'раз' },
  { id: 'weight', label: 'С весом', unit: 'раз' },
  { id: 'time', label: 'На время', unit: 'сек' },
  { id: 'run', label: 'Бег', unit: 'км' }
];

const exType = (ex) => (ex && ex.type) || (ex && ex.unit === 'сек' ? 'time' : 'reps');
const typeUnit = (type) => (type === 'time' ? 'сек' : (type === 'run' ? 'км' : 'раз'));
const typeWord = (type) => (type === 'time' ? 'сек' : (type === 'run' ? 'км' : 'повт.'));
const normName = (name) => String(name == null ? '' : name).trim().toLowerCase();

/** сколько силовых тренировок в неделю по умолчанию — дальше это настройка пользователя */
const DEFAULT_WEEK_GOAL = 3;
const WEEK_GOAL_MIN = 1;
const WEEK_GOAL_MAX = 7;
const clampWeekGoal = (value) => {
  const n = parseInt(value, 10);
  if (!n || n < 1) return DEFAULT_WEEK_GOAL;
  return Math.max(WEEK_GOAL_MIN, Math.min(WEEK_GOAL_MAX, n));
};
/** план недели текущего пользователя */
const weeklyGoal = () => clampWeekGoal(state && state.weeklyGoal);

/** дни ЛФК/растяжки и бега по умолчанию не закрывают недельный план силовых */
const LFK_NAME_RE = /лфк|растяж|мобилит|замин|размин|дыхат|восстанов|stretch|mobility|recovery/i;
const RUN_NAME_RE = /^бег(?:\s+\d+(?:[.,]\d+)?\s*км)?$/i;
const RUN_DIST_RE = /(\d+(?:[.,]\d+)?)\s*км/i;
const GENERIC_EX_NAMES = ['новое упражнение', 'упражнение', ''];
const defaultCountsForPlan = (name) => {
  const text = String(name == null ? '' : name);
  return !LFK_NAME_RE.test(text)
    && !/(^|\s)бег(\s|$)/i.test(text)
    && !/^бег(?:\s|$|\d)/i.test(text.trim());
};

/* ---------- бег: одна дистанция — одно упражнение ---------- */
/** дистанция из названия: «Бег 3км», «Бег 3,5 км» → километры */
function runDistanceFromText(text) {
  const match = String(text == null ? '' : text).replace(',', '.').match(RUN_DIST_RE);
  return match ? num(match[1]) : 0;
}

function looksLikeRun(name, type, libId) {
  const text = String(name == null ? '' : name).trim();
  return type === 'run' || libId === 'run'
    || /^бег(?:\s|$|\d)/i.test(text)
    || /(^|\s)бег(\s|$)/i.test(text);
}

const runNameFor = (dist) => (num(dist) > 0 ? 'Бег ' + fmtKm(dist) + ' км' : 'Бег');

/** упражнение программы: если это бег — один тип, дистанция и каноничное имя */
function normalizeRunExercise(ex, fallbackName) {
  if (!ex) return false;
  const name = String(ex.name == null ? '' : ex.name).trim();
  if (!looksLikeRun(name, ex.type, ex.libId)) return false;
  const dist = num(ex.dist) || runDistanceFromText(name) || runDistanceFromText(fallbackName);
  ex.type = 'run';
  ex.unit = 'км';
  if (dist > 0) ex.dist = String(dist);
  if (dist > 0 || RUN_NAME_RE.test(name) || GENERIC_EX_NAMES.indexOf(name.toLowerCase()) >= 0) {
    ex.name = runNameFor(dist);
  }
  return true;
}

/** запись в истории/активной тренировке: та же логика, дистанция дописывается в подходы */
function normalizeRunEntry(entry, fallbackName) {
  if (!entry) return false;
  const name = String(entry.name == null ? '' : entry.name).trim();
  if (!looksLikeRun(name, exType(entry), entry.libId)) return false;
  let dist = 0;
  (entry.sets || []).forEach((set) => { if (num(set.dist) > dist) dist = num(set.dist); });
  if (!dist) dist = runDistanceFromText(name) || runDistanceFromText(fallbackName);
  entry.type = 'run';
  entry.unit = 'км';
  if (dist > 0) (entry.sets || []).forEach((set) => { if (!(num(set.dist) > 0)) set.dist = dist; });
  if (dist > 0 || RUN_NAME_RE.test(name) || GENERIC_EX_NAMES.indexOf(name.toLowerCase()) >= 0) {
    entry.name = runNameFor(dist);
  }
  return true;
}

/** сравнение одного подхода с прошлым разом: 'up' | 'eq' | 'down' | '' */
function setTrend(value, prevValue) {
  const v = num(value);
  if (!(v > 0)) return '';
  if (prevValue === null || prevValue === undefined || prevValue === '') return '';
  const p = num(prevValue);
  if (v > p) return 'up';
  if (v === p) return 'eq';
  return 'down';
}

/** сравнение отдельного подхода по тоннажу (вес): мягкое, без слова «повторы» */
function syncSetTrend(input) {
  if (!input) return;
  const box = input.closest('.stepper');
  if (!box) return;
  const kind = input.dataset.kind;
  const ei = Number(input.dataset.ex);
  const si = Number(input.dataset.set);
  const active = state.active;
  const entry = active && active.entries[ei];
  const set = entry && entry.sets[si];
  let value = input.value;
  // для «на время» в поле лежит только мин или только сек — берём сумму двух полей
  if (kind === 'min' || kind === 'sec') {
    value = clockTotal(clockField(input, 'min'), clockField(input, 'sec'));
  } else if (entry && exType(entry) === 'run' && set) {
    // «Бег»: подход сравниваем по скорости (км за секунду), а не по секундам
    value = runSpeed(num(set.reps), num(set.dist));
  } else if (entry && exType(entry) === 'weight' && set) {
    // «С весом»: подход сравниваем по тоннажу (повторы × вес), а не по повторам
    value = num(set.reps) * num(set.weight);
  }
  const st = setTrend(value, input.dataset.prev);
  box.classList.remove('is-up', 'is-eq', 'is-down');
  if (st) box.classList.add('is-' + st);
}

/** соседнее поле пары «мин : сек» того же подхода */
function clockField(input, kind) {
  const sel = 'input[data-field="set"][data-ex="' + input.dataset.ex + '"][data-set="' + input.dataset.set + '"][data-kind="' + kind + '"]';
  const el = document.querySelector(sel);
  return el ? el.value : '';
}

/** состояние карточки по разнице сумм с прошлой тренировкой */
function trendInfo(sum, prevSum, word, isTime) {
  if (!(prevSum > 0) || !(sum > 0)) return { key: '', text: '' };
  const diff = sum - prevSum;
  // для времени модуль обязателен: fmtSecsText отрицательное не умеет и отдавал «0 сек»
  const amount = isTime ? fmtSecsText(Math.abs(diff)) : Math.abs(diff) + ' ' + word;
  if (diff > 0) return { key: 'up', text: 'Прогресс: +' + amount + ' 🔥' };
  if (diff === 0) return { key: 'eq', text: 'Повторил прошлый результат (=)' };
  return { key: 'down', text: 'Спад: −' + amount + ' от прошлого раза ⚠️' };
}

/** тоннаж (объём) упражнения «С весом»: повторы × вес по каждому подходу */
const tonnage = (sets) => sets.reduce((acc, set) => acc + num(set.reps) * num(set.weight), 0);

/* ---------- бег и дистанция ---------- */

/** итог «Бега»: время в секундах, дистанция в км и темп (секунд на километр) */
function runStats(sets) {
  const time = sets.reduce((acc, set) => acc + num(set.reps), 0);
  const dist = sets.reduce((acc, set) => acc + num(set.dist), 0);
  return { time, dist, pace: dist > 0 && time > 0 ? time / dist : 0 };
}

/** скорость подхода в тех же единицах, что и в data-prev: км/с × 10^6 */
const runSpeed = (time, dist) => (num(time) > 0 && num(dist) > 0 ? Math.round((num(dist) / num(time)) * 1000000) : 0);

/** прошлый результат сравниваем с текущим: сначала время на той же дистанции, потом темп */
function trendInfoRun(cur, prev) {
  if (!prev || !(prev.time > 0) || !(prev.dist > 0) || !(cur.time > 0) || !(cur.dist > 0)) {
    return { key: '', text: '' };
  }
  const sameDist = Math.abs(cur.dist - prev.dist) <= Math.max(0.02, prev.dist * 0.01);
  if (sameDist) {
    const diff = Math.round(cur.time) - Math.round(prev.time);
    if (diff < 0) return { key: 'up', text: 'Прогресс: быстрее на ' + fmtSecsText(-diff) + ' 🔥' };
    if (diff === 0) return { key: 'eq', text: 'Ровно как в прошлый раз (=)' };
    return { key: 'down', text: 'Спад: медленнее на ' + fmtSecsText(diff) + ' ⚠️' };
  }
  const diff = Math.round(cur.pace) - Math.round(prev.pace);
  if (diff < 0) return { key: 'up', text: 'Прогресс: темп быстрее на ' + paceText(-diff) + ' 🔥' };
  if (diff === 0) return { key: 'eq', text: 'Тот же темп (=)' };
  return { key: 'down', text: 'Спад темпа: медленнее на ' + paceText(diff) + ' ⚠️' };
}

/* ---------- набор упражнения: метрика для истории и прогресса ---------- */

/** состояние карточки «С весом» по разнице тоннажа с прошлой тренировкой */
function trendInfoTonnage(sum, prevSum) {
  if (!(prevSum > 0) || !(sum > 0)) return { key: '', text: '' };
  const diff = Math.round(sum) - Math.round(prevSum);
  if (diff > 0) return { key: 'up', text: 'Прогресс: +' + diff + ' кг тоннажа 🔥' };
  if (diff === 0) return { key: 'eq', text: 'Повторил тоннаж (=)' };
  return { key: 'down', text: 'Спад тоннажа: −' + Math.abs(diff) + ' кг ⚠️' };
}

/** подписи подходов для истории и прогресса: «13 × 87.5 кг», «12», «2:30», «18:16 · 3 км» */
function setLabels(sets, type, withWeight) {
  return sets.map((set) => {
    if (type === 'run') {
      return fmtClock(set.reps) + (num(set.dist) ? ' · ' + fmtKm(set.dist) + ' км' : '');
    }
    if (type === 'time') {
      return fmtClock(set.reps) + (num(set.weight) ? ' · ' + fmtNum(num(set.weight)) + ' кг' : '');
    }
    return fmtNum(num(set.reps)) + (withWeight && num(set.weight) ? ' × ' + fmtNum(num(set.weight)) + ' кг' : '');
  });
}

/** подходы для строки: плашки, если есть вес или дистанция, иначе обычный текст с переносами */
function setsMarkup(sets, type, withWeight) {
  const labels = setLabels(sets, type, withWeight);
  if (type === 'run' || (withWeight && type !== 'time')) {
    return labels.map((label) => '<span class="settag">' + esc(label) + '</span>').join('');
  }
  return esc(labels.join(' / '));
}

/** строка истории/последних записей: слева название, справа итог, подходы под ними целиком */
function entryRowHtml(head, setsHtml, totalHtml) {
  const tags = setsHtml.indexOf('settag') >= 0;
  return '<div class="entry-row">'
    + '<div class="entry-row__top">'
    + '<span class="entry-row__name">' + head + '</span>'
    + (totalHtml ? '<span class="entry-row__sum">' + totalHtml + '</span>' : '')
    + '</div>'
    + '<div class="entry-row__sets' + (tags ? ' entry-row__sets--tags' : '') + '">' + setsHtml + '</div>'
    + '</div>';
}

/* ---------- иконки (Lucide, MIT) ---------- */
const ICONS = {
  dumbbell: '<rect x="2" y="9" width="4" height="6" rx="1"/><rect x="18" y="9" width="4" height="6" rx="1"/><rect x="6" y="6" width="3" height="12" rx="1"/><rect x="15" y="6" width="3" height="12" rx="1"/><path d="M9 12h6"/>',
  activity: '<path d="M22 12h-4l-3 9L9 3l-3 9H2"/>',
  history: '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l4 2"/>',
  sliders: '<line x1="21" x2="14" y1="4" y2="4"/><line x1="10" x2="3" y1="4" y2="4"/><line x1="21" x2="12" y1="12" y2="12"/><line x1="8" x2="3" y1="12" y2="12"/><line x1="21" x2="16" y1="20" y2="20"/><line x1="12" x2="3" y1="20" y2="20"/><line x1="14" x2="14" y1="2" y2="6"/><line x1="8" x2="8" y1="10" y2="14"/><line x1="16" x2="16" y1="18" y2="22"/>',
  moon: '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/>',
  plus: '<path d="M5 12h14"/><path d="M12 5v14"/>',
  minus: '<path d="M5 12h14"/>',
  x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  chevron: '<path d="m9 18 6-6-6-6"/>',
  trash: '<path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" x2="12" y1="15" y2="3"/>',
  share: '<path d="M12 15V3m-4 4 4-4 4 4M6 11H5a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-6a2 2 0 0 0-2-2h-1"/>',
  upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" x2="12" y1="3" y2="15"/>',
  sheet: '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M8 13h8"/><path d="M8 17h8"/>',
  sparkles: '<path d="m12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3Z"/>',
  trophy: '<path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/><path d="M4 22h16"/><path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22"/><path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22"/><path d="M18 2H6v7a6 6 0 0 0 12 0V2Z"/>',
  timer: '<line x1="10" x2="14" y1="2" y2="2"/><line x1="12" x2="15" y1="14" y2="11"/><circle cx="12" cy="14" r="8"/>',
  target: '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/>',
  flame: '<path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"/>',
  trending: '<polyline points="22 7 13.5 15.5 8.5 10.5 2 17"/><polyline points="16 7 22 7 22 13"/>',
  play: '<polygon points="6 3 20 12 6 21 6 3"/>',
  pause: '<rect x="14" y="4" width="4" height="16" rx="1"/><rect x="6" y="4" width="4" height="16" rx="1"/>',
  calendar: '<path d="M8 2v4"/><path d="M16 2v4"/><rect width="18" height="18" x="3" y="4" rx="2"/><path d="M3 10h18"/>',
  zap: '<path d="M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z"/>',
  layers: '<path d="m12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83Z"/><path d="m22 17.65-9.17 4.16a2 2 0 0 1-1.66 0L2 17.65"/><path d="m22 12.65-9.17 4.16a2 2 0 0 1-1.66 0L2 12.65"/>',
  book: '<path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"/>',
  grip: '<circle cx="9" cy="6" r="1.3"/><circle cx="15" cy="6" r="1.3"/><circle cx="9" cy="12" r="1.3"/><circle cx="15" cy="12" r="1.3"/><circle cx="9" cy="18" r="1.3"/><circle cx="15" cy="18" r="1.3"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5"/><path d="M12 8h.01"/>',
  alert: '<path d="M10.3 3.7 1.9 18a2 2 0 0 0 1.7 3h16.8a2 2 0 0 0 1.7-3L13.7 3.7a2 2 0 0 0-3.4 0Z"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
  back: '<path d="m15 18-6-6 6-6"/>',
  skip: '<path d="m5 4 10 8-10 8"/><path d="M19 4v16"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  home: '<path d="m3 10 9-7 9 7v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/><path d="M9 21v-7h6v7"/>',
  split: '<path d="M12 3v7"/><path d="M12 10 6 21"/><path d="M12 10l6 11"/><circle cx="12" cy="4" r="1.6"/>',
  rotate: '<path d="M3 12a9 9 0 1 0 3-6.7"/><path d="M3 4v5h5"/>',
  playbtn: '<path d="M7 4v16l13-8Z"/>'
};

const icon = (name, cls) => '<svg class="ico' + (cls ? ' ' + cls : '') + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (ICONS[name] || '') + '</svg>';

function hydrateIcons(root) {
  $$('[data-icon]', root || document).forEach((el) => {
    el.innerHTML = icon(el.dataset.icon);
  });
}

/* ---------- даты и метрики ---------- */
const dayStart = (d) => {
  const t = new Date(d);
  t.setHours(0, 0, 0, 0);
  return t;
};

const weekStart = (d) => {
  const t = dayStart(d);
  t.setDate(t.getDate() - ((t.getDay() + 6) % 7));
  return t;
};

const weekIndex = (d) => Math.round(weekStart(d).getTime() / 604800000);

const monthKey = (iso) => {
  const d = new Date(iso);
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
};

const monthLabel = (iso) => {
  const s = new Date(iso).toLocaleDateString('ru-RU', { month: 'long', year: 'numeric' });
  return s.charAt(0).toUpperCase() + s.slice(1);
};

const MONTHS_SHORT = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];

/* ---------- состояние ---------- */
/* ---------- упражнения и программы ----------
   Программы живут в программы.js, описания упражнений — в библиотеке.js.
   Здесь только склейка с состоянием: свои id, тип учёта, диапазон, отдых. */

/** что сейчас выбрано в «Пути к элементам»: элемент и пройденные ступени */
function programCtx() {
  return { mainSkill: state.mainSkill || 'handstand', skills: state.skills || {} };
}

/** уровень текущей программы */
function currentLevel() {
  const level = state.program && state.program.level;
  return LEVEL_IDS.indexOf(level) >= 0 ? level : 'base';
}

/** упражнения программы → дни состояния: свои id, тип, диапазон, отдых */
function daysFromProgram(program, level, ctx) {
  return materializeProgram(program, level, ctx || programCtx()).map((day) => ({
    id: uid(),
    key: day.key,
    src: program.id,
    srcKey: day.key,
    name: day.name,
    countsForPlan: day.countsForPlan,
    exercises: day.exercises.map((item) => ({
      id: uid(),
      libId: item.libId,
      name: item.name,
      sets: item.sets,
      type: item.type,
      unit: typeUnit(item.type),
      reps: item.reps,
      per: item.per,
      rest: item.rest,
      note: item.note,
      dist: ''
    }))
  }));
}

/** один день с нуля — для «соберу сам» в онбординге */
function scratchDays() {
  return [{
    id: uid(),
    name: 'День 1 · всё тело',
    countsForPlan: true,
    exercises: [
      { id: uid(), libId: 'pullup-strict', name: 'Подтягивания прямым хватом', sets: 3, type: 'reps', unit: 'раз', reps: '6–10', rest: 150, dist: '' },
      { id: uid(), libId: 'pushup-floor', name: 'Отжимания от пола', sets: 3, type: 'reps', unit: 'раз', reps: '8–15', rest: 120, dist: '' },
      { id: uid(), libId: 'squat-pause', name: 'Приседания с паузой', sets: 3, type: 'reps', unit: 'раз', reps: '12–20', rest: 120, dist: '' }
    ]
  }];
}

/** программа по умолчанию — «Всё тело дома», средний уровень */
function defaultDays() {
  return daysFromProgram(programById('home') || PROGRAMS[0], 'base', { mainSkill: 'handstand', skills: {} });
}

/* ---------- дни недели: в какой день какая тренировка ---------- */
const WD_LETTERS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
const WD_TITLES = ['понедельник', 'вторник', 'среда', 'четверг', 'пятница', 'суббота', 'воскресенье'];
const WD_INDEX = { 'Пн': 0, 'Вт': 1, 'Ср': 2, 'Чт': 3, 'Пт': 4, 'Сб': 5, 'Вс': 6 };
/** на какие будни ставим дни, если программа не подсказала: 2 дня — Пн и Чт, 3 — Пн/Ср/Пт, 4 — Пн/Вт/Чт/Пт */
const WD_PRESET = {
  1: [0],
  2: [0, 3],
  3: [0, 2, 4],
  4: [0, 1, 3, 4],
  5: [0, 1, 2, 3, 4],
  6: [0, 1, 2, 3, 4, 5],
  7: [0, 1, 2, 3, 4, 5, 6]
};

const emptyWeekPlan = () => [[], [], [], [], [], [], []];

/** 0 — понедельник, 6 — воскресенье */
const weekdayIndex = (date) => (dayStart(date || new Date()).getDay() + 6) % 7;

/** раскладка недели: семь ячеек, в каждой массив id дней программы (может быть несколько) */
function weekPlan() {
  const saved = Array.isArray(state.weekPlan) ? state.weekPlan : emptyWeekPlan();
  return emptyWeekPlan().map((_, i) => {
    const cell = saved[i];
    const ids = Array.isArray(cell) ? cell : (cell ? [cell] : []);
    return ids.filter((id, j) => id && dayById(id) && ids.indexOf(id) === j);
  });
}

/** сколько силовых тренировок закрывают план по этой раскладке (ЛФК и бег не считаем) */
function planGoal(plan, days) {
  const list = days || state.program.days;
  let counted = 0;
  (plan || []).forEach((cell) => {
    (Array.isArray(cell) ? cell : (cell ? [cell] : [])).forEach((id) => {
      const day = list.find((d) => d.id === id);
      if (day && day.countsForPlan !== false) counted += 1;
    });
  });
  return Math.max(WEEK_GOAL_MIN, Math.min(WEEK_GOAL_MAX, counted || 1));
}

/** раскладка по умолчанию: сначала рекомендация программы, остальное — по сетке будней */
function buildWeekPlan(days, programId, goal) {
  const plan = emptyWeekPlan();
  const list = (days || []).filter((day) => day && day.id);
  if (!list.length) return plan;
  const goalNum = parseInt(goal, 10);
  const want = Math.max(list.length, Math.min(WEEK_GOAL_MAX, goalNum > 0 ? goalNum : list.length));
  const program = programId ? programById(programId) : null;
  const placed = new Set();
  const put = (wd, id) => {
    if (plan[wd].indexOf(id) >= 0) return;
    plan[wd].push(id);
  };

  // «Пн — Тренировка А» из карточки программы
  if (program && Array.isArray(program.schedule)) {
    program.schedule.forEach((item) => {
      const wd = WD_INDEX[item.day];
      if (wd == null || plan[wd].length || /отдых/i.test(item.text)) return;
      const name = normName(item.text);
      const day = list.find((d) => !placed.has(d.id) && normName(d.name).indexOf(name) === 0);
      if (!day) return;
      put(wd, day.id);
      placed.add(day.id);
    });
  }

  const slots = WD_PRESET[Math.min(7, want)] || WD_PRESET[7];
  const free = slots.filter((wd) => !plan[wd].length);
  let cursor = 0;
  // дни, которым ещё не досталось место
  list.filter((day) => !placed.has(day.id)).forEach((day) => {
    if (cursor >= free.length) return;
    put(free[cursor], day.id);
    placed.add(day.id);
    cursor += 1;
  });
  // дней в программе меньше, чем цель: повторяем по кругу
  let repeat = 0;
  let placedCount = plan.reduce((n, cell) => n + cell.length, 0);
  slots.forEach((wd) => {
    if (plan[wd].length || placedCount >= want) return;
    put(wd, list[repeat % list.length].id);
    placedCount += 1;
    repeat += 1;
  });
  return plan;
}

/** смена раскладки руками: пересобираем цель и сохраняем */
function setWeekPlan(plan, message) {
  state.weekPlan = plan.map((cell) => (Array.isArray(cell) ? cell.slice() : (cell ? [cell] : [])));
  state.weeklyGoal = planGoal(state.weekPlan, state.program.days);
  save();
  render();
  if (message) toast(message);
}

/* ---------- шторка «какая тренировка в этот день» ---------- */
function openWeekPick(wd) {
  if (!(wd >= 0 && wd < 7)) return;
  ui.weekPick = { wd, program: null };
  paintWeekPick();
  const modal = $('#week-modal');
  if (modal) modal.hidden = false;
}

function closeWeekPick() {
  const modal = $('#week-modal');
  if (modal) modal.hidden = true;
  ui.weekPick = null;
}

const firstUp = (text) => String(text || '').charAt(0).toUpperCase() + String(text || '').slice(1);

/** шапка шторки: кикер, заголовок, крестик */
function weekSheetHead(kicker, title) {
  return '<div class="sheet__head"><div class="sheet__titles">'
    + '<span class="sheet__kicker">' + esc(kicker) + '</span>'
    + '<h2 class="sheet__title">' + esc(title) + '</h2></div>'
    + '<button class="icon-btn icon-btn--ghost" data-action="close-weekpick" aria-label="Закрыть">' + icon('x') + '</button></div>';
}

function paintWeekPick() {
  const body = $('#week-body');
  const pick = ui.weekPick;
  if (!body || !pick) return;
  const plan = weekPlan();

  // список дней выбранной программы
  if (pick.program) {
    const program = programById(pick.program);
    if (!program) {
      pick.program = null;
      paintWeekPick();
      return;
    }
    const level = programLevelFor(program);
    const rows = materializeProgram(program, level, programCtx()).map((day) => {
      const existing = state.program.days.find((item) => item.src === program.id && item.srcKey === day.key);
      const count = day.exercises.length;
      return '<button class="expick__row" data-action="week-source-day" data-id="' + esc(program.id) + '" data-key="' + esc(day.key) + '">'
        + '<span class="expick__row-body"><span class="expick__row-name">' + esc(day.name) + '</span>'
        + '<span class="expick__row-meta">' + esc(count + ' ' + plural(count, 'упражнение', 'упражнения', 'упражнений')
          + (existing ? ' · уже в моих днях' : ' · добавится в мои дни')) + '</span></span>'
        + '<span class="expick__row-ok">' + icon('plus') + '</span></button>';
    }).join('');
    body.innerHTML = weekSheetHead('Шаг 2 из 2 · ' + WD_LETTERS[pick.wd], program.name)
      + '<button class="link-btn" data-action="week-back">' + icon('back') + 'Все программы</button>'
      + '<p class="sheet__text" style="margin:10px 0 4px">Выбери день — он встанет на '
      + esc(WD_TITLES[pick.wd]) + ' и появится в «Моих тренировках».</p>'
      + '<div class="expick__list">' + rows + '</div>';
    hydrateIcons(body);
    return;
  }

  const current = plan[pick.wd];
  const myDays = state.program.days.map((day) => {
    const when = plan.map((ids, i) => (ids.indexOf(day.id) >= 0 ? WD_LETTERS[i] : null)).filter(Boolean).join(' · ');
    const count = day.exercises.length;
    const assigned = current.indexOf(day.id) >= 0;
    const meta = (when ? when + ' · ' : '')
      + (count ? count + ' ' + plural(count, 'упражнение', 'упражнения', 'упражнений') : 'пусто')
      + (day.countsForPlan === false ? ' · вне плана' : '');
    return '<button class="expick__row weekpick__row' + (assigned ? ' is-active' : '') + '" data-action="week-pick-day" data-day="' + esc(day.id) + '"'
      + ' aria-pressed="' + (assigned ? 'true' : 'false') + '">'
      + '<span class="expick__row-body"><span class="expick__row-name">' + esc(day.name) + '</span>'
      + '<span class="expick__row-meta">' + esc(meta) + '</span></span>'
      + '<span class="expick__row-ok">' + (assigned ? icon('check') : '') + '</span></button>';
  }).join('');

  const dailyChips = state.program.days.map((day) => {
    const every = plan.every((ids) => ids.indexOf(day.id) >= 0);
    return '<button class="chip chip--sm weekpick__daily' + (every ? ' is-on' : '') + '"'
      + ' data-action="week-pick-daily" data-day="' + esc(day.id) + '"'
      + ' aria-pressed="' + (every ? 'true' : 'false') + '">' + esc(day.name) + '</button>';
  }).join('');

  const programs = PROGRAMS.map((program) => (
    '<button class="expick__row" data-action="week-pick-program" data-id="' + esc(program.id) + '">'
    + '<span class="expick__row-body"><span class="expick__row-name">' + esc(program.name) + '</span>'
    + '<span class="expick__row-meta">' + esc((program.goal ? program.goal + ' в неделю' : 'вне плана')
      + ' · ' + levelName(programLevelFor(program))) + '</span></span>'
    + '<span class="expick__row-ok">' + icon('chevron') + '</span></button>'
  )).join('');

  body.innerHTML = weekSheetHead('Шаг 1 из 2 · ' + WD_LETTERS[pick.wd], firstUp(WD_TITLES[pick.wd]))
    + '<p class="sheet__text">Что делаешь в ' + esc(WD_TITLES[pick.wd]) + '? Можно выбрать несколько: например, ЛФК, бег и силовую. Нажми на строку, чтобы добавить или убрать.</p>'
    + '<div class="sheet__block"><h3>Мои тренировки</h3>'
    + '<div class="expick__list">' + (myDays || '<p class="card__note">Своих дней пока нет — возьми готовый день из программы ниже.</p>') + '</div></div>'
    + (dailyChips ? '<div class="sheet__block"><h3>Каждый день</h3>'
      + '<p class="card__note" style="margin-bottom:8px">Поставь ЛФК и бег сразу на все семь дней — или убери их оттуда одним тапом.</p>'
      + '<div class="weekpick__dailyrow">' + dailyChips + '</div></div>' : '')
    + '<div class="sheet__block"><h3>Взять день из программы</h3><div class="expick__list">' + programs + '</div></div>'
    + '<div class="modal__actions" style="margin-top:14px">'
    + (current.length ? '<button class="btn btn--ghost" data-action="week-rest">' + icon('x') + 'Очистить день</button>' : '')
    + '<button class="btn btn--primary" data-action="close-weekpick">Готово</button></div>';
  hydrateIcons(body);
}

/** ставит ровно эту тренировку в выбранный день недели (для старого API/тестов) */
function assignWeekDay(dayId, message) {
  const pick = ui.weekPick;
  if (!pick) return;
  const plan = weekPlan();
  plan[pick.wd] = dayId ? [dayId] : [];
  setWeekPlan(plan, message);
  closeWeekPick();
}

/** добавляет/убирает тренировку в выбранном дне недели, не закрывая шторку */
function toggleWeekDay(dayId) {
  const pick = ui.weekPick;
  if (!pick) return;
  const plan = weekPlan();
  const cell = plan[pick.wd];
  const at = cell.indexOf(dayId);
  if (at >= 0) cell.splice(at, 1);
  else cell.push(dayId);
  setWeekPlan(plan);
  paintWeekPick();
}

/** ставит тренировку на все семь дней (или снимает её со всех, если она уже везде) */
function toggleWeekDayEverywhere(dayId) {
  const plan = weekPlan();
  const everywhere = plan.every((cell) => cell.indexOf(dayId) >= 0);
  plan.forEach((cell) => {
    const at = cell.indexOf(dayId);
    if (everywhere && at >= 0) cell.splice(at, 1);
    else if (!everywhere && at < 0) cell.push(dayId);
  });
  setWeekPlan(plan, everywhere ? 'Убрал со всех дней' : 'Поставил на каждый день');
  paintWeekPick();
}

/** берёт день из каталога: уже добавленный использует, новый — копирует в мои дни */
function addProgramDayToWeek(programId, key) {
  const program = programById(programId);
  const pick = ui.weekPick;
  if (!program || !pick) return;
  let day = state.program.days.find((item) => item.src === programId && item.srcKey === key);
  if (!day) {
    const level = programLevelFor(program);
    const fresh = daysFromProgram(program, level, programCtx()).find((item) => item.key === key);
    if (!fresh) return;
    day = fresh;
    state.program.days.push(day);
  }
  const plan = weekPlan();
  if (plan[pick.wd].indexOf(day.id) < 0) plan[pick.wd].push(day.id);
  setWeekPlan(plan, WD_LETTERS[pick.wd] + ' · ' + day.name);
  pick.program = null;
  paintWeekPick();
}

/** отмечает тренировку этого дня выполненной в конкретную дату */
function dayDoneOn(dayId, date) {
  const from = dayStart(date || new Date()).getTime();
  const till = from + 86400000;
  return state.sessions.some((session) => {
    const time = new Date(session.date).getTime();
    return time >= from && time < till && session.dayId === dayId;
  });
}

/** сегодня по плану: { wd, day } — с поиском вперёд, если сегодня отдых или всё уже сделано */
function nextPlanSlot(plan) {
  const slots = plan || weekPlan();
  const today = weekdayIndex();
  for (let i = 0; i < 7; i += 1) {
    const wd = (today + i) % 7;
    const ids = slots[wd] || [];
    for (let j = 0; j < ids.length; j += 1) {
      const day = dayById(ids[j]);
      if (!day) continue;
      if (i === 0 && dayDoneOn(day.id, new Date())) continue;
      return { wd, day, today: i === 0 };
    }
  }
  return null;
}

/** какую тренировку запускает большая кнопка: выбранную вручную, сегодняшнюю невыполненную или следующую */
function startDayId() {
  if (ui.pickDayId && dayById(ui.pickDayId)) return ui.pickDayId;
  const todayIds = weekPlan()[weekdayIndex()];
  const pending = todayIds.find((id) => dayById(id) && !dayDoneOn(id, new Date()));
  if (pending) return pending;
  const next = nextPlanSlot();
  if (next) return next.day.id;
  if (todayIds.length && dayById(todayIds[0])) return todayIds[0];
  return selectedDayId();
}

/** программа под текущий план недели: ближайшая по числу силовых */
function programForGoal(goal) {
  const exact = PROGRAMS.find((p) => p.goal === goal);
  if (exact) return exact;
  return PROGRAMS.filter((p) => p.goal)
    .sort((a, b) => Math.abs(a.goal - goal) - Math.abs(b.goal - goal))[0] || PROGRAMS[0];
}

/** библиотечная карточка упражнения по записи программы или истории */
function libFor(ex) {
  if (!ex) return null;
  return exById(ex.libId) || exById(libIdByName(ex.name));
}

/** компактная строка плана: «3 × 6–10», «2 × 30–60 с» */
function planLine(ex) {
  if (!ex) return '';
  const sets = Math.max(1, parseInt(ex.sets, 10) || 3);
  const reps = ex.reps || '';
  if (!reps) return sets + ' подход' + (sets === 1 ? '' : (sets < 5 ? 'а' : 'ов'));
  return sets + ' × ' + reps + (ex.per ? ' ' + ex.per : '');
}

/** отдых по-человечески: «2:30» */
const restText = (sec) => fmtClock(Math.max(0, Math.round(num(sec))));

/** подпись уровня: «Средний» */
const levelName = (id) => levelById(id).name;

/** малое превью упражнения: фото или значок типа движения */
function exThumb(lib) {
  const cat = lib ? lib.cat : 'static';
  const img = lib && lib.images && lib.images[0];
  return '<span class="thumb" aria-hidden="true">'
    + '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">'
    + patternPath(cat) + '</svg>'
    + (img ? '<img src="' + esc(img) + '" alt="" loading="lazy">' : '')
    + '</span>';
}

/** большая медиа-рамка карточки: галерея кадров и видео, если они есть */
function mediaBlock(lib) {
  if (!lib) return '';
  const images = Array.isArray(lib.images) ? lib.images.filter(Boolean) : [];
  const video = lib.video || '';
  const gallery = images.length
    ? '<div class="media"><div class="media__strip" data-strip>'
      + images.map((src, i) => (
        '<img class="media__img" src="' + esc(src) + '" alt="' + esc(lib.name) + ', кадр ' + (i + 1) + '"'
        + ' loading="lazy">'
      )).join('')
      + '</div>'
      + (images.length > 1 ? '<div class="media__dots">' + images.map((_, i) => (
        '<button type="button" class="media__dot' + (i ? '' : ' is-on') + '" data-action="media-dot" data-index="' + i + '"'
        + ' aria-label="Кадр ' + (i + 1) + '"></button>'
      )).join('') + '</div>' : '')
      + '</div>' : '';

  return gallery
    + (video ? '<video class="media__video" src="' + esc(video) + '" muted loop playsinline controls preload="none"></video>' : '');
}

function hideBrokenExerciseImage(image) {
  const media = image.closest('.media');
  const dot = media.querySelector('.media__dot[data-index="' + Array.from(image.parentNode.children).indexOf(image) + '"]');
  image.hidden = true;
  if (!media.querySelector('.media__img:not([hidden])')) {
    media.remove();
  } else if (dot) {
    dot.hidden = true;
    if (dot.classList.contains('is-on')) media.querySelector('.media__dot:not([hidden])').click();
  }
}

function emptyState() {
  return {
    version: STATE_VERSION,
    program: { days: defaultDays(), programId: 'home', level: 'base' },
    sessions: [],
    active: null,
    lastDayId: null,
    weeklyGoal: 2,
    weekPlan: null,
    onboarded: false,
    mainSkill: 'handstand',
    skills: {},
    skillIntroSeen: false
  };
}

const REMOVED_SKILL_STEPS = { planche: 2, 'back-lever': 1 };

/** Привязываем сохранённый прогресс к прежнему рабочему упражнению. */
function migrateProgram(raw) {
  const program = raw.program || {};
  const legacySteps = !(raw.version >= 3);
  raw.version = STATE_VERSION;

  // программа, собранная из старого шаблона: привязки к каталогу нет,
  // дни остаются как есть, упражнения получают карточку по названию
  program.programId = typeof program.programId === 'string' ? program.programId : null;
  if (!LEVEL_IDS.includes(program.level)) program.level = 'base';

  raw.mainSkill = skillById(raw.mainSkill) ? raw.mainSkill : 'handstand';
  raw.skillIntroSeen = !!raw.skillIntroSeen;
  if (!raw.skills || typeof raw.skills !== 'object' || Array.isArray(raw.skills)) raw.skills = {};
  SKILLS.forEach((skill) => {
    const saved = raw.skills[skill.id];
    const oldStep = saved && Number.isInteger(saved.step) ? saved.step : 0;
    const offset = legacySteps ? (REMOVED_SKILL_STEPS[skill.id] || 0) : 0;
    const step = Math.max(0, Math.min(skill.steps.length - 1, oldStep - offset));
    raw.skills[skill.id] = { step, mastered: !!(saved && saved.mastered && step === skill.steps.length - 1) };
  });

  return program;
}

function normalizeState(raw) {
  if (!raw || !raw.program || !Array.isArray(raw.program.days)) return emptyState();
  raw.sessions = Array.isArray(raw.sessions) ? raw.sessions : [];
  const program = migrateProgram(raw);
  raw.program = program;
  raw.program.days.forEach((day) => {
    day.id = day.id || uid();
    day.name = day.name || 'День';
    day.exercises = Array.isArray(day.exercises) ? day.exercises : [];
    if (typeof day.countsForPlan !== 'boolean') day.countsForPlan = defaultCountsForPlan(day.name);
    day.exercises.forEach((ex) => {
      ex.id = ex.id || uid();
      ex.name = ex.name || 'Упражнение';
      ex.sets = Math.max(1, Math.min(12, parseInt(ex.sets, 10) || 3));
      ex.type = ex.type || (ex.unit === 'сек' ? 'time' : 'reps');
      if (!EX_TYPES.some((t) => t.id === ex.type)) ex.type = 'reps';
      ex.unit = typeUnit(ex.type);
      // v1 → v2: карточка упражнения ищется по названию, диапазон и отдых
      if (typeof ex.libId !== 'string') ex.libId = libIdByName(ex.name) || '';
      if (!ex.libId) ex.libId = libIdByName(ex.name) || '';
      if (typeof ex.reps !== 'string') ex.reps = '';
      if (typeof ex.per !== 'string') ex.per = '';
      if (typeof ex.note !== 'string') ex.note = '';
      const restSec = parseInt(ex.rest, 10);
      ex.rest = Number.isFinite(restSec) && restSec >= 30 ? Math.min(600, restSec) : 90;
      normalizeRunExercise(ex, day.name);
    });
  });
  if (program.programId === 'skills' && raw.program.days.some((day) => day.exercises.some((ex) =>
    isSkillSlot(ex) && ['wrist-prep', 'scap-pushup', 'shoulder-prep'].includes(ex.libId)))) {
    syncSkillDays(program, raw);
  }
  raw.sessions.forEach((s) => {
    s.entries = Array.isArray(s.entries) ? s.entries : [];
    s.entries.forEach((e) => {
      e.sets = Array.isArray(e.sets) ? e.sets : [];
      e.type = e.type || (e.unit === 'сек' ? 'time' : 'reps');
      if (!EX_TYPES.some((t) => t.id === e.type)) e.type = 'reps';
      if (!e.unit) e.unit = typeUnit(e.type);
      if (typeof e.libId !== 'string') e.libId = libIdByName(e.name) || '';
      normalizeRunEntry(e, s.dayName);
    });
    if (typeof s.note !== 'string') s.note = '';
    if (typeof s.duration !== 'number') s.duration = 0;
    if (typeof s.countsForPlan !== 'boolean') {
      const day = raw.program.days.find((d) => d.id === s.dayId);
      s.countsForPlan = day ? day.countsForPlan !== false : defaultCountsForPlan(s.dayName);
    }
  });
  if (raw.active && !Array.isArray(raw.active.entries)) raw.active = null;
  if (raw.active) {
    raw.active.entries.forEach((entry) => {
      if (typeof entry.libId !== 'string') entry.libId = libIdByName(entry.name) || '';
      if (!Number.isFinite(parseInt(entry.rest, 10))) entry.rest = 90;
      normalizeRunEntry(entry, raw.active.dayName);
    });
  }
  if (raw.active && typeof raw.active.countsForPlan !== 'boolean') {
    const day = raw.program.days.find((d) => d.id === raw.active.dayId);
    raw.active.countsForPlan = day ? day.countsForPlan !== false : defaultCountsForPlan(raw.active.dayName);
  }
  // цель по силовым: у старых версий поля нет — ставим 3 и не считаем это первым запуском
  raw.weeklyGoal = clampWeekGoal(raw.weeklyGoal);
  // дни недели: теперь в каждой ячейке массив id — в один день можно поставить
  // несколько тренировок (ЛФК, бег, силовая). Старый формат «один id или null» тоже понятен
  const knownIds = new Set(program.days.map((day) => day.id));
  const rawPlan = Array.isArray(raw.weekPlan) && raw.weekPlan.length === 7 ? raw.weekPlan : null;
  const wasMulti = !!rawPlan && rawPlan.every((cell) => Array.isArray(cell));
  const savedPlan = rawPlan ? rawPlan.map((cell) => {
    const ids = Array.isArray(cell) ? cell : (cell ? [cell] : []);
    return ids.filter((id, i) => id && knownIds.has(id) && ids.indexOf(id) === i);
  }) : null;
  raw.weekPlan = savedPlan && (wasMulti || savedPlan.some((cell) => cell.length))
    ? savedPlan
    : buildWeekPlan(program.days, program.programId, raw.weeklyGoal);
  if (typeof raw.onboarded !== 'boolean') raw.onboarded = raw.sessions.length > 0;
  return raw;
}

function load() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return normalizeState(emptyState());
    return normalizeState(JSON.parse(raw));
  } catch (err) {
    console.error('Iron Tracker: не смог загрузить данные', err && err.stack ? err.stack : err);
    return normalizeState(emptyState());
  }
}

function save() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (err) {
    toast('Не смог сохранить: хранилище браузера переполнено');
  }
}

const state = load();
const ui = {
  tab: 'workout',
  pickDayId: null,
  progressExerciseKey: null,
  progressRange: '90',
  programTab: 'mine',
  tplId: null,
  level: null,
  exCard: null,
  drag: null,
  openDays: new Set(),
  onbStep: 1,
  weekPick: null,
  onb: { exp: 'new', place: 'home', aim: 'form', freq: 2 }
};

/* диплинк на вкладку: index.html?tab=progress */
(function initTabFromUrl() {
  try {
    const params = new URLSearchParams(window.location.search || '');
    const t = params.get('tab') || String(window.location.hash || '').replace('#', '');
    if (['workout', 'progress', 'history', 'program'].indexOf(t) >= 0) ui.tab = t;
  } catch (e) {}
})();

/* ---------- тема ---------- */
function loadTheme() {
  try { return localStorage.getItem(THEME_KEY) || 'light'; } catch (e) { return 'light'; }
}
function saveTheme(value) {
  try { localStorage.setItem(THEME_KEY, value); } catch (e) {}
}
function applyTheme(value) {
  const isDark = value === 'dark';
  document.documentElement.classList.toggle('theme-dark', isDark);
  document.body.classList.toggle('theme-dark', isDark);
  const btn = $('#theme-toggle');
  if (btn) btn.innerHTML = icon(isDark ? 'sun' : 'moon');
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', isDark ? '#0a0a0b' : '#ffffff');
}

/* ---------- запросы к данным ---------- */
function dayById(id) {
  return state.program.days.find((day) => day.id === id) || null;
}

function selectedDayId() {
  if (ui.pickDayId && dayById(ui.pickDayId)) return ui.pickDayId;
  if (state.lastDayId && dayById(state.lastDayId)) return state.lastDayId;
  return state.program.days.length ? state.program.days[0].id : null;
}

function lastSessionByDay(dayId) {
  for (let i = state.sessions.length - 1; i >= 0; i -= 1) {
    if (state.sessions[i].dayId === dayId) return state.sessions[i];
  }
  return null;
}

/** ссылка на упражнение для сравнения с историей: id + имя + тип */
function exRef(ref) {
  if (typeof ref === 'string') {
    const ex = findProgramExercise(ref);
    return { id: ref, name: ex ? ex.name : '', type: ex ? exType(ex) : '' };
  }
  return {
    id: ref ? (ref.id || ref.exerciseId || '') : '',
    name: ref && ref.name ? ref.name : '',
    type: ref ? exType(ref) : ''
  };
}

/** запись истории относится к упражнению: по id или, если день пересоздали, по имени и типу */
function entryMatches(entry, ref, type) {
  if (!entry || !ref) return false;
  const wantType = type || ref.type;
  if (ref.id && entry.exerciseId === ref.id && (!wantType || exType(entry) === wantType)) return true;
  return !!ref.name && normName(entry.name) === normName(ref.name)
    && (!wantType || exType(entry) === wantType);
}

/** последняя тренировка, где это упражнение реально делалось */
function prevEntry(ref) {
  const target = exRef(ref);
  for (let i = state.sessions.length - 1; i >= 0; i -= 1) {
    const entry = state.sessions[i].entries.find((item) => entryMatches(item, target));
    if (entry && entry.sets.some((set) => num(set.reps) > 0)) return { session: state.sessions[i], entry };
  }
  return null;
}

const sumSets = (sets) => sets.reduce((acc, set) => acc + num(set.reps), 0);

/** разбор тренировки по типам: повторы, секунды, километры + общее время «Бега» */
function sessionTotals(session) {
  const out = { reps: 0, secs: 0, dist: 0, time: 0 };
  session.entries.forEach((entry) => {
    const type = exType(entry);
    if (type === 'run') {
      const st = runStats(entry.sets);
      out.dist += st.dist;
      out.time += st.time;
    } else if (type === 'time') {
      out.secs += sumSets(entry.sets);
    } else {
      out.reps += sumSets(entry.sets);
    }
  });
  return out;
}

/** что писать крупным числом в истории и на дашборде: повторы, километры или время */
function sessionHeadline(session) {
  const t = sessionTotals(session);
  if (t.reps > 0) return { value: fmtNum(t.reps), unit: timeOnlySession(session) ? 'секунд' : 'повторов' };
  if (t.dist > 0) return { value: fmtKm(t.dist), unit: 'км' };
  const secs = t.secs + t.time;
  if (secs > 0) return { value: fmtClock(secs), unit: 'мин:сек' };
  return { value: '0', unit: '' };
}

/** уникальные упражнения по названию (без дублей в дропдауне) */
function allExercises() {
  const map = new Map();
  const add = (name) => {
    const clean = String(name == null ? '' : name).trim() || 'Упражнение';
    const key = clean.toLowerCase();
    if (!map.has(key)) map.set(key, { key, name: clean });
  };
  state.program.days.forEach((day) => day.exercises.forEach((ex) => add(ex.name)));
  state.sessions.forEach((session) => session.entries.forEach((entry) => add(entry.name)));
  return Array.from(map.values());
}

function sessionsSince(days) {
  const from = dayStart(new Date());
  from.setDate(from.getDate() - (days - 1));
  return state.sessions.filter((s) => new Date(s.date) >= from);
}

/** идёт ли тренировка в зачёт недельного плана силовых.
    Приоритет — текущая настройка дня (выключил ЛФК-день → кольцо сразу честное),
    снимок в самой тренировке нужен, если день из программы уже удалили. */
function sessionCountsForPlan(session) {
  const day = state.program.days.find((d) => d.id === session.dayId);
  if (day && typeof day.countsForPlan === 'boolean') return day.countsForPlan;
  if (typeof session.countsForPlan === 'boolean') return session.countsForPlan;
  return defaultCountsForPlan(session.dayName);
}

/** все ли упражнения тренировки на время (тогда сумма — это секунды) */
const timeOnlySession = (session) => session.entries.length > 0
  && session.entries.every((entry) => exType(entry) === 'time');

function weeklyDone() {
  const from = weekStart(new Date());
  return state.sessions.filter((s) => new Date(s.date) >= from && sessionCountsForPlan(s)).length;
}

function streakWeeks() {
  if (!state.sessions.length) return 0;
  const set = new Set(state.sessions.map((s) => weekIndex(new Date(s.date))));
  const now = weekIndex(new Date());
  let start = set.has(now) ? now : (set.has(now - 1) ? now - 1 : null);
  if (start === null) return 0;
  let n = 0;
  for (let w = start; set.has(w); w -= 1) n += 1;
  return n;
}

/** очки упражнения: больше — лучше. Для «Бега» — скорость, для веса — тоннаж */
function entryScore(entry) {
  const type = exType(entry);
  if (type === 'run') {
    const st = runStats(entry.sets);
    return st.time > 0 && st.dist > 0 ? (st.dist / st.time) * 1000000 : 0;
  }
  if (type === 'weight') return Math.round(tonnage(entry.sets));
  return sumSets(entry.sets);
}

/** лучший результат упражнения до этой тренировки; сравниваем только записи того же типа учёта */
function bestForExercise(ref, type) {
  const target = exRef(ref);
  return state.sessions.reduce((best, s) => {
    const entry = s.entries.find((e) => entryMatches(e, target, type) && exType(e) === type);
    if (!entry) return best;
    return Math.max(best, entryScore(entry));
  }, 0);
}

/** есть ли с чем сравнивать: упражнение этого типа уже делали раньше */
function everDone(ref, type) {
  const target = exRef(ref);
  return state.sessions.some((s) => s.entries.some((e) => entryMatches(e, target, type)
    && exType(e) === type && e.sets.some((set) => num(set.reps) > 0)));
}

/* ---------- тост ---------- */
let toastTimer = null;
let toastHideTimer = null;
function toast(message) {
  const el = $('#toast');
  if (!el) return;
  el.textContent = message;
  el.hidden = false;
  clearTimeout(toastTimer);
  clearTimeout(toastHideTimer);
  requestAnimationFrame(() => el.classList.add('is-on'));
  const ms = Math.min(6000, 2600 + message.length * 28);
  toastTimer = setTimeout(() => {
    el.classList.remove('is-on');
    toastHideTimer = setTimeout(() => { el.hidden = true; }, 220);
  }, ms);
}

/* ---------- конфетти ---------- */
function confetti() {
  const canvas = $('#confetti');
  if (!canvas || !canvas.getContext) return;
  canvas.hidden = false;
  const ctx = canvas.getContext('2d');
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = canvas.clientWidth || window.innerWidth;
  const h = canvas.clientHeight || window.innerHeight;
  canvas.width = Math.floor(w * dpr);
  canvas.height = Math.floor(h * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const colors = ['#131315', '#0f9d63', '#3ddc97', '#8b8b95', '#e7f8ef'];
  const parts = Array.from({ length: 90 }, () => ({
    x: w / 2 + (Math.random() - 0.5) * 90,
    y: h * 0.34,
    vx: (Math.random() - 0.5) * 8,
    vy: -Math.random() * 10 - 2,
    r: 2 + Math.random() * 3,
    c: colors[Math.floor(Math.random() * colors.length)],
    rot: Math.random() * 6.28,
    vr: (Math.random() - 0.5) * 0.32
  }));

  const t0 = performance.now();
  (function loop(t) {
    const dt = Math.min(32, t - t0) / 16.6 || 1;
    ctx.clearRect(0, 0, w, h);
    parts.forEach((p) => {
      p.vy += 0.3 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.vr * dt;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.globalAlpha = Math.max(0, 1 - (t - t0) / 1900);
      ctx.fillStyle = p.c;
      ctx.fillRect(-p.r, -p.r * 0.6, p.r * 2, p.r * 1.2);
      ctx.restore();
    });
    if (t - t0 < 1900) {
      requestAnimationFrame(loop);
    } else {
      ctx.clearRect(0, 0, w, h);
      canvas.hidden = true;
    }
  })(t0);
}

/* ---------- таймер отдыха между подходами ---------- */
const REST_KEY = 'iron_tracker_rest';
const REST_CHOICES = [60, 90, 120];
const rest = { endsAt: 0, total: 0, tick: null, auto: 0 };

(function loadRestPrefs() {
  try {
    const raw = localStorage.getItem(REST_KEY);
    if (!raw) return;
    const value = JSON.parse(raw);
    if (value && typeof value.auto === 'number') rest.auto = Math.max(0, Math.min(600, value.auto));
  } catch (e) {}
})();

function saveRestPrefs() {
  try { localStorage.setItem(REST_KEY, JSON.stringify({ auto: rest.auto })); } catch (e) {}
}

const restLeft = () => (rest.endsAt ? Math.max(0, Math.ceil((rest.endsAt - Date.now()) / 1000)) : 0);

/** короткий сигнал: три тона через WebAudio (без файлов) */
let audioCtx = null;
function beep() {
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    audioCtx = audioCtx || new AC();
    if (audioCtx.state === 'suspended') audioCtx.resume();
    [0, 0.22, 0.44].forEach((delay) => {
      const t = audioCtx.currentTime + delay;
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(880, t);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.28, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.17);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(t);
      osc.stop(t + 0.19);
    });
  } catch (e) {}
}

function vibrate(pattern) {
  try {
    if (navigator.vibrate) navigator.vibrate(pattern);
  } catch (e) {}
}

function restBarInner() {
  if (rest.endsAt) {
    return '<span class="rest__label">Отдых</span>'
      + '<span class="rest__time" id="rest-time">' + fmtClock(restLeft()) + '</span>'
      + '<div class="spacer"></div>'
      + '<button class="chip" data-action="rest-plus">+15с</button>'
      + '<button class="chip chip--ghost" data-action="rest-stop">' + icon('x') + 'Стоп</button>';
  }
  return '<span class="rest__label">Отдых</span>'
    + REST_CHOICES.map((sec) => (
      '<button class="chip" data-action="rest-start" data-sec="' + sec + '">' + sec + 'с</button>'
    )).join('')
    + '<div class="spacer"></div>'
    + '<button class="chip chip--ghost' + (rest.auto ? ' is-on' : '') + '" data-action="rest-auto"'
    + ' aria-pressed="' + (rest.auto ? 'true' : 'false') + '" title="Автостарт отдыха после подхода">'
    + icon('zap') + (rest.auto ? rest.auto + 'с' : 'авто') + '</button>';
}

function paintRestBar() {
  const bar = $('#rest-bar');
  if (!bar) return;
  bar.innerHTML = restBarInner();
  hydrateIcons(bar);
}

function restStart(sec) {
  const value = Math.max(5, Math.min(1800, Math.round(num(sec)) || 90));
  rest.endsAt = Date.now() + value * 1000;
  rest.total = value;
  if (!rest.tick) rest.tick = setInterval(restTick, 300);
  paintRestBar();
}

function restStop() {
  rest.endsAt = 0;
  rest.total = 0;
  if (rest.tick) { clearInterval(rest.tick); rest.tick = null; }
  paintRestBar();
}

function restAdd(sec) {
  if (!rest.endsAt) return;
  rest.endsAt += sec * 1000;
  const el = $('#rest-time');
  if (el) el.textContent = fmtClock(restLeft());
}

function restTick() {
  if (!rest.endsAt) {
    if (rest.tick) { clearInterval(rest.tick); rest.tick = null; }
    return;
  }
  const left = restLeft();
  const el = $('#rest-time');
  if (el) el.textContent = fmtClock(left);
  if (left <= 0) restFinish();
}

function restFinish() {
  rest.endsAt = 0;
  if (rest.tick) { clearInterval(rest.tick); rest.tick = null; }
  paintRestBar();
  vibrate([180, 90, 180]);
  beep();
  toast('⏱ Отдых закончился — пошли дальше');
}

/** подход заполнен: автостарт или подсветка кнопок отдыха;
 *  отдых берём из упражнения (2–3 мин для базы, 60–90 с для изоляции) */
function afterSetFilled(entry) {
  if (rest.endsAt) return;
  if (rest.auto) {
    const planned = entry && num(entry.rest) >= 30 ? Math.round(num(entry.rest)) : rest.auto;
    restStart(planned);
    return;
  }
  const bar = $('#rest-bar');
  if (!bar) return;
  bar.classList.remove('is-flash');
  void bar.offsetWidth;
  bar.classList.add('is-flash');
}

function toggleRestAuto() {
  rest.auto = rest.auto ? 0 : 90;
  saveRestPrefs();
  paintRestBar();
  toast(rest.auto ? 'Автоотдых: ' + rest.auto + ' с после подхода' : 'Автоотдых выключен');
}

/* ---------- секундомер ---------- */
const SW_KEY = 'iron_tracker_stopwatch';
const sw = { start: 0, acc: 0, running: false };

(function loadStopwatch() {
  try {
    const raw = localStorage.getItem(SW_KEY);
    if (!raw) return;
    const value = JSON.parse(raw);
    if (!value) return;
    sw.acc = Math.max(0, Math.min(24 * 3600 * 1000, num(value.acc)));
    sw.start = Math.max(0, num(value.start));
    sw.running = !!value.running && sw.start > 0 && sw.start <= Date.now();
  } catch (e) {}
})();

function swPersist() {
  try {
    localStorage.setItem(SW_KEY, JSON.stringify({ acc: Math.round(sw.acc), start: sw.running ? sw.start : 0, running: sw.running }));
  } catch (e) {}
}

/** сколько миллисекунд натикало: база + текущий отрезок, если идёт */
const swElapsed = () => Math.max(0, sw.acc + (sw.running ? Date.now() - sw.start : 0));

/** «0:00,0» до часа, дальше «1:02:03» */
function fmtStopwatch(ms) {
  const total = Math.max(0, Math.floor(num(ms) / 1000));
  const tenth = Math.floor((Math.max(0, ms) % 1000) / 100);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h) return h + ':' + String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
  return m + ':' + String(s).padStart(2, '0') + ',' + tenth;
}

/** панель секундомера в закреплённой нижней плашке */
function swBarInner() {
  const time = '<span class="sw__time tnum" id="sw-time">' + fmtStopwatch(swElapsed()) + '</span>';
  if (sw.running) {
    return '<span class="sw__label" aria-hidden="true">' + icon('timer') + '</span>' + time
      + '<div class="spacer"></div>'
      + '<button class="chip chip--sm" data-action="sw-lap" aria-describedby="sw-destination">Круг</button>'
      + '<button class="chip chip--sm chip--ghost" data-action="sw-pause">' + icon('pause') + 'Пауза</button>';
  }
  const has = Math.round(swElapsed() / 1000) > 0;
  return '<span class="sw__label" aria-hidden="true">' + icon('timer') + '</span>' + time
    + '<div class="spacer"></div>'
    + (has ? '<button class="chip chip--sm chip--ghost" data-action="sw-reset" title="Сбросить">' + icon('x') + '</button>' : '')
    + '<button class="chip chip--sm" data-action="sw-apply" aria-describedby="sw-destination">В подход</button>'
    + '<button class="chip chip--sm chip--ghost" data-action="sw-start">' + icon('play') + (has ? 'Дальше' : 'Старт') + '</button>';
}

function paintSwBar() {
  const bar = $('#sw-bar');
  if (!bar) return;
  bar.innerHTML = swBarInner();
  hydrateIcons(bar);
  paintSwDestination();
}

function paintSwDestination() {
  const label = $('#sw-destination');
  if (!label) return;
  const button = $('#sw-bar [data-action="sw-lap"], #sw-bar [data-action="sw-apply"]');
  const target = swTargetSet();
  const hasTime = sw.running || Math.round(swElapsed() / 1000) > 0;
  const text = target ? 'Запись: «' + target.entry.name + '», подход ' + (target.si + 1)
    : 'Для записи нужен свободный подход на время или бег';
  label.textContent = text;
  label.title = text;
  label.hidden = !hasTime;
  if (button) {
    button.disabled = !target || !hasTime;
    button.title = text;
    button.classList.toggle('is-on', !sw.running && !button.disabled);
  }
}

/** только цифры, без перерисовки панели — чтобы не мигали кнопки */
function swTick() {
  const el = $('#sw-time');
  if (!el) return;
  el.textContent = fmtStopwatch(swElapsed());
}

function swStart() {
  if (sw.running) return;
  sw.start = Date.now();
  sw.running = true;
  swPersist();
  paintSwBar();
}

function swPause() {
  if (!sw.running) return;
  sw.acc = swElapsed();
  sw.start = 0;
  sw.running = false;
  swPersist();
  paintSwBar();
}

function swReset() {
  sw.acc = 0;
  sw.start = 0;
  sw.running = false;
  swPersist();
  paintSwBar();
}

/** Первый свободный подход, который учитывает секунды. */
function swTargetSet() {
  const active = state.active;
  if (!active) return null;
  for (let ei = 0; ei < active.entries.length; ei += 1) {
    const entry = active.entries[ei];
    const type = exType(entry);
    if (entry.skipped || (type !== 'time' && type !== 'run')) continue;
    for (let si = 0; si < entry.sets.length; si += 1) {
      if (!(num(entry.sets[si].reps) > 0)) return { ei, si, entry };
    }
  }
  return null;
}

/** записать натикавшее время в подход; keepRunning — круговой режим (отрезки) */
function swWrite(keepRunning) {
  const active = state.active;
  if (!active) {
    toast('Сначала начни тренировку');
    return false;
  }
  const sec = Math.round(swElapsed() / 1000);
  if (sec < 1) {
    toast('Секундомер пуст — нажми «Старт»');
    return false;
  }
  const target = swTargetSet();
  if (!target) {
    toast('Для записи нужен свободный подход на время или бег');
    return false;
  }
  const entry = target.entry;
  const set = entry.sets[target.si];
  set.reps = String(sec);
  const type = exType(entry);
  // «Бег»: если дистанция пустая — берём ту же, что была в этом подходе в прошлый раз
  if (type === 'run' && !(num(set.dist) > 0)) {
    const prev = prevEntry(entry);
    const was = prev && prev.entry.sets[target.si] ? num(prev.entry.sets[target.si].dist) : 0;
    if (was > 0) {
      set.dist = String(was);
      const input = setField('dist', target.ei, target.si);
      if (input) input.value = set.dist;
    }
  }
  syncClockInputs(target.ei, target.si, set.reps);
  refreshEntry(target.ei);
  save();

  sw.acc = 0;
  if (keepRunning) {
    sw.start = Date.now();
    sw.running = true;
  } else {
    sw.start = 0;
    sw.running = false;
  }
  swPersist();
  paintSwBar();
  toast('⏱ ' + fmtClock(sec) + ' → «' + entry.name + '», подход ' + (target.si + 1));
  if (!keepRunning) afterSetFilled(entry);
  return true;
}

/* ---------- тренировка ---------- */
function startSession(dayId) {
  const day = dayById(dayId);
  if (!day || !day.exercises.length) {
    toast('В этом дне нет упражнений — добавь в «Программе»');
    return;
  }
  state.active = {
    id: uid(),
    date: new Date().toISOString(),
    startedAt: Date.now(),
    dayId: day.id,
    dayName: day.name,
    countsForPlan: day.countsForPlan !== false,
    entries: day.exercises.map((ex) => {
      const type = exType(ex);
      // «Бег»: дистанцию подставляем заранее — из программы, а если там пусто, с прошлого раза
      const prev = type === 'run' ? prevEntry(ex) : null;
      const prevSets = prev ? prev.entry.sets : [];
      const planned = num(ex.dist);
      return {
        exerciseId: ex.id,
        libId: ex.libId || '',
        name: ex.name,
        type,
        unit: typeUnit(type),
        plan: planLine(ex),
        reps: ex.reps || '',
        per: ex.per || '',
        rest: Math.max(30, Math.min(600, parseInt(ex.rest, 10) || 90)),
        skipped: false,
        sets: Array.from({ length: ex.sets }, (_, i) => {
          const set = { reps: '', weight: '' };
          if (type === 'run') {
            const wasDist = prevSets[i] ? num(prevSets[i].dist) : 0;
            set.dist = planned > 0 ? String(ex.dist) : (wasDist > 0 ? String(wasDist) : '');
          }
          return set;
        })
      };
    })
  };
  state.lastDayId = day.id;
  ui.tab = 'workout';
  save();
  render();
}

function collectEntries() {
  const active = state.active;
  if (!active) return [];
  return active.entries
    .map((entry) => ({
      exerciseId: entry.exerciseId,
      libId: entry.libId || '',
      name: entry.name,
      type: exType(entry),
      unit: typeUnit(exType(entry)),
      plan: entry.plan || '',
      sets: entry.sets
        .filter((set) => num(set.reps) > 0)
        .map((set) => {
          const out = { reps: num(set.reps), weight: num(set.weight) ? num(set.weight) : '' };
          if (exType(entry) === 'run') out.dist = num(set.dist) ? num(set.dist) : '';
          return out;
        })
    }))
    .filter((entry) => entry.sets.length);
}

function finishSession() {
  const active = state.active;
  if (!active) return;
  if (!collectEntries().length) {
    toast('Пусто — ничего не записал. Отмени тренировку, если это ошибка');
    return;
  }
  openNoteModal();
}

function countRecords(entries) {
  // сравнение с лучшим результатом ДО этой тренировки; первый раз за упражнение — не рекорд
  return entries.reduce((acc, entry) => {
    const type = exType(entry);
    if (!everDone(entry, type)) return acc;
    return entryScore(entry) > bestForExercise(entry, type) ? acc + 1 : acc;
  }, 0);
}

function saveSession() {
  const active = state.active;
  if (!active) return;
  const entries = collectEntries();
  if (!entries.length) return;

  const noteInput = $('#note-input');
  const note = noteInput ? noteInput.value.trim() : '';
  const records = countRecords(entries);

  const session = {
    id: active.id,
    date: active.date,
    dayId: active.dayId,
    dayName: active.dayName,
    countsForPlan: active.countsForPlan !== false,
    entries,
    note,
    duration: Date.now() - active.startedAt
  };

  state.sessions.push(session);
  state.active = null;
  state.lastDayId = active.dayId;
  restStop();
  swReset();
  save();
  closeNoteModal();

  const head = sessionHeadline(session);
  const total = head.value + (head.unit ? ' ' + head.unit : '');
  render();

  if (records > 0) {
    confetti();
    const word = records === 1 ? 'рекорд' : (records < 5 ? 'рекорда' : 'рекордов');
    toast('🔥 ' + records + ' ' + word + ' · ' + total);
  } else {
    toast('Записано: ' + total + ' · ' + fmtElapsed(session.duration));
  }
}

function cancelSession() {
  askConfirm({
    title: 'Отменить тренировку?',
    text: 'Всё, что уже ввёл в подходах, не сохранится.',
    okText: 'Отменить тренировку',
    danger: true,
    onOk() {
      state.active = null;
      restStop();
      swReset();
      save();
      render();
    }
  });
}

function openNoteModal() {
  const modal = $('#note-modal');
  const noteInput = $('#note-input');
  if (!modal || !noteInput) return;
  noteInput.value = '';
  modal.hidden = false;
  setTimeout(() => { try { noteInput.focus(); } catch (e) {} }, 70);
}

function closeNoteModal() {
  const modal = $('#note-modal');
  if (modal) modal.hidden = true;
}

/* ---------- модалка подтверждения ---------- */
let confirmAction = null;

function askConfirm(opts) {
  const modal = $('#confirm-modal');
  const title = $('#confirm-title');
  const text = $('#confirm-text');
  const ok = $('#confirm-ok');
  if (!modal || !title || !text || !ok) return;
  title.textContent = opts.title || 'Подтверди';
  text.textContent = opts.text || '';
  ok.textContent = opts.okText || 'Ок';
  ok.classList.toggle('btn--danger', !!opts.danger);
  ok.classList.toggle('btn--primary', !opts.danger);
  confirmAction = opts.onOk || null;
  modal.hidden = false;
}

function closeConfirm() {
  const modal = $('#confirm-modal');
  if (modal) modal.hidden = true;
  confirmAction = null;
}

function runConfirm() {
  const fn = confirmAction;
  closeConfirm();
  if (typeof fn === 'function') fn();
}

/* ---------- программы: открыть, применить, карточка упражнения ---------- */
let pendingProgram = null;

/** страница программы: описание, расписание, дни, уровень */
function openProgram(id) {
  const program = programById(id);
  if (!program) return;
  ui.tab = 'program';
  ui.tplId = id;
  ui.level = null;
  render();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function closeProgram() {
  ui.tplId = null;
  ui.level = null;
  render();
}

function programLevelFor(program) {
  const level = ui.level || (state.program.programId === program.id ? state.program.level : '');
  const allowed = program.levels || LEVEL_IDS;
  if (LEVEL_IDS.includes(level) && allowed.indexOf(level) >= 0) return level;
  return allowed.indexOf('base') >= 0 ? 'base' : allowed[0];
}

/** ставит программу в состояние: дни, уровень, план недели */
function applyProgramToState(program, level) {
  const lvl = (program.levels || LEVEL_IDS).indexOf(level) >= 0 ? level : 'base';
  // та же программа: упражнение с тем же id библиотеки сохраняет свой id,
  // чтобы «прошлый раз» и рекорды не обнулялись при смене уровня
  const oldIds = new Map();
  if (state.program.programId === program.id) {
    state.program.days.forEach((day) => day.exercises.forEach((ex) => {
      if (ex.libId && !oldIds.has(ex.libId)) oldIds.set(ex.libId, ex.id);
    }));
  }
  const days = daysFromProgram(program, lvl, programCtx());
  days.forEach((day) => day.exercises.forEach((ex) => {
    if (oldIds.has(ex.libId)) ex.id = oldIds.get(ex.libId);
  }));
  state.program = { days, programId: program.id, level: lvl };
  state.lastDayId = state.program.days.length ? state.program.days[0].id : null;
  state.weekPlan = buildWeekPlan(days, program.id, program.goal || state.weeklyGoal);
  state.weeklyGoal = planGoal(state.weekPlan, days);
  ui.openDays.clear();
}

function applyProgram(program, level) {
  const lvl = (program.levels || LEVEL_IDS).indexOf(level) >= 0 ? level : 'base';
  // калистеника: сначала выбор элемента и объяснение, потом применение
  if (program.id === 'skills' && !state.skillIntroSeen) {
    openSkillIntro(lvl, 'apply');
    return;
  }
  const hadDays = state.program.days.length > 0;
  const apply = () => {
    applyProgramToState(program, lvl);
    save();
    ui.programTab = 'mine';
    ui.tplId = null;
    ui.level = null;
    render();
    toast('Программа «' + program.name + '» · ' + levelName(lvl) + (program.goal ? ' · план ' + program.goal : ''));
  };

  if (!hadDays) {
    apply();
    return;
  }
  askConfirm({
    title: 'Заменить программу?',
    text: 'Текущие дни программы заменятся на «' + program.name + '». История тренировок и записи останутся.',
    okText: 'Заменить',
    danger: true,
    onOk: apply
  });
}

/** добавляет дни программы к моим дням, не трогая остальные */
function addProgramToDays(program, level) {
  const lvl = (program.levels || LEVEL_IDS).indexOf(level) >= 0 ? level : 'base';
  const fresh = daysFromProgram(program, lvl, programCtx());
  let added = 0;
  fresh.forEach((day) => {
    const exists = state.program.days.some((item) => item.src === program.id && item.srcKey === day.srcKey
      && normName(item.name) === normName(day.name));
    if (exists) return;
    state.program.days.push(day);
    added += 1;
  });
  save();
  ui.programTab = 'mine';
  ui.tplId = null;
  ui.level = null;
  render();
  window.scrollTo({ top: 0, behavior: 'smooth' });
  toast(added
    ? 'Дни «' + program.name + '» добавлены — расставь их по дням недели'
    : 'Дни «' + program.name + '» уже есть в твоей программе');
}

function isSkillSlot(ex) {
  return (ex.note || '').startsWith('ступень:');
}

/** Обновляем упражнения ступени в двух днях программы, сохраняя остальной план. */
function syncSkillDays(program, ctx) {
  const fresh = daysFromProgram(programById('skills'), program.level, ctx);
  program.days.forEach((day) => {
    const target = fresh.find((item) => item.key === day.key);
    if (!target) return;
    const position = day.exercises.findIndex(isSkillSlot);
    const old = day.exercises[position];
    const [next, ...base] = target.exercises;
    if (old && old.libId === next.libId) {
      old.note = next.note;
      return;
    }
    const matching = day.exercises.findIndex((ex) => ex.libId === next.libId);
    if (matching >= 0) next.id = day.exercises[matching].id;
    const restored = old && base.find((ex) => ex.libId === old.libId);
    const replacement = [next];
    if (restored && !day.exercises.some((ex) => ex !== old && ex.libId === restored.libId)) {
      replacement.push({ ...restored, id: old.id });
    }
    if (old) day.exercises.splice(position, 1, ...replacement);
    else day.exercises.unshift(next);
    if (matching >= 0) {
      const duplicate = day.exercises.findIndex((ex) => ex !== next && ex.id === next.id);
      if (duplicate >= 0) day.exercises.splice(duplicate, 1);
    }
  });
}

function refreshSkillProgram() {
  if (state.program.programId === 'skills') syncSkillDays(state.program, programCtx());
}

/** упражнение программы по id — для карточки из тренировки или списка */
function findProgramExercise(exId) {
  if (!exId) return null;
  for (let i = 0; i < state.program.days.length; i += 1) {
    const ex = state.program.days[i].exercises.find((item) => item.id === exId);
    if (ex) return ex;
  }
  const entry = state.active && state.active.entries.find((item) => item.exerciseId === exId);
  return entry || null;
}

/** переименование упражнения программы подтягивает историю и активную тренировку с тем же id */
function renameExercise(ex, newName) {
  if (!ex || ex.name === newName) return;
  ex.name = newName;
  const apply = (entry) => { if (entry.exerciseId === ex.id) entry.name = newName; };
  state.sessions.forEach((session) => session.entries.forEach(apply));
  if (state.active) state.active.entries.forEach(apply);
}

/** карточка упражнения: медиа, техника, ошибки, мышцы, оборудование */
function openExCard(libId, exId, plan) {
  const lib = exById(libId) || (exId ? exById((findProgramExercise(exId) || {}).libId) : null);
  if (!lib) {
    toast('Карточка этого упражнения пока не заполнена');
    return;
  }
  ui.exCard = { libId: lib.id, exId: exId || null, plan: plan || null };
  paintExCard();
}

function closeExCard() {
  const modal = $('#ex-modal');
  if (modal) modal.hidden = true;
  ui.exCard = null;
}

function paintExCard() {
  const modal = $('#ex-modal');
  const body = $('#ex-body');
  if (!modal || !body || !ui.exCard) return;
  const lib = exById(ui.exCard.libId);
  if (!lib) { closeExCard(); return; }

  const ex = ui.exCard.exId ? findProgramExercise(ui.exCard.exId) : (ui.exCard.plan || null);
  const plan = ex ? ''
    + '<div class="planline">'
    + '<span class="planline__main">' + esc(planLine(ex)) + '</span>'
    + (ex.rest ? '<span class="planline__rest">' + icon('timer') + 'отдых ' + restText(ex.rest) + '</span>' : '')
    + '</div>' : '';

  const ready = ex ? progressHint(ex) : null;

  const steps = lib.steps.map((step, i) => '<li><span>' + (i + 1) + '</span>' + esc(step) + '</li>').join('');
  const mistakes = lib.mistakes.map((item) => '<li>' + esc(item) + '</li>').join('');

  const extra = [];
  if (lib.easier) {
    const easier = exById(lib.easier);
    if (easier) extra.push('<b>Проще:</b> ' + esc(easier.name));
  }
  if (lib.harder) {
    const harder = exById(lib.harder);
    if (harder) extra.push('<b>Сложнее:</b> ' + esc(harder.name));
  }
  if (lib.alternatives) extra.push('<b>Если нет инвентаря:</b> ' + esc(lib.alternatives));
  if (lib.safety) extra.push('<b>Безопасность:</b> ' + esc(lib.safety));

  body.innerHTML = ''
    + '<div class="sheet__head">'
    + '<div class="sheet__titles"><span class="sheet__kicker">' + esc(patternLabel(lib.cat)) + '</span>'
    + '<h2 class="sheet__title" id="ex-title">' + esc(lib.name) + '</h2></div>'
    + '<button class="icon-btn icon-btn--ghost" data-action="close-excard" aria-label="Закрыть">' + icon('x') + '</button>'
    + '</div>'
    + mediaBlock(lib)
    + plan
    + (ready ? '<p class="ready">' + icon('trending') + esc(ready.text) + '</p>' : '')
    + '<p class="sheet__desc">' + esc(lib.short) + '</p>'
    + '<section class="sheet__block"><h3>Техника выполнения</h3><ol class="steps">' + steps + '</ol></section>'
    + '<section class="sheet__block"><h3>Частые ошибки</h3><ul class="mistakes">' + mistakes + '</ul></section>'
    + '<section class="sheet__block"><h3>Работающие мышцы</h3><p class="sheet__text">' + esc(lib.muscles) + '</p></section>'
    + '<section class="sheet__block"><h3>Оборудование</h3><p class="sheet__text">' + esc(lib.equipment) + '</p></section>'
    + (extra.length ? '<section class="sheet__block"><div class="sheet__text">' + extra.join('<br>') + '</div></section>' : '')
    + '<div class="modal__actions" style="margin-top:6px"><button class="btn btn--ghost" data-action="close-excard">Понятно</button></div>';

  modal.hidden = false;
  hydrateIcons(body);
}

/* ---------- прогрессия: когда пора усложнять ---------- */
/**
 * Двойная прогрессия: если во всех подходах прошлого раза сделал верхнюю
 * границу диапазона — предлагаем добавить вес или перейти на вариант сложнее.
 * Для статики — если уверенно держишь верхнюю границу времени.
 */
function progressHint(ex) {
  if (!ex || !ex.reps || isSkillSlot(ex)) return null;
  const range = rangeOf(ex.reps);
  if (!range) return null;
  const prev = prevEntry(ex);
  if (!prev) return null;
  const filled = prev.entry.sets.filter((set) => num(set.reps) > 0);
  if (!filled.length) return null;
  const all = filled.every((set) => num(set.reps) >= range.hi);
  if (!all || filled.length < 2) return null;

  const lib = libFor(ex);
  const weighted = exType(ex) === 'weight' || (lib && /штанг|гантел|тренаж|блок/.test(lib.equipment));
  if (exType(ex) === 'time') {
    return {
      text: 'Держишь ' + range.hi + ' секунд во всех подходах — можно переходить на следующую ступень',
      kind: 'step'
    };
  }
  return {
    text: weighted
      ? 'Все подходы по ' + range.hi + ' — пора добавить вес'
      : 'Все подходы по ' + range.hi + ' — пора усложнить вариант',
    kind: weighted ? 'weight' : 'step'
  };
}

/* ---------- калистеника: ступени элемента ---------- */

/** перейти на следующую ступень или вернуться на шаг назад */
function advanceSkill(delta) {
  if (state.active) {
    toast('Заверши тренировку, чтобы сменить ступень');
    return;
  }
  const skill = programSkill(null, programCtx());
  const stepIdx = skillStepIndex(skill, programCtx());
  const nextIdx = Math.max(0, Math.min(skill.steps.length - 1, stepIdx + delta));
  const finish = delta > 0 && nextIdx === stepIdx;
  if ((delta < 0 && nextIdx === stepIdx) || (finish && skillMastered(skill))) return;
  const step = skill.steps[stepIdx];
  const apply = () => {
    state.skills[skill.id] = { step: nextIdx, mastered: finish };
    if (!finish) refreshSkillProgram();
    save();
    render();
    if (ui.skillModal && ui.skillModal.mode === 'guide') paintSkillModal();
    toast(finish ? 'Элемент освоен: ' + skill.name : 'Ступень ' + (nextIdx + 1) + ' · ' + skill.steps[nextIdx].title);
  };

  if (delta > 0) {
    askConfirm({
      title: finish ? 'Элемент освоен?' : 'Ступень освоена?',
      text: step.criteria + (finish ? ' Отметь результат, когда уверенно выполняешь элемент.'
        : ' В следующей тренировке рабочим упражнением станет «' + skill.steps[nextIdx].title + '».'),
      okText: finish ? 'Отметить' : 'Перейти',
      onOk: apply
    });
  } else {
    askConfirm({
      title: 'Вернуться на шаг назад?',
      text: 'В следующей тренировке рабочим упражнением станет «' + skill.steps[nextIdx].title + '».',
      okText: 'Вернуться',
      onOk: apply
    });
  }
}

function skillMastered(skill) {
  return !!(state.skills[skill.id] && state.skills[skill.id].mastered);
}

function warmupTechnique(item) {
  return item.libId ? '<button class="link-btn warm-technique" data-action="ex-card" data-lib="'
    + esc(item.libId) + '">Как выполнять</button>' : '';
}

/** пропустить упражнение в тренировке: подходы остаются, но в историю не идут */
function toggleSkip(ei) {
  const active = state.active;
  const entry = active && active.entries[ei];
  if (!entry) return;
  const filled = entry.sets.filter((set) => num(set.reps) > 0).length;
  const flip = () => {
    entry.skipped = !entry.skipped;
    save();
    render();
    toast(entry.skipped ? '«' + entry.name + '» пропущено' : '«' + entry.name + '» снова в работе');
  };
  if (!entry.skipped && filled > 0) {
    askConfirm({
      title: 'Пропустить упражнение?',
      text: 'В подходах уже есть записи (' + filled + '). Они не попадут в историю, если пропустить упражнение.',
      okText: 'Пропустить',
      danger: true,
      onOk: flip
    });
    return;
  }
  flip();
}

/** блок на руки из карточки программы зала: бицепс и трицепс в оба дня */
function addArmsBlock() {
  const program = programById(state.program.programId);
  if (!program || !program.extra) {
    toast('Блок на руки есть только у программы «Всё тело в зале»');
    return;
  }
  let added = 0;
  program.extra.forEach((item) => {
    const lib = exById(item.ex);
    if (!lib) return;
    state.program.days.forEach((day) => {
      if (day.exercises.some((ex) => ex.libId === item.ex)) return;
      day.exercises.push({
        id: uid(),
        libId: item.ex,
        name: lib.name,
        sets: item.sets,
        type: item.type || 'weight',
        unit: typeUnit(item.type || 'weight'),
        reps: item.reps,
        per: '',
        rest: item.rest,
        note: '',
        dist: ''
      });
      added += 1;
    });
  });
  save();
  render();
  toast(added ? 'Добавлено упражнений на руки: ' + added : 'Блок на руки уже в программе');
}


/* ---------- выбор упражнения в прогрессе ---------- */
/** сколько тренировок содержит упражнение (по названию) */
function exerciseHistoryCount(key) {
  return state.sessions.reduce((acc, session) => (
    session.entries.some((entry) => normName(entry.name) === key && entry.sets.length) ? acc + 1 : acc
  ), 0);
}

function openExercisePicker() {
  const modal = $('#pick-modal');
  const search = $('#expick-search');
  if (!modal) return;
  modal.hidden = false;
  if (search) search.value = '';
  paintExercisePicker('');
  // клавиатуру не поднимаем: поиск получит фокус, только когда сам на него нажмёшь
}

function closeExercisePicker() {
  const modal = $('#pick-modal');
  if (modal) modal.hidden = true;
}

function paintExercisePicker(filter) {
  const list = $('#expick-list');
  if (!list) return;
  const q = normName(filter);
  const exercises = allExercises();
  const currentKey = ui.progressExerciseKey || (exercises[0] && exercises[0].key) || '';
  const items = exercises.filter((ex) => !q || normName(ex.name).indexOf(q) >= 0);

  list.innerHTML = items.length ? items.map((ex) => {
    const count = exerciseHistoryCount(ex.key);
    return '<button class="expick__row' + (ex.key === currentKey ? ' is-active' : '') + '"'
      + ' data-action="pick-exercise" data-key="' + esc(ex.key) + '"'
      + ' aria-pressed="' + (ex.key === currentKey ? 'true' : 'false') + '">'
      + '<span class="expick__row-body"><span class="expick__row-name">' + esc(ex.name) + '</span>'
      + '<span class="expick__row-meta">' + (count ? count + ' ' + plural(count, 'запись', 'записи', 'записей') : 'нет записей') + '</span></span>'
      + '<span class="expick__row-ok">' + (ex.key === currentKey ? icon('check') : '') + '</span>'
      + '</button>';
  }).join('') : '<p class="card__note">Ничего не нашёл. Попробуй другое название.</p>';
  hydrateIcons(list);
}

/* ---------- калистеника: выбор элемента и объяснение ступеней ---------- */
function openSkillIntro(level, source) {
  ui.skillModal = {
    mode: 'intro',
    level: level || currentLevel(),
    source: source || 'apply',
    pick: state.mainSkill || 'handstand'
  };
  paintSkillModal();
}

function openSkillGuide() {
  ui.skillModal = { mode: 'guide' };
  paintSkillModal();
}

function closeSkillModal() {
  const modal = $('#skill-modal');
  if (modal) modal.hidden = true;
  ui.skillModal = null;
}

function paintSkillModal() {
  const modal = $('#skill-modal');
  const body = $('#skill-body');
  if (!modal || !body || !ui.skillModal) return;
  body.innerHTML = ui.skillModal.mode === 'guide' ? skillGuideHtml() : skillIntroHtml();
  modal.hidden = false;
  hydrateIcons(body);
}

/** объяснение «как это работает» + выбор элемента */
function skillIntroHtml() {
  const m = ui.skillModal;
  const pick = skillById(m.pick) || SKILLS[0];
  const pickStep = skillStepIndex(pick, programCtx());
  const pickStepData = pick.steps[pickStep];

  const cards = SKILLS.map((skill) => {
    const step = skillStepIndex(skill, programCtx());
    const active = skill.id === pick.id;
    return '<button class="skillel' + (active ? ' is-active' : '') + '" data-action="skill-pick" data-id="' + skill.id + '"'
      + ' aria-pressed="' + (active ? 'true' : 'false') + '">'
      + '<span class="skillel__body"><b>' + esc(skill.name) + '</b>'
      + '<span class="skillel__meta">' + skill.steps.length + ' ' + plural(skill.steps.length, 'ступень', 'ступени', 'ступеней')
      + (skillMastered(skill) ? ' · освоен' : ' · сейчас ' + (step + 1)) + '</span></span>'
      + '<span class="skillel__check">' + (active ? icon('check') : '') + '</span>'
      + '</button>';
  }).join('');

  return ''
    + '<div class="sheet__head">'
    + '<div class="sheet__titles"><span class="sheet__kicker">Калистеника</span>'
    + '<h2 class="sheet__title">Выбери элемент</h2></div>'
    + '<button class="icon-btn icon-btn--ghost" data-action="close-skill" aria-label="Закрыть">' + icon('x') + '</button>'
    + '</div>'
    + '<ol class="skillhow">'
    + '<li><b>Разогрейся</b><span>Подготовка суставов есть в разминке каждой тренировки.</span></li>'
    + '<li><b>Отработай ступень</b><span>После разминки выполни рабочее упражнение на время или повторы.</span></li>'
    + '<li><b>Отметь результат</b><span>Когда выполнишь критерий с чистой техникой, отметь ступень. Рабочее упражнение сменится в следующей тренировке.</span></li>'
    + '</ol>'
    + '<div class="skillels">' + cards + '</div>'
    + '<div class="skillpick-note"><b>' + esc(pick.name) + ' · ступень ' + (pickStep + 1) + ' из ' + pick.steps.length + '</b>'
    + '<span>' + esc(pickStepData.title) + ' — ' + esc(pickStepData.criteria) + '</span></div>'
    + '<div class="modal__actions" style="margin-top:14px">'
    + '<button class="btn btn--ghost" data-action="close-skill">Позже</button>'
    + '<button class="btn btn--primary" data-action="skill-confirm">Начать путь</button>'
    + '</div>';
}

function skillProgressHtml(skill, idx) {
  const step = skill.steps[idx];
  const next = skill.steps[idx + 1];
  const mastered = skillMastered(skill);
  const plan = (item) => planLine({ sets: item.sets, reps: item.target });

  const ladder = skill.steps.map((item, i) => {
    const status = mastered || i < idx ? 'done' : (i === idx ? 'now' : (i === idx + 1 ? 'next' : 'lock'));
    return '<li class="ladder__step is-' + status + '"' + (status === 'now' ? ' aria-current="step"' : '') + '>'
      + '<span class="ladder__n">' + (i + 1) + '</span>'
      + '<span class="ladder__body"><b>' + esc(item.title) + '</b>'
      + '<span>' + esc(plan(item)) + '</span></span>'
      + (status === 'done' ? '<span class="ladder__mark" aria-label="Освоена">' + icon('check') + '</span>' : '')
      + (status === 'now' ? '<span class="ladder__now">сейчас</span>' : '')
      + (status === 'next' ? '<span class="ladder__next">далее</span>' : '')
      + '</li>';
  }).join('');

  return '<div class="skillnow">'
    + '<div class="skillnow__label">' + (mastered ? 'Элемент освоен' : 'Ступень ' + (idx + 1) + ' из ' + skill.steps.length) + '</div>'
    + '<b class="skillnow__title">' + esc(step.title) + '</b>'
    + '<p class="skillnow__crit"><b>Рабочий план</b> · ' + esc(plan(step)) + '</p>'
    + '<p class="skillnow__crit"><b>' + (next ? 'Когда переходить' : 'Когда элемент освоен') + '</b> · ' + esc(step.criteria) + '</p>'
    + (next ? '<div class="skillnow__next"><span>Следующая</span><b>' + esc(next.title) + '</b><em>' + esc(plan(next)) + '</em></div>' : '')
    + '</div>'
    + (!state.active ? '<div class="row row--wrap skill-actions">'
      + (mastered ? '' : '<button class="btn btn--sm btn--primary" data-action="skill-done">' + icon('check') + (next ? 'Ступень освоена' : 'Элемент освоен') + '</button>')
      + (idx > 0 ? '<button class="btn btn--sm btn--ghost" data-action="skill-back">На ступень назад</button>' : '')
      + '</div>' : '<p class="card__note skill-actions">Отметить результат можно после тренировки в «Моей программе».</p>')
    + '<details class="skill-route"><summary>Все ступени</summary><ol class="ladder">' + ladder + '</ol></details>';
}

/** Памятка работает и во время тренировки, и из «Моей программы». */
function skillGuideHtml() {
  const skill = programSkill(null, programCtx());
  const idx = skillStepIndex(skill, programCtx());
  return ''
    + '<div class="sheet__head">'
    + '<div class="sheet__titles"><span class="sheet__kicker">Твой элемент</span>'
    + '<h2 class="sheet__title">' + esc(skill.name) + '</h2></div>'
    + '<button class="icon-btn icon-btn--ghost" data-action="close-skill" aria-label="Закрыть">' + icon('x') + '</button>'
    + '</div>'
    + skillProgressHtml(skill, idx)
    + '<div class="modal__actions" style="margin-top:12px"><button class="btn btn--ghost" data-action="close-skill">Закрыть</button></div>';
}

/** подтверждение выбора: запоминаем элемент и применяем программу */
function confirmSkillIntro() {
  const m = ui.skillModal;
  if (!m || m.mode !== 'intro') return;
  const skill = skillById(m.pick) || SKILLS[0];
  const level = m.level || 'base';
  const source = m.source;
  state.mainSkill = skill.id;
  state.skillIntroSeen = true;
  const idx = skillStepIndex(skill, programCtx());
  closeSkillModal();

  if (source === 'onb') {
    const weekly = (ui.pendingOnb && ui.pendingOnb.weekly) || (programById('skills').goal || 2);
    applyProgramToState(programById('skills'), level);
    state.weeklyGoal = clampWeekGoal(weekly);
    state.onboarded = true;
    ui.onbStep = 1;
    ui.pendingOnb = null;
    save();
    render();
    toast('«' + skill.name + '» · ступень ' + (idx + 1) + ' из ' + skill.steps.length);
    return;
  }

  save();
  applyProgram(programById('skills'), level);
}

/* ---------- отрисовка ---------- */
function render() {
  $$('.tab').forEach((btn) => btn.classList.toggle('is-active', btn.dataset.tab === ui.tab));
  document.body.classList.toggle('is-training', !!state.active);

  const view = $('#view');
  if (!view) return;

  // первый запуск: короткий опрос, по ответам подбираем программу
  const onboarding = !state.onboarded;
  document.body.classList.toggle('is-onboard', onboarding);
  if (onboarding) {
    view.innerHTML = viewOnboarding();
    hydrateIcons(view);
    updateHint();
    return;
  }

  if (ui.tab === 'workout') {
    view.innerHTML = state.active ? viewActive() : viewIdle();
  } else if (ui.tab === 'progress') {
    view.innerHTML = viewProgress();
  } else if (ui.tab === 'history') {
    view.innerHTML = viewHistory();
  } else if (ui.tplId && programById(ui.tplId)) {
    view.innerHTML = viewProgramDetail();
  } else {
    view.innerHTML = viewProgram();
  }

  hydrateIcons(view);
  paintSwDestination();
  if (ui.tab === 'progress') bindChart();
  bindExDrag();
  updateHint();
}

/** завершает первый запуск: ставит рекомендованную программу и закрывает опрос */
function finishOnboarding(opts) {
  const start = (opts && opts.start) || 'auto';
  const rec = onboardingResult();
  let weekly = rec.weekly;

  // «Путь к элементам»: сначала выбор элемента и объяснение ступеней
  if (start === 'auto' && rec.id === 'skills' && !state.skillIntroSeen) {
    ui.pendingOnb = { weekly: rec.weekly, level: rec.level };
    openSkillIntro(rec.level, 'onb');
    return;
  }

  if (start === 'auto') {
    applyProgramToState(rec.program, rec.level);
    weekly = state.weeklyGoal;
  } else if (start === 'scratch') {
    state.program = { days: scratchDays(), programId: null, level: 'base' };
    state.lastDayId = state.program.days[0] ? state.program.days[0].id : null;
    state.weekPlan = buildWeekPlan(state.program.days, null, clampWeekGoal(rec.weekly));
    state.weeklyGoal = planGoal(state.weekPlan, state.program.days);
    weekly = state.weeklyGoal;
  } else if (start === 'catalog') {
    state.program = { days: [], programId: null, level: 'base' };
    state.lastDayId = null;
    state.weekPlan = emptyWeekPlan();
    state.weeklyGoal = clampWeekGoal(rec.weekly);
    weekly = state.weeklyGoal;
    ui.tab = 'program';
    ui.programTab = 'catalog';
  }

  state.onboarded = true;
  ui.onbStep = 1;
  save();
  render();
  toast(start === 'auto'
    ? '«' + rec.program.name + '» · ' + levelName(rec.level) + ' · план ' + weekly
    : 'План недели: ' + weekly + ' ' + plural(weekly, 'силовая тренировка', 'силовые тренировки', 'силовых тренировок'));
}

/** после «+ Добавить день» ставит курсор в название нового (верхнего) дня */
function focusNewDay() {
  const input = $('input[data-field="day-name"][data-day="0"]');
  if (!input) return;
  // фокус синхронно, внутри обработчика клика: так iOS тоже поднимает клавиатуру
  try {
    input.focus();
    input.select();
    input.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  } catch (err) {}
}

function updateHint() {
  const hint = $('#topbar-hint');
  if (!hint) return;
  if (state.active) {
    hint.textContent = '⏱ ' + fmtElapsed(Date.now() - state.active.startedAt);
    return;
  }
  const n = state.sessions.length;
  hint.textContent = n ? (n + ' ' + plural(n, 'тренировка', 'тренировки', 'тренировок')) : 'дневник тренировок';
}

function plural(n, one, few, many) {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 10 || mod100 >= 20)) return few;
  return many;
}

/* ----- тренировка: дашборд ----- */
function dayBadge(day, index) {
  const match = String(day.name).match(/День\s+([A-Za-zА-Яа-я])/);
  if (match) return match[1].toUpperCase();
  return String(index + 1);
}

/** подпись дней недели для карточки: «Пн · Ср · Пт» или «каждый день» */
function weekdaysLabel(wds) {
  if (!wds || !wds.length) return '';
  if (wds.length === 7) return 'каждый день';
  return wds.map((i) => WD_LETTERS[i]).join(' · ');
}

/* ----- дни недели: 0 — пусто, 1 — всё по плану сделано / силовая, 2 — тренировка вне плана, 3 — частично ----- */
function weekDays() {
  const start = weekStart(new Date());
  const today = dayStart(new Date()).getTime();
  const plan = weekPlan();
  return Array.from({ length: 7 }, (_, i) => {
    const from = new Date(start.getTime() + i * 86400000);
    const till = new Date(from.getTime() + 86400000);
    const plannedIds = plan[i] || [];
    const planned = plannedIds.map(dayById).filter(Boolean);
    const doneIds = new Set();
    let hasStrength = false;
    let hasExtra = false;
    state.sessions.forEach((s) => {
      const t = new Date(s.date).getTime();
      if (t < from.getTime() || t >= till.getTime()) return;
      if (sessionCountsForPlan(s)) hasStrength = true;
      else hasExtra = true;
      if (plannedIds.indexOf(s.dayId) >= 0) doneIds.add(s.dayId);
    });
    const plannedCount = planned.length;
    const doneCount = planned.filter((day) => doneIds.has(day.id)).length;
    const allDone = plannedCount > 0 && doneCount >= plannedCount;
    const someDone = doneCount > 0;
    let kind = 0;
    if (plannedCount) kind = allDone ? 1 : (someDone ? 3 : 0);
    else if (hasStrength) kind = 1;
    else if (hasExtra) kind = 2;
    return {
      kind,
      letter: WD_LETTERS[i],
      title: WD_TITLES[i],
      planned: plannedCount > 0,
      plannedCount,
      doneCount,
      planName: planned.map((day) => day.name).join(' · '),
      items: planned.map((d) => ({ day: d, done: doneIds.has(d.id) })),
      today: from.getTime() === today,
      future: from.getTime() > today
    };
  });
}

function viewIdle() {
  const days = state.program.days;
  if (!days.length) {
    return pageHead('Тренировка')
      + '<div class="card empty"><div class="empty__ico">' + icon('layers') + '</div>'
      + '<p class="empty__title">В программе пусто</p>'
      + '<p class="empty__text">Добавь день или возьми готовый комплекс из каталога.</p>'
      + '<div class="row" style="justify-content:center;margin-top:16px">'
      + '<button class="btn btn--primary btn--sm" data-action="go-program">' + icon('sliders') + 'В программу</button>'
      + '</div></div>';
  }

  const pickId = startDayId();
  const day = dayById(pickId);
  const last = day ? lastSessionByDay(day.id) : null;
  const plan = weekPlan();
  const hasPlan = plan.some((ids) => ids.length > 0);
  const goal = weeklyGoal();
  const done = weeklyDone();
  const week = weekDays();
  const totalPlanned = week.reduce((n, d) => n + d.plannedCount, 0);
  const totalDone = week.reduce((n, d) => n + d.doneCount, 0);
  const goalMet = hasPlan && done >= goal;
  const left = Math.max(0, goal - done);
  const todayIds = plan[weekdayIndex()];
  const todayDays = todayIds.map(dayById).filter(Boolean);
  const todayPending = todayDays.filter((d) => !dayDoneOn(d.id, new Date()));
  const nextSlot = nextPlanSlot(plan);
  const eyebrow = ui.pickDayId && dayById(ui.pickDayId)
    ? 'Выбрано'
    : (todayPending.length
      ? 'Сегодня'
      : (todayDays.length && !nextSlot ? 'На сегодня всё'
        : (nextSlot ? 'Следующая · ' + WD_LETTERS[nextSlot.wd] : 'Следующая')));
  const weekLine = hasPlan
    ? plan.map((ids, i) => (ids.length ? WD_LETTERS[i] + (ids.length > 1 ? '×' + ids.length : '') : null)).filter(Boolean).join(' · ')
    : 'дни не выбраны';

  const s30 = sessionsSince(30);
  const monthTotals = s30.reduce((acc, s) => {
    const t = sessionTotals(s);
    acc.reps += t.reps;
    acc.dist += t.dist;
    return acc;
  }, { reps: 0, dist: 0 });
  const streak = streakWeeks();

  const lastNote = last
    ? 'Прошлый раз: ' + fmtDate(last.date) + ' · ' + sessionHeadline(last).value + ' ' + sessionHeadline(last).unit
    : 'Этот день ещё не делал';

  const planText = !hasPlan
    ? 'Расписание не задано — выбери дни в «Моей программе»'
    : (goalMet
      ? 'Силовые на неделю выполнены'
      : done + ' из ' + goal + ' силовых · осталось ' + left);

  const strip = week.map((d) => {
    const cls = d.kind === 1 ? ' is-done' : (d.kind === 2 ? ' is-extra' : (d.kind === 3 ? ' is-partial' : ''));
    const planCls = d.planned && d.kind !== 1 ? ' is-plan' : '';
    const title = d.title + (d.planName ? ' · ' + d.planName : '')
      + (d.planned ? ' · сделано ' + d.doneCount + ' из ' + d.plannedCount : '');
    return '<span class="wk' + cls + planCls + (d.today ? ' is-today' : '') + '" title="' + esc(title)
      + '" aria-label="' + esc(title) + '">' + esc(d.letter) + '</span>';
  }).join('');

  const todayMarkup = todayDays.length ? '<div class="todayplan" aria-label="План на сегодня">'
    + todayDays.map((d) => {
      const doneToday = dayDoneOn(d.id, new Date());
      return '<button class="todayplan__row' + (doneToday ? ' is-done' : '') + (d.id === pickId ? ' is-active' : '')
        + '" data-action="start" data-day="' + esc(d.id) + '">'
        + '<span class="todayplan__mark">' + (doneToday ? icon('check') : '') + '</span>'
        + '<span class="todayplan__body"><span class="todayplan__name">' + esc(d.name) + '</span>'
        + '<span class="todayplan__meta">' + (doneToday ? 'Сделано сегодня' : 'На сегодня')
        + (d.countsForPlan === false ? ' · вне плана силовых' : '') + '</span></span>'
        + '<span class="todayplan__go">' + (doneToday ? 'Ещё раз' : 'Начать') + '</span></button>';
    }).join('') + '</div>' : '';

  const weekcheck = hasPlan ? ''
    + '<section class="block"><div class="block__head"><h2>План недели</h2>'
    + '<span class="block__hint">выполнено ' + totalDone + ' из ' + totalPlanned + '</span></div>'
    + '<div class="card card--flat"><div class="weekcheck">'
    + week.map((d) => (
      '<div class="weekcheck__row' + (d.today ? ' is-today' : '') + '">'
      + '<span class="weekcheck__day">' + esc(d.letter) + '</span>'
      + '<span class="weekcheck__items">'
      + (d.items.length
        ? d.items.map((it) => '<span class="weekcheck__item' + (it.done ? ' is-done' : '') + '">'
          + '<span class="weekcheck__mark">' + (it.done ? icon('check') : '') + '</span>'
          + '<span class="weekcheck__name">' + esc(it.day.name) + '</span></span>').join('')
        : '<span class="weekcheck__rest">отдых</span>')
      + '</span></div>'
    )).join('')
    + '</div><p class="card__note" style="margin-top:10px">Силовые: ' + done + ' из ' + goal + ' за неделю. '
    + 'Отметка «сделано» появляется сама, когда сохраняешь тренировку. Изменить расписание — в «Моей программе» → «Дни недели».</p></div></section>'
    : '';

  const stats = state.sessions.length ? ''
    + '<div class="statgrid">'
    + '<div class="stat"><div class="stat__label">' + icon('flame') + 'подряд</div>'
    + '<div class="stat__value">' + (streak || '—') + '<span class="stat__u"> нед</span></div></div>'
    + '<div class="stat"><div class="stat__label">' + icon('calendar') + 'за месяц</div>'
    + '<div class="stat__value">' + s30.length + '<span class="stat__u"> тр.</span></div></div>'
    + '<div class="stat"><div class="stat__label">' + icon('trending') + (monthTotals.dist > 0 && monthTotals.reps === 0 ? 'км' : 'повторов') + '</div>'
    + (monthTotals.dist > 0 && monthTotals.reps === 0
      ? '<div class="stat__value">' + fmtKm(monthTotals.dist) + '<span class="stat__u"> км</span></div>'
      : '<div class="stat__value">' + fmtNum(monthTotals.reps) + '</div>')
    + '</div>'
    + '</div>' : '';

  const wdByDay = new Map();
  plan.forEach((ids, wd) => ids.forEach((id) => {
    if (!wdByDay.has(id)) wdByDay.set(id, []);
    wdByDay.get(id).push(wd);
  }));

  const chips = days.map((item, i) => {
    const prev = lastSessionByDay(item.id);
    const head = prev ? sessionHeadline(prev) : null;
    const wdLabel = weekdaysLabel(wdByDay.get(item.id));
    const meta = (wdLabel ? wdLabel + ' · ' : '')
      + (prev
        ? fmtDate(prev.date) + ' · ' + head.value + (head.unit ? ' ' + head.unit : '')
        : 'ещё не делал');
    const exs = item.exercises.length;
    return '<button class="daycard' + (item.id === pickId ? ' is-active' : '') + '" data-action="pick-day" data-day="' + item.id + '">'
      + '<span class="daycard__badge">' + esc(dayBadge(item, i)) + '</span>'
      + '<span class="daycard__body">'
      + '<span class="daycard__name">' + esc(item.name) + '</span>'
      + '<span class="daycard__meta">' + esc(meta) + '</span>'
      + '</span>'
      + (item.countsForPlan === false ? '<span class="daycard__tag">вне плана</span>' : '')
      + '<span class="daycard__chev">' + icon('chevron') + '</span>'
      + '</button>';
  }).join('');

  const firstRunHint = state.sessions.length
    ? ''
    : '<p class="hint">Вводи подходы прямо на тренировке — сохранение на каждом вводе.</p>';

  return ''
    + pageHead('Тренировка', s30.length ? s30.length + ' ' + plural(s30.length, 'тренировка', 'тренировки', 'тренировок') + ' за 30 дней' : null)
    + '<section class="hero">'
    + '<div class="hero__eyebrow">' + esc(eyebrow) + '</div>'
    + '<h1 class="hero__title">' + esc(day ? day.name : 'Выбери день') + '</h1>'
    + '<p class="hero__sub">' + esc(lastNote) + '</p>'
    + todayMarkup
    + '<div class="weekstrip" role="img" aria-label="' + esc('выполнено ' + totalDone + ' из ' + totalPlanned + ' за неделю · по плану: ' + weekLine) + '">' + strip + '</div>'
    + '<div class="hero__plan' + (goalMet ? ' is-met' : '') + '">'
    + (goalMet ? icon('check') : '') + '<span>' + esc(planText) + '</span></div>'
    + (hasPlan ? '<p class="hero__weekline">' + esc('По плану: ' + weekLine) + '</p>' : '')
    + '<button class="btn btn--primary btn--block btn--xl" data-action="start">' + icon('play') + 'Начать тренировку</button>'
    + firstRunHint
    + '</section>'
    + stats
    + weekcheck
    + '<section class="block"><div class="block__head"><h2>Дни программы</h2>'
    + '<button class="link-btn" data-action="go-program">Изменить</button></div>'
    + '<div class="days">' + chips + '</div></section>';
}

/* ----- онбординг: короткий опрос → программа ----- */
const ONB_STEPS = 4;

const ONB_EXP = [
  { id: 'new', level: 'beginner', title: 'Только начинаю', text: 'Техника важнее веса, начнём с базы' },
  { id: 'lt1', level: 'beginner', title: 'Занимаюсь до года', text: 'Базовые движения уже знакомы' },
  { id: 'y1', level: 'base', title: 'От года до двух', text: 'Есть стаж и привычка тренироваться' },
  { id: 'y2', level: 'advanced', title: 'Больше двух лет', text: 'Можно усложнять и добавлять объём' }
];

const ONB_PLACE = [
  { id: 'home', title: 'Дома или на улице', text: 'Турник, брусья, пол, пара гантелей' },
  { id: 'gym', title: 'В зале', text: 'Штанга, гантели, тренажёры, блоки' },
  { id: 'both', title: 'Есть и то, и другое', text: 'Выберу по настроению и расписанию' }
];

const ONB_AIM = [
  { id: 'form', title: 'Сила и форма', text: 'Стать сильнее, подтянуть тело и выносливость' },
  { id: 'mass', title: 'Мышечная масса', text: 'Растить объём с железом и прогрессией' },
  { id: 'skills', title: 'Освоить элементы', text: 'Стойка на руках, горизонт, выход силой' }
];

const ONB_FREQ = [
  { n: 1, note: 'минимум' },
  { n: 2, note: 'спокойно' },
  { n: 3, note: 'плотно' },
  { n: 4, note: 'максимум' }
];

/** что рекомендовать по ответам: программа, уровень, план и объяснение */
function onboardingResult() {
  const a = ui.onb || {};
  const exp = ONB_EXP.find((item) => item.id === a.exp) || ONB_EXP[0];
  const aim = ONB_AIM.some((item) => item.id === a.aim) ? a.aim : 'form';
  const place = ONB_PLACE.some((item) => item.id === a.place) ? a.place : 'home';
  const freq = Math.max(1, Math.min(4, parseInt(a.freq, 10) || 2));
  const level = exp.level;

  let id = 'home';
  let reason = 'Две тренировки на всё тело без зала: турник, брусья и пол — этого хватает, чтобы расти.';

  if (aim === 'skills') {
    id = 'skills';
    reason = 'Ты хочешь освоить элементы — это отдельное направление: один элемент-цель и подводящие под него.';
  } else if (freq >= 4 && level !== 'beginner' && place !== 'home') {
    id = 'split';
    reason = 'Четыре тренировки и стаж больше года — сплит «верх/низ» даст каждой группе больше объёма.';
  } else if (place === 'gym' || (place === 'both' && (aim === 'mass' || level === 'advanced'))) {
    id = 'gym';
    reason = aim === 'mass'
      ? 'Цель — масса, и есть зал: штанга и тренажёры дадут нужную нагрузку и прогрессию.'
      : 'Есть зал — две тренировки на всё тело с железом закроют и силу, и форму.';
  }

  const program = programById(id) || PROGRAMS[0];
  let lvl = level;
  if ((program.levels || LEVEL_IDS).indexOf(lvl) < 0) lvl = 'base';

  let weekly = id === 'split' ? 4 : 2;
  if (id !== 'split' && id !== 'skills' && freq === 1) weekly = 1;

  const notes = [];
  if (level === 'beginner' && freq >= 3) {
    notes.push('Новичку 3–4 силовых в неделю рано: рост идёт с отдыха. Начни с ' + weekly + ', добавишь позже.');
  }
  if (place === 'home' && freq >= 4 && id === 'home') {
    notes.push('Для четырёх дней нужен зал — дома пока ' + weekly + ' тренировки в неделю.');
  }
  if (aim === 'skills') {
    notes.push('Калистеника — 2 тренировки в неделю: элементам нужен отдых, иначе прогресса не будет.');
  }
  if (id === 'split') {
    notes.push('Верх и низ чередуются: мышцы успевают восстановиться между тренировками.');
  }

  return {
    id: program.id,
    program,
    level: lvl,
    weekly,
    freq,
    exp,
    aim,
    place,
    reason,
    notes,
    days: materializeProgram(program, lvl, programCtx())
  };
}

/** карточка-вариант в опросе */
function onbOption(item, current, action) {
  const active = item.id === current;
  return '<button class="onbcard' + (active ? ' is-active' : '') + '" data-action="' + action + '" data-id="' + item.id + '">'
    + '<span class="onbcard__body"><span class="onbcard__title">' + esc(item.title) + '</span>'
    + '<span class="onbcard__text">' + esc(item.text) + '</span></span>'
    + '<span class="onbcard__check" aria-hidden="true">' + (active ? icon('check') : '') + '</span>'
    + '</button>';
}

/** шапка шага: назад, счётчик, пропустить */
function onbHead(step) {
  return '<div class="onb__head">'
    + (step > 1
      ? '<button class="onb__back" data-action="onb-back" aria-label="Назад">' + icon('back') + '</button>'
      : '<span class="onb__back onb__back--empty" aria-hidden="true"></span>')
    + '<span class="onb__step">Шаг ' + step + ' из ' + ONB_STEPS + '</span>'
    + '<button class="onb__skip" data-action="onb-skip">Пропустить</button>'
    + '</div>';
}

function viewOnboarding() {
  const a = ui.onb || {};
  const step = Math.max(1, Math.min(ONB_STEPS + 1, ui.onbStep || 1));

  if (step === ONB_STEPS + 1) return viewOnboardingResult();

  const body = [];
  if (step === 1) {
    body.push('<h1 class="onb__title">Как давно<br>тренируешься?</h1>');
    body.push('<p class="onb__sub">От стажа зависит уровень программы: варианты упражнений, подходы и диапазон повторений.</p>');
    body.push('<div class="onb__cards">' + ONB_EXP.map((item) => onbOption(item, a.exp, 'onb-exp')).join('') + '</div>');
  } else if (step === 2) {
    body.push('<h1 class="onb__title">Где будешь<br>тренироваться?</h1>');
    body.push('<p class="onb__sub">От этого зависит, что предложу: тело и турник или штанга и тренажёры.</p>');
    body.push('<div class="onb__cards">' + ONB_PLACE.map((item) => onbOption(item, a.place, 'onb-place')).join('') + '</div>');
  } else if (step === 3) {
    body.push('<h1 class="onb__title">Какая цель?</h1>');
    body.push('<p class="onb__sub">Можно выбрать одну — остальное подтянется по ходу программы.</p>');
    body.push('<div class="onb__cards">' + ONB_AIM.map((item) => onbOption(item, a.aim, 'onb-aim')).join('') + '</div>');
  } else {
    body.push('<h1 class="onb__title">Сколько тренировок<br>в неделю?</h1>');
    body.push('<p class="onb__sub">План недели можно поменять в любой момент. Больше четырёх силовых брать не советую.</p>');
    body.push('<div class="goalgrid">' + ONB_FREQ.map((opt) => (
      '<button class="goalcard' + (Number(a.freq) === opt.n ? ' is-active' : '') + '" data-action="onb-freq" data-n="' + opt.n + '">'
      + '<span class="goalcard__n">' + opt.n + '</span>'
      + '<span class="goalcard__note">' + opt.note + '</span>'
      + '</button>'
    )).join('') + '</div>');
    body.push('<p class="onb__note">ЛФК, растяжка и бег в план не входят: такие дни пишутся в историю, но силовые не закрывают.</p>');
  }

  return '<div class="onb">'
    + onbHead(step)
    + body.join('')
    + '<div class="onb__foot"><button class="btn btn--primary btn--block btn--xl" data-action="onb-next">Дальше</button></div>'
    + '</div>';
}

function viewOnboardingResult() {
  const rec = onboardingResult();
  const days = rec.days;
  const dayList = days.map((day) => {
    const names = day.exercises.slice(0, 3).map((ex) => ex.name).join(', ');
    return '<li><b>' + esc(day.name) + '</b><span>' + esc(names) + (day.exercises.length > 3 ? '…' : '') + '</span></li>';
  }).join('');

  return '<div class="onb onb--result">'
    + '<div class="onb__head">'
    + '<button class="onb__back" data-action="onb-back" aria-label="Назад">' + icon('back') + '</button>'
    + '<span class="onb__step">Готово</span><span class="onb__back onb__back--empty" aria-hidden="true"></span>'
    + '</div>'
    + '<h1 class="onb__title">Тебе подойдёт</h1>'
    + '<div class="recard recard--' + rec.program.id + '">'
    + '<span class="recard__cover" aria-hidden="true">' + icon(rec.program.icon) + '</span>'
    + '<span class="recard__body"><b>' + esc(rec.program.name) + '</b>'
    + '<span>' + esc(rec.program.purpose) + '</span></span>'
    + '</div>'
    + '<p class="onb__sub" style="margin-top:14px">' + esc(rec.reason) + '</p>'
    + '<div class="recmeta">'
    + '<span>' + icon('layers') + esc(levelName(rec.level)) + '</span>'
    + '<span>' + icon('calendar') + rec.weekly + ' в неделю</span>'
    + '<span>' + icon('clock') + esc(rec.program.duration) + '</span>'
    + '</div>'
    + '<div class="onb__cta"><button class="btn btn--primary btn--block btn--xl" data-action="onb-finish">Начать с ней</button></div>'
    + '<div class="card card--flat" style="margin-top:14px">'
    + '<p class="card__title">Что внутри</p><ul class="recdaylist">' + dayList + '</ul>'
    + '</div>'
    + (rec.notes.length ? '<ul class="onb__notes">' + rec.notes.map((note) => '<li>' + esc(note) + '</li>').join('') + '</ul>' : '')
    + safetyNote()
    + '<div class="onb__foot onb__foot--stack">'
    + '<button class="btn btn--ghost btn--block" data-action="onb-catalog">Другая программа</button>'
    + '<button class="link-btn" data-action="onb-scratch">Собрать вручную</button>'
    + '</div>'
    + '</div>';
}

function pageHead(title, sub) {
  return '<div class="page-head"><div><h1>' + esc(title) + '</h1>'
    + (sub ? '<p class="page-head__sub">' + esc(sub) + '</p>' : '') + '</div></div>';
}

/* ----- тренировка: активная ----- */

/** итог активной тренировки: повторы, секунды, километры и что показывать крупным числом */
function activeSummary() {
  const entries = state.active ? state.active.entries : [];
  const out = { ...sessionTotals({ entries }), mode: 'reps' };
  if (entries.length && entries.every((entry) => exType(entry) === 'run')) out.mode = 'run';
  else if (timeOnlySession({ entries })) out.mode = 'time';
  out.value = out.mode === 'run' ? fmtClock(out.time)
    : (out.mode === 'time' ? fmtClock(out.secs) : fmtNum(out.reps));
  out.label = out.mode === 'run'
    ? 'Всего · ' + fmtKm(out.dist) + ' км'
    : ('Всего' + (out.mode === 'time' ? ' (м:сс)' : '') + (out.dist > 0 ? ' · ' + fmtKm(out.dist) + ' км' : ''));
  if (out.mode === 'reps' && out.secs + out.time > 0) out.label += ' · время ' + fmtClock(out.secs + out.time);
  return out;
}

function viewActive() {
  const active = state.active;
  const totalSets = active.entries.reduce((acc, e) => acc + e.sets.length, 0);
  const doneSets = active.entries.reduce((acc, e) => acc + e.sets.filter((s) => num(s.reps) > 0).length, 0);
  const totals = activeSummary();

  const blocks = active.entries.map((entry, ei) => {
    const type = exType(entry);
    const isTime = type === 'time';
    const isRun = type === 'run';
    const word = typeWord(type);
    const showWeight = type === 'weight';
    const step = (isTime || isRun) ? 5 : 1;

    const prev = prevEntry(entry);
    const prevSets = prev ? prev.entry.sets : [];
    const isWeight = type === 'weight';
    const run = isRun ? runStats(entry.sets) : null;
    const prevRun = isRun ? runStats(prevSets) : null;
    // «С весом» сравниваем по тоннажу (повторы × вес), «Бег» — по темпу, остальные — по сумме повторов/секунд
    const prevSum = prev ? (isWeight ? tonnage(prevSets) : sumSets(prevSets)) : 0;
    const target = isWeight ? Math.round(prevSum) + 1 : prevSum + step;

    const sum = isWeight ? tonnage(entry.sets) : sumSets(entry.sets);
    const info = isRun
      ? trendInfoRun(run, prevRun)
      : (isWeight ? trendInfoTonnage(sum, prevSum) : trendInfo(sum, prevSum, word, isTime));
    const trendClass = info.key ? ' is-' + info.key : '';

    /** подход прошлой тренировки: «12×15кг» (для веса) или просто «12» */
    const prevSetText = (s) => (isTime || isRun
      ? fmtClock(s.reps) + (isRun && num(s.dist) ? ' · ' + fmtKm(s.dist) + ' км' : '')
      : fmtNum(num(s.reps)) + (isWeight && num(s.weight) ? '×' + fmtNum(num(s.weight)) + 'кг' : ''));

    let meta;
    if (!prev) {
      meta = 'Первый раз — впиши, сколько получилось';
    } else if (isRun) {
      if (prevRun.time > 0 && prevRun.dist > 0) {
        const goal = Math.max(1, Math.round(prevRun.time) - 1);
        meta = '<span class="metaline">Прошлый: <b>' + fmtKm(prevRun.dist) + ' км за ' + fmtClock(prevRun.time) + '</b></span>'
          + '<span class="metaline">Темп <b>' + paceText(prevRun.pace) + '</b>'
          + ' · Цель: <b>быстрее ' + fmtClock(goal) + '</b></span>';
      } else if (prevRun.time > 0) {
        meta = 'Прошлый: <b>' + fmtClock(prevRun.time) + '</b> — без дистанции. Впиши км, и темп посчитается сам';
      } else {
        meta = 'Первый забег — впиши время и дистанцию';
      }
    } else if (isTime) {
      meta = 'Прошлый: <b>' + fmtSecsText(prevSum) + '</b> ('
        + prevSets.map(prevSetText).join(' / ') + ')'
        + ' · Цель: <b>' + fmtClock(target) + '+' + '</b>';
    } else if (isWeight) {
      meta = 'Прошлый: <b>' + prevSets.map(prevSetText).join(' / ') + '</b>'
        + ' · Тоннаж: <b>' + fmtNum(Math.round(prevSum)) + ' кг</b>'
        + ' · Цель: <b>' + fmtNum(target) + '+ кг</b>';
    } else {
      meta = 'Прошлый: <b>' + fmtNum(prevSum) + ' ' + word + '</b> ('
        + prevSets.map(prevSetText).join(' / ') + ')'
        + ' · Цель: <b>' + fmtNum(target) + '+ ' + word + '</b>';
    }

    const doneCount = entry.sets.filter((s) => num(s.reps) > 0).length;
    const width = entry.sets.length ? Math.round((doneCount / entry.sets.length) * 100) : 0;

    const rows = entry.sets.map((set, si) => {
      const prevRaw = prevSets[si] ? prevSets[si].reps : null;
      const prevVal = prevRaw === null ? 0 : num(prevRaw);
      const prevSet = prevSets[si];
      const prevWeight = prevSet && num(prevSet.weight) ? num(prevSet.weight) : 0;
      const prevDist = prevSet && num(prevSet.dist) ? num(prevSet.dist) : 0;
      const parts = secParts(set.reps);
      const prevParts = prevVal ? secParts(prevVal) : null;
      // для «С весом» цвет подхода считаем по тоннажу, для «Бега» — по скорости
      const prevTrendValue = isWeight
        ? (prevVal * prevWeight > 0 ? prevVal * prevWeight : '')
        : (isRun ? (prevVal > 0 && prevDist > 0 ? runSpeed(prevVal, prevDist) : '') : prevRaw);
      const st = isWeight
        ? setTrend(num(set.reps) * num(set.weight), prevTrendValue)
        : (isRun ? setTrend(runSpeed(num(set.reps), num(set.dist)), prevTrendValue) : setTrend(set.reps, prevRaw));
      const prevAttr = ' data-prev="' + esc(prevTrendValue === null ? '' : prevTrendValue) + '"';

      const field = (isTime || isRun)
        ? '<div class="clock">'
          + '<input type="text" inputmode="numeric" pattern="[0-9]*" autocomplete="off" maxlength="2"'
          + ' placeholder="' + (prevParts ? prevParts.m : '—') + '"'
          + ' value="' + (num(set.reps) ? parts.m : '') + '"'
          + ' data-field="set" data-ex="' + ei + '" data-set="' + si + '" data-kind="min"' + prevAttr
          + ' aria-label="Минуты, подход ' + (si + 1) + '">'
          + '<span class="clock__sep" aria-hidden="true">:</span>'
          + '<input type="text" inputmode="numeric" pattern="[0-9]*" autocomplete="off" maxlength="2"'
          + ' placeholder="' + (prevParts ? String(prevParts.s).padStart(2, '0') : '—') + '"'
          + ' value="' + (num(set.reps) ? String(parts.s).padStart(2, '0') : '') + '"'
          + ' data-field="set" data-ex="' + ei + '" data-set="' + si + '" data-kind="sec"' + prevAttr
          + ' aria-label="Секунды, подход ' + (si + 1) + '">'
          + '</div>'
        : '<input type="number" inputmode="numeric" min="0" max="999" maxlength="3" step="1"'
          + ' placeholder="' + (prevVal ? fmtNum(prevVal) : '—') + '"'
          + ' value="' + esc(set.reps) + '"'
          + ' data-field="set" data-ex="' + ei + '" data-set="' + si + '" data-kind="reps"' + prevAttr
          + ' aria-label="Повторы, подход ' + (si + 1) + '">';

      const side = showWeight
        ? '<div class="weight">'
          + '<input type="number" inputmode="decimal" min="0" max="2000" maxlength="6" step="0.5"'
          + ' placeholder="' + (prevWeight ? fmtNum(prevWeight) : '—') + '"'
          + ' value="' + esc(set.weight) + '"'
          + ' data-field="set" data-ex="' + ei + '" data-set="' + si + '" data-kind="weight"'
          + ' aria-label="Дополнительный вес, подход ' + (si + 1) + '">'
          + '<span>кг</span>'
          + '</div>'
        : (isRun
          ? '<div class="dist">'
            + '<input type="number" inputmode="decimal" min="0" max="200" maxlength="6" step="0.1"'
            + ' placeholder="' + (prevDist ? fmtKm(prevDist) : '—') + '"'
            + ' value="' + esc(set.dist) + '"'
            + ' data-field="set" data-ex="' + ei + '" data-set="' + si + '" data-kind="dist"'
            + ' aria-label="Дистанция, км, подход ' + (si + 1) + '">'
            + '<span>км</span>'
            + '</div>'
          : '');

      return '<div class="set' + (showWeight || isRun ? '' : ' set--noweight') + '">'
        + '<span class="set__n">' + (si + 1) + '</span>'
        + '<div class="stepper' + ((isTime || isRun) ? ' stepper--time' : '') + (st ? ' is-' + st : '') + '">'
        + '<button class="stepper__btn" data-action="step" data-ex="' + ei + '" data-set="' + si + '" data-delta="' + -step + '" aria-label="Минус">' + icon('minus') + '</button>'
        + field
        + '<button class="stepper__btn" data-action="step" data-ex="' + ei + '" data-set="' + si + '" data-delta="' + step + '" aria-label="Плюс">' + icon('plus') + '</button>'
        + '</div>'
        + side
        + '</div>';
    }).join('');

    const pillValue = isRun
      ? (run.pace ? fmtPace(run.pace) : '—')
      : (isWeight ? fmtNum(Math.round(sum)) : (isTime ? fmtClock(sum) : fmtNum(sum)));
    const pillUnit = isRun ? (run.pace ? '/км' : 'мин/км') : (isWeight ? 'кг' : (isTime ? 'мин:сек' : word));
    const planEx = findProgramExercise(entry.exerciseId);
    const lib = exById(entry.libId) || exById(planEx && planEx.libId);
    const ready = planEx ? progressHint(planEx) : null;
    const planText = entry.plan || planLine(planEx || { sets: entry.sets.length, reps: entry.reps, per: entry.per });
    const thumb = exThumb(lib) + '<span class="excard__idx">' + (ei + 1) + '</span>';
    const guideAttrs = ' data-action="ex-card" data-lib="' + esc(lib ? lib.id : '') + '"'
      + ' data-ex="' + esc(entry.exerciseId) + '" aria-haspopup="dialog"';

    return '<article class="excard' + trendClass + (entry.skipped ? ' is-skipped' : '') + '" id="excard-' + ei + '">'
      + '<div class="excard__head">'
      + (lib
        ? '<button type="button" class="excard__thumb"' + guideAttrs + ' aria-label="Инструкция: ' + esc(entry.name) + '">' + thumb + '</button>'
        : '<span class="excard__thumb">' + thumb + '</span>')
      + '<div class="excard__title">'
      + '<div class="excard__name">' + esc(entry.name) + '</div>'
      + '<div class="excard__plan">' + esc(planText) + ' '
      + (entry.rest ? '<span class="excard__rest">' + icon('timer') + restText(entry.rest) + '</span>' : '')
      + '</div>'
      + '<div class="excard__meta">' + meta + '</div>'
      + '</div>'
      + '<div class="excard__right">'
      + '<div class="excard__sum' + trendClass + '" data-sumpill><b data-sum>' + pillValue + '</b><span>' + pillUnit + '</span></div>'
      + '</div>'
      + '</div>'
      + (lib ? '<button type="button" class="excard__guide"' + guideAttrs
        + ' aria-label="Как выполнять: ' + esc(entry.name) + '">' + icon('book') + 'Как выполнять</button>' : '')
      + (entry.skipped ? '<p class="skipped-note">' + icon('skip') + 'Упражнение пропущено — в историю не попадёт.</p>' : '')
      + (ready ? '<div class="excard__ready">' + icon('trending') + esc(ready.text) + '</div>' : '')
      + '<div class="excard__trend" data-trend' + (info.key ? '' : ' hidden') + '>'
      + '<span class="excard__pr' + trendClass + '" data-pr>' + esc(info.text) + '</span>'
      + '</div>'
      + '<div class="bar"><i style="width:' + width + '%"></i></div>'
      + '<div class="sets">' + rows + '</div>'
      + '<div class="excard__foot">'
      + '<button class="setbtn" data-action="set-add" data-ex="' + ei + '">' + icon('plus') + 'подход</button>'
      + (entry.sets.length > 1
        ? '<button class="setbtn setbtn--del" data-action="set-del" data-ex="' + ei + '">' + icon('minus') + 'убрать</button>'
        : '')
      + '<button class="setbtn setbtn--ghost setbtn--skip" data-action="skip-ex" data-ex="' + ei + '">'
      + icon(entry.skipped ? 'rotate' : 'skip') + (entry.skipped ? 'вернуть' : 'пропустить') + '</button>'
      + '</div>'
      + '</article>';
  }).join('');

  const program = programById(state.program.programId);
  const warm = program ? warmupFor(program, programCtx()) : WARMUP_STRENGTH;
  const skillBar = program && program.dynamic === 'skill' ? (() => {
    const skill = programSkill(program, programCtx());
    const idx = skillStepIndex(skill, programCtx());
    const step = skill.steps[idx];
    const inSession = active.entries.some((entry) => entry.libId === step.ex);
    const label = skillMastered(skill) ? 'Элемент освоен'
      : (inSession ? 'Элемент · ступень ' + (idx + 1) + ' из ' + skill.steps.length : 'На следующую тренировку');
    return '<div class="skillbar">'
      + '<span class="skillbar__ico" aria-hidden="true">' + icon(skill.icon) + '</span>'
      + '<span class="skillbar__body">'
      + '<span class="skillbar__label">' + label + '</span>'
      + '<b>' + esc(skill.name) + '</b>'
      + '<span class="skillbar__step">' + esc(step.title) + '</span>'
      + '</span>'
      + '<button class="btn btn--sm" data-action="skill-guide">Моя ступень</button>'
      + '</div>';
  })() : '';
  const warmCard = '<details class="warmcard">'
    + '<summary class="warmcard__sum">' + icon('sparkles') + '<b>Разминка · 5–10 минут</b>'
    + '<span>не в счёт</span></summary>'
    + '<ol class="warmcard__list">' + warm.map((item) => (
      '<li><b>' + esc(item.name) + '</b><span>' + esc(item.text) + '</span>' + warmupTechnique(item) + '</li>'
    )).join('') + '</ol></details>';

  return ''
    + '<div class="page-head page-head--tight">'
    + '<div><h1>' + esc(active.dayName) + '</h1>'
    + '<p class="page-head__sub">' + esc(fmtDateLong(active.date)) + ' · <span id="sets-done">' + doneSets + ' из ' + totalSets + ' подходов</span></p></div>'
    + '<button class="btn btn--ghost btn--sm" data-action="cancel">' + icon('x') + 'Отменить</button>'
    + '</div>'
    + warmCard
    + skillBar
    + safetyNote()
    + blocks
    + '<div class="summary"><div class="summary__inner">'
    + '<div><div class="summary__label" id="session-total-label">' + esc(totals.label) + '</div>'
    + '<div class="summary__value" id="session-total" data-mode="' + totals.mode + '">' + esc(totals.value) + '</div></div>'
    + '<div class="spacer"></div>'
    + '<button class="btn btn--primary btn--finish" data-action="finish">' + icon('check') + 'Завершить</button>'
    + '</div>'
    + '<div class="summary__rest" id="rest-bar">' + restBarInner() + '</div>'
    + '<div class="summary__sw" id="sw-bar">' + swBarInner() + '</div>'
    + '<p class="sw__destination" id="sw-destination" hidden></p>'
    + '</div>';
}

/* ---------- график ---------- */
let chartMeta = null;

/** «красивые» шаги сетки без дублирующихся подписей */
function niceTicks(min, max, target, integer) {
  const span = max - min;
  if (!(span > 0)) return [Math.round(min), Math.round(min) + 1];
  const raw = span / Math.max(1, target - 1);
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const norm = raw / mag;
  const mult = norm <= 1 ? 1 : (norm <= 2 ? 2 : (norm <= 5 ? 5 : 10));
  let step = mult * mag;
  if (integer) step = Math.max(1, Math.round(step));
  const out = [];
  const start = Math.ceil(min / step) * step;
  for (let v = start; v <= max + step * 1e-6 && out.length < 8; v += step) {
    const rounded = integer ? Math.round(v) : Math.round(v * 100) / 100;
    if (!out.length || rounded !== out[out.length - 1]) out.push(rounded);
  }
  if (out.length < 2) {
    const a = Math.round(min);
    const b = Math.round(max);
    return a === b ? [a, a + 1] : [a, b];
  }
  return out;
}

function buildChart(points) {
  if (!points.length) return { html: '' };

  const W = 340;
  const H = 168;
  const padX = 36;
  const padTop = 16;
  const padBottom = 28;

  const values = points.map((p) => p.value);
  let maxV = Math.max.apply(null, values);
  let minV = Math.min.apply(null, values);
  if (maxV === minV) { maxV += 1; minV = Math.max(0, minV - 1); }
  const pad = (maxV - minV) * 0.12;
  maxV += pad;
  minV = Math.max(0, minV - pad);
  const span = maxV - minV || 1;

  const plotW = W - padX - 10;
  const plotH = H - padTop - padBottom;

  const xAt = (i) => (points.length === 1 ? padX + plotW / 2 : padX + (i * plotW) / (points.length - 1));
  const yAt = (v) => padTop + plotH - ((v - minV) / span) * plotH;

  const dots = points.map((p, i) => ({ x: xAt(i), y: yAt(p.value), value: p.value, label: p.label, full: p.full, day: p.day, dupTime: p.dupTime, secs: p.secs, unit: p.unit }));

  // сглаженная линия (Catmull-Rom → bezier)
  let line = 'M' + dots[0].x.toFixed(1) + ' ' + dots[0].y.toFixed(1);
  for (let i = 0; i < dots.length - 1; i += 1) {
    const p0 = dots[i - 1] || dots[i];
    const p1 = dots[i];
    const p2 = dots[i + 1];
    const p3 = dots[i + 2] || p2;
    const c1x = p1.x + (p2.x - p0.x) / 6;
    const c1y = p1.y + (p2.y - p0.y) / 6;
    const c2x = p2.x - (p3.x - p1.x) / 6;
    const c2y = p2.y - (p3.y - p1.y) / 6;
    line += ' C' + c1x.toFixed(1) + ' ' + c1y.toFixed(1) + ' ' + c2x.toFixed(1) + ' ' + c2y.toFixed(1)
      + ' ' + p2.x.toFixed(1) + ' ' + p2.y.toFixed(1);
  }
  const baseY = padTop + plotH;
  const area = line + ' L' + dots[dots.length - 1].x.toFixed(1) + ' ' + baseY + ' L' + dots[0].x.toFixed(1) + ' ' + baseY + ' Z';

  const allInteger = points.every((p) => Number.isInteger(p.value));
  const secs = points.some((p) => p.secs);
  const ticks = niceTicks(minV, maxV, 4, allInteger);
  const gridLines = ticks.map((v) => {
    const gy = yAt(v);
    return '<line class="chart__grid" x1="' + padX + '" x2="' + (W - 10) + '" y1="' + gy.toFixed(1) + '" y2="' + gy.toFixed(1) + '"/>'
      + '<text class="chart__label" x="0" y="' + (gy + 3.5).toFixed(1) + '">' + (secs ? fmtClock(v) : fmtNum(v)) + '</text>';
  }).join('');

  const step = Math.max(1, Math.ceil(dots.length / 5));
  const candidates = new Set();
  dots.forEach((d, i) => {
    if (i % step === 0 || i === dots.length - 1) candidates.add(i);
  });
  // если у дня есть подпись временем, дата этого дня тоже должна попасть на ось
  dots.forEach((d, i) => {
    if (!d.dupTime) return;
    const first = dots.findIndex((x) => x.day === d.day);
    if (first >= 0) candidates.add(first);
  });

  // не даём подписям наползать друг на друга: первая и последняя обязательны,
  // остальные ставим, только если до соседней подписи хватает места
  const shownIdx = new Set([0, dots.length - 1]);
  const minLabelGap = 34;
  Array.from(candidates).sort((a, b) => a - b).forEach((i) => {
    if (shownIdx.has(i)) return;
    if (Array.from(shownIdx).every((j) => Math.abs(dots[j].x - dots[i].x) >= minLabelGap)) shownIdx.add(i);
  });

  const xLabels = dots.map((d, i) => (shownIdx.has(i)
    ? '<text class="chart__label" x="' + d.x.toFixed(1) + '" y="' + (H - 8) + '" text-anchor="middle">' + esc(d.label) + '</text>'
    : '')).join('');

  const circles = dots.map((d, i) => '<circle class="chart__dot' + (i === dots.length - 1 ? ' chart__dot--last' : '') + '" cx="' + d.x.toFixed(1) + '" cy="' + d.y.toFixed(1) + '" r="' + (i === dots.length - 1 ? 4 : 3) + '"/>').join('');

  chartMeta = { W, H, padX, plotW, dots };

  const html = '<div class="chartwrap">'
    + '<svg class="chart" id="chart-svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="График прогресса">'
    + '<defs><linearGradient id="chartGrad" x1="0" y1="0" x2="0" y2="1">'
    + '<stop class="chart__grad-top" offset="0%"/>'
    + '<stop class="chart__grad-bot" offset="100%"/>'
    + '</linearGradient></defs>'
    + gridLines
    + '<path class="chart__area" d="' + area + '"/>'
    + '<path class="chart__line" d="' + line + '"/>'
    + circles + xLabels
    + '</svg>'
    + '<div class="chart__tip" id="chart-tip"></div>'
    + '</div>';

  return { html };
}

function bindChart() {
  const svg = $('#chart-svg');
  const tip = $('#chart-tip');
  if (!svg || !tip || !chartMeta) return;
  const meta = chartMeta;
  const wrap = svg.parentElement;
  if (!wrap || !wrap.addEventListener) return;

  function show(event, pin) {
    // закреплённую подпись не сбиваем простым наведением: она меняется только новым тапом
    if (!pin && tip.classList.contains('is-pinned')) return;
    const rect = svg.getBoundingClientRect();
    const px = (event.clientX - rect.left) / rect.width * meta.W;
    let best = 0;
    let bestDist = Infinity;
    meta.dots.forEach((d, i) => {
      const dist = Math.abs(d.x - px);
      if (dist < bestDist) { bestDist = dist; best = i; }
    });
    const d = meta.dots[best];
    tip.textContent = (d.full || d.label) + ' · ' + (d.secs ? fmtClock(d.value) : fmtNum(d.value)) + (d.unit ? ' ' + d.unit : '');
    // подпись у края графика не должна вылезать за экран: иначе страница
    // начинает ездить по горизонтали
    const dx = d.x / meta.W * rect.width;
    const half = tip.offsetWidth / 2;
    const edge = 4;
    const minLeft = Math.min(half + edge, rect.width / 2);
    const maxLeft = Math.max(half + edge, rect.width - half - edge);
    tip.style.left = Math.min(Math.max(dx, minLeft), maxLeft) + 'px';
    tip.style.top = (d.y / meta.H * rect.height) + 'px';
    tip.classList.add('is-on');
    if (pin) tip.classList.add('is-pinned');
  }

  wrap.addEventListener('pointermove', (event) => show(event, false));
  wrap.addEventListener('pointerdown', (event) => show(event, true));
  wrap.addEventListener('pointerleave', () => {
    // тап на телефоне заканчивается pointerleave — закреплённая подпись должна остаться
    if (!tip.classList.contains('is-pinned')) tip.classList.remove('is-on');
  });
}

/* ----- прогресс ----- */
let progressShareModel = null;

function progressShareButton(enabled) {
  return '<button type="button" class="btn btn--sm" data-action="progress-share" aria-haspopup="dialog"'
    + (enabled ? '' : ' disabled aria-describedby="progress-share-hint"')
    + '>' + icon('share') + 'Поделиться</button>'
    + (enabled ? '' : '<p id="progress-share-hint" class="card__note">Нужно хотя бы две записи.</p>');
}

function progressShareSet(row, kind) {
  let best = null;
  for (const set of row.sets) {
    const reps = num(set.reps);
    const weight = num(set.weight);
    const dist = num(set.dist);
    if (reps <= 0 || (kind === 'pace' && dist <= 0)) continue;
    const value = kind === 'weight' ? weight : (kind === 'pace' ? reps / dist : reps);
    if (!best || (kind === 'pace' ? value < best.value : value > best.value)
      || (kind === 'weight' && value === best.value && reps > best.reps)) best = { value, reps };
  }
  return best;
}

function progressShareResult(last, everRows, paceMetric, secs, tonne) {
  const kind = paceMetric ? 'pace' : (secs ? 'time'
    : (tonne && last.sets.some((set) => num(set.reps) > 0 && num(set.weight) > 0) ? 'weight' : 'reps'));
  const best = progressShareSet(last, kind);
  const first = everRows.map((row) => progressShareSet(row, kind))
    .find((set) => set && (kind !== 'weight' || set.value > 0));
  const isClock = kind === 'pace' || kind === 'time';
  const format = isClock ? fmtClock : fmtNum;
  const unit = kind === 'weight' ? ' кг' : (kind === 'pace' ? ' /км' : '');
  const caption = kind === 'pace' ? 'Лучший темп · последняя тренировка' : 'Лучший подход · последняя тренировка';
  const latest = best ? format(best.value) + unit + (kind === 'weight' ? ' × ' + fmtNum(best.reps) : '') : '—';
  const diff = best && first ? (isClock ? Math.round(best.value) - Math.round(first.value) : best.value - first.value) : 0;
  const sign = diff > 0 ? '+' : (diff < 0 ? '−' : '');
  const benefit = kind === 'pace' ? -diff : diff;
  return {
    latest,
    caption,
    change: best && first ? sign + format(Math.abs(diff)) + (kind === 'reps' ? ' повт.' : unit) : '',
    changeColor: benefit > 0 ? '#3ddc97' : (benefit < 0 ? '#ff7b72' : '')
  };
}

async function drawProgressShare(canvas, data) {
  const head = (size) => '600 ' + size + 'px Unbounded';
  const body = '700 36px "Golos Text"';
  const mono = '700 136px "JetBrains Mono"';
  await Promise.all([
    document.fonts.load(head(66), data.name + ' Iron Tracker'),
    document.fonts.load(body, data.period + ' ' + data.metric + ' ' + data.caption + ' с начала'),
    document.fonts.load(mono, [data.latest, data.change, data.firstDate, data.lastDate].join(' '))
  ]);

  const ctx = canvas.getContext('2d');
  const text = '#f4f4f5';
  const muted = '#a4a4ae';
  const line = '#35353d';
  const accent = '#3ddc97';
  const left = 88;
  const right = 992;

  function label(value, x, y, font, color, width, align = 'left') {
    ctx.font = font;
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.fillText(value, x, y, width);
  }

  ctx.fillStyle = '#0a0a0b';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  label(data.period, left, 257, body, muted, right - left);

  const titleWidth = right - left - 8;
  const words = data.name.trim().split(/\s+/);
  let titleSize = 66;
  let titleLines;
  // У длинных названий сначала сокращаем кегль, затем размещаем строки в отведённом блоке.
  while (true) {
    titleLines = [''];
    ctx.font = head(titleSize);
    for (const word of words) {
      const i = titleLines.length - 1;
      const candidate = titleLines[i] ? titleLines[i] + ' ' + word : word;
      if (titleLines[i] && ctx.measureText(candidate).width > titleWidth && (titleSize > 32 || titleLines.length < 3)) {
        titleLines.push(word);
      } else {
        titleLines[i] = candidate;
      }
    }
    if (titleSize === 32 || (titleLines.length <= 3 && titleLines.every((value) => ctx.measureText(value).width <= titleWidth))) break;
    titleSize = Math.max(32, titleSize - 4);
  }
  titleLines.forEach((value, i) => label(value, left + 4, 362 + i * (titleSize + 20), head(titleSize), text, titleWidth));

  label(data.caption, left, 645, body, muted, right - left);
  label(data.latest, left, 790, mono, text, right - left);
  if (data.change) label(data.change + ' с начала', left, 875, body, data.changeColor || muted, right - left);

  ctx.fillStyle = '#141416';
  ctx.beginPath();
  ctx.roundRect(left, 981, right - left, 545, 36);
  ctx.fill();
  label(data.metric, left + 40, 1064, body, text, right - left - 80);

  const values = data.points.map((point) => point.value);
  const lo = values.reduce((a, b) => Math.min(a, b));
  const hi = values.reduce((a, b) => Math.max(a, b));
  const pad = Math.max((hi - lo) * .14, lo === hi ? 1 : 0);
  const min = Math.max(0, lo - pad);
  const max = hi + pad;
  const x0 = left + 190;
  const x1 = right - 48;
  const top = 1126;
  const bottom = 1395;
  const yAt = (value) => bottom - (value - min) / (max - min) * (bottom - top);
  const smallMono = '700 30px "JetBrains Mono"';
  ctx.strokeStyle = line;
  ctx.lineWidth = 2;
  for (const value of niceTicks(min, max, 4, values.every(Number.isInteger))) {
    const y = yAt(value);
    ctx.beginPath();
    ctx.moveTo(x0, y);
    ctx.lineTo(x1, y);
    ctx.stroke();
    label(data.showVal(value), x0 - 18, y + 10, smallMono, muted, 128, 'right');
  }
  const dots = values.map((value, i) => [x0 + (x1 - x0) * i / (values.length - 1), yAt(value)]);
  const trace = new Path2D();
  trace.moveTo(...dots[0]);
  for (const dot of dots.slice(1)) trace.lineTo(...dot);
  const area = new Path2D(trace);
  area.lineTo(x1, bottom);
  area.lineTo(x0, bottom);
  area.closePath();
  const gradient = ctx.createLinearGradient(0, top, 0, bottom);
  gradient.addColorStop(0, '#3ddc9740');
  gradient.addColorStop(1, '#3ddc9704');
  ctx.fillStyle = gradient;
  ctx.fill(area);
  ctx.strokeStyle = accent;
  ctx.lineWidth = 6;
  ctx.lineJoin = 'round';
  ctx.stroke(trace);
  for (const [i, [x, y]] of dots.entries()) {
    ctx.beginPath();
    ctx.arc(x, y, i === dots.length - 1 ? 10 : 5, 0, Math.PI * 2);
    ctx.fillStyle = accent;
    ctx.fill();
  }
  label(data.firstDate, x0, 1471, smallMono, muted, 305);
  label(data.lastDate, x1, 1471, smallMono, muted, 305, 'right');

  label('Iron Tracker', left, 1657, '600 40px Unbounded', text, right - left);
  label('klambor.github.io/iron-tracker', left, 1711, smallMono, muted, right - left);
}

async function openProgressShare() {
  const dialog = $('#progress-share-dialog');
  const model = progressShareModel;
  if (!dialog || dialog.open || !model) return;

  const canvas = dialog.querySelector('canvas');
  const saveButton = dialog.querySelector('[data-progress-download]');
  const shareButton = dialog.querySelector('[data-progress-native]');
  const status = dialog.querySelector('[role="status"]');
  saveButton.disabled = true;
  shareButton.hidden = true;
  canvas.hidden = true;
  status.textContent = 'Готовим карточку…';
  dialog.showModal();

  const attempt = new AbortController();
  dialog.addEventListener('close', () => attempt.abort(), { once: true });
  try {
    await drawProgressShare(canvas, model);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!blob) throw new Error('PNG не создан');
    if (attempt.signal.aborted || !dialog.open || !dialog.isConnected) return;
    const filename = 'iron-tracker-progress.png';
    saveButton.onclick = () => download(blob, filename);
    saveButton.disabled = false;
    canvas.hidden = false;
    status.textContent = '';

    const file = new File([blob], filename, { type: 'image/png' });
    const payload = { files: [file] };
    if (navigator.share && navigator.canShare?.(payload)) {
      shareButton.hidden = false;
      shareButton.onclick = async () => {
        try {
          await navigator.share(payload);
        } catch (error) {
          if (error.name !== 'AbortError') status.textContent = 'Не удалось поделиться. Карточку можно скачать.';
        }
      };
    }
  } catch {
    if (!attempt.signal.aborted) status.textContent = 'Не удалось создать карточку. Открой её ещё раз.';
  }
}

function viewProgress() {
  progressShareModel = null;
  const exercises = allExercises();
  if (!exercises.length) {
    return pageHead('Прогресс')
      + '<div class="card empty"><div class="empty__ico">' + icon('activity') + '</div>'
      + 'Пока нет данных. Сделай первую тренировку — здесь появятся графики.</div>'
      + '<div class="card progress-share">' + progressShareButton(false) + '</div>';
  }

  const currentKey = (ui.progressExerciseKey && exercises.some((ex) => ex.key === ui.progressExerciseKey))
    ? ui.progressExerciseKey
    : exercises[0].key;

  const rangeDays = ui.progressRange === 'all' ? null : Number(ui.progressRange) || 90;
  const from = rangeDays ? (() => { const d = dayStart(new Date()); d.setDate(d.getDate() - (rangeDays - 1)); return d; })() : null;

  // хронология по дате: в старых бэкапах сессии могли лежать в обратном порядке,
  // а графику и разницам нужен строгий порядок — слева старые, справа свежие
  const chronological = state.sessions.slice().sort((a, b) => new Date(a.date) - new Date(b.date));
  const entryOf = (session) => session.entries.find((item) => normName(item.name) === currentKey);

  const allRows = [];
  chronological.forEach((session) => {
    if (from && new Date(session.date) < from) return;
    const entry = entryOf(session);
    if (!entry || !entry.sets.length) return;
    allRows.push({ id: session.id, date: session.date, sets: entry.sets, type: exType(entry) });
  });

  // метрика упражнения: бег с дистанцией → темп, время → секунды, есть вес → тоннаж, иначе повторы.
  // Записи «Бега» без дистанции (старые, до смены типа) темп не посчитать — они просто не попадают на график
  const paceRows = allRows.filter((row) => {
    if (row.type !== 'run') return false;
    const st = runStats(row.sets);
    return st.dist > 0 && st.time > 0;
  });
  const paceMetric = paceRows.length > 0;
  const rows = paceMetric ? paceRows : allRows;
  const skipped = allRows.length - rows.length;
  const secs = !paceMetric && rows.length > 0 && rows.every((row) => row.type === 'time' || row.type === 'run');
  const tonne = !paceMetric && !secs && rows.some((row) => row.type === 'weight' || row.sets.some((set) => num(set.weight) > 0));

  const rowTotal = (row) => (paceMetric ? runStats(row.sets).pace
    : (tonne ? Math.round(tonnage(row.sets)) : sumSets(row.sets)));
  rows.forEach((row) => { row.total = rowTotal(row); });

  // «с начала»: самая первая запись упражнения за всё время, без фильтра периода.
  // Так видно рост от старта, а не только шаг с прошлой тренировки
  const everRows = [];
  chronological.forEach((session) => {
    const entry = entryOf(session);
    if (!entry || !entry.sets.length) return;
    const row = { id: session.id, date: session.date, sets: entry.sets, type: exType(entry) };
    if (paceMetric) {
      const st = runStats(row.sets);
      if (!(st.dist > 0 && st.time > 0)) return;
    }
    row.total = rowTotal(row);
    everRows.push(row);
  });
  const startRow = everRows.length > 1 ? everRows[0] : null;
  const lastEver = everRows.length ? everRows[everRows.length - 1] : null;

  const showVal = (v) => ((secs || paceMetric) ? fmtClock(v) : fmtNum(v));
  // единица измерения — мелким шрифтом рядом с крупным числом, чтобы влезало в узкую плитку
  const unitHtml = paceMetric ? '<span class="stat__u"> /км</span>' : (tonne ? '<span class="stat__u"> кг</span>' : '');

  const last = rows[rows.length - 1];
  const prev = rows[rows.length - 2];
  const best = rows.length
    ? rows.reduce((acc, row) => (paceMetric ? Math.min(acc, row.total) : Math.max(acc, row.total)),
      paceMetric ? Infinity : 0)
    : null;
  const delta = last && prev ? last.total - prev.total : null;
  const fromStart = startRow && lastEver ? lastEver.total - startRow.total : null;

  /** плитка разницы: знак, короткая единица и цвет (для темпа меньше — лучше) */
  const deltaCell = (value) => {
    if (value == null) return { html: '—', cls: '' };
    const better = paceMetric ? -value : value;
    let cls = better > 0 ? ' stat__value--good' : (better < 0 ? ' stat__value--bad' : '');
    const sign = value > 0 ? '+' : (value < 0 ? '−' : '');
    const abs = Math.abs(value);
    let plain;
    let html;
    if (paceMetric) {
      plain = sign + fmtClock(abs);
      html = plain + '<span class="stat__u"> /км</span>';
    } else if (secs) {
      // до минуты — «+20 с», дальше — «+1:20»: так цифра влезает в плитку на 320 px
      plain = abs < 60 ? sign + fmtSecsShort(abs) : sign + fmtClock(abs);
      html = plain;
    } else if (tonne) {
      plain = sign + fmtNum(abs);
      html = plain + '<span class="stat__u"> кг</span>';
    } else {
      plain = sign + fmtNum(abs);
      html = plain + '<span class="stat__u"> повт.</span>';
    }
    // длинное число в узкой плитке ужимаем шрифтом, а не троеточием
    if (plain.length > 9) cls += ' stat__value--fit';
    return { html, cls };
  };
  const deltaPrev = deltaCell(delta);
  const deltaStart = deltaCell(fromStart);

  const currentName = (exercises.find((ex) => ex.key === currentKey) || exercises[0]).name;

  const seenDays = new Set();
  const points = rows.map((row) => {
    const d = new Date(row.date);
    const key = d.toDateString();
    const time = d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
    const isDup = seenDays.has(key);
    if (!isDup) seenDays.add(key);
    return {
      // две и более тренировки в один день — вторую подписываем временем
      label: isDup ? time : (d.getDate() + ' ' + MONTHS_SHORT[d.getMonth()]),
      dupTime: isDup,
      day: key,
      full: d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' }) + ', ' + time,
      value: row.total,
      secs: secs || paceMetric,
      unit: paceMetric ? '/км' : (tonne ? 'кг' : '')
    };
  });

  const chart = points.length ? buildChart(points).html : '';

  const recent = rows.slice(-8).reverse().map((row) => {
    const rowWeight = row.type === 'weight' || row.sets.some((set) => num(set.weight) > 0);
    return entryRowHtml(
      esc(fmtDate(row.date)),
      setsMarkup(row.sets, row.type, tonne && rowWeight),
      '<b>' + showVal(row.total) + (paceMetric ? PACE_UNIT : (tonne ? ' кг' : '')) + '</b>'
    );
  }).join('');

  const rangeOptions = [['30', '30 дней'], ['90', '90 дней'], ['all', 'Всё время']];
  const ranges = rangeOptions.map(([key, label]) => (
    '<button class="' + (ui.progressRange === key ? 'is-active' : '') + '" data-action="range" data-range="' + key + '">' + label + '</button>'
  )).join('');
  const metric = paceMetric ? 'Темп (мин:сек на км) · меньше — быстрее'
    : (secs ? 'Сумма времени (мин:сек)' : (tonne ? 'Тоннаж (объём), кг' : 'Сумма повторов'));
  const canShare = points.length >= 2;
  if (canShare) {
    const dateOptions = { day: '2-digit', month: '2-digit', year: 'numeric' };
    if (points[0].day === points[points.length - 1].day) {
      dateOptions.hour = dateOptions.minute = '2-digit';
    }
    const dates = new Intl.DateTimeFormat('ru-RU', dateOptions);
    const formatShareDate = (value) => {
      const date = new Date(value);
      return value && Number.isFinite(date.getTime()) ? dates.format(date) : 'Дата не указана';
    };
    progressShareModel = {
      name: String(currentName),
      period: rangeOptions.find(([key]) => ui.progressRange === key)?.[1] || '90 дней',
      metric,
      points,
      showVal,
      ...progressShareResult(last, everRows, paceMetric, secs, tonne),
      firstDate: formatShareDate(rows[0].date),
      lastDate: formatShareDate(last.date)
    };
  }

  return ''
    + pageHead('Прогресс', rows.length ? 'Записей: ' + rows.length : 'Пока нет записей')
    + '<div class="card">'
    + '<button class="expick" data-action="open-expick" aria-haspopup="dialog">'
    + '<span class="expick__body"><span class="expick__label">Упражнение</span>'
    + '<span class="expick__value">' + esc(currentName) + '</span></span>'
    + '<span class="expick__chev">' + icon('chevron') + '</span>'
    + '</button>'
    + '<div class="segmented">' + ranges + '</div>'
    + '<div class="statgrid statgrid--4" style="margin-bottom:0">'
    + '<div class="stat"><div class="stat__label">' + (paceMetric ? 'Последний темп' : (tonne ? 'Последний' : 'Последняя')) + '</div><div class="stat__value">' + (last ? showVal(last.total) + unitHtml : '—') + '</div></div>'
    + '<div class="stat"><div class="stat__label">' + (paceMetric ? 'Лучший темп' : (tonne ? 'Лучший' : 'Лучшая')) + '</div><div class="stat__value">' + (best == null ? '—' : showVal(best) + unitHtml) + '</div></div>'
    + '<div class="stat"><div class="stat__label">С прошлой</div><div class="stat__value' + deltaPrev.cls + '">' + deltaPrev.html + '</div></div>'
    + '<div class="stat"><div class="stat__label">С начала</div><div class="stat__value' + deltaStart.cls + '">' + deltaStart.html + '</div></div>'
    + '</div>'
    + '<p class="card__note" style="margin-top:12px">«С прошлой» — разница с предыдущей тренировкой,'
    + ' «С начала» — с самой первой записью этого упражнения'
    + (startRow ? ' (' + esc(fmtDate(startRow.date)) + ')' : '') + '.</p>'
    + '</div>'
    + (chart
      ? '<div class="card"><div class="card__title">'
        + metric
        + '</div><div class="progress-share">' + progressShareButton(canShare) + '</div>' + chart
        + (skipped > 0
          ? '<p class="card__note" style="margin-top:10px">Ещё ' + skipped + ' ' + plural(skipped, 'запись', 'записи', 'записей')
            + ' без дистанции — ' + plural(skipped, 'она не попала', 'они не попали', 'они не попали') + ' на график темпа.</p>'
          : '')
        + '</div>'
      : '<div class="card"><div class="progress-share">' + progressShareButton(false)
        + '</div><div class="card__note">По этому упражнению за выбранный период записей нет.</div></div>')
    + (recent ? '<div class="card"><div class="card__title">Последние записи</div>' + recent + '</div>' : '')
    + (canShare ? '<dialog id="progress-share-dialog" class="progress-share-dialog" aria-labelledby="progress-share-title">'
      + '<div class="progress-share-dialog__head"><h2 id="progress-share-title">Карточка прогресса</h2>'
      + '<button type="button" class="icon-btn icon-btn--ghost" data-action="progress-share-close" aria-label="Закрыть" autofocus>' + icon('x') + '</button></div>'
      + '<canvas width="1080" height="1920" role="img" aria-label="Карточка с графиком прогресса" hidden></canvas>'
      + '<div class="card__note" role="status"></div><div class="progress-share-dialog__actions">'
      + '<button type="button" class="btn btn--primary" data-progress-download disabled>' + icon('download') + 'Скачать</button>'
      + '<button type="button" class="btn" data-progress-native hidden>' + icon('share') + 'Поделиться</button>'
      + '</div></dialog>' : '');
}

/* ----- история ----- */
function viewHistory() {
  if (!state.sessions.length) {
    return pageHead('История')
      + '<div class="card empty"><div class="empty__ico">' + icon('history') + '</div>'
      + 'Здесь появятся все тренировки: дата, упражнения, подходы и заметки.</div>';
  }

  const sessions = state.sessions.slice().reverse();
  let html = '';
  let currentMonth = '';

  sessions.forEach((session) => {
    const key = monthKey(session.date);
    if (key !== currentMonth) {
      currentMonth = key;
      html += '<div class="month">' + esc(monthLabel(session.date)) + '</div>';
    }

    const totals = sessionTotals(session);
    const head = sessionHeadline(session);
    const d = new Date(session.date);
    const duration = session.duration ? fmtElapsed(session.duration) : '';
    const note = session.note ? '<p class="hnote">' + esc(session.note) + '</p>' : '';
    const details = session.entries.map((entry) => {
      const type = exType(entry);
      const hasWeight = type !== 'time' && type !== 'run' && entry.sets.some((set) => num(set.weight) > 0);
      let sumLine = hasWeight ? 'Σ ' + fmtNum(Math.round(tonnage(entry.sets))) + ' кг' : '';
      if (type === 'run') {
        const st = runStats(entry.sets);
        sumLine = st.pace > 0 ? paceText(st.pace) : (st.dist > 0 ? fmtKm(st.dist) + ' км' : '');
      }
      return entryRowHtml(esc(entry.name), setsMarkup(entry.sets, type, hasWeight), sumLine);
    }).join('');

    const meta = '<span>' + icon('dumbbell') + session.entries.length + ' ' + plural(session.entries.length, 'упражнение', 'упражнения', 'упражнений') + '</span>'
      + (totals.dist > 0 ? '<span>' + icon('activity') + fmtKm(totals.dist) + ' км</span>' : '')
      + (duration ? '<span>' + icon('timer') + duration + '</span>' : '')
      + (session.note ? '<span>' + icon('book') + 'заметка</span>' : '');

    html += '<div class="card" style="padding:12px 14px">'
      + '<div class="hcard" style="padding:0;border:0;background:none;margin:0">'
      + '<div class="hcard__date"><span class="hcard__day">' + d.getDate() + '</span>'
      + '<span class="hcard__mon">' + MONTHS_SHORT[d.getMonth()] + '</span></div>'
      + '<div class="hcard__body"><div class="hcard__name">' + esc(session.dayName)
      + (sessionCountsForPlan(session) ? '' : '<span class="htag">вне плана</span>') + '</div>'
      + '<div class="hcard__meta">' + meta + '</div></div>'
      + '<div class="hcard__actions">'
      + '<div class="hcard__total">' + esc(head.value) + '<span>' + esc(head.unit) + '</span></div>'
      + '<button class="icon-btn icon-btn--ghost icon-btn--danger hcard__del" data-action="del-session" data-id="' + session.id + '" title="Удалить тренировку" aria-label="Удалить тренировку">' + icon('trash') + '</button>'
      + '</div>'
      + '</div>'
      + note
      + '<details><summary>Подходы</summary><div class="details-body">' + details + '</div></details>'
      + '</div>';
  });

  return pageHead('История', sessions.length + ' ' + plural(sessions.length, 'тренировка', 'тренировки', 'тренировок') + ' всего') + html;
}

/* ----- программа: две вкладки ----- */
function viewProgram() {
  const tab = ui.programTab === 'catalog' ? 'catalog' : 'mine';
  const tabs = '<div class="segmented" role="tablist">'
    + '<button class="' + (tab === 'mine' ? 'is-active' : '') + '" data-action="program-tab" data-tab-key="mine" role="tab" aria-selected="' + (tab === 'mine' ? 'true' : 'false') + '">Моя программа</button>'
    + '<button class="' + (tab === 'catalog' ? 'is-active' : '') + '" data-action="program-tab" data-tab-key="catalog" role="tab" aria-selected="' + (tab === 'catalog' ? 'true' : 'false') + '">Каталог программ</button>'
    + '</div>';

  return ''
    + pageHead('Программа', tab === 'mine' ? 'Меняй под себя — сохраняется сразу' : 'Четыре программы под разные цели')
    + tabs
    + (tab === 'catalog' ? viewCatalog() : viewMyProgram());
}

/** предупреждение о здоровье: общее для каталога и тренировки */
function safetyNote() {
  return '<p class="safety">' + icon('alert')
    + '<span>Есть травмы или ограничения — согласуй программу со специалистом. '
    + 'Если упражнение вызывает боль, прекрати его.</span></p>';
}

function viewCatalog() {
  const currentId = state.program.programId;
  const list = PROGRAMS.map((program) => {
    const isCurrent = program.id === currentId;
    const levels = (program.levels || LEVEL_IDS).map((id) => levelName(id)).join(' · ');
    return '<button class="progcard progcard--' + program.id + (isCurrent ? ' is-current' : '') + '"'
      + ' data-action="open-program" data-id="' + program.id + '">'
      + '<span class="progcard__art"><img src="' + esc(program.image) + '" alt="" loading="lazy"></span>'
      + '<span class="progcard__body">'
      + '<span class="progcard__top"><span class="progcard__name">' + esc(program.name) + '</span>'
      + (isCurrent ? '<span class="progcard__badge">сейчас</span>' : '') + '</span>'
      + '<span class="progcard__purpose">' + esc(program.purpose) + '</span>'
      + '<span class="progcard__meta">' + icon('calendar') + program.goal + ' в неделю'
      + '<span class="dotsep">·</span>' + esc(program.duration) + '</span>'
      + '<span class="progcard__meta progcard__meta--levels">' + esc(levels) + '</span>'
      + '<span class="progcard__equip">' + esc(program.equipment) + '</span>'
      + '</span>'
      + '</button>';
  }).join('');

  return '<p class="card__note" style="margin:4px 0 12px">Открой карточку — там описание, расписание, разминка и все упражнения с инструкциями.</p>'
    + '<div class="proglist">' + list + '</div>'
    + safetyNote();
}

function viewProgramDetail() {
  const program = programById(ui.tplId);
  if (!program) return viewCatalog();
  const level = programLevelFor(program);
  const ctx = programCtx();
  const days = materializeProgram(program, level, ctx);
  const isCurrent = state.program.programId === program.id;
  const levelList = program.levels || LEVEL_IDS;
  const skill = program.dynamic === 'skill' ? programSkill(program, ctx) : null;
  const stepIdx = skill ? skillStepIndex(skill, ctx) : 0;

  const levelChips = levelList.map((id) => (
    '<button class="chip' + (id === level ? ' is-on' : '') + '" data-action="pick-level" data-level="' + id + '"'
    + ' aria-pressed="' + (id === level ? 'true' : 'false') + '">' + esc(levelName(id)) + '</button>'
  )).join('');

  // у применённой программы показываем свои дни недели, у каталога — рекомендацию
  const myPlan = weekPlan();
  const scheduleItems = isCurrent && myPlan.some((ids) => ids.length)
    ? WD_LETTERS.map((letter, i) => {
      const rowDays = (myPlan[i] || []).map(dayById).filter(Boolean);
      return { day: letter, text: rowDays.length ? rowDays.map((d) => d.name).join(' · ') : 'отдых' };
    })
    : program.schedule;
  const schedule = scheduleItems.map((item) => (
    '<div class="sched__row' + (/отдых/.test(item.text) ? ' is-rest' : '') + '">'
    + '<span class="sched__day">' + esc(item.day) + '</span>'
    + '<span class="sched__text">' + esc(item.text) + '</span></div>'
  )).join('');

  const warmup = warmupFor(program, ctx).map((item) => (
    '<li><div><b>' + esc(item.name) + '</b><span>' + esc(item.text) + '</span>' + warmupTechnique(item) + '</div>'
    + '<em>' + esc(item.time) + '</em></li>'
  )).join('');

  const skillBlock = skill ? ''
    + '<section class="block"><div class="block__head"><h2>Путь к элементу</h2></div>'
    + '<div class="card">'
    + (!state.skillIntroSeen
      ? '<div class="callout"><b>Сначала выбери элемент</b>'
        + '<span>От него зависят подводящие упражнения и вся прогрессия. Можно поменять в любой момент.</span>'
        + '<button class="btn btn--sm btn--primary" data-action="skill-intro">Выбрать элемент</button></div>'
      : '')
    + '<div class="skillpick" role="group" aria-label="Какой элемент осваиваем">'
    + SKILLS.map((item) => (
      '<button class="chip chip--sm' + (item.id === skill.id ? ' is-on' : '') + '" data-action="pick-skill" data-skill="' + item.id + '"'
      + ' aria-pressed="' + (item.id === skill.id ? 'true' : 'false') + '">' + esc(item.name) + '</button>'
    )).join('')
    + '</div>'
    + '<p class="card__note" style="margin-top:10px">' + esc(skill.why) + '</p>'
    + '<p class="card__note" style="margin-top:10px">Каждая тренировка начинается с разминки. Затем выполни рабочий план ступени и отметь результат, когда выполнишь критерий.</p>'
    + skillProgressHtml(skill, stepIdx)
    + '</div></section>' : '';

  const dayBlocks = days.map((day, di) => {
    const count = day.exercises.length;
    const currentDay = isCurrent ? state.program.days[di] : null;
    const rows = day.exercises.map((item) => (
      '<button class="exline" data-action="ex-card" data-lib="' + esc(item.libId) + '"'
      + ' data-sets="' + item.sets + '" data-reps="' + esc(item.reps) + '" data-per="' + esc(item.per || '') + '"'
      + ' data-rest="' + item.rest + '">'
      + exThumb(exById(item.libId))
      + '<span class="exline__body"><span class="exline__name">' + esc(item.name) + '</span>'
      + '<span class="exline__plan">' + esc(planLine(item)) + (item.note ? ' · ' + esc(item.note) : '') + '</span></span>'
      + '<span class="exline__rest">' + icon('timer') + restText(item.rest) + '</span>'
      + '</button>'
    )).join('');

    return '<div class="dayblock">'
      + '<div class="dayblock__head">'
      + '<span class="dayblock__badge">' + esc(day.short || (di + 1)) + '</span>'
      + '<div class="dayblock__titles"><b>' + esc(day.name) + '</b>'
      + '<span>' + count + ' ' + plural(count, 'упражнение', 'упражнения', 'упражнений') + '</span></div>'
      + (currentDay
        ? '<button class="btn btn--sm" data-action="start-day" data-day="' + currentDay.id + '">' + icon('play') + 'Начать</button>'
        : '')
      + '</div>'
      + '<div class="dayblock__list">' + rows + '</div>'
      + '</div>';
  }).join('');

  const applyRow = isCurrent
    ? '<div class="applybar"><div class="applybar__text"><b>Программа в работе</b><span>'
      + esc(levelName(level)) + ' · ' + (program.goal ? program.goal + ' в неделю' : '') + '</span></div>'
      + '<button class="btn btn--primary" data-action="go-workout">' + icon('play') + 'К тренировке</button></div>'
    : '<div class="applybar applybar--stack"><div class="applybar__text"><b>Взять программу?</b>'
      + '<span>«Применить» заменит дни. «Дни в неделю» добавят их к твоим — потом расставишь по дням сам.</span></div>'
      + '<div class="row row--wrap">'
      + '<button class="btn btn--primary" data-action="apply-program" data-id="' + program.id + '" data-level="' + level + '">Применить</button>'
      + '<button class="btn" data-action="add-program" data-id="' + program.id + '" data-level="' + level + '">' + icon('plus') + 'Дни в неделю</button>'
      + '</div></div>';

  return ''
    + '<div class="detail-head">'
    + '<button class="icon-btn icon-btn--ghost" data-action="close-program" aria-label="Назад в каталог">' + icon('back') + '</button>'
    + '<span class="detail-head__label">Каталог программ</span>'
    + '</div>'
    + '<div class="proghero" style="--program-cover: url(' + esc(program.image) + ')">'
    + '<span class="proghero__cover">' + esc(program.cover) + '</span>'
    + '<h1 class="proghero__title">' + esc(program.name) + '</h1>'
    + '<p class="proghero__purpose">' + esc(program.purpose) + '</p>'
    + '<div class="proghero__meta">' + icon('calendar') + (program.goal ? program.goal + ' в неделю' : 'вне плана')
    + '<span class="dotsep">·</span>' + icon('clock') + esc(program.duration) + '</div>'
    + '</div>'
    + '<div class="metagrid">'
    + '<div class="metacell"><span>Частота</span><b>' + (program.goal ? program.goal + ' раза в неделю' : '—') + '</b></div>'
    + '<div class="metacell"><span>Занятие</span><b>' + esc(program.duration) + '</b></div>'
    + '<div class="metacell"><span>Уровни</span><b>' + esc(levelList.map(levelName).join(' · ')) + '</b></div>'
    + '<div class="metacell"><span>Оборудование</span><b>' + esc(program.equipment) + '</b></div>'
    + '</div>'
    + safetyNote()
    + '<section class="block block--tight"><div class="block__head"><h2>О программе</h2></div>'
    + '<div class="card"><p class="progtext">' + esc(program.desc) + '</p>'
    + '<p class="card__note" style="margin-top:10px">' + esc(program.audience) + '</p></div></section>'
    + '<section class="block block--tight"><div class="block__head"><h2>Уровень</h2>'
    + '<span class="block__hint">' + esc(levelName(level)) + '</span></div>'
    + '<div class="card"><div class="levelpick">' + levelChips + '</div>'
    + '<p class="card__note" style="margin-top:10px">' + esc(levelById(level).desc)
    + (program.levelsNote ? ' ' + esc(program.levelsNote) + '.' : '')
    + (isCurrent ? ' Сейчас программа идёт на уровне «' + esc(levelName(state.program.level)) + '» — изменения применятся после «Применить».' : '')
    + '</p></div></section>'
    + skillBlock
    + '<section class="block"><div class="block__head"><h2>Расписание</h2>'
    + (isCurrent ? '<span class="block__hint">твои дни</span>' : '') + '</div>'
    + '<div class="card card--flat"><div class="sched">' + schedule + '</div></div>'
    + '<p class="card__note" style="margin:10px 2px 0">' + (isCurrent
      ? 'Дни недели меняются в «Моей программе» — блок «Дни недели».'
      : 'Это рекомендованное расписание. Свои дни выберешь после применения программы.') + '</p>'
    + '</section>'
    + '<section class="block"><div class="block__head"><h2>Разминка</h2><span class="block__hint">5–10 мин</span></div>'
    + '<div class="card"><ul class="warmlist">' + warmup + '</ul>'
    + '<p class="card__note" style="margin-top:10px">Разминка не считается рабочими подходами и не идёт в историю.</p></div></section>'
    + '<section class="block"><div class="block__head"><h2>Тренировки</h2>'
    + '<span class="block__hint">' + days.length + ' ' + plural(days.length, 'день', 'дня', 'дней') + '</span></div>'
    + dayBlocks + '</section>'
    + '<section class="block"><div class="block__head"><h2>Как заниматься</h2></div>'
    + '<div class="card"><ul class="tiplist">' + program.tips.map((tip) => '<li>' + esc(tip) + '</li>').join('') + '</ul>'
    + (program.extra && isCurrent ? '<button class="btn btn--sm" style="margin-top:12px" data-action="add-arms">' + icon('plus') + 'Добавить руки в дни А и Б</button>' : '')
    + (program.extra && !isCurrent ? '<p class="card__note" style="margin-top:10px">Блок на бицепс и трицепс добавится после применения программы.</p>' : '')
    + '</div></section>'
    + applyRow;
}

/** строка упражнения в редакторе программы: ручка, миниатюра, имя, тип, подходы, отдых */
function exRowHtml(ex, di, ei) {
  const lib = libFor(ex);
  const type = exType(ex);
  const setsOptions = Array.from({ length: 12 }, (_, i) => i + 1).map((n) => (
    '<option value="' + n + '"' + (ex.sets === n ? ' selected' : '') + '>' + n + '</option>'
  )).join('');
  const restOptions = [45, 60, 75, 90, 120, 150, 180, 240, 300].map((sec) => (
    '<option value="' + sec + '"' + (Math.abs(num(ex.rest) - sec) < 1 ? ' selected' : '') + '>' + restText(sec) + '</option>'
  )).join('');
  const chips = EX_TYPES.map((t) => (
    '<button class="typechip' + (type === t.id ? ' is-on' : '') + '"'
    + ' data-action="ex-type" data-day="' + di + '" data-ex="' + ei + '" data-type="' + t.id + '"'
    + ' aria-pressed="' + (type === t.id ? 'true' : 'false') + '">' + t.label + '</button>'
  )).join('');
  const distControl = type === 'run'
    ? '<label class="distfield" title="Дистанция подставится в подходы">'
      + '<input type="number" inputmode="decimal" min="0" max="200" maxlength="6" step="0.1"'
      + ' placeholder="3" value="' + esc(ex.dist == null ? '' : ex.dist) + '"'
      + ' data-field="ex-dist" data-day="' + di + '" data-ex="' + ei + '" aria-label="Дистанция, км">'
      + '<span>км</span></label>'
    : '';
  const ready = progressHint(ex);

  return '<div class="ex-row" data-row-ex data-day="' + di + '" data-ex="' + ei + '">'
    + '<div class="ex-row__top">'
    + '<button class="ex-grip" data-drag="ex" data-day="' + di + '" data-ex="' + ei + '"'
    + ' aria-label="Перетащи упражнение, чтобы изменить порядок" title="Зажми и перетащи">' + icon('grip') + '</button>'
    + '<button class="ex-thumb" data-action="ex-card" data-lib="' + esc(ex.libId || '') + '" data-ex="' + ex.id + '"'
    + ' aria-label="Инструкция упражнения">' + exThumb(lib) + '</button>'
    + '<input type="text" value="' + esc(ex.name) + '" data-field="ex-name" data-day="' + di + '" data-ex="' + ei + '" aria-label="Название упражнения">'
    + '<button class="icon-btn icon-btn--ghost icon-btn--danger" data-action="del-ex" data-day="' + di + '" data-ex="' + ei + '" title="Удалить упражнение" aria-label="Удалить упражнение">' + icon('x') + '</button>'
    + '</div>'
    + '<div class="ex-planline">'
    + '<span class="ex-plan">' + esc(planLine(ex)) + '</span>'
    + (ready ? '<span class="ex-ready">' + icon('trending') + 'пора усложнять</span>' : '')
    + '</div>'
    + '<div class="ex-controls' + (type === 'run' ? ' ex-controls--run' : '') + '">'
    + '<div class="typechips" role="group" aria-label="Тип учёта">' + chips + '</div>'
    + '<label class="mini sel"><span>подх.</span><select data-field="ex-sets" data-day="' + di + '" data-ex="' + ei + '" aria-label="Подходов">' + setsOptions + '</select></label>'
    + '<label class="mini sel"><span>отдых</span><select data-field="ex-rest" data-day="' + di + '" data-ex="' + ei + '" aria-label="Отдых между подходами">' + restOptions + '</select></label>'
    + distControl
    + '</div>'
    + '</div>';
}

function viewMyProgram() {
  const goal = weeklyGoal();
  const current = state.program.programId ? programById(state.program.programId) : null;
  const level = currentLevel();
  const plan = weekPlan();
  const wdOf = new Map();
  plan.forEach((ids, i) => ids.forEach((id) => {
    if (!wdOf.has(id)) wdOf.set(id, []);
    wdOf.get(id).push(i);
  }));

  const days = state.program.days.map((day, di) => {
    const exRows = day.exercises.map((ex, ei) => exRowHtml(ex, di, ei)).join('');
    const open = ui.openDays.has(day.id);
    const exCount = day.exercises.length;
    const wds = wdOf.get(day.id) || [];
    const wdLabel = !wds.length ? 'без дня' : (wds.length === 7 ? 'каждый' : (wds.length === 1 ? WD_LETTERS[wds[0]] : WD_LETTERS[wds[0]] + '+' + (wds.length - 1)));

    return '<div class="daycard2' + (open ? ' is-open' : '') + '">'
      + '<button class="daycard2__head" data-action="toggle-day" data-day="' + di + '"'
      + ' aria-expanded="' + (open ? 'true' : 'false') + '">'
      + '<span class="daycard2__chev">' + icon('chevron') + '</span>'
      + '<span class="daycard2__title">' + esc(day.name) + '</span>'
      + '<span class="daycard2__wd' + (wds.length ? '' : ' is-empty') + '" title="'
      + esc(wds.length ? 'В расписании: ' + wds.map((i) => WD_TITLES[i]).join(', ') : 'День не стоит в расписании недели') + '">'
      + esc(wdLabel) + '</span>'
      + '<span class="daycard2__count">'
      + (exCount ? exCount + ' ' + plural(exCount, 'упражнение', 'упражнения', 'упражнений') : 'пусто')
      + '</span>'
      + '</button>'
      + '<div class="daycard2__body"' + (open ? '' : ' hidden') + '>'
      + '<div class="field" style="margin-bottom:12px"><label>День</label>'
      + '<input type="text" value="' + esc(day.name) + '" data-field="day-name" data-day="' + di + '"></div>'
      + '<label class="switchrow">'
      + '<input type="checkbox" data-field="day-plan" data-day="' + di + '"' + (day.countsForPlan !== false ? ' checked' : '') + '>'
      + '<span class="switchrow__ui" aria-hidden="true"></span>'
      + '<span class="switchrow__text"><b>Учитывать в плане недели</b>'
      + '<span>Выключи для ЛФК, бега и растяжки — они не закрывают план силовых.</span></span>'
      + '</label>'
      + (exRows ? '<div class="ex-rows" data-day="' + di + '">' + exRows + '</div>'
        + '<p class="drag-hint">' + icon('grip') + 'Зажми ручку у упражнения и тащи вверх или вниз — порядок сохранится.</p>'
        : '<p class="card__note">Пусто. Добавь упражнения.</p>')
      + '<div class="row row--wrap" style="margin-top:12px">'
      + '<button class="btn btn--sm" data-action="add-ex" data-day="' + di + '">' + icon('plus') + 'упражнение</button>'
      + '<div class="spacer"></div>'
      + '<button class="btn btn--sm btn--danger" data-action="del-day" data-day="' + di + '">' + icon('trash') + 'день</button>'
      + '</div>'
      + '</div></div>';
  }).join('');

  const currentCard = current ? ''
    + '<section class="block block--tight"><div class="block__head"><h2>Текущая программа</h2>'
    + '<button class="link-btn" data-action="open-program" data-id="' + current.id + '">Описание</button></div>'
    + '<div class="currentbar currentbar--' + current.id + '">'
    + '<span class="currentbar__cover" aria-hidden="true">' + icon(current.icon) + '</span>'
    + '<div class="currentbar__body"><b>' + esc(current.name) + '</b>'
    + '<span>' + esc(levelName(level)) + ' · ' + (current.goal ? current.goal + ' в неделю' : '') + ' · ' + esc(current.duration) + '</span></div>'
    + '<button class="icon-btn" data-action="open-program" data-id="' + current.id + '" aria-label="Открыть программу">' + icon('chevron') + '</button>'
    + '</div></section>' : '';

  const skillCard = current && current.dynamic === 'skill' ? (() => {
    const skill = programSkill(current, programCtx());
    const idx = skillStepIndex(skill, programCtx());
    return '<section class="block block--tight"><div class="skillbar">'
      + '<span class="skillbar__ico" aria-hidden="true">' + icon(skill.icon) + '</span>'
      + '<span class="skillbar__body">'
      + '<span class="skillbar__label">' + (skillMastered(skill) ? 'Элемент освоен' : 'Элемент · ступень ' + (idx + 1) + ' из ' + skill.steps.length) + '</span>'
      + '<b>' + esc(skill.name) + '</b>'
      + '<span class="skillbar__step">' + esc(skill.steps[idx].title) + '</span>'
      + '</span>'
      + '<button class="btn btn--sm" data-action="skill-guide">Моя ступень</button>'
      + '</div></section>';
  })() : '';

  const scheduled = plan.reduce((n, ids) => n + ids.length, 0);
  const wdRows = plan.map((ids, i) => {
    const pickDays = ids.map(dayById).filter(Boolean);
    const has = pickDays.length > 0;
    const meta = has
      ? pickDays.length + ' ' + plural(pickDays.length, 'тренировка', 'тренировки', 'тренировок')
        + (pickDays.some((d) => d.countsForPlan !== false) ? ' · силовых: ' + pickDays.filter((d) => d.countsForPlan !== false).length : '')
      : '';
    return '<button class="weekrow' + (has ? '' : ' is-empty') + '" data-action="week-slot" data-wd="' + i + '"'
      + ' aria-label="' + esc(WD_TITLES[i] + ': ' + (has ? pickDays.map((d) => d.name).join(', ') : 'отдых')) + '">'
      + '<span class="weekrow__day">' + esc(WD_LETTERS[i]) + '</span>'
      + '<span class="weekrow__body"><span class="weekrow__name' + (pickDays.length > 1 ? ' weekrow__name--wrap' : '') + '">'
      + esc(has ? pickDays.map((d) => d.name).join(' · ') : 'Отдых') + '</span>'
      + (meta ? '<span class="weekrow__meta">' + esc(meta) + '</span>' : '') + '</span>'
      + '<span class="weekrow__chev">' + icon(has ? 'chevron' : 'plus') + '</span></button>';
  }).join('');

  const planBlock = ''
    + '<section class="block block--tight"><div class="block__head"><h2>Дни недели</h2>'
    + '<span class="block__hint">' + (scheduled
      ? goal + ' ' + plural(goal, 'силовая', 'силовые', 'силовых') + ' в неделю · всего ' + scheduled
      : 'дни не заданы') + '</span></div>'
    + '<div class="card card--setting">'
    + '<div class="weekplan">' + wdRows + '</div>'
    + '<p class="card__note">Нажми на день и отметь, что в нём делаешь — можно несколько тренировок: ЛФК, бег и силовую вместе. Кнопка «Каждый день» в шторке ставит ЛФК или бег сразу на все семь дней, силовые остаются на своих днях. ЛФК, бег и растяжка план силовых не закрывают.</p>'
    + '</div></section>';

  return ''
    + currentCard
    + skillCard
    + planBlock
    + '<div class="program-actions">'
    + '<button class="btn btn--primary btn--big btn--block" data-action="add-day">' + icon('plus') + 'Добавить день</button>'
    + '</div>'
    + (days || '<div class="card empty"><div class="empty__ico">' + icon('layers') + '</div>'
      + 'Дней пока нет. Добавь свой или возьми готовую программу.<div class="row" style="justify-content:center;margin-top:12px">'
      + '<button class="btn btn--sm" data-action="program-tab" data-tab-key="catalog">Открыть каталог</button></div></div>')
    + '<section class="block" style="margin-top:18px"><div class="block__head"><h2>Данные</h2></div>'
    + '<div class="card">'
    + '<p class="card__note">Всё хранится только в этом браузере. Скачай бэкап, чтобы не потерять при очистке или переносе на другое устройство.</p>'
    + '<div class="row row--wrap" style="margin-top:12px">'
    + '<button class="btn btn--sm" data-action="export">' + icon('download') + 'бэкап</button>'
    + '<button class="btn btn--sm" data-action="import">' + icon('upload') + 'загрузить</button>'
    + '<button class="btn btn--sm" data-action="export-csv">' + icon('sheet') + 'CSV</button>'
    + '</div>'
    + '<p class="card__note" style="margin-top:14px">Тренировок: ' + state.sessions.length
    + ' · версия ' + APP_VERSION + '</p>'
    + '<div class="row" style="margin-top:10px"><button class="btn btn--sm btn--danger" data-action="reset">' + icon('trash') + 'стереть всё</button></div>'
    + '</div></section>';
}

/* ---------- перетаскивание упражнений ---------- */
const dragInfo = { active: false, day: 0, from: 0, to: 0, row: null, startY: 0, pointerY: 0, timer: null, raf: 0 };

/** ряды одного дня: по ним считаем, куда встанет упражнение */
function dragRows(dayIdx) {
  return $$('.ex-row[data-row-ex]').filter((row) => Number(row.dataset.day) === dayIdx);
}

function startExDrag(event, row) {
  const dayIdx = Number(row.dataset.day);
  const from = Number(row.dataset.ex);
  const rows = dragRows(dayIdx);
  if (!rows.length) return;
  dragInfo.active = true;
  dragInfo.day = dayIdx;
  dragInfo.from = from;
  dragInfo.to = from;
  dragInfo.row = row;
  dragInfo.startY = event.clientY;
  dragInfo.pointerY = event.clientY;
  dragInfo.rows = rows;
  row.classList.add('is-dragging');
  document.body.classList.add('is-dragging');
  vibrate(8);
  clearHintLine();
  autoScrollDrag();
}

function clearHintLine() {
  $$('.ex-row.is-drop-target').forEach((el) => el.classList.remove('is-drop-target'));
}

/** куда вставить: по положению пальца относительно середин рядов */
function dragTargetIndex() {
  const rows = dragInfo.rows || [];
  const y = dragInfo.pointerY;
  let index = rows.length;
  for (let i = 0; i < rows.length; i += 1) {
    const rect = rows[i].getBoundingClientRect();
    if (y < rect.top + rect.height / 2) { index = i; break; }
  }
  return Math.max(0, Math.min(rows.length, index));
}

function paintDrag() {
  if (!dragInfo.active || !dragInfo.row) return;
  const offset = dragInfo.pointerY - dragInfo.startY;
  dragInfo.row.style.transform = 'translateY(' + offset + 'px)';
  const target = dragTargetIndex();
  dragInfo.to = target > dragInfo.from ? target - 1 : target;
  clearHintLine();
  const rows = dragInfo.rows || [];
  const marker = rows[target];
  if (marker && marker !== dragInfo.row) marker.classList.add('is-drop-target');
}

/** прокрутка страницы, когда палец у края экрана */
function autoScrollDrag() {
  if (!dragInfo.active) return;
  const edge = 90;
  const y = dragInfo.pointerY;
  const h = window.innerHeight;
  if (y < edge) window.scrollBy(0, -8);
  else if (y > h - edge) window.scrollBy(0, 8);
  dragInfo.raf = requestAnimationFrame(autoScrollDrag);
}

function finishExDrag(commit) {
  if (!dragInfo.active) return;
  const row = dragInfo.row;
  dragInfo.active = false;
  cancelAnimationFrame(dragInfo.raf);
  document.body.classList.remove('is-dragging');
  if (row) {
    row.classList.remove('is-dragging');
    row.style.transform = '';
  }
  clearHintLine();

  const day = state.program.days[dragInfo.day];
  const from = dragInfo.from;
  const to = dragInfo.to;
  if (!commit || !day || from === to || from < 0 || from >= day.exercises.length) return;

  const moved = day.exercises.splice(from, 1)[0];
  day.exercises.splice(to, 0, moved);
  save();
  render();
  toast('«' + moved.name + '» — ' + (to + 1) + '-е упражнение');
}

function bindExDrag() {
  // сами слушатели висят на документе один раз; здесь только страховка
  // от «залипшего» состояния после перерисовки
  if (!ui.tab || ui.tab !== 'program') {
    if (dragInfo.active) finishExDrag(false);
  }
}

/* ---------- обновление на лету ---------- */
/* ---------- обновление на лету ---------- */
function refreshEntry(ei) {
  const active = state.active;
  if (!active) return;
  const entry = active.entries[ei];
  const card = $('#excard-' + ei);
  if (!entry || !card) return;

  const done = entry.sets.filter((s) => num(s.reps) > 0).length;
  const type = exType(entry);
  const isTime = type === 'time';
  const isRun = type === 'run';
  const isWeight = type === 'weight';
  const sum = isWeight ? tonnage(entry.sets) : sumSets(entry.sets);
  const run = isRun ? runStats(entry.sets) : null;

  const sumEl = card.querySelector('[data-sum]');
  if (sumEl) {
    sumEl.textContent = isRun
      ? (run.pace ? fmtPace(run.pace) : '—')
      : (isWeight ? fmtNum(Math.round(sum)) : (isTime ? fmtClock(sum) : fmtNum(sum)));
  }
  if (isRun) {
    const unitEl = card.querySelector('[data-sumpill] span');
    if (unitEl) unitEl.textContent = run.pace ? '/км' : 'мин/км';
  }

  // живая реакция: сравнение с прошлым разом (вес — по тоннажу, бег — по темпу)
  const prev = prevEntry(entry);
  const prevSets = prev ? prev.entry.sets : [];
  const prevSum = prev ? (isWeight ? tonnage(prevSets) : sumSets(prevSets)) : 0;
  const info = isRun
    ? trendInfoRun(run, runStats(prevSets))
    : (isWeight ? trendInfoTonnage(sum, prevSum) : trendInfo(sum, prevSum, typeWord(type), isTime));

  card.classList.remove('is-up', 'is-eq', 'is-down');
  if (info.key) card.classList.add('is-' + info.key);

  const pill = card.querySelector('[data-sumpill]');
  if (pill) {
    pill.classList.remove('is-up', 'is-eq', 'is-down');
    if (info.key) pill.classList.add('is-' + info.key);
  }

  const badge = card.querySelector('[data-pr]');
  const trendRow = card.querySelector('[data-trend]');
  if (badge) {
    badge.classList.remove('is-up', 'is-eq', 'is-down');
    if (info.key) {
      badge.textContent = info.text;
      badge.classList.add('is-' + info.key);
    }
  }
  if (trendRow) trendRow.hidden = !info.key;

  const barEl = card.querySelector('.bar > i');
  if (barEl) barEl.style.width = (entry.sets.length ? Math.round((done / entry.sets.length) * 100) : 0) + '%';

  const totals = activeSummary();
  const totalEl = $('#session-total');
  if (totalEl) totalEl.textContent = totals.value;
  const labelEl = $('#session-total-label');
  if (labelEl) labelEl.textContent = totals.label;

  const allSets = active.entries.reduce((acc, e) => acc + e.sets.length, 0);
  const doneSets = active.entries.reduce((acc, e) => acc + e.sets.filter((s) => num(s.reps) > 0).length, 0);
  const setsEl = $('#sets-done');
  if (setsEl) setsEl.textContent = doneSets + ' из ' + allSets + ' подходов';
  paintSwDestination();
}

/** поле подхода по виду: 'reps' | 'min' | 'sec' | 'weight' */
function setField(kind, ei, si) {
  return document.querySelector('input[data-field="set"][data-ex="' + ei + '"][data-set="' + si + '"][data-kind="' + kind + '"]');
}

/** перерисовывает пару «мин : сек» по сохранённым секундам */
function syncClockInputs(ei, si, value) {
  const minInput = setField('min', ei, si);
  const secInput = setField('sec', ei, si);
  const parts = secParts(value);
  if (minInput) minInput.value = num(value) ? parts.m : '';
  if (secInput) secInput.value = num(value) ? String(parts.s).padStart(2, '0') : '';
  if (minInput) syncSetTrend(minInput);
}

function bumpSet(ei, si, delta) {
  const active = state.active;
  if (!active) return;
  const entry = active.entries[ei];
  if (!entry) return;
  const set = entry.sets[si];
  if (!set) return;
  const wasEmpty = !(num(set.reps) > 0);
  const type = exType(entry);
  const asClock = type === 'time' || type === 'run';
  const max = asClock ? FIELD_LIMITS.min * 60 + FIELD_LIMITS.sec : FIELD_LIMITS.reps;
  set.reps = String(Math.max(0, Math.min(max, num(set.reps) + delta)));
  if (asClock) {
    syncClockInputs(ei, si, set.reps);
  } else {
    const input = setField('reps', ei, si);
    if (input) {
      input.value = set.reps;
      syncSetTrend(input);
    }
  }
  refreshEntry(ei);
  save();
  if (wasEmpty && num(set.reps) > 0) afterSetFilled(entry);
}

/** сколько подходов максимум разрешаем накрутить в одном упражнении за тренировку */
const MAX_ACTIVE_SETS = 20;

/** новый подход прямо во время тренировки: вес и дистанцию подставляем с уже записанного подхода */
function addSet(ei) {
  const active = state.active;
  if (!active) return;
  const entry = active.entries[ei];
  if (!entry) return;
  if (entry.sets.length >= MAX_ACTIVE_SETS) {
    toast('Больше ' + MAX_ACTIVE_SETS + ' подходов за раз — уже перебор');
    return;
  }

  const type = exType(entry);
  const filled = entry.sets.filter((set) => num(set.reps) > 0);
  const sample = filled.length ? filled[filled.length - 1] : entry.sets[entry.sets.length - 1];

  const set = { reps: '', weight: '' };
  if (type === 'weight' && sample && num(sample.weight) > 0) set.weight = String(num(sample.weight));
  if (type === 'run' && sample && num(sample.dist) > 0) set.dist = String(num(sample.dist));

  entry.sets.push(set);
  save();
  render();

  // новый подход может оказаться за нижним краем экрана — подкручиваем карточку до него
  const card = $('#excard-' + ei);
  const foot = card && card.querySelector('.excard__foot');
  if (foot) {
    try { foot.scrollIntoView({ block: 'end', behavior: 'smooth' }); } catch (err) {}
  }
  toast('Подход ' + entry.sets.length + ' добавлен');
}

/** убрать последний подход: пустой — сразу, с записанным результатом — через подтверждение */
function removeSet(ei) {
  const active = state.active;
  if (!active) return;
  const entry = active.entries[ei];
  if (!entry || entry.sets.length <= 1) {
    toast('Должен остаться хотя бы один подход');
    return;
  }

  const drop = () => {
    entry.sets.pop();
    save();
    render();
    toast('Подходов осталось: ' + entry.sets.length);
  };

  const last = entry.sets[entry.sets.length - 1];
  if (!(num(last.reps) > 0)) {
    drop();
    return;
  }

  askConfirm({
    title: 'Убрать подход ' + entry.sets.length + '?',
    text: 'В нём уже записан результат — он удалится. Остальные подходы не тронутся.',
    okText: 'Убрать',
    danger: true,
    onOk: drop
  });
}

/* ---------- обработчики ---------- */
/* тап мимо графика снимает закреплённую подпись */
document.addEventListener('pointerdown', (event) => {
  const tip = $('#chart-tip');
  if (!tip || !tip.classList.contains('is-on')) return;
  if (event.target && event.target.closest && event.target.closest('.chartwrap')) return;
  tip.classList.remove('is-on', 'is-pinned');
});

document.addEventListener('click', (event) => {
  const trigger = event.target.closest('[data-action]');
  if (!trigger) return;
  const action = trigger.dataset.action;

  if (action === 'pick-day') {
    ui.pickDayId = trigger.dataset.day;
    render();
  } else if (action === 'onb-exp') {
    ui.onb.exp = trigger.dataset.id;
    render();
  } else if (action === 'onb-place') {
    ui.onb.place = trigger.dataset.id;
    render();
  } else if (action === 'onb-aim') {
    ui.onb.aim = trigger.dataset.id;
    render();
  } else if (action === 'onb-freq') {
    ui.onb.freq = Math.max(1, Math.min(4, parseInt(trigger.dataset.n, 10) || 2));
    render();
  } else if (action === 'onb-next') {
    ui.onbStep = Math.min(ONB_STEPS + 1, (ui.onbStep || 1) + 1);
    render();
  } else if (action === 'onb-back') {
    ui.onbStep = Math.max(1, (ui.onbStep || 1) - 1);
    render();
  } else if (action === 'onb-skip') {
    ui.onbStep = ONB_STEPS + 1;
    render();
  } else if (action === 'onb-finish') {
    finishOnboarding({ start: 'auto' });
  } else if (action === 'onb-catalog') {
    finishOnboarding({ start: 'catalog' });
  } else if (action === 'onb-scratch') {
    finishOnboarding({ start: 'scratch' });
  } else if (action === 'skill-pick') {
    if (ui.skillModal && ui.skillModal.mode === 'intro') {
      ui.skillModal.pick = trigger.dataset.id;
      paintSkillModal();
    }
  } else if (action === 'skill-confirm') {
    confirmSkillIntro();
  } else if (action === 'close-skill') {
    closeSkillModal();
  } else if (action === 'skill-guide') {
    openSkillGuide();
  } else if (action === 'skill-intro') {
    openSkillIntro(currentLevel(), 'apply');
  } else if (action === 'open-expick') {
    openExercisePicker();
  } else if (action === 'close-expick') {
    closeExercisePicker();
  } else if (action === 'pick-exercise') {
    ui.progressExerciseKey = trigger.dataset.key;
    closeExercisePicker();
    render();
  } else if (action === 'week-slot') {
    openWeekPick(Number(trigger.dataset.wd));
  } else if (action === 'week-pick-day') {
    const day = dayById(trigger.dataset.day);
    if (day && ui.weekPick) toggleWeekDay(day.id);
  } else if (action === 'week-pick-daily') {
    const day = dayById(trigger.dataset.day);
    if (day && ui.weekPick) toggleWeekDayEverywhere(day.id);
  } else if (action === 'week-pick-program') {
    if (ui.weekPick) {
      ui.weekPick.program = trigger.dataset.id;
      paintWeekPick();
    }
  } else if (action === 'week-back') {
    if (ui.weekPick) {
      ui.weekPick.program = null;
      paintWeekPick();
    }
  } else if (action === 'week-source-day') {
    addProgramDayToWeek(trigger.dataset.id, trigger.dataset.key);
  } else if (action === 'week-rest') {
    if (ui.weekPick) assignWeekDay(null, WD_LETTERS[ui.weekPick.wd] + ' — отдых');
  } else if (action === 'close-weekpick') {
    closeWeekPick();
  } else if (action === 'start') {
    startSession(trigger.dataset.day && dayById(trigger.dataset.day) ? trigger.dataset.day : startDayId());
  } else if (action === 'finish') {
    finishSession();
  } else if (action === 'rest-start') {
    restStart(trigger.dataset.sec);
  } else if (action === 'rest-stop') {
    restStop();
  } else if (action === 'rest-plus') {
    restAdd(15);
  } else if (action === 'rest-auto') {
    toggleRestAuto();
  } else if (action === 'sw-start') {
    swStart();
  } else if (action === 'sw-pause') {
    swPause();
  } else if (action === 'sw-reset') {
    swReset();
  } else if (action === 'sw-apply') {
    swWrite(false);
  } else if (action === 'sw-lap') {
    swWrite(true);
  } else if (action === 'cancel') {
    cancelSession();
  } else if (action === 'go-program') {
    ui.tab = 'program';
    render();
  } else if (action === 'step') {
    bumpSet(Number(trigger.dataset.ex), Number(trigger.dataset.set), Number(trigger.dataset.delta));
  } else if (action === 'set-add') {
    addSet(Number(trigger.dataset.ex));
  } else if (action === 'set-del') {
    removeSet(Number(trigger.dataset.ex));
  } else if (action === 'range') {
    ui.progressRange = trigger.dataset.range;
    render();
  } else if (action === 'progress-share') {
    openProgressShare();
  } else if (action === 'progress-share-close') {
    $('#progress-share-dialog')?.close();
  } else if (action === 'toggle-day') {
    const day = state.program.days[Number(trigger.dataset.day)];
    if (!day) return;
    if (ui.openDays.has(day.id)) ui.openDays.delete(day.id);
    else ui.openDays.add(day.id);
    render();
  } else if (action === 'add-day') {
    // новый день — сверху списка, сразу под кнопкой и сразу раскрыт для редактирования
    const day = { id: uid(), name: 'Новый день', countsForPlan: true, exercises: [] };
    state.program.days.unshift(day);
    ui.openDays.add(day.id);
    save();
    render();
    focusNewDay();
  } else if (action === 'del-day') {
    const index = Number(trigger.dataset.day);
    const day = state.program.days[index];
    if (!day) return;
    askConfirm({
      title: 'Удалить день программы?',
      text: '«' + day.name + '» исчезнет из программы. Записанные тренировки останутся в истории.',
      okText: 'Удалить',
      danger: true,
      onOk() {
        ui.openDays.delete(day.id);
        state.program.days.splice(index, 1);
        const plan = weekPlan().map((ids) => ids.filter((id) => id !== day.id));
        state.weekPlan = plan.some((ids) => ids.length)
          ? plan
          : buildWeekPlan(state.program.days, state.program.programId, state.weeklyGoal);
        state.weeklyGoal = planGoal(state.weekPlan, state.program.days);
        save();
        render();
        toast('День удалён');
      }
    });
  } else if (action === 'add-ex') {
    const day = state.program.days[Number(trigger.dataset.day)];
    if (!day) return;
    const dayName = String(day.name || '');
    if (looksLikeRun(dayName, '', '')) {
      const dist = runDistanceFromText(dayName);
      day.exercises.push({
        id: uid(),
        name: runNameFor(dist),
        sets: 1,
        type: 'run',
        unit: 'км',
        reps: '',
        per: '',
        rest: 90,
        dist: dist > 0 ? String(dist) : ''
      });
    } else {
      day.exercises.push({ id: uid(), name: 'Новое упражнение', sets: 3, type: 'reps', unit: 'раз' });
    }
    save();
    render();
  } else if (action === 'ex-type') {
    const day = state.program.days[Number(trigger.dataset.day)];
    const ex = day && day.exercises[Number(trigger.dataset.ex)];
    if (!ex) return;
    ex.type = trigger.dataset.type;
    ex.unit = typeUnit(ex.type);
    if (ex.type === 'run') normalizeRunExercise(ex, day.name);
    save();
    render();
  } else if (action === 'del-ex') {
    const day = state.program.days[Number(trigger.dataset.day)];
    if (!day) return;
    const exIndex = Number(trigger.dataset.ex);
    const ex = day.exercises[exIndex];
    if (!ex) return;
    askConfirm({
      title: 'Удалить упражнение?',
      text: '«' + ex.name + '» исчезнет из программы. Старые записи в истории сохранятся.',
      okText: 'Удалить',
      danger: true,
      onOk() {
        day.exercises.splice(exIndex, 1);
        save();
        render();
      }
    });
  } else if (action === 'program-tab') {
    ui.programTab = trigger.dataset.tabKey === 'catalog' ? 'catalog' : 'mine';
    ui.tplId = null;
    render();
  } else if (action === 'open-program') {
    openProgram(trigger.dataset.id);
  } else if (action === 'close-program') {
    closeProgram();
  } else if (action === 'pick-level') {
    const level = trigger.dataset.level;
    if (!LEVEL_IDS.includes(level)) return;
    ui.level = level;
    render();
  } else if (action === 'apply-program') {
    const program = programById(trigger.dataset.id);
    if (program) applyProgram(program, trigger.dataset.level || programLevelFor(program));
  } else if (action === 'add-program') {
    const program = programById(trigger.dataset.id);
    if (program) addProgramToDays(program, trigger.dataset.level || programLevelFor(program));
  } else if (action === 'start-day') {
    ui.tab = 'workout';
    ui.tplId = null;
    startSession(trigger.dataset.day);
  } else if (action === 'go-workout') {
    ui.tab = 'workout';
    ui.tplId = null;
    render();
  } else if (action === 'ex-card') {
    const plan = trigger.dataset.sets
      ? { sets: Number(trigger.dataset.sets), reps: trigger.dataset.reps || '', per: trigger.dataset.per || '', rest: Number(trigger.dataset.rest) || 90 }
      : null;
    openExCard(trigger.dataset.lib, trigger.dataset.ex || null, plan);
  } else if (action === 'close-excard') {
    closeExCard();
  } else if (action === 'media-dot') {
    const media = trigger.closest('.media');
    const strip = media && media.querySelector('[data-strip]');
    const index = Number(trigger.dataset.index) || 0;
    const frame = strip && strip.children[index];
    if (frame) strip.scrollTo({ left: frame.offsetLeft, behavior: 'smooth' });
    $$('.media__dot', media).forEach((dot, i) => dot.classList.toggle('is-on', i === index));
  } else if (action === 'pick-skill') {
    const skill = skillById(trigger.dataset.skill);
    if (!skill || skill.id === state.mainSkill) return;
    if (state.active) {
      toast('Заверши тренировку, чтобы сменить элемент');
      return;
    }
    state.mainSkill = skill.id;
    if (state.program.programId === 'skills') refreshSkillProgram();
    save();
    render();
    toast('Элемент: ' + skill.name);
  } else if (action === 'skill-done') {
    advanceSkill(1);
  } else if (action === 'skill-back') {
    advanceSkill(-1);
  } else if (action === 'skip-ex') {
    toggleSkip(Number(trigger.dataset.ex));
  } else if (action === 'add-arms') {
    addArmsBlock();
  } else if (action === 'del-session') {
    const id = trigger.dataset.id;
    askConfirm({
      title: 'Удалить тренировку?',
      text: 'Запись исчезнет из истории. Восстановить её будет нельзя.',
      okText: 'Удалить',
      danger: true,
      onOk() {
        state.sessions = state.sessions.filter((s) => s.id !== id);
        save();
        render();
        toast('Тренировка удалена');
      }
    });
  } else if (action === 'export') {
    exportData();
  } else if (action === 'import') {
    const input = $('#import-file');
    if (input) input.click();
  } else if (action === 'export-csv') {
    exportCSV();
  } else if (action === 'reset') {
    askConfirm({
      title: 'Стереть всё?',
      text: 'Программа и все тренировки удалятся с этого устройства безвозвратно.',
      okText: 'Стереть',
      danger: true,
      onOk() {
        localStorage.removeItem(STORAGE_KEY);
        Object.assign(state, normalizeState(emptyState()));
        save();
        render();
        toast('Всё стёрто');
      }
    });
  } else if (action === 'close-modal') {
    closeNoteModal();
  } else if (action === 'save-session') {
    saveSession();
  } else if (action === 'confirm-cancel') {
    closeConfirm();
  } else if (action === 'confirm-ok') {
    runConfirm();
  }
});

/* модалки: Esc — закрыть, Ctrl/Cmd+Enter — сохранить заметку */
document.addEventListener('keydown', (event) => {
  const confirmModal = $('#confirm-modal');
  if (confirmModal && !confirmModal.hidden) {
    if (event.key === 'Escape') {
      event.preventDefault();
      closeConfirm();
    } else if (event.key === 'Enter') {
      event.preventDefault();
      runConfirm();
    }
    return;
  }

  const skillModal = $('#skill-modal');
  if (skillModal && !skillModal.hidden) {
    if (event.key === 'Escape') {
      event.preventDefault();
      closeSkillModal();
    }
    return;
  }

  const pickModal = $('#pick-modal');
  if (pickModal && !pickModal.hidden) {
    if (event.key === 'Escape') {
      event.preventDefault();
      closeExercisePicker();
    }
    return;
  }

  const weekModal = $('#week-modal');
  if (weekModal && !weekModal.hidden) {
    if (event.key === 'Escape') {
      event.preventDefault();
      closeWeekPick();
    }
    return;
  }

  const exModal = $('#ex-modal');
  if (exModal && !exModal.hidden) {
    if (event.key === 'Escape') {
      event.preventDefault();
      closeExCard();
    }
    return;
  }

  const modal = $('#note-modal');
  if (!modal || modal.hidden) return;
  if (event.key === 'Escape') {
    event.preventDefault();
    closeNoteModal();
  } else if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
    event.preventDefault();
    saveSession();
  }
});

/* фокус в поле «мин»/«сек» выделяет число целиком: иначе поверх авто-«00» набирается «20»
   и получается 0020 → 59. С выделением тап + набор сразу дают то, что человек ввёл */
document.addEventListener('focusin', (event) => {
  const el = event.target;
  if (!el || !el.dataset || el.dataset.field !== 'set') return;
  if (el.type !== 'text') return;
  try { el.select(); } catch (err) {}
});

/* поиск в выборе упражнения (прогресс) */
document.addEventListener('input', (event) => {
  const el = event.target;
  if (!el || el.id !== 'expick-search') return;
  paintExercisePicker(el.value);
});

document.addEventListener('input', (event) => {
  const el = event.target.closest('[data-field]');
  if (!el) return;
  const field = el.dataset.field;

  if (field === 'set') {
    const active = state.active;
    if (!active) return;
    const ei = Number(el.dataset.ex);
    const si = Number(el.dataset.set);
    const entry = active.entries[ei];
    const set = entry && entry.sets[si];
    if (!set) return;
    const kind = el.dataset.kind;
    if (kind === 'min' || kind === 'sec') {
      clampFieldValue(el, kind);
      const total = clockTotal(clockField(el, 'min'), clockField(el, 'sec'));
      set.reps = total ? String(total) : '';
    } else {
      set[kind] = clampFieldValue(el, kind);
    }
    if (kind === 'reps' || kind === 'weight' || kind === 'dist' || kind === 'min' || kind === 'sec') {
      syncSetTrend(el);
      refreshEntry(ei);
    }
    save();
  } else if (field === 'day-name') {
    const day = state.program.days[Number(el.dataset.day)];
    if (!day) return;
    day.name = el.value;
    // заголовок аккордеона обновляем на лету, без перерисовки всей страницы
    const head = el.closest('.daycard2');
    const title = head && head.querySelector('.daycard2__title');
    if (title) title.textContent = el.value || 'День';
    save();
  } else if (field === 'ex-name') {
    const day = state.program.days[Number(el.dataset.day)];
    const ex = day && day.exercises[Number(el.dataset.ex)];
    if (!ex) return;
    renameExercise(ex, el.value);
    save();
  } else if (field === 'ex-dist') {
    const day = state.program.days[Number(el.dataset.day)];
    const ex = day && day.exercises[Number(el.dataset.ex)];
    if (!ex) return;
    ex.dist = clampFieldValue(el, 'dist');
    if (exType(ex) === 'run' && num(ex.dist) > 0) {
      const name = String(ex.name == null ? '' : ex.name).trim();
      if (RUN_NAME_RE.test(name) || GENERIC_EX_NAMES.indexOf(name.toLowerCase()) >= 0) {
        renameExercise(ex, runNameFor(ex.dist));
        const nameInput = document.querySelector('input[data-field="ex-name"][data-day="'
          + el.dataset.day + '"][data-ex="' + el.dataset.ex + '"]');
        if (nameInput) nameInput.value = ex.name;
      }
    }
    save();
  }
});

document.addEventListener('change', (event) => {
  const el = event.target.closest('[data-field]');
  if (!el) return;
  const field = el.dataset.field;

  if (field === 'ex-sets') {
    const day = state.program.days[Number(el.dataset.day)];
    const ex = day && day.exercises[Number(el.dataset.ex)];
    if (!ex) return;
    ex.sets = Math.max(1, Math.min(12, parseInt(el.value, 10) || 3));
    save();
    const plan = el.closest('.ex-row') && el.closest('.ex-row').querySelector('.ex-plan');
    if (plan) plan.textContent = planLine(ex);
  } else if (field === 'ex-rest') {
    const day = state.program.days[Number(el.dataset.day)];
    const ex = day && day.exercises[Number(el.dataset.ex)];
    if (!ex) return;
    ex.rest = Math.max(30, Math.min(600, parseInt(el.value, 10) || 90));
    save();
    const plan = el.closest('.ex-row') && el.closest('.ex-row').querySelector('.ex-plan');
    if (plan) plan.textContent = planLine(ex);
  } else if (field === 'set') {
    // ввод закончен — нормализуем «мин : сек» и предлагаем отдых
    const active = state.active;
    if (!active) return;
    const ei = Number(el.dataset.ex);
    const si = Number(el.dataset.set);
    const entry = active.entries[ei];
    const set = entry && entry.sets[si];
    if (!set) return;
    if (el.dataset.kind === 'min' || el.dataset.kind === 'sec') {
      const total = clockTotal(clockField(el, 'min'), clockField(el, 'sec'));
      set.reps = total ? String(total) : '';
      syncClockInputs(ei, si, set.reps);
      refreshEntry(ei);
      save();
    } else if (el.dataset.kind === 'reps' || el.dataset.kind === 'weight' || el.dataset.kind === 'dist') {
      // добиваем лимит на случай вставки из буфера мимо input-события
      set[el.dataset.kind] = clampFieldValue(el, el.dataset.kind);
      syncSetTrend(el);
      refreshEntry(ei);
      save();
    }
    // дистанцию дописывают, чтобы не сбивать отдых уже записанного подхода
    if (num(set.reps) > 0 && el.dataset.kind !== 'dist') afterSetFilled(entry);
  } else if (field === 'day-plan') {
    const day = state.program.days[Number(el.dataset.day)];
    if (!day) return;
    day.countsForPlan = !!el.checked;
    state.weeklyGoal = planGoal(weekPlan(), state.program.days);
    save();
    render();
    toast(day.countsForPlan ? 'День учитывается в плане недели' : 'День не закрывает план недели');
  } else if (field === 'progress-exercise') {
    ui.progressExerciseKey = el.value;
    render();
  }
});

/* ---------- перетаскивание упражнений в «Моей программе» ----------
   Зажал ручку ⠿ (или само упражнение вне полей ввода) и потащил —
   на отпускании порядок в дне меняется и сохраняется. */
let dragHold = null;

function cancelHold() {
  if (dragHold) {
    clearTimeout(dragHold.timer);
    dragHold = null;
  }
}

document.addEventListener('pointerdown', (event) => {
  if (ui.tab !== 'program' || ui.tplId || !state.onboarded) return;
  if (event.button != null && event.button > 0) return;
  const grip = event.target.closest('[data-drag="ex"]');
  const row = event.target.closest('.ex-row[data-row-ex]');
  if (!row) return;

  if (grip) {
    event.preventDefault();
    startExDrag(event, row);
    return;
  }

  const tag = String(event.target.tagName || '').toUpperCase();
  if (['INPUT', 'SELECT', 'TEXTAREA', 'BUTTON', 'LABEL', 'A'].indexOf(tag) >= 0) return;

  cancelHold();
  dragHold = {
    y: event.clientY,
    x: event.clientX,
    timer: setTimeout(() => {
      dragHold = null;
      startExDrag(event, row);
    }, 420)
  };
});

document.addEventListener('pointermove', (event) => {
  if (dragHold && (Math.abs(event.clientY - dragHold.y) > 8 || Math.abs(event.clientX - dragHold.x) > 8)) {
    cancelHold();
    return;
  }
  if (!dragInfo.active) return;
  dragInfo.pointerY = event.clientY;
  paintDrag();
  if (event.cancelable) event.preventDefault();
}, { passive: false });

document.addEventListener('pointerup', () => {
  cancelHold();
  if (dragInfo.active) finishExDrag(true);
});

document.addEventListener('pointercancel', () => {
  cancelHold();
  if (dragInfo.active) finishExDrag(false);
});

/* страница не должна скроллиться, пока тащим упражнение */
document.addEventListener('touchmove', (event) => {
  if (dragInfo.active && event.cancelable) event.preventDefault();
}, { passive: false });

window.addEventListener('blur', () => {
  cancelHold();
  if (dragInfo.active) finishExDrag(false);
});

$$('.tab').forEach((btn) => {
  btn.addEventListener('click', () => {
    ui.tab = btn.dataset.tab;
    render();
    // новая вкладка открывается сверху, а не на той же прокрутке
    window.scrollTo(0, 0);
  });
});

const themeBtn = $('#theme-toggle');
if (themeBtn) {
  themeBtn.addEventListener('click', () => {
    const next = loadTheme() === 'dark' ? 'light' : 'dark';
    saveTheme(next);
    applyTheme(next);
  });
}

const importInput = $('#import-file');
if (importInput) {
  importInput.addEventListener('change', (event) => {
    const file = event.target.files && event.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      let data = null;
      try {
        data = normalizeState(JSON.parse(String(reader.result)));
      } catch (err) {
        toast('Не смог прочитать файл бэкапа');
        event.target.value = '';
        return;
      }
      event.target.value = '';

      askConfirm({
        title: 'Загрузить бэкап?',
        text: 'Текущая программа и тренировки будут заменены данными из файла.',
        okText: 'Загрузить',
        danger: true,
        onOk() {
          Object.assign(state, {
            version: STATE_VERSION,
            program: data.program,
            sessions: data.sessions,
            active: null,
            lastDayId: data.lastDayId || null,
            weeklyGoal: clampWeekGoal(data.weeklyGoal),
            weekPlan: data.weekPlan,
            mainSkill: data.mainSkill || 'handstand',
            skills: data.skills || {},
            skillIntroSeen: data.skillIntroSeen,
            onboarded: true
          });
          save();
          render();
          toast('Бэкап загружен');
        }
      });
    };
    reader.readAsText(file);
  });
}

/* ---------- экспорт ---------- */
function stamp() {
  const now = new Date();
  return now.toISOString().slice(0, 10) + '_' + now.toTimeString().slice(0, 5).replace(':', '-');
}

function download(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function exportData() {
  const payload = {
    version: STATE_VERSION,
    program: state.program,
    sessions: state.sessions,
    lastDayId: state.lastDayId,
    weeklyGoal: weeklyGoal(),
    weekPlan: weekPlan(),
    onboarded: state.onboarded,
    mainSkill: state.mainSkill,
    skills: state.skills,
    skillIntroSeen: state.skillIntroSeen
  };
  download(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }), 'iron-tracker-' + stamp() + '.json');
  toast('Бэкап скачан');
}

function exportCSV() {
  if (!state.sessions.length) {
    toast('Нет тренировок для экспорта');
    return;
  }
  const rows = [['Дата', 'День', 'Упражнение', 'Подходы', 'Сумма', 'Дистанция, км', 'Темп', 'Длительность', 'Заметка']];
  state.sessions.forEach((session) => {
    const date = new Date(session.date).toLocaleDateString('ru-RU');
    const duration = session.duration ? fmtElapsed(session.duration) : '';
    const note = session.note || '';
    session.entries.forEach((entry) => {
      const type = exType(entry);
      const sets = entry.sets.map((set) => {
        if (type === 'run') {
          return fmtClock(set.reps) + (num(set.dist) ? ' (' + fmtKm(set.dist) + ' км)' : '');
        }
        return fmtNum(num(set.reps)) + (num(set.weight) ? ' (' + fmtNum(num(set.weight)) + ' кг)' : '');
      }).join(' / ');
      const st = type === 'run' ? runStats(entry.sets) : null;
      rows.push([
        date,
        session.dayName,
        entry.name,
        sets,
        fmtNum(sumSets(entry.sets)),
        st ? fmtKm(st.dist) : '',
        st && st.pace > 0 ? fmtPace(st.pace) + ' /км' : '',
        duration,
        note
      ]);
    });
  });
  const csv = rows.map((row) => row.map((cell) => '"' + String(cell).replace(/"/g, '""') + '"').join(';')).join('\n');
  download(new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' }), 'iron-tracker-history-' + stamp() + '.csv');
  toast('CSV скачан');
}

/* ---------- старт ---------- */
setInterval(updateHint, 1000);
setInterval(swTick, 120);

applyTheme(loadTheme());
hydrateIcons(document);

// битые картинки убираем без inline-обработчиков: строгая CSP их запрещает
document.addEventListener('error', (event) => {
  const img = event.target;
  if (!img || img.tagName !== 'IMG') return;
  if (img.closest('.media')) {
    hideBrokenExerciseImage(img);
    return;
  }
  const cover = img.closest('.progcard__art');
  if (cover) cover.remove();
  else img.remove();
}, true);

if ('serviceWorker' in navigator && location.protocol.indexOf('http') === 0) {
  window.addEventListener('load', () => {
    // был ли service worker до этого запуска: на первом визите перезагружаться не надо
    const hadController = !!navigator.serviceWorker.controller;

    navigator.serviceWorker.register('sw.js').then((reg) => {
      // вернулся в приложение — сразу проверяем, не вышло ли обновление
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) return;
        try { reg.update(); } catch (e) {}
      });

      // новый service worker встал на место — перезагружаем страницу один раз,
      // иначе телефон может месяцами показывать старую версию из памяти
      let reloading = false;
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (!hadController || reloading) return;
        reloading = true;
        location.reload();
      });
    }).catch(() => {});
  });
}

/* Netlify на бесплатном тарифе вставляет промо-виджет «Powered by Netlify»
   (iframe#nl-badge-frame со srcdoc). Прячем и вырезаем его из DOM. */
(function killNetlifyWidget() {
  const selector = '#nl-badge-frame, iframe[title*="Powered by Netlify" i], iframe[src*="/.netlify/"]';
  const kill = () => {
    $$(selector).forEach((el) => el.remove());
  };
  kill();
  if (window.MutationObserver) {
    const mo = new MutationObserver((mutations) => {
      for (let i = 0; i < mutations.length; i += 1) {
        const added = mutations[i].addedNodes;
        for (let j = 0; j < added.length; j += 1) {
          if (added[j].nodeType === 1 && added[j].tagName === 'IFRAME') {
            kill();
            return;
          }
        }
      }
    });
    mo.observe(document.documentElement, { childList: true, subtree: true });
  }
  setTimeout(kill, 1500);
  setTimeout(kill, 4000);
})();

render();

/* отладочный хук (используется только в тестах) */
window.__IT__ = {
  state, ui, render, viewIdle, viewActive, viewProgress, viewHistory, viewProgram,
  viewProgramDetail, viewCatalog, startSession, saveSession, save,
  openProgram, closeProgram, applyProgram, openExCard, closeExCard, paintExCard,
  progressHint, advanceSkill, toggleSkip, daysFromProgram, planLine, programCtx,
  applyProgramToState, refreshSkillProgram, findProgramExercise, materializeProgram,
  sw, swStart, swPause, swReset, swWrite, runStats, entryScore, activeSummary,
  weekPlan, planGoal, buildWeekPlan, weekdayIndex, nextPlanSlot, startDayId,
  openWeekPick, closeWeekPick, paintWeekPick, assignWeekDay, addProgramDayToWeek, setWeekPlan,
  toggleWeekDay, toggleWeekDayEverywhere, dayDoneOn, weekDays, normalizeState, normalizeRunExercise
};
