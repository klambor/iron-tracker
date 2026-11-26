'use strict';

/* ============================================================
   Iron Tracker — четыре тренировочные программы
   ------------------------------------------------------------
   Программа = дни + упражнения из библиотеки (библиотека.js).
   Слот упражнения:
     ex    — id упражнения в библиотеке (средний уровень)
     sets  — подходы
     reps  — диапазон повторений или удержания: «6–10», «20–40 с»
     rest  — отдых между подходами, секунды
     per   — «на ногу» / «на сторону», если упражнение одностороннее
     type  — reps | weight | time
     lv    — переопределения для уровней:
             lv.beginner = { ex, sets, reps } — облегчённый вариант
             lv.advanced = { ex, sets, reps } — усложнённый вариант
   Уровень меняет не только цифры, но и сами варианты упражнений.
   ============================================================ */

const unitFor = (type) => (type === 'time' ? 'сек' : (type === 'run' ? 'км' : 'раз'));

/** общая разминка силовой тренировки: 5–10 минут, не считается рабочими подходами */
const WARMUP_STRENGTH = [
  { name: 'Суставная разминка', text: 'шея, плечи, локти, кисти, таз, колени — по 8–10 круговых движений', time: '2 мин' },
  { name: 'Лёгкое кардио', text: 'ходьба на месте, прыжки на скакалке или велотренажёр в спокойном темпе', time: '2–3 мин' },
  { name: 'Динамическая растяжка', text: 'махи руками и ногами, наклоны, выпады с поворотом корпуса', time: '2 мин' },
  { name: 'Подготовительные подходы', text: 'первое упражнение дня — 1–2 подхода с лёгким весом или половиной амплитуды', time: '1–2 мин' }
];

/** разминка калистеники: отдельно готовим запястья, плечи, локти и лопатки */
const WARMUP_CALISTHENICS_BASE = [
  { name: 'Суставная разминка', text: 'шея, плечи, локти, кисти, таз, колени — по 8–10 движений', time: '2 мин' },
  { name: 'Запястья', text: 'упор на ладонях пальцами к себе, перенос веса вперёд-назад, круги кистями', time: '1–2 мин' },
  { name: 'Лопатки', text: 'вис на турнике, активный вис, подтягивания лопатками без сгибания рук', time: '1–2 мин' },
  { name: 'Локти и плечи', text: 'круги руками, резинка на разведение, мягкие отведения плеч назад', time: '1–2 мин' },
  { name: 'Подготовка под элемент', text: '2–3 лёгких подхода первого упражнения дня в половину амплитуды', time: '2 мин' }
];

const WARMUP_BY_SKILL = {
  handstand: 'плюс стойка у стены и упор на руках: разогрей запястья и плечи до ощущения тепла',
  planche: [
    { libId: 'wrist-prep', name: 'Подготовка запястий', text: 'Лёгкие переносы веса в упоре и круги кистями.', time: '1 мин' },
    { libId: 'scap-pushup', name: 'Разогрев лопаток в упоре', text: 'Плавно сведи и разведи лопатки на прямых руках.', time: '1 мин' }
  ],
  'front-lever': 'плюс активный вис и тяга лопатками: готовим спину и хват',
  'back-lever': [{ libId: 'shoulder-prep', name: 'Подготовка плечевых суставов', text: 'Круги руками и лёгкое разведение резинки без боли.', time: '1 мин' }],
  muscleup: 'плюс взрывные тяги и отжимания на перекладине: локти и плечи разогреты',
  hspu: 'плюс отжимания уголком и стойка у стены: плечи и запястья готовы'
};

