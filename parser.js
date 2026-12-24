// =========================================================================
// УКРАЇНСЬКИЙ ПАРСЕР ФРАЗ + WEB SPEECH API (uk-UA)
// Примітка: \b у JavaScript не працює з кирилицею, тому слова порівнюємо токенами.
// =========================================================================
const VOICE_SYNONYMS = {
  'село': 'сало', 'олівці': 'оливки', 'олівки': 'оливки', 'помідор': 'томати', 'помідори': 'томати',
  'помідорів': 'томати', 'огірки': 'огірок', 'огірків': 'огірок'
};
const VOICE_STOP_WORDS = new Set((
  'купив купила купили взяв взяла потратив потратила витратив витратила заплатив заплатила оплатив оплатила віддав віддала ' +
  'привезли поставили закрив закрила погасив погасила розрахувався розрахувалася видав видала видали забрав забрала поклав поклала ' +
  'вніс внесла докинув кинув повернув повернула повернули борг боргу накладна накладну відстрочка реалізацію готівкою готівка готівку кеш кешем налом нал ' +
  'карткою картка картки карти термінал терміналом рахунок рахунку безнал переказ переказом каси касу особистих особисті своїх своєї власні ' +
  'мої гроші собі себе вчора сьогодні аванс зарплата зарплату ще також грн гривень гривні гривня за по з зі із в у на і а я під ' +
  'кг г л мл шт ящ уп к k тис тисяч тисячі'
).split(' '));

