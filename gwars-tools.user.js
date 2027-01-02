// ==UserScript==
// @name         GWars: набор улучшений
// @namespace    gwars
// @author       0_о (https://www.gwars.io/info.php?id=2263840), синдикат #3965 «Лупни»; написан вместе с Claude Opus 5.5
// @version      5.77
// @description  1) кнопка «закрыть наймов» в боях синдиката; 2) статистика и компактный вид операций; 3) недвижимость синдиката: фильтр по местам и острову; 4) расстояние и HP в меню цели NPC; 5) индикатор наёмников в логе боя и подсветка списка боёв; 6) напоминание вернуть БелАЗ на базу; 7) выбор типов складских рейдов; 8) подсветка врагов под кровотечением; 9) сортировка ресурсов по секторам; 10) кнопка автопрокрутки чата; 11) ярость и режим координатора в бою
// @match        https://*.gwars.io/*
// @exclude      https://images.gwars.io/*
// @updateURL    https://raw.githubusercontent.com/heavyfuel-0-o/gwars-scripts/main/gwars-tools.user.js
// @downloadURL  https://raw.githubusercontent.com/heavyfuel-0-o/gwars-scripts/main/gwars-tools.user.js
// @run-at       document-idle
// @noframes
// @grant        none
// ==/UserScript==

// Независимые части; каждая срабатывает только на своих страницах.
// Каждая запущена через gwPart: если одна сломается, остальные продолжат работать, а сбой покажут «Настройки скрипта».

// ======================================================================
// Здоровье скрипта: сбои частей, пропавшие со страниц игры места, переполненная память браузера
// ======================================================================
// Всё лежит в localStorage gw_health и показывается вверху «Настроек скрипта». Наружу ничего не отправляется.
var GW_VER = (typeof GM_info !== 'undefined' && GM_info.script && GM_info.script.version) || '';
var gwHealthData = null, gwCurPart = '';
function gwHealth() {
  if (gwHealthData) return gwHealthData;
  let h = null;
  try { h = JSON.parse(localStorage.getItem('gw_health')); } catch (e) {}
  h = h && typeof h === 'object' ? h : {};
  if (h.v !== GW_VER) h = { see: h.see, full: h.full };                 // новая версия — старые сбои не показываем
  h.v = GW_VER; h.err = h.err || {}; h.see = h.see || {};
  return (gwHealthData = h);
}
function gwHealthSave() { try { localStorage.setItem('gw_health', JSON.stringify(gwHealthData)); } catch (e) {} }
// Сбой части: later — случился уже после запуска, при обновлении страницы
function gwOops(part, e, later) {
  try { console.warn('[GWars: ' + part + ']', e); } catch (x) {}
  const h = gwHealth(), old = h.err[part], m = String((e && e.message) || e).slice(0, 200);
  if (old && old.m === m && old.p === location.pathname && Date.now() - old.t < 60000) return;
  h.err[part] = { m, p: location.pathname, t: Date.now(), n: ((old && old.n) || 0) + 1, later: later ? 1 : 0 };
  gwHealthSave();
}
function gwPart(name, fn) {
  const was = gwCurPart;
  gwCurPart = name;
  try {
    const r = fn(), old = gwHealth().err[name];
    if (old && !old.later && old.p === location.pathname) { delete gwHealthData.err[name]; gwHealthSave(); }   // на той же странице снова работает
    return r;
  } catch (e) { gwOops(name, e); } finally { gwCurPart = was; }
}
// Место на странице игры, без которого часть не работает. Предупреждаем, только если раньше его находили (3 раза),
// а теперь не нашли 8 страниц подряд: так бывает, когда игра сменила разметку.
function gwSee(what, found) {
  const h = gwHealth(), x = h.see[what] || (h.see[what] = { ok: 0, miss: 0 });
  if (found ? x.ok >= 3 && !x.miss : x.ok < 3 || x.miss >= 8) return;
  if (found) { x.ok = Math.min(3, x.ok + 1); x.miss = 0; } else x.miss++;
  gwHealthSave();
}
// Запись в память браузера. Если она заполнена, убираем временные заметки о прошлых боях и пробуем ещё раз;
// не вышло — запоминаем это для предупреждения и отдаём ошибку дальше.
function gwSet(k, v) {
  const done = () => { const f = gwHealth().full; if (f && f.k === k) { delete gwHealthData.full; gwHealthSave(); } };
  try { localStorage.setItem(k, v); done(); return; } catch (e) {
    if (!/quota/i.test(e.name + ' ' + e.message) && e.code !== 22 && e.code !== 1014) throw e;
    const bid = (/[?&]bid=(\d+)/.exec(location.search) || [])[1] || '-';
    for (const x of Object.keys(localStorage)) if (/^(gw_(bleed|coord|merc_closed|synd_bid)|gwMerc)_\d+$/.test(x) && x !== k && !x.endsWith('_' + bid)) localStorage.removeItem(x);
    try { localStorage.setItem(k, v); done(); return; } catch (e2) {
      gwHealth().full = { k, t: Date.now() };
      gwHealthSave();
      throw e2;
    }
  }
}
// Разбор куска разметки игры без побочных действий: внутри <template> картинки не грузятся, обработчики не срабатывают
var gwTpl = null;
function gwFrag(html) {
  gwTpl = gwTpl || document.createElement('template');
  gwTpl.innerHTML = html;
  return gwTpl.content;
}
// Сохранённые данные мог поменять кто угодно (перенос настроек, облако, сама страница): приводим к ожидаемому виду
function gwNum(x) { return typeof x === 'number' && isFinite(x) ? x : 0; }
function gwObj(x) { return x && typeof x === 'object' && !Array.isArray(x) ? x : {}; }
function gwDay(x) { return typeof x === 'string' && /^\d{4}-\d\d-\d\d$/.test(x) && !isNaN(Date.parse(x + 'T00:00:00Z')); }   // настоящая дата «2026-12-31»
function gwEsc(x) { return String(x).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';'); }
// Список проблем словами; пусто — всё в порядке
function gwProblems() {
  const h = gwHealth(), out = [], day = (t) => new Date(t).toLocaleString('ru');
  if (h.full) out.push('Память браузера для игры заполнена: часть данных не сохраняется (' + h.full.k + ', ' + day(h.full.t) + ').');
  for (const k in h.err) if (Date.now() - h.err[k].t < 7 * 864e5) out.push('Сбой в части «' + k + '» на ' + h.err[k].p + ': ' + h.err[k].m + ' (' + day(h.err[k].t) + ').');
  for (const k in h.see) if (h.see[k].ok >= 3 && h.see[k].miss >= 8) out.push('Не нахожу на странице: ' + k + '. Похоже, игра изменила страницу.');
  return out;
}

// ===================== НАСТРОЙКИ =====================
// Значения по умолчанию. Менять удобнее в панели: главная страница → «Настройки скрипта».
// Выбранное в панели хранится в браузере (localStorage gw_prefs) и не сбрасывается при обновлении скрипта.
var GW_SETTINGS = {
  mercsButton:  true, // 1. кнопка «закрыть наймов» в боях синдиката
  opsStats:     true,  // 2. табличка опыта / AP / Гб на странице операций
  opsCompact:   true,  // 2. компактные карточки складских рейдов
  opsAutoItem:  true, // 2. авто-галочка «использовать предмет», если шанс ниже порога
  opsFamFilter: true,  // 7. складские рейды: показывать только выбранные типы (вкладки)
  opsItemLinks: true,  // 2. рекомендации операций: название предмета — ссылка «где купить» (statlist.php)
  realtyFilter: true,  // 3. свой синдикат (3965): недвижимость — только с местами, фильтр по острову
  realtyStars:  true,  // 3. чужие синдикаты: на вкладке «Контроль» только объекты без звёздочки
  npcTargets:   true,  // 4. расстояние и HP в меню выбора цели NPC
  bleedMark:    true,  // 8. бой: подсветка врагов под «кровотечением» (крит / голова из автомата кем-то из наших)
  resSort:      true,  // 9. ресурсы (statlist.php): свой сектор и соседние — наверх списка
  itemsIsland:  true,  // 9. предметы (statlist.php?type=i): фильтр по острову, по умолчанию свой
  chatScroll:   true,  // 10. чат: кнопка вкл/выкл автопрокрутки вниз
  moneyHint:    true,  // 11. поля сумм денег: подсказка с разделителями тысяч («1 250 000»)
  extLinks:     true,  // 12. ссылки: статистика лотереи (gwmod.ru), графики профессий и синд. опыта
  myCardTop: true, // 26. Бой (ПК): своя карточка — первая в списке своей команды
  shopFav: true, // 25. Магазины (гос., EUN, синдиката): избранные предметы ★ — наверху отдела
  shopDescMob: true, // 25а. Магазины, мобильная версия: описания предметов свёрнуты, открываются по ⓘ у названия
  shopDescPc: false, // 25а. То же на ПК
  outlandJob: true, // 24. Работа: строка в Outland (зарплата, конец работы) и список работников на мобильной
  basePutReverse: true, // 23. База синдиката: список «Вы можете положить» в обратном порядке
  baseStoreTop: true, // 22. База синдиката: «Положить / Вернуть» сразу под заголовком «Склад базы»
  dcCoord: false, // 28. Режим координатора: сводка по командам, сбор приказа, замены (плашки наёмников и «при входе» скрыты)
  rageMark: true, // 27. Бой: ярость — подсветка бойцов, у которых меньше половины HP
  dynCenter: true, // 21. Синд. бои: динамический центр — кого достанешь при входе на замену
  bunkerNoSynd: true, // 20. Outland: у бункера галочка «позвать синдикат» по умолчанию снята
  npcGear: true, // 19. Шестерёнка-ссылка на настройки своего NPC на его странице
  navCharge: true, // 18. Время до полной зарядки навигатора (главная и Outland)
  outlandSpace: true, // 17. Outland: выход из итога боя на карту по пробелу (ПК)
  moveGolf: true, // 16а. В пути (map.move.php, map.moving.php): ссылка на гольф в списке «Во время движения доступны»
  outlandFights: true, // 16. Outland: счётчик боёв без навигатора за сутки (красный с 1000)
  outlandColors: true, // 14. Outland: подсветка лута и покемонов, настройки — ссылка «⚙ Подсветка» под галочками внизу
  mercsLog:     true,  // 5. плашки «наёмники открыты / закрыты» в логе боя (warlog.php)
  mercsWarList: true,  // 5. подсветка боёв в списке боёв (war.php)
  rentAlert:    true,  // 6. красная плашка «Верни БелАЗ» рядом с HP, пока арендованный предмет не возвращён
};

// Общие параметры (используются несколькими частями)
var GW_CONFIG = {
  syndId:        3965, // свой синдикат
  island:        'G',  // свой остров
  myLevel:       67,   // боевой уровень — для подсветки боёв по уровню (не забывай обновлять)
  mercProf:      8,    // уровень профессии наёмника
  coordRanges: 'грены 34 36; пули 38 40; авто 42 44; снипы 42 44; ПП 39 41', // для координатора: группы дальностей
  sniperDmg: 150,      // для координатора: сколько HP снайпер снимает за ход наверняка
  coordTarget: 'номер', // для координатора: как писать цель в приказе
  coordPrefix: '!*',   // для координатора: с чего начинается приказ в чате
  weaponRange: 0,      // дальность своего оружия вручную (0 — определять самому)
  // скорость зарядки навигатора, единиц в минуту: до 8 января 2027 00:00 (по Москве) — 13.5 (+50%), потом снова 9
  navRate: Date.now() < Date.UTC(2027, 0, 7, 21) ? 13.5 : 9,
  autoItemBelow: 90,   // авто-галочка предмета, если шанс налёта ниже этого %
  rentWatch:     ['БелАЗ'], // аренда с базы, о которой напоминать (часть названия; можно добавить ещё)
};
// =====================================================

// Значения из файла — «по умолчанию»; поверх них — то, что выбрано в панели настроек
var GW_DEFAULTS = { settings: Object.assign({}, GW_SETTINGS), config: JSON.parse(JSON.stringify(GW_CONFIG)) };
gwPart('Настройки из памяти', function () {
  let p = {};
  try { p = gwObj(JSON.parse(localStorage.getItem('gw_prefs') || '{}')); } catch (e) {}
  const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  // вписанное вручную значение, равное временному, не храним: иначе 13.5 осталось бы и после 8 января
  if (p.config && p.config.navRate === 13.5 && GW_CONFIG.navRate === 13.5) {
    delete p.config.navRate;
    try { gwSet('gw_prefs', JSON.stringify(p)); } catch (e) {}
  }
  for (const k in p.settings || {}) if (own(GW_SETTINGS, k) && typeof p.settings[k] === 'boolean') GW_SETTINGS[k] = p.settings[k];
  for (const k in p.config || {}) {
    if (!own(GW_CONFIG, k)) continue;
    const v = p.config[k], d = GW_CONFIG[k];
    if (Array.isArray(d)) { if (Array.isArray(v)) GW_CONFIG[k] = v.filter((x) => typeof x === 'string'); } else if (typeof v === typeof d) GW_CONFIG[k] = v;
  }
});
// Короткий отпечаток строки (два FNV-1a по 32 бита) — для переноса статистики без длинных текстов архива
function gwHash(str) {
  let a = 0x811c9dc5, b = 0x01000193 ^ str.length;
  for (let i = 0; i < str.length; i++) {
    const c = str.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193);
    b = Math.imul(b ^ c, 0x5bd1e995) ^ (b >>> 15);
  }
  return (a >>> 0).toString(36) + (b >>> 0).toString(36);
}
// Метка этого браузера — чтобы при переносе статистики AP с разных устройств не считались дважды
function gwDevId() {
  let id = '';
  try { id = localStorage.getItem('gw_dev') || ''; } catch (e) {}
  if (!id) { id = Math.random().toString(36).slice(2, 10); try { gwSet('gw_dev', id); } catch (e) {} }
  return id;
}

// ======================================================================
// Свой персонаж: ID, ник и NPC (не отключается — нужно другим частям)
// ======================================================================
// ID берётся из cookie uid, которую ставит сама игра (её же проверяет главная страница),
// поэтому он известен на любой странице, и на ПК, и на мобильной. Запасной путь — ссылки в шапке
// (ПК: ник ведёт на info.php?id=…) и в мобильном меню (info.realty.php?id=…).
// NPC запоминаются с главной (me.php), со своей info.php и из мобильного меню (оно есть на любой странице).
// Хранится в localStorage gw_me; при входе другим персонажем запись заменяется. Доступно как GW_ME.
var GW_ME = gwPart('Персонаж', function () {
  'use strict';
  const KEY = 'gw_me';
  const idOf = h => { const m = /[?&](?:n?id)=(\d+)/.exec(h || ''); return m ? +m[1] : 0; };
  let st = {}, raw = null;
  try { raw = localStorage.getItem(KEY); st = gwObj(JSON.parse(raw || '{}')); } catch (e) {}
  st.id = Math.floor(gwNum(st.id));
  if (typeof st.nick !== 'string') delete st.nick;
  if (st.npc) st.npc = (Array.isArray(st.npc) ? st.npc : []).filter((n) => n && gwNum(n.id) && typeof n.name === 'string');

  let id = 0, nick = '';
  const ck = /(?:^|;\s*)uid=(\d+)/.exec(document.cookie);
  if (ck) id = +ck[1];
  const hp = document.getElementById('hpheader');
  const head = hp && hp.parentNode;
  if (head) {
    const a = head.querySelector('a[href*="info.php?id="]');           // ПК
    if (a) { const hid = idOf(a.getAttribute('href')); if (!id) id = hid; if (hid === id) nick = a.textContent.trim(); }
    const m = head.querySelector('a[href="/me.php"]');                 // мобильная
    if (!nick && m) nick = m.textContent.trim();
  }
  const navy = document.getElementById('pdanavybar');
  if (!id && navy) {
    const a = navy.querySelector('a[href*="info.realty.php?id="], a[href*="usertransfers.php?id="]');
    if (a) id = idOf(a.getAttribute('href'));
  }

  if (id && st.id !== id) st = { id };   // другой персонаж — начинаем заново
  if (!id) id = st.id || 0;
  if (nick && id === st.id) st.nick = nick;

  // NPC: только с «своих» мест, чтобы не подхватить чужих NPC из боёв и списков
  let npc = null;
  const grab = links => links.map(a => ({ id: idOf(a.getAttribute('href')), name: a.textContent.trim() }))
                             .filter(n => n.id && n.id !== id);
  if (navy) {
    const l = [...navy.querySelectorAll('a[href*="info.php?id="]')].filter(a => /\[NPC\]/.test(a.textContent));
    if (l.length) npc = grab(l);
  }
  if (!npc && location.pathname === '/me.php' && !/[?&]nid=/.test(location.search)) {
    const l = [...document.querySelectorAll('a[href*="me.php?nid="]')];
    if (l.length) npc = grab(l);
  }
  if (!npc && location.pathname === '/info.php' && id && idOf(location.search) === id) {
    const l = [...document.querySelectorAll('a[href*="info.php?id="]')].filter(a => /\[NPC\]/.test(a.textContent));
    if (l.length) npc = grab(l);
  }
  if (npc && id === st.id) st.npc = npc.map(n => ({ id: n.id, name: n.name.replace(/\s*\[NPC\]\s*$/, '') }));

  if (st.id) {
    delete st.t;                                  // отметка времени не нужна, а из-за неё запись шла на каждой странице
    const out = JSON.stringify(st);
    if (out !== raw) { try { gwSet(KEY, out); } catch (e) {} }   // пишем, только если что-то изменилось
  }
  // До 4.57 счётчик ручных боёв был один на браузер — отдаём его текущему персонажу
  try {
    const old = st.id && localStorage.getItem('gw_ofights');
    if (old) {
      if (!localStorage.getItem('gw_ofights_' + st.id)) gwSet('gw_ofights_' + st.id, old);
      localStorage.removeItem('gw_ofights');
    }
    // До 4.59 и статистика операций была общей. Если подключено облако, она — персонажа из облака
    const ops = st.id && localStorage.getItem('gw_ops_stats_v1');
    if (ops) {
      const to = 'gw_ops_stats_v1_' + ((JSON.parse(localStorage.getItem('gw_cloud') || 'null') || {}).me || st.id);
      if (!localStorage.getItem(to)) gwSet(to, ops);
      localStorage.removeItem('gw_ops_stats_v1');
    }
  } catch (e) {}
  return { id: st.id || 0, nick: st.nick || '', npc: st.npc || [] };
}) || { id: '', nick: '' };   // запасное, если часть сломалась

// ======================================================================
// Операции: история итогов по дням (без срока)
// ======================================================================
// Подробная статистика (gw_ops_stats_v1_<ID>) хранит неделю, а итоги каждого дня складываются сюда и не удаляются:
// {r: {день: [AP, опыт, опыт операций, Гб]}, s: {день: [AP, эк. опыт, Гб]}}, r — рейды, s — трофеи.
// Итоги дня только растут, поэтому при объединении (копии, облако, другое устройство) берём большее значение.
var GW_OPS = gwPart('История операций', function () {
  'use strict';
  const me = GW_ME.id ? '_' + GW_ME.id : '';
  const STATS = 'gw_ops_stats_v1' + me, HIST = 'gw_ops_hist' + me;
  const F = { r: ['ap', 'xp', 'oxp', 'gb'], s: ['ap', 'exp', 'gb'] };
  function hist() {
    let h = null;
    try { h = JSON.parse(localStorage.getItem(HIST)); } catch (e) {}
    h = gwObj(h);
    for (const kind of ['r', 's']) {
      h[kind] = gwObj(h[kind]);
      for (const day of Object.keys(h[kind])) if (!gwDay(day) || !Array.isArray(h[kind][day])) delete h[kind][day];
    }
    return h;
  }
  function merge(inc) {
    const h = hist();
    let ch = false;
    for (const kind of ['r', 's']) for (const day in (inc && inc[kind]) || {}) {
      const v = inc[kind][day];
      if (!gwDay(day) || !Array.isArray(v)) continue;
      const was = h[kind][day] || [], now = F[kind].map((f, i) => Math.max(+was[i] || 0, +v[i] || 0));
      if (now.some((x) => x > 0) && now.join() !== was.join()) { h[kind][day] = now; ch = true; }
    }
    if (ch) try { gwSet(HIST, JSON.stringify(h)); } catch (e) {}
    return ch;
  }
  // Итоги дней из подробной статистики → в историю
  function absorb(st) {
    if (!st) return false;
    const pick = (days, kind) => { const o = {}; for (const d in days || {}) o[d] = F[kind].map((f) => days[d][f] || 0); return o; };
    return merge({ r: pick(st.days, 'r'), s: pick(st.sdays, 's') });
  }
  return { STATS, HIST, F, hist, merge, absorb };
}) || { STATS: 'gw_ops_stats_v1' + (GW_ME.id ? '_' + GW_ME.id : ''), absorb() {}, hist() { return {}; }, merge() {} };   // запасное, если часть сломалась

// ======================================================================
// Справочник предметов: название → код (statlist.php?r=КОД&type=i)
// ======================================================================
// Снимок из экономической статистики (stats.php, «Вооружение в магазинах»). Когда открываешь
// stats.php, справочник сам дополняется новыми предметами из открытой страницы (localStorage gw_item_codes).
var GW_ITEMS = gwPart('Предметы', function () {
  'use strict';
  const KEY = 'gw_item_codes';
  const SNAP = 'AAT m.52=aat|ACE Helmet=acehelmet|AMR-2=amr2|APS 95=aps95|AR70/84 "Beretta"=ar70|Advanced Multitool=adv_multitool|Agram 2000=agram|BAR M22=bar|Barrett M468=m468|Beretta ARX-160=arx160|Beretta ARX-200=arx200|Beretta MX4=berettamx4|Bofors AK-5=bofors|Bor 7.62=bor762|Bora JNG-90=bora|Bushmaster M17s=m17s|CIS SR-88=sr88|CZ 700 M1=cz700|CZ SA Vz.58=cz_sa|CZ-805=cz805|Calico M960=calico|CamelBak Delta Vest=camelbak|Cessna 182=cessna|Colt 633=colt|Colt m636=colt636|Desert Eagle .50=eagle|EMI-эмиттер Nullwave=nullwave|EMP-A=emp_a|EMP-IR=emp_ir|EMP-IRS=emp_irs|EMP-S=emp_s|Enfield L1A1=l1a1|Enfield SA-80=enfield80|F&D Defence .308=fd308|F-Стимулятор=stim_f|FARA 83=fara83|FMG-9=fmg9|FMK-3=fmk3|FN SCAR Mk.16=fnscar|FN SLP=fnslp|FN-FAL=fnfal|FR-F2=f2|Falcon=falcon|FieldMaster IP100=fieldmaster|Frag Grenade MK-3=fg3l|G3-AA=g3aa|GL-06 40mm=gl06|GL1=sw_gl1|GL1-S=sw_gl1_sg|GPS Навигатор=gps|Gepard M3=gepard|Gilboa A.P.R.=gilboa|Greenbook=greenbook|HAWK 97=hawk|HG-78=hg78|HG-84=hg84|HK 417=hk417|HK MG-36=mg36|HK MR762=hk762|Heavy Vega Armour=hvarmour|HellsBreath=hellsbreath|Hummer H1=h1|IHPS Helmet=ihpshelmet|Jackhammer=jackhammer|Keppeler KS-V=ksv|L96 A1=l96|LF-57=lf57|Lexus GX470=lexus|M-16=m16|M-24 Light=m24|M-37=m37|M-60=m60|M-61 Volcano=m61|M-82 Valmet=m82|M14=m14|M14 Thermite=anm14|M16A2 Heavy Gun=m16a2|M202 FLASH=m202|M203=sw_m203|M249 SAW=saw|M3=m3|M34 Ph=m34ph|M67=m67|MDN=mdn|ME-85 Frag Grenade=me85|MG-45 Sturm=sturm|MG-95 ONYX=onyx|MM-1 40x46mm=mm1|MRX-81=mrx81|Mauser M-86=mauser|Mk-5 Frag Grenade=fg5|Mk-6 Frag Grenade=fg6|Mk-7 Frag Grenade=fg7|Mk-8 Black Dust=fg8bd|Multitool=multitool|NL 90=nl90|Neostead=neostead|NightTrace IR=ntir|Noreen ULR .338=ulr338|Nova Tactical=sgun2|OM50 Nemesis=om50|OTV Armour=otv_armour|PAS Helmet=pasfgt|PGM Ultima Ratio=ultima|PSG-1=psg|Phantom 812=phantom812|Police Rifle=police|Pro-Hunter Safari=prohunter|R10 HG=r10|Remington 870=remington|Remington R11=r11|Rising Sun T62=type62|Ruger BeerCat 22lr=rbcat|S-Стимулятор=stim_s|S.A.F=saf|S2 Tiger=tiger|S9 SMG .45=s9|SAW Airsoft MG=saw_airsoft|SG 541=sg541|SIG MG 710=sig710|SIG-550=sig|SPAS 12=spas12|SPAS 15=spas15|SR-100=sr100|SRM 1216=srm1216|SSG 550=ssg|STG-44=stg44|Savage 100FP=savage100fp|Savage 10FP=savage10fp|Scorpion EVO=scorpionevo|Spear SR-7=sr7|Spec Ops Vest=soarmour|Steyr AUG=steyr|Steyr IWS-2007=steyr_iws|Steyr Mpi 81=mpi81|Suomi M-1931=suomi|Synergic W-1=synergic|TRW LMR=trw|Tacticam X01=tacticam|Tikka T3 Tactical=tikka|Toyota Celica=celica|Type 67 HMG=type67|Type 95 MG=type95|UBL-37=sw_ubl37|UMP=ump|VZ-59 Heavy Gun=vz59|Vektor R4=vektor|Vektor SS-77=vektorss77|VersaMax Tactical=versamax|Vickers MG Light=vickers|Woodland Camo=woodland|XK-12 7.62=xk12|XM 806=xm806|XM-26 LSS=xm26|XM-312=xm312|Yamaha Virago=virago|i-Vision=ivision|mk48 Venom=venom|АRM "Галил"=galil|АКС=aks|Армейские ботинки=boots|Армейские сапоги=armyboots|Ботинки Alpingarde=alpingarde|Ботинки Desert Soldier=desertboots|Ботинки Forestmaster=fmboots|Ботинки Lockhood=lockhood|Ботинки SWAT Tactical=swatt_boots|Ботинки Special Field=sfieldboots|Ботинки Storm Recon=reconboots|Ботинки Коммандос=commboots|Ботинки штурмовика=shboots|Бронебойный комплект=up_damage|Бронежилет "Альфа"=armour_alpha|Бронежилет "Апекс"=apexarmour|Бронежилет 1-го класса=bronik1|Бронежилет 2-го класса=bronik2|Бронежилет Eclipse=eclipse|Бронежилет MKT=mkt_armour|Бронежилет SA-7=sarmour7|Броня 5 класса=bronik5|Броня 6 класса=bronik6|Броня 7 класса=bronik7|Велосипед=bike|Ветромер K4500=k4500|Винтовка FS2000=fs2000|Винтовка G3=g3|Винтовка M40=m40|ГМ-94=gm94|Граната F-1=grenade_f1|Гранатомёт=glauncher|Грузовик Mack=mack|ДГ-1=grenade_dg1|Десантный шлем=dhelmet|Детектор TNSense=tnsense|Дробовик Hunter=hunter|ЗПК "Кремень"=zpk|КОРД-6П50=kord|Камаз=kamaz|Камуфляж=mask2|Камуфляж Forest Ghost=forestghost|Камуфляжный плащ=mask1|Карабин R8=r8|Картофелемёт #2=potato2|Катер=boat2|Кевларовая броня=carmour|Кирзовые сапоги=kboots|Коктейль Молотова=molotov|Кольцо Grace=grace|Компас=compass|Комплект апгрейда брони=up_armour|Комплект апгрейда шлемов=up_helmet|Комплект брони ног=up_boots|МФИ-7=mfi7|Маска штурмовика=assaultmask|Маскхалат GSMask=gsmask|Маскхалат Ghost=ghostmask|Маскхалат KillSuit=killsuit|Маскхалат Shadow Squad=shadowsquad|Маскхалат Бархан=barhan|Модуль дальности=up_distance|Модуль скорострельности=up_shots|Морской паром=parom|Мотоцикл=motobike|НСВ=nsv|Напалм=napalm|Наушники «Desert Hunter»=dhphones|Нож OKC-3S=okc3s|ОР-1=lights|ОР-1С=lightss|ОР-1Т=lightst|ОР-2C=lightsm|Охотничий камуфляж=huntercamo|Очки S-Vision=svision|ПП Вихрь=vihr|ПП Каштан=kashtan|ПП Кедр=kedr|ПП Узи=uzi|ПП-19 Бизон=bizon|ПТРК "Корнет"=ptrk|Паракорд ПК-Т=paracord|Пейнтбольный маркер=pb_marker|Печенег=p41|Пистолет ТТ=ttgun|Подсумок Molle WF=mollebag|Пояс "Барсук"=barsuk|Пояс "Навигатор"=navibelt|Пояс инженера=engineerbelt|Пулемёт FN MAG=fnmag|Пулемёт HK MG-4=mg4|Пулемёт MG-3=mg3|Пулемёт ZB 53=zb53|Пустынный камуфляж=desertcamo|РГ-6 «Гном»=rg6|РГД-2=rgd2|РГД-2М=rgd2m|РГД-2С=rgd2s|РГД-5=rgd5|РГН=rgn|РГО-1=rgo|РКГ-3=rkg3|РПГ=rpg|Разгрузочный жилет=carryingvest|Рация Falcon=radio_falcon|Рация RadioRanger=radioranger|Рация SWAT-R1=swat_r1|Рогатка=rogatka|Рысь=rmb93|СВ-18 "Дозор"=sv18|СВД=svd|Сайга=saiga|Саперная лопатка=saperka|Страйкер=striker|Сувенирный патрон=bullet|ТОЗ-194=toz|Тактические наушники=theadset|Тепловизор DVS-100=dvs100|Тепловизор IR-Tec=irtec|Тепловизор IRT-7=irt7|Тепловизор PVS-15=pvs15|Тепловизор XTS-R=xtsr|Тяжелые щитки=hshields|Универсальная лопата=ushovel|Фляга HDF1=flask_hdf1|Фляга TF-141=flask_tf141|Фляга с виски=flask|Фонарь WL-21=wl21|Форт-401=fort401|Часы Бригадирские=watch_com|Широкий армейский пояс=armybelt2|Шлем "Defender"=defender|Шлем 3-го класса=helmet3|Шлем FAST-X=fastx|Шлем IBS=ibshelmet|Шлем Urban Ops=urbanops|Шлем М-1=m1helmet';
  const norm = (t) => t.replace(/\u00a0/g, ' ').replace(/[«»“”]/g, '"').replace(/\s+/g, ' ').trim().toLowerCase();
  let built = null, extra = {};
  const codes = () => {                                   // нужен только на операциях и в статистике — строим при первом обращении
    if (built) return built;
    built = new Map();
    for (const pair of SNAP.split('|')) { const i = pair.lastIndexOf('='); built.set(norm(pair.slice(0, i)), pair.slice(i + 1)); }
    try { extra = gwObj(JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) {}
    for (const k of Object.keys(extra)) if (typeof extra[k] === 'string' && /^[\w-]+$/.test(extra[k])) built.set(k, extra[k]); else delete extra[k];
    return built;
  };
  if (location.pathname === '/stats.php') {
    const map = codes();
    let added = 0;
    for (const a of document.querySelectorAll('a[href*="statlist.php?r="][href*="type=i"]')) {
      const name = a.textContent.trim();
      const code = (a.getAttribute('href').match(/[?&]r=([\w-]+)/) || [])[1];
      if (!code || /^[\d,.\s]+$/.test(name)) continue;    // вторая ссылка в строке — количество («1,250»)
      const k = norm(name);
      if (map.get(k) !== code) { map.set(k, code); extra[k] = code; added++; }
    }
    if (added) try { gwSet(KEY, JSON.stringify(extra)); } catch (e) {}
  }
  return { code: (name) => codes().get(norm(name)) || '', norm };
});

gwSee('номер твоего персонажа', !!(GW_ME && GW_ME.id));

// ======================================================================
// Общий наблюдатель за изменениями страницы (один вместо отдельного в каждой части)
// ======================================================================
// Части, которым нужно знать, что игра что-то дорисовала без перезагрузки, подписываются:
// gwOnDom(fn, delay, keep). Наблюдатель будит подписчиков, только когда на странице появились
// или исчезли элементы: тикающие таймеры (HP, AP, время хода — меняется только текст) и чат
// никого не будят. fn вызывается не чаще раза в delay мс (0 — сразу, до отрисовки кадра).
// keep = true — в fn передаются накопленные изменения. Правки самой fn наблюдатель пропускает.
var gwOnDom = gwPart('Наблюдатель за страницей', function () {
  'use strict';
  const subs = [];
  const SKIP = { hpheader: 1, chattimeline: 1, chatpingdiv: 1 };
  const hasEl = (list) => { for (let i = 0; i < list.length; i++) if (list[i].nodeType === 1) return true; return false; };
  const relevant = (m) => !SKIP[m.target.id] && (hasEl(m.addedNodes) || hasEl(m.removedNodes));
  let obs = null, keepAny = false;
  function run(s) {
    s.timer = 0;
    const muts = s.muts;
    s.muts = [];
    try { s.fn(muts); } catch (e) { gwOops(s.part, e, true); } finally { obs.takeRecords(); }   // свои же правки не считаем изменением страницы
  }
  function onMuts(muts) {
    let hits = null;
    if (keepAny) { hits = muts.filter(relevant); if (!hits.length) return; }
    else if (!muts.some(relevant)) return;
    for (const s of subs) {
      if (s.keep) for (const m of hits) s.muts.push(m);
      if (!s.delay) run(s);
      else if (!s.timer) s.timer = setTimeout(run, s.delay, s);
    }
  }
  return function (fn, delay, keep) {
    subs.push({ fn, delay: delay || 0, keep: !!keep, timer: 0, muts: [], part: gwCurPart });
    if (keep) keepAny = true;
    if (obs || !document.body) return;
    obs = new MutationObserver(onMuts);
    // Outland при шаге заменяет всё содержимое body разом — там хватит следить за самим body
    obs.observe(document.body, { childList: true, subtree: !/^\/walk(\.\w+)?\.php$/.test(location.pathname) });
  };
}) || function () {};   // запасное, если часть сломалась

// ======================================================================
// 1. Бой: кнопка «закрыть наймов» (страницы боя, заявок и наблюдения)
// ======================================================================
gwPart('Бой: кнопка «закрыть наймов»', function () {
  'use strict';
  if (!GW_SETTINGS.mercsButton) return;
  if (!/^\/(b0\/b\.php|wargroup\.php|warlog\.php)/.test(location.pathname)) return;

  const SYND_ID = String(GW_CONFIG.syndId);
  const MSG = '*без наемников';

  // Системная строка в логе: «Hamer запретил наемникам вход в бой за свою команду»
  const CLOSED_RE = /^(.+?)\s+запретил\S*\s+на[её]мникам/i;
  // Бои за порты — наёмников там нет, кнопка не нужна
  const PORTS_RE = /контрол\S*\s+порт/i;

  const PENDING_KEY = 'gw_synd_pending';     // {until: ms} — сидим в заявке синдиката
  const SYND_BID_PREFIX = 'gw_synd_bid_';    // бой синдиката
  const CLOSED_PREFIX = 'gw_merc_closed_';   // наймы в бою уже закрыты
  const DAY = 86400000;

  const ls = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { gwSet(k, v); } catch (e) {} },
    del(k) { try { localStorage.removeItem(k); } catch (e) {} },
  };

  // Чистим отметки старых боёв (старше суток)
  try {
    const now = Date.now();
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i);
      if (k && (k.startsWith(CLOSED_PREFIX) || k.startsWith(SYND_BID_PREFIX)) &&
          now - Number(localStorage.getItem(k)) > DAY) {
        localStorage.removeItem(k);
      }
    }
  } catch (e) {}

  if (location.pathname.startsWith('/wargroup.php')) {
    watchApplications();
  } else if (location.pathname.startsWith('/warlog.php')) {
    warlogPage();
  } else {
    battlePage();
  }

  // ---------- Наблюдение за боем (вход на замену) ----------
  // Если на страницу боя пришли со страницы «Синдикату нужна помощь в бою» (/war/),
  // помечаем бой как синдикатный. После входа на замену номер боя тот же.
  function warlogPage() {
    const bid = new URLSearchParams(location.search).get('bid');
    if (!bid) return;
    let refPath = '';
    try { refPath = new URL(document.referrer).pathname; } catch (e) {}
    const log = document.querySelector('.warlog_turn1, .warlog_turn2, #battlelog_div0');
    const ports = PORTS_RE.test(document.title) || (log && PORTS_RE.test(log.parentNode.textContent));
    if (refPath.startsWith('/war/') && !ports) ls.set(SYND_BID_PREFIX + bid, String(Date.now()));
  }

  // ---------- Страница заявок: запоминаем, что мы в заявке синдиката ----------

  function parseTimer(el) {
    const m = el && el.textContent.match(/(\d+):(\d+)/);
    return m ? Number(m[1]) * 60 + Number(m[2]) : 300;
  }

  function setPending(seconds) {
    // запас 3 минуты на случай задержки старта
    ls.set(PENDING_KEY, JSON.stringify({ until: Date.now() + (seconds + 180) * 1000 }));
  }

  function watchApplications() {
    const list = document.getElementById('wargroup_list_div');
    if (!list) return;

    // Свой id: из ссылки «Протокол боев» / «Ваша недвижимость» или из ссылки «вступить»
    let myId = null;
    const own = document.querySelector('a[href*="info.warstats.php?id="], a[href*="info.realty.php?id="]') || // мобильная
                document.querySelector('nobr > a[href*="/syndicate.php?id="] + a[href*="/info.php?id="]');    // ПК: шапка
    if (own) myId = (own.getAttribute('href').match(/id=(\d+)/) || [])[1];
    if (!myId) {
      const j = document.querySelector('a[href*="wargroup.php?join="]');
      if (j) myId = (j.getAttribute('href').match(/[?&]my=(\d+)/) || [])[1];
    }

    // Мобильная версия: каждая заявка — отдельная таблица. ПК: одна таблица, заявка — строка.
    const orders = [];
    for (const t of list.querySelectorAll('span[id^="timer"]')) {
      const tbl = t.closest('table');
      const o = (tbl && tbl.querySelectorAll('span[id^="timer"]').length > 1) ? t.closest('tr') : tbl;
      if (o && !orders.includes(o)) orders.push(o);
    }

    // 1) Мы уже стоим в какой-то заявке?
    let inAnyOrder = false;
    if (myId) {
      for (const order of orders) {
        const me = order.querySelector('a[href$="/info.php?id=' + myId + '"]');
        if (!me) continue;
        inAnyOrder = true;
        const side = me.classList.contains('r') ? 'r' : 'b';
        const synd = order.querySelector('a.' + side + '[href$="syndicate.php?id=' + SYND_ID + '"]');
        if (synd && !PORTS_RE.test(order.textContent)) setPending(parseTimer(order.querySelector('span[id^="timer"]')));
        else ls.del(PENDING_KEY); // заявка чужого синдиката или бой за порты
        break;
      }
    }
    if (myId && !inAnyOrder) ls.del(PENDING_KEY);

    // 2) Клик «вступить» в заявку, где наш синдикат на этой же стороне
    list.addEventListener('click', (e) => {
      const target = e.target.closest('[onclick*="join="], a[href*="join="]');
      if (!target) return;
      const src = target.getAttribute('href') || target.getAttribute('onclick') || '';
      const sideNum = (src.match(/[?&]side=(\d)/) || [])[1];
      const side = sideNum === '1' ? 'r' : 'b';
      const order = orders.find(o => o.contains(target));
      if (!order) return;
      const synd = order.querySelector('a.' + side + '[href$="syndicate.php?id=' + SYND_ID + '"]');
      if (synd && !PORTS_RE.test(order.textContent)) setPending(parseTimer(order.querySelector('span[id^="timer"]')));
    }, true);
  }

  // ---------- Страница боя ----------

  function battlePage() {
    // Поле чата боя: мобильная версия — #newmessage_id, ПК — #message_to_warlog
    const input = document.getElementById('newmessage_id') || document.getElementById('message_to_warlog') ||
                  document.querySelector('form[name=battlechat] input[name=newmessage]');
    if (!input) return;

    const bidInput = input.form && input.form.querySelector('input[name=bid]');
    const bid = new URLSearchParams(location.search).get('bid') || window.bid || (bidInput && bidInput.value);
    if (!bid) return;

    const syndKey = SYND_BID_PREFIX + bid;
    if (!ls.get(syndKey) && logShowsOurSyndBattle()) ls.set(syndKey, String(Date.now()));
    if (!ls.get(syndKey)) {
      // Первый заход в бой после заявки синдиката — помечаем бой
      let pending = null;
      try { pending = JSON.parse(ls.get(PENDING_KEY)); } catch (e) {}
      if (pending && pending.until > Date.now()) {
        ls.set(syndKey, String(Date.now()));
        ls.del(PENDING_KEY);
      } else {
        return; // не бой синдиката — кнопку не показываем
      }
    }

    const closedKey = CLOSED_PREFIX + bid;
    if (ls.get(closedKey)) return;
    // Бой за порты (видно по строке начала боя в логе) — кнопку не показываем
    const logEl = document.getElementById('battlelog_div0');
    if (logEl && PORTS_RE.test(logEl.textContent)) { ls.set(closedKey, String(Date.now())); return; }
    if (logSaysClosed()) { ls.set(closedKey, String(Date.now())); return; }

    const wrap = document.createElement('div');
    wrap.style.cssText = 'margin-bottom:4px;';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = 'закрыть наймов';
    btn.style.cssText =
      'font-size:8pt;padding:2px 8px;cursor:pointer;' +
      'background:#e0f0e0;border:1px solid #669966;border-radius:3px;color:#003300;';
    btn.addEventListener('click', () => {
      input.value = MSG;
      input.focus(); // onFocus вызывает editline() — автообновление не сотрёт текст
      const len = input.value.length;
      try { input.setSelectionRange(len, len); } catch (e) {}
    });
    wrap.appendChild(btn);
    input.parentNode.insertBefore(wrap, input);

    const log = document.getElementById('battlelog_div0');
    if (log) {
      const observer = new MutationObserver(() => {
        if (logSaysClosed()) {
          ls.set(closedKey, String(Date.now()));
          wrap.remove();
          observer.disconnect();
        }
      });
      observer.observe(log, { childList: true, subtree: true });
    }
  }

  // Бойцы своей команды. Мобильная версия: всплывающий список «Друзья» (#friends_list_div).
  // ПК: колонка под заголовком «Друзья» в таблице боя.
  function ourTeamLinks() {
    const mob = document.querySelectorAll('#friends_list_div a[id^="userheader"]');
    if (mob.length) return Array.from(mob);
    for (const b of document.querySelectorAll('td b')) {
      if (b.textContent.replace(/\u00a0/g, ' ').trim() !== 'Друзья') continue;
      const td = b.closest('td');
      const next = td && td.parentNode.nextElementSibling;
      const col = next && next.cells && next.cells[td.cellIndex];
      if (col) return Array.from(col.querySelectorAll('a[id^="userheader"]'));
    }
    return [];
  }

  // Строка начала боя в логе: «начался бой <!---syndbattle---> <font class=redfont>… vs <font class=bluefont>…»
  // Свой ник там выделен <font color=00AEEF>, у каждого бойца пометка синдиката <!-- s3965 -->.
  // Если это синдикатный бой и #3965 на нашей стороне — бой наш.
  function logShowsOurSyndBattle() {
    const log = document.getElementById('battlelog_div0');
    if (!log || log.innerHTML.indexOf('syndbattle') === -1) return false;
    for (const side of log.querySelectorAll('font.redfont, font.bluefont')) {
      if (/00AEEF/i.test(side.innerHTML) && side.innerHTML.indexOf('s' + SYND_ID + ' ') !== -1) return true;
    }
    return false;
  }

  // Ищем строку «X запретил наемникам вход в бой за свою команду», где X — из нашей команды.
  // Реплики игроков (<!--- user123talk ---->) пропускаем.
  function logSaysClosed() {
    const log = document.getElementById('battlelog_div0');
    if (!log) return false;
    const ours = new Set(ourTeamLinks().map(a => a.textContent.trim()));
    const parser = new DOMParser();
    for (const line of log.innerHTML.split(/<br\s*\/?>/i)) {
      if (!/запретил/i.test(line)) continue;          // остальные строки разбирать незачем
      if (/<!-+[^>]*talk/i.test(line)) continue;
      const text = parser.parseFromString(line, 'text/html').body.textContent
        .replace(/\u00a0/g, ' ').trim();
      const m = text.match(CLOSED_RE);
      if (!m) continue;
      const who = m[1].replace(/^.*#\d+\s*:\s*/, '').trim(); // на случай префикса «17:03, #5 :»
      if (ours.size === 0 || ours.has(who)) return true;      // закрыла наша сторона
    }
    return false;
  }
});

// ======================================================================
// 2. Операции: статистика опыта / AP / Гб, компактные карточки, авто-галочка предмета
// ======================================================================
gwPart('Операции: статистика опыта / AP / Гб, компактные карточки, авто-галочк', function () {
  'use strict';
  if (!location.pathname.startsWith('/ops.php')) return;
  if (!GW_SETTINGS.opsStats && !GW_SETTINGS.opsCompact && !GW_SETTINGS.opsAutoItem && !GW_SETTINGS.opsItemLinks) return;

  // Сутки считаются по серверному времени игры (Москва, UTC+3), как и время в архиве.
  // Чтобы считать по своему часовому поясу, поставь сюда своё смещение (Ереван: 4).
  const DAY_TZ_OFFSET = 3;
  const KEEP_DAYS = 8;            // сколько дней хранить (7 для недели + запас)
  const HIDE_FACTS = ['Охрана', 'Добыча', 'График охраны', 'Тревога']; // тревога уже учтена в шансе налёта
  const FACT_LABELS = { 'Требуется HP': 'HP', 'Рекомендации': 'рек.' };
  const ARCH_KEY = 'gw_ops_arch_open';
  const AUTO_ITEM_BELOW = GW_CONFIG.autoItemBelow; // ставить «использовать предмет», если шанс налёта ниже этого %
  const STORE_KEY = GW_OPS.STATS;
  const HUI_KEY = 'gw_ops_hist_ui';   // история: открыта ли, период, группировка, показатель
  const AVG_KEY = 'gw_ops_avg';   // строка «7 дней»: сумма или среднее в день
  const SALV_RE = /Выручка от продажи|Экономический опыт/; // запись архива поиска трофеев
  // Какая это страница: поиск трофеев, складские рейды или общий список операций
  const PAGE = (document.querySelector('.opsalvtabs') || /[?&]cls=salvage/.test(location.search)) ? 'salv'
    : (/[?&]cls=warehouse/.test(location.search) || document.getElementById('optabs')) ? 'raid' : 'both';

  const W = (typeof unsafeWindow !== 'undefined') ? unsafeWindow : window;
  const bar = document.querySelector('table.opbar');
  if (!bar) return;

  // ---------- хранилище ----------

  function load() {
    try {
      const s = JSON.parse(localStorage.getItem(STORE_KEY));
      if (s && s.days && s.seen) return devs(migrate(s));
    } catch (e) {}
    return devs({ v: 3, days: {}, sdays: {}, seen: {} });
  }
  // v1.2: у поиска трофеев Гб называются «Выручка от продажи» — раньше они не учитывались.
  // Убираем такие записи из «уже учтённых», чтобы архив пересчитал их заново вместе с Гб.
  function migrate(s) {
    if (s.v >= 3) { s.sdays = s.sdays || {}; return s; }
    if (s.v < 2) for (const id of Object.keys(s.seen)) {
      if (id.indexOf('Выручка от продажи') === -1) continue;
      const b = s.days[s.seen[id]];
      if (b) b.oxp -= num(id.split('|').slice(2).join('|'), 'Опыт операции');
      delete s.seen[id];
    }
    s.v = 2;
    // v3: поиск трофеев считается в своей таблице (Гб + экономический опыт), а не в рейдах.
    // Уже учтённые записи трофеев переносим: детали записи хранятся в её ключе.
    if (s.v < 3) {
      s.sdays = s.sdays || {};
      for (const id of Object.keys(s.seen)) {
        const det = id.split('|').slice(2).join('|');
        if (!SALV_RE.test(det)) continue;
        const day = s.seen[id];
        const b = s.days[day];
        if (b) b.gb -= num(det, 'Выручка от продажи');
        const sb = sbucket(s, day);
        sb.gb += num(det, 'Выручка от продажи');
        sb.exp += num(det, 'Экономический опыт');
      }
    }
    s.v = 3;
    s.sdays = s.sdays || {};
    return s;
  }
  function save(s) {
    try { gwSet(STORE_KEY, JSON.stringify(s)); } catch (e) {}
  }
  function dayKey(d) { return d.toISOString().slice(0, 10); }
  function serverNow() { return new Date(Date.now() + DAY_TZ_OFFSET * 3600000); } // UTC-поля = серверное время
  function todayKey() { return dayKey(serverNow()); }
  function shiftDay(key, n) {
    const d = new Date(key + 'T00:00:00Z');
    d.setUTCDate(d.getUTCDate() + n);
    return dayKey(d);
  }
  function bucket(s, key) {
    return s.days[key] || (s.days[key] = { ap: 0, xp: 0, oxp: 0, gb: 0 });
  }
  // поиск трофеев: AP, экономический опыт, Гб (выручка от продажи)
  function sbucket(s, key) {
    s.sdays = s.sdays || {};
    return s.sdays[key] || (s.sdays[key] = { ap: 0, exp: 0, gb: 0 });
  }
  // AP по устройствам: s.dev[метка] = {r: {день: AP}, s: {день: AP}} (r — рейды, s — трофеи).
  // Нужно для переноса статистики между устройствами: одно и то же не сложится дважды.
  // То, что было накоплено до версии 4.13, считаем набранным на этом устройстве.
  function devs(s) {
    if (s.dev) return s;
    const r = {}, sv = {};
    for (const k in s.days) if (s.days[k].ap) r[k] = s.days[k].ap;
    for (const k in s.sdays || {}) if (s.sdays[k].ap) sv[k] = s.sdays[k].ap;
    s.dev = { [gwDevId()]: { r, s: sv } };
    return s;
  }
  function prune(s) {
    GW_OPS.absorb(s);               // итоги дня остаются в истории, удаляются только подробности
    const oldest = shiftDay(todayKey(), -(KEEP_DAYS - 1));
    for (const k of Object.keys(s.days)) if (k < oldest) delete s.days[k];
    for (const k of Object.keys(s.sdays || {})) if (k < oldest) delete s.sdays[k];
    for (const k of Object.keys(s.seen)) if (s.seen[k] < oldest) delete s.seen[k];
    for (const d of Object.values(s.dev || {})) for (const kind of ['r', 's']) for (const k in d[kind] || {}) if (k < oldest) delete d[kind][k];
  }

  // ---------- опыт и Гб из «Архива объектов» ----------
  // Строка архива: «08.12 11:57 «Объект» — успех» с подсказкой jstitle:
  //   Опыт операции: +19 / Квестовый опыт: +19 / Боевой опыт: +23,519 / Стоимость груза: +3,559 Гб

  function num(text, label) {
    const m = text.match(new RegExp(label + '[^\\d+\\-]*([+\\-]?\\d[\\d,\\s\\u00a0]*)'));
    if (!m) return 0;
    return parseInt(m[1].replace(/[^\d\-]/g, ''), 10) || 0;
  }

  function archiveDayKey(ddmm) {
    const now = serverNow();
    let y = now.getUTCFullYear();
    const [dd, mm] = ddmm.split('.').map(Number);
    let key = y + '-' + String(mm).padStart(2, '0') + '-' + String(dd).padStart(2, '0');
    if (key > dayKey(now)) key = (y - 1) + key.slice(4); // запись из прошлого года
    return key;
  }

  function scanArchive() {
    const lines = document.querySelectorAll('.oparch .oparchline');
    if (!lines.length) return false;
    const s = load();
    let changed = false;
    for (const line of lines) {
      const timeEl = line.querySelector('.opsm');
      const hint = line.querySelector('[jstitle]');
      if (!timeEl || !hint) continue;
      const m = timeEl.textContent.match(/(\d{2}\.\d{2})\s+(\d{1,2}:\d{2})/);
      if (!m) continue;
      const details = hint.getAttribute('jstitle') || '';
      const id = m[1] + ' ' + m[2] + '|' + line.textContent.trim() + '|' + details;
      if (s.seen[id] || s.seen['#' + gwHash(id)]) continue;   // «#…» — запись, перенесённая с другого устройства
      const day = archiveDayKey(m[1]);
      s.seen[id] = day;
      if (PAGE === 'salv' || (PAGE === 'both' && SALV_RE.test(details))) {
        const sb = sbucket(s, day);              // поиск трофеев
        sb.exp += num(details, 'Экономический опыт');
        sb.gb += num(details, 'Выручка от продажи');
      } else {
        const b = bucket(s, day);                // складские рейды
        b.xp += num(details, 'Боевой опыт');
        b.oxp += num(details, 'Опыт операции');
        b.gb += num(details, 'Стоимость груза');
      }
      changed = true;
    }
    if (changed) { prune(s); save(s); }
    return changed;
  }

  gwSee('запас AP на странице операций', !!document.getElementById('opap'));

  // ---------- потраченные AP ----------
  // Ловим отправку формы операции (разведка, налёт, поиск наводки), а затем ответ сервера.
  // AP засчитываются, только если после ответа запас реально уменьшился.

  let pending = null;

  function currentAp() {
    if (typeof W.op_now_ap === 'function') return W.op_now_ap();
    const el = document.getElementById('opap');
    return el ? parseInt(el.textContent, 10) : NaN;
  }

  document.addEventListener('submit', (e) => {
    if (!GW_SETTINGS.opsStats) return;
    const form = e.target;
    if (!form.matches || !form.matches('.op form.opf')) return;
    if (W.op_busy == 1) return; // игра всё равно не отправит
    const btn = e.submitter || form.querySelector('[data-cost]');
    const cls = form.querySelector('input[name=cls]');
    pending = {
      want: fieldsOf(form),
      salv: cls ? cls.value === 'salvage' : PAGE === 'salv',
      before: currentAp(),
      cost: btn ? parseInt(btn.getAttribute('data-cost'), 10) || 0 : 0,
    };
  }, true);

  // Поля формы, по которым узнаём ответ именно на неё: страница обновляет и другое теми же запросами
  const fieldsOf = (form) => [...new FormData(form)].filter((x) => typeof x[1] === 'string');
  const isOurs = (data) => { const q = new URLSearchParams(String(data || '')); return pending.want.every(([k, v]) => q.getAll(k).includes(v)); };
  // после проверки «не робот» игра шлёт другую форму — ждём ответ на неё
  document.addEventListener('submit', (e) => { if (pending && e.target.matches && e.target.matches('form.opcapf')) pending.want = fieldsOf(e.target); }, true);

  function onAnswer(html) {
    if (!pending || typeof html !== 'string') return;
    if (html.indexOf('opans_captcha') !== -1) return; // ждём ответ после проверки
    const m = html.match(/id=["']?opans_ap["']?[^>]*data-cur=["']?(\d+)/i) ||
              html.match(/data-cur=["']?(\d+)[^>]*id=["']?opans_ap/i);
    const p = pending;
    pending = null;
    // в ответе нет счётчика AP (так бывает, например, при провале) — смотрим запас на странице,
    // когда игра его обновит
    if (!m) { setTimeout(() => addAp(p, currentAp()), 700); return; }
    addAp(p, parseInt(m[1], 10));
  }
  function addAp(p, after) {
    if (!(p.before - after > 0)) return; // запас не уменьшился — действие не прошло
    const s = load();
    const spent = p.cost || (p.before - after), day = todayKey();
    (p.salv ? sbucket(s, day) : bucket(s, day)).ap += spent;
    const mine = s.dev[gwDevId()] || (s.dev[gwDevId()] = { r: {}, s: {} });
    const kind = p.salv ? 's' : 'r';
    mine[kind] = mine[kind] || {};
    mine[kind][day] = (mine[kind][day] || 0) + spent;
    prune(s); save(s);
    render();
  }

  if (GW_SETTINGS.opsStats && W.jQuery) {
    W.jQuery(document).ajaxComplete((ev, xhr, settings) => {
      if (settings && /ops\.php/.test(settings.url || '') && /ajax=1/.test(String(settings.data || ''))) {
        if (pending && isOurs(settings.data)) onAnswer(xhr && xhr.responseText);
      }
    });
  }

  // ---------- вывод ----------

  const style = document.createElement('style');
  style.textContent = `
    .gwc .opstory { display:none !important; }
    table.gwstat { width:100%; margin-bottom:5px; border-collapse:separate; border-spacing:1px;
      border-top:1px solid #6ca464; border-bottom:1px solid #6ca464; background:#fff; }
    table.gwstat td, table.gwstat th { font-size:8pt; padding:3px 5px; background:#e0ffe0;
      text-align:right; white-space:nowrap; font-weight:normal; }
    table.gwstat th { background:#d0eed0; color:#669966; }
    table.gwstat td.gwl, table.gwstat th.gwl { text-align:left; color:#669966; }
    .opnight table.gwstat { background:#101010; border-color:#393939; }
    table.gwstat .gwavg { cursor:pointer; border-bottom:1px dashed; }
    table.gwstat td.gwsep { padding:0; height:3px; background:#fff; }
    table.gwstat .gwhist { cursor:pointer; border-bottom:1px dashed; }
    .gwhbox { margin:-5px 0 5px; border-bottom:1px solid #6ca464; font-size:8pt; color:#336633; }
    .gwhbar { display:flex; flex-wrap:wrap; align-items:center; gap:3px; padding:4px 2px; }
    .gwhbar i { flex:1 1 0; }
    .gwhbar span, .gwhbar b { white-space:nowrap; }
    .gwhc { cursor:pointer; padding:3px 6px; border-radius:3px; background:#e0ffe0; user-select:none; -webkit-user-select:none; }
    .gwhc.on { background:#b5dfb5; font-weight:bold; }
    .gwhc.off { opacity:.35; pointer-events:none; }
    .gwhbar input { font-size:8pt; padding:1px 2px; max-width:115px; }
    .gwhlist { max-height:330px; overflow:auto; }
    .gwhlist table.gwstat { margin:0; border:0; }
    .gwhlist th { position:sticky; top:0; cursor:pointer; user-select:none; -webkit-user-select:none; }
    .gwhlist tr.gwhsum td { background:#d6f3d6; font-weight:bold; }
    .gwhlist td.gwl.go { cursor:pointer; text-decoration:underline dotted; }
    .opnight .gwhbox { color:#8a8a8a; border-color:#393939; }
    .opnight .gwhc { background:#1a1a1a; }
    .opnight .gwhc.on { background:#333; }
    .opnight .gwhlist tr.gwhsum td { background:#262626; }

    /* компактные карточки */
    .gwc .oppanel { margin-top:5px; }
    .gwc .ophead { padding:2px 10px; }
    .gwc .opcardhead { flex-wrap:nowrap; padding:3px 10px; }
    .gwc .opcardname { flex:1 1 auto !important; }
    .gwc .opcardname .opsm { display:none; }
    .gwc .opbadge { margin-left:auto !important; }
    .gwc .opcardbody { display:flex; flex-wrap:wrap; align-items:baseline; gap:0 10px; padding:3px 10px 5px; }
    .gwc .opcardbody .opmeta, .gwc .opcardbody .opchance { margin:0; }
    .gwc .opfacts { display:contents; }
    .gwc .opfact { flex:0 0 auto !important; padding:0; background:none !important; }
    .gwc .opfact .opfl, .gwc .opfact .opfv, .gwc .opfact .opfv div { display:inline; }
    .gwc .opfact .opfl::after { content:': '; }
    .gwc .opalarm { flex:1 1 100%; margin-top:3px; padding:2px 10px; }
    .gwc .opactions { flex:1 1 100%; margin-top:5px; gap:5px; }
    .gwc .opactions .opb { padding:3px 10px; }
    .gwc .opblocked { flex:1 1 100%; margin-top:3px; }
    .gwc .opsearch { display:flex; flex-wrap:wrap; justify-content:center; align-items:center; gap:5px 10px; padding:5px 10px; }
    .gwc .opsearch .opsm { margin:0; }
    .gwc .opbig { padding:3px 10px; }
    .gwc .oparch { padding:2px 10px; }
    .gwc .oparchline { padding:0; }
    .gwc .gwarchhead { cursor:pointer; }
    .gwc .gwarchclosed .oparch { display:none; }
    .opnight table.gwstat td { background:#1a1a1a; }
    .opnight table.gwstat th { background:#1e1e1e; color:#6a6a6a; }
  `;
  document.head.appendChild(style);

  // Компактный вид — только для складских рейдов; поиск трофеев не трогаем
  const COMPACT = GW_SETTINGS.opsCompact &&
    !document.querySelector('.opsalvtabs') && !/[?&]cls=salvage/.test(location.search);
  const root = document.querySelector('.op');
  if (COMPACT && root) root.classList.add('gwc');

  const box = document.createElement('table');
  box.className = 'gwstat';
  const hbox = document.createElement('div');   // история — под табличкой, по умолчанию свёрнута
  hbox.className = 'gwhbox';
  hbox.style.display = 'none';
  if (GW_SETTINGS.opsStats) { bar.parentNode.insertBefore(box, bar.nextSibling); box.after(hbox); }

  function fmt(n) { return n ? Math.round(n).toLocaleString('ru-RU') : '—'; }

  const TABLES = {
    raid: { name: 'Рейды', store: 'days', cols: [['ap', 'AP'], ['xp', 'Опыт'], ['oxp', 'Опыт оп.'], ['gb', 'Гб']] },
    salv: { name: 'Трофеи', store: 'sdays', cols: [['ap', 'AP'], ['exp', 'Эк. опыт'], ['gb', 'Гб']] },
  };
  let avg = false;
  try { avg = localStorage.getItem(AVG_KEY) === '1'; } catch (e) {}

  const SEP = '<tr><td class=gwsep colspan=5></td></tr>';
  const ui = { open: '', per: 'month', grp: '', mode: '', sort: 0, old: false, from: '', to: '', at: '' };
  try {                                                  // берём только известные значения: они попадают в разметку
    const u = gwObj(JSON.parse(localStorage.getItem(HUI_KEY)));
    const OK = { open: ['', 'raid', 'salv'], per: ['week', 'month', 'year', 'all', 'own'], grp: ['', 'day', 'week', 'month'], mode: ['', 'day', 'ap'] };
    for (const k in OK) if (OK[k].includes(u[k])) ui[k] = u[k];
    if (Number.isInteger(u.sort) && Math.abs(u.sort) <= 4) ui.sort = u.sort;
    ui.old = !!u.old;
    for (const k of ['from', 'to']) if (gwDay(u[k])) ui[k] = u[k];
  } catch (e) {}

  function tableHtml(s, kind) {
    const T = TABLES[kind];
    const days = s[T.store] || {};
    const t = todayKey();
    const week = [0, 1, 2, 3, 4, 5, 6].map(i => shiftDay(t, -i));
    // Среднее: делим на число дней недели, за которые уже есть записи (не меньше 1),
    // чтобы первые дни после установки скрипта не занижали значение
    const first = Object.keys(days).sort()[0] || t;
    const n = Math.max(1, week.filter(k => k >= first).length);
    const rows = [['Сегодня', [t], 1], ['Вчера', [shiftDay(t, -1)], 1], [null, week, avg ? n : 1]];
    let html = `<tr><th class=gwl><span class=gwhist data-kind=${kind} title="История: любой период">${T.name} ${ui.open === kind ? '▴' : '▾'}</span></th>` + T.cols.map(c => `<th>${c[1]}</th>`).join('') + '</tr>';
    for (const [label, keys, div] of rows) {
      const sum = {};
      for (const [f] of T.cols) sum[f] = 0;
      for (const k of keys) { const b = days[k]; if (b) for (const f in sum) sum[f] += b[f] || 0; }
      const lab = label || `<span class=gwavg title="Нажми: сумма / среднее в день">${avg ? '⌀ 7 дн./день' : 'Σ 7 дней'}</span>`;
      html += `<tr><td class=gwl>${lab}</td>` + T.cols.map(([f]) => `<td>${fmt(sum[f] / div)}</td>`).join('') + '</tr>';
    }
    return html;
  }

  function render() {
    const s = load();
    const kinds = PAGE === 'both' ? ['raid', 'salv'] : [PAGE];
    GW_OPS.absorb(s);
    if (ui.open && !kinds.includes(ui.open)) { hbox.style.display = 'none'; box.innerHTML = kinds.map(k => tableHtml(s, k)).join(SEP); return; }
    box.innerHTML = kinds.map(k => tableHtml(s, k)).join(SEP);
    renderHist();
  }

  // ---------- история ----------
  // Заголовок «Рейды ▾» / «Трофеи ▾» раскрывает её, повторное нажатие сворачивает.
  // Период: неделя / месяц / год со стрелками, всё время или свои даты. Строки: дни, недели или месяцы;
  // нажатие на неделю или месяц открывает их по дням, на заголовок столбца — сортирует.
  const MON = ['январь', 'февраль', 'март', 'апрель', 'май', 'июнь', 'июль', 'август', 'сентябрь', 'октябрь', 'ноябрь', 'декабрь'];
  const WD = ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'];
  const dt = (k) => new Date(k + 'T00:00:00Z');
  const dm = (k) => k.slice(8) + '.' + k.slice(5, 7);
  const monday = (k) => shiftDay(k, -((dt(k).getUTCDay() + 6) % 7));
  const monthEnd = (k) => { const d = dt(k.slice(0, 7) + '-01'); d.setUTCMonth(d.getUTCMonth() + 1); d.setUTCDate(0); return dayKey(d); };
  const dayDiff = (a, b) => Math.round((dt(b) - dt(a)) / 864e5) + 1;
  // Границы периода: [с, по, подпись]
  function range(first) {
    const t = todayKey(), at = ui.at || t;
    if (ui.per === 'week') { const a = monday(at), b = shiftDay(a, 6); return [a, b, dm(a) + ' – ' + dm(b) + (a.slice(0, 4) !== t.slice(0, 4) ? '.' + a.slice(2, 4) : '')]; }
    if (ui.per === 'year') return [at.slice(0, 4) + '-01-01', at.slice(0, 4) + '-12-31', at.slice(0, 4) + ' год'];
    if (ui.per === 'all') return [first, t, 'с ' + dm(first) + '.' + first.slice(2, 4)];
    if (ui.per === 'own') { let a = ui.from || first, b = ui.to || t; if (a > b) [a, b] = [b, a]; return [a, b, '']; }
    return [at.slice(0, 7) + '-01', monthEnd(at), MON[+at.slice(5, 7) - 1] + ' ' + at.slice(0, 4)];
  }
  function step(n) {
    const at = ui.at || todayKey();
    if (ui.per === 'week') ui.at = shiftDay(at, 7 * n);
    else {
      const d = dt(at.slice(0, 7) + '-01');
      if (ui.per === 'year') d.setUTCFullYear(d.getUTCFullYear() + n); else d.setUTCMonth(d.getUTCMonth() + n);
      ui.at = dayKey(d);
    }
    if (ui.at >= todayKey()) ui.at = '';
  }
  function histData() {
    const kind = ui.open, src = GW_OPS.hist()[kind === 'raid' ? 'r' : 's'], t = todayKey();
    const all = Object.keys(src).sort(), first = all[0] || t, [a, b, title] = range(first);
    // «Авто»: неделя, месяц и короткий свой период — по дням, длинные — по месяцам
    const grp = ui.grp || (dayDiff(a, b) > 62 ? 'month' : 'day');
    const n = TABLES[kind].cols.length, groups = new Map(), total = { v: Array(n).fill(0) };
    const span = (x, y) => Math.max(1, dayDiff(x < first ? first : x, y > t ? t : y));   // дни, за которые есть учёт
    for (const day of all) {
      if (day < a || day > b) continue;
      const key = grp === 'month' ? day.slice(0, 7) + '-01' : grp === 'week' ? monday(day) : day;
      let g = groups.get(key);
      if (!g) {
        const end = grp === 'month' ? monthEnd(key) : grp === 'week' ? shiftDay(key, 6) : key;
        const from = key < a ? a : key, to = end > b ? b : end;
        g = { key, v: Array(n).fill(0), days: span(from, to),
          name: grp === 'month' ? MON[+key.slice(5, 7) - 1].slice(0, 3) + ' ' + key.slice(0, 4) : (grp === 'week' ? dm(from) + ' – ' + dm(to) : dm(key) + ' ' + WD[dt(key).getUTCDay()]) + (key.slice(0, 4) < t.slice(0, 4) && ui.per !== 'year' ? ' ' + key.slice(2, 4) + 'г' : '') };
        groups.set(key, g);
      }
      src[day].forEach((x, i) => { g.v[i] += x; total.v[i] += x; });
    }
    total.days = span(a, b);
    // показатель: всего, в среднем за день или на 1 AP
    const show = (g) => g.v.map((x, i) => (ui.mode === 'day' ? x / g.days : ui.mode === 'ap' && i ? (g.v[0] ? x / g.v[0] : 0) : x));
    const rows = [...groups.values()].map((g) => Object.assign(g, { s: show(g) }));
    const c = ui.sort;
    rows.sort((x, y) => (c > 0 ? y.s[c - 1] - x.s[c - 1] : c < 0 ? x.s[-c - 1] - y.s[-c - 1] : 0) || (ui.old ? 1 : -1) * (x.key < y.key ? -1 : 1));
    return { a, b, t, first, title, grp, rows, total: show(total) };
  }
  const fmt1 = (x) => (x && x < 100 && x % 1 ? x.toLocaleString('ru-RU', { maximumFractionDigits: 1 }) : fmt(x));
  let lastHist = '';
  function renderHist() {
    hbox.style.display = ui.open ? '' : 'none';
    if (!ui.open) { hbox.textContent = ''; return; }
    const D = histData(), T = TABLES[ui.open], keep = hbox.querySelector('.gwhlist'), top = keep ? keep.scrollTop : 0;
    const chip = (k, v, text, cls) => `<span class="gwhc${(ui[k] || '') === v ? ' on' : ''}${cls || ''}" data-k=${k} data-v="${v}">${text}</span>`;
    const nav = ['week', 'month', 'year'].includes(ui.per);
    const arrow = (c) => (c > 0 ? ' ↓' : c < 0 ? ' ↑' : '');
    let h = '<div class=gwhbar>' + [['week', 'Неделя'], ['month', 'Месяц'], ['year', 'Год'], ['all', 'Всё'], ['own', 'Даты']].map(([v, x]) => chip('per', v, x)).join('') + '<i></i>';
    h += nav ? `<span class="gwhc${D.a <= D.first ? ' off' : ''}" data-go=-1>‹</span><b>${D.title}</b><span class="gwhc${D.b >= D.t ? ' off' : ''}" data-go=1>›</span>`
      : ui.per === 'own' ? `<span><input type=date data-d=from value="${D.a}" min="${D.first}" max="${D.t}"> – <input type=date data-d=to value="${D.b}" min="${D.first}" max="${D.t}"></span>` : `<b>${D.title}</b>`;
    h += '</div><div class=gwhbar>' + [['day', 'дни'], ['week', 'недели'], ['month', 'месяцы']].map(([v, x]) =>
      `<span class="gwhc${D.grp === v ? ' on' : ''}" data-k=grp data-v=${v}>${x}</span>`).join('') +
      '<i></i>' + chip('mode', '', 'всего') + chip('mode', 'day', 'в день') + chip('mode', 'ap', 'на 1 AP') + '<span class=gwhc data-copy=1 title="Скопировать таблицу для Excel или Google Таблиц">⧉</span></div>';
    h += `<div class=gwhlist><table class=gwstat><tr><th class=gwl data-c=0>${{ day: 'День', week: 'Неделя', month: 'Месяц' }[D.grp]}${ui.sort ? '' : ui.old ? ' ↑' : ' ↓'}</th>` +
      T.cols.map((c, i) => `<th data-c=${i + 1}>${c[1]}${Math.abs(ui.sort) === i + 1 ? arrow(ui.sort) : ''}</th>`).join('') + '</tr>';
    const line = (name, v, cls, key) => `<tr${cls}><td class="gwl${key ? ' go' : ''}"${key ? ' data-open=' + key : ''}>${name}</td>` + v.map((x) => `<td>${fmt1(x)}</td>`).join('') + '</tr>';
    if (D.rows.length) h += line('Итого', D.total, ' class=gwhsum') + D.rows.map((r) => line(r.name, r.s, '', D.grp === 'day' ? '' : r.key)).join('');
    else h += `<tr><td class=gwl colspan=${T.cols.length + 1}>За этот период записей нет</td></tr>`;
    h += '</table></div>';
    if (h === lastHist && hbox.firstChild) return;           // не изменилось — не трогаем (например, выбирают дату)
    lastHist = h;
    hbox.innerHTML = h;
    hbox.querySelector('.gwhlist').scrollTop = top;
  }
  function uiSave() {
    try { gwSet(HUI_KEY, JSON.stringify({ open: ui.open, per: ui.per, grp: ui.grp, mode: ui.mode, sort: ui.sort, old: ui.old, from: ui.from, to: ui.to })); } catch (e) {}
  }
  hbox.addEventListener('click', (e) => {
    const x = e.target.closest && e.target.closest('[data-k],[data-go],[data-c],[data-open],[data-copy]');
    if (!x) return;
    const d = x.dataset;
    if (d.copy) { copyHist(x); return; }
    if (d.k === 'per') { ui.per = d.v; ui.at = ''; ui.grp = ''; }
    else if (d.k === 'grp') ui.grp = d.v;
    else if (d.k === 'mode') ui.mode = d.v;
    else if (d.go) step(+d.go);
    else if (d.c === '0') { if (ui.sort) ui.sort = 0; else ui.old = !ui.old; }
    else if (d.c) ui.sort = ui.sort === +d.c ? -d.c : +d.c;                      // больше сверху → меньше сверху
    else if (d.open) { ui.per = histData().grp; ui.at = d.open; ui.grp = 'day'; ui.sort = 0; }
    uiSave();
    renderHist();
  });
  hbox.addEventListener('change', (e) => {
    const k = e.target.dataset && e.target.dataset.d;
    if (!k || (e.target.value && !/^\d{4}-\d\d-\d\d$/.test(e.target.value))) return;
    ui[k] = e.target.value;
    ui.grp = '';
    uiSave();
    renderHist();
  });
  // Таблица, как показана, — в буфер: столбцы через табуляцию, числа без пробелов
  function copyHist(btn) {
    const D = histData(), num1 = (x) => String(Math.round(x * 10) / 10).replace('.', ',');
    const text = [['', ...TABLES[ui.open].cols.map((c) => c[1])], ...D.rows.map((r) => [D.grp === 'day' ? r.key.split('-').reverse().join('.') : r.name, ...r.s.map(num1)]), ['Итого', ...D.total.map(num1)]].map((r) => r.join('\t')).join('\n');
    const done = (t) => { btn.textContent = t; setTimeout(() => { btn.textContent = '⧉'; }, 1200); };
    try { navigator.clipboard.writeText(text).then(() => done('✓'), () => done('✗')); } catch (e) { done('✗'); }
  }

  // Переключатель «сумма за 7 дней / среднее в день» — общий для обеих таблиц
  box.addEventListener('click', (e) => {
    const hs = e.target.closest && e.target.closest('.gwhist');
    if (hs) { ui.open = ui.open === hs.dataset.kind ? '' : hs.dataset.kind; ui.at = ''; ui.sort = 0; uiSave(); render(); return; }
    if (!e.target.closest || !e.target.closest('.gwavg')) return;
    avg = !avg;
    try { gwSet(AVG_KEY, avg ? '1' : '0'); } catch (e2) {}
    render();
  });

  // ---------- компактные карточки ----------

  function currentHp() {
    const el = document.getElementById('ophp');
    return el ? parseInt(el.textContent.split('/')[0].replace(/\D/g, ''), 10) : NaN;
  }

  // «мощность от 950 (набрана), R10 HG (нет в инвентаре)» → «Мощь: 950, R10 HG»
  // Выполненное — зелёным, невыполненное — красным (классы самой игры opok / opbad).
  function shortRecs(fact, labelEl, valueEl) {
    if (valueEl.getAttribute('data-gw')) return;
    labelEl.setAttribute('data-gw', 'Рекомендации');
    labelEl.style.display = 'none';
    fact.style.whiteSpace = 'nowrap';

    const parts = [];
    let cur = { text: '', st: '' };
    const flush = () => { parts.push(cur); cur = { text: '', st: '' }; };
    for (const node of Array.from(valueEl.childNodes)) {
      const cls = node.classList || { contains: () => false };
      if (node.nodeType === 3) {
        const pieces = node.textContent.split(/;|,(?!\d)/);
        pieces.forEach((piece, i) => { if (i > 0) flush(); cur.text += piece; });
      } else if (cls.contains('opbad') || cls.contains('opok') || /^\s*\(/.test(node.textContent)) {
        cur.st = cls.contains('opbad') ? 'opbad' : (cls.contains('opok') ? 'opok' : '');
        flush();
      } else {
        cur.text += node.textContent;
      }
    }
    flush();

    const out = [];
    for (const p of parts) {
      let t = p.text.replace(/\s+/g, ' ').trim();
      if (!t) continue;
      t = t.replace(/^мощност\S*\s*(от)?\s*/i, 'Мощь: ')
           .replace(/^гранат\S*\s*/i, '')
           .replace(/\s+или\s+/gi, ' / ');
      const span = document.createElement('span');
      if (p.st) span.className = p.st;
      span.textContent = t;
      out.push(span);
    }
    valueEl.textContent = '';
    out.forEach((sp, i) => { if (i) valueEl.appendChild(document.createTextNode(', ')); valueEl.appendChild(sp); });
    valueEl.setAttribute('data-gw', '1');
  }

  // Названия предметов в рекомендациях → ссылки «где купить» (экономическая статистика)
  // «Динамит / РКГ-3» — каждое название отдельно; мощность и прочее не трогаем.
  const ITEM_RE = /^(\s*(?:гранат\S*\s+)?)(.+?)(\s*)$/i;   // «граната РГД-5» → РГД-5
  function linkItems(valueEl) {
    if (valueEl.getAttribute('data-gwlink')) return;
    valueEl.setAttribute('data-gwlink', '1');
    const walker = document.createTreeWalker(valueEl, NodeFilter.SHOW_TEXT);
    const nodes = [];
    while (walker.nextNode()) if (!walker.currentNode.parentNode.closest('a')) nodes.push(walker.currentNode);
    for (const node of nodes) {
      // делим текст на пункты: запятые (кроме «1,200»), «;», «или», «/» и скобки с пометкой игры
      const parts = node.nodeValue.split(/(\s*(?:;|,(?!\d)|\s\/\s|\s+или\s+|\([^)]*\))\s*)/i);
      const found = parts.map((p, i) => { const m = i % 2 === 0 && p.match(ITEM_RE); return m && GW_ITEMS.code(m[2]) ? m : null; });
      if (!found.some(Boolean)) continue;
      const frag = document.createDocumentFragment();
      parts.forEach((p, i) => {
        const m = found[i];
        if (!m) { frag.append(p); return; }
        const code = GW_ITEMS.code(m[2]);
        const a = document.createElement('a');
        a.href = '/statlist.php?r=' + code + '&type=i';
        a.textContent = m[2];
        a.title = 'Где купить: ' + m[2];
        a.style.cssText = 'color:inherit;text-decoration:none;border-bottom:1px dotted';
        frag.append(m[1], a, m[3]);
      });
      node.replaceWith(frag);
    }
  }
  function itemLinks() {
    for (const fact of document.querySelectorAll('.op .opfact')) {
      const l = fact.querySelector('.opfl'), v = fact.querySelector('.opfv');
      if (l && v && (l.getAttribute('data-gw') || l.textContent.trim()) === 'Рекомендации') linkItems(v);
    }
  }

  // Предмет из рекомендаций есть в инвентаре (у налёта появилась галочка «использовать …»)
  // и шанс налёта ниже порога — ставим галочку сами. Снять её можно вручную.
  function autoItem() {
    for (const box of document.querySelectorAll('.op .opcard input[type=checkbox][name=use_item]:not([data-gw])')) {
      box.setAttribute('data-gw', '1');
      const card = box.closest('.opcard');
      const ch = card && card.querySelector('.opchance');
      if (!ch) continue;
      const m = ch.textContent.match(/(\d+)%\s*успех/) || ch.textContent.match(/налёт\s*[≈~]?\s*(\d+)%/);
      if (m && parseInt(m[1], 10) < AUTO_ITEM_BELOW) box.checked = true;
    }
  }

  function compact() {
    const hp = currentHp();

    for (const fact of document.querySelectorAll('.op .opfact')) {
      const labelEl = fact.querySelector('.opfl');
      const valueEl = fact.querySelector('.opfv');
      if (!labelEl || !valueEl) continue;
      const label = labelEl.getAttribute('data-gw') || labelEl.textContent.trim();
      const value = valueEl.textContent.trim();
      let hide = HIDE_FACTS.includes(label);
      // требуемое HP показываем, только если сейчас его не хватает
      if (label === 'Требуется HP' && parseInt(value.replace(/\D/g, ''), 10) <= hp) hide = true;
      // рекомендации (мощность, граната и т.п.) показываем всегда, кроме «особых требований нет»
      if (label === 'Рекомендации' && /^особых требований нет\.?$/i.test(value)) hide = true;
      fact.style.display = hide ? 'none' : '';
      if (!hide && label === 'Рекомендации') { shortRecs(fact, labelEl, valueEl); continue; }
      if (!hide && FACT_LABELS[label] && !labelEl.getAttribute('data-gw')) {
        labelEl.setAttribute('data-gw', label);
        labelEl.textContent = FACT_LABELS[label];
      }
    }

    // «Налёт 7 AP; разведка 4 AP; собрано фактов 0/3; наводка действует ещё 2 дн. 21 ч.» → «факты 0/3 · 2 дн. 21 ч.»
    for (const meta of document.querySelectorAll('.op .opcardbody .opmeta:not([data-gw])')) {
      const t = meta.textContent;
      const facts = t.match(/фактов\s*(\d+\s*\/\s*\d+)/);
      const left = t.trim().match(/действует ещё\s*([^;]*?)\.?\s*(?:;|$)/);
      const parts = [];
      if (facts) parts.push('факты <b>' + facts[1].replace(/\s/g, '') + '</b>');
      if (left) parts.push(gwEsc(left[1].trim()));
      if (parts.length) meta.innerHTML = parts.join(' · ');
      meta.setAttribute('data-gw', '1');
    }

    // «Оценка налёта: ≈67% успех, ≈2% крит… (с предметом 95% / 2%)» → «налёт 67% (95% с предметом)»
    for (const ch of document.querySelectorAll('.op .opchance:not([data-gw])')) {
      const t = ch.textContent;
      const m = t.match(/([≈~]?\s*\d+%)\s*успех/);
      const withItem = t.match(/с предметом\s*([≈~]?\s*\d+%)/);
      if (m) ch.innerHTML = 'налёт <b>' + gwEsc(m[1].replace(/\s+/g, '')) + '</b>' +
        (withItem ? ' <span class=opsm>(' + gwEsc(withItem[1].replace(/\s+/g, '')) + ' с предметом)</span>' : '');
      ch.setAttribute('data-gw', '1');
    }

    for (const badge of document.querySelectorAll('.op .opbadge:not([data-gw])')) {
      badge.textContent = badge.textContent.replace(/важность\s*/i, '');
      badge.setAttribute('data-gw', '1');
    }

    // Архив свёрнут, раскрывается нажатием на заголовок
    for (const head of document.querySelectorAll('.op .ophead')) {
      if (!/Архив/.test(head.textContent) || head.classList.contains('gwarchhead')) continue;
      const panel = head.parentNode;
      head.classList.add('gwarchhead');
      const n = panel.querySelectorAll('.oparchline').length;
      head.innerHTML = 'Архив объектов <span class=opheadnum>(' + n + ') ▾</span>';
      let open = false;
      try { open = localStorage.getItem(ARCH_KEY) === '1'; } catch (e) {}
      panel.classList.toggle('gwarchclosed', !open);
      head.addEventListener('click', () => {
        const nowOpen = panel.classList.toggle('gwarchclosed') === false;
        try { gwSet(ARCH_KEY, nowOpen ? '1' : '0'); } catch (e) {}
      });
    }
  }

  // ---------- запуск ----------

  function refresh() {
    if (GW_SETTINGS.opsAutoItem) autoItem();
    if (COMPACT) compact();
    if (GW_SETTINGS.opsItemLinks) itemLinks();
    if (GW_SETTINGS.opsStats) { scanArchive(); render(); }
  }
  refresh();

  // После каждого действия игра заново подставляет карточки и архив в #opdossier
  const dossier = document.getElementById('opdossier');
  if (dossier) {
    let timer = 0;
    new MutationObserver(() => {
      clearTimeout(timer);
      timer = setTimeout(refresh, 50);
    }).observe(dossier, { childList: true, subtree: true });
  }
});

// ======================================================================
// 3. Недвижимость синдиката (вкладка «Контроль»)
//    Свой синдикат: скрываем объекты без вакансий (у объекта с местами есть зарплата «Шахта $202»)
//    и фильтруем по острову. Чужие синдикаты: по умолчанию только объекты без звёздочки.
// ======================================================================
gwPart('Недвижимость синдиката', function () {
  'use strict';
  if (!location.pathname.startsWith('/syndicate.php')) return;
  const sid = (location.search.match(/[?&]id=(\d+)/) || [])[1];
  const OWN = !sid || +sid === GW_CONFIG.syndId;
  if (OWN ? !GW_SETTINGS.realtyFilter : !GW_SETTINGS.realtyStars) return;

  // Работаем только там, где есть список «N объектов под контролем»
  let head = null;
  for (const b of document.querySelectorAll('td.greenbg b')) {
    if (/объект\S* под контролем|Контролируемая недвижимость/.test(b.textContent)) { head = b; break; }
  }
  if (!head) return;

  const SHOW_KEY = 'gw_realty_show_all';
  const STAR_KEY = 'gw_realty_stars_all'; // чужие синдикаты: показывать и объекты со звёздочкой
  const ISLAND_KEY = 'gw_realty_island';   // 'G' (по умолчанию), 'Z' или 'all'

  const rows = [];
  // Строки списка: мобильная — одна ячейка на объект, ПК — строка таблицы «Тип | Район | Владелец»
  const seen = new Set();
  for (const a of head.closest('table').querySelectorAll('a[href*="object.php?id="]')) {
    const tr = a.closest('tr');
    if (!tr || seen.has(tr)) continue;
    seen.add(tr);
    const pay = tr.querySelector('.font7pt');
    const hasJob = !!pay && /\$\s*\d/.test(pay.textContent);
    const isl = tr.textContent.match(/\[([A-Z]{1,2})\][^\[]*$/); // «[G] Riverside North»
    const star = !!tr.querySelector('img[src*="/star."]');
    rows.push({ tr, hasJob, star, island: isl ? isl[1] : '' });
  }
  if (!rows.length) return;

  let showAll = false, island = GW_CONFIG.island;
  try {
    showAll = localStorage.getItem(OWN ? SHOW_KEY : STAR_KEY) === '1';
    island = localStorage.getItem(ISLAND_KEY) || GW_CONFIG.island;
  } catch (e) {}

  const bar = document.createElement('span');
  bar.style.cssText = 'display:block;font-weight:normal;margin-top:3px;';
  head.style.whiteSpace = 'nowrap'; // «187 объектов под контролем» — одной строкой
  head.parentNode.appendChild(bar);

  function link(text, active, onClick) {
    const a = document.createElement('span');
    a.textContent = text;
    a.style.cssText = active
      ? 'font-weight:bold;margin:0 3px;'
      : 'cursor:pointer;border-bottom:1px dotted;margin:0 3px;';
    if (!active) a.addEventListener('click', (e) => { e.stopPropagation(); onClick(); });
    return a;
  }
  function save() {
    try {
      gwSet(OWN ? SHOW_KEY : STAR_KEY, showAll ? '1' : '0');
      if (!OWN) return;
      gwSet(ISLAND_KEY, island);
    } catch (e) {}
  }

  // Чужой синдикат: только объекты без звёздочки / все
  function applyStars() {
    let shown = 0;
    for (const r of rows) {
      const ok = showAll || !r.star;
      r.tr.style.display = ok ? '' : 'none';
      if (ok) shown++;
    }
    bar.textContent = '';
    bar.append(link('без ★', !showAll, () => { showAll = false; save(); applyStars(); }));
    bar.append(link('все', showAll, () => { showAll = true; save(); applyStars(); }));
    bar.append(' · ' + shown + '/' + rows.length);
  }

  function apply() {
    if (!OWN) return applyStars();
    let shown = 0;
    for (const r of rows) {
      const ok = (showAll || r.hasJob) && (island === 'all' || r.island === island);
      r.tr.style.display = ok ? '' : 'none';
      if (ok) shown++;
    }
    bar.textContent = '';
    bar.append('остров:');
    for (const v of ['G', 'Z', 'all']) {
      bar.append(link(v === 'all' ? 'все' : v, island === v, () => { island = v; save(); apply(); }));
    }
    bar.append(' · ');
    bar.append(link('с местами', !showAll, () => { showAll = false; save(); apply(); }));
    bar.append(link('все', showAll, () => { showAll = true; save(); apply(); }));
    bar.append(' · ' + shown + '/' + rows.length);
  }

  apply();
});

// ======================================================================
// 21. Дальность своего оружия (для динамического центра)
// ======================================================================
// Какое оружие в руках — по открытым страницам: шапка на ПК, «Вооружение», своя страница персонажа.
// Дальность = базовая (таблица из магазинов, 23.12.2026) + модификатор ([LY] +2, [DD] +1 …)
// + апгрейд мастерской (каждая «D» в [x+D] — +1). Точное число берём со страницы предмета, но только
// своего оружия, открытого из «Вооружения» или своей страницы персонажа: у подарочных (Квантатор и т.п.)
// параметры у каждого экземпляра свои, чужой с тем же названием не подходит. Хранится в localStorage gw_wrange.
var GW_WRANGE = gwPart('Дальность оружия', function () {
  'use strict';
  const BASE = {"Basilisk-7":38,"AV-50 Anvil":36,"UMG-91 Raptor":36,"HMG-51":34,"UKM-2000M":30,"HK 121 GPMG":28,"Negev NG7":20,"HK MG5 A2":28,"Ares Shrike 5.56":24,"AG-C":25,"MG-50":20,"MiniGun 7.62":18,"FN BRG-17 Spitfire":15,"Ares 16 AMG":14,"ПССГ":14,"HK MG-43":13,"Colt M16 LMG":10,"ПКМ":9,"HK-21 Wiper":8,"Амели":8,"S&W Magnum":1,"Parallax LRS":44,"Tessera T4":42,"ARC-50 Tactical":42,"HPR .338":40,"Remington MSR":35,"KAC M110":34,"Arctic Warfare Magnum":34,"Thor M408":32,"Sateravi MSWP":34,"Mauser SR-93":30,"RPA Rangemaster":28,"Steyr Scout Tactical":28,"Barret XM500":24,"McMillan CS5":22,"RT-20 Silent Shot":22,"ВССК \"Выхлоп\"":22,"TEI M89-SR":20,"PGM Mini-Hecate .338":18,"BFG-50":20,"Barret M99":18,"HMG-70 Brimstone":34,"Steamroller STR .50":32,"Пулемёт ARS-4":32,"MG-95 ONYX":30,"КОРД-6П50":26,"XM 806":24,"Vektor SS-77":22,"Форт-401":16,"Zastava M87":24,"mk48 Venom":20,"MG-45 Sturm":18,"AAT m.52":14,"M-61 Volcano":14,"HK MG-36":12,"Пулемёт HK MG-4":12,"Vickers MG Light":10,"M-60":8,"SIG MG 710":8,"АRM \"Галил\"":7,"НСВ":6,"Пулемёт ZB 53":7,"M249 SAW":6,"Печенег":6,"Rising Sun T62":6,"Пулемёт MG-3":6,"M16A2 Heavy Gun":6,"LSW L-86":4,"Брен L4":6,"Пулемёт FN MAG":4,"Type 95 MG":2,"FN-Minimi":1,"Talon .300":38,"Wildfire B12":36,"СВ-18 \"Дозор\"":36,"BAR M22":34,"SR-100":33,"Gepard M3":31,"PGM Ultima Ratio":30,"Bor 7.62":30,"Remington R11":28,"F&D Defence .308":25,"AMR-2":30,"Keppeler KS-V":28,"Bora JNG-90":26,"CZ 700 M1":26,"Tikka T3 Tactical":24,"Noreen ULR .338":20,"Steyr IWS-2007":20,"Savage 10FP":18,"M-24 Light":20,"Falcon":16,"SSG 3000 Black":18,"B-94":15,"SSG 2000":16,"СВД":16,"M-76":16,"SSG 550":14,"PSG-1":15,"Remington 700 VTR":14,"Mauser M-86":12,"Винтовка M40":12,"CZ 527 Varmint":10,"Vapensmia 149-F1":8,"L96 A1":8,"Снайперская винтовка":4,"R10 HG":20,"EMP-IRS":10,"Mk-7 Frag Grenade":12,"M34 Ph":8,"M14 Thermite":8,"Mk-6 Frag Grenade":10,"HG-84":12,"HG-78":10,"M67":8,"EMP-S":10,"L83 A1 HG":20,"Frag Grenade MK-3":6,"EMP-IR":10,"РГН":8,"M84":16,"РГД-2М":10,"MDN":5,"РКГ-3":6,"ОР-1":10,"РГД-2":10,"Граната F-1":3,"РГД-5":5,"EMP-A":20,"Mk6 Breacher":34,"M32 MGL":28,"GRG-72":29,"MM-1 40x46mm":24,"РГ-6 «Гном»":24,"HK GMG":17,"GL-06 40mm":8,"ГМ-94":8,"АГС-30":16,"РПГ-16 \"Гром\"":10,"РПГ-У":14,"GRG-48":10,"Гранатомёт":8,"ПТРК \"Корнет\"":12,"РПГ":5,"Caiman 12x76":34,"Mastiff Mk III":32,"Phantom 812":28,"SRM 1216":26,"FN SLP":24,"VersaMax Tactical":22,"GL1-S":26,"Карабин R8":22,"Liberator mk3":16,"PUBGL":16,"Benelli M4":12,"HAWK 97":2,"Neostead":6,"Рысь":4,"Сайга":10,"Страйкер":2,"Jackhammer":1,"ТОЗ-194":7,"M-37":4,"Nova Tactical":3,"Tailwind .277":36,"MRX-81":34,"Spear SR-7":32,"Beretta ARX-200":30,"CZ-805":28,"Enfield SA-80":26,"HK MR762":21,"GL1":26,"S2 Tiger":24,"Vektor R4":22,"HK 417":20,"Bushmaster M17s":18,"Bofors AK-5":16,"FN SCAR Mk.16":15,"Винтовка FS2000":14,"M-82 Valmet":13,"FN-FAL":12,"CIS SR-88":12,"G3-AA":10,"FARA 83":12,"Винтовка G3":10,"CZ SA Vz.58":12,"M14":10,"STG-44":8,"SIG-550":10,"TRW LMR":8,"XM8":6,"SG 541":6,"HK-53":4,"Enfield L1A1":4,"АК-74":2,"M-16":2,"АК-47":2,"Obsidian 10G":38,"Haymaker 10/70":36,"Bushrunner R15":34,"UTAS XTR-12":32,"Origin-12S":30,"FABARM Tactical":28,"M6-S":28,"UTAS UTS-15":26,"USAS-15":22,"XGL-40s":22,"USAS-12":14,"Вепрь-12":12,"Mossberg 590":12,"Hornet Mk II":41,"SMG Wildcat .45":39,"ПП Кобальт":38,"SMG Rattler 40R":36,"SIG MPX-K":32,"B&T APC-9":30,"Uzi Pro":28,"PM-06":26,"TDI Kriss V2":22,"HK MP-7":15,"P-90":12,"Kinetics CPW":10,"Scorpion":12,"Beretta M12":10,"MP-5":4,"Riptide 9x19":36,"Skink CQB":34,"SMG K-9":34,"SMG Asmita 9x19":32,"PMX 9x19":30,"Gilboa A.P.R.":28,"FMG-9":26,"Beretta MX4":24,"Scorpion EVO":22,"Colt m636":20,"ПП-19 Бизон":14,"Agram 2000":12,"Steyr Mpi 81":10,"S.A.F":7,"ПП Вихрь":10,"FMK-3":10,"Colt 633":8,"Ingram M6":8,"Suomi M-1931":8,"ПП Каштан":8,"M-4 Спектр":4,"GG-95":3,"LF-57":1,"Outrider SPR":42,"AR-62 Vanguard":40,"Blackarms A8":38,"Bushmaster ACR":36,"SIG MCX":34,"Barrett REC7":32,"Thales F90 Launcher":30,"Thales F90":30,"M6":28,"SC-2010 HPMWS":32,"Galil ACE":28,"ГП-34":24,"SG-552 SWAT":26,"HK G41":24,"HK G36":22,"AK-103":20,"Steyr A3":20,"ТКБ-517":18,"XGL-40":22,"XCR 5.56":17,"АБ-762 Тайга":16,"KA-90":15,"Гроза-1":14,"HK416":14,"FN FNC":13,"Винтовка F2000":12,"АН-94":10,"OICW 5.56":6,"Винтовка G-11":4,"Mk-8 Black Dust":16,"M3":8,"РГО-1":6,"ОР-1Т":10,"Barrett M468":29,"SOAR":28,"M203":20,"APS 95":16,"Beretta ARX-160":12,"SAR-5.56":12,"Steyr AUG":7,"Schmeisser MKb42":2,"Savage 100FP":22,"FR-F2":18,"OM50 Nemesis":16,"Police Rifle":14,"S9 SMG .45":32,"ПП Кедр":16,"Walther MPL":10,"MAS-38":4,"XK-12 7.62":28,"UBL-37":20,"XM-312":16,"VZ-59 Heavy Gun":12,"Type 67 HMG":7,"AR70/84 \"Beretta\"":6,"Lewis MG":2,"Nova Shredder NS-90":29,"SPAS 15":18,"XM-26 LSS":20,"Remington 870":2,"M202 FLASH":20,"Балкан 40мм":20,"PAW-20":12,"Пейнтбольный маркер":2,"Пулемет RMG.50":32,"LWMMG .338":26,"Ultimax HMG":22,"ПКМС 7,62":16,"АА-52 Attaque":11,"РПК":10,"ПК 7,62":6,"DSR-1":38,"Armalite AR-10":28,"Parker-Hale M-85":26,"Barrett M107":20,"Tactical M-600":20,"M-9 Enforcer":34,"MTAR-21":24,"ПП-90М1":13,"Vortex SG-12":35,"Kel-Tec KSG":18,"MAG-7":7,"Mk 47 Striker":27};
  // государственное оружие (продаётся за $, не за EUN) и гос. пистолеты — по магазинам, 23.12.2026
  const GOV = new Set(["AAT m.52","AMR-2","APS 95","AR70/84 \"Beretta\"","Agram 2000","B-94","BAR M22","Barrett M468","Benelli M4","Beretta ARX-160","Beretta ARX-200","Beretta MX4","Bofors AK-5","Bor 7.62","Bora JNG-90","Bushmaster M17s","CIS SR-88","CZ 527 Varmint","CZ 700 M1","CZ SA Vz.58","CZ-805","Caiman 12x76","Calico M960","Colt 633","Colt m636","EMP-A","EMP-IR","EMP-IRS","EMP-S","Enfield L1A1","Enfield SA-80","F&D Defence .308","FARA 83","FMG-9","FMK-3","FN SCAR Mk.16","FN SLP","FN-FAL","FN-Minimi","FR-F2","Falcon","Frag Grenade MK-3","G3-AA","GG-95","GL-06 40mm","GL1","GL1-S","GRG-48","GRG-72","Gepard M3","Gilboa A.P.R.","HAWK 97","HG-78","HG-84","HK 417","HK GMG","HK MG-36","HK MR762","HK-53","HMG-70 Brimstone","Ingram M6","Jackhammer","Keppeler KS-V","L83 A1 HG","L96 A1","LF-57","LSW L-86","Lewis MG","Liberator mk3","M-16","M-24 Light","M-37","M-4 Спектр","M-60","M-61 Volcano","M-76","M-82 Valmet","M14","M14 Thermite","M16A2 Heavy Gun","M202 FLASH","M203","M249 SAW","M3","M34 Ph","M67","M84","MAS-38","MDN","MG-45 Sturm","MG-95 ONYX","MM-1 40x46mm","MRX-81","Mastiff Mk III","Mauser M-86","Mk-6 Frag Grenade","Mk-7 Frag Grenade","Mk-8 Black Dust","Neostead","Noreen ULR .338","Nova Shredder NS-90","Nova Tactical","OM50 Nemesis","PAW-20","PGM Ultima Ratio","PMX 9x19","PSG-1","PUBGL","Phantom 812","Police Rifle","R10 HG","Remington 700 VTR","Remington 870","Remington R11","Riptide 9x19","Rising Sun T62","S.A.F","S2 Tiger","S9 SMG .45","SAR-5.56","SAW Airsoft MG","SG 541","SIG MG 710","SIG-550","SMG Asmita 9x19","SMG K-9","SOAR","SPAS 12","SPAS 15","SR-100","SRM 1216","SSG 2000","SSG 3000 Black","SSG 550","STG-44","Savage 100FP","Savage 10FP","Schmeisser MKb42","Scorpion EVO","Skink CQB","Spear SR-7","Steamroller STR .50","Steyr AUG","Steyr IWS-2007","Steyr Mpi 81","Suomi M-1931","TRW LMR","Tailwind .277","Talon .300","Tikka T3 Tactical","Type 67 HMG","Type 95 MG","UBL-37","UMP","VZ-59 Heavy Gun","Vapensmia 149-F1","Vektor R4","Vektor SS-77","VersaMax Tactical","Vickers MG Light","Walther MPL","Wildfire B12","Winchester 1200","XK-12 7.62","XM 806","XM-26 LSS","XM-312","XM8","Zastava M87","mk48 Venom","АRM \"Галил\"","АГС-30","АК-47","АК-74","АКС","Балкан 40мм","Брен L4","Винтовка FS2000","Винтовка G3","Винтовка M40","ГМ-94","Граната F-1","Гранатомёт","Динамит","Дробовик Hunter","КОРД-6П50","Карабин R8","Картофелемёт #2","НСВ","ОР-1","ОР-1Т","ПП Вихрь","ПП Каштан","ПП Кедр","ПП Узи","ПП-19 Бизон","ПТРК \"Корнет\"","Пейнтбольный маркер","Печенег","Пулемёт ARS-4","Пулемёт FN MAG","Пулемёт HK MG-4","Пулемёт MG-3","Пулемёт ZB 53","РГ-6 «Гном»","РГД-2","РГД-2М","РГД-5","РГН","РГО-1","РКГ-3","РПГ","РПГ-16 \"Гром\"","РПГ-У","Рогатка","Рысь","СВ-18 \"Дозор\"","СВД","Сайга","Снайперская винтовка","Страйкер","ТОЗ-194","Удочка","Форт-401"].map((x) => x.toLowerCase()));
  const PISTOL = new Set(["Desert Eagle .50","Пистолет ТТ","Ruger BeerCat 22lr","Пистолет Макарова","S&W Magnum"].map((x) => x.toLowerCase()));
  const MOD = {"LB":2,"BP":2,"DD":1,"LY":2,"FG":2,"HO":2,"JL":2,"BD":1,"SBD":2};
  const KEY = 'gw_wrange';
  const norm = (x) => (x || '').replace(/ё/g, 'е').replace(/\s*\[\d+\/\d+\]\s*$/, '').replace(/\s+/g, ' ').trim();
  let baseKeyMap = null, typeByMap = null;                // строятся при первом обращении: нужны не на каждой странице
  const baseKey = () => { if (!baseKeyMap) { baseKeyMap = {}; Object.keys(BASE).forEach((k) => { baseKeyMap[norm(k).toLowerCase()] = BASE[k]; }); } return baseKeyMap; };
  const bare = (name) => norm(name).replace(/\s*\[[^\]]*\]/g, '').trim().toLowerCase();
  const kind = (name) => (PISTOL.has(bare(name)) ? 'pistol' : GOV.has(bare(name)) ? 'gov' : '');
  // Тип оружия по названию (как в skill_combat_*): таблица BASE идёт группами, здесь — с какого названия начинается группа.
  // У ПР-23 тип в букве: А, С, П.
  const GROUP = { 'Basilisk-7': 'heavy', 'S&W Magnum': 'pistols', 'Parallax LRS': 'snipe', 'HMG-70 Brimstone': 'heavy', 'Talon .300': 'snipe', 'R10 HG': '', 'Mk6 Breacher': 'explosives',
    'Caiman 12x76': 'sgun', 'Tailwind .277': 'auto', 'Obsidian 10G': 'sgun', 'Hornet Mk II': 'pistols', 'Outrider SPR': 'auto', 'Mk-8 Black Dust': '' };
  const typeBy = () => {
    if (typeByMap) return typeByMap;
    typeByMap = { 'акс': 'auto' };
    let grp = '';
    for (const k of Object.keys(BASE)) { if (k in GROUP) grp = GROUP[k]; typeByMap[norm(k).toLowerCase()] = grp; }
    return typeByMap;
  };
  const type = (name) => (PISTOL.has(bare(name)) ? 'pistols' : { 'А': 'auto', 'С': 'snipe', 'П': 'heavy' }[(/^ПР-23\s*\[([АСП])\d/.exec(norm(name)) || [])[1]] || typeBy()[bare(name)] || '');
  // Подарочная ПР-23: дальность — число в названии («ПР-23 [А42+]» → 42)
  const gift = (n) => +(/^ПР-23\s*\[\D*(\d{2})/.exec(n) || [])[1] || 0;
  function calc(name) {                               // «AR-62 Vanguard [LY][D+D]» → 40 + 2 + 2
    const n = norm(name);
    if (gift(n)) return gift(n);
    const b = baseKey()[n.replace(/\s*\[[^\]]*\]/g, '').trim().toLowerCase()];
    if (!b) return 0;
    let r = b;
    for (const m of n.matchAll(/\[([^\]]+)\]/g)) {
      if (m[1].includes('+')) r += (m[1].match(/D/g) || []).length;
      else r += MOD[m[1]] || 0;
    }
    return r;
  }
  let s = null;
  try { s = JSON.parse(localStorage.getItem(KEY)); } catch (e) {}
  s = s && typeof s === 'object' ? s : {};
  s.exact = s.exact || {};
  s.mine = s.mine || {};                               // ссылка на страницу своего оружия → его название
  const before = JSON.stringify(s);
  const path = location.pathname;
  const setCur = (names) => { names = [...new Set(names.map(norm).filter(Boolean))]; if (names.length) s.cur = names; };
  const linkKey = (href) => { const q = (href || '').split('?')[1]; return q ? q.replace(/&+$/, '') : ''; };
  const remember = (a, name) => {
    const k = a && linkKey(a.getAttribute('href')), n = norm(name);
    if (!k || !n) return;
    // другой экземпляр с тем же названием (сменил Квантатор) — старое точное число больше не годится
    for (const o in s.mine) if (s.mine[o] === n && o !== k) { delete s.mine[o]; delete s.exact[n]; }
    s.mine[k] = n;
  };

  if (GW_SETTINGS.dynCenter) {
    // 1) что в руках
    const hw = document.getElementById('header_hands_weapon');
    const ha = hw && hw.querySelector('a, b');
    if (ha) setCur([ha.textContent]);
    if (path === '/items.php' && (document.getElementById('slot_right_hand') || document.getElementById('slot_left_hand'))) {
      const slots = ['slot_right_hand', 'slot_left_hand'].map((id) => document.getElementById(id))
        .filter((el) => el && el.getAttribute('data-empty') !== 'yes');
      const names = slots.map((el) => el.getAttribute('data-content') || el.textContent);
      slots.forEach((el, i) => remember(el.closest('tr') && el.closest('tr').querySelector('a[href*="item.php?"]'), names[i]));
      if (names.length) setCur(names); else s.cur = [];
    }
    if (path === '/info.php' && GW_ME.id && (location.search.match(/[?&]id=(\d+)/) || [])[1] === String(GW_ME.id)) {
      const names = [];
      const re = /(Правая|Левая) рука[^<:]*:\s*<b>\s*<a href=["']?(\/item\.php\?[^"' >]*)[^>]*>([^<]*)/g;
      let m;
      while ((m = re.exec(document.body.innerHTML))) {
        names.push(m[3]);
        remember({ getAttribute: () => m[2].replace(/&amp;/g, '&') }, m[3]);
      }
      if (names.length) setCur(names);
    }
    // 2) точная дальность со страницы предмета
    if (path === '/item.php') {
      const own = s.mine[linkKey(location.search)];       // только своё оружие
      const m = /Дальность стрельбы:\s*(\d+)/.exec(document.body.textContent);
      if (own && m) s.exact[own] = +m[1];
    }
    const mk = Object.keys(s.mine);
    if (mk.length > 30) mk.slice(0, mk.length - 30).forEach((k) => delete s.mine[k]);
    const ks = Object.keys(s.exact);
    if (ks.length > 200) ks.slice(0, ks.length - 200).forEach((k) => delete s.exact[k]);
    if (JSON.stringify(s) !== before) { try { gwSet(KEY, JSON.stringify(s)); } catch (e) {} }
  }

  return {
    calc, kind, type, names: Object.keys(BASE).concat('АКС'), MOD,
    known: (name) => !!gift(norm(name)) || bare(name) in baseKey(),
    // { r: дальность (меньшая из рук), names, missing: [оружие без известной дальности] }
    get() {
      const names = s.cur || [];
      const rs = names.map((n) => s.exact[n] || calc(n));
      const missing = names.filter((n, i) => !rs[i]);
      const known = rs.filter(Boolean);
      return { r: known.length ? Math.min(...known) : 0, names, missing, kinds: names.map(kind) };
    },
  };
});

// ======================================================================
// 26а. Состав для замен (режим координатора): кто с каким оружием может войти
// ======================================================================
// Список вставляют в настройках, строка на бойца: «ник оружие1, оружие2». Оружие — название или его часть
// (Outrider, Mk6 [SBD], ПР-23 А44), тип с дальностью (автомат 43) или просто дальность (36). 0 — войти, чтобы сдвинуть центр.
// Хранится в localStorage gw_coord_roster. В обычный перенос настроек не попадает: там секреты синдиката.
var GW_ROSTER = gwPart('Состав для замен', function () {
  'use strict';
  const KEY = 'gw_coord_roster';
  const norm = (x) => String(x || '').replace(/[\u00a0\s]+/g, ' ').trim();
  const nkey = (x) => norm(x).replace(/\s*\[NPC\]$/i, '').replace(/ё/g, 'е').toLowerCase();
  // Похожие русские и латинские буквы считаем одинаковыми, пробелы, дефисы и кавычки не важны
  const LAT = { а: 'a', в: 'b', е: 'e', ё: 'e', к: 'k', м: 'm', н: 'h', о: 'o', р: 'p', с: 'c', т: 't', х: 'x', у: 'y' };
  const flat = (x) => x.toLowerCase().replace(/[^a-zа-яё0-9]/g, '').replace(/[авеёкмнорстху]/g, (c) => LAT[c]);
  const GREN = /^(EMP-|ОР-|HG-|РГ[ДН]|РКГ|MDN|M67$|M84$|M34 Ph|M14 Thermite|Frag |Mk-\d Frag|Граната)| HG$/;
  // Русская запись английского названия: «арк-50», «обсидиан», «ар-62» — сравниваем по звучанию
  const SND = { а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e', з: 's', и: 'i', й: 'i', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'h', c: 'k', z: 's', x: 'ks', w: 'v', y: 'i' };
  const sound = (x) => x.toLowerCase().replace(/[^a-zа-яё0-9]/g, '').replace(/[а-яёczxwy]/g, (c) => SND[c] || c);
  const SLANG = [[/^аут(райдер)?$/i, 'Outrider'], [/^(рэт|рет|рат)т?лер$/i, 'Rattler'], [/^вайлдк[эе]т$/i, 'Wildcat'], [/^бри[дт]?чер$/i, 'Breacher'], [/^вангард$/i, 'Vanguard']];
  let index = null;
  const names = () => index || (index = GW_WRANGE.names.filter((n) => !GREN.test(n)).map((n) => {
    const w = n.split(/[\s-]+/);
    return { n, full: flat(n), tails: w.map((_, i) => flat(w.slice(i).join(' '))), words: w.map(flat), snd: w.map((_, i) => sound(w.slice(i).join(' '))) };
  }));
  function find(q) {                                      // часть названия → [подходящие названия]
    for (const [re, n] of SLANG) if (re.test(q)) q = n;
    const f = flat(q), all = names();
    if (f.length < 2 || !/^[a-zа-яё0-9]/i.test(q)) return [];
    let hit = all.filter((x) => x.full === f);
    if (!hit.length) hit = all.filter((x) => x.words.includes(f));
    if (!hit.length && f.length > 2) hit = all.filter((x) => x.full.startsWith(f));
    if (!hit.length && f.length > 2) hit = all.filter((x) => x.tails.some((t) => t.startsWith(f)));
    if (!hit.length && f.length > 3 && /[а-яё]/i.test(q)) { const z = sound(q); hit = all.filter((x) => x.snd.some((t) => t.startsWith(z))); }
    return hit.map((x) => x.n);
  }
  const TYPES = [[/^(грен|гранат)/i, 'explosives', 'гранатомёт'], [/^(авто?|автомат\S*)$/i, 'auto', 'автомат'], [/^(сна?йп|снипа?|снайп)\S*$/i, 'snipe', 'снайперка'],
    [/^(пул[её]м|пулик)\S*$/i, 'heavy', 'пулемёт'], [/^дроб\S*$/i, 'sgun', 'дробовик'], [/^(пп|пист\S*)$/i, 'pistols', 'ПП']];
  const TWO = /^(HK|SIG|Beretta|FN|Barrett?|CZ|Steyr|Remington|Savage|Thales|Colt|MG|M|ПК)$/i;
  function short(n) {                                     // «Outrider SPR [FS]» → «Outrider»
    const g = /^ПР-23\s*\[(\D)(\d+)/.exec(n);
    if (g) return 'ПР-23 ' + g[1] + g[2];
    const w = n.replace(/\s*\[[^\]]*\]/g, '').replace(/^(SMG|ПП|Пулем[её]т|Винтовка|Карабин)\s+(?=\S)/, '').split(' ');
    return w.slice(0, TWO.test(w[0]) ? 2 : 1).join(' ');
  }
  // Одно оружие → { n, s: коротко, r: дальность, t: тип } или { err }. loose — незнакомое название с дальностью тоже годится
  // «Кобальт + HAWK» — разное в двух руках: встаёт по меньшей дальности (r), достаёт по большей (far)
  function pair(l) {
    const r = Math.min(...l.map((g) => g.r)), far = Math.max(...l.map((g) => g.r)), same = l.every((g) => g.n === l[0].n);
    const g = { n: same ? l[0].n : l.map((x) => x.n).join(' + '), s: same ? l[0].s : l.map((x) => x.s).join('+'), r, t: (l.find((x) => x.t && x.t !== 'pistols') || l[0]).t };
    if (far > r) g.far = far;
    return g;
  }
  function gun(text, loose) {
    let q = norm(text);
    if (/\s\+\s/.test(q)) { const l = q.split(/\s\+\s/).map((x) => gun(x, loose)); return l.find((g) => g.err) || pair(l); }
    if (/^0$|^без оружия$/i.test(q)) return { n: 'дальность 0', s: '0', r: 0, t: '' };
    if (/^\d{1,2}$/.test(q)) return { n: 'дальность ' + (+q), s: '', r: +q, t: '' };
    const pr = /^пр[\s-]*23\s*\[?\s*([асспacp])\s*(\d{2})\s*\+?\s*\]?$/i.exec(q);
    if (pr) { const n = 'ПР-23 [' + ({ a: 'А', c: 'С', p: 'П' }[pr[1].toLowerCase()] || pr[1].toUpperCase()) + pr[2] + '+]'; return { n, s: short(n), r: +pr[2], t: GW_WRANGE.type(n) }; }
    const mods = [];
    q = norm(q.replace(/\[([^\]]*)\]/g, (_, m) => { mods.push(norm(m).toUpperCase()); return ' '; }));
    for (let m; (m = /^(.+?)\s([a-z]{0,4}\+[a-z]{0,4}|[a-z]{2,3})$/i.exec(q)) && (m[2].includes('+') || m[2].toUpperCase() in GW_WRANGE.MOD);) { mods.unshift(m[2].toUpperCase()); q = m[1]; }
    let r = null, hit = find(q);
    const num = /^(.+?)\s(\d{1,2})$/.exec(q);
    if (!hit.length && num) { r = +num[2]; q = num[1]; hit = find(q); }
    for (const [re, t, n] of TYPES) if (re.test(q)) return r === null ? { err: '«' + norm(text) + '»: допиши дальность' } : { n: n + ' ' + r, s: n, r, t };
    if (hit.length > 1) {
      if (r === null) return { err: '«' + norm(text) + '»: подходит несколько (' + hit.slice(0, 3).join(', ') + (hit.length > 3 ? '…' : '') + ')' };
      return { n: q + ' ' + r, s: q, r, t: '' };
    }
    if (!hit.length) return loose && r !== null ? { n: q + ' ' + r, s: q, r, t: '' } : { err: 'не знаю оружие «' + norm(text) + '»' };
    const n = hit[0] + (mods.length ? ' ' + mods.map((m) => '[' + m + ']').join('') : '');
    if (r === null) r = GW_WRANGE.calc(n);
    return r || GW_WRANGE.known(n) ? { n, s: short(n), r, t: GW_WRANGE.type(n) } : { err: '«' + norm(text) + '»: допиши дальность' };
  }
  const list = (x) => x.split(/[,;\t]/).map(norm).filter(Boolean);
  function split(line) {                                  // строка → [ник, [оружие…]]
    for (const re of [/\t+/, /\s*:\s*/, /\s+[-–—]\s+/, /\s*=\s*/]) {
      const m = re.exec(line);
      if (!m || !norm(line.slice(0, m.index))) continue;
      const g = list(line.slice(m.index + m[0].length));
      if (g.length && g.some((x) => !gun(x, true).err)) return [norm(line.slice(0, m.index)), g];
    }
    const g = list(line), w = (g[0] || '').split(' ');
    for (const ok of [(x) => !gun(x).err, (x) => /допиши|несколько/.test(gun(x).err || '')])
      for (let i = 1; i < w.length; i++) if (ok(w.slice(i).join(' '))) return [w.slice(0, i).join(' '), [w.slice(i).join(' ')].concat(g.slice(1))];
    if (w.length > 2 && /^\d{1,2}$/.test(w[w.length - 1])) return [w.slice(0, -2).join(' '), [w.slice(-2).join(' ')].concat(g.slice(1))];
    if (w.length > 1) return [w.slice(0, -1).join(' '), [w[w.length - 1]].concat(g.slice(1))];
    return [g[0], g.slice(1)];
  }
  function parse(text) {                                  // → { by: {ник: {name, v: [варианты]}}, bad: [непонятое] }
    const by = Object.create(null), bad = [];
    String(text || '').split(/\r?\n/).forEach((raw, i) => {
      if (!norm(raw)) return;
      const [name, guns] = split(raw.trim());
      const v = [];
      if (!guns.length) bad.push('строка ' + (i + 1) + ': у «' + name + '» нет оружия');
      for (const x of guns) { const g = gun(x, true); if (g.err) bad.push('строка ' + (i + 1) + ': ' + g.err); else v.push(g); }
      if (!v.length) return;
      const o = by[nkey(name)] || (by[nkey(name)] = { name, v: [] });
      for (const g of v) if (!o.v.some((x) => x.n === g.n && x.r === g.r)) o.v.push(g);
    });
    return { by, bad };
  }
  const text = () => { try { return localStorage.getItem(KEY) || ''; } catch (e) { return ''; } };
  let was = null, got = null;
  const get = () => { const t = text(); if (t !== was) { was = t; got = parse(t); } return got; };
  // Что в руках сейчас: читаем со страницы персонажа, которую открыл сам координатор. gw_coord_seen: {id: {t, g: [оружие], b: граната}}
  const SEEN = 'gw_coord_seen';
  const seenAll = () => {
    let all = {};
    try { all = gwObj(JSON.parse(localStorage.getItem(SEEN))); } catch (e) {}
    for (const k of Object.keys(all)) {
      const x = all[k];
      if (!/^\d+$/.test(k) || !x || !gwNum(x.t) || !Array.isArray(x.g) || x.g.some((n) => typeof n !== 'string') || typeof x.b !== 'string') delete all[k];
    }
    return all;
  };
  const pid = location.pathname === '/info.php' && (/[?&]id=(\d+)/.exec(location.search) || [])[1];
  if (GW_SETTINGS.dcCoord && pid && /Вооружение/.test(document.body.textContent)) {
    const g = [], re = /(?:Правая|Левая) рука(?:(?!<br|<\/tr|рука)[\s\S]){0,200}?<a [^>]*item\.php[^>]*>([^<]*)/g, html = document.body.innerHTML;
    for (let m; (m = re.exec(html));) g.push(norm(gwFrag(m[1]).textContent));
    const b = [...document.querySelectorAll('a[href*="item.php"]')].map((a) => norm(a.textContent)).find((n) => GREN.test(n)) || '';
    const all = seenAll();
    for (const k in all) if (Date.now() - all[k].t > 86400000) delete all[k];
    all[pid] = { t: Date.now(), g, b };
    try { gwSet(SEEN, JSON.stringify(all)); } catch (e) {}
  }
  return {
    KEY, SEEN, parse, text, get,
    // { t: когда открывали, g: названия, b: граната, v: вариант для очереди замен или null }
    seen: (id) => {
      const x = seenAll()[id];
      if (!x) return null;
      const l = x.g.map((n) => ({ n, s: short(n), r: GW_WRANGE.calc(n), t: GW_WRANGE.type(n) }));
      return { t: x.t, g: x.g, b: x.b, v: l.length && l.every((z) => z.r) ? pair(l) : l.length ? null : { n: 'без оружия', s: '0', r: 0, t: '' } };
    },
    of: (name) => (get().by[nkey(name)] || { v: [] }).v,
    set: (t) => { try { if (norm(t)) gwSet(KEY, t); else localStorage.removeItem(KEY); } catch (e) {} window.dispatchEvent(new Event('gw-roster')); },
  };
}) || { KEY: 'gw_coord_roster', SEEN: 'gw_coord_seen', parse: () => ({ by: {}, bad: [] }), text: () => '', get: () => ({ by: {}, bad: [] }), of: () => [], seen: () => null, set() {} };   // запасное, если часть сломалась

// ======================================================================
// 27. Бой: бойцы на странице (общий разбор) и подсветка ярости
// ======================================================================
// GW_BT читает карточки бойцов своего боя (b.php) и наблюдения (warlog.php), ПК и мобильных.
var GW_BT = gwPart('Разбор боя', function () {
  'use strict';
  const FIGHT = /^\/b0\/b\.php/.test(location.pathname), WATCH = /^\/warlog\.php/.test(location.pathname);
  const HEAD = 'a[id^="userheader"]';
  const norm = (t) => (t || '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
  const GREN = /^(EMP-|ОР-|HG-|РГ|РКГ|MDN|M67$|M34 Ph|M14 Thermite|Frag |Mk-\d Frag|Граната)| HG$/;
  const first = (...ids) => ids.map((x) => document.getElementById(x)).find((el) => el && el.querySelector(HEAD)) || null;

  function column(title) {                              // ПК, свой бой: колонка под заголовком «Друзья» / «Враги»
    for (const b of document.querySelectorAll('td b')) {
      if (norm(b.textContent) !== title) continue;
      const td = b.closest('td'), next = td.parentNode.nextElementSibling;
      const col = next && next.cells && next.cells[td.cellIndex];
      if (col && col.querySelector(HEAD)) return col;
    }
    return null;
  }
  const boxes = () => (FIGHT
    ? [first('friends_list_div') || column('Друзья'), first('enemies_list_div') || column('Враги')]
    : [first('left_list_div', 'left_users_block0'), first('right_list_div', 'right_users_block0')]);
  function cardOf(a, box) {                             // самый большой блок, где этот боец один
    let el = a;
    while (el.parentNode !== box && el.parentNode !== document.body && el.parentNode.querySelectorAll(HEAD).length === 1) el = el.parentNode;
    return el;
  }
  const cards = (box) => (box ? [...box.querySelectorAll(HEAD)].map((a) => [a, cardOf(a, box)]) : []);

  function read(a, el) {
    const bic = [...el.querySelectorAll('img[src*="battleicons/"]')].map((img) => [img.getAttribute('src'), img]);   // один проход по карточке
    const val = (icon) => {
      const hit = bic.find((x) => x[0].includes('battleicons/' + icon + '.svg')), td = hit && hit[1].closest('td');
      return td && td.nextElementSibling ? norm(td.nextElementSibling.textContent) : '';
    };
    const hp = /HP:\s*(\d+)\s*\/\s*(\d+)/.exec(norm(el.textContent)) || [];
    const ps = /([–—−-])?\s*(\d+)/.exec(val('distance'));
    const arm = ['head', 'body', 'legs'].map((x) => +(/\+\s*(\d+)%/.exec(val('armour_' + x)) || [])[1]).filter((x) => x >= 0);
    const tag = el.querySelector('.battletags');
    const dmg = /^([\d,]+)(?:\+([\d,]+))?/.exec(val('skull').replace(/\s/g, '')) || [];
    let gren = '';
    const guns = [];
    for (const x of el.querySelectorAll('a[href*="item.php"]')) {
      const n = norm(x.textContent), tr = x.closest('tr');
      if (GREN.test(n) || (tr && el.contains(tr) && tr.querySelector('img[src*="skill_combat_grenade"]'))) gren = gren || n;
      else if (GW_WRANGE.known(n)) guns.push({ n, r: GW_WRANGE.calc(n) });
    }
    // Мобильная карточка: иконка в строке каждого оружия; если в руках разное, пистолет или ПП — второстепенный.
    // На ПК иконка в карточке — это прокачанный навык, поэтому там тип уточняем по фигурке на схеме (figures).
    const icons = [...el.querySelectorAll('img[src*="skill_combat_"]')].filter((i) => !/grenade/.test(i.getAttribute('src')) && !/владения/.test(i.getAttribute('title') || ''));
    const typeOf = (l) => l.map((i) => (/skill_combat_(\w+)/.exec(i.getAttribute('src')) || [])[1] || '').filter(Boolean);
    const held = typeOf(icons.filter((i) => { const tr = i.closest('tr'); return tr && tr.querySelectorAll('a[href*="item.php"]').length === 1; }));
    const hands = held.length ? held : guns.map((g) => GW_WRANGE.type(g.n)).filter(Boolean);
    const type = hands.find((t) => t !== 'pistols') || hands[0] || typeOf(icons)[0] || '';
    const rs = guns.map((g) => g.r);
    return {
      id: a.id.replace('userheader', ''), name: norm((a.querySelector('b') || a).textContent), a, el,
      num: tag ? parseInt(tag.textContent, 10) || 0 : 0,
      hp: +hp[1] || 0, max: +hp[2] || 0,
      pos: ps ? (ps[1] ? -ps[2] : +ps[2]) : null,
      vis: +(/\d+/.exec(val('glasses')) || [0])[0], bonus: +(/-?\d+/.exec(val('bullet')) || [0])[0],
      arm: arm.length ? Math.round(arm.reduce((x, y) => x + y, 0) / arm.length) : 0,
      dmg: +(dmg[1] || '0').replace(/,/g, ''), last: +(dmg[2] || '0').replace(/,/g, ''),
      gren, guns, type,
      reach: rs.length ? Math.max(...rs) : null,         // докуда достаёт
      enter: rs.length ? Math.min(...rs) : null,         // от какой дальности встаёт при входе
    };
  }
  // [наши или левые, враги или правые]; red / blue — по местам на поле (красные слева)
  // В своём бою «Расстояние» считается от тебя, враги всегда с плюсом. Если твоя команда на схеме справа,
  // поле перевёрнуто — меняем знак, чтобы красные были слева, как в наблюдении.
  function teams() {
    const t = boxes().map((box) => { const seen = {}; return cards(box).map(([a, el]) => read(a, el)).filter((f) => !seen[f.id] && (seen[f.id] = 1)); });
    const fig = figures();
    for (const f of t[0].concat(t[1])) if (fig[f.name]) f.type = fig[f.name];
    if (FIGHT) {
      const m = mapRows(), col = {};
      if (m) [...m.body.cells].forEach((td, j) => td.querySelectorAll('img[title]').forEach((i) => { col[norm(i.getAttribute('title'))] = j; }));
      const mid = (l) => { const x = l.map((f) => col[f.name]).filter((v) => v !== undefined); return x.length ? x.reduce((a, b) => a + b, 0) / x.length : null; };
      const a = mid(t[0]), b = mid(t[1]);
      t.flip = a !== null && b !== null && a > b;
      if (t.flip) for (const f of t[0].concat(t[1])) if (f.pos) f.pos = -f.pos;
    }
    return t;
  }
  // Под фигуркой бойца на схеме нарисовано оружие, которое у него в руках: { ник: тип }
  function figures() {
    const out = {};
    for (const i of document.querySelectorAll('div[data-comment="basic_tactical"] img[src*="light/skill_combat_"]')) {
      let e = i, who = [];
      while (e.parentNode && !(who = e.querySelectorAll('img[title]')).length) e = e.parentNode;
      if (who.length === 1) out[norm(who[0].getAttribute('title'))] = (/skill_combat_(\w+)/.exec(i.getAttribute('src')) || [])[1];
    }
    return out;
  }
  // Схема боя: строка с фигурками и нижняя строка с расстояниями до центра
  function mapRows() {
    const t = document.querySelector('div[data-comment="basic_tactical"] table'), rows = t ? [...t.rows] : [];
    const body = rows.find((r) => r.querySelector('img[title]')), bottom = rows.slice().reverse().find((r) => r.querySelector('img[src*="dc_point"]'));
    return body ? { body, bottom } : null;
  }
  function mapCenter(all) {
    const m = mapRows();
    if (!m || !m.bottom) return null;
    const cells = [...m.bottom.cells], di = cells.findIndex((td) => td.querySelector('img[src*="dc_point"]')), pos = {};
    all.forEach((f) => { if (f.pos !== null) pos[f.name] = f.pos; });
    for (let j = 0; j < m.body.cells.length; j++) {
      const img = j !== di && cells[j] && m.body.cells[j].querySelector('img[title]');
      const p = img ? pos[norm(img.getAttribute('title'))] : undefined, d = img ? parseInt(cells[j].textContent, 10) : NaN;
      if (p !== undefined && !isNaN(d)) return j < di ? p + d : p - d;
    }
    return null;
  }
  // Динамический центр: середина между ближайшими друг к другу бойцами; половинка — от нуля (0,5 → 1; −8,5 → −9).
  // В своём бою места отсчитываются от тебя, где настоящий ноль — неизвестно: куда уходит половинка, передают в up.
  function center(red, blue, up) {
    const p = (l) => l.map((f) => f.pos).filter((x) => x !== null);
    const r = p(red), b = p(blue);
    if (!r.length || !b.length) return null;
    const h = (Math.max(...r) + Math.min(...b)) / 2;
    return up === undefined ? (h < 0 ? -Math.ceil(-h) : Math.ceil(h)) : up ? Math.ceil(h) : Math.floor(h);
  }
  // Место входа: центр ± половина дальности, половинка — вправо (−5,5 → −5; 22,5 → 23). Сверено на 24 входах, 27.12.2026
  const spot = (c, side, r) => Math.floor(c + (side === 'red' ? -r : r) / 2 + 0.5);
  return { FIGHT, WATCH, norm, boxes, cards, read, teams, center, mapCenter, spot, figures };
});
gwPart('Разбор боя', function () {
  if (GW_BT.FIGHT || (GW_BT.WATCH && !/Бой окончен/.test(document.body.textContent))) gwSee('карточки бойцов в бою', GW_BT.boxes().some((x) => GW_BT.cards(x).length));
});

// Ярость: у бойца меньше половины HP — получает бонус к урону. Огонёк у ника, оранжевая полоса слева;
// в своём бою — ещё и в списке выбора цели, на схеме боя — огонёк над фигуркой.
gwPart('Бой: бойцы на странице и подсветка ярости', function () {
  'use strict';
  if (!GW_SETTINGS.rageMark || !(GW_BT.FIGHT || GW_BT.WATCH)) return;
  const css = document.createElement('style');
  css.textContent = '.gwrage{box-shadow:inset 4px 0 0 #ff8c00;background-image:linear-gradient(90deg,rgba(255,140,0,.28),rgba(255,140,0,0) 75%)!important}' +
    '.gwragef{margin-left:3px;font-size:9pt;cursor:default}.gwragem{position:absolute;right:-2px;top:-3px;font-size:7px;line-height:1}';
  document.head.appendChild(css);
  const TIP = 'Ярость: HP меньше половины, урон увеличен';
  const flame = (host, on, cls, before) => {
    const old = host && host.querySelector(':scope > .' + cls);
    if (!host || !!old === !!on) return;
    if (!on) { old.remove(); return; }
    const s = document.createElement('span');
    s.className = cls; s.title = TIP; s.textContent = '🔥';
    host.insertBefore(s, before || null);
  };
  function paint() {
    const rage = {}, names = {};
    for (const box of GW_BT.boxes()) for (const [a, el] of GW_BT.cards(box)) {
      const m = /HP:\s*(\d+)\s*\/\s*(\d+)/.exec(el.textContent);
      const on = !!m && +m[1] > 0 && +m[1] * 2 < +m[2];
      rage[a.id.replace('userheader', '')] = on;
      names[GW_BT.norm((a.querySelector('b') || a).textContent)] = on;
      if (el.classList.contains('gwrage') !== on) el.classList.toggle('gwrage', on);
      flame(a.parentNode, on, 'gwragef', a.nextSibling);
    }
    // мобильный «Участники» под логом — те же бойцы вторым списком
    for (const a of document.querySelectorAll('div[data-comment="pdacells"] a[id^="userheader"]')) flame(a.parentNode, rage[a.id.replace('userheader', '')], 'gwragef', a.nextSibling);
    for (const el of document.querySelectorAll('[id^="a_selector_"]')) flame(el.parentNode, rage[el.id.replace('a_selector_', '')], 'gwragef', el.nextSibling);
    for (const a of document.querySelectorAll('a[onclick*="sw=target2&tuid="]')) {      // меню цели NPC
      const on = !!rage[(/tuid=(\d+)/.exec(a.getAttribute('onclick')) || [])[1]], tr = a.closest('tr');
      if (tr && tr.classList.contains('gwrage') !== on) tr.classList.toggle('gwrage', on);
      flame(a.parentNode, on, 'gwragef', a.nextSibling);
    }
    for (const img of document.querySelectorAll('div[data-comment="basic_tactical"] img[title]')) {
      const k = GW_BT.norm(img.getAttribute('title'));
      if (k in names) flame(img.parentNode, names[k], 'gwragem');
    }
  }
  paint();
  gwOnDom(paint, 0);
});

// ======================================================================
// 4. Бой: в меню выбора цели своего NPC показываем расстояние от NPC до врага
//    и HP врага (текущее/максимальное). Кого NPC не достаёт, те бледные, рядом — скольких шагов не хватает.
//    Стоит после части 27: дальность оружия NPC берём из общего разбора карточек.
// ======================================================================
gwPart('Бой: в меню выбора цели своего NPC показываем расстояние от NPC до вра', function () {
  'use strict';
  if (!GW_SETTINGS.npcTargets) return;
  if (!/^\/(b0\/b\.php|warlog\.php)/.test(location.pathname)) return;

  // Карточка бойца: ближайший предок ссылки userheader, где есть «HP:», но нет других бойцов
  let cardCache = null; // на время одного прохода enhance(): карточку каждого бойца ищем один раз
  function cardsOf(uid) {
    if (cardCache && cardCache.has(uid)) return cardCache.get(uid);
    const out = [];
    for (const a of document.querySelectorAll('[id="userheader' + uid + '"]')) {
      let el = a.parentNode;
      while (el && el !== document.body) {
        if (el.querySelectorAll('[id^="userheader"]').length > 1) break;
        if (/HP:\s*\d/.test(el.innerHTML)) { out.push(el); break; }
        el = el.parentNode;
      }
    }
    if (cardCache) cardCache.set(uid, out);
    return out;
  }

  // HP бойцов берём из их карточек в списках команд: «HP: 1601/2042»
  function hpOf(uid) {
    for (const card of cardsOf(uid)) {
      const m = card.innerHTML.match(/HP:\s*(\d+)\s*\/\s*(\d+)/); // innerHTML: после числа идёт <br>
      if (m) return m[1] + '/' + m[2];
    }
    return '';
  }

  // Расстояние до бойца от тебя (иконка «Расстояние до персонажа»)
  function distOf(uid) {
    for (const card of cardsOf(uid)) {
      const img = card.querySelector('img[title="Расстояние до персонажа"]');
      const td = img && img.closest('td') && img.closest('td').nextElementSibling;
      if (!td) continue;
      const v = parseInt(td.textContent.replace(/[–—−]/g, '-').replace(/[^\d-]/g, ''), 10);
      if (!isNaN(v)) return v;
    }
    return NaN;
  }

  // Иконка типа оружия врага (автомат, снайперка, пулемёт…).
  // Сначала — из твоего меню выбора цели (там у каждой цели своя иконка),
  // иначе — из карточки бойца: первая иконка навыка, кроме гранаты и «уровня владения вашим оружием».
  function weaponIconOf(uid) {
    const sel = document.querySelector('#tr_selector_' + uid + ' img[src*="skill_combat_"]');
    if (sel) return sel.getAttribute('src');
    for (const card of cardsOf(uid)) {
      for (const img of card.querySelectorAll('img[src*="skill_combat_"]')) {
        const src = img.getAttribute('src');
        if (/grenade/.test(src) || /владения/.test(img.getAttribute('title') || '')) continue;
        return src;
      }
    }
    return '';
  }

  // Докуда достаёт NPC: наибольшая дальность того, что у него в руках; null — оружие не распознали
  function reachOf(uid) {
    for (const box of GW_BT.boxes()) for (const [a, el] of GW_BT.cards(box)) if (a.id === 'userheader' + uid) return GW_BT.read(a, el).reach;
    return null;
  }

  function enhance() {
    const links = document.querySelectorAll('a[onclick*="sw=target2&tuid="]:not([data-gw])');
    if (!links.length) return;
    cardCache = new Map();
    const reach = {};
    for (const link of links) {
      link.setAttribute('data-gw', '1');
      const on = link.getAttribute('onclick');
      const tuid = (on.match(/tuid=(\d+)/) || [])[1];
      const npc = (on.match(/npcuid=(\d+)/) || [])[1];
      if (!tuid || tuid === '0') continue;
      const tr = link.closest('tr');
      if (!tr) continue;

      // Игра кладёт расстояние NPC→цель в закомментированную ячейку: <!-- td>(33)</td -->
      let dist = '';
      for (const n of tr.childNodes) {
        if (n.nodeType === 8) {
          const m = n.data.match(/\((\d+)\)/);
          if (m) { dist = m[1]; break; }
        }
      }
      if (!dist && npc) { // запасной вариант: считаем по расстояниям от тебя
        const d = Math.abs(distOf(tuid) - distOf(npc));
        if (!isNaN(d)) dist = String(d);
      }

      if (npc && !(npc in reach)) reach[npc] = reachOf(npc);
      const lack = dist && reach[npc] ? +dist - reach[npc] : 0;   // выстрел раньше шага: считаем по нынешнему расстоянию

      const td = document.createElement('td');
      td.style.cssText = 'font-size:8pt;white-space:nowrap;padding-left:5px;';
      const hp = hpOf(tuid);
      const icon = weaponIconOf(tuid);
      td.innerHTML = (icon ? '<img src="' + gwEsc(icon) + '" width=14 height=14 style="vertical-align:-3px;margin-right:4px;">' : '') +
                     (dist ? '<b>' + gwEsc(dist) + '</b>' : '') + (lack > 0 ? ' <span style="color:#cc0000">−' + lack + '</span>' : '') +
                     (hp ? ' <span class=opsm style="color:#669966">' + hp + '</span>' : '');
      tr.appendChild(td);
      if (lack > 0) {
        tr.style.opacity = '.45';
        tr.title = 'NPC не достаёт: до цели ' + dist + ', дальность оружия ' + reach[npc];
      }
    }
    cardCache = null;
  }

  enhance();
  // Меню цели перегружается при каждом переключении режима NPC
  gwOnDom(enhance, 50);
});

// ======================================================================
// 5. Наёмники: можно ли зайти (лог боя warlog.php) и подсветка списка боёв (war.php)
// ======================================================================
// Ничего не нажимает и не загружает: читает страницу и выводит плашки.
gwPart('Наёмники: можно ли зайти и подсветка списка боёв', function () {
  'use strict';
  const ON_LIST = /\/war\.php$/.test(location.pathname);
  if (ON_LIST ? !GW_SETTINGS.mercsWarList : !(GW_SETTINGS.mercsLog || GW_SETTINGS.dynCenter || GW_SETTINGS.dcCoord)) return;
  if (!ON_LIST && !location.pathname.startsWith('/warlog.php')) return;

  const MY_SYND = GW_CONFIG.syndId;    // бои своего синдиката в списке боёв не красим красным
  const MY_ISLAND = GW_CONFIG.island;    // ваш остров: бои за бары на других островах считаются закрытыми
  const MERC_LIMIT = 2;      // сколько чужих игроков может зайти на одну сторону
  const START_MIN_ALIVE = 2; // если живых из стартового состава меньше — замен больше не будет
  const COUNT_NPC_IN_START = true;  // NPC стартового состава считаются наравне с игроками

  // ---- Подсветка списка боёв (war.php) по уровню ----
  const MY_LEVEL = GW_CONFIG.myLevel;    // твой боевой уровень
  const MERC_PROF = GW_CONFIG.mercProf;    // уровень профессии наёмника
  const LEVEL_SLACK = 0;     // ручная поправка к лимиту уровня (+/-)
  const MIN_TURN = 4;        // не красить зелёным бои с номером хода меньше (0 = не фильтровать)
  const COUNT_NPC = false;   // учитывать ли уровни NPC при поиске максимального уровня
  const COLOR_OK = '#b6f0b6';     // подходит по уровню
  const COLOR_CLOSED = '#ffd9d9'; // наёмники закрыты с обеих сторон (важнее зелёного)

  // Все объекты острова Z (заводы, плантации, рудники): номера по возрастанию, разности в 36-ричной записи
  const Z_PACKED = '9bn.6q.4m.3z.3.k.2w.61.1i.20.1j.3.1f.7n.5r.6d.1.1.mq.j.g.9i.2p.n.26.ch.3h.1s.4m.do.85.t.79.2i.1g.7.18.h7.h.md.38.4f.10.nu.2v.48.8w.1p.52.1p.6i.4d.3p.45.1a.93.17.l.r.1z.1d.4.j.1p.j.50.13.58.4x.4h.j.3.2r.1k.tg.2f.1fj.2.6.25.89.fy.hq.32.1t.8d.jq.49.h7.32.7c.d7.e8.bc.26.48.ab.1m.h.b.3z.25.1c.29.1.ew.6s.6r.3x.12z.fo.d.hi.u.7d.3t.p.6s.g6.33.33.6i.dq.1.3z.n.i2.6.cx.1h.4.8r.1m.1l.10.4e.1a.d8.1k.yz.ks.2z.2w.12.7u.35.9.92.q.bu.1x.a4.3x.37.a4.7.2k.3b.2.4.5.f.1.2.28.lw.5n.1xr.2b.96.d1.1s.4.2.7.4a.v.1p.4y.1u.3s.y.1c.2v.3e.3.5q.fa.8d.58.6a.4.u.q.9.4.31.m.e.f.i6.3.2.7j.e9.29.16.3o.mk.ak.3.r.x.1c.13.3.j.c.4.1.d.1.c.5.j.e.b.1.2a.9.1e.e.e.1w.9.1n.u.2e.7.8.o.o.4.w.7.b.v.s.u.j.8.y.1c.1p.29.l.6.1.1g.j.3.x.1s.6.1c.2i.p.f.2.u.25.d.13.1q.3m.2t.r.15.5s.6.1.2.3.6.1.5.1.2.38.5s.72.1z.6r.1.j.g.w.3y.2t.2.e.2.82.ac.8g.90.6p.5t.a.3m.2d.1.5.3q.3t.a.3n.4m.14.d.13.88.2d.2p.1e.g.11.k.57.d.10.3g.1x.25.11.42.w.1m.2m.3v.1p.t.1m.d.2s.3.l.1w.45.1q.8d.ed.9.19.5u.4y.3h.2r.29.5n.c.9h.2v.9a.u.7s.n.4b.61.b.6g.u.49.1q.1c.b8.9v.2x.2z.1.33.3k.6.1.32.2l.dm.10.5j.29.be.10.9b.z.f.37.1.1.1.1.1.1.1.1.1.1.1.1.1.c.d.1.1.1.1.1.1.1.1.1.1.1.1.1.1.1.1.1.1.39.1w.4p.18.6a.8y.cr.1u.9z.4p.y.1z.1.k1.cc.20.f.1o.b.b.3d.1e.2s.1g.a.bs.22.2e.2d.3h.21.28.3s.6w.z.r.29.5.ao.7t.60.j.17.5a.44.4u.7q.as.5.55.t.76.9e.lz.45.a.2n.4p.4z.2.5w.9o.3.5n.3q.hz.5f.6d.78.1i.w0.d.4x.72.1.jo.1h.3m.ja.5.29.c.34.23.2r.1y.cj.21.6s.1f.4t.2m.1q.30.2n.fr.3p.m.l.9.1e.48.8.8g.6s.3c.17.1c.ef.l.4c.3s.13.2h.71.1p.e.1r.1c.19.1.14.g.1z.6o.2m.fq.r4.2f.1.24.2.47.1d.2o.f.ac.65.ew.c6.ft.cl.3l.8.2v.bx.v.1l.45.7z.23.57.21.72.4g.o7.7s.81.60.4c.1q.28.8a.p.1g.76.56.8.8o.2p.e5.26.k.1p.27.10.f7.i2.7c.7.1.1h.6u.16u.22.3w.3w.1u.3i.25.sw.6q.25.1.9m.7a.7p.17.4.ac.17.7s.2v.5e.1c.w.2q.1z.5.14.3t.1t.7h.2b.7.2p.5t.2y.h.1z.1l.12.2.2w.1d.i.a.4k.4.1.2.6.1.20.15.7.17.2s.3l.1u.h.e.e.2q.17.15.8.p.m.33.e.4p.1.1f.6e.1.s.3i.3s.u.23.20.1.1.26.1b.2q.6.6t.3q.66.f3.ra.4w.nn.fq.ee.fl.1c.17.1j.1p.2c.ge.7m.g.3.r.51.a.v.9.6u.3c.3.6h.1b.3p.1.35.1b.2a.1.2j.r.p.1l.5m.6a.q.u.67.1y.3l.o.6i.g.e.a.a.7t.g.h.4o.1g.37.5k.20.3.6.h.2l.5x.t5.64.bm.4k.24.49.3b.5g.6g.i.5l.f.2w.1a.11.5j.2j.6.24.3y.1l.5.p.1j.8p.1n.2q.4.1u.gl.3.1x.1e.45.1.3t.z.3.14.2.7.1u.q.1.16.4j.8.c.s.58.66.5n.1j.1w.2o.3g.k.1h.1p.1s.13.5.j.25.8.1z.v.1k.t.30.1x.m.q.1y.33.21.3v.t.1.1.7p.1o.10.s.1s.5.1s.45.3.b.g.1.7.5j.2.s.25.7.2s.1g.2e.r.5.6.1.6.1b.9.7.b.1.17.z.4y.4.1.8m.a.n.j.c.8a.5w.25.1l.2.jf.1s.e.7i.i.2k.5.2.19.k.7.3.1n.3m.8.1.m.f.3u.1.r.2.4.1.bk.1d.5p.2r.30.21.24.3a.2g.1p.12.m.7a.4u.2a.1k.4k.l.i.57.2e.16.1z.5k.4t.k.3g.1.8.g.4s.q.q.3h.o.24.t.1q.3y.h.a.57.j.2.q.6o.19.12.2f.a0.32.3l.4.z.2d.5h.33.2i.j.4n.31.2v.7.2i.1o.an.1f.t.2e.25.6.8.1.1.l.16.6.n.1.1.2f.o.2d.13.1.1.1.1.1.1.1.3.2n.o.n.23.16.c.m.1x.1.1.2.c.3.1c.19.1.1.1.1.1.2.2.6.2.1.2.2.3.2.2.1.1.c.pe.1j.h.1r.48.1e.1.1.u.r.2h.1.1.2k.2o.42.3k.2m.1s.4.4.13.1.14.1e.3o.1h.m.i.2r.n.b.7.1l.1o.1v.6.2i.u.29.8.1n.2.h.22.dj.1u.gz.2l.4l.8.13.1x.b.4r.1r.6.1a.d.3.i.4.13.v.1b.1x.1i.4.1.2c.2e.27.h.3c.5.5.3c.m.1b.5.7.c.c.61.22.1j.2k.1x.1j.1p.14.1p.10.1.1.3i.o.a.16.q.11.b.h.z.z.1e.3.7.b.m.b.4y.14.e.2r.53.23.g.6.19.15.1.3h.2.1l.y.17.x.m.3.2.2.9.3.2x.1.3q.3g.1.x.4m.16.u.7.o.1.1a.1r.2b.l.7.1u.2r.m.5.9.4.1y.5.7.w.6.2.c.15.1t.23.1m.14.1g.5.5.5.23.5.2c.45.8.s.t.1.3.e.d.1.2.3.2.6.3.2.4.1n.m.1h.1a.j.3.2.9.9.v.1m.1.12.1f.1n.b.12.9.3.8.1.2b.n.9.1f.p.d.2v.33.4h.3l.2y.2s.6.r.15.2.27.1j.5.12.1.3f.3.18.k.a.6.1.1a.2.4.g.3.1i.t.3.e.h.3.f.1c.2.2.n.1.a.1x.j.t.2.x.n.f.h.1.1.1.h.h.13.2s.4.1d.d.9.1x.b.i.2.10.2.m.g.k.6v.6x.9u.4d.1x.g.22.26.2e.2r.1o.6.1o.1n.2.4u.g.1a.j.i.q.2w.2l.1w.2z.3.92.3c.a.d.j.n.28.1.1.1.1.1.1.7.49.3z.2.2i.25.g.1u.19.1t.4.1j.4a.3.10.1r.j.12.3.g.u.8j.1.z.d.y.3w.h.2j.2j.1.2.1k.4q.n.3.1.1r.i.5.m.7.c.2x.15.x.2g.3.1y.15.2b.bt.1.2z.8.s.z.1c.1p.a.r.31.c.x.i.j.2p.4.7.1w.v.2q.3p.29.1j.2.2.1m.19.5.3y.2a.43.2l.a.13.s.5.1.7.k.3.4w.66.2.13.5o.1z.7y.48.3s.w.6.2.2r.2a.1w.a.6.5a.8v.1j.4.1.c.1.g.1a.8.e.3f.34.k.j.o.9.5.37.1.6.1y.o.i.m.a.b.2.2.2.2.26.19.1m.f.u.2.3j.3.44.8.d.5.1p.8.1.2.e.4.c.u.1.h.4.3.u.1t.18.9.1d.29.m.p.3g.a6.k.a.1a.3b.25.jj.5v.31.j.a.s.1.q.1f.3a.1r.g.x.1c.z.6.dh.40.16.15.5.r.7v.l.4o.a.3.24.1m.b.16.1.1.2.3.7.3.2.1.2.2.6.1.2.1.1.2.1.8.1.7.1.2.1.2.2.3.2.1.2.1.2.1.3.1.4.4.1.2.2.2.2.1.c.8.2.1.4.1.1.5.1.e.1.4.2.7.3.1.1.1.4.3.3.3.3.x.3.2.9.2.1.1.1.4.2.3.5.7.b.e.2.7.2.2.1.4.8.1.1.1.8.1.e.2n.r.1.3d.15.p.q.3o.d.16.8z.q.53.c.74.8z.6w.6.6.2.2.9.3.t.9.4.3.1.6.c.1.1.4.c.2.5.6.4.7.6.4.3.5.3.15.8.9.7.6.2.6.t.3.1.9.t.4.3.1.e.5.h.2.b.3.d.1.10.5.9.7.4.5.5.4.c.l.1.7.6.9.3.7.9.i.7.4.e.a.2.c.3.5.4.d.2.3.d.1.1.2.2.g.5.7.b.8.6.a.6.3.3.4.o.1.8.4.d.2.1.8.9.2.1.1.4.3.c.8.6.i.i.7.1.1.1.k.18.3g.r.19.13.3.s.1d.9.c.5.1t.9.v.2.2.t.8.7.1.10.e.2t.5.8.2.a.1.5.a.2.1.4.7.5.3.6.5.3.d.1.a.t.5.1.2.8.4.h.7.9.1n.4.a.2.3.7.c.3.5.2.f.b.4.11.2.1x.5.8.12.8.1w.2z.15.m.2.v.1.2p.13.i.h.1.6.c.26.p.4.2.o.2.j.14.4.t.6.1.1.1.3.3.d.6.8.2.1.1.d.8.3.3.2.2.2.1.2.1.s.6.5.2.5.o.3.1.6.1.2.4.c.l.1.5.2.k.k.h.9.1.2.r.3.4.4.1.1.a.3.2.x.n.8.b.x.6.2.g.8.e.1.6.7.1.3.6.b.3.16.8.e.3p.f.9.l.h.q.6.5.8.x.5.p.g.18.4.6.a.b.4.7.c.e.m.9.6.3.6.j.2.2.7.8.7.p.3.i.f.4.5.7.7.a.1.x.4.6.4.5.f.j.11.4.a.q.3.n.w.u.4.7.3.n.9.j.b.d.a.4.c.1.1.c.7.f.5.a.4.5.a.1.1.9.4.6.2.6.n.7.2.4.1.5.6.n.3.6.e.f.1.4.5.7.4.z.j.2p.14.c.13.3.1.1.s.5.1.c.12.e.9.d.2.e.l.k.1.2.2.1.1.v.j.c.q.17.1.3.10.2.5.2.2.a.1.10.1.3.3.6.4.7.9.b.6.2.2.2.7.2.6.8.8.3.b.p.6.1.e.1.1.4.9.4.v.3.2.3.c.5.1.8.7.1.6.b.5.5.7.7.6.b.1.h.2.5.d.1.6.l.7.2.b.8.6.1.e.1x.s.2h.h.4.10.48.m.23.4.c.2k.d.a8.1.e.1.7.3.2.1.5.3.k.c.9.3.5.k.d.3.4.8.6.1.f.3.a.8.2.4.4.1.h.5.1.b.o.1.a.3.4.8.l.d.f.5.1.1.j.8.6.c.8.y.d.p.9.1.b.7.2.3.6.1.7.i.2.3.a.2.f.14.3.5.4.a.4.a.c.7.5.b.5.3.6.t.7.2.23o.54.2i.m.b.10.1h.g.6.6h.j.h.1h.9.m.1.17.8.16.d.t.5.6.2.1.1.14.7.3.t.1i.3.1.1i.f.12.1.r.5.2.7.2.3.4.3.1.o.9.1.y.2.1.1.d.4.1.6.3.2.7.1g.7.6.c.2.2.4.7.6.2.8.9.6.i.1.b.4.5.2.6.b.m.o.3.9.10.j.10.13.17.2h.2.18.h.1.2.2i.7.1.1.1.4.1.1.5.1.2.s.3.1.1.2.2.1.2.1.5.1.1.1.10.1.6.c.5.8.8.7.1.7.f.g.4.4.b.1.i.3.1.5.3.7.4.3.4.9.6.3.8.1.8.2.f.a.d.7.1.5.6.6.7.u.1.1.1.3.3.2.1.9.6.n.2.1.1.2.2.h.f.4.1.1.1.7.8.2.6.1.1.1.1.1.1.1.7.1.1.k.3.1.1.j.3.q.2.s.e.k.l.4.3.5.l.1.1o.x.1.1.3.6.3.l.16.9.2.b.3.2.8.h.5.8.7.3.c.5.7.1.f.2.a.b.4.5.a.a.3.1.1.2.1.9.8.1.4.7.1.e.7.7.7.6.2.g.2.5.1.2.4.1.1.1.8.2.1.2.7.3.4.c.8.h.1.1.5.h.1.i.6.e.e.1.9.5.b.2.2.a.5.2.f.8.6.6.6.4.1.5.1.3.k.1.1.1.1.2.9.5.t.4.8.4.w.8.4.a.2.y.e.q.2.m.a.9.n.7.1.t.2.6.j.4.1.1.4.5.1.c.1.g.2.i.h.4.e.7.2.7.1.3.5.f.3.1.2.b.1.3.2.5.3.1.2.2';
  let zIds = null; // распаковываем список только когда он понадобился (в списке боёв он не нужен вовсе)
  const isZ = (id) => {
    if (!zIds) { zIds = new Set(); Z_PACKED.split('.').reduce((p, x) => { const n = p + parseInt(x, 36); zIds.add(n); return n; }, 0); }
    return zIds.has(id);
  };

  const BADGE_CLASS = 'gw-merc-badge';
  // Списки бойцов: мобильная версия — всплывашки #left_list_div/#right_list_div, ПК — колонки #left_users_block0/#right_users_block0
  const LIST_SEL = { red: ['#left_list_div', '#left_users_block0'], blue: ['#right_list_div', '#right_users_block0'] };
  const listLinks = (side) => document.querySelectorAll(LIST_SEL[side].map((x) => x + ' a[id^="userheader"]').join(', '));
  const VERDICT_KEY = 'gwMercVerdict'; // итог по просмотренным боям — для подсветки в списке боёв
  const CACHE_PREFIX = 'gwMerc_';
  const SYND_KEY = 'gwMercSynd';

  const norm = (s) => (s || '').replace(/ё/g, 'е').replace(/\s+/g, ' ').trim().toLowerCase();
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const other = (side) => (side === 'red' ? 'blue' : 'red');
  const jget = (k, def) => { try { return JSON.parse(localStorage.getItem(k)) || def; } catch (e) { return def; } };
  const jset = (k, v) => { try { gwSet(k, JSON.stringify(v)); } catch (e) { /* ignore */ } };

  // ---------- Память ----------
  const bid = new URLSearchParams(location.search).get('bid');
  function loadCache() {
    let c = gwObj(jget(CACHE_PREFIX + bid, null));
    const arr = Array.isArray, lists = (o) => o && arr(o.red) && arr(o.blue);
    // запись другого вида (старая или испорченная) — начинаем бой заново
    if (('red' in c && !lists(c)) || ('synds' in c && !lists(c.synds)) || ('joiners' in c && !arr(c.joiners)) ||
        ['st', 'sides', 'disp'].some((k) => k in c && (!c[k] || typeof c[k] !== 'object'))) c = {};
    for (const k of Object.keys(gwObj(c.sides))) if (c.sides[k] !== 'red' && c.sides[k] !== 'blue') delete c.sides[k];
    return Object.assign({
      start: false, obj: null, port: false, barIsland: null,
      red: [], blue: [], synds: { red: [], blue: [] },
      st: { red: null, blue: null }, sides: {}, joiners: [], disp: {},
    }, c);
  }
  let cacheCleaned = false;
  function saveCache(c) {
    if (!bid) return;
    c.t = Date.now();
    jset(CACHE_PREFIX + bid, c);
    if (cacheCleaned) return; // старые бои чистим один раз за загрузку страницы
    cacheCleaned = true;
    try {
      for (let i = localStorage.length - 1; i >= 0; i--) {
        const k = localStorage.key(i);
        if (!k || !k.startsWith(CACHE_PREFIX) || k === CACHE_PREFIX + bid) continue;
        const v = jget(k, {});
        if (!v.t || Date.now() - v.t > 2 * 86400000) localStorage.removeItem(k);
      }
    } catch (e) { /* ignore */ }
  }

  // ---------- Чтение лога построчно ----------
  function logLines() {
    const out = [];
    let blocks = [...document.querySelectorAll('div[class^="warlog_turn"]')];
    if (!blocks.length) { // ПК-версия: весь лог одним блоком, строки через <BR>
      const pc = document.querySelector('#chatlog_block0 span.txt') || document.getElementById('chatlog_block0');
      if (pc) blocks = [pc];
    }
    for (const blk of blocks) {
      let cur = [];
      const flush = () => {
        if (!cur.length) return;
        const text = cur.map((n) => (n.nodeType === 8 ? '' : n.textContent)).join('').replace(/\s+/g, ' ').trim();
        const names = [];
        cur.forEach((n) => {
          if (n.nodeType !== 1) return;
          const bs = n.tagName === 'B' ? [n] : [...n.querySelectorAll('b')];
          bs.forEach((b) => { if (!b.closest('.warlog_damage')) names.push(norm(b.textContent)); });
        });
        if (text) out.push({ text, names, nodes: cur });
        cur = [];
      };
      for (const n of blk.childNodes) { if (n.nodeName === 'BR') flush(); else cur.push(n); }
      flush();
    }
    return out; // как на странице: новые ходы сверху
  }

  // Строка начала боя: имена и синдикаты сторон (синдикаты лежат в скрытых комментариях <!-- s4780 -->)
  function parseStart(line, c) {
    const parseSide = (sel) => {
      const top = line.nodes.filter((n) => n.nodeType === 1);
      const el = top.find((n) => n.matches(sel)) || top.map((n) => n.querySelector(sel)).find(Boolean);
      if (!el) return null;
      const names = [], synds = new Set();
      const re = /<!--\s*s(\d+)\s*-->([^<]*?)\[\d+\]/g;
      let m;
      while ((m = re.exec(el.innerHTML))) { synds.add(+m[1]); names.push(norm(m[2])); }
      // формат боёв своего синдиката: <a href=/syndicate.php?id=3965><img></a><b>Ник[70]</b>
      const re3 = /syndicate\.php\?id=(\d+)[^>]*>(?:\s*<img[^>]*>)?\s*<\/a>\s*<b>([^<]*?)\[\d+\]<\/b>/gi;
      while ((m = re3.exec(el.innerHTML))) { synds.add(+m[1]); names.push(norm(m[2])); }
      if (!names.length) {
        const re2 = /\s*(.+?)\[\d+\]\s*(?:,|$)/g;
        while ((m = re2.exec(el.textContent))) names.push(norm(m[1]));
      }
      return { names, synds: [...synds] };
    };
    let red = parseSide('font.redfont, .redfont'), blue = parseSide('font.bluefont, .bluefont');
    if (!red || !blue) { // запасной вариант: по тексту слева/справа от «vs»
      const parts = line.text.replace(/^.*?начался бой\s*/i, '').split(/\s+vs\s+/i);
      const p = (s) => { const a = [], re = /\s*(.+?)\[\d+\]\s*(?:,|$)/g; let m; while ((m = re.exec(s || ''))) a.push(norm(m[1])); return a; };
      red = red || { names: p(parts[0]), synds: [] };
      blue = blue || { names: p(parts[1]), synds: [] };
    }
    c.start = true;
    c.red = red.names; c.blue = blue.names;
    c.synds = { red: red.synds, blue: blue.synds };
    // ничейный объект: защищает кто угодно — на стороне защиты бойцы 3+ разных синдикатов
    // (у обычной стороны — синдикат и, может быть, его союз); наёмников туда сколько угодно
    c.free = { red: red.synds.length >= 3, blue: blue.synds.length >= 3 };
    const m = line.text.match(/объекта\s*#(\d+)/i) || line.text.match(/#(\d{3,7})/);
    c.obj = m ? +m[1] : null;
    const b = line.text.match(/контрол\S*\s+баров\s+в\s+\[(\w+)\]/i);
    c.barIsland = b ? b[1].toUpperCase() : null;
    if (/бой за контроль порт/i.test(line.text)) c.port = true;
    // Тип боя: захват баров / рудников / недвижимости («Захват …») или порты — иначе обычный бой
    c.kind = (/захват/i.test(line.text) || c.port) ? 'synd' : 'other';
  }

  // Синдикаты наблюдателей запоминаем надолго: когда наблюдатель зайдёт в бой, будем знать, чей он
  function rememberObservers() {
    const map = jget(SYND_KEY, {});
    let changed = false;
    const td = [...document.querySelectorAll('td')].find((t) => !t.querySelector('td') && /^\s*Наблюдатели/.test(t.textContent));
    if (td) {
      td.querySelectorAll('nobr').forEach((nb) => {
        const s = nb.querySelector('a[href*="syndicate.php?id="]');
        const u = nb.querySelector('a[href*="info.php?id="]');
        if (!s || !u) return;
        const k = norm(u.textContent), v = +s.getAttribute('href').match(/id=(\d+)/)[1];
        if (map[k] !== v) { map[k] = v; changed = true; }
      });
    }
    const keys = Object.keys(map);
    if (keys.length > 5000) { keys.slice(0, keys.length - 5000).forEach((k) => delete map[k]); changed = true; }
    if (changed) jset(SYND_KEY, map); // словарь большой — не переписываем его при каждом обновлении лога
    return map;
  }

  function analyze() {
    const c = loadCache();
    const lines = logLines();
    const synd = rememberObservers();

    const startLine = lines.find((l) => /начался бой/i.test(l.text));
    if (startLine) parseStart(startLine, c);
    if (lines.some((l) => /^\(?\s*бой за контроль порт/i.test(l.text))) c.port = true;

    // Стороны: стартовый состав, текущие списки бойцов, запомненное раньше
    const sides = c.sides;
    c.red.forEach((n) => { sides[n] = 'red'; });
    c.blue.forEach((n) => { sides[n] = 'blue'; });
    ['red', 'blue'].forEach((side) => listLinks(side).forEach((a) => { sides[norm(a.textContent)] = side; }));

    // Кто зашёл в бой позже
    for (const l of lines) {
      const m = l.text.match(/^(.+?) входит в бой\.?$/);
      if (m && !c.joiners.includes(norm(m[1]))) { c.joiners.push(norm(m[1])); c.disp[norm(m[1])] = m[1].trim(); }
    }

    // Сторону выбывших угадываем по логу: в кого стрелял — тот враг, кого лечил — свой
    for (let pass = 0; pass < 4; pass++) {
      for (const l of lines) {
        const n = l.names;
        if (n.length < 2) continue;
        if (/лечит свою команду/.test(l.text)) {
          const known = n.find((x) => sides[x]);
          if (known) n.forEach((x) => { if (!sides[x]) sides[x] = sides[known]; });
        } else if (/(стрел|метил|целил|палил|взорвал)/.test(l.text)) {
          const a = n[0];
          n.slice(1).forEach((t) => {
            if (sides[a] && !sides[t]) sides[t] = other(sides[a]);
            else if (sides[t] && !sides[a]) sides[a] = other(sides[t]);
          });
        }
      }
    }

    // Запрет / разрешение наёмников — в хронологическом порядке
    const reEvt = /^(?:\d\d:\d\d,?\s*#\d+\s*:\s*)?(.+?)\s+(запретил[аи]?|разрешил[аи]?)\s+на[её]мникам\s+вход/i;
    c.unknownEvt = '';
    for (const l of lines.slice().reverse()) {
      const m = l.text.match(reEvt);
      if (!m) continue;
      const who = norm(m[1]);
      if (!who || who.includes(':') || who.startsWith('***')) continue;
      const closed = /^запрет/i.test(m[2]);
      if (sides[who]) c.st[sides[who]] = { closed, by: m[1].trim() };
      else c.unknownEvt = m[1].trim() + (closed ? ' закрыл' : ' открыл') + ', сторона ?';
    }

    // Наёмники по сторонам: зашедшие, чей синдикат не из стартового состава этой стороны
    c.merc = { red: { mercs: [], unknown: [] }, blue: { mercs: [], unknown: [] } };
    c.joinUnknownSide = [];
    for (const j of c.joiners) {
      if (/\[npc\]/.test(j)) continue;
      const s = synd[j];
      // сторону не знаем, но синдикат из стартового состава одной из сторон — значит, зашёл к своим
      if (!sides[j] && s != null) {
        if (c.synds.red.includes(s) && !c.synds.blue.includes(s)) sides[j] = 'red';
        else if (c.synds.blue.includes(s) && !c.synds.red.includes(s)) sides[j] = 'blue';
      }
      const side = sides[j];
      if (!side) { c.joinUnknownSide.push(j); continue; }
      if (s == null) c.merc[side].unknown.push(j);
      else if (!c.synds[side].includes(s)) c.merc[side].mercs.push(j);
    }

    // Места на стороне: «(4+2)» — есть 2 места, «(6)» — мест нет
    c.slots = {};
    [['red', redCell], ['blue', blueCell]].forEach(([side, cell]) => {
      const m = cell && cell.textContent.match(/\((\d+)\s*(?:\+\s*(\d+))?\)/);
      c.slots[side] = m ? (m[2] ? +m[2] : 0) : null;
    });

    // Сколько живых осталось из стартового состава (по текущим спискам бойцов)
    c.startAlive = {};
    ['red', 'blue'].forEach((side) => {
      const now = [...listLinks(side)].map((a) => norm(a.textContent));
      const start = c[side].filter((n) => COUNT_NPC_IN_START || !/\[npc\]/.test(n));
      c.startAlive[side] = now.length && start.length ? start.filter((n) => now.includes(n)).length : null;
    });

    saveCache(c);
    return c;
  }

  // ---------- Решение по стороне ----------
  function stateFor(c, side) {
    const notes = [];
    const nm = (a) => a.map((x) => c.disp[x] || x).join(', ');
    if (c.port) return { mode: 'closed', notes: ['бой за порты'] };
    if (c.obj && isZ(c.obj)) return { mode: 'closed', notes: ['остров Z, #' + c.obj] };
    if (c.barIsland && c.barIsland !== MY_ISLAND) return { mode: 'closed', notes: ['бары на [' + c.barIsland + ']'] };

    const st = c.st[side];
    const mm = c.merc[side];
    if (st && st.closed) return { mode: 'closed', notes: [st.by] };
    if (c.free && c.free[side]) return { mode: 'open', notes: ['ничейный объект: без ограничений'] };
    if (mm.mercs.length >= MERC_LIMIT) return { mode: 'closed', notes: ['мест нет: ' + nm(mm.mercs)] };

    // Команда полная («6», а не «4+2») и из стартового состава жив максимум один — мест не будет
    if (c.slots[side] === 0 && c.startAlive[side] != null && c.startAlive[side] < START_MIN_ALIVE)
      return { mode: 'closed', notes: ['мест нет и не будет: из старта жив' + (c.startAlive[side] === 1 ? ' 1' : 'ых нет')] };

    if (st && !st.closed) notes.push('открыл ' + st.by);
    if (mm.mercs.length) notes.push('наёмник ' + mm.mercs.length + '/' + MERC_LIMIT + ': ' + nm(mm.mercs));
    const warn = mm.unknown.length ? 'зашли, синдикат ?: ' + nm(mm.unknown) : '';
    if (!c.start) return { mode: 'unknown', notes: notes.concat('начала боя нет в логе'), warn };
    return { mode: 'open', notes, warn };
  }

  function render(cell, s, extra) {
    if (!cell) return;
    const look = {
      closed: ['#cc0000', '🔒 наёмники закрыты'],
      open: ['#008800', '🔓 наёмники открыты'],
      unknown: ['#777777', '❔ наёмники: ?'],
    }[s.mode];
    let html = '<div style="color:' + look[0] + ';font-weight:bold">' + look[1] + '</div>';
    s.notes.forEach((n) => { html += '<div style="color:#666;font-size:8pt">' + esc(n) + '</div>'; });
    [s.warn, extra].filter(Boolean).forEach((w) => { html += '<div style="color:#aa6600;font-size:8pt">' + esc(w) + '</div>'; });
    let badge = cell.querySelector(':scope > .' + BADGE_CLASS);
    if (!badge) {
      badge = document.createElement('div');
      badge.className = BADGE_CLASS;
      if (IS_PC) {
        badge.style.cssText = 'margin-bottom:6px;padding:4px 6px;font-size:9pt;line-height:1.25;background:#f5fff5;border:1px solid #99cc99;';
        cell.insertBefore(badge, cell.firstChild);
      } else {
        badge.style.cssText = 'margin-top:4px;font-size:9pt;line-height:1.25';
        cell.appendChild(badge);
      }
    }
    if (badge.innerHTML !== html) badge.innerHTML = html;
  }

  function findTeamCell(word) {
    const re = new RegExp(word + '\\s*команда', 'i');
    return [...document.querySelectorAll('td')].find(
      (td) => !td.querySelector('td') && re.test(td.textContent) && td.textContent.length < 80
    );
  }

  // ---------- Страница «Бои»: подсвечиваем бои, где наёмникам хода нет ----------
  if (ON_LIST) {
    // Правило вики: рамки входа расширяются на 1 уровень за каждые 5 уровней профы.
    const limit = Math.floor(MERC_PROF / 5) + LEVEL_SLACK;
    const TIME_RE = /^\d{1,2}:\d{2}\b/;
    const txt = (el) => (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim();
    const isBattle = (t) => TIME_RE.test(t) && /vs/i.test(t) && /\[\d{1,3}\]/.test(t);

    // Строки боёв: самая вложенная строка таблицы со временем, «vs» и уровнями
    function findRows() {
      const found = [...document.querySelectorAll('tr')].filter((tr) => !tr.querySelector('tr') && isBattle(txt(tr)));
      if (found.length) return found;
      const set = new Set();
      document.querySelectorAll('a[href*="warlog"]').forEach((a) => {
        if (!TIME_RE.test(a.textContent.trim())) return;
        let el = a.parentElement;
        for (let i = 0; i < 6 && el && el !== document.body; i++, el = el.parentElement) {
          if (isBattle(txt(el))) {
            const times = [...el.querySelectorAll('a[href*="warlog"]')].filter((x) => TIME_RE.test(x.textContent.trim()));
            if (times.length === 1) set.add(el);
            break;
          }
        }
      });
      return [...set];
    }

    function levelOk(row) {
      let t = txt(row);
      const turnM = t.match(/#(\d+)/);
      const turn = turnM ? +turnM[1] : null;
      if (!COUNT_NPC) t = t.replace(/\[NPC\]\s*\[\d+\]/gi, '');
      let max = 0, m;
      const re = /\[(\d{1,3})\]/g;
      while ((m = re.exec(t))) max = Math.max(max, +m[1]);
      const lvl = max > 0 && MY_LEVEL <= max + limit;
      const turnOk = MIN_TURN === 0 || turn === null || turn >= MIN_TURN;
      return lvl && turnOk;
    }

    function paint(row, color, title) {
      [row].concat([...row.querySelectorAll('td')]).forEach((el) => {
        if (color) el.style.setProperty('background', color, 'important');
        else el.style.removeProperty('background');
      });
      row.title = title || '';
    }

    const rows = findRows();
    const levelCache = new Map(rows.map((r) => [r, levelOk(r)]));
    const highlight = () => {
      const verdicts = jget(VERDICT_KEY, {});
      rows.forEach((row) => {
        const a = row.querySelector('a[href*="warlog.php?bid="]');
        const id = a && (a.getAttribute('href').match(/bid=(\d+)/) || [])[1];
        const v = id && verdicts[id];
        // свой синдикат в составе (скрытая пометка <!-- s3965 --> у игроков) — красным не красим
        // (в боях своего синдиката игра вместо пометок ставит значок-ссылку syndicate.php?id=3965)
        const mine = new RegExp('<!--\\s*s' + MY_SYND + '\\s*-->').test(row.innerHTML) ||
          [...row.querySelectorAll('a[href*="syndicate.php?id="]')].some((x) => (x.getAttribute('href').match(/id=(\d+)/) || [])[1] === String(MY_SYND));
        if (/\[Superb\]/i.test(row.textContent)) paint(row, '', ''); // бои против ботов [Superb] не подсвечиваем
        else if (!mine && v && v.red === 'closed' && v.blue === 'closed') paint(row, COLOR_CLOSED, 'Наёмники закрыты с обеих сторон');
        else if (levelCache.get(row)) paint(row, COLOR_OK, 'Подходит по уровню');
        else paint(row, '', '');
      });
    };
    highlight();
    // возврат кнопкой «Назад» может показать страницу из кэша браузера — перерисовываем подсветку
    window.addEventListener('pageshow', (e) => { if (e.persisted) highlight(); });
    return;
  }

  // ПК-версия: плашку ставим над колонкой бойцов (шапка команды там тёмная и без счётчика мест)
  const IS_PC = !!document.getElementById('left_users_block0');
  const pcCell = (id) => { const el = document.getElementById(id); return el && el.parentElement; };
  const redCell = document.getElementById('show_leftusers_button') || pcCell('left_users_block0') || findTeamCell('Красная');
  const blueCell = document.getElementById('show_rightusers_button') || pcCell('right_users_block0') || findTeamCell('Синяя');
  if (!redCell && !blueCell) return;

  // Если показаны только последние ходы — дублируем ссылку «полный протокол» в строку «Ход #…» наверху
  (function addFullLogLink() {
    const full = document.querySelector('a[href*="full=1"]');
    const anchor = document.querySelector('a[href="#leftlist"]');
    if (!full || !anchor || document.getElementById('gw-merc-full')) return;
    const a = document.createElement('a');
    a.id = 'gw-merc-full';
    a.href = full.getAttribute('href');
    a.textContent = 'полный протокол';
    a.style.cssText = 'text-decoration:none;border-bottom:1px dashed;';
    const after = anchor.nextSibling && anchor.nextSibling.nodeType === 3 ? anchor.nextSibling : anchor;
    after.parentNode.insertBefore(document.createTextNode(' · '), after.nextSibling);
    after.parentNode.insertBefore(a, after.nextSibling.nextSibling);
  })();

  function main() {
    const c = analyze();
    if (c.port) c.kind = 'synd';

    // Обычные (не синдикатные) бои: плашки не нужны, итог для списка боёв не храним
    if (c.kind === 'other') {
      if (bid) { const v = jget(VERDICT_KEY, {}); if (v[bid]) { delete v[bid]; jset(VERDICT_KEY, v); } }
      document.querySelectorAll('.' + BADGE_CLASS).forEach((b) => b.remove());
      dynCenter(null);
      return;
    }

    // Бой своего синдиката (не порты) — отмечаем для кнопки «закрыть наймов» (часть 1):
    // так кнопка появится и при заходе на замену не из списка /war/
    // (наш боец в сборной защите ничейного объекта — это не бой синдиката)
    const ourSide = ['red', 'blue'].find((sd) => c.synds[sd].includes(MY_SYND) && !(c.free && c.free[sd]));
    if (bid && !c.port && ourSide) {
      try { if (!localStorage.getItem('gw_synd_bid_' + bid)) gwSet('gw_synd_bid_' + bid, String(Date.now())); } catch (e) { /* ignore */ }
      // Наша сторона уже закрыла наймов (например, на 1-м ходу) — передаём кнопке, чтобы она не появлялась:
      // при заходе на замену в логе боя (b.php) видны только последние ходы, и запрета там уже нет
      const st = c.st[ourSide];
      try {
        if (st && st.closed) gwSet('gw_merc_closed_' + bid, String(Date.now()));
        else if (st && !st.closed) localStorage.removeItem('gw_merc_closed_' + bid); // снова открыли
      } catch (e) { /* ignore */ }
    }

    dynCenter(c);
    // запись боя («Воспроизведение», адрес с &t=ход) — состояние на прошлый ход, плашки и отметки в списке боёв не нужны
    if (!GW_SETTINGS.mercsLog || /[?&]t=\d+/.test(location.search) || /Воспроизведение:/.test(document.body.textContent)) return;
    const extra = [c.unknownEvt, c.joinUnknownSide.length ? 'сторона ?: ' + c.joinUnknownSide.map((x) => c.disp[x] || x).join(', ') : ''].filter(Boolean).join('; ');
    const sr = stateFor(c, 'red'), sb = stateFor(c, 'blue');
    if (!GW_SETTINGS.dcCoord) { render(redCell, sr, extra); render(blueCell, sb, extra); }   // координатору наёмники не нужны

    // Запоминаем итог для списка боёв (храним 3 часа)
    if (bid) {
      const v = jget(VERDICT_KEY, {});
      const now = Date.now();
      Object.keys(v).forEach((k) => { if (now - v[k].t > 3 * 3600000) delete v[k]; });
      v[bid] = { red: sr.mode, blue: sb.mode, t: now };
      jset(VERDICT_KEY, v);
    }
  }
  // ---------- Динамический центр (часть 21) ----------
  // Центр — середина между самыми близкими друг к другу бойцами красных (слева, позиции меньше)
  // и синих. Зашедший встаёт от центра на половину дальности оружия со своей
  // стороны и достаёт врагов, до которых не дальше своей дальности. Позиции — числа «Расстояние» в списках.
  const DC_CLASS = 'gw-dc';
  function dcFighters(side) {
    const box = LIST_SEL[side].map((x) => document.querySelector(x)).find((el) => el && el.querySelector('a[id^="userheader"]'));
    if (!box) return [];
    const links = [...box.querySelectorAll('a[id^="userheader"]')];
    const imgs = [...box.querySelectorAll('img[src*="distance.svg"], img[title="Расстояние до персонажа"]')];
    const after = (x, y) => !!(x.compareDocumentPosition(y) & Node.DOCUMENT_POSITION_FOLLOWING);   // y после x
    return links.map((a, i) => {
      // «Расстояние» этого бойца — первая иконка после его ника и до ника следующего
      const img = imgs.find((im) => after(a, im) && (!links[i + 1] || after(im, links[i + 1])));
      const td = img && img.closest('td'), v = td && td.nextElementSibling;
      const m = v && /([–—−-])?\s*(\d+)/.exec(v.textContent);
      let hp = null;
      try {                                            // HP — текст от ника до следующего ника
        const r = document.createRange(); r.setStartAfter(a);
        if (links[i + 1]) r.setEndBefore(links[i + 1]); else r.setEndAfter(box.lastChild);
        const h = /HP:\s*(\d+)/.exec(r.toString()); hp = h ? +h[1] : null;
      } catch (e) { /* ignore */ }
      return { a, name: a.textContent.trim(), pos: m ? (m[1] ? -m[2] : +m[2]) : null, hp };
    }).filter((f) => f.pos !== null && f.hp !== 0);
  }
  function dcRange() {
    if (+GW_CONFIG.weaponRange > 0) return { r: +GW_CONFIG.weaponRange, how: 'из настроек' };
    const w = GW_WRANGE.get();
    if (!w.names.length) return { r: 0, need: 'не знаю, какое оружие в руках: открой «Вооружение»' };
    if (!w.r) return { r: 0, need: 'не знаю дальность «' + w.missing.join(', ') + '»: открой его страницу из «Вооружения»' };
    return { r: w.r, how: w.names.join(' + '), gov: w.kinds.includes('gov'), pistol: w.kinds.includes('pistol') };
  }
  // Куда встанет зашедший с дальностью r за сторону side и кого достанет
  function dcReach(r, side, cs, enemies) {
    const spots = cs.map((x) => GW_BT.spot(x, side, r));
    const yes = [], edge = [];
    let near = Infinity;
    for (const e of enemies) {
      const d = spots.map((p) => Math.abs(e.pos - p));
      near = Math.min(near, Math.min(...d));
      const ok = d.filter((x) => x <= r).length;
      if (ok === d.length) yes.push(e); else if (ok) edge.push(e);
    }
    return { spots, yes, edge, near };
  }
  // Выбранная сторона входа: по бою; по умолчанию — сторона своего синдиката / где ты сам
  const DC_SIDE_KEY = 'gw_dc_side';
  const dcSideGet = () => (jget(DC_SIDE_KEY, {})[bid] || {}).s;
  function dcSideSet(side) {
    const m = jget(DC_SIDE_KEY, {}), now = Date.now();
    Object.keys(m).forEach((k) => { if (now - m[k].t > 2 * 86400000) delete m[k]; });
    m[bid] = { s: side, t: now };
    jset(DC_SIDE_KEY, m);
  }
  let dcLast = null;
  const dcDead = () => !!jget('gw_dc_dead', {})[bid];
  // Куда положить блок: мобильная — под строкой «Красная команда | Обновить | Синяя команда» (на всю ширину),
  // ПК — в среднюю ячейку шапки (над логом)
  function dcPlace(div) {
    const lb = document.getElementById('show_leftusers_button');
    const t = lb && lb.closest('table');
    if (t) { t.after(div); return true; }
    const head = [...document.querySelectorAll('td.redhead')][0];
    const mid = head && head.nextElementSibling;
    if (mid && mid.nextElementSibling) { mid.appendChild(div); return true; }
    const cell = redCell || blueCell;
    if (cell) { cell.appendChild(div); return true; }
    return false;
  }
  // ---------- Схема боя (div data-comment=basic_tactical): колонки — занятые позиции ----------
  // Верхняя строка — |позиция|, нижняя — расстояние до центра; колонка центра помечена dc_point.
  let dcObs = null;
  const dcMapTable = () => document.querySelector('div[data-comment="basic_tactical"] table');
  function dcMapRows(t) {
    const rows = [...t.rows];
    const body = rows.find((r) => r.querySelector('img[title]'));
    const bottom = rows.slice().reverse().find((r) => r.querySelector('img[src*="dc_point"]'));
    return { head: rows[0], body, bottom, rows };
  }
  function dcFromMap(all) {
    const t = dcMapTable();
    if (!t) return null;
    const { body, bottom } = dcMapRows(t);
    if (!body || !bottom) return null;
    const cells = [...bottom.cells];
    const di = cells.findIndex((td) => td.querySelector('img[src*="dc_point"]'));
    if (di < 0) return null;
    const pos = {};
    all.forEach((f) => { pos[norm(f.name)] = f.pos; });
    for (let j = 0; j < body.cells.length; j++) {
      if (j === di || !cells[j]) continue;
      const img = body.cells[j].querySelector('img[title]');
      const p = img ? pos[norm(img.getAttribute('title'))] : undefined;
      const d = parseInt(cells[j].textContent, 10);
      if (p === undefined || isNaN(d)) continue;
      return j < di ? p + d : p - d;
    }
    return null;
  }
  function dcMapClear() {
    const t = dcMapTable();
    if (!t) return;
    t.querySelectorAll('[data-gwdc-col]').forEach((x) => x.remove());
    t.querySelectorAll('[data-gwdc-hl]').forEach((x) => { x.style.outline = ''; x.style.outlineOffset = ''; x.removeAttribute('data-gwdc-hl'); });
  }
  // Иконка «встанешь здесь» на схеме и пунктир вокруг тех, кого достанешь
  function dcMapDraw(spot, center, side, reach, all) {
    const t = dcMapTable();
    if (!t) return;
    const { head, body, bottom } = dcMapRows(t);
    if (!head || !body) return;
    const pos = {};
    all.forEach((f) => { pos[norm(f.name)] = f.pos; });
    const di = bottom ? [...bottom.cells].findIndex((td) => td.querySelector('img[src*="dc_point"]')) : -1;
    const colPos = [...body.cells].map((td, j) => {
      if (j === di) return center;
      const img = td.querySelector('img[title]');
      const p = img ? pos[norm(img.getAttribute('title'))] : undefined;
      return p === undefined ? null : p;
    });
    const ghost = document.createElement('div');
    ghost.setAttribute('data-gwdc-col', '1');
    ghost.title = 'Встанешь здесь';
    ghost.style.cssText = 'padding:0 1px;width:22px;opacity:0.6;outline:2px dashed #2e9e3e;outline-offset:-1px;';
    ghost.innerHTML = '<div style="position:relative;width:22px;height:21px;overflow:visible;"><img style="position:relative;top:-14px;left:-17px;" width=50 height=50 border=0 src="https://images.gwars.io/qpng/new/0_4_' +
      (side === 'red' ? 2 : 6) + '.png"></div><div style="font-size:6pt;font-weight:bold;color:#1b5e20;text-align:center">ты</div>';
    const same = colPos.indexOf(spot);
    if (same >= 0) {
      body.cells[same].appendChild(ghost);
    } else {
      let k = colPos.findIndex((p) => p !== null && p > spot);
      if (k < 0) k = body.cells.length;
      const mk = (row, html) => {
        if (!row) return;
        const ref = row.cells[Math.min(k, row.cells.length - 1)];
        const td = ref ? ref.cloneNode(false) : document.createElement('td');
        td.setAttribute('data-gwdc-col', '1');
        td.innerHTML = html;
        row.insertBefore(td, row.cells[k] || null);
        return td;
      };
      mk(head, '<div style="position:relative;margin-top:2px;"><b>' + Math.abs(spot) + '</b></div>');
      const b = mk(body, '');
      b.appendChild(ghost);
      ghost.removeAttribute('data-gwdc-col');
      if (bottom && bottom !== head) mk(bottom, '<b>' + Math.abs(spot - center) + '</b>');
    }
    for (const e of reach) {
      const img = [...body.querySelectorAll('img[title]')].find((i) => norm(i.getAttribute('title')) === norm(e.name));
      const box = img && img.parentElement && img.parentElement.parentElement;
      if (!box) continue;
      box.setAttribute('data-gwdc-hl', '1');
      box.style.outline = '2px dashed #2e9e3e';
      box.style.outlineOffset = '-1px';
    }
  }
  function dynCenter(c) {
    if (c !== undefined) dcLast = c; else c = dcLast;
    dcMapClear();
    document.querySelectorAll('.' + DC_CLASS).forEach((x) => x.remove());
    document.querySelectorAll('a[data-gwdc]').forEach((a) => { a.style.outline = ''; a.style.outlineOffset = ''; a.removeAttribute('data-gwdc'); a.title = ''; });
    if (!GW_SETTINGS.dynCenter || GW_SETTINGS.dcCoord || !c) return;   // у координатора — своя панель (часть 28)
    // только живой бой: в записи («Воспроизведение», ссылка с &t=ход) и в законченном бою нет таймера хода
    if (!document.getElementById('ticker') || /[?&]t=\d+/.test(location.search)) return;
    const red = dcFighters('red'), blue = dcFighters('blue');
    if (!red.length || !blue.length) return;
    // ник того, кто сейчас в игре, — прямо из шапки страницы (у каждого игрока свой), запасной — сохранённый
    const hp = document.getElementById('hpheader');
    const ha = hp && hp.parentNode && hp.parentNode.querySelector('a[href="/me.php"], a[href*="info.php?id="]');
    const me = norm((ha && ha.textContent.trim()) || GW_ME.nick);
    let meIn = me ? (red.some((f) => norm(f.name) === me) ? 'red' : blue.some((f) => norm(f.name) === me) ? 'blue' : null) : null;
    // только что убит в этом бою («now <ник> is dead!») — заходить уже не будешь; запоминаем по бою,
    // потому что строка уходит из показанных последних ходов
    if (!meIn && me) {
      const dead = jget('gw_dc_dead', {});
      if (!dead[bid] && [...document.querySelectorAll('.warlog_deathline b')].some((b) => norm(b.textContent) === me)) {
        const now = Date.now();
        Object.keys(dead).forEach((k) => { if (now - dead[k] > 2 * 86400000) delete dead[k]; });
        dead[bid] = now;
        jset('gw_dc_dead', dead);
      }
      if (dead[bid]) meIn = (c.sides && c.sides[me]) || 'dead';
    }
    if (meIn) return;                                        // ты уже в бою (или убит) — считать нечего
    // сторона своего синдиката (или где ты сам) — выбирать нечего; иначе — кнопки «пойду за …»
    // своим считаем бой, только если сторона — синдикат (с союзом), а не сборная ничейного объекта
    const ours = (sd) => c.synds[sd].includes(MY_SYND) && !(c.free && c.free[sd]);
    const fixed = (ours('red') ? 'red' : ours('blue') ? 'blue' : null);
    const side = fixed || dcSideGet() || 'red';
    const redMax = Math.max(...red.map((f) => f.pos)), blueMin = Math.min(...blue.map((f) => f.pos));
    // центр берём со схемы боя (там он отмечен), иначе считаем: дробный — от нуля (0,5 → 1; −8,5 → −9)
    const half2 = (redMax + blueMin) / 2;
    const center = dcFromMap(red.concat(blue)) ?? (half2 < 0 ? -Math.ceil(-half2) : Math.ceil(half2));
    const cs = [center];
    const fmt = (x) => (x < 0 ? '−' : '') + Math.abs(x);
    const nm = (e, q) => esc(e.name) + (q ? '?' : '');
    const enemies = side === 'red' ? blue : red;

    const div = document.createElement('div');
    div.className = DC_CLASS;
    div.style.cssText = 'margin:4px auto;padding:5px 8px;max-width:640px;box-sizing:border-box;font-size:9pt;line-height:1.35;' +
      'text-align:center;background:#f5fff5;border:1px solid #99cc99;border-radius:4px;';
    const btn = (sd, label) => '<a href="#" data-side="' + sd + '" style="display:inline-block;margin:0 2px;padding:2px 8px;border-radius:10px;' +
      'text-decoration:none;font-weight:bold;border:1px solid ' + (sd === 'red' ? '#cc6666' : '#6677cc') + ';' +
      (side === sd ? 'color:#fff;background:' + (sd === 'red' ? '#b03030' : '#30449e') : 'color:' + (sd === 'red' ? '#990000' : '#000099') + ';background:#fff') +
      '">' + label + '</a>';
    // в бою своего синдиката сторона известна — строку «за …» не показываем
    let html = fixed ? '' : '<div><b>🎯 При входе</b> пойду ' + btn('red', '⬅ за красных') + btn('blue', 'за синих ➡') + '</div>';

    if (!dcDead()) {
      const rg = dcRange();
      if (!rg.r) {
        html += '<div style="color:#aa6600;font-size:8pt">' + esc(rg.need) + ' (или впиши дальность в настройках скрипта)</div>';
      } else {
        const x = dcReach(rg.r, side, cs, enemies);
        x.yes.forEach((e) => {
          e.a.setAttribute('data-gwdc', '1');
          e.a.style.outline = '2px solid #2e9e3e';
          e.a.style.outlineOffset = '1px';
          e.a.title = 'Достанешь при входе';
        });
        // гос. оружие в синд. бою — красным; гос. пистолет — оранжевым (бывает нужен, чтобы сломать ДЦ)
        const wc = rg.gov ? 'color:#cc0000;font-weight:bold' : rg.pistol ? 'color:#c06000;font-weight:bold' : 'color:#666';
        html += '<div>' + (fixed ? '🎯 ' : '') + 'дальность <b>' + rg.r + '</b>' + (rg.how ? ' <span style="' + wc + '">(' + esc(rg.how) + ')</span>' : '') + '</div>';
        if (rg.gov) html += '<div style="color:#cc0000;font-weight:bold">⚠ надето гос. оружие</div>';
        else if (rg.pistol) html += '<div style="color:#c06000">пистолет — годится, только если нужно сломать ДЦ</div>';
        // расстояния до врагов после входа: ближние первыми, достанешь — зелёным
        const sp = x.spots[0];
        const list = enemies.map((e) => ({ e, d: Math.abs(e.pos - sp) })).sort((a, b) => a.d - b.d);
        html += '<div style="margin-top:2px">' + list.map(({ e, d }) => '<span style="white-space:nowrap;' +
          (d <= rg.r ? 'color:#2e7d32;font-weight:bold' : 'color:#888') + '">' + esc(e.name) + ' ' + d + '</span>').join(' · ') + '</div>';
        if (!x.yes.length) html += '<div style="color:#cc0000">никого не достанешь: нужна дальность ' + x.near + '+</div>';
        try { dcMapDraw(sp, center, side, x.yes, red.concat(blue)); } catch (e) { /* схема необязательна */ }
      }
    }
    div.innerHTML = html;
    div.addEventListener('click', (e) => {
      e.stopPropagation();
      const a = e.target.closest('a[data-side]');
      if (!a) return;
      e.preventDefault();
      dcSideSet(a.getAttribute('data-side'));
      dynCenter();
    });
    dcPlace(div);
    if (dcObs) dcObs.takeRecords();                        // свои правки схемы не считаем обновлением страницы
  }

  main();

  // ПК-версия обновляет лог и списки бойцов без перезагрузки страницы (кнопка «Обновить» / таймер хода) — пересчитываем после этого
  const pcLog = document.getElementById('chatlog_block0');
  let mt = null;
  const mo = dcObs = new MutationObserver((recs) => {
    if (recs.every((r) => r.target.closest && r.target.closest('.' + DC_CLASS + ', .' + BADGE_CLASS))) return;
    clearTimeout(mt); mt = setTimeout(main, 300);
  });
  if (pcLog) mo.observe(pcLog, { childList: true, subtree: true });
  ['left_users_block0', 'right_users_block0', 'battle_area_block0'].forEach((id) => { const el = document.getElementById(id); if (el) mo.observe(el, { childList: true }); });
});

// ======================================================================
// 6. Аренда с базы: красная плашка «Верни БелАЗ» рядом с HP на всех страницах
// ======================================================================
// Состояние берётся со страницы базы синдиката: если БелАЗ есть в списке
// «Или вернуть арендованный предмет» — он у тебя; если нет — вернул.
gwPart('Аренда с базы: красная плашка «Верни БелАЗ» рядом с HP на всех страниц', function () {
  'use strict';
  if (!GW_SETTINGS.rentAlert) return;

  const KEY = 'gw_rent_out'; // {names:[…], since: ms, base: id}
  const WATCH = (GW_CONFIG.rentWatch || []).filter(Boolean);
  if (!WATCH.length) return;
  const escRe = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const RE = new RegExp(WATCH.map(escRe).join('|'), 'i');
  const watchName = (t) => (WATCH.find((w) => t.toLowerCase().indexOf(w.toLowerCase()) !== -1) || t);

  const get = () => { try { return JSON.parse(localStorage.getItem(KEY)); } catch (e) { return null; } };
  const set = (v) => { try { gwSet(KEY, JSON.stringify(v)); } catch (e) {} };
  const del = () => { try { localStorage.removeItem(KEY); } catch (e) {} };

  // ---- Где взять базу для ссылки: из меню игры («База синдиката #3965») ----
  function baseIdFromMenu() {
    for (const a of document.querySelectorAll('a[href*="/object.php?id="]')) {
      if (/База синдиката/.test(a.textContent)) return (a.getAttribute('href').match(/id=(\d+)/) || [])[1];
    }
    return null;
  }
  function mark(names) {
    const cur = get();
    set({ names, since: (cur && cur.since) || Date.now(), base: (cur && cur.base) || baseIdFromMenu() });
  }

  // ---- Страница своей базы ----
  // БелАЗ в списке «вернуть арендованный предмет» — он у нас.
  // Нет в списке: если он стоит на полке базы — вернули; иначе (например, надет в слот
  // «Транспорт», тогда кнопки «Вернуть» нет) — ничего не меняем, решает инвентарь.
  const objId = (location.search.match(/[?&]id=(\d+)/) || [])[1];
  const storage = location.pathname.startsWith('/object.php') && document.getElementById('base_storage');
  if (storage && new RegExp('База синдиката #' + GW_CONFIG.syndId + '(?!\\d)').test(document.body.textContent)) {
    const retFlag = document.querySelector('form input[name="base_return"]');
    const sel = retFlag && retFlag.form && retFlag.form.querySelector('select');
    const names = sel ? [...sel.options]
      .map((o) => o.textContent.replace(/\s*\(\d+\/\d+\)\s*$/, '').trim())
      .filter((n) => RE.test(n)) : [];
    const onShelf = [...storage.querySelectorAll('a[href*="item.php"]')].some((a) => RE.test(a.textContent));
    if (names.length) { mark(names); const c = get(); c.base = objId; set(c); }
    else if (onShelf) del();

    // Нажали «взять в аренду» у БелАЗа — отмечаем сразу (переход не трогаем)
    storage.addEventListener('click', (e) => {
      const a = e.target.closest && e.target.closest('a[href*="base_takerent=1"]');
      const item = a && a.closest('tr') && a.closest('tr').querySelector('a[href*="item.php"]');
      if (item && RE.test(item.textContent)) { mark([item.textContent.trim()]); const c = get(); c.base = objId; set(c); }
    }, true);
  }

  // ---- Инвентарь (items.php и всплывающий «рюкзак» в мобильной шапке) ----
  // Здесь видно всё, что у персонажа: и надетое, и в рюкзаке. Есть БелАЗ — он у нас, нет — вернули.
  function checkInventory(root) {
    if (!root || !root.querySelector('#items_short_header')) return; // инвентарь ещё не загружен
    const who = root.querySelector('#npc_users_list');
    if (who && /\[NPC\]/.test(who.textContent)) return; // открыт инвентарь NPC, а не свой
    const found = [];
    const slot = root.querySelector('#slot_transport');
    if (slot && RE.test(slot.getAttribute('data-content') || '')) found.push(slot.getAttribute('data-content').replace(/\s*\[\d+\/\d+\]\s*$/, ''));
    for (const a of root.querySelectorAll('[id^="itemname_"] a, [id^="slot_"] a[itemtype]')) {
      if (RE.test(a.textContent)) found.push(a.textContent.trim());
    }
    if (found.length) mark([...new Set(found)]);
    else del();
    render();
  }
  if (location.pathname.startsWith('/items.php') && !/[?&]nid=\d/.test(location.search)) {
    const body = document.getElementById('itemsbody');
    if (body) {
      checkInventory(body);
      // надел / снял предмет — игра перезагружает #itemsbody без перехода
      let t = 0;
      new MutationObserver(() => { clearTimeout(t); t = setTimeout(() => checkInventory(body), 100); })
        .observe(body, { childList: true });
    }
  }
  const pda = document.getElementById('pdaitemsbar');
  if (pda) {
    let t = 0;
    new MutationObserver(() => { clearTimeout(t); t = setTimeout(() => checkInventory(pda), 100); })
      .observe(pda, { childList: true });
  }

  // ---- Плашка рядом с HP ----
  function render() {
    const hp = document.getElementById('hpheader');
    let el = document.getElementById('gw-rent-alert');
    const st = get();
    if (!hp || !st || !st.names || !st.names.length) { if (el) el.remove(); return; }
    if (!el) {
      if (!document.getElementById('gw-rent-css')) {
        const css = document.createElement('style');
        css.id = 'gw-rent-css';
        css.textContent = '#gw-rent-alert{display:inline-block;margin-left:6px;padding:1px 6px;border-radius:3px;' +
          'background:#cc0000;color:#fff!important;font:bold 8pt verdana,arial;text-decoration:none!important;' +
          'white-space:nowrap;vertical-align:1px;animation:gwRentPulse 1.6s ease-in-out infinite}' +
          '@keyframes gwRentPulse{50%{opacity:.55}}';
        document.head.appendChild(css);
      }
      el = document.createElement('a');
      el.id = 'gw-rent-alert';
      // мобильная шапка по нажатию уводит на /me.php — не даём клику уйти выше
      el.addEventListener('click', (e) => e.stopPropagation());
      hp.parentNode.insertBefore(el, hp.nextSibling);
    }
    const what = [...new Set(st.names.map(watchName))].join(', ');
    const min = Math.max(0, Math.round((Date.now() - (st.since || Date.now())) / 60000));
    el.textContent = '⚠ Верни ' + what;
    el.title = 'Взят ' + (min < 60 ? min + ' мин' : Math.floor(min / 60) + ' ч ' + (min % 60) + ' мин') + ' назад. Нажми, чтобы открыть базу';
    el.href = '/object.php?id=' + (st.base || '');
    if (!st.base) el.removeAttribute('href');
  }
  render();
  // Вернул в другой вкладке — плашка пропадает и здесь
  window.addEventListener('storage', (e) => { if (e.key === KEY) render(); });
});

// ======================================================================
// 7. Складские рейды: показываем только выбранные типы (вкладки)
// ======================================================================
// Вкладка остаётся видна, если она выбрана, открыта сейчас или в ней есть
// объекты в разработке — «Теневой бизнес (2)». Ничего не выбрано — видно всё.
gwPart('Складские рейды: показываем только выбранные типы', function () {
  'use strict';
  if (!GW_SETTINGS.opsFamFilter) return;
  if (!location.pathname.startsWith('/ops.php')) return;
  const bar = document.getElementById('optabs');
  if (!bar) return;
  // После разведки / налёта игра заново вставляет вкладки (#optabs), поэтому список берём каждый раз
  const getTabs = () => [...bar.querySelectorAll('a[href*="fam="]')]
    .filter((a) => /cls=warehouse/.test(a.getAttribute('href')));
  if (getTabs().length < 2) return; // не складские рейды (у поиска трофеев свои вкладки)

  const KEY = 'gw_ops_fams';
  const famOf = (a) => (a.getAttribute('href').match(/fam=(\w+)/) || [])[1];
  const nameOf = (a) => a.textContent.replace(/\s*\(\d+\)\s*$/, '').trim();
  const busy = (a) => /\(\d+\)\s*$/.test(a.textContent); // есть объекты в разработке
  let chosen;
  try { chosen = new Set(JSON.parse(localStorage.getItem(KEY)) || []); } catch (e) { chosen = new Set(); }
  const save = () => { try { gwSet(KEY, JSON.stringify([...chosen])); } catch (e) {} };
  let edit = false;

  const css = document.createElement('style');
  css.textContent =
    '.gwfam{font-size:8pt;color:#669966;text-align:right;margin:-3px 0 5px}' +
    '.gwfam a{color:#336633;border-bottom:1px dashed;text-decoration:none;cursor:pointer;margin-left:6px}' +
    '#optabs.gwfamedit a{opacity:.45}' +
    '#optabs.gwfamedit a.gwfamon{opacity:1;box-shadow:inset 0 0 0 2px #339933}' +
    '#optabs a.gwfambusy{box-shadow:inset 0 -2px 0 #cc9900}' +
    '#optabs a.gwfamhid{box-shadow:inset 0 0 0 2px #cc0000}' +
    '.gwfam .gwfamwarn{display:block;color:#cc0000;font-weight:bold;text-align:left;margin-bottom:2px}' +
    '.gwfam .gwfamwarn a{color:#336633;font-weight:normal}';
  document.head.appendChild(css);

  const info = document.createElement('div');
  info.className = 'gwfam';
  bar.parentNode.insertBefore(info, bar.nextSibling);

  function apply() {
    const tabs = getTabs();
    bar.classList.toggle('gwfamedit', edit);
    let shown = 0;
    for (const a of tabs) {
      const f = famOf(a);
      a.classList.toggle('gwfamon', chosen.has(f));
      // вкладка с объектами в разработке, но не из выбранных — подчёркнута жёлтым
      a.classList.toggle('gwfambusy', !edit && chosen.size > 0 && !chosen.has(f) && busy(a));
      const show = edit || !chosen.size || chosen.has(f) || busy(a) || a.classList.contains('opon');
      // Открыт тип не из выбранных (игра без активных заданий открывает первую вкладку) — красная рамка
      a.classList.toggle('gwfamhid', !edit && chosen.size > 0 && !chosen.has(f) && a.classList.contains('opon'));
      a.style.display = show ? '' : 'none';
      if (show) shown++;
    }
    info.innerHTML = '';
    if (edit) {
      info.append('нажимай на типы, которые нужны');
      info.appendChild(link('готово', () => { edit = false; apply(); }));
    } else {
      const cur = tabs.find((a) => a.classList.contains('opon'));
      if (cur && chosen.size && !chosen.has(famOf(cur))) {
        // Предупреждение + быстрые ссылки на выбранные типы (обычный переход по вкладке, по нажатию)
        const warn = document.createElement('span');
        warn.className = 'gwfamwarn';
        warn.append('⚠ открыт скрытый тип: ' + nameOf(cur) + ' →');
        for (const a of tabs.filter((x) => chosen.has(famOf(x)))) {
          const go = document.createElement('a');
          go.href = a.getAttribute('href');
          go.textContent = nameOf(a);
          warn.append(' ', go);
        }
        info.appendChild(warn);
      }
      info.append(chosen.size ? 'типы: ' + tabs.filter((a) => chosen.has(famOf(a))).map(nameOf).join(', ')
                              : 'показаны все типы');
      info.appendChild(link(chosen.size ? 'изменить' : 'выбрать', () => { edit = true; apply(); }));
      if (chosen.size) info.appendChild(link('все', () => { chosen.clear(); save(); apply(); }));
    }
  }
  function link(text, fn) {
    const a = document.createElement('a');
    a.textContent = text;
    a.addEventListener('click', (e) => { e.preventDefault(); fn(); });
    return a;
  }

  // В режиме выбора нажатие на вкладку не открывает её, а отмечает
  bar.addEventListener('click', (e) => {
    if (!edit) return;
    const a = e.target.closest && e.target.closest('a[href*="fam="]');
    if (!a || !getTabs().includes(a)) return;
    e.preventDefault();
    e.stopPropagation();
    const f = famOf(a);
    if (chosen.has(f)) chosen.delete(f); else chosen.add(f);
    save();
    apply();
  }, true);

  apply();
  // Игра подменила вкладки после действия — применяем фильтр заново
  // (следим только за составом вкладок; наши правки стилей наблюдатель не будит)
  new MutationObserver(apply).observe(bar, { childList: true });
});

// ======================================================================
// 8. Бой: подсветка целей под «кровотечением»
// ======================================================================
// Навык автоматов: после попадания в голову или крита (в логе — курсив) цель 2 хода
// получает увеличенный урон. В своём бою (b.php) подсвечиваем врагов, по которым так
// попал кто-то из наших; при наблюдении (warlog.php) — цели обеих сторон.
// Каждое такое попадание — отдельный экземпляр кровотечения со своим сроком.
// Показываем до 2 самых длинных: полная капля — 2 хода, половина — 1 ход;
// все экземпляры — во всплывающей подсказке. Тип оружия стрелка: иконка в строке оружия (мобильная карточка),
// иначе название оружия из лога, фигурка на схеме, первая иконка карточки (на ПК это прокачанный навык, а не оружие).
// GW_BLEED(uid) — готовые капли для сводки координатора.
var GW_BLEED = gwPart('Бой: подсветка целей под «кровотечением»', function () {
  'use strict';
  if (!GW_SETTINGS.bleedMark) return;
  const WATCH = /^\/warlog\.php/.test(location.pathname);
  if (!WATCH && !/^\/b0\/b\.php/.test(location.pathname)) return;

  const bid = (location.search.match(/[?&]bid=(\d+)/) || [])[1] ||
    ((document.querySelector('form input[name=bid]') || {}).value) || '';
  if (!bid) return;
  const KEY = 'gw_bleed_' + bid;
  const DURATION = 2;                // ходов действия
  const MAX_ICONS = 2;               // сколько самых длинных экземпляров показывать
  const HEAD_RE = /в\s+(голов|лоб|реп|башк|череп|макушк|затыл|висок|виск|лиц|морд|глаз|нос|челюст|ух)/i;
  const norm = (t) => (t || '').replace(/ /g, ' ').replace(/\s+/g, ' ').trim();
  const jget = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } };
  const jset = (k, v) => { try { gwSet(k, JSON.stringify(v)); } catch (e) {} };

  // старые бои чистим раз в загрузку (и общий словарь «оружие → тип» из версии 3.5 — он не нужен)
  try {
    localStorage.removeItem('gw_wtypes');
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i);
      if (k && k.startsWith('gw_bleed_') && k !== KEY) {
        const v = jget(k, null);
        if (!v || Date.now() - (v.t || 0) > 86400000) localStorage.removeItem(k);
      }
    }
  } catch (e) {}

  // ---- Стороны: имя → uid ----
  const nameOf = (a) => norm((a.querySelector('b') || a).textContent);
  function columnLinks(title) { // ПК b.php: колонка под заголовком «Друзья» / «Враги»
    for (const b of document.querySelectorAll('td b')) {
      if (norm(b.textContent) !== title) continue;
      const td = b.closest('td');
      const next = td && td.parentNode.nextElementSibling;
      const col = next && next.cells && next.cells[td.cellIndex];
      if (col) return [...col.querySelectorAll('a[id^="userheader"]')];
    }
    return [];
  }
  function toMap(links) { const m = {}; for (const a of links) m[nameOf(a)] = a.id.replace('userheader', ''); return m; }
  function sides() {
    if (WATCH) { // warlog: мобильная — всплывашки, ПК — колонки
      return {
        A: toMap(document.querySelectorAll('#left_list_div a[id^="userheader"], #left_users_block0 a[id^="userheader"]')),
        B: toMap(document.querySelectorAll('#right_list_div a[id^="userheader"], #right_users_block0 a[id^="userheader"]')),
      };
    }
    const f = [...document.querySelectorAll('#friends_list_div a[id^="userheader"]')];
    const e = [...document.querySelectorAll('#enemies_list_div a[id^="userheader"]')];
    return { A: toMap(f.length ? f : columnLinks('Друзья')), B: toMap(e.length ? e : columnLinks('Враги')) };
  }

  let cardCache = null; // на время одного разбора лога: карточку каждого бойца ищем один раз
  function cardsOf(uid) {
    if (cardCache && cardCache.has(uid)) return cardCache.get(uid);
    const out = [];
    for (const a of document.querySelectorAll('[id="userheader' + uid + '"]')) {
      let el = a.parentNode;
      while (el && el !== document.body) {
        if (el.querySelectorAll('[id^="userheader"]').length > 1) break;
        if (/HP:\s*\d/.test(el.innerHTML)) { out.push(el); break; }
        el = el.parentNode;
      }
    }
    if (cardCache) cardCache.set(uid, out);
    return out;
  }

  // Оружие бойца в этом бою: в мобильных карточках у каждого оружия своя иконка.
  // Тип берём у конкретного бойца, а не по названию: один и тот же ПР-23 бывает разного типа.
  function weaponsOf(uid) {
    const ws = {};
    for (const card of cardsOf(uid)) {
      for (const img of card.querySelectorAll('img[src*="/wargroup/skill_combat_"]')) {
        const tr = img.closest('tr');
        const a = tr && tr.querySelector('a[href*="item.php"]');
        const t = (img.getAttribute('src').match(/skill_combat_(\w+)/) || [])[1];
        if (a && t && t !== 'grenade') ws[norm(a.textContent)] = t;
      }
    }
    return ws;
  }

  // Основное оружие бойца — первая иконка навыка в карточке (кроме гранаты и «владения вашим оружием»)
  function fighterType(uid) {
    for (const card of cardsOf(uid)) {
      for (const img of card.querySelectorAll('img[src*="skill_combat_"]')) {
        const src = img.getAttribute('src');
        if (/grenade/.test(src) || /владения/.test(img.getAttribute('title') || '')) continue;
        return (src.match(/skill_combat_(\w+)/) || [])[1];
      }
    }
    return '';
  }

  function logHtml() {
    if (!WATCH) { const l = document.getElementById('battlelog_div0'); return l ? l.innerHTML : ''; }
    const blocks = [...document.querySelectorAll('div[class^="warlog_turn"]')];
    if (blocks.length) return blocks.map((b) => b.innerHTML).join('<br>');
    const pc = document.getElementById('chatlog_block0');
    return pc ? pc.innerHTML : '';
  }

  function currentTurn(maxLog) {
    const inp = document.querySelector('form[name=battleform] input[name=turn]');
    const v = inp ? parseInt(inp.value, 10) : NaN;
    if (!isNaN(v)) return v;
    const w = (typeof unsafeWindow !== 'undefined' ? unsafeWindow : window);
    if (!WATCH && w.battle_turn) return +w.battle_turn;
    return maxLog + 1; // идёт ход, следующий за последним в логе
  }

  // ---- Разбор лога ----
  let sd = sides();
  function scan() {
    const st = gwObj(jget(KEY, { t: 0 })), was = JSON.stringify([st.inst, st.team]);
    for (const k of ['inst', 'team']) {                  // чужой вид записи не разбираем
      st[k] = gwObj(st[k]);
      for (const n of Object.keys(st[k])) { const v = st[k][n]; if (!v || typeof v !== 'object' || (k === 'inst' && (typeof v.n !== 'string' || !gwNum(v.turn)))) delete st[k][n]; }
    }
    // Экземпляры: ключ «ход|стрелок|цель|выстрел#N» → {n: цель, turn}. Ключ стабилен между
    // разборами одного и того же лога, поэтому повторный разбор не удваивает экземпляры.
    delete st.hits; // формат до версии 4.1: один ход на цель
    const seenKeys = {};
    // Запоминаем бойцов: сторона и оружие. Выбывший пропадает из списка, а его попадания ещё в логе
    // В своём бою A — «друзья», в наблюдении A — левая сторона. Если наша команда справа, при переходе
    // стороны меняются местами: переворачиваем и запомненных выбывших, иначе убитый окажется «союзником»
    // своей цели и его последние попадания потеряются. Направление узнаём по тем, кто ещё в списках.
    let same = 0, flipped = 0;
    for (const side of ['A', 'B']) {
      for (const name of Object.keys(sd[side])) if (st.team[name]) { if (st.team[name].s === side) same++; else flipped++; }
    }
    if (flipped > same) for (const f of Object.values(st.team)) f.s = f.s === 'A' ? 'B' : 'A';
    cardCache = new Map();
    const fig = GW_BT.figures();
    for (const side of ['A', 'B']) {
      for (const [name, uid] of Object.entries(sd[side])) {
        const old = st.team[name] || {};
        const ws = weaponsOf(uid);
        st.team[name] = { s: side, w: fig[name] || fighterType(uid) || old.w || '', ws: Object.keys(ws).length ? ws : (old.ws || {}) };
      }
    }
    cardCache = null;
    let maxTurn = 0;
    for (const seg of logHtml().split(/<br\s*\/?>/i)) {
      const tm = seg.match(/turn:\s*(\d+)/) || seg.match(/#(\d+)\s*:/);
      if (!tm) continue;
      const turn = +tm[1];
      if (turn > maxTurn) maxTurn = turn;
      const di = seg.indexOf('warlog_damage');
      if (di < 0 || /talk\s*-/.test(seg)) continue;
      const pre = seg.slice(0, di);
      const open = pre.lastIndexOf('('), close = pre.lastIndexOf(')');
      if (open < 0 || close < open) continue;
      const inner = pre.slice(open + 1, close);
      const innerText = norm(inner.replace(/<[^>]+>/g, ''));
      if (!/<i>/i.test(inner) && !HEAD_RE.test(innerText)) continue; // нет ни крита, ни головы
      const bs = [...gwFrag(pre.slice(0, open)).querySelectorAll('b')].map((b) => norm(b.textContent)).filter(Boolean);
      if (bs.length < 2) continue;
      const shooter = st.team[bs[0]], target = st.team[bs[bs.length - 1]];
      if (!shooter || !target || shooter.s === target.s) continue;
      if (!WATCH && shooter.s !== 'A') continue; // в своём бою — только попадания наших
      const weapon = norm(innerText.split(/,\s*(?=\d)/)[0]);
      if (((shooter.ws || {})[weapon] || GW_WRANGE.type(weapon) || shooter.w) !== 'auto') continue;
      const tn = bs[bs.length - 1];
      // одинаковые строки в одном ходе (два одинаковых выстрела) — разные экземпляры
      const base = turn + '|' + bs[0] + '|' + tn + '|' + innerText;
      seenKeys[base] = (seenKeys[base] || 0) + 1;
      st.inst[base + '#' + seenKeys[base]] = { n: tn, turn, by: bs[0] }; // by — кто наложил
    }
    const cur = currentTurn(maxTurn);
    // истёкшие экземпляры больше не нужны
    for (const [k, v] of Object.entries(st.inst)) if (v.turn + DURATION < cur) delete st.inst[k];
    // пишем, только если что-то изменилось (и раз в 10 минут — чтобы запись не сочли старой)
    if (JSON.stringify([st.inst, st.team]) !== was || !(Date.now() - gwNum(st.t) < 600000)) { st.t = Date.now(); jset(KEY, st); }
    return { st, cur };
  }

  // Капля: полная — 2 хода, нижняя половина залита — 1 ход
  const DROP = 'M6 1C6 1 1 7.5 1 10.5a5 5 0 0 0 10 0C11 7.5 6 1 6 1z';
  const dropSvg = (n) => '<svg width="10" height="13" viewBox="0 0 12 16" style="vertical-align:-2px">' +
    '<path d="' + DROP + '" fill="' + (n >= DURATION ? '#cc0000' : 'url(#gwBleedHalf)') + '" stroke="#cc0000" stroke-width="1.2"/></svg>';
  if (!document.getElementById('gwBleedHalf')) {
    const defs = document.createElement('div');
    defs.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden';
    defs.innerHTML = '<svg width="0" height="0"><defs><linearGradient id="gwBleedHalf" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset=".55" stop-color="#cc0000" stop-opacity="0"/><stop offset=".55" stop-color="#cc0000"/>' +
      '</linearGradient></defs></svg>';
    document.body.appendChild(defs);
  }

  // ---- Подсветка ----
  const css = document.createElement('style');
  css.textContent = '.gwbleed{background:#ffd9d9!important}' +
    '.gwbleedtag{margin-left:3px;white-space:nowrap}.gwbleedtag svg+svg{margin-left:1px}';
  document.head.appendChild(css);

  let state = scan(), left = {};
  const hodov = (n) => n + (n === 1 ? ' ход' : ' хода');
  const drops = (list) => list.slice(0, MAX_ICONS).map((x) => dropSvg(x.n)).join('');
  // Общая подсказка на все капли, по строке на каждый экземпляр (и на те, что сверх MAX_ICONS):
  //   Кровотечение ×3 (урон по цели увеличен)
  //   • 2 хода — Вася
  const tip = (list) => 'Кровотечение ×' + list.length + ' (урон по цели увеличен)\n' +
    list.map((x) => '• ' + hodov(x.n) + ' — ' + (x.by || '?')).join('\n');
  function paint() {
    const targets = WATCH ? Object.assign({}, sd.A, sd.B) : sd.B;
    left = {}; // uid → активные экземпляры {n: осталось ходов, …}, самые длинные первыми
    for (const inst of Object.values(state.st.inst)) {
      const n = inst.turn + DURATION - state.cur + 1;
      const uid = targets[inst.n];
      if (n >= 1 && n <= DURATION && uid) (left[uid] = left[uid] || []).push(Object.assign({}, inst, { n }));
    }
    for (const uid in left) left[uid].sort((a, b) => b.n - a.n || b.turn - a.turn);
    const tag = (el, list) => {
      if (!el) return;
      let t = el.querySelector(':scope > .gwbleedtag');
      if (!list) { if (t) t.remove(); return; }
      const title = tip(list);
      if (!t) { t = document.createElement('span'); t.className = 'gwbleedtag'; el.appendChild(t); }
      if (t.title === title) return; // без изменений — DOM не трогаем
      t.title = title; // ник — только в title, в разметку не попадает
      t.innerHTML = drops(list);
    };
    const mark = (el, on) => { if (el && el.classList.contains('gwbleed') !== !!on) el.classList.toggle('gwbleed', !!on); };
    // Свой список выбора цели
    for (const tr of document.querySelectorAll('tr[id^="tr_selector_"]')) {
      const uid = tr.id.replace('tr_selector_', '');
      mark(tr, left[uid]);
      const nameEl = tr.querySelector('[id^="a_selector_"]');
      if (nameEl) tag(nameEl.parentNode, left[uid]);
    }
    // Меню цели NPC
    for (const a of document.querySelectorAll('a[onclick*="sw=target2&tuid="]')) {
      const uid = (a.getAttribute('onclick').match(/tuid=(\d+)/) || [])[1];
      mark(a.closest('tr'), left[uid]);
      tag(a.parentNode, left[uid]);
    }
    // Карточки бойцов: все ссылки userheader собираем за один проход по странице
    const headers = {};
    for (const a of document.querySelectorAll('[id^="userheader"]')) (headers[a.id] || (headers[a.id] = [])).push(a);
    for (const uid of Object.values(targets)) {
      for (const a of headers['userheader' + uid] || []) tag(a.parentNode, left[uid]);
    }
  }
  paint();

  // Лог обновляется без перезагрузки — разбираем заново (только если менялся сам лог)
  const findLog = () => WATCH ? (document.getElementById('chatlog_block0') || document.querySelector('div[class^="warlog_turn"]')) : document.getElementById('battlelog_div0');
  let logEl = findLog();
  gwOnDom((muts) => {
    let changed = false;
    if (!logEl || !logEl.isConnected) {            // игра заменила блок лога целиком (или он только появился)
      const fresh = findLog();
      changed = !!fresh && fresh !== logEl;
      logEl = fresh;
    }
    if (changed || (logEl && muts.some((m) => logEl.contains(m.target) || m.target === logEl.parentNode))) { sd = sides(); state = scan(); }
    paint();
  }, 80, true);
  return (uid) => (left[uid] ? { tip: tip(left[uid]), html: drops(left[uid]) } : null);
});

// ======================================================================
// 9. Экономическая статистика (statlist.php): где продать / где купить
// ======================================================================
// Предметы (type=i): купить можно в любом секторе острова, поэтому порядок игры (по цене)
// не трогаем, а только фильтруем по острову — по умолчанию свой.
// Ресурсы:
// Красный [G] — сектор, где ты сейчас; оранжевый — соседние. Порядок: сначала свой сектор,
// потом соседние (по цене, при равной цене — по сектору, чтобы один сектор шёл подряд),
// потом остальное. Цена внутри групп — как у игры. Сортируется только открытая страница.
gwPart('Экономическая статистика: где продать / где купить', function () {
  'use strict';
  if (!location.pathname.startsWith('/statlist.php')) return;
  const PRICE_RE = /\$\s*([\d,]+)/;
  const ITEMS = /[?&]type=i(&|$)/.test(location.search);
  if (ITEMS ? !GW_SETTINGS.itemsIsland : !GW_SETTINGS.resSort) return;

  // Строки «объект | кол-во | цена» во всех таблицах страницы (продать / купить)
  const dataTables = () => {
    const out = new Map();
    for (const a of document.querySelectorAll('a[href*="object.php?id="]')) {
      const tr = a.closest('tr');
      if (!tr || tr.cells.length !== 3 || !PRICE_RE.test(tr.cells[2].textContent)) continue;
      if (!out.has(tr.parentNode)) out.set(tr.parentNode, []);
      const list = out.get(tr.parentNode);
      if (!list.includes(tr)) list.push(tr);
    }
    return out;
  };

  if (ITEMS) {
    const KEY = 'gw_items_island';
    let island = GW_CONFIG.island;
    try { island = localStorage.getItem(KEY) || GW_CONFIG.island; } catch (e) {}
    const islOf = (tr) => (tr.cells[0].textContent.match(/\[([A-Z]{1,2})\]/) || [])[1] || '';
    const groups = [...dataTables()].map(([body, rows]) => ({
      body, rows, bar: null,
      zebra: [rows[0].cells[0].className, (rows[1] || rows[0]).cells[0].className], // полосы игры
    }));
    for (const g of groups) {
      // Строка фильтра — над первой строкой с объектами
      const tr = document.createElement('tr');
      const td = document.createElement('td');
      td.colSpan = 3;
      td.style.cssText = 'font-size:8pt;color:#669966;padding:2px 5px;';
      tr.appendChild(td);
      g.body.insertBefore(tr, g.rows[0]);
      g.bar = td;
    }
    const link = (text, active, fn) => {
      const a = document.createElement('span');
      a.textContent = text;
      a.style.cssText = active ? 'font-weight:bold;color:#336633;margin:0 3px;' : 'cursor:pointer;border-bottom:1px dotted;margin:0 3px;';
      if (!active) a.addEventListener('click', (e) => { e.stopPropagation(); fn(); });
      return a;
    };
    const apply = () => {
      for (const g of groups) {
        let shown = 0, n = 0;
        for (const tr of g.rows) {
          const ok = island === 'all' || islOf(tr) === island;
          tr.style.display = ok ? '' : 'none';
          for (const c of tr.cells) c.className = g.zebra[n % 2]; // зебра по видимым строкам
          if (ok) { shown++; n++; }
        }
        g.bar.textContent = 'остров:';
        for (const v of ['G', 'Z', 'all']) {
          g.bar.append(link(v === 'all' ? 'все' : v, island === v, () => {
            island = v;
            try { gwSet(KEY, v); } catch (e) {}
            apply();
          }));
        }
        g.bar.append(' · ' + shown + '/' + g.rows.length);
      }
    };
    apply();
    return;
  }

  const colorOf = (tr) => {
    const el = tr.cells[0].querySelector('[style*="ff0404" i], [style*="ED7C02" i]');
    if (!el) return 2;
    return /ff0404/i.test(el.getAttribute('style')) ? 0 : 1; // 0 — свой сектор, 1 — соседний
  };
  // Сектор: в ПК-версии есть ссылка на карту (sx, sy); в мобильной координат нет
  const sectorOf = (tr) => {
    const a = tr.cells[0].querySelector('a[href*="map.php?sx="]');
    const m = a && a.getAttribute('href').match(/sx=(\d+)&sy=(\d+)/);
    return m ? m[1] + ':' + m[2] : '';
  };

  const css = document.createElement('style');
  css.textContent =
    'tr.gwres0 > td:first-child{box-shadow:inset 3px 0 0 #ff0404}' +
    'tr.gwres1 > td:first-child{box-shadow:inset 3px 0 0 #ED7C02}' +
    'tr.gwressec > td{border-top:1px dashed #ED7C02}' +
    '.gwrestag{font-size:7pt;color:#ED7C02;margin-left:4px;white-space:nowrap}';
  document.head.appendChild(css);

  const tables = new Set();
  for (const a of document.querySelectorAll('a[href*="object.php?id="]')) {
    const tr = a.closest('tr');
    if (tr && tr.cells.length === 3 && PRICE_RE.test(tr.cells[2].textContent)) tables.add(tr.parentNode);
  }

  for (const body of tables) {
    const rows = [...body.children].filter((tr) => tr.cells && tr.cells.length === 3 &&
      PRICE_RE.test(tr.cells[2].textContent) && tr.cells[0].querySelector('a[href*="object.php?id="]'));
    if (rows.length < 2) continue;
    const anchor = rows[rows.length - 1].nextSibling;
    // классы «зебры» игры — чтобы после сортировки полосы не сбились
    const zebra = [rows[0].cells[0].className, rows[1].cells[0].className];

    const items = rows.map((tr, i) => ({
      tr, i, g: colorOf(tr), sec: sectorOf(tr),
      price: parseInt((tr.cells[2].textContent.match(PRICE_RE) || [, '0'])[1].replace(/,/g, ''), 10),
    }));
    // Ранг цены — по исходному порядку игры (продажа — по убыванию, покупка — по возрастанию)
    const rank = new Map();
    for (const it of items) if (!rank.has(it.price)) rank.set(it.price, rank.size);
    // Первое появление сектора — чтобы соседние сектора шли в порядке лучшей цены
    const secFirst = new Map();
    for (const it of items) if (it.g === 1 && it.sec && !secFirst.has(it.sec)) secFirst.set(it.sec, it.i);

    items.sort((a, b) =>
      a.g - b.g ||
      rank.get(a.price) - rank.get(b.price) ||
      (a.g === 1 ? (secFirst.get(a.sec) ?? 1e9) - (secFirst.get(b.sec) ?? 1e9) : 0) ||
      a.i - b.i);

    let prevSec = null;
    items.forEach((it, n) => {
      body.insertBefore(it.tr, anchor);
      for (const td of it.tr.cells) td.className = zebra[n % 2];
      it.tr.classList.remove('gwres0', 'gwres1', 'gwressec');
      if (it.g < 2) it.tr.classList.add('gwres' + it.g);
      // соседний сектор сменился — пунктир сверху; координаты сектора — рядом с [G]
      if (it.g === 1 && it.sec && prevSec !== null && prevSec !== it.sec) it.tr.classList.add('gwressec');
      if (it.g === 1) prevSec = it.sec;
      if (it.g === 1 && it.sec && !it.tr.querySelector('.gwrestag')) {
        const t = document.createElement('span');
        t.className = 'gwrestag';
        t.textContent = it.sec.replace(':', '/');
        const g = it.tr.cells[0].querySelector('a[href*="map.php?sx="]');
        if (g) g.after(t);
      }
    });
  }
});

// ======================================================================
// 10. Чат: кнопка «автопрокрутка вкл / выкл»
// ======================================================================
// Игра при каждом обновлении чата прокручивает его вниз. Кнопка рядом с полем ввода
// (⇣ — прокрутка включена, ⏸ — выключена) запрещает это: чат остаётся там, где ты читаешь.
gwPart('Чат: кнопка «автопрокрутка вкл / выкл»', function () {
  'use strict';
  if (!GW_SETTINGS.chatScroll) return;
  const tl = document.getElementById('chattimeline');
  const say = document.getElementById('saytext');
  if (!tl || !say) return;

  const KEY = 'gw_chat_noscroll';
  let paused = false;
  try { paused = localStorage.getItem(KEY) === '1'; } catch (e) {}

  // Перехватываем прокрутку чата скриптами игры (scrollTop / scrollTo); пальцем и колёсиком — как обычно
  const desc = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollTop');
  const getTop = () => desc.get.call(tl);
  const setTop = (v) => desc.set.call(tl, v);
  try {
    Object.defineProperty(tl, 'scrollTop', {
      configurable: true,
      get: getTop,
      set(v) { if (!paused) setTop(v); },
    });
    for (const m of ['scrollTo', 'scroll', 'scrollBy']) {
      const orig = tl[m];
      if (typeof orig === 'function') tl[m] = function () { if (!paused) return orig.apply(tl, arguments); };
    }
  } catch (e) { /* не получилось — кнопка всё равно восстановит позицию после обновления */ }

  let userTop = null; // где читает игрок
  tl.addEventListener('scroll', () => { userTop = getTop(); }, { passive: true });
  // Чат обновился: на паузе возвращаем прежнее место (при первом заполнении — вниз)
  new MutationObserver(() => {
    if (!paused) return;
    if (userTop === null) userTop = tl.scrollHeight;
    setTop(userTop);
  }).observe(tl, { childList: true, subtree: true });

  // Кнопка рядом с полем ввода
  const td = document.createElement('td');
  td.style.cssText = 'cursor:pointer;padding:0 4px;white-space:nowrap;user-select:none;';
  const btn = document.createElement('span');
  btn.style.cssText = 'font-size:10pt;font-weight:bold;';
  td.appendChild(btn);
  const show = () => {
    btn.textContent = paused ? '⏸' : '⇣';
    btn.style.color = paused ? '#cc0000' : '#339933';
    td.title = paused ? 'Автопрокрутка чата выключена — нажми, чтобы включить' : 'Автопрокрутка чата включена — нажми, чтобы выключить';
  };
  td.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    paused = !paused;
    try { gwSet(KEY, paused ? '1' : '0'); } catch (e2) {}
    if (paused) userTop = getTop();
    else setTop(tl.scrollHeight); // включили — сразу к свежим сообщениям
    show();
  });
  show();
  const sayTd = say.closest('td');
  if (sayTd && sayTd.parentNode) sayTd.parentNode.insertBefore(td, sayTd.nextSibling);
  else say.after(td);
});

// ======================================================================
// 11. Поля сумм денег: подсказка с разделителями тысяч
// ======================================================================
// Перевод денег, доска объявлений, счёт и продажа недвижимости и т.п.: рядом с полем
// показываем введённую сумму как «1 250 000». Само значение поля не меняем — игра
// получает обычное число (в числовые поля пробел и не вписать).
gwPart('Поля сумм денег: подсказка с разделителями тысяч', function () {
  'use strict';
  if (!GW_SETTINGS.moneyHint) return;

  // Имена полей с суммами: amount (перевод), submitprice (доска), money_in / money_out / saleprice (недвижимость)…
  const NAME_RE = /^(amount|summa|sum|money(_in|_out)?|\w*price|cost)$/i;
  const fmt = (v) => {
    const d = String(v).replace(/[^\d]/g, '');
    return d ? d.replace(/^0+(?=\d)/, '').replace(/\B(?=(\d{3})+(?!\d))/g, ' ') : '';
  };

  function attach(inp) {
    if (inp.dataset.gwmoney) return;
    inp.dataset.gwmoney = '1';
    const hint = document.createElement('span');
    hint.style.cssText = 'font-size:8pt;color:#669966;margin-left:4px;white-space:nowrap;';
    const upd = () => {
      const f = fmt(inp.value);
      // для маленьких сумм подсказка не нужна
      hint.textContent = f.length > 3 ? '= ' + f : ''; // валюта бывает разной ($ / Гб), поэтому без знака
    };
    inp.addEventListener('input', upd);
    inp.addEventListener('change', upd);
    inp.after(hint);
    upd();
  }

  function scan() {
    for (const inp of document.querySelectorAll('input[name]')) {
      const t = (inp.getAttribute('type') || 'text').toLowerCase();
      if ((t === 'text' || t === 'number' || t === 'tel') && NAME_RE.test(inp.name)) attach(inp);
    }
  }
  scan();
  // формы, подгруженные без перезагрузки страницы
  gwOnDom(scan, 150);
});

// ======================================================================
// 12. Внешние ссылки
// ======================================================================
// • Лотерея (realty.php): кнопка «📊 статистика» → gwmod.ru/lottery/<свой ID>/ (новая вкладка).
// • Профиль (info.php, me.php): слова «Киллер», «Наемник», «Боевик» и накопленный синд. опыт
//   становятся ссылками на графики top-chart.php (rid 11/12/13/19), как у уровней в самой игре:
//   открываются окошком игры. ID — того персонажа, чья страница открыта (на главной — свой).
// Ничего не загружается само: окно или вкладка открываются только по нажатию.
gwPart('Внешние ссылки', function () {
  'use strict';
  if (!GW_SETTINGS.extLinks) return;
  const path = location.pathname;
  if (path !== '/realty.php' && path !== '/info.php' && path !== '/me.php') return;

  const style = document.createElement('style');
  style.textContent = '.gwext{color:inherit;text-decoration:none;border-bottom:1px dotted;cursor:pointer}' +
    '.gwlot{margin-left:8px;font-weight:normal;white-space:nowrap}';
  document.head.appendChild(style);

  // --- лотерея ---
  if (path === '/realty.php') {
    const td = [...document.querySelectorAll('td.greenbg')].find(t => t.textContent.trim() === 'Лотерея');
    if (td && GW_ME.id && !td.querySelector('.gwlot')) {
      const a = document.createElement('a');
      a.href = 'https://gwmod.ru/lottery/' + GW_ME.id + '/';
      a.target = '_blank'; a.rel = 'noopener';
      a.className = 'greenbutton gwlot';
      a.textContent = '📊 статистика';
      a.title = 'Статистика лотереи на gwmod.ru';
      td.appendChild(a);
    }
    return;
  }

  const pid = () => {
    const q = /[?&]id=(\d+)/.exec(location.search);
    if (path === '/info.php') return q ? +q[1] : 0;
    return /[?&]nid=/.test(location.search) ? 0 : GW_ME.id;   // на главной NPC — не трогаем
  };

  // Превращает часть текстового узла [from, from+len) в ссылку на график
  function linkify(node, from, len, rid, title) {
    const id = pid(); if (!id) return;
    const url = '/top-chart.php?id=' + id + '&rid=' + rid;
    const mid = node.splitText(from); mid.splitText(len);
    const a = document.createElement('a');
    a.href = url; a.className = 'gwext'; a.title = title;
    a.textContent = mid.nodeValue;
    a.addEventListener('click', e => {
      if (typeof window.pip_load !== 'function') return;          // нет окошка игры — обычный переход
      e.preventDefault();
      const top = a.getBoundingClientRect().top + window.scrollY;
      window.pip_load(url, 'center', Math.max(50, top - 80));
    });
    mid.parentNode.replaceChild(a, mid);
  }
  const texts = root => {
    const out = [], w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    while (w.nextNode()) if (!w.currentNode.parentNode.closest('a,script,style')) out.push(w.currentNode);
    return out;
  };

  const PROF = { 'Киллер': 11, 'Наемник': 12, 'Наёмник': 12, 'Боевик': 13 };
  function scan() {
    // профессии: ячейка вида «Киллер:»
    for (const td of document.querySelectorAll('td')) {
      if (td.dataset.gwext || td.querySelector('td')) continue;
      const m = /^(Киллер|Наемник|Наёмник|Боевик)\s*:$/.exec(td.textContent.trim());
      if (!m) continue;
      td.dataset.gwext = '1';
      const n = texts(td).find(t => t.nodeValue.includes(m[1]));
      if (n) linkify(n, n.nodeValue.indexOf(m[1]), m[1].length, PROF[m[1]], 'График: ' + m[1].toLowerCase());
    }
    // синд. опыт основного синдиката: «[ 52 (54,392,632) ]» — первое совпадение на странице
    if (!document.querySelector('a.gwext[href$="rid=19"]')) {
      for (const n of texts(document.body)) {
        // «[ » + <b>уровень</b> + « (опыт)»: на ПК внутри <nobr>, на мобильной — просто в ячейке
        const lvl = n.previousSibling, pre = lvl && lvl.previousSibling;
        if (!lvl || lvl.nodeType !== 1 || !/^\d+$/.test(lvl.textContent.trim())) continue;
        if (!pre || pre.nodeType !== 3 || !/\[\s*$/.test(pre.nodeValue)) continue;
        if (!/^\s*\(\s*[\d,]+\s*\)/.test(n.nodeValue)) continue;
        const holder = n.parentNode.closest('li,td,div');
        if (!holder || !/синдикат/i.test(holder.textContent)) continue;
        const m = /\(\s*([\d,]{4,})\s*\)/.exec(n.nodeValue);
        if (!m) continue;
        linkify(n, m.index + m[0].indexOf(m[1]), m[1].length, 19, 'График: синдикатный опыт');
        break;
      }
    }
  }
  scan();
  // главная на ПК подгружает вкладки без перезагрузки
  gwOnDom(scan, 200);
});

// ======================================================================
// 14. Outland: подсветка лута и покемонов (по мотивам MEGA COLORED OUTLAND, _InviS_ и Mr.Bonanno)
// ======================================================================
// Лут: рамка и свечение вокруг выбранных предметов на карте (своё вкл/выкл и цвет у каждого).
// Покемоны: плашки «1, 125%» над ботами. Одиночные — 4 ступени по силе (пороги и цвета
// настраиваются), группы из 2–3 — свой цвет, особые («Сложность…») — свой, остальные приглушаются.
// Настройки — ссылка «⚙ Подсветка лута и покемонов» под галочками («Поднимать все предметы» и т.д.),
// по нажатию открывается всплывающее окно настроек; хранятся в localStorage gw_outland.
// Старый скрипт MEGA COLORED OUTLAND лучше выключить, чтобы не раскрашивали оба.
gwPart('Outland: подсветка лута и покемонов', function () {
  'use strict';
  if (!GW_SETTINGS.outlandColors) return;
  if (!/^\/walk(\.\w+)?\.php$/.test(location.pathname)) return;

  const PATHS = ['images.gwars.io/q-bn/', 'images.gwars.io/q-new/'];
  const GROUPS = [
    ['npc',  'Торговцы',  '#FF0090'],
    ['top',  'Ценное',    '#FFC400'],
    ['buff', 'Баффы',     '#E040FB'],
    ['stim', 'Стимпаки',  '#18FFFF'],
    ['gren', 'Гранаты',   '#FF6D00'],
    ['heal', 'Лечение',   '#FF1744'],
    ['misc', 'Мелочи',    '#CFD8DC'],
    ['junk', 'Хлам',      '#A1887F'],
  ];
  // файл, название, группа, включён по умолчанию
  const ITEMS = [
    ['jay.png', 'Джей (покупает урожай)', 'npc', 1], ['gangster.gif', 'Боб (покупает урожай)', 'npc', 1],
    ['cash.gif', 'Сейф', 'top', 1], ['expbook.gif', 'Книга опыта', 'top', 1],
    ['box.gif', 'Ящик', 'top', 1], ['coconut.gif', 'Кокос', 'top', 1],
    ['mushroom.gif', 'Гриб', 'buff', 1], ['rwater.gif', 'Вода', 'buff', 1], ['energydrink.gif', 'Энергетик', 'buff', 1],
    ['stimpack_armour.gif', 'Стимпак брони', 'stim', 1], ['stimpack_armour_xl.gif', 'Стимпак брони XL', 'stim', 1],
    ['stimpack_iddqd.gif', 'Стимпак бессмертия', 'stim', 1], ['stimpack_iddqd_xl.gif', 'Стимпак бессмертия XL', 'stim', 0],
    ['stimpack_dmg.gif', 'Стимпак урона', 'stim', 0], ['stimpack_dmg_xl.gif', 'Стимпак урона XL', 'stim', 0],
    ['stimpack_spd.gif', 'Стимпак скорости', 'stim', 1],
    ['m84.gif', 'M84', 'gren', 1], ['l83a1.gif', 'L83 A1', 'gren', 1],
    ['weedset.gif', 'Трава', 'heal', 0], ['perch.gif', 'Рыба', 'heal', 1],
    ['bandage.gif', 'Бинт', 'heal', 1], ['travelkit.gif', 'Аптечка', 'heal', 1],
    ['coffee.gif', 'Кофе', 'misc', 0], ['maskp.gif', 'Маскировка', 'misc', 1],
    ['helmet2.gif', 'Шлем', 'junk', 0], ['heavyboots.gif', 'Ботинки', 'junk', 0], ['tbelt.gif', 'Пояс', 'junk', 1],
    ['hk53.gif', 'HK-53', 'junk', 0], ['old_rgd5.gif', 'Ржавая РГД-5', 'junk', 0],
  ];
  // Торговцы: файл → класс, который npcs() ставит на клетку по имени из данных карты («Bob [NPC]»)
  const NPC = { 'jay.png': 'gwjay', 'gangster.gif': 'gwbob' };
  const GCOL = Object.fromEntries(GROUPS.map(g => [g[0], g[2]]));

  // Цвета покемонов: одиночные — шкала «тепла» от жёлтого к бордовому,
  // группы — фиолетовый (другой тип угрозы), особые — бирюзовый
  const DEF = {
    border: 2, glow: true,
    anchor: 2,                 // мобильная версия: якорь крупнее во столько раз (1 — как в игре)
    sellSpot: true,            // отмечать клетку из строки «Вы можете продать урожай из схрона в …»
    hatches: true,             // показывать на карте скрытые люки (список HATCHES ниже)
    takeUnder: true,           // мобильная версия: кнопка «Взять» — сразу под стрелками навигации
    align: true,               // мобильная версия: сдвигать плашки вместе с картой, если она по центру широкого экрана
    items: Object.fromEntries(ITEMS.map(([f, , g, on]) => [f, { on: !!on, c: GCOL[g] }])),
    custom: [],
    pk: {
      size: 10, bold: true, dim: true, dimOpacity: 0.3,
      single: [
        { on: true, min: 120, bg: '#FFE082', fg: '#4E342E' },
        { on: true, min: 140, bg: '#FFB300', fg: '#3E2723' },
        { on: true, min: 160, bg: '#F4511E', fg: '#FFFFFF' },
        { on: true, min: 180, bg: '#B71C1C', fg: '#FFFFFF' },
      ],
      group: { on: true, min: 0, bg: '#7E57C2', fg: '#FFFFFF' },   // группы бывают только из 2–3
      special: { on: true, bg: '#00897B', fg: '#FFFFFF' },
    },
  };
  const KEY = 'gw_outland';
  const clone = o => JSON.parse(JSON.stringify(o));
  const merge = (d, s) => {
    if (Array.isArray(d)) return Array.isArray(s) ? d.map((x, i) => s[i] === undefined ? x : merge(x, s[i])) : d;
    if (d && typeof d === 'object') {
      const o = {};
      for (const k in d) o[k] = (s && s[k] !== undefined) ? merge(d[k], s[k]) : d[k];
      if (s && typeof s === 'object') for (const k in s) if (!(k in o)) o[k] = s[k];   // свои предметы
      return o;
    }
    return (typeof s === typeof d) ? s : d;
  };
  let cfg = clone(DEF);
  try { cfg = merge(clone(DEF), JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) {}
  // имя файла и цвет попадают в CSS и в адрес картинки: берём только то, что похоже на имя файла и на цвет
  const okFile = (f) => typeof f === 'string' && /^[\w.-]+\.(gif|png|jpg)$/i.test(f), okColor = (c) => typeof c === 'string' && /^#[0-9a-f]{3,8}$/i.test(c);
  cfg.custom = (Array.isArray(cfg.custom) ? cfg.custom : []).filter((c) => c && okFile(c.f));
  for (const c of cfg.custom) if (!okColor(c.c)) c.c = '#FFFFFF';
  for (const f of Object.keys(cfg.items)) {
    if (!okFile(f) || !cfg.items[f] || typeof cfg.items[f] !== 'object') delete cfg.items[f];
    else if (!okColor(cfg.items[f].c)) cfg.items[f].c = '#FFFFFF';
  }
  delete cfg.pk.group.max;   // поле «до N шт.» убрано: групп больше 3 не бывает
  if (cfg.pk.single[3] && cfg.pk.single[3].min === 200) cfg.pk.single[3].min = 180;   // старый порог по умолчанию (сильнее 180% не бывает)

  // ---------- лут: по одному CSS-правилу на цвет ----------
  const lootStyle = document.createElement('style');
  lootStyle.id = 'gw-outland-loot';
  (document.head || document.documentElement).appendChild(lootStyle);
  // Якорь на мобильной карте (#pda_walking_table есть только в мобильной вёрстке): увеличиваем
  // через transform — сетка карты не сдвигается, а нажимать по увеличенному якорю удобнее
  function anchorCss() {
    const k = Math.max(1, Math.min(4, +cfg.anchor || 1));
    if (k === 1) return '';
    return '\n' + PATHS.map(p => `#pda_walking_table img[src$="${p}anchor.gif"]`).join(',') +
      `{transform:scale(${k});position:relative;z-index:5}`;
  }
  let lootCss = null;
  function applyLoot() {
    const byColor = new Map();
    const add = (f, c) => {
      if (!byColor.has(c)) byColor.set(c, []);
      if (NPC[f]) byColor.get(c).push('img.' + NPC[f]);
      for (const p of PATHS) byColor.get(c).push(`img[src$="${p}${f}"]`);
    };
    for (const f in cfg.items) if (cfg.items[f] && cfg.items[f].on && okFile(f) && okColor(cfg.items[f].c)) add(f, cfg.items[f].c);
    for (const c of cfg.custom) if (c && c.on && okFile(c.f) && okColor(c.c)) add(c.f, c.c);
    const b = Math.max(1, Math.min(4, +cfg.border || 2)), sell = cfg.items['gangster.gif'] ? cfg.items['gangster.gif'].c : '#FF0090';
    const css = [...byColor].map(([c, sels]) => sels.join(',') +
      `{box-sizing:border-box!important;border:${b}px solid ${c}!important;` +
      (cfg.glow ? `box-shadow:0 0 5px ${c}!important;` : '') + '}').join('\n') + anchorCss() +
      (cfg.sellSpot ? `\nimg.gwsell{outline:${b}px solid ${sell};outline-offset:-${b}px` +
        (cfg.glow ? `;box-shadow:0 0 5px ${sell}` : '') + '}' : '');
    if (css !== lootCss) lootStyle.textContent = lootCss = css;   // стили не изменились — страницу не перекрашиваем
  }

  // ---------- выравнивание плашек по карте (мобильная версия) ----------
  // Игра ставит плашки по формуле «клетка × 16 px» от левого края страницы, как будто карта
  // начинается у самого края. На широком экране (планшет) карта стоит по центру — и все плашки
  // (и подписи кнопки [i]) уезжают влево. Сдвигаем их на отступ карты одним CSS-правилом.
  const alignStyle = document.createElement('style');
  (document.head || document.documentElement).appendChild(alignStyle);
  let alignCss = null;
  // Замер положения карты заставляет браузер пересчитать страницу, поэтому делаем его прямо перед отрисовкой кадра:
  // там этот пересчёт всё равно нужен. Несколько вызовов подряд дают один замер.
  let alignFrame = 0;
  function align() {
    if (alignFrame) return;
    if (!window.requestAnimationFrame || document.hidden) { alignNow(); return; }
    alignFrame = window.requestAnimationFrame(() => { alignFrame = 0; alignNow(); });
  }
  function alignNow() {
    const map = document.getElementById('pda_walking_table');
    let css = '';
    if (map && cfg.align) {
      const dx = Math.round(map.getBoundingClientRect().left + (window.scrollX || window.pageXOffset || 0));
      if (dx) css = `.floatdiv,.l2{margin-left:${dx}px!important}`;
    }
    if (css !== alignCss) alignStyle.textContent = alignCss = css;
  }
  let alignTimer = 0;
  const alignLater = () => { clearTimeout(alignTimer); alignTimer = setTimeout(align, 150); };
  window.addEventListener('resize', alignLater);
  window.addEventListener('orientationchange', alignLater);

  // ---------- скрытые люки ----------
  // Скрытые переходы, которых игра на карте не рисует: сектор (как в шапке) и GPS клетки.
  // Клетка ищется так: GPS игрока + смещение в id картинки (img_m4_0 = на 4 левее, та же строка).
  const HATCH_IMG = 'https://images.gwars.io/q-bn/hole_E.gif';
  const HATCHES = [
    { sector: 'Army Base U/4', x: 50, y: 44, title: 'Скрытый выход из подземной зоны (West Cape 67,64)' },
    { sector: 'West Cape', x: 67, y: 64, title: 'Скрытый спуск в подземную зону (Army Base U/4 50,44)' },
  ];
  function where() {
    const head = document.getElementById('topheadertable') || document.body;
    const t = head.textContent.replace(/\s+/g, ' ');
    if (!/GPS:/.test(t)) return null;
    // координаты — отдельным элементом (<font class=bluefont>54,44</font>): в тексте шапки к ним вплотную идут HP
    const gb = [...head.querySelectorAll('b')].find((e) => /GPS:/.test(e.textContent));
    const gel = gb && (gb.querySelector('font') || gb);
    const g = gel && /(\d+)\s*,\s*(\d+)/.exec(gel.textContent);
    if (!g) return null;
    let name = (/Сектор:\s*(.+?)\s*\|/.exec(t) || [])[1];                                   // ПК
    if (!name && head.id === 'topheadertable') { const b = head.querySelector('td b'); name = b && b.textContent; } // мобильная
    return name ? { name: name.trim().toLowerCase(), x: +g[1], y: +g[2] } : null;
  }
  const cellId = (dx, dy) => 'img_' + (dx < 0 ? 'm' + -dx : dx) + '_' + (dy < 0 ? 'm' + -dy : dy);
  function hatches() {
    if (!cfg.hatches) return;
    const me = where();
    if (!me) return;
    for (const h of HATCHES) {
      if (h.sector.toLowerCase() !== me.name) continue;
      const img = document.getElementById(cellId(h.x - me.x, h.y - me.y));
      if (!img || img.dataset.gwhatch) continue;
      img.dataset.gwhatch = '1';
      img.title = h.title;
      // На пустой клетке (как у соседей) рисуем люк вместо неё; если на клетке что-то есть — не закрываем, только обводим
      const src = img.getAttribute('src').replace(/\s+/g, '');
      const near = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([a, b]) => document.getElementById(cellId(h.x - me.x + a, h.y - me.y + b)))
        .filter((n) => n && n.getAttribute('src').replace(/\s+/g, '') === src).length;
      if (near >= 2) img.src = HATCH_IMG;
      else { img.style.outline = '2px dashed #7a4a1a'; img.style.outlineOffset = '-2px'; }
    }
  }

  // ---------- торговцы по имени ----------
  // Игра держит всех, кто на карте, в переменной страницы users: x, y, type, info. У торговцев type 'item', info «Bob [NPC]».
  // Клетка: на ПК у картинки есть overat(x,y), на телефоне x и y считаются от левой верхней клетки карты.
  function npcs() {
    const all = Array.isArray(window.users) ? window.users : [];
    const found = new Map();
    let zero = null;
    for (const u of all) {
      const m = u && typeof u.info === 'string' && /^\s*(Jay|Bob)\b.*\[NPC\]/i.exec(u.info);
      if (!m || !Number.isInteger(u.x) || !Number.isInteger(u.y)) continue;
      let img = document.querySelector(`img[onmouseover*="overat(${u.x},${u.y})"]`);
      if (!img && document.getElementById('pda_walking_table')) {
        if (!zero) {
          const q = /^img_(m?)(\d+)_(m?)(\d+)$/.exec((document.querySelector('#pda_walking_table img[id^="img_"]') || {}).id || '');
          zero = q ? [(q[1] ? -1 : 1) * q[2], (q[3] ? -1 : 1) * q[4]] : [NaN, NaN];
        }
        img = u.x < 0 || u.y < 0 ? null : document.getElementById(cellId(u.x + zero[0], u.y + zero[1]));
      }
      if (img) found.set(img, 'gw' + m[1].toLowerCase());
    }
    for (const i of document.querySelectorAll('img.gwjay, img.gwbob')) if (!found.has(i)) i.classList.remove('gwjay', 'gwbob');
    for (const [img, c] of found) if (!img.classList.contains(c)) { img.classList.add(c); if (!img.title) img.title = c === 'gwjay' ? 'Джей' : 'Боб'; }
  }

  // ---------- где продать урожай ----------
  // Игра сама пишет под картой сектор и GPS: «Вы можете продать урожай из схрона в Green Parks [4][62,83]»
  function sellSpot() {
    const old = document.querySelector('img.gwsell');
    let img = null;
    if (cfg.sellSpot) {
      const line = [...document.querySelectorAll('i')].find((e) => /продать\s+урожай/.test(e.textContent));
      const m = line && /\sв\s+(\S.*?)\s*\[(\d+)\s*,\s*(\d+)\]/.exec(line.textContent.replace(/\s+/g, ' ').replace(/^.*продать урожай(?: из схрона)?/, ''));
      const me = m && where(), bare = (t) => t.toLowerCase().replace(/\[[^\]]*\]/g, '').replace(/\s+/g, ' ').trim();   // без «[G]» и «[4]»
      if (me && bare(m[1]) === bare(me.name)) img = document.getElementById(cellId(m[2] - me.x, m[3] - me.y));
    }
    if (old && old !== img) old.classList.remove('gwsell');
    if (!img || img === old) return;
    img.classList.add('gwsell');
    if (!img.title) img.title = 'Здесь можно продать урожай из схрона';
  }

  // ---------- кнопка «Взять» под стрелками (мобильная версия) ----------
  // В игре это форма #gotakeit («Вы можете взять …» + кнопка #takebutt) под блоком «Рядом».
  // Переносим саму кнопку игры (вместе с её формой, если она в форме) — нажимаешь ты, по-настоящему;
  // скрипт её не нажимает и не копирует. После шага игра рисует страницу заново — переносим снова.
  function takeUnder() {
    if (!cfg.takeUnder) return;
    const nav = document.getElementById('navy_table');
    if (!nav || !document.getElementById('pda_walking_table')) return;
    let box = document.getElementById('gwtake');
    const btn = document.getElementById('takebutt') || [...document.body.querySelectorAll('a, button, input[type=submit], input[type=button]')].find((e) =>
      !nav.contains(e) && !(box && box.contains(e)) && !e.closest('#pda_walking_table') &&
      /^\[?\s*взять\s*\]?$/i.test((e.tagName === 'INPUT' ? e.value : e.textContent).trim()));
    if (!btn) return;
    const form = btn.closest('form');
    const what = form && !form.contains(nav) && !form.querySelector('#newline') ? form : btn;
    if (!box) {
      box = document.createElement('div');
      box.id = 'gwtake';
      box.style.cssText = 'text-align:center;padding:4px 0 6px';
      nav.after(box);
    }
    if (what.tagName === 'FORM') what.style.display = 'inline';
    box.appendChild(what);
  }

  // ---------- покемоны ----------
  let tiers = [];   // включённые ступени одиночных, от старшей к младшей; пересчитываются при смене настроек
  let ver = 0;      // номер «редакции» настроек — чтобы не красить повторно то, что уже раскрашено
  function prep() {
    tiers = cfg.pk.single.map((x, i) => [x, i]).filter(([x]) => x.on)
      .sort((a, b) => (b[0].min - a[0].min) || (b[1] - a[1])).map(([x]) => x);   // при равных порогах — старшая ступень
    ver++;
  }
  function classify(text) {
    const t = text.trim();
    if (!t || (!t.includes('%') && !/Сложность/.test(t))) return null;
    const parts = t.split(', ');
    if (parts.length < 2) return cfg.pk.special.on ? cfg.pk.special : 'dim';
    const count = parseInt(parts[0].replace(/[^\d]/g, ''), 10);
    const power = parseFloat(parts[1]);
    if (count === 1) return tiers.find(x => power >= x.min) || 'dim';
    const g = cfg.pk.group;
    if (g.on && count >= 2 && count <= 3 && !(power < g.min)) return g;
    return 'dim';
  }
  function paint(el, st) {
    const s = el.style;
    if (st && st !== 'dim') {
      s.backgroundColor = st.bg; s.color = st.fg; s.opacity = 1;
      s.fontSize = (+cfg.pk.size || 10) + 'px'; s.fontWeight = cfg.pk.bold ? 'bold' : '';
    } else {
      s.backgroundColor = s.color = s.fontSize = s.fontWeight = '';
      s.opacity = (st === 'dim' && cfg.pk.dim) ? cfg.pk.dimOpacity : '';
    }
  }
  const done = new WeakMap();   // плашка → с каким текстом и при каких настройках она уже раскрашена
  const badges = document.getElementsByClassName('floatdiv');   // «живой» список, страницу заново не обходим
  function scan() {
    for (let i = 0; i < badges.length; i++) {
      const el = badges[i], text = el.textContent, key = ver + '|' + text;
      const prev = done.get(el);
      if (prev === key) continue;
      const st = classify(text);
      if (st || prev !== undefined) paint(el, st);   // пустую плашку, которую не трогали, не трогаем и дальше
      done.set(el, key);
    }
  }

  // ---------- сохранение настроек ----------
  // Пикер цвета дёргает save() на каждое движение пальца: применяем не чаще раза за кадр,
  // а в localStorage пишем, когда движение закончилось (и при закрытии окна / уходе со страницы).
  const raf = window.requestAnimationFrame ? (f) => window.requestAnimationFrame(f) : (f) => setTimeout(f, 16);
  let frame = 0, storeTimer = 0;
  function store() {
    if (!storeTimer) return;
    clearTimeout(storeTimer); storeTimer = 0;
    try { gwSet(KEY, JSON.stringify(cfg)); } catch (e) {}
  }
  function applyAll() { frame = 0; prep(); applyLoot(); align(); scan(); sellSpot(); previews.forEach(f => f()); }
  function save() {
    if (!frame) frame = raf(applyAll);
    clearTimeout(storeTimer); storeTimer = setTimeout(store, 300);
  }
  window.addEventListener('pagehide', store);

  // ---------- окно настроек (стили и разметка создаются только при первом открытии) ----------
  const css = document.createElement('style');
  css.textContent = '#gwoutbtn{cursor:pointer;opacity:.75;text-decoration:none;border-bottom:1px dotted}#gwoutbtn:hover{opacity:1}';
  (document.head || document.documentElement).appendChild(css);
  let panelCss =
    '#gwo-bg{position:fixed;inset:0;z-index:2147483000;background:rgba(0,51,0,.4)}' +
    '#gwo{position:fixed;top:6px;left:50%;transform:translateX(-50%);width:min(400px,94vw);max-height:88vh;overflow:auto;' +
    'z-index:2147483001;background:#f5fff5;border:1px solid #339933;border-radius:8px;box-shadow:0 4px 18px rgba(0,0,0,.35);' +
    'font:12px verdana,arial,sans-serif;color:#003300;padding:0 10px 10px;box-sizing:border-box;text-align:left}' +
    '#gwo .h{position:sticky;top:0;background:#d0eed0;margin:0 -10px 6px;padding:7px 10px;display:flex;justify-content:space-between;font-weight:bold}' +
    '#gwo .x{cursor:pointer;padding:0 4px}' +
    '#gwo .s{margin:10px 0 4px;font-weight:bold;border-bottom:1px solid #a0d0a0}' +
    '#gwo .r{display:flex;align-items:center;gap:6px;padding:2px 0;flex-wrap:wrap}' +
    '#gwo .r label{display:flex;align-items:center;gap:4px;flex:1;min-width:120px}' +
    '#gwo .g{margin-top:6px;font-weight:bold;opacity:.8}' +
    '#gwo input[type=number]{width:46px}' +
    '#gwo .sw{display:inline-block;width:24px;height:16px;border:1px solid #777;border-radius:3px;cursor:pointer;vertical-align:middle;box-sizing:border-box}' +
    '#gwo .sw.on{outline:2px solid #003300;outline-offset:1px}' +
    '#gwo .cp{border:1px solid #9c9;border-radius:6px;padding:6px;margin:2px 0 6px;background:#fff}' +
    '#gwo .cp-sv{position:relative;height:110px;border-radius:4px;touch-action:none;cursor:crosshair}' +
    '#gwo .cp-dot{position:absolute;width:10px;height:10px;margin:-7px 0 0 -7px;border:2px solid #fff;border-radius:50%;box-shadow:0 0 2px #000;pointer-events:none}' +
    '#gwo .cp-h{display:block;width:100%;margin:8px 0;height:14px;border-radius:7px;-webkit-appearance:none;appearance:none;' +
    'background:linear-gradient(to right,#f00,#ff0,#0f0,#0ff,#00f,#f0f,#f00)}' +
    '#gwo .cp-hex{width:80px;font-family:monospace;text-transform:uppercase}' +
    '#gwo .cp-p{display:flex;flex-wrap:wrap;gap:4px;margin-top:6px}#gwo .cp-p .sw{width:20px;height:20px}' +
    '#gwo .pv{display:inline-block;padding:1px 4px;border-radius:5px;box-shadow:1px 1px 2px rgba(0,0,0,.4);font-size:10px;white-space:nowrap}' +
    '#gwo img.i{width:16px;height:16px;box-sizing:border-box}' +
    '#gwo button{font-size:12px}';

  const E = (tag, props, ...kids) => {
    const e = document.createElement(tag);
    for (const k in props || {}) {
      if (k === 'style') e.style.cssText = props[k];
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), props[k]);
      else e[k] = props[k];
    }
    kids.flat(Infinity).forEach(k => k != null && k !== false && e.append(k));
    return e;
  };
  const chk = (o, k) => E('input', { type: 'checkbox', checked: !!o[k], onchange: e => { o[k] = e.target.checked; save(); } });
  const num = (o, k, step) => E('input', { type: 'number', value: o[k], step: step || 1,
    oninput: e => { const v = parseFloat(e.target.value); if (!isNaN(v)) { o[k] = v; save(); } } });
  // ---------- свой мини-пикер цвета: поле оттенок/насыщенность, полоса тона, HEX и готовая палитра ----------
  // (системный выбор цвета на телефонах часто даёт всего пару десятков цветов)
  const PRESETS = ['#FFFFFF', '#CFD8DC', '#90A4AE', '#455A64', '#000000', '#FFF59D', '#FFEB3B', '#FFC400', '#FFB300',
    '#FF6D00', '#F4511E', '#FF1744', '#B71C1C', '#F48FB1', '#E040FB', '#AA00FF', '#7E57C2', '#3D5AFE', '#2979FF',
    '#00B0FF', '#18FFFF', '#00897B', '#00E676', '#76FF03', '#A1887F', '#6D4C41', '#4E342E', '#3E2723'];
  const normHex = v => {
    const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(v).trim());
    if (!m) return null;
    const h = m[1].length === 3 ? m[1].replace(/./g, c => c + c) : m[1];
    return '#' + h.toUpperCase();
  };
  const hex2hsv = hex => {
    const n = parseInt(normHex(hex).slice(1), 16), r = (n >> 16 & 255) / 255, g = (n >> 8 & 255) / 255, b = (n & 255) / 255;
    const mx = Math.max(r, g, b), d = mx - Math.min(r, g, b);
    let h = 0;
    if (d) h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return [Math.round((h * 60 + 360) % 360), mx ? d / mx : 0, mx];
  };
  const hsv2hex = (h, s, v) => {
    const f = n => { const k = (n + h / 60) % 6; return v - v * s * Math.max(0, Math.min(k, 4 - k, 1)); };
    return '#' + [f(5), f(3), f(1)].map(x => Math.round(x * 255).toString(16).padStart(2, '0')).join('').toUpperCase();
  };
  let picker = null;                                  // открыт только один пикер
  function closePicker() { if (picker) { picker.sw.classList.remove('on'); picker.el.remove(); picker = null; } }
  function openPicker(sw, get, apply) {
    if (picker && picker.sw === sw) { closePicker(); return; }
    closePicker();
    let [h, sat, val] = hex2hsv(normHex(get()) || '#FFFFFF');
    const dot = E('div', { className: 'cp-dot' });
    const area = E('div', { className: 'cp-sv' }, dot);
    const hue = E('input', { type: 'range', min: 0, max: 360, value: h, className: 'cp-h' });
    const hex = E('input', { type: 'text', className: 'cp-hex', maxLength: 7, value: normHex(get()) || '' });
    const draw = (push, keepHex, exact) => {
      area.style.background = `linear-gradient(to top,#000,rgba(0,0,0,0)),linear-gradient(to right,#fff,hsl(${h},100%,50%))`;
      dot.style.left = (sat * 100) + '%'; dot.style.top = ((1 - val) * 100) + '%';
      const c = exact || hsv2hex(h, sat, val);
      if (!keepHex) hex.value = c;
      if (push) apply(c);
    };
    // готовый цвет и введённый HEX применяются как есть, без округления через HSV
    const setHex = (c, keepHex) => { const n = normHex(c); if (!n) return; [h, sat, val] = hex2hsv(n); hue.value = h; draw(true, keepHex, n); };
    const pick = e => {
      const r = area.getBoundingClientRect();
      if (!r.width) return;
      sat = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
      val = Math.max(0, Math.min(1, 1 - (e.clientY - r.top) / r.height));
      draw(true);
    };
    area.addEventListener('pointerdown', e => { e.preventDefault(); try { area.setPointerCapture(e.pointerId); } catch (x) {} pick(e); });
    area.addEventListener('pointermove', e => { if (e.buttons || e.pointerType === 'touch') pick(e); });
    hue.addEventListener('input', () => { h = +hue.value; draw(true); });
    hex.addEventListener('input', () => setHex(hex.value, true));
    const el = E('div', { className: 'cp' }, area, hue,
      E('div', { className: 'r' }, 'HEX', hex, E('button', { onclick: closePicker }, 'OK')),
      E('div', { className: 'cp-p' }, PRESETS.map(c => E('span', { className: 'sw', title: c, style: 'background:' + c, onclick: () => setHex(c) }))));
    sw.classList.add('on');
    (sw.closest('.r') || sw).after(el);
    picker = { sw, el };
    draw(false);
  }
  // Квадратик цвета; по нажатию под строкой раскрывается пикер
  function swatch(get, set) {
    const sw = E('span', { className: 'sw', title: 'Выбрать цвет' });
    sw.paint = () => { sw.style.background = get(); sw.title = get(); };
    sw.setColor = c => { set(c); sw.paint(); };
    sw.addEventListener('click', () => openPicker(sw, get, c => { sw.setColor(c); save(); }));
    sw.paint();
    return sw;
  }
  const col = (o, k) => swatch(() => o[k], v => { o[k] = v; });
  let previews = [];
  const preview = (st, text) => {
    const sp = E('span', { className: 'pv' }, text);
    const upd = () => { sp.style.background = st.bg; sp.style.color = st.fg; sp.style.fontWeight = cfg.pk.bold ? 'bold' : ''; sp.style.opacity = st.on === false ? .35 : 1; };
    upd(); previews.push(upd); return sp;
  };
  const icon = f => E('img', { className: 'i', src: 'https://images.gwars.io/q-new/' + f,
    onerror: e => { if (!/q-bn/.test(e.target.src)) e.target.src = 'https://images.gwars.io/q-bn/' + f; } });

  let panel = null;
  function build() {
    previews = []; picker = null;
    const pk = cfg.pk;
    const roman = ['I', 'II', 'III', 'IV'];
    const p = E('div', { id: 'gwo' },
      E('div', { className: 'h' }, 'Подсветка в Outland', E('span', { className: 'x', title: 'Закрыть', onclick: toggle }, '✕')),

      E('div', { className: 's' }, 'Покемоны'),
      pk.single.map((x, i) => E('div', { className: 'r' },
        E('label', null, chk(x, 'on'), `Одиночный ${roman[i]}, сила ≥`), num(x, 'min'), '%',
        col(x, 'bg'), col(x, 'fg'), preview(x, `1, ${x.min}%`))),
      E('div', { className: 'r' },
        E('label', null, chk(pk.group, 'on'), 'Группа 2–3, сила ≥'), num(pk.group, 'min'), '%',
        col(pk.group, 'bg'), col(pk.group, 'fg'), preview(pk.group, '2, 120%')),
      E('div', { className: 'r' },
        E('label', null, chk(pk.special, 'on'), 'Особые («Сложность…»)'),
        col(pk.special, 'bg'), col(pk.special, 'fg'), preview(pk.special, 'Сложность')),
      E('div', { className: 'r' }, E('label', null, chk(pk, 'dim'), 'Приглушать остальных, прозрачность'), num(pk, 'dimOpacity', 0.1)),
      E('div', { className: 'r' }, E('label', null, chk(pk, 'bold'), 'Жирный текст, размер'), num(pk, 'size'), 'px'),
      E('div', { className: 'r', style: 'opacity:.7' }, 'Два квадратика: цвет фона и цвет текста. Одиночный получает самую высокую ступень, до которой дотягивает.'),

      E('div', { className: 's' }, 'Лут'),
      E('div', { className: 'r' }, 'Рамка', num(cfg, 'border'), 'px', E('label', null, chk(cfg, 'glow'), 'свечение')),
      E('div', { className: 'r' }, 'Якорь в мобильной версии: крупнее в', num(cfg, 'anchor', 0.5), 'раза (1 — как в игре)'),
      E('div', { className: 'r' }, E('label', null, chk(cfg, 'align'), 'Мобильная версия: ставить плашки над ботами, когда карта по центру широкого экрана')),
      E('div', { className: 'r' }, E('label', null, chk(cfg, 'sellSpot'), 'Отмечать клетку, где можно продать урожай из схрона')),
      E('div', { className: 'r' }, E('label', null, chk(cfg, 'hatches'), 'Показывать скрытые люки (Army Base U/4 ↔ West Cape)')),
      E('div', { className: 'r' }, E('label', null, chk(cfg, 'takeUnder'), 'Мобильная версия: кнопка «Взять» под стрелками')),
      GROUPS.map(([g, name, gc]) => {
        const rows = ITEMS.filter(it => it.at(2) === g).map(([f, title]) => {
          const o = cfg.items[f];
          const c = col(o, 'c');
          return { c, o, row: E('div', { className: 'r' }, E('label', null, chk(o, 'on'), icon(f), title), c) };
        });
        const all = swatch(() => rows[0] ? rows[0].o.c : gc, v => rows.forEach(r => r.c.setColor(v)));
        all.title = 'Цвет для всей группы';
        return [E('div', { className: 'r g' }, E('label', null, name), E('span', { style: 'font-weight:normal;font-size:10px' }, 'вся группа'), all),
                rows.map(r => r.row)];
      }),
      E('div', { className: 'g' }, 'Свои предметы (имя картинки, например cash.gif)'),
      cfg.custom.map((c, i) => E('div', { className: 'r' },
        E('label', null, chk(c, 'on'), icon(c.f), c.f), col(c, 'c'),
        E('button', { onclick: () => { cfg.custom.splice(i, 1); save(); rebuild(); } }, '✕'))),
      (() => {
        const inp = E('input', { type: 'text', placeholder: 'имя.gif', style: 'width:120px' });
        return E('div', { className: 'r' }, inp, E('button', { onclick: () => {
          const f = inp.value.trim().replace(/^.*\//, '');
          if (okFile(f)) { cfg.custom.push({ f, c: '#FFFFFF', on: true }); save(); rebuild(); }
        } }, '+ добавить'));
      })(),

      E('div', { className: 'r', style: 'margin-top:12px;justify-content:space-between' },
        E('button', { onclick: () => { if (confirmReset()) { cfg = clone(DEF); save(); rebuild(); } } }, 'Сбросить всё'),
        E('button', { onclick: () => { toggle(); if (window.gwOpenSettings) window.gwOpenSettings(); } }, 'Все настройки скрипта'),
        E('button', { onclick: toggle }, 'Готово'))
    );
    return p;
  }
  let resetArmed = 0;
  function confirmReset() {                       // второй клик в течение 3 с — без всплывающих окон
    if (Date.now() - resetArmed < 3000) return true;
    resetArmed = Date.now();
    const b = [...panel.querySelectorAll('button')].find(x => x.textContent === 'Сбросить всё');
    if (b) { b.textContent = 'Точно? Нажми ещё раз'; setTimeout(() => { if (b.isConnected) b.textContent = 'Сбросить всё'; }, 3000); }
    return false;
  }
  function rebuild() { if (!panel) return; const st = panel.scrollTop; const n = build(); panel.replaceWith(n); panel = n; panel.scrollTop = st; }
  // Окно настроек — всплывающее, поверх страницы; кладётся в <html>, чтобы шаг по карте его не закрыл
  let backdrop = null;
  function toggle() {
    if (panel) { panel.remove(); backdrop.remove(); panel = backdrop = null; previews = []; store(); return; }
    if (panelCss) { css.textContent += panelCss; panelCss = ''; }
    backdrop = E('div', { id: 'gwo-bg', onclick: toggle });
    panel = build();
    document.documentElement.append(backdrop, panel);
  }

  // Ссылка-кнопка — в самой странице, под галочками «Поднимать все предметы / … / Режим быстрых боев»
  function place() {
    if (document.getElementById('gwoutbtn')) return;
    const anchor = document.querySelector('label[for="js_autobattle"]') ||
                   document.querySelector('label[for="js_autopickup"]');
    if (!anchor) return;
    const btn = E('a', { id: 'gwoutbtn', href: '#', title: 'Настройки подсветки (скрипт)',
      onclick: e => { e.preventDefault(); toggle(); } }, '⚙ Подсветка лута и покемонов');
    anchor.after(E('br'), btn);
  }

  // ---------- запуск ----------
  prep();
  applyLoot();
  const onStep = () => { scan(); place(); align(); hatches(); npcs(); sellSpot(); takeUnder(); };
  onStep();
  // При шаге игра подменяет содержимое body одной операцией: красим новые плашки и возвращаем
  // ссылку сразу, до отрисовки кадра. Повтор через 60 мс — страховка; если всё уже раскрашено, он ничего не делает.
  let again = 0;
  gwOnDom(() => { onStep(); clearTimeout(again); again = setTimeout(onStep, 60); }, 0);
});

// ======================================================================
// 16. Outland: счётчик боёв в ручном режиме (без навигатора)
// ======================================================================
// Бой без навигатора (ручной или быстрый) заканчивается страницей итога с кнопкой
// «Вернуться к карте» (на ПК — «Вернуться на карту») — такой итог засчитываем один раз на бой, если бой окончен сегодня.
// Бои навигатора не считаем: в строке начала боя у них «(Бой в секторе …, навигатор)»,
// а ещё игра показывает их списком на странице Outland — эти номера тоже запоминаем.
// Строка «Ручных боёв за сутки: N / 1000» — над «Предметов с собой», с 1000 — красная.
// Ниже — «Убито покемонов: одиночных, двойных, тройных»: сколько таких групп побеждено за те же сутки. Сколько их было,
// берём из строки начала боя («A [Superb], B [Superb] vs …»); проигранные бои сюда не входят.
// Сутки — по серверному времени (UTC+3). Хранится в localStorage gw_ofights_<ID>, у каждого персонажа свой.
gwPart('Outland: счётчик боёв в ручном режиме', function () {
  'use strict';
  if (!GW_SETTINGS.outlandFights) return;
  const path = location.pathname;
  const isWalk = /^\/walk(\.\w+)?\.php$/.test(path);
  const isFight = /^\/b\d*\/b\.php$/.test(path);
  if (!isWalk && !isFight && path !== '/warlog.php') return;
  const KEY = 'gw_ofights' + (GW_ME.id ? '_' + GW_ME.id : '');
  const LIMIT = 1000;
  const today = () => new Date(Date.now() + 3 * 3600000).toISOString().slice(0, 10);
  function load() {
    let s = null;
    try { s = JSON.parse(localStorage.getItem(KEY)); } catch (e) {}
    s = s && typeof s === 'object' ? s : {};
    if (s.day !== today()) { s.day = today(); s.n = 0; s.bids = {}; s.k = {}; }   // новые сутки
    s.bids = s.bids || {};
    s.nav = s.nav || {};
    s.k = s.k || {};                                   // побеждённые группы: {1: одиночных, 2: двойных, 3: тройных}
    return s;
  }
  function save(s) {
    const ids = Object.keys(s.nav);                    // бои навигатора — только последние 500
    if (ids.length > 500) ids.sort((a, b) => s.nav[a] - s.nav[b]).slice(0, ids.length - 500).forEach((k) => delete s.nav[k]);
    try { gwSet(KEY, JSON.stringify(s)); } catch (e) {}
  }

  // Покемона узнаём по пометке после ника: «Saagsund [Superb]» (у людей там уровень, у NPC — [NPC]).
  const TAG = /\s\[(?!NPC\])[^\]\d][^\]]*\]/;
  // Сколько покемонов в строке «начался бой A [Superb], A [Superb] vs …»; ники бывают одинаковые, поэтому считаем все
  function inStart() {
    const m = /начался бой\s+([\s\S]{1,800}?)\(Бой в секторе/.exec(document.body.textContent);
    const side = m && m[1].split(/\s+vs\s+/).find((x) => TAG.test(x));
    return side ? side.split(/,\s+/).filter((x) => x.trim()).length : 0;
  }
  // Сколько покемонов побеждено; 0 — проиграли, ничья или это не покемоны
  function killed(seen) {
    const win = /Победа за\s+([^!\n]{0,400})!/.exec(document.body.textContent);
    if (!win || TAG.test(' ' + win[1])) return 0;
    // строки начала на странице может не быть — тогда то, что запомнили в бою, иначе число строк о гибели
    return inStart() || seen || [...document.querySelectorAll('.warlog_deathline')].filter((x) => TAG.test(x.textContent)).length;
  }

  // сам бой: запомнить, сколько покемонов вышло
  if (isFight) {
    const bid = (location.search.match(/[?&]bid=(\d+)/) || [])[1];
    let done = !bid;
    const look = () => {
      const n = done ? 0 : inStart();
      if (!n) return;
      done = true;
      const s = load();
      s.g = s.g || {};
      if (s.g[bid] === n) return;
      const old = Object.keys(s.g);
      if (old.length > 20) old.sort((a, b) => a - b).slice(0, old.length - 20).forEach((k) => delete s.g[k]);
      s.g[bid] = n;
      save(s);
    };
    look();
    if (!done) gwOnDom(look, 300);
    return;
  }

  // итог боя
  if (!isWalk) {
    const bid = (location.search.match(/[?&]bid=(\d+)/) || [])[1];
    if (!bid) return;
    // мобильная: «Вернуться к карте», ПК: «Вернуться на карту [Ctrl+Enter]»
    const back = [...document.querySelectorAll('a[href="/walk.php"]')].some((a) => /Вернуться\s+(к|на)\s+карт/i.test(a.textContent));
    const end = /Бой окончен\s+(\d\d)\.(\d\d)\.(\d\d)/.exec(document.body.textContent);
    if (!back || !end) return;                         // бой не в Outland или ещё идёт
    const s = load();
    if (s.bids[bid] === 2 || s.nav[bid]) return;       // уже засчитан или бой навигатора
    // у боёв навигатора в строке начала: «(Бой в секторе South Normand, навигатор)»
    if (/\(Бой в секторе[^)]*,\s*навигатор\)/.test(document.body.textContent)) { s.nav[bid] = Date.now(); save(s); return; }
    if ('20' + end[3] + '-' + end[2] + '-' + end[1] !== s.day) return;
    if (!s.bids[bid]) s.n++;                           // 1 — засчитан версией, которая покемонов ещё не считала
    s.bids[bid] = 2;
    const k = Math.min(killed((s.g || {})[bid]), 3);
    if (k) s.k[k] = (s.k[k] || 0) + 1;
    save(s);
    return;
  }

  let seen = false;
  // Outland: запомнить бои навигатора из списка и показать счётчик
  function run() {
    if (document.getElementById('gwofights')) return;
    const s = load();
    let add = false;
    for (const a of document.querySelectorAll('a[href*="warlog.php?bid="]')) {
      const b = (a.getAttribute('href').match(/bid=(\d+)/) || [])[1];
      if (b && !s.nav[b] && !s.bids[b]) { s.nav[b] = Date.now(); add = true; }
    }
    if (add) save(s);
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    let node = null;
    while (w.nextNode()) if (/Предметов с собой/.test(w.currentNode.nodeValue)) { node = w.currentNode; break; }
    if (!seen) { seen = true; gwSee('строка «Предметов с собой» в Outland', !!node); }
    if (!node) return;
    const line = document.createElement('span');
    line.id = 'gwofights';
    line.title = 'Бои без навигатора за сутки (по серверному времени). После ' + LIMIT + ' появляются лимитные покемоны.';
    line.append('Ручных боёв за сутки: ');
    const b = document.createElement('b');
    b.textContent = s.n + ' / ' + LIMIT;
    line.append(b);
    if (s.n >= LIMIT) line.style.cssText = 'color:#fff;background:#cc0000;padding:1px 4px;border-radius:3px;font-weight:bold';
    node.parentNode.insertBefore(line, node);
    const kill = document.createElement('span');
    kill.id = 'gwokills';
    kill.title = 'Побеждённые группы покемонов в боях без навигатора за те же сутки';
    kill.append('Убито покемонов: ');
    [[1, 'одиночных'], [2, 'двойных'], [3, 'тройных']].forEach(([k, name], i) => {
      const x = document.createElement('b');
      x.textContent = s.k[k] || 0;
      kill.append((i ? ', ' : '') + name + ' ', x);
    });
    line.after(document.createElement('br'), kill, document.createElement('br'));
  }
  run();
  gwOnDom(run, 0);   // после шага страница рисуется заново
});

// ======================================================================
// 16а. В пути: ссылка на гольф
// ======================================================================
// На странице «Вы находитесь в пути» есть список «Во время движения доступны» — добавляем в него гольф.
gwPart('В пути: ссылка на гольф', function () {
  'use strict';
  if (!GW_SETTINGS.moveGolf || !/^\/map\b/.test(location.pathname)) return;   // адрес бывает разный: map.move.php, map.moving.php
  const head = [...document.querySelectorAll('td')].find((td) => !td.querySelector('td') && /Во время движения доступны/.test(td.textContent));
  const table = head && head.closest('table');
  if (!table || table.querySelector('a[href*="golf.php"]')) return;
  const last = table.rows[table.rows.length - 1], tr = last.cloneNode(false), td = document.createElement('td'), a = document.createElement('a');
  td.className = last.cells[0] && last.cells[0].className === 'greengreenbg' ? 'greenlightbg' : 'greengreenbg';
  a.href = '/golf.php';
  a.textContent = 'Гольф';
  td.append('\u00a0\u00a0', a);
  tr.append(td);
  last.after(tr);
});

// ======================================================================
// 17. Outland: пробел на итоге боя — вернуться на карту
// ======================================================================
// Как игровое Ctrl+Enter на той же странице: переход по адресу кнопки «Вернуться на карту».
// Работает только от настоящего нажатия пробела и не мешает вводу текста в поля.
gwPart('Outland: пробел на итоге боя — вернуться на карту', function () {
  'use strict';
  if (!GW_SETTINGS.outlandSpace || location.pathname !== '/warlog.php') return;
  document.addEventListener('keydown', (e) => {
    if (!e.isTrusted || e.repeat || (e.key !== ' ' && e.code !== 'Space')) return;
    if (e.ctrlKey || e.altKey || e.metaKey || e.shiftKey) return;
    const t = e.target;
    if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(t.tagName))) return;
    const a = [...document.querySelectorAll('a[href="/walk.php"]')].find((x) => /Вернуться\s+(к|на)\s+карт/i.test(x.textContent));
    if (!a) return;                                    // бой ещё идёт или он не в Outland
    e.preventDefault();
    location.href = a.href;
  }, true);
});

// ======================================================================
// 18. Навигатор: время до полной зарядки
// ======================================================================
// Главная (me.php): «Навигатор 3108/4560 (68%)» → дописываем « · 2:44».
// Outland: «Заряд навигатора: 3108/4560 [68%]» → « — до полной 2:44».
// Время Ч:ММ = (максимум − заряд) / скорость, скорость — в настройках (по умолчанию 9 ед/мин).
// В подсказке — во сколько зарядится. Пересчёт раз в 30 секунд и после шага в Outland.
gwPart('Навигатор: время до полной зарядки', function () {
  'use strict';
  if (!GW_SETTINGS.navCharge) return;
  const path = location.pathname;
  const isMe = path === '/me.php', isWalk = /^\/walk(\.\w+)?\.php$/.test(path);
  if (!isMe && !isWalk) return;
  const rate = +GW_CONFIG.navRate > 0 ? +GW_CONFIG.navRate : 9;
  const fmt = (min) => Math.floor(min / 60) + ':' + String(min % 60).padStart(2, '0');
  const at = (min) => { const d = new Date(Date.now() + min * 60000); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };
  let seen = null;
  function put(host, after, cur, max, prefix, full) {
    let el = document.getElementById('gwnavt');
    if (!(max > 0)) return;
    if (!el) { el = document.createElement('span'); el.id = 'gwnavt'; }
    if (el.previousSibling !== after || el.parentNode !== host) after.after(el);
    // если страница сама не обновляет заряд — досчитываем прошедшее время, чтобы время шло вниз
    if (!seen || seen.cur !== cur || seen.max !== max) seen = { cur, max, t: Date.now() };
    cur = Math.min(max, cur + Math.floor((Date.now() - seen.t) / 60000 * rate));
    if (cur >= max) { el.textContent = full; el.title = 'Навигатор заряжен'; return; }
    const min = Math.ceil((max - cur) / rate);
    el.textContent = prefix + fmt(min);
    el.title = 'До полной зарядки (' + rate + ' ед/мин), будет в ' + at(min) + ' по времени устройства';
  }
  function run() {
    if (isMe) {
      const a = document.getElementById('menav'), c = document.getElementById('menavc');
      if (!a || !c) return;
      const m = /\/\s*(\d+)/.exec(a.textContent.replace(/\u00a0/g, ' '));
      put(a, a.lastChild && a.lastChild.id === 'gwnavt' ? a.lastChild.previousSibling : a.lastChild, +c.textContent.replace(/\D/g, ''), m ? +m[1] : 0, ' · ', ' · полный');
      return;
    }
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (w.nextNode()) {
      const m = /Заряд навигатора:\s*(\d+)\s*\/\s*(\d+)\s*\[\d+%\]/.exec(w.currentNode.nodeValue);
      if (!m) continue;
      const node = w.currentNode;
      // текст может продолжаться после «[68%]» — разрежем, чтобы время встало сразу за процентом
      const end = node.nodeValue.indexOf(']', m.index) + 1;
      if (end < node.nodeValue.length && !/^\s*$/.test(node.nodeValue.slice(end))) node.splitText(end);
      put(node.parentNode, node, +m[1], +m[2], ' — до полной ', ' — заряжен');
      return;
    }
  }
  run();
  const tick = () => { if (!document.hidden) run(); };     // в фоновой вкладке не работаем, при возврате сразу обновляем
  setInterval(tick, 30000);
  document.addEventListener('visibilitychange', tick);
  if (isWalk) gwOnDom(() => { if (!document.getElementById('gwnavt')) run(); }, 0);
});

// ======================================================================
// 19. Свой NPC: шестерёнка со ссылкой на его настройки
// ======================================================================
// На странице своего NPC (info.php?id=…) рядом с именем и HP — ⚙ (и пункт в «Действия»), ведёт на
// /info.edit.php?npc_id=ID&nid=ID&. Свой — если он в списке твоих NPC или в «Статус: NPC из команды» стоишь ты.
gwPart('Свой NPC: шестерёнка со ссылкой на его настройки', function () {
  'use strict';
  if (!GW_SETTINGS.npcGear || location.pathname !== '/info.php') return;
  const id = (location.search.match(/[?&]id=(\d+)/) || [])[1];
  const name = document.getElementById('namespan');
  if (!id || !name || document.getElementById('gwnpcgear')) return;
  const me = GW_ME.id;
  let mine = GW_ME.npc.some((n) => String(n.id) === id);
  if (!mine && me) {
    const st = [...document.querySelectorAll('b')].find((b) => /^Статус:/.test(b.textContent.trim()));
    const box = st && st.parentNode;
    mine = !!box && /NPC из команды/.test(box.textContent) && !!box.querySelector('a[href="/info.php?id=' + me + '"]');
  }
  if (!mine) return;
  const a = document.createElement('a');
  a.id = 'gwnpcgear';
  a.href = '/info.edit.php?npc_id=' + id + '&nid=' + id + '&';
  a.title = 'Настройки NPC';
  a.textContent = '⚙';
  a.style.cssText = 'text-decoration:none;font-size:15px;line-height:1;margin-left:6px;vertical-align:-1px;color:#2e8f36';
  (name.closest('td,div') || name.parentNode).appendChild(a);
  // то же — пунктом в меню «Действия»
  const first = document.querySelector('#actiondiv tr');
  if (first && first.cells.length === 1) {
    const tr = document.createElement('tr'), td = document.createElement('td'), old = first.cells[0];
    td.className = old.className; td.align = old.align; td.style.cssText = old.style.cssText || 'cursor:pointer;';
    const l = document.createElement('a');
    l.href = a.href; l.className = 'clr'; l.textContent = '⚙ Настройки NPC';
    td.appendChild(l);
    td.addEventListener('click', (e) => { if (e.target === td) location.href = l.href; });   // как у игровых пунктов: вся строка кликабельна
    tr.appendChild(td);
    first.parentNode.appendChild(tr);
  }
});

// ======================================================================
// 20. Outland: бункер — «позвать синдикат» по умолчанию снята
// ======================================================================
// В форме «Напасть на бункер» игра ставит галочку «позвать синдикат #…». Снимаем её один раз
// при появлении формы; если поставить её вручную, скрипт больше не трогает. Форму не отправляем.
gwPart('Outland: бункер — «позвать синдикат» по умолчанию снята', function () {
  'use strict';
  if (!GW_SETTINGS.bunkerNoSynd || !/^\/walk(\.\w+)?\.php$/.test(location.pathname)) return;
  const done = new WeakSet();
  function run() {
    for (const cb of document.querySelectorAll('form input[type=checkbox][name=call_synd]')) {
      if (done.has(cb)) continue;
      done.add(cb);
      cb.checked = false;
    }
  }
  run();
  gwOnDom(run, 0);   // после шага страница рисуется заново
});

// ======================================================================
// 22. База синдиката: «Положить / Вернуть» над списком склада
// ======================================================================
// Формы «Положить» и «Вернуть» стоят после длинного списка склада. Переносим их
// блок (те же формы целиком, ничего не отправляем) сразу под заголовок «Склад базы» с фильтрами.
gwPart('База синдиката: «Положить / Вернуть» над списком склада', function () {
  'use strict';
  if (!GW_SETTINGS.baseStoreTop || location.pathname !== '/object.php') return;
  const st = document.getElementById('base_storage');
  const inp = st && st.querySelector('form input[name=base_store], form input[name=base_return]');
  const box = inp && inp.closest('table');
  const head = st && (st.querySelector('#filter_all_td') || {}).closest && st.querySelector('#filter_all_td').closest('table');
  if (!box || !head || box === head || head.nextElementSibling === box) return;
  head.after(box);
});

// ======================================================================
// 24. Outland: где работаешь, когда зарплата и во сколько конец работы
// ======================================================================
// С Outland работу не посмотреть, поэтому запоминаем её, когда ты сам открываешь:
//  • главную — объект и «осталось N минут» (мобильная: «Работа: …», ПК: «Вы работаете на объекте …»),
//    а после последней зарплаты — «Вы работали в 11:43 … сможете устроиться через N минут»
//    (мобильная: «В 11:43 персонаж закончил работу …, можно начать работу через N мин.»);
//  • страницу объекта — «выдача (з/п): 11:42» и есть ли ты в списке работников; то же читаем
//    из всплывающего окна игры (#pipbar), на какой бы странице его ни открыли.
// Зарплата и бонусы за час работы приходят раз в час в одну и ту же минуту — храним минуту по объектам.
//  • ответ «Вы успешно приняты на работу»: в список работников игра вносит только после обновления страницы.
// Если после устройства главную не открывали, конец считаем от нажатия «Работать N часов» и пишем с «≈».
// Время — игровое (UTC+3), как в шапке Outland. Хранится в localStorage gw_job, у каждого персонажа своё.
gwPart('Outland: где работаешь, когда зарплата и во сколько конец работы', function () {
  'use strict';
  if (!GW_SETTINGS.outlandJob) return;
  const path = location.pathname;
  const isMe = path === '/me.php' && !/[?&]nid=/.test(location.search);   // с nid — страница NPC
  const isObj = path === '/object.php', isWalk = /^\/walk(\.\w+)?\.php$/.test(path);
  const pip = document.getElementById('pipbar');                          // всплывающее окно игры
  if (!isMe && !isObj && !isWalk && !pip) return;
  const KEY = 'gw_job', MIN = 60000, me = GW_ME.id;
  if (!me) return;

  function load() {
    let s = null;
    try { s = JSON.parse(localStorage.getItem(KEY)); } catch (e) {}
    s = s && typeof s === 'object' ? s : {};
    s.job = s.job || {};     // персонаж → {id, name, end, approx, done} или {none: 1}; done — последняя зарплата получена
    s.pay = s.pay || {};     // объект → [минута выдачи, когда видели]
    return s;
  }
  function save(s) {
    const ids = Object.keys(s.pay);
    if (ids.length > 100) ids.sort((a, b) => s.pay[a][1] - s.pay[b][1]).slice(0, ids.length - 100).forEach((k) => delete s.pay[k]);
    // at — когда запись изменилась: по нему облако выбирает, на каком устройстве данные свежее
    const was = load().job[me], j = s.job[me], bare = (x) => JSON.stringify(Object.assign({}, x, { at: 0 }));
    if (j) j.at = was && bare(was) === bare(j) ? was.at || 0 : Date.now();
    try { gwSet(KEY, JSON.stringify(s)); } catch (e) {}
  }
  // ближайшая выдача: зарплата раз в час в минуту min
  const nextPay = (min) => {
    const hour = 60 * MIN, t = Math.floor(Date.now() / hour) * hour + min * MIN;
    return t > Date.now() ? t : t + hour;
  };
  const objId = (href) => +((/object\.php\?id=(\d+)/.exec(href || '') || [])[1] || 0);

  // Мобильная страница объекта: игра кладёт список работников в скрипт, но на экран не выводит.
  // Добавляем под «Премия … выдача» кнопку «Работники: 4» — список раскрывается тут же.
  let addMe = () => {};
  function workers(scr) {
    if (document.getElementById('workers') || document.getElementById('gwworkers')) return;   // на ПК список есть
    const m = /innerHTML\s*=\s*'((?:\\[\s\S]|[^'\\])*)'/.exec(scr);
    const td = [...document.querySelectorAll('td')].find((t) => !t.querySelector('td') && /Премия:[\s\S]*выдача:/.test(t.textContent));
    if (!td) return;
    const doc = new DOMParser().parseFromString((m ? m[1] : '').replace(/\\(.)/g, '$1'), 'text/html');       // только разбираем, не вставляем
    const box = document.createElement('div'), list = document.createElement('div');
    let n = 0, synd = null, mine = false;
    for (const a of doc.querySelectorAll('a[href]')) {
      const href = a.getAttribute('href').replace(/\s+/g, '');
      const img = a.querySelector('img');
      if (/^\/syndicate\.php\?id=\d+$/.test(href)) { synd = { href, src: img ? img.src.replace(/\s+/g, '') : '' }; continue; }
      const id = (/^\/info\.php\?id=(\d+)$/.exec(href) || [])[1];
      if (!id) continue;
      const row = document.createElement('div');
      row.style.padding = '3px 0';
      if (synd) {
        const sa = document.createElement('a');
        sa.href = synd.href;
        if (/^https:\/\/images\.gwars\.io\//.test(synd.src)) {
          const i = document.createElement('img');
          i.src = synd.src; i.width = 20; i.height = 14; i.style.cssText = 'border:0;vertical-align:-2px';
          sa.append(i);
        } else sa.textContent = '#' + synd.href.replace(/\D/g, '');
        row.append(sa, ' ');
      }
      const u = document.createElement('a'), b = document.createElement('b');
      u.href = href;
      b.textContent = a.textContent.trim();
      if (+id === me) { b.style.color = '#009900'; mine = true; }                            // себя — зелёным, как на ПК
      u.append(b);
      row.append(u);
      list.append(row);
      n++; synd = null;
    }
    const btn = document.createElement('a');
    btn.href = '#';
    btn.className = 'greenbutton';
    btn.style.cssText = 'display:inline-block;padding:4px 9px;margin-top:4px';
    const label = () => { btn.textContent = 'Работники: ' + n + (list.hidden ? ' ▾' : ' ▴'); };
    list.hidden = true;
    list.style.marginTop = '4px';
    label();
    btn.addEventListener('click', (e) => { e.preventDefault(); list.hidden = !list.hidden; label(); });
    box.id = 'gwworkers';
    box.append(btn, list);
    if (n) td.append(box);
    // только что устроились: игра добавит в список после обновления страницы, а мы — сразу
    addMe = () => {
      if (mine) return;
      mine = true;
      const row = document.createElement('div'), u = document.createElement('a'), b = document.createElement('b');
      row.style.padding = '3px 0';
      u.href = '/info.php?id=' + me;
      b.textContent = GW_ME.nick || 'Ты';
      b.style.color = '#009900';
      u.append(b); row.append(u); list.append(row);
      n++; label();
      if (!box.parentNode) td.append(box);
    };
  }

  // ---------- объект: своя страница или всплывающее окно ----------
  // Ответ игры на «Работать N часов» приходит на ту же страницу, без перезагрузки
  const HIRED = /^\s*Вы успешно приняты на работу/;
  const hired = (root) => /Вы успешно приняты на работу/.test(root.textContent) &&
    [...root.querySelectorAll('b, font, span, center, div, td')].some((e) => HIRED.test(e.textContent) && !e.closest('[id*="chat"]'));
  // root — где искать (вся страница или окно).
  function readObj(root, id, name) {
    const s = load(), before = JSON.stringify(s);
    const m = /выдача(?:\s+з\/п)?:\s*\d{1,2}:(\d\d)/.exec(root.textContent);
    if (m && !(s.pay[id] && s.pay[id][0] === +m[1])) s.pay[id] = [+m[1], Date.now()];
    // полный список работников лежит в скрипте (кнопка «показать всех»), на ПК себя видно и в самом списке
    const scr = [...root.querySelectorAll('script')].map((x) => x.textContent).find((t) => /function show_workers_list/.test(t));
    const box = root.querySelector('#workers'), said = hired(root);
    if (scr || box || said) {
      const self = new RegExp('info\\.php\\?\\s*id=' + me + '(?!\\d)');
      const here = self.test(scr || '') || !!box && [...box.querySelectorAll('a[href]')].some((a) => self.test(a.getAttribute('href')));
      const j = s.job[me], active = j && j.id === id && (!j.end || j.end > Date.now());
      // последняя зарплата уже была: в списке нас может не быть, но срок до новой работы ещё идёт
      const over = active && (j.done || (j.end && m && nextPay(+m[1]) > j.end));
      const t = s.tryAt;   // последнее нажатие «Работать N часов» на этом объекте
      const ok = t && t.me === me && t.id === id && Date.now() - t.at < 10 * MIN;
      // срок известен с точностью до минуты: устроиться снова игра может дать чуть раньше нашего расчёта
      const again = over && ok && j.end && t.at > j.end - 2 * MIN;
      const mineTry = t && t.me === me && t.id === id;
      if (said && !(mineTry && t.ok && Date.now() - t.ok < 180 * MIN)) {                      // каждое устройство учитываем один раз
        const now = Date.now();
        if (ok || !active || over) s.job[me] = { id, name, end: ok ? now + t.h * 60 * MIN : 0, approx: 1 };
        s.tryAt = { me, id, h: ok ? t.h : 0, at: ok ? t.at : now, ok: now };
      } else if (here && (!active || again)) {
        s.job[me] = { id, name, end: ok ? t.at + t.h * 60 * MIN : 0, approx: 1 };
      } else if (!here && active && !over && !said && !(mineTry && t.ok && Date.now() - t.ok < 3 * MIN)) s.job[me] = { none: 1 };
      if (said) addMe();
    }
    if (JSON.stringify(s) !== before) save(s);
  }
  // номер объекта во всплывающем окне: из формы работы или ссылки на атаку здания
  function pipObj() {
    const f = pip.querySelector('#objectworkform input[name=id]');
    if (f && +f.value) return +f.value;
    const a = pip.querySelector('a[href*="object.php?id="][href*="attack=1"], a[href*="objectworkers.php?id="]');
    return a ? +((/[?&]id=(\d+)/.exec(a.getAttribute('href')) || [])[1] || 0) : 0;
  }
  const pageObj = isObj ? +((/[?&]id=(\d+)/.exec(location.search) || [])[1] || 0) : 0;
  if (pageObj) {
    const scr = [...document.querySelectorAll('script')].map((x) => x.textContent).find((t) => /function show_workers_list/.test(t));
    workers(scr || '');
    const read = () => readObj(document.body, pageObj, document.title.replace(/\s+в\s+\[.*$/, '').trim());   // «Шахта в [G] Klamath :: GWars.io»
    read();
    const ans = document.getElementById('workload_div');                 // сюда игра кладёт ответ на «Работать N часов»
    if (ans) {
      let timer = 0;
      new MutationObserver(() => { clearTimeout(timer); timer = setTimeout(() => { if (hired(ans)) read(); }, 50); })
        .observe(ans, { childList: true, subtree: true, characterData: true });
    }
  }
  if (pip) {
    let timer = 0;
    new MutationObserver(() => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        const id = pipObj(), h = pip.querySelector('.redheader');      // заголовок «Шахта (1), …»
        if (id && h) readObj(pip, id, h.textContent.trim());
      }, 100);
    }).observe(pip, { childList: true, subtree: true });
  }
  if (pageObj || pip) {
    // Нажатие только запоминаем, саму кнопку не трогаем
    document.addEventListener('click', (e) => {
      const b = e.target && e.target.closest && e.target.closest('input[type=button], input[type=submit], button, a');
      const h = b && /^\s*Работать\s+(\d+)\s+час/.exec(b.value || b.textContent || '');
      const id = h && (pip && pip.contains(b) ? pipObj() : pageObj);
      if (!id) return;
      const q = load();
      q.tryAt = { me, id, h: +h[1], at: Date.now() };
      save(q);
    }, true);
  }

  // ---------- главная ----------
  if (isMe) {
    const s = load();
    for (const a of document.querySelectorAll('a[href*="object.php?id="]')) {
      const cell = a.closest('td, div');
      const t = cell ? cell.textContent.replace(/\s+/g, ' ') : '';
      const done = /Вы работали в \d|персонаж закончил работу/.test(t);
      if (!done && !/Работа:|Вы работаете на/.test(t)) continue;
      // «осталось 72 минут» или, после последней зарплаты, «… на работу через 2 минут»; срок один и тот же
      const m = (done ? /через\s+(\d+)\s*мин/ : /осталось\s+(\d+)\s*мин/).exec(t) || (done ? [0, 0] : null);
      if (!m) continue;
      const id = objId(a.getAttribute('href')), old = s.job[me];
      let end = Date.now() + m[1] * MIN;
      // минуты в игре целые: при повторных заходах не даём времени прыгать на минуту туда-сюда
      if (old && old.id === id && !old.approx && old.end &&
          (Math.abs(old.end - end) <= 1.5 * MIN || (done && !+m[1] && old.end < end))) end = old.end;
      s.job[me] = { id, name: a.textContent.trim(), end };
      if (done) {
        s.job[me].done = 1;
        const w = /(?:работали в|^\s*В)\s+\d{1,2}:(\d\d)/.exec(t);                          // минута выдачи понемногу сдвигается
        if (w && !(s.pay[id] && s.pay[id][0] === +w[1])) s.pay[id] = [+w[1], Date.now()];
      }
      save(s);
      return;
    }
    // Строки нет — работы нет. На ПК уведомление можно скрыть крестиком, поэтому там не верим
    if (document.getElementById('pdanavybar') && document.getElementById('menav')) { s.job[me] = { none: 1 }; save(s); }
    return;
  }

  if (!isWalk) return;

  // ---------- Outland ----------
  const hm = (t) => new Date(t + 3 * 60 * MIN).toISOString().slice(11, 16);           // игровое время
  const left = (t) => { const n = Math.max(0, Math.ceil((t - Date.now()) / MIN)); return Math.floor(n / 60) + ':' + String(n % 60).padStart(2, '0'); };
  const el = (tag, css, text, title) => {
    const x = document.createElement(tag);
    if (css) x.style.cssText = css;
    if (text) x.textContent = text;
    if (title) x.title = title;
    return x;
  };
  const link = (href, text, title) => {
    const a = el('a', 'font-weight:bold;display:inline-block;max-width:13em;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;vertical-align:bottom', text, title || text);
    a.href = href;
    return a;
  };
  function fill(box) {
    const s = load(), j = s.job[me], now = Date.now();
    const ended = j && j.end && j.end <= now;
    let bg = '#e3f4e3', bd = '#9ccc9c';
    const out = ['💼 '];
    if (!j) out.push('Работа: ', link('/me.php', 'открой главную'), ' — запомню');
    else if (j.none || (ended && now - j.end > 24 * 60 * MIN)) { out.push('Не работаешь'); bg = '#f3f3f3'; bd = '#cccccc'; }
    else if (ended) {
      out.push(el('b', 'color:#cc0000', 'Можно устроиться на работу', 'С ' + hm(j.end) + ' по игровому времени'), ' · ', link('/object.php?id=' + j.id, j.name));
      bg = '#fdeaea'; bd = '#e0a0a0';
    } else {
      out.push(link('/object.php?id=' + j.id, j.name));
      const p = s.pay[j.id], next = p ? nextPay(p[0]) : 0;
      const til = () => el('b', j.end - now < 15 * MIN ? 'color:#cc0000' : '', (j.approx ? '≈' : '') + hm(j.end),
        j.approx ? 'Посчитано от нажатия «Работать». Точное время — после захода на главную' : 'По игровому времени');
      if (j.end && (j.done || next > j.end)) {
        // зарплат больше не будет: работа кончилась, но устроиться снова пока нельзя
        out.push(' · з/п получена · новая работа с ', til(), ' (' + left(j.end) + ')');
        bg = '#fff6dc'; bd = '#e0c98a';
      } else {
        if (p) out.push(' · з/п ', el('b', 'color:#1f7a1f', hm(next), 'Зарплата и бонусы за час работы'), ' (' + left(next) + ')');
        else out.push(' · з/п ', el('span', 'color:#777777', '?', 'Время выдачи запомню, когда откроешь страницу объекта'));
        if (j.end) out.push(' · до ', til(), ' (' + left(j.end) + ')');
        else out.push(' · конец: ', link('/me.php', 'открой главную'));
      }
    }
    const css = 'display:inline-block;margin:2px 0 3px;padding:2px 7px;border-radius:4px;color:#222222;background:' + bg + ';border:1px solid ' + bd;
    const tmp = document.createElement('span');
    tmp.append(...out);
    if (box.innerHTML === tmp.innerHTML && box.dataset.c === bg) return;               // без изменений — страницу не трогаем
    box.dataset.c = bg;
    box.style.cssText = css;
    box.replaceChildren(...tmp.childNodes);
  }
  function run() {
    let box = document.getElementById('gwjob');
    if (!box) {
      let at = document.getElementById('gwofights');                                   // над счётчиком ручных боёв
      if (!at) {
        const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        while (w.nextNode()) if (/Предметов с собой/.test(w.currentNode.nodeValue)) { at = w.currentNode; break; }
      }
      if (!at) return;
      box = document.createElement('span');
      box.id = 'gwjob';
      at.parentNode.insertBefore(box, at);
      box.after(document.createElement('br'));
    }
    fill(box);
  }
  run();
  gwOnDom(run, 0);                // после шага страница рисуется заново
  const tick = () => { if (!document.hidden) run(); };     // в фоновой вкладке не работаем, при возврате сразу обновляем
  setInterval(tick, 20000);
  document.addEventListener('visibilitychange', tick);
});

// ======================================================================
// 23. База синдиката: список «Вы можете положить» в обратном порядке
// ======================================================================
// Переставляем пункты выпадающего списка задом наперёд (последний — первым). Форму не отправляем.
gwPart('База синдиката: список «Вы можете положить» в обратном порядке', function () {
  'use strict';
  if (!GW_SETTINGS.basePutReverse || location.pathname !== '/object.php') return;
  const sel = document.querySelector('form select[name=putitem]');
  if (!sel || sel.options.length < 2 || sel.dataset.gwrev) return;
  const opts = [...sel.options];
  const chosen = opts.find((o) => o.hasAttribute('selected'));   // если игра сама что-то выбрала — оставляем
  opts.reverse().forEach((o) => sel.appendChild(o));
  sel.dataset.gwrev = '1';
  if (chosen) chosen.selected = true; else sel.selectedIndex = 0;
});

// ======================================================================
// 25. Магазины: избранные предметы — наверху отдела
// ======================================================================
// Гос. магазин (shop.php), магазин за EUN (shopc.php) и магазин синдиката (sshop.php, вместе со званиями):
// у названия звёздочка ☆ / ★.
// Избранные карточки стоят первыми, между собой — в том же порядке, что и в магазине, поэтому
// неважно, как отдел отсортирован. Снял звёздочку — карточка возвращается на своё место.
// Карточку переставляем целиком, вместе с формой «Купить»; сами ничего не нажимаем и не отправляем.
// Хранится в localStorage gw_shop_fav — список кодов предметов.
gwPart('Магазины: избранные предметы — наверху отдела', function () {
  'use strict';
  if (!GW_SETTINGS.shopFav || !/^\/s?shopc?\.php$/.test(location.pathname)) return;
  // Раздел «PTS» магазина синдиката устроен иначе — его не трогаем (текущий раздел в меню выделен жирным)
  if (location.pathname === '/sshop.php' && (/[?&]tshop=pts\b/.test(location.search) ||
      document.querySelector('a[href$="tshop=pts"][style*="bold"]'))) return;
  const KEY = 'gw_shop_fav';
  const load = () => { try { const a = JSON.parse(localStorage.getItem(KEY)); return Array.isArray(a) ? a : []; } catch (e) { return []; } };

  // Карточка предмета: строка с названием, под ней строка со «Стоимость:» / «Вес:» и ссылкой-картинкой на предмет
  // (у предметов, которые продаются только в частных магазинах, цены нет — только вес).
  // ПК: каждая карточка — отдельная таблица. Мобильная: все в одной таблице, карточка — строки до следующей
  const cards = [], rows = new Set();
  for (const b of document.querySelectorAll('td > b')) {
    if (!/^(Стоимость|Вес):$/.test(b.textContent.trim())) continue;
    const row = b.closest('tr'), top = row.previousElementSibling;
    if (rows.has(row)) continue;
    rows.add(row);
    const pic = [...row.querySelectorAll('a[href*="item.php?item_id="]')].find((a) => a.querySelector('img'));
    const head = top && (top.querySelector('a[itemtype]') || top.querySelector('b'));
    if (pic && head) cards.push({ id: /item_id=([^#]+)/.exec(pic.getAttribute('href'))[1], head, top, table: top.closest('table') });
  }
  gwSee('карточки предметов в магазине', cards.length > 0);
  const tops = new Set(cards.map((c) => c.top));
  for (const c of cards) {
    if (cards.filter((x) => x.table === c.table).length < 2) { c.nodes = [c.table]; continue; }
    c.nodes = [c.top];
    for (let n = c.top.nextSibling; n && !tops.has(n); n = n.nextSibling) c.nodes.push(n);
  }
  // Магазин синдиката, «Звания»: карточка — строка с rowspan и строки под ней
  if (!cards.length && location.pathname === '/sshop.php') {
    for (const img of document.querySelectorAll('td[rowspan] > img[src*="/rank"]')) {
      const m = /\/rank(\d+)\.\w+$/.exec(img.getAttribute('src')), td = img.parentNode, tr = td.parentNode;
      const head = tr.querySelector('font.redfont > b');
      if (!m || !head || !/Стоимость:/.test(tr.textContent)) continue;
      const c = { id: 'rank' + m[1], head, nodes: [tr] };
      for (let n = tr.nextSibling, left = td.rowSpan - 1; n && left > 0; n = n.nextSibling) { c.nodes.push(n); if (n.nodeType === 1) left--; }
      cards.push(c);
    }
  }
  if (cards.length < 2) return;

  // На мобильной форма «Купить» начинается в одной ячейке, а кончается в другой: поля связаны с ней только
  // порядком в исходном коде, и при перестановке связь рвётся. Закрепляем её явно — атрибутом form.
  let bound = false;
  function bindForms() {
    if (bound) return;
    bound = true;
    let n = 0;
    for (const f of document.forms) {
      const out = [...f.elements].filter((el) => !f.contains(el));
      if (!out.length) continue;
      if (!f.getAttribute('id')) f.setAttribute('id', 'gwshopf' + (++n));
      out.forEach((el) => el.setAttribute('form', f.getAttribute('id')));
    }
  }
  // Места карточек отмечены комментариями; переставляем карточки между местами. Так работает и там, где
  // карточки лежат не рядом: в магазине синдиката игра не закрывает <center>, и они вложены друг в друга.
  let slots = null, now = cards.slice();
  function arrange() {
    const fav = new Set(load());
    const want = cards.filter((c) => fav.has(c.id)).concat(cards.filter((c) => !fav.has(c.id)));
    if (want.every((c, i) => c === now[i])) return false;
    bindForms();
    if (!slots) slots = cards.map((c) => { const m = document.createComment(''); c.nodes[0].before(m); return m; });
    want.forEach((c, i) => { if (c !== now[i]) slots[i].after(...c.nodes); });
    now = want;
    return true;
  }
  function paint(c) {
    const on = load().includes(c.id);
    c.star.textContent = on ? '★' : '☆';
    c.star.style.color = on ? '#e09000' : '#7a9a7a';
    c.star.title = on ? 'Убрать из избранного' : 'В избранное: будет наверху отдела';
    c.star.setAttribute('aria-pressed', String(on));
  }
  for (const c of cards) {
    const b = document.createElement('span');
    b.setAttribute('role', 'button');
    b.tabIndex = 0;
    b.className = 'gw-shop-star';
    b.style.cssText = 'display:inline-block;cursor:pointer;font:20px/22px arial,sans-serif;padding:3px 9px 3px 3px;margin:-3px 0;vertical-align:middle;user-select:none;-webkit-user-select:none';
    c.star = b;
    paint(c);
    const toggle = (e) => {
      e.preventDefault();
      e.stopPropagation();
      const list = load(), i = list.indexOf(c.id);
      if (i < 0) list.push(c.id); else list.splice(i, 1);
      try { gwSet(KEY, JSON.stringify(list)); } catch (x) {}
      // карточка уезжает — следующую оставляем на том же месте экрана, чтобы список не прыгал
      const near = now[now.indexOf(c) + 1] || now[now.indexOf(c) - 1];
      const top = near.head.getBoundingClientRect().top;
      cards.forEach(paint);
      if (arrange()) window.scrollBy(0, near.head.getBoundingClientRect().top - top);
    };
    b.addEventListener('click', toggle);
    b.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') toggle(e); });
    c.head.before(b);
  }
  if (arrange() && location.hash.length > 1) {                   // пришли по ссылке на конкретный предмет
    const a = document.getElementsByName(decodeURIComponent(location.hash.slice(1)))[0];
    if (a) a.scrollIntoView();
  }
});

// ======================================================================
// 25а. Магазины: описания предметов свёрнуты
// ======================================================================
// Прячем только блок «Описание:», характеристики и кнопки остаются. Нажатие на ⓘ у названия показывает описание одного предмета.
// У телефона и ПК отдельные галочки: настройки могут синхронизироваться между устройствами, а нужны на них разные.
gwPart('Магазины: описания предметов свёрнуты', function () {
  'use strict';
  if (!/^\/s?shopc?\.php$/.test(location.pathname)) return;
  if (!(document.getElementById('pdanavybar') ? GW_SETTINGS.shopDescMob : GW_SETTINGS.shopDescPc)) return;
  const main = (tr) => tr && [...tr.querySelectorAll('td > b')].some((b) => /^(Стоимость|Вес):$/.test(b.textContent.trim()));
  const desc = (tr) => [...tr.querySelectorAll('td > b')].some((b) => b.textContent.trim() === 'Описание:');
  function headOf(b) {                                    // название предмета, к которому относится описание
    for (let tr = b.closest('tr'); tr; tr = tr.parentNode.closest('tr')) {
      let row = tr;                                       // между ценой и описанием бывает строка с бонусами (мобильная)
      for (let i = 0; row && !main(row); i++) row = i < 4 && (row === tr || !desc(row)) ? row.previousElementSibling : null;
      const top = row && row.previousElementSibling;
      const head = top && (top.querySelector('a[itemtype]') || top.querySelector('b'));
      if (head) return head;
    }
    return null;
  }
  // Значок рисуем сами: символ ⓘ каждая система показывает своим шрифтом, в Windows — тонким и крупнее текста.
  // Контур — описание скрыто, залитый кружок — открыто.
  const PDA = !!document.getElementById('pdanavybar'), SIZE = PDA ? 16 : 14;
  const icon = (on) => '<svg width="' + SIZE + '" height="' + SIZE + '" viewBox="0 0 14 14" aria-hidden="true"><circle cx="7" cy="7" r="6.5" fill="' + (on ? '#2e8f36' : 'none') + '" stroke="#2e8f36"/>' +
    '<path d="M6 3h2v2H6zM6 6h2v5H6z" fill="' + (on ? '#ffffff' : '#2e8f36') + '"/></svg>';
  let n = 0;
  for (const b of [...document.querySelectorAll('td > b')]) {
    if (b.textContent.trim() !== 'Описание:') continue;
    const head = headOf(b);
    if (!head) continue;                                  // не нашли, куда поставить ⓘ, — не прячем
    // Описание — текст до первой ссылки, кнопки или другого жирного заголовка
    const part = [b];
    for (let x = b.nextSibling; x && !(x.nodeType === 1 && !/^(BR|I|U)$/.test(x.tagName)) && !(x.nodeType === 3 && /^\s*\[/.test(x.data)); x = x.nextSibling) part.push(x);
    const td = b.parentNode;
    let box = td.parentNode;                              // мобильная: у описания своя строка — прячем её целиком
    if (box.cells.length !== 1 || [...td.childNodes].some((x) => !part.includes(x) && (x.nodeType === 1 || (x.data || '').trim()))) {
      box = document.createElement('div');
      b.before(box);
      box.append(...part);
    }
    box.style.display = 'none';
    const t = document.createElement('span');
    t.className = 'gw-shop-info';
    t.setAttribute('role', 'button');
    t.tabIndex = 0;
    t.style.cssText = 'display:inline-block;cursor:pointer;line-height:0;vertical-align:middle;user-select:none;-webkit-user-select:none;' + (PDA ? 'padding:7px 10px;margin:-7px 0' : 'padding:4px 6px;margin:-4px 0 -4px 2px');
    const paint = () => { const on = box.style.display !== 'none'; t.title = on ? 'Скрыть описание' : 'Показать описание'; t.innerHTML = icon(on); t.setAttribute('aria-expanded', String(on)); };
    const toggle = (e) => { e.preventDefault(); e.stopPropagation(); box.style.display = box.style.display === 'none' ? '' : 'none'; paint(); };
    t.addEventListener('click', toggle);
    t.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') toggle(e); });
    paint();
    head.after(t);
    n++;
  }
  if (n && location.hash.length > 1) {                    // пришли по ссылке на предмет: страница стала короче
    const a = document.getElementsByName(decodeURIComponent(location.hash.slice(1)))[0];
    if (a) a.scrollIntoView();
  }
});

// ======================================================================
// 26. Бой (ПК): своя карточка — первая в списке союзников
// ======================================================================
// На мобильной игра и сама ставит тебя первым, а на ПК ты стоишь среди остальных по номеру.
// Свой бой (b.php) — колонка «Друзья», лог боя (warlog.php) — колонка твоей команды.
// Карточка только переезжает внутри своей колонки: номер и содержимое прежние, форму хода не трогаем.
gwPart('Бой (ПК): своя карточка — первая в списке союзников', function () {
  'use strict';
  if (!GW_SETTINGS.myCardTop || !GW_ME.id) return;
  const FIGHT = /^\/b0\/b\.php/.test(location.pathname);
  if (!FIGHT && !/^\/warlog\.php/.test(location.pathname)) return;
  if (document.getElementById('friends_list_div') || document.getElementById('left_list_div')) return;   // мобильная

  const cardOf = (a) => a.closest('div.customscroll');
  function lift() {
    for (const a of document.querySelectorAll('a[id="userheader' + GW_ME.id + '"]')) {
      const card = cardOf(a), col = card && card.parentNode;
      if (!col || card.closest('form') || !(FIGHT || /^(left|right)_users_block0$/.test(col.id))) continue;
      const first = [...col.children].find((x) => x.matches('div.customscroll') && x.querySelector('a[id^="userheader"]'));
      if (first && first !== card) col.insertBefore(card, first);
    }
  }
  lift();
  gwOnDom(lift, 0);                // колонки обновляются по ходу боя
});

// ======================================================================
// 28. Режим координатора: сводка по командам, сбор приказа, замены
// ======================================================================
// Включается галочкой в настройках (по умолчанию выключен). Плашки наёмников и расчёт «при входе» для себя
// в этом режиме скрыты. Скрипт ничего не отправляет: готовый приказ только подставляется в поле чата.
gwPart('Режим координатора: сводка по командам, сбор приказа, замены', function () {
  'use strict';
  if (!GW_SETTINGS.dcCoord || !(GW_BT.FIGHT || GW_BT.WATCH)) return;
  const FIGHT = GW_BT.FIGHT, norm = GW_BT.norm;
  const bid = (/[?&]bid=(\d+)/.exec(location.search) || [])[1] || ((document.querySelector('form input[name=bid]') || {}).value) || '';
  if (!bid || /[?&]t=\d+/.test(location.search) || !document.getElementById('ticker')) return;   // только живой бой
  const PDA = !!(document.getElementById('friends_list_div') || document.getElementById('left_list_div'));

  const jget = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } };
  const jset = (k, v) => { try { gwSet(k, JSON.stringify(v)); } catch (e) {} };
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const key = (s) => norm(s).replace(/\s*\[NPC\]$/i, '').replace(/ё/g, 'е').toLowerCase();
  const nick = (s) => norm(s).replace(/\s*\[NPC\]$/i, '');
  const PFX = String(GW_CONFIG.coordPrefix || '!*');
  const SNIPE = Math.max(1, +GW_CONFIG.sniperDmg || 150);

  // ---------- Навыки: [сокращение, сколько ходов действует] ----------
  const COMMON = { 'силовое поле': ['СП', 2], 'медик': ['Мед', 1], 'инсайт': ['Инс', 2], 'перевязка': ['Пер', 3] };
  const SPEC = {
    snipe: { 'авиаудар': ['Ави', 1], 'шаг назад': ['ШН', 1], 'личный враг': ['ЛВ', 2] },
    heavy: { 'свинцовый дождь': ['СД', 1], 'подавление огня': ['ПО', 3], 'свинцовый ливень': ['СЛ', 2], 'заградительный огонь': ['ЗО', 1] },
    auto: { 'попутный ветер': ['ПВ', 2], 'ближний бой': ['ББ', 2], 'бронебойные пули': ['БП', 2] },
    sgun: { 'выстрел из тени': ['ВТ', 3], 'длинные руки': ['ДР', 3], 'точный залп': ['ТЗ', 1], 'картечь': ['Кар', 1] },
    pistols: { 'рывок вперед': ['РВ', 2], 'выстрел правши': ['ВП', 1], 'двойной удар': ['ДУ', 1] },
    explosives: { 'большой взрыв': ['БВ', 1], 'дымовой залп': ['ДЗ', 1], 'выстрел с самонаведением': ['СН', 1], 'рокетджамп': ['РД', 1] },
  };
  const GUN = { snipe: 'Снайперская винтовка', heavy: 'Пулемёт', auto: 'Автомат', sgun: 'Дробовик', pistols: 'Пистолеты и ПП', explosives: 'Гранатомёт' };
  // В приказе не предлагаем: этими навыками обычно не пользуются. В сводке и в приказе, набранном руками, они остаются.
  const RARE = ['инсайт', 'перевязка', 'авиаудар', 'свинцовый дождь', 'бронебойные пули', 'ближний бой', 'выстрел из тени', 'длинные руки', 'точный залп', 'рывок вперед', 'выстрел с самонаведением'];
  const skillOf = (s) => {
    if (COMMON[s]) return { ab: COMMON[s][0], d: COMMON[s][1], common: true };
    for (const t in SPEC) if (SPEC[t][s]) return { ab: SPEC[t][s][0], d: SPEC[t][s][1], common: false };
    return { ab: s.slice(0, 3), d: 1, common: false };
  };

  // ---------- Память боя ----------
  const MEM = 'gw_coord_' + bid, UI = 'gw_coord_ui', RNG = 'gw_coord_rng', SEL = 'gw_coord_sel_' + bid;
  try {                                                   // бои старше двух суток не нужны
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i);
      if (/^gw_coord_\d+$/.test(k || '') && k !== MEM && Date.now() - (jget(k, {}).t || 0) > 2 * 86400000) localStorage.removeItem(k);
    }
  } catch (e) {}
  // Память боя приводим к ожидаемому виду: числа — числа, строки — строки
  const str = (x) => typeof x === 'string';
  const mem = ((m) => {
    const sk = {};
    for (const w of Object.keys(gwObj(m.sk))) {
      if (w === '__proto__') continue;
      sk[w] = {};
      for (const k of Object.keys(gwObj(m.sk[w]))) if (k !== '__proto__' && gwNum(m.sk[w][k])) sk[w][k] = gwNum(m.sk[w][k]);
    }
    const ord = (Array.isArray(m.ord) ? m.ord : []).filter((o) => o && str(o.w) && str(o.e)).map((o) => ({ t: gwNum(o.t), w: o.w, e: o.e, n: gwNum(o.n) }));
    const out = { sk, ord, from: gwNum(m.from), side: m.side === 'red' || m.side === 'blue' ? m.side : '' };
    if (gwNum(m.t)) out.t = m.t;
    return out;
  })(gwObj(jget(MEM, {})));
  let memRaw = JSON.stringify(mem);
  function saveMem() { const r = JSON.stringify(mem); if (r === memRaw) return; mem.t = Date.now(); memRaw = JSON.stringify(mem); jset(MEM, mem); }
  const ui = Object.assign({ open: !PDA, full: !PDA, sort: 'num' }, gwObj(jget(UI, {})));
  ui.open = !!ui.open; ui.full = !!ui.full; if (!str(ui.sort)) ui.sort = 'num';
  const sel = Object.assign({ who: [], tgt: '', gunSk: '', comSk: '', plan: [] }, (() => { try { return gwObj(JSON.parse(sessionStorage.getItem(SEL))); } catch (e) { return null; } })() || {});
  sel.who = (Array.isArray(sel.who) ? sel.who : []).filter(str);
  for (const k of ['tgt', 'gunSk', 'comSk']) if (!str(sel[k])) sel[k] = '';
  sel.plan = (Array.isArray(sel.plan) ? sel.plan : []).filter((p) => p && str(p.id) && str(p.name)).map((p) => {
    const o = { id: p.id, name: p.name, foe: !!p.foe, r: typeof p.r === 'number' && isFinite(p.r) ? p.r : null };
    if (gwNum(p.far)) o.far = p.far;
    if (str(p.w)) o.w = p.w;
    return o;
  });
  const saveSel = () => { try { sessionStorage.setItem(SEL, JSON.stringify(sel)); } catch (e) {} };

  // ---------- Лог ----------
  function curTurn() {
    const inp = document.querySelector('form[name=battleform] input[name=turn]');
    if (inp && +inp.value) return +inp.value;
    const m = /Ход #(\d+)/.exec(document.title) || /Ход #(\d+)/.exec((document.getElementById('timer_block0') || {}).textContent || '');
    return m ? +m[1] : 0;
  }
  // Навыки из лога (подчёркнутый ник с подсказкой) и что бойцы сделали в последнем ходе
  function readLog() {
    const els = FIGHT ? [document.getElementById('battlelog_div0')]
      : [...document.querySelectorAll('div[class^="warlog_turn"]')].concat(document.getElementById('chatlog_block0'));
    const html = els.filter(Boolean).map((x) => x.innerHTML).join('<br>');
    const segs = [];
    let min = 0, max = 0;
    for (const g of html.split(/<br\s*\/?>/i)) {
      const m = /turn:\s*(\d+)/.exec(g) || /#(\d+)\s*:/.exec(g);
      if (/начался бой/.test(g)) min = 1;
      if (!m || /talk\s*-/.test(g)) continue;
      const t = +m[1];
      if (t && /warlog_|пропускает ход|подходит/.test(g)) { if (!min || t < min) min = t; if (t > max) max = t; }
      segs.push([t, g]);
    }
    const act = {};
    for (const [t, g] of segs) {
      const last = t === max && /(стрел|метил|целил|палил|пропускает ход|взорвал|активирует|запустил|закрывает)/.test(g);
      if (!last && !/showtitle/.test(g)) continue;
      const div = gwFrag(g);
      const bs = [...div.querySelectorAll('b')].filter((b) => !b.closest('.warlog_damage')).map((b) => norm(b.textContent));
      if (!bs.length) continue;
      const sp = div.querySelector('span[title]');
      if (sp && /стрел|метил|целил|палил|взорвал|запустил|активирует|Взрыв|лечит|закрывает|отходит/.test(g)) {
        const who = key(sp.textContent), own = mem.sk[who] || (mem.sk[who] = {});
        for (const s of sp.getAttribute('title').split(/\s*\+\s*/)) { const k = norm(s).replace(/ё/g, 'е').toLowerCase(); if (k && !own[k]) own[k] = t; }
      }
      if (!last) continue;
      const a = act[key(bs[0])] || (act[key(bs[0])] = { tgt: [] });
      if (/пропускает ход/.test(g)) { if (!/замена/.test(g)) a.skip = true; }
      else if (/(стрел|метил|целил|палил)/.test(g) && bs[1]) a.tgt.push(key(bs[1]));
      else a.other = true;
    }
    if (min && (!mem.from || min < mem.from)) mem.from = min;
    return { act, turn: max };
  }
  // Ходы, которые наши уже заявили (игра показывает их в своём бою)
  function declared() {
    const box = document.getElementById('current_turn_div'), out = {};
    if (!box) return out;
    for (const g of box.innerHTML.split(/<br\s*\/?>/i)) {
      const div = gwFrag(g);
      const m = /^(.+?):\s/.exec(norm(div.textContent) + ' ');
      if (!m) continue;
      const n = /»\s*(\d+)\./.exec(norm(div.textContent));
      out[key(m[1])] = { num: n ? +n[1] : 0 };
    }
    return out;
  }

  // ---------- Команды ----------
  let T = null;                                           // разбор страницы: { our, foe, side, c, … }
  function readAll() {
    const tm = GW_BT.teams();
    let [a, b] = tm;
    const cache = gwObj(jget('gwMerc_' + bid, {})), sy = gwObj(cache.synds);
    for (const k of Object.keys(sy)) if (!Array.isArray(sy[k])) delete sy[k];
    let side, fixed = true;
    if (FIGHT) {
      const p = (l) => { const x = l.map((f) => f.pos).filter((v) => v !== null); return x.reduce((s, v) => s + v, 0) / (x.length || 1); };
      side = p(a) <= p(b) ? 'red' : 'blue';
    } else {
      const me = key(GW_ME.nick), mine = (sd) => (sy[sd] || []).includes(GW_CONFIG.syndId) && !(cache.free && cache.free[sd]);
      const has = (l) => me && l.some((f) => key(f.name) === me);
      side = has(a) ? 'red' : has(b) ? 'blue' : mine('red') ? 'red' : mine('blue') ? 'blue' : '';
      if (!side) { side = mem.side || 'red'; fixed = false; }
      if (side === 'blue') [a, b] = [b, a];
    }
    const alive = (l) => l.filter((f) => f.hp > 0 || !f.max);
    a = alive(a); b = alive(b);
    const red = side === 'red' ? a : b, blue = side === 'red' ? b : a;
    let c = GW_BT.mapCenter(a.concat(b)), up;                                             // центр со схемы, иначе считаем
    const calc = GW_BT.center(red, blue, FIGHT ? true : undefined);
    if (c === null) c = calc;
    if (FIGHT) up = c === calc;
    for (const f of a.concat(b)) { f.k = key(f.name); f.line = c === null || f.pos === null ? null : Math.abs(f.pos - c); f.sk = mem.sk[f.k] || {}; }
    // дальности бойцов запоминаем: у ожидающих замены оружие не видно
    const rng = gwObj(jget(RNG, {}));
    let ch = false;
    for (const k of Object.keys(rng)) if (!Array.isArray(rng[k]) || typeof rng[k][0] !== 'number' || !str(rng[k][1] || '')) { delete rng[k]; ch = true; }
    for (const f of a.concat(b)) if (f.enter !== null) {
      const k = 'u' + f.id, v = [f.enter, f.guns.map((g) => g.n).join(' + ')];
      if (rng[k] && rng[k].join() === v.join()) continue;
      delete rng[k]; rng[k] = v; ch = true;
    }
    if (ch) { const ks = Object.keys(rng); ks.slice(0, Math.max(0, ks.length - 1500)).forEach((k) => delete rng[k]); jset(RNG, rng); }
    return { our: a, foe: b, side, fixed, c, up, flip: !!tm.flip, synds: { our: sy[side] || [], foe: sy[side === 'red' ? 'blue' : 'red'] || [] }, slots: slots(side), cand: candidates(a.concat(b)), rng };
  }
  function slots(side) {                                  // сколько замен осталось: «[2 замены]» (ПК) или «(16+3)» (мобильная)
    const one = (sd) => {
      const el = document.getElementById(sd === 'red' ? 'show_leftusers_button' : 'show_rightusers_button');
      if (el) { const m = /\(\d+\s*(?:\+\s*(\d+))?\)/.exec(el.textContent); return m && !FIGHT ? +(m[1] || 0) : null; }
      const td = [...document.querySelectorAll('td.redhead')].find((x) => new RegExp((sd === 'red' ? 'Красная' : 'Синяя') + '\\s+команда').test(x.textContent));
      const m = td && /\[(\d+)\s*замен/.exec(td.textContent);
      return td ? (m ? +m[1] : 0) : null;
    };
    return { our: one(side), foe: one(side === 'red' ? 'blue' : 'red') };
  }
  // Кто может войти: зелёные ники в «Наблюдателях», которых ещё нет в бою
  function candidates(inFight) {
    const td = document.getElementById('observers_block0') ||
      [...document.querySelectorAll('td')].find((t) => !t.querySelector('td') && /^\s*Наблюдатели/.test(t.textContent));
    const here = new Set(inFight.map((f) => f.id)), out = [];
    if (td) for (const a of td.querySelectorAll('a[href*="info.php?id="]')) {
      const id = (/id=(\d+)/.exec(a.getAttribute('href')) || [])[1];
      if (!/33AA33/i.test(a.getAttribute('style') || '') && !/rgb\(51, 170, 51\)/.test(a.style.color) || here.has(id)) continue;
      const s = a.parentNode.querySelector('a[href*="syndicate.php?id="]');
      out.push({ id, name: norm(a.textContent), synd: s ? +(/id=(\d+)/.exec(s.getAttribute('href')) || [])[1] : 0 });
    }
    return out;
  }

  // ---------- Проверка приказа ----------
  const dist = (f, e) => (f.pos === null || e.pos === null ? null : Math.abs(f.pos - e.pos));
  const can = (f, e) => { const d = dist(f, e); return d === null || f.reach === null ? null : d <= f.reach; };
  function check(who, tgt, skills) {
    const w = [], all = skills.join();
    for (const f of who) {
      const far = /длинные руки/.test(all), r = f.reach === null ? null : f.reach + (/большой взрыв/.test(all) ? 1 : 0);
      if (tgt && !far) {
        const d = dist(f, tgt);
        if (r === null) w.push(['?', nick(f.name) + ': дальность оружия неизвестна, до цели ' + d]);
        else if (d !== null && d > r) w.push(['!', nick(f.name) + ' не достаёт: до цели ' + d + ', дальность ' + r + ' (не хватает ' + (d - r) + ')']);
      }
      for (const skill of skills) {
        const s = skillOf(skill);
        const was = Object.keys(f.sk).find((k) => (k === skill ? true : skillOf(k).common === s.common));
        if (was) w.push(['!', nick(f.name) + ': ' + (s.common ? 'общий навык' : 'навык оружия') + ' уже использован (' + was + ', ход ' + f.sk[was] + ')']);
        else if (!s.common && f.type && SPEC[f.type] && !SPEC[f.type][skill]) w.push(['!', nick(f.name) + ': у его оружия нет навыка «' + skill + '»']);
      }
    }
    return w;
  }
  // Разбор приказа, набранного в чате: «!*ник1, ник2 - 9, попутный ветер; ник3 - 10»
  function parseOrder(text) {
    text = norm(text);
    if (!text.startsWith(PFX)) return [];
    const out = [];
    for (const part of text.slice(PFX.length).split(';')) {
      const i = part.lastIndexOf(' - ');
      if (i < 0) continue;
      const names = part.slice(0, i).split(',').map(key).filter(Boolean), right = norm(part.slice(i + 3));
      const who = T.our.filter((f) => names.includes(f.k));
      const n = /^(\d+)/.exec(right);
      const tgt = (n && T.foe.find((e) => e.num === +n[1])) || T.foe.find((e) => key(right.split(',')[0]) === e.k) || null;
      const low = right.toLowerCase().replace(/ё/g, 'е');
      const skills = Object.keys(COMMON).concat(...Object.values(SPEC).map(Object.keys)).filter((s) => low.includes(s));
      if (who.length) out.push({ who, tgt, skills });
    }
    return out;
  }

  // ---------- Поле чата ----------
  const field = () => document.getElementById('message_to_warlog') || document.getElementById('msgline') || document.getElementById('newmessage_id');
  (function chat() {
    const f = field();
    if (!f) return;
    const base = f.value;
    // В наблюдении на ПК поле не мешает автообновлению — «!*» стоит всегда. В своём бою и на мобильной непустое поле
    // останавливает обновление страницы, поэтому «!*» появляется при касании и убирается, если ничего не написано.
    const always = GW_BT.WATCH && f.id === 'message_to_warlog';
    if (always && !f.value) f.value = PFX;
    f.addEventListener('focus', () => { if (!f.value || f.value === base && base.length < 2) { f.value = PFX; f.setSelectionRange(PFX.length, PFX.length); } });
    f.addEventListener('blur', () => { if (!always && f.value === PFX) f.value = base; });
    f.addEventListener('input', () => warnTyped());
    if (f.form) f.form.addEventListener('submit', () => {   // запоминаем приказ, чтобы потом сверить с ходом
      for (const o of parseOrder(f.value)) if (o.tgt) for (const w of o.who) {
        mem.ord = mem.ord.filter((x) => !(x.t === curTurn() && x.w === w.k)).slice(-150);
        mem.ord.push({ t: curTurn(), w: w.k, e: o.tgt.k, n: o.tgt.num });
      }
      saveMem();
    });
  })();
  function toChat(text) {
    const f = field();
    if (!f) { copy(PFX + text); return; }
    const v = norm(f.value);
    f.value = v.startsWith(PFX) && v.length > PFX.length ? v + '; ' + text : PFX + text;
    f.focus();
    try { f.setSelectionRange(f.value.length, f.value.length); } catch (e) {}
    warnTyped();
  }
  function copy(text, el) {
    const done = () => { if (el) { const t = el.textContent; el.textContent = '✓'; setTimeout(() => { el.textContent = t; }, 700); } };
    const old = () => {
      const t = document.createElement('textarea');
      t.value = text; t.style.cssText = 'position:fixed;left:-999px;top:0'; document.body.appendChild(t); t.select();
      try { document.execCommand('copy'); done(); } catch (e) {}
      t.remove();
    };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, old); else old();
  }

  // ---------- Замены: расчёт очереди ----------
  // Каждый вошедший, если он ближе к врагу, становится новой точкой отсчёта центра для следующих
  function simulate(plan) {
    const P = { red: [], blue: [] }, me = T.side, he = me === 'red' ? 'blue' : 'red';
    P[me] = T.our.map((f) => ({ pos: f.pos })); P[he] = T.foe.map((f) => ({ pos: f.pos, f }));
    const res = plan.map((p) => {
      const side = p.foe ? he : me, c = GW_BT.center(P.red, P.blue, T.up);
      if (c === null || p.r === null || p.r === '') return { p, c, pos: null };
      const pos = GW_BT.spot(c, side, +p.r);
      P[side].push({ pos, f: { name: p.name, num: 0 }, plan: true });
      return { p, c, pos, c2: GW_BT.center(P.red, P.blue, T.up) };
    });
    for (const x of res) {
      if (x.pos === null) { x.hit = []; continue; }
      const en = P[x.p.foe ? me : he];
      x.hit = en.map((e) => ({ f: e.f, d: Math.abs(e.pos - x.pos) })).filter((e) => e.d <= (x.p.far || +x.p.r)).sort((u, v) => u.d - v.d);
      x.near = en.length ? Math.min(...en.map((e) => Math.abs(e.pos - x.pos))) : null;
    }
    return res;
  }
  // Оценка очереди для подбора: сколько врагов достанут свои. Тот же расчёт, что в simulate, но без промежуточных
  // списков: подбор вызывает его тысячи раз
  function score(plan) {
    const mine = T.side === 'red', he = mine ? 'blue' : 'red';
    if (!T.base) {
      const num = (l) => l.map((f) => f.pos).filter((x) => x !== null), our = num(T.our), foe = num(T.foe);
      T.base = { red: Math.max(...(mine ? our : foe)), blue: Math.min(...(mine ? foe : our)), foe: T.foe.map((f) => +f.pos) };
    }
    let red = T.base.red, blue = T.base.blue;
    const foes = T.base.foe.slice(), at = [];
    for (const p of plan) {
      if (red === -Infinity || blue === Infinity || p.r === null || p.r === '') continue;
      const h = (red + blue) / 2, c = T.up === undefined ? (h < 0 ? -Math.ceil(-h) : Math.ceil(h)) : T.up ? Math.ceil(h) : Math.floor(h);
      const side = p.foe ? he : T.side, pos = GW_BT.spot(c, side, +p.r);
      if (side === 'red') { if (pos > red) red = pos; } else if (pos < blue) blue = pos;
      if (p.foe) foes.push(pos); else at.push(pos, p.far || +p.r);
    }
    let sum = 0;
    for (let i = 0; i < at.length; i += 2) {
      let n = 0;
      for (const e of foes) if (Math.abs(e - at[i]) <= at[i + 1]) n++;
      if (n) sum += n + 0.01;
    }
    return sum;
  }
  function bestOrder(plan) {                              // свои переставляются, вошедшие враги остаются на своих местах
    const own = plan.filter((p) => !p.foe && p.r !== null && p.r !== '');
    if (own.length < 2) return plan;
    const fill = (perm) => { let i = 0; return plan.map((p) => (own.includes(p) ? perm[i++] : p)); };
    let best = plan, bs = score(plan);
    const see = (perm) => { const q = fill(perm), s = score(q); if (s > bs + 1e-9) { bs = s; best = q; } };
    if (own.length <= 6) {
      const go = (a, rest) => { if (!rest.length) see(a); rest.forEach((x, i) => go(a.concat(x), rest.filter((_, j) => j !== i))); };
      go([], own);
    } else {                                              // длинная очередь: сначала малые дальности, затем улучшаем перестановками
      let cur = own.slice().sort((x, y) => x.r - y.r);
      see(cur);
      for (let k = 0; k < 3; k++) for (let i = 0; i < cur.length; i++) for (let j = i + 1; j < cur.length; j++) {
        const n = cur.slice(); [n[i], n[j]] = [n[j], n[i]];
        if (score(fill(n)) > score(fill(cur))) { cur = n; see(cur); }
      }
    }
    return best;
  }

  // Своим из очереди — и порядок, и оружие из загруженного состава
  const withGun = (p, g) => Object.assign({}, p, { r: g.r, far: g.far, w: g.n });
  // Варианты бойца: что сейчас в руках (если открывали его страницу) и что записано в составе
  function vars(p) {
    const s = GW_ROSTER.seen(p.id), v = GW_ROSTER.of(p.name);
    return s && s.v ? [Object.assign({ now: true }, s.v)].concat(v.filter((g) => g.n !== s.v.n && !(g.s === s.v.s && g.r === s.v.r))) : v;
  }
  function bestGuns(plan) {
    const own = plan.filter((p) => !p.foe && (p.r !== null || vars(p).length));
    const opts = own.map((p) => { const v = vars(p); return v.length ? v.map((g) => withGun(p, g)) : [p]; });
    const slots = plan.map((p, i) => (own.includes(p) ? i : -1)).filter((i) => i >= 0);
    const put = (l) => { const q = plan.slice(); l.forEach((p, k) => { q[slots[k]] = p; }); return q; };
    let best = plan, bs = score(plan), size = 1;
    const see = (l) => { const q = put(l), v = score(q); if (v > bs + 1e-9) { bs = v; best = q; return true; } return false; };
    opts.forEach((o, i) => { size *= o.length * (i + 1); });
    if (size <= 8000) {
      const go = (a, rest) => { if (!rest.length) see(a); rest.forEach((o, i) => { const r = rest.filter((_, j) => j !== i); o.forEach((p) => go(a.concat(p), r)); }); };
      go([], opts);
      return best;
    }
    // длинная очередь: от нескольких начальных расстановок улучшаем обменами мест и сменой оружия
    const by = {};
    own.forEach((p, i) => { by[p.id] = opts[i]; });
    const pick = (o, f) => o.slice().sort(f)[0], up = (a, b) => a.r - b.r, dn = (a, b) => b.r - a.r;
    for (const start of [opts.map((o) => pick(o, dn)).sort(up), opts.map((o) => pick(o, up)).sort(up), opts.map((o) => pick(o, dn)).sort(dn)]) {
      let cur = start, cs = score(put(cur));
      see(cur);
      for (let more = true, k = 0; more && k < 6; k++) {
        more = false;
        const test = (n) => { const v = score(put(n)); if (v > cs + 1e-9) { cur = n; cs = v; more = true; see(n); } };
        for (let i = 0; i < cur.length; i++) {
          for (const p of by[cur[i].id]) if (p.w !== cur[i].w) { const n = cur.slice(); n[i] = p; test(n); }
          for (let j = i + 1; j < cur.length; j++) { const n = cur.slice(); [n[i], n[j]] = [n[j], n[i]]; test(n); }
        }
      }
    }
    return best;
  }

  // ---------- Вид ----------
  const css = document.createElement('style');
  css.textContent = `
.gwc{margin:5px auto;max-width:1100px;box-sizing:border-box;font:8pt/1.3 verdana,geneva,arial;color:#003300;background:#f5fff5;border:1px solid #99cc99;border-radius:4px;text-align:left}
.gwc *{box-sizing:border-box}
.gwc-h{display:flex;flex-wrap:wrap;gap:3px 10px;align-items:center;padding:4px 8px;background:#d0eed0;cursor:pointer}
.gwc-b{padding:4px 6px}.gwc-2{display:flex;gap:8px;align-items:flex-start}.gwc-2>div{flex:1 1 0;min-width:0}
.gwc table{border-collapse:collapse;width:100%;font-size:8pt}.gwc td,.gwc th{padding:1px 3px;font-size:8pt;white-space:nowrap;text-align:right;color:#003300}
.gwc th{font-weight:normal;color:#557755;font-size:7pt;cursor:pointer}.gwc tr.r{border-top:1px solid #d6ead6;cursor:pointer}.gwc tr.r:hover{background:#e6f8e6}
.gwc .gi{width:19px;padding:1px 2px}.gwc .gi img{display:block}
.gwc .nk{width:99%;max-width:0;text-align:left;padding:1px 2px}
.gwc .bar{position:relative;display:flex;justify-content:space-between;gap:4px;height:19px;line-height:17px;padding:0 4px;border:1px solid #a9cfa9;border-radius:3px;background:#fff;overflow:hidden}
.gwc .bar i{position:absolute;left:0;top:0;bottom:0;background:#b5e3b5}.gwc .bar b,.gwc .bar span{position:relative;overflow:hidden;text-overflow:ellipsis}.gwc .bar span{flex:none;color:#335533}
.gwc .rg .bar{border-color:#ff8c00;box-shadow:0 0 0 1px #ff8c00}.gwc .rg .bar i{background:#ffc46b}
.gwc .bd .nk{padding:3px 2px}.gwc .bd .bar{border-color:#cc0000;box-shadow:0 0 0 1px #cc0000}.gwc .bd.rg .bar{border-color:#ff8c00;box-shadow:0 0 0 2px #cc0000}
.gwc tr.on{background:#cfe0ff!important}.gwc tr.tg{background:#ffd3d3!important}.gwc tr.no{opacity:.45}
.gwc .ok{color:#1b7e2a;font-weight:bold}.gwc .bad{color:#cc0000;font-weight:bold}.gwc .mut{color:#668866}
.gwc .sk{display:inline-block;min-width:18px;padding:0 2px;border-radius:3px;background:#dfe7f7;color:#223a7a;text-align:center;font-size:7pt}.gwc .sk.a{background:#30449e;color:#fff}.gwc .sk.f{background:none;color:#99bb99}
.gwc a{color:#004400;font-size:8pt;text-decoration:none;cursor:pointer}
.gwc .bt{display:inline-block;padding:2px 8px;border:1px solid #88bb88;border-radius:10px;background:#fff}.gwc .bt.x{background:#2e7d32;color:#fff;border-color:#2e7d32}.gwc .bt.s{background:#30449e;color:#fff;border-color:#30449e}
.gwc .bar .bl{margin-right:auto;display:flex;align-self:center}.gwc .kl{margin-left:auto;padding:0 4px;border-radius:3px;background:#cc0000;color:#fff;position:relative;flex:none}
.gwc .wt{margin-top:4px;padding-top:3px;border-top:1px dashed #99cc99}.gwc .wt tr{border-top:1px solid #e3f0e3}.gwc.m .wt td{padding:4px 3px}
.gwc .bx{margin-top:5px;padding:5px 6px;border-top:1px dashed #99cc99}.gwc .cmd{flex:1 1 240px;padding:3px 6px;border:1px solid #99cc99;border-radius:3px;background:#fff;min-height:21px;font-weight:bold;white-space:normal;word-break:break-word}
.gwc .fl{display:flex;flex-wrap:wrap;gap:4px 5px;align-items:center}.gwc input,.gwc select{font-size:8pt;padding:1px 2px}
.gwc.m{font-size:9pt}.gwc.m td,.gwc.m a,.gwc.m .bar{font-size:9pt}.gwc.m .bar{height:26px;line-height:24px}.gwc.m .gwc-2{display:block}.gwc.m .bt{padding:5px 11px;border-radius:14px}
.gwc.m .wide{overflow-x:auto}.gwc.m.full .nk{min-width:175px}`;
  document.head.appendChild(css);

  const root = document.createElement('div');
  root.className = 'gwc' + (PDA ? ' m' : '');
  function place() {
    if (root.isConnected) return true;
    if (!FIGHT) {
      const area = document.getElementById('battle_area_block0');                       // ПК: между схемой и чатом
      if (area) { area.after(root); return true; }
    }
    const lb = document.getElementById('show_leftusers_button'), t = lb && lb.closest('table');   // мобильная: под строкой команд
    if (t) { t.after(root); return true; }
    const map = document.querySelector('div[data-comment="basic_tactical"]'), mb = map && map.closest('div.greenbrightbg');
    if (mb) { mb.after(root); return true; }                                             // ПК, свой бой: под схемой
    const f = field(), tb = f && f.closest('table');
    if (tb) { tb.before(root); return true; }
    return false;
  }

  const sign = (x) => ((T.flip ? -x : x) < 0 ? '−' : '') + Math.abs(x);                // место — как его показывает игра
  const avg = (l, k) => (l.length ? Math.round(l.reduce((s, f) => s + f[k], 0) / l.length) : 0);
  const pct = (f) => (f.max ? Math.round(f.hp / f.max * 100) : 0);
  const COLS = [['num', '№'], ['gun', '', 'Оружие'], ['hp', 'боец, HP'], ['line', 'лин', 'Расстояние до динамического центра'], ['bonus', 'урон', 'Бонус урона, %'], ['arm', 'бр', 'Активная защита, %: среднее по голове, корпусу и ногам'], ['vis', 'вид', 'Видимость, %'], ['gren', 'граната'], ['sk', 'навыки', 'Слева — навык оружия, справа — общий. ○ — ещё не использован, синий — действует сейчас']];

  const bleed = (f) => (GW_BLEED ? GW_BLEED(f.id) : null);                              // null — не кровит или подсветка выключена
  function skillCells(f, cur) {
    const cell = (common) => {
      const k = Object.keys(f.sk).find((s) => skillOf(s).common === common);
      if (!k) return '<span class="sk f" title="' + (common ? 'Общий навык' : 'Навык оружия') + ' ещё не использован">○</span>';
      const s = skillOf(k), left = f.sk[k] + s.d - cur;
      return '<span class="sk' + (left > 0 ? ' a' : '') + '" title="' + esc(k) + ', ход ' + f.sk[k] + (left > 0 ? ', может действовать ещё ' + left + ' ход.' : '') + '">' + esc(s.ab) + '</span>';
    };
    return cell(false) + ' ' + cell(true);
  }
  function table(list, foe, cur, decl) {
    const other = foe ? T.our : T.foe, who = T.our.filter((f) => sel.who.includes(f.id)), tgt = T.foe.find((e) => e.id === sel.tgt);
    const S = ui.sort, by = { num: (f) => f.num, gun: (f) => Object.keys(SPEC).indexOf(f.type), hp: pct, line: (f) => (f.line === null ? 999 : f.line), bonus: (f) => -f.bonus, arm: (f) => f.arm, vis: (f) => -f.vis, gren: (f) => (f.gren ? 0 : 1), sk: (f) => Object.keys(f.sk).length }[S] || ((f) => f.num);
    const showTurn = !foe && (FIGHT || mem.ord.some((o) => o.t === cur));
    const cols = COLS.filter((c) => ui.full || ['num', 'gun', 'hp', 'line', 'sk'].includes(c[0]));
    let h = '<table><tr>' + cols.map((c) => '<th data-sort="' + c[0] + '" title="' + esc((c[2] ? c[2] + '. ' : '') + 'Нажми, чтобы отсортировать') + '"' + (c[0] === 'hp' ? ' style="text-align:left"' : '') + '>' + c[1] + (S === c[0] ? ' ▾' : '') + '</th>').join('') +
      '<th title="' + (foe ? 'Сколько наших достают его сейчас' : 'Скольких врагов достаёт сейчас') + '">' + (foe ? 'дост.' : 'цели') + '</th>' + (showTurn ? '<th title="Кого заявил целью. Зелёный — как в приказе, красный — другая цель">ход</th>' : '') + '<th></th></tr>';
    for (const f of list.slice().sort((x, y) => by(x) - by(y) || x.num - y.num)) {
      const bl = bleed(f), rage = f.hp * 2 < f.max, hit = other.filter((o) => (foe ? can(o, f) : can(f, o)));
      const unk = foe ? other.some((o) => can(o, f) === null) : f.reach === null;
      let cls = 'r' + (rage ? ' rg' : '') + (bl ? ' bd' : '');
      if (foe ? sel.tgt === f.id : sel.who.includes(f.id)) cls += foe ? ' tg' : ' on';
      else if (foe ? who.length && !tgt && who.every((w) => can(w, f) === false) : tgt && can(f, tgt) === false) cls += ' no';
      const lc = !foe && tgt ? (can(f, tgt) ? 'ok' : can(f, tgt) === false ? 'bad' : '') : '';
      let kill = '';
      if (foe) {
        const sn = T.our.filter((o) => o.type === 'snipe' && can(o, f)), need = Math.ceil(f.hp / SNIPE);
        if (need <= sn.length) kill = '<a class="kl" data-kill="' + f.id + '" title="Добить: хватит ' + need + ' снайп. по ' + SNIPE + ' (достают: ' + esc(sn.map((x) => nick(x.name)).join(', ')) + '). Нажми — соберу приказ">⌖' + need + '</a>';
      }
      const cell = {
        num: '<td class="mut">' + f.num + '</td>',
        gun: '<td class="gi">' + (GUN[f.type] ? '<img src="https://images.gwars.io/i/wargroup/skill_combat_' + f.type + '.svg" width="15" height="15" alt="" title="' + esc([GUN[f.type] || ''].concat(f.guns.map((g) => g.n + ' — дальность ' + g.r)).filter(Boolean).join('\n')) + '">' : '') + '</td>',
        hp: '<td class="nk"><div class="bar" title="' + esc(f.name) + ': ' + f.hp + '/' + f.max + (rage ? ' — ярость' : '') + (f.guns.length ? '\n' + esc(f.guns.map((g) => g.n + ' — дальность ' + g.r).join('\n')) : '') + '\nНанёс ' + f.dmg + (f.last ? ', за прошлый ход ' + f.last : '') + '"><i style="width:' + pct(f) + '%"></i><b>' + (rage ? '🔥' : '') + esc(f.name) + '</b>' + (bl ? '<span class="bl" title="' + esc(bl.tip) + '">' + bl.html + '</span>' : '') + kill + '<span>' + (ui.full ? f.hp + ' · ' : '') + pct(f) + '%</span></div></td>',
        line: '<td class="' + lc + '" title="Место ' + (f.pos === null ? '?' : sign(f.pos)) + (f.reach === null ? '' : ', дальность ' + f.reach) + '">' + (f.line === null ? '?' : f.line) + '</td>',
        bonus: '<td>+' + f.bonus + '%</td>', arm: '<td>' + f.arm + '</td>', vis: '<td>' + f.vis + '%</td>',
        gren: '<td>' + (f.gren ? esc(f.gren) : '<span class="mut">—</span>') + '</td>', sk: '<td>' + skillCells(f, cur) + '</td>',
      };
      let turn = '';
      if (showTurn) {
        const o = mem.ord.find((x) => x.t === cur && x.w === f.k), d = decl[f.k];
        turn = '<td>' + (d ? (d.num ? '<span class="' + (o ? (o.n === d.num ? 'ok' : 'bad') : '') + '" title="' + (o ? 'Приказ: ' + o.n : 'Приказа не было') + '">→' + d.num + '</span>' : '✓') : '<span class="mut" title="' + (o ? 'Приказ: ' + o.n + '. ' : '') + (FIGHT ? 'Ещё не сходил' : '') + '">' + (o ? o.n + (FIGHT ? '…' : '') : '…') + '</span>') + '</td>';
      }
      h += '<tr class="' + cls + '" data-' + (foe ? 'foe' : 'own') + '="' + f.id + '">' + cols.map((c) => cell[c[0]]).join('') +
        '<td title="' + esc((foe ? 'Достают: ' : 'Достаёт: ') + (hit.map((o) => (foe ? '' : o.num + ' ') + nick(o.name)).join(', ') || 'никто')) + '">' + hit.length + (unk ? '?' : '') + '</td>' + turn +
        '<td><a data-copy="' + esc(nick(f.name)) + '" title="Скопировать ник">⧉</a></td></tr>';
    }
    return h + '</table>';
  }
  function head(list, foe, name) {
    const hp = list.reduce((s, f) => s + f.hp, 0), max = list.reduce((s, f) => s + f.max, 0), sl = foe ? T.slots.foe : T.slots.our;
    const rage = list.filter((f) => f.hp * 2 < f.max).length, bl = list.filter(bleed).length;
    const red = (T.side === 'red') !== foe;
    return '<div style="padding:2px 3px"><b style="color:' + (red ? '#990000' : '#000099') + '">' + name + ' ' + list.length + '</b>' + (sl === null ? '' : ' <span class="mut">+' + sl + ' зам.</span>') +
      ' · HP <b>' + (max ? Math.round(hp / max * 100) : 0) + '%</b> · броня <b>' + avg(list, 'arm') + '%</b> · вид. <b>' + avg(list, 'vis') + '%</b> · урон <b>+' + avg(list, 'bonus') + '%</b>' + (rage ? ' · 🔥' + rage : '') + (bl ? ' · <span title="Кровят: урон по ним увеличен"><svg width="10" height="13" viewBox="0 0 12 16" style="vertical-align:-2px"><path d="M6 1C6 1 1 7.5 1 10.5a5 5 0 0 0 10 0C11 7.5 6 1 6 1z" fill="#cc0000"/></svg>' + bl + '</span>' : '') + '</div>';
  }

  function orderText() {
    const who = T.our.filter((f) => sel.who.includes(f.id)).sort((a, b) => sel.who.indexOf(a.id) - sel.who.indexOf(b.id)), tgt = T.foe.find((e) => e.id === sel.tgt);
    if (!who.length) return '';
    const right = [tgt ? (GW_CONFIG.coordTarget === 'номер' ? tgt.num : tgt.num + ' ' + nick(tgt.name)) : '', sel.gunSk, sel.comSk].filter(Boolean).join(', ');
    return who.map((f) => nick(f.name)).join(', ') + (right ? ' - ' + right : '');
  }
  const warnHtml = (w) => w.map((x) => '<div class="' + (x[0] === '!' ? 'bad' : 'mut') + '">' + (x[0] === '!' ? '⚠ ' : '') + esc(x[1]) + '</div>').join('');
  function orderBox() {
    const who = T.our.filter((f) => sel.who.includes(f.id)), tgt = T.foe.find((e) => e.id === sel.tgt), text = orderText();
    let h = '<div class="bx"><div class="fl"><b>Приказ</b><span class="cmd">' + (text ? esc(PFX + text) : '<span class="mut" style="font-weight:normal">нажми на своих, затем на врага</span>') + '</span>' +
      (text ? '<a class="bt x" data-act="chat">В чат</a><a class="bt" data-copy="' + esc(PFX + text) + '">⧉</a>' : '') + (text || tgt ? '<a class="bt" data-act="clear">✕</a>' : '') + '</div>';
    if (who.length) {
      const types = [...new Set(who.map((f) => f.type))].filter((t) => SPEC[t]);
      const chips = (list) => list.filter(([k]) => !RARE.includes(k)).map(([k, t]) => {
        const free = who.some((f) => (!t || f.type === t) && !Object.keys(f.sk).some((x) => skillOf(x).common === !t));
        return '<a class="bt' + (sel.gunSk === k || sel.comSk === k ? ' s' : '') + '" data-skill="' + k + '"' + (free ? '' : ' style="opacity:.4" title="Уже использован"') + '>' + k + '</a>';
      }).join('');
      const gun = chips([].concat(...types.map((t) => Object.keys(SPEC[t]).map((k) => [k, t]))));
      h += '<div class="fl" style="margin-top:4px">' + (gun ? '<span class="mut">Навык оружия:</span>' + gun : '') + '<span class="mut">Общий:</span>' + chips(Object.keys(COMMON).map((k) => [k, ''])) + '</div>';
    }
    return h + warnHtml(check(who, tgt, [sel.gunSk, sel.comSk].filter(Boolean))) + '<div data-typed></div></div>';
  }
  function warnTyped() {                                  // приказ, набранный в чате руками
    const f = field(), box = root.querySelector('[data-typed]');
    if (!f || !box || !T) return;
    const w = [].concat(...parseOrder(f.value).map((o) => check(o.who, o.tgt, o.skills)));
    const h = w.length ? '<div class="mut" style="margin-top:3px">В чате:</div>' + warnHtml(w) : '';
    if (box.innerHTML !== h) box.innerHTML = h;
  }

  // «грены 34 36; пули 38 40» → список дальностей для тех, чьё оружие неизвестно
  const groups = () => String(GW_CONFIG.coordRanges || '').split(/[;\n]/).map((g) => [norm(g.replace(/[\d,]+/g, ' ')), (g.match(/\d+/g) || []).map(Number)]).filter((g) => g[1].length);
  function strip(res) {                                   // линейка: кто где стоит и куда встанут входящие
    const pts = [];
    const add = (pos, red, lab, tip, plan) => { if (pos !== null) pts.push({ pos, red, lab, tip, plan }); };
    const meRed = T.side === 'red';
    T.our.forEach((f) => add(f.pos, meRed, f.num, f.name)); T.foe.forEach((f) => add(f.pos, !meRed, f.num, f.name));
    let n = 0;
    res.forEach((x) => { n++; add(x.pos, x.p.foe ? !meRed : meRed, n, x.p.name + ' (войдёт)', true); });
    if (!pts.length) return '';
    const lo = Math.min(...pts.map((p) => p.pos)) - 1, hi = Math.max(...pts.map((p) => p.pos)) + 1, W = PDA ? 360 : 900, X = (p) => Math.round((p - lo) / (hi - lo) * (W - 24)) + 12;
    const stack = {};
    let up = 1, s = '';
    for (const p of pts) { const k = stack[p.pos] = (stack[p.pos] || 0) + 1; up = Math.max(up, k); p.k = k; }
    const H = up * 15 + 16, base = H - 14;
    s += '<line x1="6" x2="' + (W - 6) + '" y1="' + (base + 1) + '" y2="' + (base + 1) + '" stroke="#88bb88"/>';
    const c2 = res.length && res[res.length - 1].c2 !== undefined ? res[res.length - 1].c2 : T.c;
    for (const [c, col, lab] of c2 === T.c ? [[T.c, '#2e7d32', 'ДЦ']] : [[T.c, '#99bb99', 'был'], [c2, '#2e7d32', 'ДЦ']]) if (c !== null) s += '<line x1="' + X(c) + '" x2="' + X(c) + '" y1="2" y2="' + (base + 1) + '" stroke="' + col + '" stroke-dasharray="3 2"/><text x="' + X(c) + '" y="' + (H - 2) + '" font-size="9" fill="' + col + '" text-anchor="middle">' + lab + ' ' + sign(c) + '</text>';
    for (const p of pts) {
      const y = base - 6 - (p.k - 1) * 15, col = p.red ? '#b03030' : '#30449e';
      s += '<g><title>' + esc(p.tip + ', место ' + sign(p.pos)) + '</title><circle cx="' + X(p.pos) + '" cy="' + y + '" r="7" fill="' + (p.plan ? '#fff' : col) + '" stroke="' + (p.plan ? '#2e9e3e' : col) + '"' + (p.plan ? ' stroke-width="2" stroke-dasharray="3 2"' : '') + '/><text x="' + X(p.pos) + '" y="' + (y + 3) + '" font-size="8" fill="' + (p.plan ? '#1b5e20' : '#fff') + '" text-anchor="middle" font-weight="bold">' + p.lab + '</text></g>';
    }
    return '<svg viewBox="0 0 ' + W + ' ' + H + '" width="100%" style="display:block;margin:4px 0;max-height:' + H * 1.2 + 'px">' + s + '</svg>';
  }
  const candSide = (x) => (T.synds.foe.includes(x.synd) && !T.synds.our.includes(x.synd) ? 'foe' : 'our');
  // Под таблицей команды: кто может войти и что у него в руках. Ник открывает страницу персонажа в новой вкладке,
  // оттуда скрипт и узнаёт оружие; сам он ничего не открывает.
  function waitBox(foe) {
    const l = T.cand.filter((x) => (candSide(x) === 'foe') === foe);
    if (!l.length) return '';
    const rows = l.map((x) => [x, GW_ROSTER.seen(x.id)]), n = rows.filter((r) => r[1]).length;
    const ago = (t) => { const m = Math.floor((Date.now() - t) / 60000); return m < 1 ? 'сейчас' : m < 60 ? m + ' мин' : Math.floor(m / 60) + ' ч'; };
    return '<div class="wt"><div class="mut">Готовятся войти: ' + l.length + (n < l.length ? ' · нажми на ник, чтобы узнать оружие (' + n + ' из ' + l.length + ')' : '') + '</div><table>' + rows.map(([x, s]) => {
      const g = s && s.v, old = s && Date.now() - s.t > 600000;
      return '<tr><td class="gi">' + (g && GUN[g.t] ? '<img src="https://images.gwars.io/i/wargroup/skill_combat_' + g.t + '.svg" width="15" height="15" alt="" title="' + esc(GUN[g.t]) + '">' : '') + '</td>' +
        '<td style="text-align:left"><a href="/info.php?id=' + x.id + '" target="_blank" rel="noopener" title="Открыть страницу персонажа">' + (s ? '' : '<u>') + '<b>' + esc(nick(x.name)) + '</b>' + (s ? '' : '</u>') + '</a></td>' +
        '<td style="text-align:left;width:99%;white-space:normal">' + (s ? esc([...new Set(s.g)].join(' + ') || 'без оружия') + (g && s.g.length ? ' <b>' + (g.far ? g.r + '–' + g.far : g.r) + '</b>' : '') + (s.b ? ' <span class="mut">· ' + esc(s.b) + '</span>' : '') : '<span class="mut">' + (esc(GW_ROSTER.of(x.name).map((v) => (v.s && v.s !== '0' ? v.s + ' ' : '') + v.r).join(' / ')) || '?') + '</span>') + '</td>' +
        '<td class="' + (old ? 'bad' : 'mut') + '" title="Когда ты открывал его страницу">' + (s ? ago(s.t) : '') + '</td><td>' + (sel.plan.some((p) => p.id === x.id) ? '<span class="mut" title="Уже в очереди замен">✓</span>' : '<a data-add="' + x.id + '" title="В очередь замен">＋</a>') + '</td></tr>';
    }).join('') + '</table></div>';
  }
  function planBox() {
    const inPlan = new Set(sel.plan.map((p) => p.id));
    const side = candSide;
    const free = T.cand.filter((x) => !inPlan.has(x.id)), ours = free.filter((x) => side(x) === 'our'), foes = free.filter((x) => side(x) === 'foe');
    const chip = (x, foe) => '<span class="bt"' + (foe ? ' style="border-color:#cc8888"' : '') + '><a data-add="' + x.id + '" title="В очередь">＋ ' + esc(x.name) + ((l) => (l ? ' <span class="mut">' + l + '</span>' : ''))(vars(x).map((g) => g.r).join('/') || (T.rng['u' + x.id] || [])[0]) + '</a> <a data-copy="' + esc(nick(x.name)) + '" title="Скопировать ник">⧉</a></span>';
    let h = '<div class="bx"><div class="fl"><b>Замены</b><span class="mut">центр ' + (T.c === null ? '?' : sign(T.c)) + (T.slots.our === null ? '' : ' · осталось наших ' + T.slots.our) + (T.slots.foe === null ? '' : ', у врага ' + T.slots.foe) + '</span>';
    if (sel.plan.filter((p) => !p.foe).length > 1) h += '<a class="bt" data-act="best" title="Переставить своих так, чтобы они вместе доставали больше врагов">Подобрать порядок</a>';
    if (sel.plan.some((p) => !p.foe && vars(p).length > 1)) h += '<a class="bt" data-act="guns" title="Перебрать и порядок, и оружие из состава, чтобы вместе доставали больше врагов">Порядок и оружие</a>';
    if (sel.plan.some((p) => !p.foe)) h += '<a class="bt x" data-act="enter">В чат</a>';
    if (sel.plan.length) h += '<a class="bt" data-act="noplan">✕</a>';
    h += '<a class="bt" data-act="roster" title="Кто с каким оружием может войти. Список вставляется в настройках скрипта">Состав' + ((n) => (n ? ': ' + n : ''))(Object.keys(GW_ROSTER.get().by).length) + '</a></div>';
    if (ours.length) h += '<div class="fl" style="margin-top:4px"><span class="mut">Могут войти:</span>' + ours.map((x) => chip(x)).join('') + '</div>';
    if (foes.length) h += '<div class="fl" style="margin-top:4px"><span style="color:#990000">У врага:</span>' + foes.map((x) => chip(x, 1)).join('') + '</div>';
    if (!T.cand.length && !FIGHT) h += '<div class="mut" style="margin-top:3px">Среди наблюдателей нет тех, кто может войти</div>';
    h += '<div class="fl" style="margin-top:4px"><input data-new placeholder="ник вручную" style="width:120px"><a class="bt" data-act="addour">＋ наш</a><a class="bt" data-act="addfoe">＋ враг</a></div>';
    const res = simulate(sel.plan);
    if (res.length) {
      const opts = '<option value="">▾</option><option value="0">0 — сдвинуть ДЦ</option>' + groups().map((g) => g[1].map((r) => '<option value="' + r + '">' + esc(g[0]) + ' ' + r + '</option>').join('')).join('');
      h += strip(res) + '<table>';
      const guns = (p, i) => {                           // варианты из состава: дальность и сколько врагов достанет с этого места
        const v = vars(p);
        return v.length ? '<div class="fl" style="margin:2px 0">' + v.map((g, k) => {
          const y = simulate(sel.plan.map((q, j) => (j === i ? withGun(q, g) : q)))[i];
          return '<a class="bt' + (p.w === g.n ? ' s' : '') + '" data-gun="' + i + ':' + k + '" title="' + esc((g.now ? 'Сейчас в руках: ' : '') + g.n + ', дальность ' + g.r + (g.far ? '–' + g.far : '') + (y.pos === null ? '' : ': достанет ' + y.hit.length)) + '">' + (g.now ? '✋ ' : '') + esc(g.s && g.s !== '0' ? g.s + ' ' + (g.far || g.r) : String(g.r)) + (y.pos === null ? '' : ' → ' + y.hit.length) + '</a>';
        }).join('') + '</div>' : '';
      };
      res.forEach((x, i) => {
        const p = x.p, col = p.foe ? '#990000' : '#003300';
        const who = x.hit.map((e) => (e.f && e.f.num ? '<b>' + e.f.num + '</b> ' : '') + esc(e.f ? nick(e.f.name) : 'наш') + ' ' + e.d).join(' · ');
        h += '<tr style="border-top:1px solid #d6ead6"><td class="mut">' + (i + 1) + '</td><td style="text-align:left;color:' + col + '"><b>' + esc(nick(p.name)) + '</b>' + (p.foe ? ' (враг)' : '') + '</td>' +
          '<td><input type="number" min="0" max="99" data-r="' + i + '" value="' + (p.r === null ? '' : p.r) + '" placeholder="дальн." style="width:52px" title="Дальность"><select data-g="' + i + '" style="width:22px" title="Выбрать из групп">' + opts + '</select></td>' +
          '<td style="text-align:left;width:99%;white-space:normal">' + (x.pos === null ? '<span class="mut">укажи дальность</span>' : 'встанет на <b>' + sign(x.pos) + '</b>' + (x.c2 !== x.c ? ' <span class="mut">(центр ' + sign(x.c) + ' → ' + sign(x.c2) + ')</span>' : '') +
            (p.foe ? (x.hit.length ? ' · достанет наших: ' + x.hit.length : '') : x.hit.length ? ' · <span class="ok">достанет ' + x.hit.length + ':</span> ' + who : ' · <span class="' + (+p.r ? 'bad' : 'mut') + '">никого, ближайший ' + x.near + '</span>')) + guns(p, i) + '</td>' +
          '<td><a data-up="' + i + '" title="Раньше">▲</a> <a data-dn="' + i + '" title="Позже">▼</a> <a data-del="' + i + '" title="Убрать">✕</a></td></tr>';
      });
      h += '</table>';
    }
    return h + '</div>';
  }
  function lastTurn(log) {                                // кто из наших пропустил прошлый ход и кто бил не ту цель
    if (!log.turn) return '';
    const skip = T.our.filter((f) => (log.act[f.k] || {}).skip).map((f) => nick(f.name)), wrong = [];
    for (const o of mem.ord) if (o.t === log.turn) {
      const a = log.act[o.w], f = T.our.find((x) => x.k === o.w);
      if (f && a && !a.skip && a.tgt.length && !a.tgt.includes(o.e)) { const e = T.foe.find((x) => x.k === a.tgt[0]); wrong.push(nick(f.name) + ' (' + o.n + ' → ' + (e ? e.num : '?') + ')'); }
    }
    if (!skip.length && !wrong.length) return '';
    return '<div style="padding:3px 3px 0"><span class="mut">Ход ' + log.turn + ':</span>' + (skip.length ? ' <span class="bad">пропустили</span> ' + esc(skip.join(', ')) : '') + (wrong.length ? ' <span class="bad">били не туда</span> ' + esc(wrong.join(', ')) : '') + '</div>';
  }

  let pending = false;
  function render(force) {
    const act = document.activeElement;
    if (!force && act && root.contains(act) && /INPUT|SELECT/.test(act.tagName)) { pending = true; return; }
    pending = false;
    const log = readLog();
    T = readAll();
    saveMem();
    if (T.our.length + T.foe.length < 2 || !place()) { root.remove(); return; }
    // выбывшие и уже вошедшие уходят из выбора и из очереди
    const here = new Set(T.our.concat(T.foe).map((f) => f.id));
    sel.who = sel.who.filter((id) => T.our.some((f) => f.id === id));
    if (sel.tgt && !T.foe.some((f) => f.id === sel.tgt)) sel.tgt = '';
    if (sel.gunSk && !T.our.some((f) => sel.who.includes(f.id) && SPEC[f.type] && SPEC[f.type][sel.gunSk])) sel.gunSk = '';   // бойцов с таким оружием в приказе больше нет
    if (!sel.who.length) sel.comSk = '';
    sel.plan = sel.plan.filter((p) => !here.has(p.id) && !T.our.concat(T.foe).some((f) => f.k === key(p.name)));
    saveSel();
    const cur = curTurn() || log.turn + 1, decl = FIGHT ? declared() : {};
    let h = '<div class="gwc-h" data-act="open"><b>' + (ui.open ? '▾' : '▸') + ' Координатор</b><span>ход ' + cur + ' · центр <b>' + (T.c === null ? '?' : sign(T.c)) + '</b></span>' +
      (ui.open ? '' : '<span>наши ' + T.our.length + ' : ' + T.foe.length + ' враги</span>') +
      (T.fixed ? '' : '<span>наши — <a class="bt' + (T.side === 'red' ? ' x' : '') + '" data-side="red">красные</a> <a class="bt' + (T.side === 'blue' ? ' x' : '') + '" data-side="blue">синие</a></span>') +
      (ui.open && PDA ? '<a class="bt" data-act="full">' + (ui.full ? 'кратко' : 'все столбцы') + '</a>' : '') + (mem.from > 1 ? '<span class="mut" title="Более ранних ходов на странице не было">навыки — с хода ' + mem.from + '</span>' : '') + '</div>';
    if (ui.open) h += '<div class="gwc-b"><div class="gwc-2"><div class="wide">' + head(T.our, false, 'Наши') + table(T.our, false, cur, decl) + waitBox(false) + '</div><div class="wide">' + head(T.foe, true, 'Враги') + table(T.foe, true, cur, decl) + waitBox(true) + '</div></div>' + lastTurn(log) + orderBox() + planBox() + '</div>';
    root.classList.toggle('full', ui.full);
    if (root.gwHtml !== h) { root.innerHTML = root.gwHtml = h; }
    warnTyped();
  }

  function enterText() {                                  // «ник ник вход»; если оружие выбрано из состава — «ник Mk6, ник Outrider вход»
    const own = sel.plan.filter((p) => !p.foe), gun = (p) => (p.w && GW_ROSTER.of(p.name).length ? vars(p).find((g) => g.n === p.w) : null);   // просто «что в руках» в приказ не пишем
    return own.map((p) => { const g = gun(p); return nick(p.name) + (g ? ' ' + (g.s && g.s !== '0' ? g.s : 'дальность ' + g.r) : ''); }).join(own.some(gun) ? ', ' : ' ') + ' вход';
  }
  function addPlan(id, name, foe) {
    if (sel.plan.some((p) => p.id === id || key(p.name) === key(name))) return;   // уже в очереди
    const f = T.rng['u' + id], g = vars({ id, name })[0];
    sel.plan.push(g ? withGun({ id, name, foe: !!foe }, g) : { id, name, foe: !!foe, r: f ? f[0] : null });
  }
  root.addEventListener('click', (ev) => {
    ev.stopPropagation();
    if (ev.target.closest('a[target]')) return;           // ссылка на персонажа — обычный переход
    const el = ev.target.closest('[data-copy],[data-kill],[data-side],[data-skill],[data-add],[data-up],[data-dn],[data-del],[data-gun],[data-sort],[data-own],[data-foe],[data-act]');
    if (!el || /INPUT|SELECT/.test(ev.target.tagName)) return;
    ev.preventDefault();
    const d = el.dataset, move = (i, j) => { if (j >= 0 && j < sel.plan.length) [sel.plan[i], sel.plan[j]] = [sel.plan[j], sel.plan[i]]; };
    if (d.copy !== undefined) { copy(d.copy, el); return; }
    if (d.kill) {
      const e = T.foe.find((x) => x.id === d.kill);
      sel.tgt = d.kill; sel.gunSk = sel.comSk = '';
      sel.who = T.our.filter((o) => o.type === 'snipe' && can(o, e)).slice(0, Math.ceil(e.hp / SNIPE)).map((o) => o.id);
    } else if (d.side) { mem.side = d.side; sel.who = []; sel.tgt = ''; sel.plan = []; saveMem(); }
    else if (d.skill) { const k = skillOf(d.skill).common ? 'comSk' : 'gunSk'; sel[k] = sel[k] === d.skill ? '' : d.skill; }   // общий и навык оружия — независимо
    else if (d.add) {
      const x = T.cand.find((c) => c.id === d.add);
      if (x) addPlan(x.id, x.name, T.synds.foe.includes(x.synd) && !T.synds.our.includes(x.synd));
    } else if (d.up) move(+d.up, +d.up - 1);
    else if (d.dn) move(+d.dn, +d.dn + 1);
    else if (d.del) sel.plan.splice(+d.del, 1);
    else if (d.gun) { const [i, k] = d.gun.split(':'), p = sel.plan[i], g = p && vars(p)[k]; if (g) sel.plan[i] = withGun(p, g); }
    else if (d.sort) { ui.sort = d.sort; jset(UI, ui); }
    else if (d.own) { const i = sel.who.indexOf(d.own); if (i < 0) sel.who.push(d.own); else sel.who.splice(i, 1); }
    else if (d.foe) sel.tgt = sel.tgt === d.foe ? '' : d.foe;
    else if (d.act === 'open' || d.act === 'full') { ui[d.act] = !ui[d.act]; jset(UI, ui); }
    else if (d.act === 'clear') { sel.who = []; sel.tgt = ''; sel.gunSk = sel.comSk = ''; }
    else if (d.act === 'chat') { toChat(orderText()); sel.who = []; sel.tgt = ''; sel.gunSk = sel.comSk = ''; }
    else if (d.act === 'best') sel.plan = bestOrder(sel.plan);
    else if (d.act === 'guns') sel.plan = bestGuns(sel.plan);
    else if (d.act === 'roster') { window.gwOpenSettings('gws-roster'); return; }
    else if (d.act === 'noplan') sel.plan = [];
    else if (d.act === 'enter') { const f = field(); if (f && norm(f.value).startsWith(PFX)) f.value = ''; toChat(enterText()); }
    else if (d.act === 'addour' || d.act === 'addfoe') {
      const n = norm((root.querySelector('[data-new]') || {}).value);
      if (n) { const x = T.cand.find((c) => key(c.name) === key(n)); addPlan(x ? x.id : 'n' + key(n), x ? x.name : n, d.act === 'addfoe'); }
    }
    saveSel();
    render(true);
  });
  root.addEventListener('change', (ev) => {
    const d = ev.target.dataset, i = d.r !== undefined ? +d.r : d.g !== undefined ? +d.g : -1;
    if (i < 0 || !sel.plan[i]) return;
    const v = ev.target.value.trim();
    if (d.g !== undefined && v === '') return;
    delete sel.plan[i].w; delete sel.plan[i].far;                                 // дальность вписали руками
    sel.plan[i].r = v === '' ? null : Math.max(0, Math.min(99, +v || 0));
    saveSel();
    render(true);
  });
  root.addEventListener('keydown', (ev) => { ev.stopPropagation(); if (ev.key === 'Enter' && ev.target.dataset.new !== undefined) { ev.preventDefault(); root.querySelector('[data-act="addour"]').click(); } });
  root.addEventListener('focusout', () => setTimeout(() => { if (pending) render(); }, 0));

  render();
  window.addEventListener('gw-roster', () => render(true));
  window.addEventListener('storage', (e) => { if (e.key === GW_ROSTER.SEEN || e.key === GW_ROSTER.KEY) render(); });   // открыли страницу персонажа в другой вкладке
  window.addEventListener('pageshow', (e) => { if (e.persisted) render(); });
  gwOnDom(() => render(), 200);
});

// ======================================================================
// 15. Панель настроек скрипта (не отключается)
// ======================================================================
// Ссылка «Настройки скрипта» — сразу под «Личные настройки»: в меню главной страницы,
// а в мобильной версии ещё и в боковом меню (звёздочка в шапке) на любой странице.
// Открыть можно и с любой страницы по адресу me.php#gw-settings, и из настроек подсветки в Outland.
// Здесь: включение и выключение частей, общие параметры, перенос настроек и статистики
// операций на другое устройство (файлом или строкой) и облако — синхронизация через свой GitHub Gist (по желанию).
gwPart('Панель настроек скрипта', function () {
  'use strict';
  let panel = null, bg = null, note = null, cssEl = null;
  const PREFS = 'gw_prefs';
  const STATS = GW_OPS.STATS;
  // Что переносится вместе с настройками (данные отдельных боёв и метки устройства — нет)
  const KEYS = ['gw_prefs', 'gw_outland', 'gw_ops_fams', 'gw_ops_avg', 'gw_ops_arch_open', 'gw_items_island',
    'gw_realty_show_all', 'gw_realty_island', 'gw_realty_stars_all', 'gw_chat_noscroll', 'gw_item_codes', 'gw_shop_fav'];

  const GROUPS = [
    ['Бой', [
      ['mercsButton', 'Кнопка «закрыть наймов» в боях синдиката'],
      ['mercsLog', 'Наёмники открыты / закрыты — плашки в логе боя'],
      ['mercsWarList', 'Список боёв: подсветка по уровню и закрытых для наёмников'],
      ['npcTargets', 'Меню цели NPC: расстояние, HP и тип оружия врага; кого NPC не достаёт — бледные'],
      ['bleedMark', 'Подсветка врагов под кровотечением'],
      ['rageMark', 'Ярость: подсветка бойцов, у которых меньше половины HP'],
      ['dynCenter', 'Синд. бои: динамический центр — кого достанешь при входе на замену'],
      ['myCardTop', 'ПК: своя карточка первой в списке союзников'],
      ['dcCoord', 'Режим координатора: сводка по командам, сбор приказа, замены (плашки наёмников и «при входе» скрыты)'],
    ]],
    ['Операции', [
      ['opsStats', 'Статистика: опыт, AP, Гб, экономический опыт'],
      ['opsCompact', 'Компактные карточки складских рейдов'],
      ['opsAutoItem', 'Авто-галочка «использовать предмет», если шанс низкий'],
      ['opsFamFilter', 'Показывать только выбранные типы рейдов'],
      ['opsItemLinks', 'Предметы в рекомендациях — ссылки «где купить»'],
    ]],
    ['Синдикат и база', [
      ['realtyFilter', 'Свой синдикат: недвижимость с местами, фильтр по острову'],
      ['realtyStars', 'Чужие синдикаты: только объекты без звёздочки'],
      ['rentAlert', 'Напоминание «Верни БелАЗ» рядом с HP'],
    ]],
    ['Экономика', [
      ['resSort', 'Ресурсы: свой сектор и соседние — наверх'],
      ['itemsIsland', 'Предметы: фильтр по острову'],
      ['shopFav', 'Магазины: звёздочка у предмета — избранные наверху отдела'],
      ['shopDescMob', 'Магазины на телефоне: скрыть описания предметов (показать — ⓘ у названия)'],
      ['shopDescPc', 'Магазины на ПК: скрыть описания предметов'],
      ['moneyHint', 'Поля сумм: подсказка «1 250 000»'],
    ]],
    ['Прочее', [
      ['outlandColors', 'Outland: подсветка лута и покемонов, торговцев (цвета — на странице Outland)'],
      ['basePutReverse', 'База синдиката: список «положить» в обратном порядке'],
      ['baseStoreTop', 'База синдиката: «Положить / Вернуть» над списком склада'],
      ['bunkerNoSynd', 'Outland: у бункера «позвать синдикат» по умолчанию снята'],
      ['npcGear', 'Свой NPC: шестерёнка со ссылкой на его настройки'],
      ['navCharge', 'Навигатор: время до полной зарядки (главная и Outland)'],
      ['outlandSpace', 'Outland: пробел на итоге боя — вернуться на карту (ПК)'],
      ['outlandJob', 'Работа: строка в Outland (зарплата, конец) и список работников на мобильной'],
      ['moveGolf', 'В пути: ссылка на гольф в списке доступного'],
      ['outlandFights', 'Outland: счётчик боёв без навигатора за сутки (красный с 1000)'],
      ['chatScroll', 'Чат: кнопка вкл/выкл автопрокрутки'],
      ['extLinks', 'Ссылки: статистика лотереи, графики профессий и синд. опыта'],
    ]],
  ];
  const PARAMS = [
    ['syndId', 'Свой синдикат, №', 'number'],
    ['island', 'Свой остров', ['G', 'Z']],
    ['myLevel', 'Боевой уровень', 'number'],
    ['mercProf', 'Уровень профессии наёмника', 'number'],
    ['autoItemBelow', 'Авто-предмет, если шанс налёта ниже, %', 'number'],
    ['navRate', 'Зарядка навигатора, ед. в минуту', 'number'],
    ['weaponRange', 'Дальность своего оружия (0 — определять самому)', 'number'],
    ['coordRanges', 'Координатору: дальности (группа числа; группа числа)', 'text'],
    ['coordTarget', 'Координатору: цель в приказе', ['номер', 'номер и ник']],
    ['coordPrefix', 'Координатору: начало приказа в чате', 'text'],
    ['sniperDmg', 'Координатору: урон снайпера за ход («добить»)', 'number'],
    ['rentWatch', 'Напоминать вернуть (через запятую)', 'list'],
  ];

  const jget = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } };
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

  // ---------- сохранение: храним только отличия от значений по умолчанию ----------
  const cur = { settings: Object.assign({}, GW_SETTINGS), config: JSON.parse(JSON.stringify(GW_CONFIG)) };
  let dirty = false, fields = [];
  // Настройки пришли из облака — чтобы панель показала и потом сохранила уже их
  function readCur() {
    const p = jget(PREFS, {}), pick = (def, own) => Object.assign(JSON.parse(JSON.stringify(def)), own || {});
    cur.settings = pick(GW_DEFAULTS.settings, p.settings);
    cur.config = pick(GW_DEFAULTS.config, p.config);
    fields.forEach((f) => f());                      // панель открыта — показываем новые значения
    dirty = true;
    if (note) note.style.display = '';
  }
  function savePrefs() {
    const out = { settings: {}, config: {} };
    for (const k in cur.settings) if (cur.settings[k] !== GW_DEFAULTS.settings[k]) out.settings[k] = cur.settings[k];
    for (const k in cur.config) if (!same(cur.config[k], GW_DEFAULTS.config[k])) out.config[k] = cur.config[k];
    try {
      if (Object.keys(out.settings).length || Object.keys(out.config).length) gwSet(PREFS, JSON.stringify(out));
      else localStorage.removeItem(PREFS);
    } catch (e) {}
    dirty = true;
    if (note) note.style.display = '';
  }

  // ---------- перенос ----------
  // Формат переноса: {v: 2, keys: {ключ: значение}, st: {dev, e}} — где st.e — записи архива
  // в сжатом виде [отпечаток, день, 'r'|'s', числа…], а не полные тексты (так в разы короче).
  const SALV_RE = /Выручка от продажи|Экономический опыт/;
  const num = (text, label) => {
    const m = text.match(new RegExp(label + '[^\\d+\\-]*([+\\-]?\\d[\\d,\\s\\u00a0]*)'));
    return m ? (parseInt(m[1].replace(/[^\d\-]/g, ''), 10) || 0) : 0;
  };
  // У статистики старше 4.13 нет разбивки AP по устройствам — считаем всё набранным здесь
  function withDevs(s) {
    if (!s || s.dev) return s;
    const r = {}, sv = {};
    for (const k in s.days || {}) if (s.days[k].ap) r[k] = s.days[k].ap;
    for (const k in s.sdays || {}) if (s.sdays[k].ap) sv[k] = s.sdays[k].ap;
    s.dev = { [gwDevId()]: { r, s: sv } };
    return s;
  }
  // Полная запись архива → [отпечаток, день, тип, значения]
  function entry(id, day) {
    const det = id.split('|').slice(2).join('|');
    return SALV_RE.test(det)
      ? [gwHash(id), day, 's', num(det, 'Экономический опыт'), num(det, 'Выручка от продажи')]
      : [gwHash(id), day, 'r', num(det, 'Боевой опыт'), num(det, 'Опыт операции'), num(det, 'Стоимость груза')];
  }
  // Свою статистику — в сжатый вид. Записи, которые сюда уже перенесли с других устройств
  // (хранятся как «#отпечаток»), не пересылаем: их значений здесь нет, а у источника они и так есть.
  function packStats(s) {
    s = withDevs(s);
    if (!s) return null;
    const e = [];
    for (const id in s.seen) if (id[0] !== '#') e.push(entry(id, s.seen[id]));
    return { dev: s.dev, e };
  }
  // Ручные бои в Outland за сегодня: {персонаж: {day, b}} — b — номера боёв по возрастанию, каждый как
  // разница с предыдущим (так строка короче). При загрузке списки складываются, общий бой не удваивается.
  const FIGHTS = 'gw_ofights';
  const gameDay = () => new Date(Date.now() + 3 * 3600000).toISOString().slice(0, 10);
  function packFights() {
    const out = {};
    for (let i = 0; i < localStorage.length; i++) {
      const m = /^gw_ofights(?:_(\d+))?$/.exec(localStorage.key(i));
      const id = m && (m[1] || GW_ME.id), s = id && jget(m[0], null);
      if (!s || s.day !== gameDay() || !s.bids) continue;
      let prev = 0;
      const b = Object.keys(s.bids).map(Number).sort((x, y) => x - y).map((v) => { const d = v - prev; prev = v; return d; });
      if (b.length) out[id] = { day: s.day, b };
    }
    return Object.keys(out).length ? out : null;
  }
  function mergeFights(inc, id) {
    if (!inc || inc.day !== gameDay() || !Array.isArray(inc.b)) return -1;    // вчерашние уже не нужны
    const key = FIGHTS + (id ? '_' + id : '');
    let s = jget(key, null);
    s = s && typeof s === 'object' ? s : {};
    if (s.day !== inc.day) { s.day = inc.day; s.n = 0; s.bids = {}; }
    s.bids = s.bids || {};
    let v = 0, added = 0;
    for (const d of inc.b) {
      v += +d;
      if (!(v > 0) || s.bids[v] || (s.nav && s.nav[v])) continue;
      s.bids[v] = 1; s.n = (s.n || 0) + 1; added++;
    }
    if (added) gwSet(key, JSON.stringify(s));
    return added;
  }
  // История операций: заодно дописываем в неё последние дни, если страницу операций ещё не открывали
  function packHist() { GW_OPS.absorb(jget(STATS, null)); return GW_OPS.hist(); }
  function packAll(withStats) {
    const keys = {};
    for (const k of KEYS) { try { const v = localStorage.getItem(k); if (v != null) keys[k] = v; } catch (e) {} }
    const out = { v: 2, keys };
    if (withStats) { const st = packStats(jget(STATS, null)); if (st) out.st = st; const f = packFights(); if (f) out.ofc = f; out.h = packHist(); }
    return out;
  }
  // Объединение: записи архива — по отпечаткам (каждая один раз), AP — по устройствам
  // (у каждого устройства за день берём большее значение), поэтому повторный перенос ничего не удваивает.
  function mergeStats(loc, inc) {
    loc = withDevs(loc || { v: 3, days: {}, sdays: {}, seen: {} });
    loc.sdays = loc.sdays || {};
    const have = new Set();
    for (const id in loc.seen) have.add(id[0] === '#' ? id.slice(1) : gwHash(id));
    const R = { ap: 0, xp: 0, oxp: 0, gb: 0 }, S = { ap: 0, exp: 0, gb: 0 };
    const bk = (store, day, init) => loc[store][day] || (loc[store][day] = Object.assign({}, init));
    let added = 0;
    for (const [h, day, kind, a, b, c] of inc.e || []) {
      if (have.has(h)) continue;
      have.add(h);
      loc.seen['#' + h] = day;
      if (kind === 's') { const x = bk('sdays', day, S); x.exp += a || 0; x.gb += b || 0; }
      else { const x = bk('days', day, R); x.xp += a || 0; x.oxp += b || 0; x.gb += c || 0; }
      added++;
    }
    for (const dev in inc.dev || {}) {
      const mine = loc.dev[dev] || (loc.dev[dev] = { r: {}, s: {} });
      for (const kind of ['r', 's']) {
        mine[kind] = mine[kind] || {};
        for (const day in (inc.dev[dev][kind] || {})) {
          const v = inc.dev[dev][kind][day], was = mine[kind][day] || 0;
          if (v > was) { bk(kind === 'r' ? 'days' : 'sdays', day, kind === 'r' ? R : S).ap += v - was; mine[kind][day] = v; }
        }
      }
    }
    return { s: loc, added };
  }
  function applyAll(data) {
    let n = 0, stats = '';
    for (const k of KEYS) if (typeof data.keys[k] === 'string') { gwSet(k, data.keys[k]); n++; }
    if (data.st) {
      const r = mergeStats(jget(STATS, null), data.st);
      gwSet(STATS, JSON.stringify(r.s));
      GW_OPS.absorb(r.s);
      stats = ', статистика объединена (новых записей архива: ' + r.added + ')';
    }
    if (data.h) GW_OPS.merge(data.h);
    const fights = data.ofc || (data.of ? { [GW_ME.id || '']: data.of } : null);      // of — формат версий 4.50–4.56
    if (fights) {
      let k = -1;
      for (const id in fights) { const n1 = mergeFights(fights[id], id); if (n1 >= 0) k = Math.max(k, 0) + n1; }
      stats += k < 0 ? ', ручные бои не за сегодня — пропущены' : ', ручных боёв добавлено: ' + k;
    }
    return 'Загружено настроек: ' + n + stats + '. Перезагрузи страницу.';
  }

  // ---------- строка: сжатие (deflate) + base64, если браузер умеет; иначе просто base64 ----------
  const toB64 = (bytes) => { let t = ''; for (let i = 0; i < bytes.length; i += 0x8000) t += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)); return btoa(t); };
  const fromB64 = (t) => Uint8Array.from(atob(t), (c) => c.charCodeAt(0));
  const pipe = (bytes, Stream) => new Response(new Blob([bytes]).stream().pipeThrough(new Stream('deflate-raw'))).arrayBuffer().then((b) => new Uint8Array(b));
  const canZip = typeof CompressionStream === 'function' && typeof DecompressionStream === 'function';
  async function toCode(obj) {
    const bytes = new TextEncoder().encode(JSON.stringify(obj));
    if (canZip) { try { return 'GWT3:' + toB64(await pipe(bytes, CompressionStream)); } catch (e) {} }
    return 'GWT2:' + toB64(bytes);
  }
  // Принимает строку GWT1/2/3 (пробелы и переносы, которые добавляют мессенджеры, игнорируются) или JSON из файла
  async function parse(text) {
    text = String(text || '').trim();
    if (text[0] === '{') return JSON.parse(text);
    const m = /GWT([123]):([A-Za-z0-9+/=\s]+)/.exec(text);
    if (!m) throw new Error('это не строка и не файл настроек');
    const raw = fromB64(m[2].replace(/\s+/g, ''));
    if (m[1] === '3') {
      if (!canZip) throw new Error('этот браузер не умеет распаковывать строку — перенеси файлом');
      return JSON.parse(new TextDecoder().decode(await pipe(raw, DecompressionStream)));
    }
    const obj = JSON.parse(new TextDecoder().decode(raw));
    if (m[1] === '2') return obj;
    // GWT1 (версия 4.13): {ключ: значение}, статистика — полными записями
    const out = { v: 2, keys: obj };
    const oldSt = obj['gw_ops_stats_v1'] || obj[STATS];
    if (typeof oldSt === 'string') out.st = packStats(JSON.parse(oldSt));
    return out;
  }
  async function importText(text) {
    const data = await parse(text);
    if (!data || typeof data.keys !== 'object') throw new Error('в данных нет настроек');
    return applyAll(data);
  }
  // ---------- облако: синхронизация между своими устройствами через GitHub Gist ----------
  // По умолчанию выключено и включается только своим ключом GitHub (единственное право — Gists).
  // У каждого устройства в заметке свой файл gw-<персонаж>-<метка устройства>.json: пишем только его, остальные
  // только читаем — поэтому устройства не затирают друг друга. Статистика операций и ручные бои складываются
  // теми же функциями, что и при переносе; настройки — по каждому ключу побеждает последнее изменение;
  // работа — у кого запись свежее. К игре ни одного запроса, только к api.github.com. В самом бою не работает.
  // Хранится в localStorage gw_cloud; в обычный перенос настроек ключ не попадает.
  const CKEYS = KEYS.concat(GW_ROSTER.KEY);               // состав для замен — только между своими устройствами
  const CLOUD = 'gw_cloud', JOB = 'gw_job', API = 'https://api.github.com';
  const CNAME = 'GWars: набор улучшений — синхронизация';
  const cget = () => { const c = jget(CLOUD, null); return c && c.tok ? c : null; };
  const cput = (c) => gwSet(CLOUD, JSON.stringify(c));
  // Пока ждали ответ, запись могла измениться в другой вкладке — меняем только свои поля
  const cset = (tok, patch) => { const c = cget(); if (c && c.tok === tok) cput(Object.assign(c, patch)); };
  let cspHit = false;
  document.addEventListener('securitypolicyviolation', (e) => { if (/api\.github\.com/.test(e.blockedURI || '')) cspHit = true; });
  async function api(tok, method, path, body) {
    const o = { method, cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer', headers: { Accept: 'application/vnd.github+json' } };
    if (tok) o.headers.Authorization = 'Bearer ' + tok;
    if (body) { o.body = JSON.stringify(body); o.headers['Content-Type'] = 'application/json'; }
    let r;
    cspHit = false;
    try { r = await fetch(API + path, o); } catch (e) {
      await new Promise((ok) => setTimeout(ok, 50));
      throw new Error(cspHit ? 'игра не разрешает страницам обращаться к GitHub' : 'нет связи с GitHub');
    }
    if (r.ok) return r.json();
    const err = new Error(r.status === 401 ? 'ключ не подходит, истёк или отозван'
      : r.status === 404 ? 'заметка не найдена'
      : r.status === 429 || (r.status === 403 && r.headers.get('x-ratelimit-remaining') === '0') ? 'слишком много запросов, GitHub просит подождать'
      : r.status === 403 ? 'у ключа нет права на Gists' : 'GitHub ответил ошибкой ' + r.status);
    err.status = r.status;
    throw err;
  }
  const myFile = (me) => 'gw-' + me + '-' + gwDevId() + '.json';
  // Отмечаем, какие настройки изменились на этом устройстве с прошлого раза и когда
  function touch(c) {
    c.kh = c.kh || {}; c.kt = c.kt || {};
    for (const k of CKEYS) {
      const v = localStorage.getItem(k), h = v == null ? '' : gwHash(v);
      if (h !== (c.kh[k] || '')) { c.kh[k] = h; c.kt[k] = Date.now(); }
    }
  }
  function packCloud(c) {
    const keys = {};
    for (const k of CKEYS) if (c.kt[k]) keys[k] = [localStorage.getItem(k), c.kt[k]];
    const out = { v: 1, keys };
    const st = packStats(jget(STATS, null)); if (st) out.st = st;
    out.h = packHist();
    const f = packFights(); if (f) out.ofc = f;
    const j = jget(JOB, null); if (j) out.job = { job: j.job || {}, pay: j.pay || {} };
    return JSON.stringify(out);
  }
  function mergeJob(inc) {
    const s = jget(JOB, {}), was = JSON.stringify(s);
    s.job = s.job || {}; s.pay = s.pay || {};
    for (const id in inc.job || {}) if ((inc.job[id].at || 1) > (s.job[id] ? s.job[id].at || 1 : 0)) s.job[id] = inc.job[id];
    for (const id in inc.pay || {}) if (!s.pay[id] || inc.pay[id][1] > s.pay[id][1]) s.pay[id] = inc.pay[id];
    if (JSON.stringify(s) !== was) gwSet(JOB, JSON.stringify(s));
  }
  // Файл другого устройства → сюда
  function mergeCloud(c, d) {
    if (!d || d.v !== 1) return;
    for (const k of CKEYS) {
      const x = (d.keys || {})[k];
      if (!x || !(x[1] > (c.kt[k] || 0))) continue;
      if (typeof x[0] === 'string') gwSet(k, x[0]); else localStorage.removeItem(k);
      c.kt[k] = x[1]; c.kh[k] = typeof x[0] === 'string' ? gwHash(x[0]) : '';
      if (k === PREFS) readCur();
    }
    if (d.st) {
      // старше недели статистика не хранится — иначе удалённые дни возвращались бы из облака
      const old = new Date(Date.now() + 3 * 3600000 - 7 * 86400000).toISOString().slice(0, 10), dev = {};
      for (const id in d.st.dev || {}) {
        dev[id] = { r: {}, s: {} };
        for (const kind of ['r', 's']) for (const day in d.st.dev[id][kind] || {}) if (day >= old) dev[id][kind][day] = d.st.dev[id][kind][day];
      }
      const st = { e: (d.st.e || []).filter((x) => x[1] >= old), dev };
      const loc = jget(STATS, null), was = JSON.stringify(loc), r = mergeStats(loc, st), now = JSON.stringify(r.s);
      if (now !== was) { gwSet(STATS, now); GW_OPS.absorb(r.s); }
    }
    if (d.h) GW_OPS.merge(d.h);
    for (const id in d.ofc || {}) mergeFights(d.ofc[id], id);
    if (d.job) mergeJob(d.job);
  }
  async function findGist(tok) {
    for (let page = 1; page <= 30; page++) {                // GitHub отдаёт заметки по 100
      const list = await api(tok, 'GET', '/gists?per_page=100&page=' + page), g = list.find((x) => x.description === CNAME);
      if (g) return g.id;
      if (list.length < 100) break;
    }
    const made = await api(tok, 'POST', '/gists', { description: CNAME, public: false,
      files: { 'README.txt': { content: 'Здесь скрипт «GWars: набор улучшений» хранит данные для синхронизации устройств. Можно удалить — создастся заново.' } } });
    return made.id;
  }
  // Файл больше 1 МБ GitHub отдаёт обрезанным — целиком он лежит по отдельной ссылке
  async function whole(f) {
    if (!f.truncated) return f.content;
    if (!/^https:\/\/gist\.githubusercontent\.com\//.test(f.raw_url || '')) throw new Error('нет ссылки на файл');
    const r = await fetch(f.raw_url, { cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer' });
    if (!r.ok) throw new Error('GitHub ответил ошибкой ' + r.status);
    return r.text();
  }
  let syncing = false;
  async function sync() {
    const c0 = cget();
    if (!c0 || syncing) return;
    if (!GW_ME.id) throw new Error('не вижу персонажа — открой главную страницу');
    if (c0.me !== GW_ME.id) throw new Error('облако подключено для другого персонажа');
    const tok = c0.tok;
    syncing = true;
    cset(tok, { last: Date.now() });                      // заодно не даём другим вкладкам начать то же самое
    try {
      let id = c0.gist, g = null;
      if (id) { try { g = await api(tok, 'GET', '/gists/' + id); } catch (e) { if (e.status !== 404) throw e; id = ''; } }
      if (!g) { id = await findGist(tok); g = await api(tok, 'GET', '/gists/' + id); }
      const c = cget();
      if (!c || c.tok !== tok) return;                    // пока ждали, облако отключили
      c.gist = id;
      const mine = myFile(c.me), pre = 'gw-' + c.me + '-';
      touchFirst(c);
      let devs = 1, lost = '';
      for (const name in g.files || {}) {
        if (!name.startsWith(pre) || name === mine) continue;
        const f = g.files[name];
        if (!f) continue;
        let text = null, d = null;
        try { text = await whole(f); } catch (e) { lost = 'данные другого устройства не докачались (' + e.message + ')'; devs++; continue; }
        try { d = JSON.parse(text); } catch (e) { continue; }
        mergeCloud(c, d);
        devs++;
      }
      for (const k of CKEYS) if (!c.kt[k] && localStorage.getItem(k) != null) c.kt[k] = 1;
      const text = packCloud(c), h = gwHash(text), had = g.files && g.files[mine];
      cset(tok, { gist: id, kh: c.kh, kt: c.kt, joined: 1, devs });
      const same = had && (had.truncated ? c.ph === h : gwHash(had.content || '') === h);
      if (!same) await api(tok, 'PATCH', '/gists/' + id, { files: { [mine]: { content: text } } });
      cset(tok, { ph: h, ok: Date.now(), err: lost, wait: 0 });
    } catch (e) {
      // ключ не подходит — не стучимся, пока его не поменяют; остальное пробуем позже
      cset(tok, { err: e.message, wait: Date.now() + (e.status === 401 ? 864e5 : e.status === 403 || e.status === 429 ? 15 : 3) * (e.status === 401 ? 1 : 60000) });
      throw e;
    } finally { syncing = false; }
  }
  // Новое устройство: его настройки «старше» облачных — при подключении побеждает то, что уже в облаке
  function touchFirst(c) {
    if (c.joined) { touch(c); return; }
    c.kh = {}; c.kt = {};
    for (const k of CKEYS) { const v = localStorage.getItem(k); if (v != null) c.kh[k] = gwHash(v); }
  }
  // Раз в 3 минуты, а если здесь что-то изменилось — не чаще раза в 45 секунд. Пока открыта панель — только по кнопке
  function autoSync() {
    const c = cget();
    if (!c || panel || document.hidden || syncing || c.me !== GW_ME.id || (c.wait || 0) > Date.now()) return;
    const age = Date.now() - (c.last || 0);
    if (age < 45000) return;
    if (age < 180000) { if (!c.joined) return; touch(c); if (gwHash(packCloud(c)) === c.ph) return; }
    sync().catch(() => {});
  }
  if (!/^\/b0\/b\.php/.test(location.pathname)) {
    setTimeout(autoSync, 1500);
    setInterval(autoSync, 30000);
  }
  // Ключ GitHub или строка «GWC1:…» с уже подключённого устройства
  function readKey(text) {
    text = String(text || '').trim();
    const m = /GWC1:([A-Za-z0-9+/=]+)/.exec(text.replace(/\s+/g, ''));
    if (m) { const p = atob(m[1]).split('|'); return { tok: p[0], gist: p[1] || '' }; }
    if (/^(github_pat_|ghp_)\w+$/.test(text)) return { tok: text, gist: '' };
    throw new Error('это не похоже на ключ GitHub (он начинается с github_pat_) и не на строку GWC1');
  }
  const cloudCode = (c) => 'GWC1:' + btoa(c.tok + '|' + (c.gist || ''));
  const KEY_URL = 'https://github.com/settings/personal-access-tokens/new?name=GWars+cloud&description=' +
    encodeURIComponent('Синхронизация скрипта GWars') + '&gists=write';
  function cloudBox() {
    const box = E('div'), out = E('div', { className: 'msg' });
    const say = (t) => { out.textContent = t; };
    const busy = async (e, wait, fn) => {
      const b = e.target;
      b.disabled = true; say(wait);
      try { say(await fn()); } catch (x) { say('Не получилось: ' + x.message + '.'); }
      b.disabled = false;
    };
    const ago = (t) => { const n = Math.round((Date.now() - t) / 60000); return n < 1 ? 'только что' : n < 60 ? n + ' мин назад' : Math.floor(n / 60) + ' ч назад'; };
    function draw() {
      const c = cget();
      if (!c) {
        const inp = E('input', { type: 'password', className: 'l', style: 'width:100%;box-sizing:border-box', autocomplete: 'off', placeholder: 'Ключ GitHub или строка GWC1 с другого устройства' });
        box.replaceChildren(
          E('div', { className: 'm' }, 'Сам держит одинаковыми статистику операций, ручные бои, работу, настройки и избранное на твоих устройствах. ' +
            'Данные лежат в закрытой заметке (Gist) в твоём аккаунте GitHub, у каждого игрока — своя. Без ключа облако выключено.'),
          E('details', null, E('summary', null, 'Как включить'),
            E('ol', null,
              E('li', null, 'Заведи бесплатный аккаунт на github.com, если его нет.'),
              E('li', null, 'Начни с устройства, где всё настроено как надо: на остальных настройки заменятся на его.'),
              E('li', null, 'Нажми «Проверить связь».'),
              E('li', null, 'Нажми «Создать ключ на GitHub». В правах должно быть только Gists: Read and write (раздел Account). Выбери срок и создай ключ — GitHub покажет его один раз.'),
              E('li', null, 'Вставь ключ в поле и нажми «Подключить».'),
              E('li', null, 'Нажми «Подключить другое устройство», перешли строку себе и вставь её в это же поле там.')),
            E('div', null, 'Ключ и строку никому не давай: с ними можно читать и менять твои заметки. Если утекли — удали ключ на GitHub.')),
          E('div', { className: 'r' }, E('button', { onclick: (e) => busy(e, 'Проверяю…', async () => { await api('', 'GET', '/'); return 'Связь с GitHub есть, облако будет работать.'; }) }, 'Проверить связь'),
            E('a', { href: KEY_URL, target: '_blank', rel: 'noopener noreferrer' }, 'Создать ключ на GitHub')),
          inp,
          E('div', { className: 'r' }, E('button', { onclick: (e) => busy(e, 'Подключаю…', async () => {
            const k = readKey(inp.value);
            if (!GW_ME.id) throw new Error('не вижу персонажа — открой главную страницу');
            cput({ tok: k.tok, gist: k.gist, me: GW_ME.id });
            try { await sync(); } catch (x) { localStorage.removeItem(CLOUD); throw x; }
            dirty = true; if (note) note.style.display = '';
            draw();
            return 'Облако подключено.';
          }) }, 'Подключить')));
        return;
      }
      box.replaceChildren(
        E('div', { className: 'm' }, 'Подключено' + (GW_ME.nick && c.me === GW_ME.id ? ' для ' + GW_ME.nick : '') + '. Устройств: ' + (c.devs || 1) + '. ' +
          (c.err ? 'Последняя попытка не удалась: ' + c.err + '. ' : '') + (c.ok ? 'Синхронизировано ' + ago(c.ok) + '.' : '')),
        E('div', { className: 'r' },
          E('button', { onclick: (e) => busy(e, 'Синхронизирую…', async () => { try { await sync(); } finally { draw(); } return 'Готово.'; }) }, 'Синхронизировать сейчас'),
          E('button', { onclick: (e) => busy(e, '', async () => {
            const code = cloudCode(cget()), hint = ' Вставь её в это же место на другом своём устройстве. Внутри ключ — другим её не отправляй.';
            try { await navigator.clipboard.writeText(code); return 'Строка скопирована.' + hint; }
            catch (x) { box.append(E('textarea', { value: code, readOnly: true })); return 'Скопируй строку из поля.' + hint; }
          }) }, 'Подключить другое устройство'),
          E('button', { onclick: () => { localStorage.removeItem(CLOUD); draw(); say('Отключено на этом устройстве. Данные здесь остались; ключ можно удалить на GitHub.'); } }, 'Отключить')));
    }
    draw();
    return [box, out];
  }

  // ---------- файл ----------
  function saveFile(obj) {
    const d = new Date(Date.now() + 3 * 3600000).toISOString().slice(0, 10);
    const blob = new Blob([JSON.stringify(obj)], { type: 'application/json' });
    const a = E('a', { href: URL.createObjectURL(blob), download: 'gwars-script-' + d + '.json' });
    document.documentElement.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
    return a.download;
  }

  // ---------- окно ----------
  const E = (tag, props, ...kids) => {
    const e = document.createElement(tag);
    for (const k in props || {}) {
      if (k === 'style') e.style.cssText = props[k];
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), props[k]);
      else e[k] = props[k];
    }
    kids.flat(Infinity).forEach((k) => k != null && k !== false && e.append(k));
    return e;
  };
  const CSS =
    '#gws-bg{position:fixed;inset:0;z-index:2147483000;background:rgba(0,51,0,.4)}' +
    '#gws{position:fixed;top:6px;left:50%;transform:translateX(-50%);width:min(440px,94vw);max-height:90vh;overflow:auto;' +
    'z-index:2147483001;background:#f5fff5;border:1px solid #339933;border-radius:8px;box-shadow:0 4px 18px rgba(0,0,0,.35);' +
    'font:12px verdana,arial,sans-serif;color:#003300;padding:0 10px 10px;box-sizing:border-box;text-align:left}' +
    '#gws .h{position:sticky;top:0;z-index:1;background:#d0eed0;margin:0 -10px 6px;padding:7px 10px;display:flex;justify-content:space-between;font-weight:bold}' +
    '#gws .x{cursor:pointer;padding:0 4px}' +
    '#gws .s{margin:12px 0 4px;font-weight:bold;border-bottom:1px solid #a0d0a0}' +
    '#gws .g{margin:8px 0 2px;font-weight:bold;opacity:.75}' +
    '#gws label.c{display:flex;align-items:flex-start;gap:6px;padding:3px 0;cursor:pointer}' +
    '#gws label.c input{margin:1px 0 0}' +
    '#gws .r{display:flex;align-items:center;gap:6px;padding:3px 0;flex-wrap:wrap;color:inherit;font:inherit}' +   // у игры есть свой красный .r
    '#gws .r>span:first-child{flex:1;min-width:150px}' +
    '#gws input[type=number]{width:70px} #gws input.l{width:150px}' +
    '#gws textarea{width:100%;box-sizing:border-box;height:54px;font:10px monospace}' +
    '#gws .note{background:#fff3c4;border:1px solid #e0c060;border-radius:4px;padding:5px 7px;margin:8px 0}' +
    '#gws summary{cursor:pointer;font-weight:bold;padding:4px 0}#gws details{font-size:11px;margin-bottom:4px}#gws ol{margin:2px 0 6px;padding-left:20px}#gws li{margin:3px 0}' +
    '#gws .msg{font-size:11px;margin-top:4px}#gws button{font-size:12px}#gws .m{opacity:.7;font-size:11px}';

  // Сбои, пропавшие места на страницах игры и заполненная память. Нет проблем — ничего не показываем
  function healthBox() {
    const list = gwProblems();
    if (!list.length) return null;
    const box = E('div', { id: 'gws-health', style: 'border:1px solid #cc0000;background:#fff5f0;border-radius:4px;padding:6px;margin:6px 0' }), out = E('div', { className: 'msg' });
    const text = 'GWars: набор улучшений' + ver() + '\n' + list.join('\n') + '\n' + navigator.userAgent;
    box.append(E('b', { style: 'color:#cc0000' }, '⚠ Не всё работает'), ...list.map((x) => E('div', { className: 'msg' }, x)),
      E('div', { className: 'r' },
        E('button', { onclick: async () => {
          try { await navigator.clipboard.writeText(text); out.textContent = 'Скопировано, пришли это автору скрипта.'; }
          catch (e) { out.replaceChildren(E('textarea', { value: text, readOnly: true })); }
        } }, 'Скопировать для автора'),
        E('button', { onclick: () => { const h = gwHealth(); h.err = {}; h.see = {}; delete h.full; gwHealthSave(); box.remove(); } }, 'Скрыть')), out);
    return box;
  }
  const ver = () => (GW_VER ? ' ' + GW_VER : '');

  // Состав для замен: поле видно только при включённом режиме координатора
  function rosterBox() {
    const out = E('div', { className: 'msg' }), seen = E('div', { className: 'msg' });
    const show = () => {
      const { by, bad } = GW_ROSTER.get(), l = Object.values(by);
      out.textContent = l.length || bad.length ? 'Бойцов: ' + l.length + ', вариантов: ' + l.reduce((n, x) => n + x.v.length, 0) + '.' : '';
      out.append(...bad.slice(0, 8).map((x) => E('div', { style: 'color:#cc0000' }, x)), bad.length > 8 ? 'И ещё ошибок: ' + (bad.length - 8) : '');
      seen.replaceChildren(...l.map((x) => E('div', null, E('b', null, x.name), ': ' + x.v.map((g) => (/^дальность/.test(g.n) || g.n.endsWith(' ' + g.r) ? g.n : g.n + ' — ' + g.r)).join(', '))));
      det.style.display = l.length ? '' : 'none';
    };
    const inp = E('textarea', { value: GW_ROSTER.text(), style: 'height:120px;font:12px monospace', spellcheck: false, placeholder: 'ник1 Outrider [D+], Mk6 [SBD]\nник2 автомат 43, гранатомёт 36\nник3 ПР-23 А44, 0',
      oninput: () => { GW_ROSTER.set(inp.value); show(); } });
    const det = E('details', null, E('summary', null, 'Как понял список'), seen);
    show();
    return E('div', { id: 'gws-roster' }, E('div', { className: 's' }, 'Координатору: состав для замен'),
      E('div', { className: 'm' }, 'Строка на бойца: ник, потом оружие через запятую. Оружие — название или его часть, тип с дальностью или просто дальность; 0 — войти, чтобы сдвинуть центр. ' +
        'Можно вставить столбцы из таблицы. Сохраняется сразу. В файл и строку переноса не попадает: чтобы передать состав, скопируй текст из поля.'), inp, out, det);
  }

  function close() {
    if (!panel) return;
    panel.remove(); bg.remove(); panel = bg = note = null;
    if (location.hash === '#gw-settings') try { history.replaceState(null, '', location.pathname + location.search); } catch (e) {}
  }
  function open(at) {
    if (panel) return;
    if (!cssEl) { cssEl = E('style'); cssEl.textContent = CSS; (document.head || document.documentElement).appendChild(cssEl); }
    note = E('div', { className: 'note', style: dirty ? '' : 'display:none' },
      'Изменения вступят в силу после перезагрузки страницы. ',
      E('button', { onclick: () => location.reload() }, 'Перезагрузить'));
    const msg = E('div', { className: 'msg' });
    const area = E('textarea', { placeholder: 'Сюда вставь строку с другого устройства (начинается с GWT)' });
    const withStats = E('input', { type: 'checkbox', checked: true });
    const run = async (text) => {
      try { msg.textContent = await importText(text); dirty = true; note.style.display = ''; }
      catch (e) { msg.textContent = 'Не получилось: ' + e.message; }
    };
    const fileInp = E('input', { type: 'file', accept: '.json,.txt,application/json,text/plain', style: 'display:none',
      onchange: () => {
        const f = fileInp.files && fileInp.files[0];
        if (!f) return;
        const rd = new FileReader();
        rd.onload = () => run(rd.result);
        rd.onerror = () => { msg.textContent = 'Не получилось прочитать файл.'; };
        rd.readAsText(f);
        fileInp.value = '';
      } });
    let resetArmed = 0;
    // Всё «Координатору» видно только при включённом режиме координатора
    const forCoord = [rosterBox()], showCoord = () => { forCoord.forEach((el) => { el.style.display = cur.settings.dcCoord ? '' : 'none'; }); };
    fields = [showCoord];

    panel = E('div', { id: 'gws' },
      E('div', { className: 'h' }, 'Настройки скрипта' + ver(), E('span', { className: 'x', title: 'Закрыть', onclick: close }, '✕')),
      note,
      healthBox(),
      E('div', { className: 's' }, 'Части скрипта'),
      GROUPS.map(([title, list]) => [
        E('div', { className: 'g' }, title),
        list.map(([k, text]) => {
          const inp = E('input', { type: 'checkbox', checked: !!cur.settings[k],
            onchange: (e) => { cur.settings[k] = e.target.checked; savePrefs(); showCoord(); } });
          fields.push(() => { inp.checked = !!cur.settings[k]; });
          return E('label', { className: 'c' }, inp, E('span', null, text));
        }),
      ]),
      E('div', { className: 's' }, 'Параметры'),
      PARAMS.map(([k, text, type]) => {
        let inp;
        if (Array.isArray(type)) {
          inp = E('select', { onchange: (e) => { cur.config[k] = e.target.value; savePrefs(); } },
            type.map((v) => E('option', { value: v, selected: cur.config[k] === v }, v)));
        } else if (type === 'text') {
          inp = E('input', { type: 'text', className: 'l', value: cur.config[k] || '',
            onchange: (e) => { cur.config[k] = e.target.value.trim(); savePrefs(); } });
        } else if (type === 'list') {
          inp = E('input', { type: 'text', className: 'l', value: (cur.config[k] || []).join(', '),
            onchange: (e) => { cur.config[k] = e.target.value.split(',').map((x) => x.trim()).filter(Boolean); savePrefs(); } });
        } else {
          inp = E('input', { type: 'number', value: cur.config[k],
            onchange: (e) => { const v = parseFloat(e.target.value); if (!isNaN(v)) { cur.config[k] = v; savePrefs(); } } });
        }
        fields.push(() => { inp.value = type === 'list' ? (cur.config[k] || []).join(', ') : cur.config[k]; });
        const row = E('div', { className: 'r' }, E('span', null, text), inp);
        if (/^Координатору/.test(text)) forCoord.push(row);
        return row;
      }),

      forCoord[0],

      E('div', { className: 's' }, 'Облако (по желанию)'),
      cloudBox(),

      E('div', { className: 's' }, 'Перенос на другое устройство'),
      E('div', { className: 'm' }, 'Файлом: сохрани его здесь, перешли себе (например, в Telegram как файл) и открой ' +
        'в этой же панели на другом устройстве. Строкой — то же самое через буфер обмена. ' +
        'Статистика операций и ручные бои в Outland за сегодня объединяются без двойного счёта.'),
      E('label', { className: 'c' }, withStats, E('span', null, 'вместе со статистикой операций и ручными боями')),
      E('div', { className: 'r' },
        E('button', { onclick: () => {
          try { msg.textContent = 'Сохранён файл ' + saveFile(packAll(withStats.checked)) + ' (обычно — в «Загрузки»).'; }
          catch (e) { msg.textContent = 'Не получилось: ' + e.message; }
        } }, 'Сохранить в файл'),
        E('button', { onclick: () => fileInp.click() }, 'Загрузить из файла')),
      E('div', { className: 'r' },
        E('button', { onclick: async () => {
          const code = await toCode(packAll(withStats.checked));
          area.value = code;
          const done = () => { msg.textContent = 'Строка (' + code.length + ' симв.) скопирована в буфер обмена.'; };
          const manual = () => { area.focus(); area.select(); msg.textContent = 'Строка в поле ниже — скопируй её вручную.'; };
          try { navigator.clipboard.writeText(code).then(done, manual); } catch (e) { manual(); }
        } }, 'Скопировать строку'),
        E('button', { onclick: () => run(area.value) }, 'Загрузить строку из поля')),
      area, msg, fileInp,

      E('div', { className: 'r', style: 'margin-top:12px;justify-content:space-between' },
        E('button', { onclick: (e) => {
          if (Date.now() - resetArmed > 3000) {
            resetArmed = Date.now();
            e.target.textContent = 'Точно? Нажми ещё раз';
            setTimeout(() => { if (e.target.isConnected) e.target.textContent = 'Вернуть по умолчанию'; }, 3000);
            return;
          }
          try { localStorage.removeItem(PREFS); } catch (x) {}
          cur.settings = Object.assign({}, GW_DEFAULTS.settings);
          cur.config = JSON.parse(JSON.stringify(GW_DEFAULTS.config));
          dirty = true; close(); open();
        } }, 'Вернуть по умолчанию'),
        E('button', { onclick: close }, 'Готово')),
      E('div', { className: 'm', style: 'margin-top:10px;text-align:center' },
        'Автор: ', E('a', { href: '/info.php?id=2263840' }, '0_о'),
        ', синдикат ', E('a', { href: '/syndicate.php?id=3965' }, '#3965 «Лупни»'),
        ' · написан вместе с Claude Opus 5.5')
    );
    showCoord();
    bg = E('div', { id: 'gws-bg', onclick: close });
    document.documentElement.append(bg, panel);   // вне body — переживает перерисовку страницы
    const to = typeof at === 'string' && document.getElementById(at);
    if (to && to.scrollIntoView) { to.scrollIntoView({ block: 'center' }); }
  }
  window.gwOpenSettings = open;

  // ---------- пункты меню ----------
  // Главная: строка сразу после «Личные настройки» в списке ссылок (на ПК — меню слева,
  // на мобильной — блок «Сервисы»), с такой же иконкой и оформлением.
  // Мобильная версия: ещё и строка в боковом меню (звёздочка справа в шапке) — оно есть на любой странице.
  // ПК: такая же строка в меню по нажатию на логотип; игра подгружает его в конец body при первом открытии.
  const openFromMenu = (e) => {
    e.preventDefault();
    e.stopPropagation();
    const fader = document.getElementById('pdanavyfader');
    if (fader && fader.style.display !== 'none') {
      fader.style.display = 'none';
      if (typeof window.restore_body_scroll === 'function') window.restore_body_scroll();
    }
    open();
  };
  function menuLink(proto, id) {
    const a = proto.cloneNode(false);
    if (id) a.id = id;
    a.href = '#gw-settings';
    a.removeAttribute('onclick');
    a.textContent = 'Настройки скрипта' + (gwProblems().length ? ' ⚠' : '');
    a.addEventListener('click', openFromMenu);
    return a;
  }
  function addMain() {
    if (location.pathname !== '/me.php' || /[?&]nid=/.test(location.search) || document.getElementById('gws-menu')) return;
    const own = [...document.querySelectorAll('a[href="/info.edit.php"]')]
      .find((a) => /настройк/i.test(a.textContent) && !a.closest('#pdanavybar'));
    if (!own) return;
    const parts = [];
    // иконка перед ссылкой: <a><img></a>&nbsp;<a>Личные настройки</a>
    let prev = own.previousSibling;
    if (prev && prev.nodeType === 3 && /^\s*\u00a0?\s*$/.test(prev.nodeValue)) prev = prev.previousSibling;
    if (prev && prev.nodeType === 1 && prev.tagName === 'A' && prev.querySelector('img')) {
      const icon = prev.cloneNode(true);
      icon.href = '#gw-settings';
      icon.removeAttribute('onclick');
      icon.addEventListener('click', openFromMenu);
      parts.push(icon, '\u00a0');
    }
    parts.push(menuLink(own, 'gws-menu'));
    const br = own.nextSibling && own.nextSibling.nodeName === 'BR' ? own.nextSibling : null;
    if (br) br.after(...parts, E('br'));     // ПК: строки через <br>
    else own.after(E('br'), ...parts);       // мобильная: «Личные настройки» — последняя строка блока
  }
  function addNavy() {
    if (document.getElementById('gws-navy')) return true;
    const bar = document.getElementById('pdanavybar') || document.getElementById('pdanavyfader');
    if (!bar) return false;
    // Ищем по тексту: адреса пунктов в меню логотипа и в мобильном могут отличаться
    const links = [...bar.querySelectorAll('a')], byText = (re) => links.find((a) => re.test(a.textContent.replace(/\s+/g, ' ').trim()));
    const own = byText(/^Личные настройки$/i) || byText(/^Перевод денег$/i) || byText(/^Выход из игры$/i);
    if (!own) return false;
    const tr = own.closest('tr'), td0 = own.closest('td');
    const link = menuLink(own, 'gws-navy');
    link.removeAttribute('target');
    if (!tr || !bar.contains(tr) || tr.querySelectorAll('a').length > 2) {   // пункты не строками таблицы
      const item = own.parentNode !== bar && own.parentNode.querySelectorAll('a').length === 1 ? own.parentNode : null;
      if (item) { const c = item.cloneNode(false); c.removeAttribute('id'); c.removeAttribute('onclick'); c.append(link); item.after(c); }
      else own.after(E('br'), link);
      return true;
    }
    const row = tr.cloneNode(false);
    const td = td0.cloneNode(false);
    for (const x of [row, td]) { x.removeAttribute('onclick'); x.removeAttribute('id'); }
    td.style.cursor = 'pointer';
    td.addEventListener('click', openFromMenu);   // как у пунктов игры: нажать можно на всю строку
    td.append(link);
    row.append(td);
    tr.after(row);
    return true;
  }
  addMain();
  addNavy();
  // ПК: меню логотипа игра подгружает после нажатия. Ждём его двумя способами: следим за самим body
  // и после нажатия на логотип проверяем несколько секунд. Запросов сами не делаем.
  if (document.querySelector('[onclick*="show_supernavy"]')) {
    const mo = new MutationObserver(() => { if (addNavy()) mo.disconnect(); });
    mo.observe(document.body, { childList: true });
    document.addEventListener('click', (e) => {
      if (!(e.target && e.target.closest && e.target.closest('[onclick*="show_supernavy"]'))) return;
      let n = 0;
      const tick = () => { if (!addNavy() && ++n < 40) setTimeout(tick, 200); };
      setTimeout(tick, 50);
    }, true);
  }
  if (location.hash === '#gw-settings') open();
});