const PROGRAMS = [
  {
    id: 'home',
    name: 'Всё тело дома',
    cover: 'ДОМ',
    image: 'media-3c3505bf7c02d2bb1aee.webp',
    icon: 'dumbbell',
    goal: 2,
    purpose: 'Сила и мышечная масса без тренажёрного зала',
    duration: '45–60 мин',
    equipment: 'турник, брусья, пол, устойчивая опора',
    levels: ['beginner', 'base', 'advanced'],
    desc: 'Две тренировки в неделю на всё тело: тяга, жим, ноги и кор. Программа рассчитана на занятия дома или на площадке — нужны турник, брусья и немного места. Уровень меняет варианты: новичок делает подтягивания с петлёй и отжимания от опоры, продвинутый — строгие подтягивания и отжимания уголком.',
    audience: 'Если тренируешься 2 раза в неделю и хочешь базу без зала.',
    schedule: [
      { day: 'Пн', text: 'Тренировка А' },
      { day: 'Вт', text: 'отдых' },
      { day: 'Ср', text: 'отдых' },
      { day: 'Чт', text: 'Тренировка Б' },
      { day: 'Пт', text: 'отдых' },
      { day: 'Сб', text: 'отдых' },
      { day: 'Вс', text: 'отдых' }
    ],
    warmup: WARMUP_STRENGTH,
    tips: [
      'Между подходами базовых упражнений отдыхай 2–3 минуты, в изоляции — 60–90 секунд.',
      'Если нет низкой перекладины, замени горизонтальные подтягивания тягой к краю стола, палке между стульями или петлям на двери.',
      'Подтягивания с петлёй и негативные подтягивания — полноценные упражнения, а не «пока не умеешь».'
    ],
    days: [
      {
        key: 'A',
        name: 'Тренировка А · всё тело',
        short: 'А',
        slots: [
          {
            ex: 'pullup-strict', sets: 3, reps: '4–10', rest: 150,
            lv: { beginner: { ex: 'pullup-band', reps: '6–10' }, advanced: { sets: 4, reps: '5–8' } }
          },
          {
            ex: 'pushup-floor', sets: 3, reps: '8–15', rest: 120,
            lv: { beginner: { ex: 'pushup-incline', reps: '10–15' }, advanced: { reps: '12–20' } }
          },
          {
            ex: 'bulgarian-squat', sets: 3, reps: '8–12', rest: 120, per: 'на ногу',
            lv: { beginner: { ex: 'reverse-lunge', reps: '10–12' } }
          },
          {
            ex: 'pike-pushup', sets: 2, reps: '6–12', rest: 120,
            lv: { beginner: { reps: '5–8' }, advanced: { ex: 'pike-pushup-elevated', reps: '8–12' } }
          },
          { ex: 'glute-bridge-one-leg', sets: 2, reps: '10–15', rest: 90, per: 'на ногу' },
          { ex: 'hollow-hold', sets: 2, reps: '20–40 с', rest: 90, type: 'time' }
        ]
      },
      {
        key: 'B',
        name: 'Тренировка Б · всё тело',
        short: 'Б',
        slots: [
          { ex: 'horizontal-pullup', sets: 3, reps: '8–15', rest: 120 },
          {
            ex: 'dip', sets: 3, reps: '5–10', rest: 150,
            lv: { beginner: { ex: 'dip-assisted', reps: '5–8' }, advanced: { reps: '6–12' } }
          },
          { ex: 'squat-pause', sets: 3, reps: '12–20', rest: 120 },
          { ex: 'sliding-leg-curl', sets: 3, reps: '8–12', rest: 90 },
          { ex: 'calf-raise', sets: 2, reps: '12–20', rest: 60 },
          { ex: 'side-plank', sets: 2, reps: '20–40 с', rest: 60, type: 'time', per: 'на сторону' }
        ]
      }
    ]
  },
  {
    id: 'gym',
    name: 'Всё тело в зале',
    cover: 'ЗАЛ',
    image: 'media-11ee91be9ff2f5a49c3a.webp',
    icon: 'dumbbell',
    goal: 2,
    purpose: 'Сила и мышечная масса с железом',
    duration: '60–75 мин',
    equipment: 'штанга, гантели, тренажёры, блоки',
    levels: ['beginner', 'base', 'advanced'],
    desc: 'Две полноценные тренировки на всё тело в зале: приседания или жим ногами, жим лёжа или гантели, тяга и немного изоляции. Два раза в неделю хватает, чтобы расти, если работать с прогрессией. В конце можно добавить блок на бицепс и трицепс.',
    audience: 'Если есть абонемент и 2 занятия в неделю по 60–75 минут.',
    schedule: [
      { day: 'Пн', text: 'Тренировка А' },
      { day: 'Вт', text: 'отдых' },
      { day: 'Ср', text: 'отдых' },
      { day: 'Чт', text: 'Тренировка Б' },
      { day: 'Пт', text: 'отдых' },
      { day: 'Сб', text: 'отдых' },
      { day: 'Вс', text: 'отдых' }
    ],
    warmup: WARMUP_STRENGTH,
    tips: [
      'Вес подбирай так, чтобы в последнем подходе оставался 1–2 повтора в запасе.',
      'Отдых в базовых движениях 2–3 минуты, в изоляции 60–90 секунд.',
      'Блок на руки необязателен: добавь его, если хочешь добить бицепс и трицепс.'
    ],
    extra: [
      { ex: 'db-curl', sets: 2, reps: '10–15', rest: 75, type: 'weight' },
      { ex: 'triceps-pushdown', sets: 2, reps: '10–15', rest: 75, type: 'weight' }
    ],
    days: [
      {
        key: 'A',
        name: 'Тренировка А · всё тело',
        short: 'А',
        slots: [
          {
            ex: 'barbell-squat', sets: 3, reps: '6–10', rest: 180, type: 'weight',
            lv: { beginner: { ex: 'leg-press', reps: '10–12' }, advanced: { sets: 4, reps: '4–6' } }
          },
          {
            ex: 'bench-press', sets: 3, reps: '6–10', rest: 180, type: 'weight',
            lv: { beginner: { ex: 'incline-db-press', reps: '8–12' }, advanced: { sets: 4, reps: '4–6' } }
          },
          { ex: 'cable-row', sets: 3, reps: '8–12', rest: 120, type: 'weight' },
          { ex: 'rdl', sets: 2, reps: '8–12', rest: 150, type: 'weight' },
          { ex: 'lateral-raise', sets: 2, reps: '12–15', rest: 75, type: 'weight' },
          { ex: 'plank', sets: 2, reps: '30–60 с', rest: 60, type: 'time' }
        ]
      },
      {
        key: 'B',
        name: 'Тренировка Б · всё тело',
        short: 'Б',
        slots: [
          { ex: 'leg-press', sets: 3, reps: '8–12', rest: 150, type: 'weight' },
          {
            ex: 'incline-db-press', sets: 3, reps: '8–12', rest: 120, type: 'weight',
            lv: { advanced: { reps: '6–10' } }
          },
          { ex: 'lat-pulldown', sets: 3, reps: '8–12', rest: 120, type: 'weight' },
          { ex: 'leg-curl', sets: 3, reps: '10–15', rest: 90, type: 'weight' },
          { ex: 'seated-db-press', sets: 2, reps: '8–12', rest: 120, type: 'weight' },
          { ex: 'hanging-knee-raise', sets: 2, reps: '10–15', rest: 90 }
        ]
      }
    ]
  },
  {
    id: 'split',
    name: 'Верх / Низ',
    cover: 'СПЛИТ',
    image: 'media-3c4b025bdc8d824824b3.webp',
    icon: 'layers',
    goal: 4,
    purpose: 'Сила и мышечная масса, четыре тренировки в неделю',
    duration: '60–75 мин',
    equipment: 'штанга, гантели, тренажёры, блоки, турник',
    levels: ['base', 'advanced'],
    desc: 'Сплит на четыре дня: два верха и два низа. Верх делится на жимовой и тяговый акцент, низ — на приседание и ягодично-задний акцент. Так каждая группа получает больше объёма, чем при двух тренировках на всё тело, и успевает восстановиться.',
    audience: 'Для тех, кто уже тренируется и готов заниматься 4 раза в неделю.',
    schedule: [
      { day: 'Пн', text: 'Верх тела А' },
      { day: 'Вт', text: 'Низ тела А' },
      { day: 'Ср', text: 'отдых' },
      { day: 'Чт', text: 'Верх тела Б' },
      { day: 'Пт', text: 'Низ тела Б' },
      { day: 'Сб', text: 'отдых' },
      { day: 'Вс', text: 'отдых' }
    ],
    warmup: WARMUP_STRENGTH,
    tips: [
      'Средний и продвинутый уровень: новичку сначала стоит пройти 2 тренировки на всё тело.',
      'Верх и низ чередуются, поэтому отдых между занятиями получается естественным.',
      'Если чувствуешь, что не восстанавливаешься, оставь 3 дня в неделю и делай 3 подхода вместо 4.'
    ],
    days: [
      {
        key: 'UA',
        name: 'Верх тела А · жим',
        short: 'ВА',
        slots: [
          {
            ex: 'bench-press', sets: 3, reps: '6–10', rest: 180, type: 'weight',
            lv: { advanced: { sets: 4, reps: '4–6' } }
          },
          { ex: 'pullup-strict', sets: 3, reps: '6–12', rest: 150 },
          { ex: 'cable-row', sets: 3, reps: '8–12', rest: 120, type: 'weight' },
          { ex: 'seated-db-press', sets: 2, reps: '8–12', rest: 120, type: 'weight' },
          { ex: 'lateral-raise', sets: 2, reps: '12–15', rest: 75, type: 'weight' },
          { ex: 'db-curl', sets: 2, reps: '10–15', rest: 75, type: 'weight' },
          { ex: 'triceps-pushdown', sets: 2, reps: '10–15', rest: 75, type: 'weight' }
        ]
      },
      {
        key: 'LA',
        name: 'Низ тела А · приседание',
        short: 'НА',
        slots: [
          {
            ex: 'barbell-squat', sets: 3, reps: '6–10', rest: 180, type: 'weight',
            lv: { advanced: { sets: 4, reps: '4–6' } }
          },
          { ex: 'rdl', sets: 3, reps: '8–12', rest: 150, type: 'weight' },
          { ex: 'leg-extension', sets: 2, reps: '10–15', rest: 90, type: 'weight' },
          { ex: 'leg-curl', sets: 2, reps: '10–15', rest: 90, type: 'weight' },
          { ex: 'calf-raise', sets: 3, reps: '12–20', rest: 60, type: 'weight' },
          { ex: 'crunch', sets: 2, reps: '12–20', rest: 60 }
        ]
      },
      {
        key: 'UB',
        name: 'Верх тела Б · тяга',
        short: 'ВБ',
        slots: [
          {
            ex: 'incline-db-press', sets: 3, reps: '8–12', rest: 120, type: 'weight',
            lv: { advanced: { reps: '6–10' } }
          },
          { ex: 'db-row-one-arm', sets: 3, reps: '8–12', rest: 120, type: 'weight', per: 'на руку' },
          { ex: 'lat-pulldown', sets: 3, reps: '8–12', rest: 120, type: 'weight' },
          { ex: 'cable-fly', sets: 2, reps: '10–15', rest: 75, type: 'weight' },
          { ex: 'reverse-fly', sets: 2, reps: '12–15', rest: 75, type: 'weight' },
          { ex: 'hammer-curl', sets: 2, reps: '10–15', rest: 75, type: 'weight' },
          { ex: 'overhead-db-extension', sets: 2, reps: '10–15', rest: 75, type: 'weight' }
        ]
      },
      {
        key: 'LB',
        name: 'Низ тела Б · ягодицы и задняя поверхность',
        short: 'НБ',
        slots: [
          { ex: 'leg-press', sets: 3, reps: '8–12', rest: 150, type: 'weight' },
          { ex: 'bulgarian-squat', sets: 3, reps: '8–12', rest: 120, per: 'на ногу' },
          { ex: 'hip-thrust-barbell', sets: 3, reps: '8–12', rest: 150, type: 'weight' },
          { ex: 'leg-curl', sets: 2, reps: '10–15', rest: 90, type: 'weight' },
          { ex: 'calf-raise', sets: 3, reps: '12–20', rest: 60, type: 'weight' },
          { ex: 'hanging-leg-raise', sets: 2, reps: '10–15', rest: 90 }
        ]
      }
    ]
  },
  {
    id: 'skills',
    name: 'Путь к элементам',
    cover: 'ЭЛЕМЕНТЫ',
    image: 'media-1f079e15d0d99f1b7967.webp',
    icon: 'target',
    goal: 2,
    purpose: 'Сила собственного тела и освоение сложных элементов',
    duration: '60–75 мин',
    equipment: 'турник, брусья, пол, желательно кольца и резиновые петли',
    levels: ['beginner', 'base', 'advanced'],
    levelsNote: 'уровень меняет базу вокруг элемента, сам элемент — по ступени',
    dynamic: 'skill',
    desc: 'Выбери элемент и тренируй рабочее упражнение своей ступени после разминки. У каждой ступени своя цель по повторам, времени и технике. Остальное — база: жимы, тяги, ноги и кор.',
    audience: 'Если хочешь освоить стойку, горизонт, висы или выход силой, а не просто «покачаться».',
    schedule: [
      { day: 'Пн', text: 'Тренировка А · жим и элемент' },
      { day: 'Вт', text: 'отдых' },
      { day: 'Ср', text: 'отдых' },
      { day: 'Чт', text: 'Тренировка Б · тяга и элемент' },
      { day: 'Пт', text: 'отдых' },
      { day: 'Сб', text: 'отдых' },
      { day: 'Вс', text: 'отдых' }
    ],
    warmup: WARMUP_CALISTHENICS_BASE,
    tips: [
      'Один элемент — одна цель. Остальные упражнения только помогают, а не распыляют силы.',
      'На следующую ступень переходишь, когда все подходы предыдущей сделаны с чистой техникой и запасом.',
      'Время удержания и число подходов смотри в рабочем плане своей ступени.',
      'Боль в плечах, локтях или запястьях — стоп. Вернись на ступень назад или сделай разгрузочную неделю.'
    ],
    days: []
  }
];