const UNIT = '(кг|мл|шт|ящ|уп|г|л)';
const NUM = '(\\d+(?:[.,]\\d+)?)';
const NOT_LETTER = '(?![\\p{L}])';
const stripApostrophes = (s) => (s || '').toLowerCase().replace(/[’'`ʼ]/g, '').trim();
const words = (s) => stripApostrophes(s).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
const hasStem = (ws, ...stems) => ws.some(w => stems.some(s => w.startsWith(s)));
const hasWord = (ws, ...list) => ws.some(w => list.includes(w));

function applyVoiceSynonyms(text) {
  return (text || '').replace(/[\p{L}]+/gu, w => VOICE_SYNONYMS[w.toLowerCase()] || w);
}

function detectChannel(ws) {
  if (hasStem(ws, 'готівк', 'кеш', 'налом', 'касир') || hasWord(ws, 'нал', 'каси', 'касу')) return 'cash';
  if (hasStem(ws, 'картк', 'термінал', 'безнал') || hasWord(ws, 'карта', 'карти', 'картою', 'карті', 'терм') || (hasWord(ws, 'pay') && hasWord(ws, 'apple', 'google'))) return 'card';
  if (hasStem(ws, 'переказ', 'рахунк', 'рахунок', 'iban', 'банківськ')) return 'transfer';
  if (isDelivery(ws)) return 'delivery';
  return 'unknown';
}
const isDelivery = (ws) => hasStem(ws, 'glovo', 'глово', 'bolt', 'болт', 'wolt', 'вольт', 'choice');

const FIXED_STEMS = ['оренд', 'комунал', 'комуналк', 'інтернет', 'податк', 'єсв', 'електроенерг', 'світло', 'опаленн', 'страхув'];
function detectExpenseCategory(text) {
  const t = stripApostrophes(text);
  if (hasStem(words(t), ...FIXED_STEMS)) return 'Постійні';
  if (/оливк|сир|соус|хліб|яйц|масло|борошн|цукор|спеці|риб|лосос|креветк|паст|макарон|олія|олії|олію|тунец|бекон|шинк|гриб|печериц|продукт|кухн|овоч|томат|огірок|зелен|фрукт|лимон|молок|вершк|мяс|курк|сал[оа]|лід|мандарин|кава|каву|кави/.test(t)) return 'Продукти';
  if (/серветк|хімі|миюч|пакет|фольг|пергамент|рукавичк|губк|папір|госп|стакан/.test(t)) return 'Господарчі';
  if (/такс|доставк|курєр|пальн|бензин/.test(t)) return 'Логістика';
  if (/коміс/.test(t)) return 'Комісії';
  return 'Інше';
}

// Повертає суму в копійках і прапорець, якщо суму треба перевірити очима.
function extractAmount(raw) {
  let s = stripApostrophes(raw)
    .replace(/[№#]\s*[\p{L}-]*\d+/gu, ' ')
    .replace(/\d+(?:[.,]\d+)?\s*%/g, ' ')
    .replace(/\d{1,2}:\d{2}/g, ' ')
    .replace(/(\d{1,3})((?:[ \u00a0]\d{3})+)(?!\d)/g, (_, a, b) => a + b.replace(/\s/g, ''));
  let check = false;
  // "1.200" у ЄС означає тисячу двісті
  s = s.replace(/(^|[^\d.,])(\d{1,3})[.,](\d{3})(?!\d)/g, (_, p, a, b) => { check = true; return p + a + b; });
  const f = (x) => parseFloat(x.replace(',', '.'));
  const val = (n, k) => Math.round(f(n) * (k ? 1000 : 1) * 100);
  const thousand = '(?:\\s*(к|k|тис|тисяч[аіу]?)' + NOT_LETTER + ')?';

  const per = s.match(new RegExp(NUM + '\\s*(?:' + UNIT + NOT_LETTER + ')?[^\\d]{0,24}?\\sпо\\s+' + NUM + thousand, 'u'));
  if (per) {
    const qty = f(per[1]), unitPrice = val(per[3], per[4]);
    return { qty, unit: per[2] || 'шт', unitPrice, amount: Math.round(qty * unitPrice), check };
  }
  let qty = null, unit = null;
  s = s.replace(new RegExp(NUM + '\\s*' + UNIT + NOT_LETTER, 'gu'), (_, n, u) => { if (qty === null) { qty = f(n); unit = u; } return ' '; });

  const money = [...s.matchAll(new RegExp(NUM + thousand + '\\s*(грн|гривень|гривні|гривня|₴|євро|€|злотих|zł)?', 'gu'))];
  if (!money.length) return { qty, unit, unitPrice: null, amount: 0, check: true };
  const marked = money.filter(m => m[3]);
  const pick = marked.length ? marked[marked.length - 1] : money[money.length - 1];
  if (money.length > 1 && marked.length !== 1) check = true;
  const amount = val(pick[1], pick[2]);
  return { qty, unit, unitPrice: qty > 0 ? Math.round(amount / qty) : null, amount, check };
}

function extractLabel(text) {
  const kept = applyVoiceSynonyms(text)
    .replace(/[№#]\s*[\p{L}-]*\d+/gu, ' ')
    .split(/[\s,;:!?()«»"]+/)
    .filter(w => w && !/^[\d.,]+[\p{L}%₴€]{0,3}$/u.test(w) && !VOICE_STOP_WORDS.has(stripApostrophes(w)));
  const s = kept.join(' ').replace(/[.]+$/, '').trim();
  return s ? capitalize(s) : '';
}

const matchByName = (list, text) => {
  const t = stripApostrophes(text);
  return list.find(s => t.includes(stripApostrophes(s.name)) || (s.aliases || []).some(a => a && t.includes(stripApostrophes(a)))) || null;
};
const matchExplicitSupplier = (text) => matchByName(getSuppliers(), text);
const matchExplicitStaff = (text) => matchByName(getStaff(), text);

function detectType(ws) {
  const intoDrawer = hasWord(ws, 'касу');
  if (intoDrawer && hasStem(ws, 'покла', 'поверну', 'вніс', 'внес', 'докину', 'кину')) return 'owner_deposit';
  if (hasStem(ws, 'інкас')) return 'collection';
  if (hasStem(ws, 'повернен') || (hasStem(ws, 'поверну') && hasStem(ws, 'клієнт', 'гост', 'покуп'))) return 'refund';
  if (hasStem(ws, 'чайов')) return 'tips_payout';
  if (hasStem(ws, 'виплат', 'надійшл', 'зарахув') && (isDelivery(ws) || hasStem(ws, 'доставк', 'термінал', 'еквайр'))) return 'payout';
  if (hasStem(ws, 'виручк', 'виторг', 'продаж', 'продав', 'продал', 'наторг', 'заробил')) return 'income';
  if (hasStem(ws, 'коміс')) return 'expense';
  if (hasWord(ws, 'собі', 'себе') || hasStem(ws, 'вилучен') || (hasStem(ws, 'забра') && hasWord(ws, 'каси'))) return 'owner_draw';
  const debt = hasStem(ws, 'борг');
  if (hasStem(ws, 'погаси', 'розрахува') || (debt && hasStem(ws, 'закри', 'віддав', 'віддал', 'оплати', 'заплати'))) return 'debt_payment';
  if (debt || hasStem(ws, 'накладн', 'відстрочк', 'реалізац')) return 'new_debt';
  if (hasStem(ws, 'аванс', 'зарплат', 'фріланс', 'підмін', 'мийниц')) return 'staff_advance';
  if (isDelivery(ws) && !hasStem(ws, 'купи', 'замови', 'оплат', 'заплат')) return 'income';
  return 'expense';
}

function applyTypeDefaults(p) {
  p.needsSupplierConfirm = false;
  p.counterpartyId = null;
  p.counterpartyName = '';
  p.scope = 'daily';
  const labels = {
    income: 'Виручка', refund: 'Повернення клієнту', owner_draw: 'Власник забрав', owner_deposit: 'Власник вніс',
    collection: 'Інкасація', payout: 'Виплата на рахунок', tips_payout: 'Чайові персоналу', new_debt: 'Накладна в борг',
    debt_payment: 'Погашення боргу', staff_advance: 'Аванс персоналу'
  };
  p.category = labels[p.type] || detectExpenseCategory(p.rawText);
  if (p.type === 'expense' && p.category === 'Постійні') p.scope = 'monthly_fixed';
  if (['owner_draw', 'owner_deposit', 'collection', 'tips_payout'].includes(p.type) && p.channel === 'unknown') p.channel = 'cash';
  if (p.type === 'payout' && p.channel !== 'card') p.channel = 'delivery';
  if (p.type === 'new_debt' || p.type === 'debt_payment') {
    const sup = matchExplicitSupplier(p.rawText);
    if (sup) { p.counterpartyId = sup.id; p.counterpartyName = sup.name; }
    else if (p.type === 'new_debt') { p.counterpartyId = 'new_supplier'; p.counterpartyName = p.note || 'Новий постачальник'; }
    else p.needsSupplierConfirm = true;
  } else if (p.type === 'staff_advance') {
    const st = matchExplicitStaff(p.rawText);
    if (st) { p.counterpartyId = st.id; p.counterpartyName = st.name; }
    else p.counterpartyName = p.note || 'Персонал';
  }
  return p;
}

function makeParsed(text, type, amount, extra = {}) {
  return applyTypeDefaults({
    keep: true, rawText: text, note: extractLabel(text), type, amount, check: false, qty: null, unit: null, unitPrice: null,
    channel: 'unknown', funding: 'business', yesterday: false, venueId: activeVenueId(), ...extra
  });
}

function parseSingleChunk(chunk, allYesterday) {
  const text = applyVoiceSynonyms(chunk.trim());
  const ws = words(text);
  const { amount, check, qty, unit, unitPrice } = extractAmount(text);
  let type = detectType(ws);
  if (type === 'expense' && hasStem(ws, 'видав', 'видал') && matchExplicitStaff(text)) type = 'staff_advance';
  const funding = hasStem(ws, 'особист', 'власн') || hasWord(ws, 'своєї', 'своїх', 'мої', 'моєї', 'моїх') ? 'personal' : 'business';
  return makeParsed(text, type, amount, {
    check, qty, unit, unitPrice, channel: detectChannel(ws), funding, yesterday: allYesterday || hasWord(ws, 'вчора')
  });
}

// Кома між цифрами без пробілу є десятковою, решта ком розділяють операції.
function splitChunks(text) {
  const raw = text.replace(/(\d),(?=\d{1,2}(?!\d))/g, '$1\u0001')
    .split(/[,;\n]|\s(?:і ще|а також)\s/i).map(c => c.replace(/\u0001/g, ',').trim()).filter(Boolean);
  const out = [];
  let carry = '';
  for (const c of raw) {
    if (/\d/.test(c)) { out.push((carry ? carry + ' ' : '') + c); carry = ''; }
    else if (out.length && extractLabel(c) === '') out[out.length - 1] += ' ' + c;
    else carry += (carry ? ' ' : '') + c;
  }
  if (carry) { if (out.length) out[out.length - 1] += ' ' + carry; else out.push(carry); }
  return out;
}

// Вечірній звіт із чату: "розм 150 нал 412 терм 638,5 глово 94 молоко 23 ост 487"
function parseReport(text) {
  const pairs = [...stripApostrophes(text).matchAll(/([\p{L}][\p{L}\s.:-]*?)[\s:.=-]*(\d+(?:[.,]\d{1,2})?)(?![\d.,]*\d)/gu)]
    .map(m => ({ label: m[1].trim(), amount: Ledger.toMinor(m[2]) }));
  const role = (l) => {
    const ws = words(l);
    if (hasStem(ws, 'розм')) return 'opening_count';
    if (hasStem(ws, 'ост', 'залиш', 'факт')) return 'cash_count';
    if (hasStem(ws, 'чай')) return 'tips_payout';
    if (hasWord(ws, 'нал') || hasStem(ws, 'готівк', 'кеш')) return 'cash';
    if (hasStem(ws, 'терм', 'картк', 'безнал')) return 'card';
    if (isDelivery(ws)) return 'delivery';
    return null;
  };
  const roles = pairs.map(p => role(p.label));
  const bare = (i) => words(pairs[i].label).length <= 2;
  const strong = roles.filter((r, i) => (r === 'opening_count' || r === 'cash_count') && bare(i)).length;
  const sales = roles.filter((r, i) => (r === 'cash' || r === 'card') && bare(i)).length;
  if (pairs.length < 3 || !sales || strong + sales < 2) return null;
  return pairs.map((p, i) => {
    const r = roles[i], t = p.label;
    if (r === 'opening_count' || r === 'cash_count') {
      return { keep: true, rawText: t, note: r === 'opening_count' ? 'Розмін зранку' : 'Залишок у касі', type: r, amount: p.amount, channel: 'cash', funding: 'business', venueId: activeVenueId() };
    }
    if (r === 'cash' || r === 'card' || r === 'delivery') {
      return makeParsed(t, 'income', p.amount, { channel: r, note: { cash: 'Виручка готівкою', card: 'Виручка термінал', delivery: 'Продажі через доставку' }[r] });
    }
    return makeParsed(t, r || 'expense', p.amount, { channel: 'cash', check: !r && detectExpenseCategory(t) === 'Інше' });
  });
}

function parseVoiceBatch(rawText) {
  const text = (rawText || '').trim();
  if (!text) return [];
  const report = parseReport(text);
  if (report) return report;
  const allYesterday = /^\s*вчора(?![\p{L}])/iu.test(text);
  return splitChunks(text).map(c => parseSingleChunk(c, allYesterday));
}
let recognition = null;
function toggleVoiceRecognition() {
  const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRec) {
    ui.voiceFallbackHint = 'Браузер не підтримує Web Speech API — введи фразу нижче або обери швидкий тест.';
    renderSheet();
    return;
  }
  if (ui.voiceListening && recognition) {
    recognition.stop();
    ui.voiceListening = false;
    renderSheet();
    return;
  }
  try {
    recognition = new SpeechRec();
    recognition.lang = 'uk-UA';
    recognition.interimResults = true;
    recognition.continuous = false;

    recognition.onstart = () => {
      ui.voiceListening = true;
      ui.voiceFallbackHint = '';
      renderSheet();
    };
    recognition.onresult = (event) => {
      let transcript = '';
      for (let i = 0; i < event.results.length; i++) {
        transcript += event.results[i][0].transcript;
      }
      ui.voiceText = transcript;
      ui.voiceBatch = parseVoiceBatch(transcript);
      renderSheet();
    };
    recognition.onerror = (event) => {
      ui.voiceListening = false;
      ui.voiceFallbackHint = (event.error === 'not-allowed' || event.error === 'service-not-allowed')
        ? 'Доступ до мікрофона заборонено в налаштуваннях браузера. Дозволь мікрофон або введи фразу нижче.'
        : `Помилка розпізнавання (${event.error}) — спробуй ще раз або введи текст нижче.`;
      renderSheet();
    };
    recognition.onend = () => {
      ui.voiceListening = false;
      renderSheet();
    };
    recognition.start();
  } catch (e) {
    ui.voiceListening = false;
    ui.voiceFallbackHint = 'Мікрофон недоступний — перевір дозволи браузера або введи текст нижче.';
    renderSheet();
  }
}

function onVoiceInputChange(val) {
  ui.voiceText = val;
  ui.voiceBatch = parseVoiceBatch(val);
  renderVoicePreviewOnly();
}

function triggerVoicePreset(phrase) {
  ui.voiceFallbackHint = '';
  ui.voiceText = phrase;
  ui.voiceBatch = parseVoiceBatch(phrase);
  renderSheet();
}


function switchParsedType(idx, newType) {
  const p = ui.voiceBatch[idx];
  if (!p) return;
  p.type = newType;
  applyTypeDefaults(p);
  renderVoicePreviewOnly();
}

function pickSupplierForVoice(idx, supId) {
  const p = ui.voiceBatch[idx];
  const sup = state.suppliers.find(s => s.id === supId);
  if (!p || !sup) return;
  p.counterpartyId = sup.id;
  p.counterpartyName = sup.name;
  p.needsSupplierConfirm = false;
  renderVoicePreviewOnly();
}

// Усі операції фрази зберігаються разом або не зберігається жодна.
function commitVoiceBatch() {
  const items = (ui.voiceBatch || []).filter(p => p.keep);
  if (!items.length) { toast('Оберіть хоча б одну операцію'); return; }
  const bad = items.find(p => !Number.isSafeInteger(p.amount) || p.amount < 0 || (p.amount === 0 && p.type !== 'cash_count' && p.type !== 'opening_count'));
  if (bad) { toast(`Перевір суму для «${bad.note || bad.rawText}»`); return; }
  if (items.some(p => p.type === 'debt_payment' && !p.counterpartyId)) { toast('Оберіть постачальника'); return; }

  const opening = items.find(p => p.type === 'opening_count');
  const count = items.find(p => p.type === 'cash_count');
  const ops = items.filter(p => p.type !== 'opening_count' && p.type !== 'cash_count');
  let warning = '';
  const ok = mutate(() => {
    if (opening) {
      const sh = Ledger.openShiftOf(state, opening.venueId);
      if (!sh || !sh.opening_confirmed) Ledger.openShift(state, opening.venueId, opening.amount);
      else if (sh.opening_count_minor !== opening.amount) warning = `Розмін у звіті ${fmt(opening.amount)}, а зранку записано ${fmt(sh.opening_count_minor)}`;
    }
    for (const p of ops) postParsed(p);
  });
  if (!ok) return;
  ui.voiceText = '';
  ui.voiceBatch = [];
  closeSheet();
  render();
  if (warning || !count) toast(warning || (ops.length > 1 ? `Збережено операцій: ${ops.length} ✓` : 'Операцію збережено ✓'));
  if (count) openReconcileModal(count.amount);
}

function postParsed(p) {
  const venueId = p.venueId;
  let cpId = p.counterpartyId, cpName = p.counterpartyName;
  if (p.type === 'new_debt' && (!cpId || cpId === 'new_supplier')) {
    const sup = addSupplier(venueId, cpName || p.note || 'Новий постачальник');
    cpId = sup.id; cpName = sup.name;
  }
  if (p.type === 'debt_payment' && p.amount > supDebt({ id: cpId })) throw new Error('Оплата більша за борг постачальнику');
  if (p.type === 'tips_payout' && p.amount > -Ledger.balance(state, 'tips', venueId)) throw new Error('Чайових на видачу менше. Спершу додайте Z-звіт із чайовими');
  const fields = {
    ...Ledger.entry(p.type, p.amount, p.channel, p.funding, cpId), tag: p.type, scope: p.scope || 'daily', venue_id: venueId,
    counterparty_id: cpId, counterparty: cpName || '', category: p.category, note: p.note || p.rawText,
    item: p.qty ? { qty: p.qty, unit: p.unit, unit_price_minor: p.unitPrice } : null,
    source: { type: 'voice', external_id: null, confirmed_by_user: true }
  };
  if (p.yesterday) fields.business_date = Ledger.addDays(Ledger.currentDate(state, venueId), -1);
  return Ledger.post(state, fields);
}
