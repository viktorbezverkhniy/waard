// =========================================================================
// ЯДРО ОБЛІКУ. Без DOM і без localStorage: чиста логіка, покрита тестами.
// Правила:
//  1. Усі суми - цілі числа в мінорних одиницях (копійки, центи).
//  2. Сума legs кожної операції дорівнює pnl_minor.
//  3. Операції не редагують і не видаляють: лише сторно + новий запис.
//  4. Баланс завжди обчислюється з операцій, окремо не зберігається.
// =========================================================================
const Ledger = (() => {
  const SCHEMA_VERSION = 1;
  const DAY_CUTOFF_HOUR = 5;      // нічні продажі до 05:00 належать попередньому дню
  const EARLY_OPEN_HOUR = 3;      // пекарня, що відкриває зміну з 03:00, починає новий день

  function uuid() {
    if (globalThis.crypto && crypto.randomUUID) return crypto.randomUUID();
    const b = crypto.getRandomValues(new Uint8Array(16));
    b[6] = (b[6] & 0x0f) | 0x40;
    b[8] = (b[8] & 0x3f) | 0x80;
    const h = [...b].map(x => x.toString(16).padStart(2, '0')).join('');
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
  }

  // "1 250,5" -> 125050. Повертає NaN, якщо це не число.
  function toMinor(value) {
    const s = String(value ?? '').replace(/[\s\u00a0]/g, '').replace(',', '.');
    const m = s.match(/^(-?)(\d+)(?:\.(\d*))?$/);
    if (!m) return NaN;
    const frac = ((m[3] || '') + '000').slice(0, 3);
    const minor = Number(m[2]) * 100 + Math.round(Number(frac) / 10);
    return m[1] ? -minor : minor;
  }
  const toMajor = (minor) => (minor / 100).toFixed(2);

  // --- Дати ---
  function localParts(date, tz) {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit'
    }).formatToParts(date);
    const g = (t) => parts.find(p => p.type === t).value;
    return { ymd: `${g('year')}-${g('month')}-${g('day')}`, hour: Number(g('hour')), hm: `${g('hour')}:${g('minute')}` };
  }
  function addDays(ymd, n) {
    const [y, m, d] = ymd.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
  }
  function businessDate(date, tz, cutoff = DAY_CUTOFF_HOUR) {
    const p = localParts(date, tz);
    return p.hour < cutoff ? addDays(p.ymd, -1) : p.ymd;
  }

  // --- Зміни ---
  const venueOf = (st, venueId) => {
    const v = st.venues[venueId];
    if (!v) throw new Error('Невідомий заклад');
    return v;
  };
  const openShiftOf = (st, venueId) => st.shifts.find(s => s.venue_id === venueId && s.status === 'open') || null;
  const closedShifts = (st, venueId) => st.shifts
    .filter(s => s.venue_id === venueId && s.status === 'closed')
    .sort((a, b) => a.closed_seq - b.closed_seq);

  function currentDate(st, venueId, now = new Date()) {
    const byClock = businessDate(now, venueOf(st, venueId).timezone);
    const sh = openShiftOf(st, venueId);
    return sh && sh.business_date > byClock ? sh.business_date : byClock;
  }
  function isStale(st, venueId, now = new Date()) {
    const sh = openShiftOf(st, venueId);
    return !!sh && sh.business_date < currentDate(st, venueId, now);
  }

  function createShift(st, venueId, now, opening, confirmed) {
    const v = venueOf(st, venueId);
    const sh = {
      schema_version: SCHEMA_VERSION, id: uuid(), workspace_id: st.workspace_id, venue_id: venueId, drawer_id: 'main',
      controller_device_id: st.device_id, business_date: businessDate(now, v.timezone, confirmed ? EARLY_OPEN_HOUR : DAY_CUTOFF_HOUR),
      timezone: v.timezone, status: 'open', opened_at: now.toISOString(), opening_count_minor: opening, opening_confirmed: confirmed,
      closed_at: null, closed_seq: null, expected_cash_minor: null, counted_cash_minor: null, difference_minor: null,
      adjustment_operation_id: null, joint: false, revision: 1
    };
    st.shifts.push(sh);
    return sh;
  }

  // --- Операції ---
  const cashDelta = (op) => op.legs.reduce((a, l) => a + (l.account === 'cash' ? l.minor : 0), 0);

  function append(st, f, now) {
    const legs = (f.legs || []).filter(l => l.minor !== 0);
    const pnl = f.pnl_minor || 0;
    if (!legs.length) throw new Error('Операція без суми');
    if (![pnl, ...legs.map(l => l.minor)].every(Number.isSafeInteger)) throw new Error('Некоректна сума');
    if (legs.reduce((a, l) => a + l.minor, 0) !== pnl) throw new Error('Рухи не збігаються з результатом');
    const op = {
      schema_version: SCHEMA_VERSION, id: uuid(), local_seq: ++st.seq,
      workspace_id: st.workspace_id, venue_id: f.venue_id, shift_id: f.shift_id || null, device_id: st.device_id, created_by: null,
      kind: f.kind, tag: f.tag, scope: f.scope || 'daily', status: 'posted',
      business_date: f.business_date, accrual_month: f.accrual_month || f.business_date.slice(0, 7),
      occurred_at: f.occurred_at || now.toISOString(), created_at: now.toISOString(), received_at: null,
      base_currency: st.base_currency, pnl_minor: pnl, legs,
      counterparty_id: f.counterparty_id || null, counterparty: f.counterparty || '', category: f.category || '', note: f.note || '',
      item: f.item || null, document: f.document || null,
      source: f.source || { type: 'manual', external_id: null, confirmed_by_user: true },
      corrects_id: f.corrects_id || null, correction_reason: f.correction_reason || null, reverses_kind: f.reverses_kind || null
    };
    st.operations.push(op);
    return op;
  }

  // Каса закритої зміни вже перерахована фізично. Пізнє виправлення змінює
  // не гроші в шухляді, а пояснення нестачі. Інакше сума спишеться двічі.
  function compensate(st, op, shift, now) {
    const d = cashDelta(op);
    if (!d) return null;
    shift.revision++;
    return append(st, {
      venue_id: op.venue_id, shift_id: shift.id, kind: 'adjustment', tag: 'adjustment', business_date: shift.business_date,
      pnl_minor: -d, legs: [{ account: 'cash', minor: -d }], category: 'Звірка',
      note: 'Уточнення звірки після виправлення', corrects_id: op.id,
      source: { type: 'correction', external_id: null, confirmed_by_user: true }
    }, now);
  }

  // Нова операція. business_date передають лише тоді, коли вона сталася не сьогодні.
  function post(st, f, now = new Date()) {
    venueOf(st, f.venue_id);
    const today = currentDate(st, f.venue_id, now);
    const date = f.business_date || today;
    if (date > today) throw new Error('Дата з майбутнього');
    let counted = null;
    if (f.counted_shift_id) counted = st.shifts.find(s => s.id === f.counted_shift_id);
    else if (date < today) counted = closedShifts(st, f.venue_id).find(s => s.business_date >= date) || null;
    let sh = counted || openShiftOf(st, f.venue_id);
    const touchesCash = f.legs.some(l => l.account === 'cash' && l.minor);
    if (!sh && touchesCash) {
      sh = createShift(st, f.venue_id, now, balance(st, 'cash', f.venue_id), closedShifts(st, f.venue_id).length > 0);
      sh.business_date = today;
    }
    const op = append(st, { ...f, business_date: date, shift_id: sh ? sh.id : null }, now);
    if (counted) compensate(st, op, counted, now);
    return op;
  }

  const reversedBy = (st, id) => st.operations.find(o => o.kind === 'reversal' && o.corrects_id === id) || null;

  function coveringShift(st, op) {
    if (op.shift_id) {
      const s = st.shifts.find(x => x.id === op.shift_id);
      return s && s.status === 'closed' ? s : null;
    }
    return closedShifts(st, op.venue_id).find(s => s.closed_seq > op.local_seq) || null;
  }

  function reverse(st, id, reason = '', now = new Date()) {
    const op = st.operations.find(o => o.id === id);
    if (!op) throw new Error('Операцію не знайдено');
    if (op.kind === 'reversal' || op.kind === 'adjustment') throw new Error('Виправте саму операцію, а не звірку');
    if (reversedBy(st, id)) throw new Error('Операцію вже скасовано');
    const covering = coveringShift(st, op);
    if (covering && !reason.trim()) throw new Error('Зміна закрита: вкажіть причину');
    const rev = append(st, {
      venue_id: op.venue_id, shift_id: op.shift_id, kind: 'reversal', tag: op.tag, scope: op.scope,
      business_date: op.business_date, accrual_month: op.accrual_month, pnl_minor: -op.pnl_minor || 0,
      legs: op.legs.map(l => ({ account: l.account, minor: -l.minor })),
      counterparty_id: op.counterparty_id, counterparty: op.counterparty, category: op.category, note: 'Сторно: ' + op.note,
      source: { type: 'correction', external_id: null, confirmed_by_user: true },
      corrects_id: op.id, correction_reason: reason.trim() || 'Виправлення у відкритій зміні', reverses_kind: op.kind
    }, now);
    if (covering) compensate(st, rev, covering, now);
    return { reversal: rev, covering };
  }

  // Виправлення = сторно + новий запис у тому самому дні й тій самій зміні.
  function replace(st, id, fields, reason = '', now = new Date()) {
    const old = st.operations.find(o => o.id === id);
    const { covering } = reverse(st, id, reason, now);
    const op = append(st, {
      ...fields, venue_id: old.venue_id, shift_id: covering ? covering.id : old.shift_id, business_date: old.business_date,
      accrual_month: old.accrual_month, occurred_at: old.occurred_at, corrects_id: old.id, correction_reason: reason.trim() || null
    }, now);
    if (covering) compensate(st, op, covering, now);
    return op;
  }

  function balance(st, account, venueId = null) {
    let sum = 0;
    for (const o of st.operations) {
      if (venueId && o.venue_id !== venueId) continue;
      for (const l of o.legs) if (l.account === account) sum += l.minor;
    }
    return sum;
  }

  // --- Відкриття і закриття ---
  function openShift(st, venueId, counted, now = new Date()) {
    let sh = openShiftOf(st, venueId);
    if (sh && sh.opening_confirmed) throw new Error('Зміна вже відкрита');
    const first = closedShifts(st, venueId).length === 0;
    const before = sh ? sh.opening_count_minor : balance(st, 'cash', venueId);
    const diff = counted - before;
    if (!sh) sh = createShift(st, venueId, now, counted, true);
    sh.opening_count_minor = counted;
    sh.opening_confirmed = true;
    if (diff) {
      append(st, {
        venue_id: venueId, shift_id: sh.id, business_date: sh.business_date,
        kind: first ? 'transfer' : 'adjustment', tag: first ? 'opening' : 'adjustment', pnl_minor: first ? 0 : diff,
        legs: first ? [{ account: 'cash', minor: diff }, { account: 'opening_balance', minor: -diff }] : [{ account: 'cash', minor: diff }],
        category: first ? 'Початковий залишок' : 'Звірка', note: first ? 'Гроші в касі на старті' : 'Різниця між закриттям і ранковим перерахунком',
        source: { type: 'count', external_id: null, confirmed_by_user: true }
      }, now);
    }
    return sh;
  }

  function closeShift(st, venueId, counted, collected = 0, now = new Date()) {
    const sh = openShiftOf(st, venueId);
    if (!sh) throw new Error('Немає відкритої зміни');
    if (!Number.isSafeInteger(counted) || counted < 0) throw new Error('Введіть перераховану суму');
    if (!Number.isSafeInteger(collected) || collected < 0 || collected > counted) throw new Error('Інкасація більша, ніж є в касі');
    sh.joint = isStale(st, venueId, now);
    const expected = balance(st, 'cash', venueId);
    const diff = counted - expected;
    if (diff) {
      sh.adjustment_operation_id = append(st, {
        venue_id: venueId, shift_id: sh.id, business_date: sh.business_date, kind: 'adjustment', tag: 'adjustment',
        pnl_minor: diff, legs: [{ account: 'cash', minor: diff }], category: 'Звірка',
        note: diff < 0 ? 'Нестача при перерахунку' : 'Надлишок при перерахунку',
        source: { type: 'count', external_id: null, confirmed_by_user: true }
      }, now).id;
    }
    Object.assign(sh, {
      status: 'closed', closed_at: now.toISOString(), closed_seq: ++st.seq,
      expected_cash_minor: expected, counted_cash_minor: counted, difference_minor: diff
    });
    if (collected) {
      append(st, {
        venue_id: venueId, shift_id: null, business_date: sh.business_date, kind: 'transfer', tag: 'collection', pnl_minor: 0,
        legs: [{ account: 'cash', minor: -collected }, { account: 'safe', minor: collected }],
        category: 'Інкасація', note: 'Інкасація після закриття'
      }, now);
    }
    return sh;
  }

  // --- Побудова рухів для типових подій ---
  function outAccount(channel, funding) {
    if (funding === 'personal') return 'owner';
    return { cash: 'cash', card: 'bank', transfer: 'bank', delivery: 'delivery_pending' }[channel] || 'unclassified';
  }
  const inAccount = (channel) => ({ cash: 'cash', card: 'card_pending', transfer: 'bank', delivery: 'delivery_pending' }[channel] || 'unclassified');

  function entry(tag, minor, channel, funding, supplierId) {
    const move = (from, to) => ({ kind: 'transfer', pnl_minor: 0, legs: [{ account: from, minor: -minor }, { account: to, minor }] });
    const out = outAccount(channel, funding);
    switch (tag) {
      case 'income': return { kind: 'income', pnl_minor: minor, legs: [{ account: inAccount(channel), minor }] };
      case 'refund': return { kind: 'refund', pnl_minor: -minor, legs: [{ account: inAccount(channel), minor: -minor }] };
      case 'new_debt': return { kind: 'expense', pnl_minor: -minor, legs: [{ account: 'supplier:' + supplierId, minor: -minor }] };
      case 'debt_payment': return { ...move(out, 'supplier:' + supplierId), kind: 'settlement' };
      case 'owner_draw': return move(channel === 'card' || channel === 'transfer' ? 'bank' : 'cash', 'owner');
      case 'owner_deposit': return move('owner', 'cash');
      case 'collection': return move('cash', 'safe');
      case 'tips_payout': return { ...move('cash', 'tips'), kind: 'settlement' };
      case 'payout': return { ...move(channel === 'card' ? 'card_pending' : 'delivery_pending', 'bank'), kind: 'settlement' };
      default: return { kind: 'expense', pnl_minor: -minor, legs: [{ account: out, minor: -minor }] };
    }
  }

  // --- Звіти ---
  function totals(st, { venueId = null, from = '', to = '9999' } = {}) {
    const t = { revenue: 0, expense: 0, fixed: 0, adjustment: 0 };
    for (const o of st.operations) {
      if (venueId && o.venue_id !== venueId) continue;
      if (o.business_date < from || o.business_date > to) continue;
      const kind = o.reverses_kind || o.kind;
      if (kind === 'income' || kind === 'refund') t.revenue += o.pnl_minor;
      else if (kind === 'adjustment') t.adjustment += o.pnl_minor;
      else if (kind === 'expense') t[o.scope === 'monthly_fixed' ? 'fixed' : 'expense'] -= o.pnl_minor;
    }
    t.result = t.revenue - t.expense - t.fixed + t.adjustment;
    return t;
  }

  // Накладні й оплати виводяться з операцій: найстаріші закриваються першими.
  function invoices(st, supplierId) {
    const acc = 'supplier:' + supplierId;
    const list = [];
    let pool = 0;
    for (const o of st.operations) {
      if (o.kind === 'reversal' || reversedBy(st, o.id)) continue;
      const m = o.legs.reduce((a, l) => a + (l.account === acc ? l.minor : 0), 0);
      if (m < 0) list.push({ id: o.id, num: (o.document && o.document.number) || 'без №', date: o.business_date, due_date: (o.document && o.document.due_date) || null, seq: o.local_seq, total: -m, paid: 0 });
      else pool += m;
    }
    list.sort((a, b) => a.date.localeCompare(b.date) || a.seq - b.seq);
    for (const inv of list) {
      inv.paid = Math.min(pool, inv.total);
      pool -= inv.paid;
    }
    return list;
  }

  const activeExternal = (st, venueId, externalId) => st.operations.find(o =>
    o.venue_id === venueId && o.kind !== 'reversal' && o.source.external_id === externalId && !reversedBy(st, o.id)) || null;

  // Перевірка цілісності: для тестів і відновлення з копії.
  function verify(st) {
    const ids = new Set();
    for (const o of st.operations) {
      if (ids.has(o.id)) return 'Дубль операції';
      ids.add(o.id);
      if (!st.venues[o.venue_id]) return 'Операція без закладу';
      if (!Number.isSafeInteger(o.pnl_minor) || !o.legs.every(l => Number.isSafeInteger(l.minor))) return 'Некоректна сума';
      if (o.legs.reduce((a, l) => a + l.minor, 0) !== o.pnl_minor) return 'Рухи не збігаються';
    }
    return null;
  }

  return {
    SCHEMA_VERSION, uuid, toMinor, toMajor, localParts, addDays, businessDate, currentDate, isStale, openShiftOf, closedShifts,
    post, reverse, replace, reversedBy, coveringShift, balance, openShift, closeShift, entry, totals, invoices, activeExternal, verify, cashDelta
  };
})();
if (typeof module !== 'undefined') module.exports = Ledger;