const programById = (id) => PROGRAMS.find((p) => p.id === id) || null;

/** какие элементы доступны в «Пути к элементам» */
function programSkill(program, ctx) {
  const state = ctx || {};
  return skillById(state.mainSkill) || SKILLS[0];
}

/** текущая ступень элемента: индекс в лестнице */
function skillStepIndex(skill, ctx) {
  const state = ctx || {};
  const saved = state.skills && state.skills[skill.id];
  const raw = saved && Number.isInteger(saved.step) ? saved.step : 0;
  return Math.max(0, Math.min(skill.steps.length - 1, raw));
}

/** дни калистеники: подводящее под текущую ступень + база вокруг */
function skillDays(level, ctx) {
  const state = ctx || {};
  const skill = programSkill(null, state);
  const step = skill.steps[skillStepIndex(skill, state)];
  const adv = level === 'advanced';
  const stepSlot = {
    ex: step.ex, sets: step.sets || 4, reps: step.target, rest: 150,
    type: step.type === 'time' ? 'time' : 'reps', note: 'ступень: ' + step.title
  };
  // подводящее всегда первым, а базовые упражнения не дублируют его
  const dedupe = (base) => base.filter((s) => ((s.lv && s.lv[level] && s.lv[level].ex) || s.ex) !== step.ex);

  const dayA = [stepSlot].concat(dedupe([
    {
      ex: 'pike-pushup', sets: 3, reps: '6–10', rest: 120,
      lv: { beginner: { reps: '5–8' }, advanced: { ex: 'pike-pushup-elevated', reps: '8–12' } }
    },
    {
      ex: 'dip', sets: 3, reps: '6–10', rest: 150,
      lv: { beginner: { ex: 'dip-assisted', reps: '5–8' }, advanced: { reps: '8–12' } }
    },
    {
      ex: 'pushup-floor', sets: 2, reps: '10–15', rest: 90,
      lv: { beginner: { ex: 'pushup-incline', reps: '10–15' } }
    },
    {
      ex: 'bulgarian-squat', sets: 3, reps: '8–12', rest: 120, per: 'на ногу',
      lv: { beginner: { ex: 'reverse-lunge', reps: '10–12' } }
    },
    { ex: 'hollow-hold', sets: 2, reps: '20–40 с', rest: 90, type: 'time' }
  ]));

  const dayB = [stepSlot].concat(dedupe([
    {
      ex: 'pullup-strict', sets: 3, reps: '5–10', rest: 150,
      lv: { beginner: { ex: 'pullup-band', reps: '6–10' } }
    },
    { ex: 'horizontal-pullup', sets: 3, reps: '8–12', rest: 120 },
    { ex: 'hanging-knee-raise', sets: 3, reps: '10–15', rest: 90 },
    { ex: 'sliding-leg-curl', sets: 3, reps: '8–12', rest: 90 },
    { ex: 'arch-hold', sets: 2, reps: '20–40 с', rest: 90, type: 'time' }
  ]));

  return [
    { key: 'A', name: 'Тренировка А · жим и элемент', short: 'А', slots: adv ? dayA.map(withExtraSet) : dayA },
    { key: 'B', name: 'Тренировка Б · тяга и элемент', short: 'Б', slots: adv ? dayB.map(withExtraSet) : dayB }
  ];
}

/** продвинутый уровень: базовым упражнениям дня добавляем подход (не элементу) */
function withExtraSet(slot) {
  if (slot.note) return slot;
  return Object.assign({}, slot, { sets: (slot.sets || 3) + 1 });
}

/**
 * Готовые дни программы под уровень и текущий элемент.
 * Возвращает массив дней с уже разрешёнными упражнениями:
 * { name, key, exercises: [{ libId, name, type, unit, sets, reps, per, rest, note }] }
 */
function materializeProgram(program, level, ctx) {
  if (!program) return [];
  const lvl = LEVEL_IDS.indexOf(level) >= 0 ? level : 'base';
  const days = program.dynamic === 'skill' ? skillDays(lvl, ctx) : (program.days || []);

  return days.map((day) => ({
    key: day.key || '',
    name: day.name,
    short: day.short || '',
    countsForPlan: day.countsForPlan !== false,
    exercises: (day.slots || []).map((slot) => {
      const ov = (slot.lv && slot.lv[lvl]) || {};
      const libId = ov.ex || slot.ex;
      const lib = exById(libId);
      const type = ov.type || slot.type || 'reps';
      return {
        libId,
        name: lib ? lib.name : 'Упражнение',
        type,
        unit: unitFor(type),
        sets: ov.sets || slot.sets || 3,
        reps: ov.reps || slot.reps || '',
        per: slot.per || '',
        rest: ov.rest || slot.rest || 90,
        note: slot.note || ''
      };
    })
  }));
}

/** разминка под конкретный элемент — показывается в карточке программы */
function warmupFor(program, ctx) {
  const base = (program && program.warmup) || WARMUP_STRENGTH;
  if (!program || program.dynamic !== 'skill') return base;
  const skill = programSkill(program, ctx);
  const extra = WARMUP_BY_SKILL[skill.id];
  if (Array.isArray(extra)) return base.concat(extra);
  return extra ? base.concat([{ name: 'Особое внимание', text: extra, time: '1 мин' }]) : base;
}
