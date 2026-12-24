// Запуск: node tests/run.js
const fs = require('fs'), vm = require('vm'), path = require('path'), assert = require('assert');
const Ledger = require('../ledger.js');
const T = (s) => new Date(s);
const fresh = () => ({ schema_version: 1, workspace_id: 'w', device_id: 'd', base_currency: 'EUR', seq: 0, venues: { m: { id: 'm', name: 'M', timezone: 'Europe/Warsaw' } }, suppliers: [], staff: [], operations: [], shifts: [] });
let n = 0, failed = 0;
const test = (name, fn) => { n++; try { fn(); console.log('✓ ' + name); } catch (e) { failed++; console.log('✗ ' + name + '\n   ' + e.message); } };
const eq = (a, b, m) => assert.deepStrictEqual(a, b, m);
const post = (s, tag, amt, ch, now, extra = {}) => { const { funding, sup, ...rest } = extra; return Ledger.post(s, { ...Ledger.entry(tag, amt, ch, funding, sup), tag, venue_id: 'm', note: tag, ...rest }, T(now)); };
const cash = (s) => Ledger.balance(s, 'cash', 'm');
const D = '2026-12-24T';

test('Накладна 180: 90 з каси, 90 з особистих', () => {
  const s = fresh(); Ledger.openShift(s, 'm', 15000, T(D + '07:00:00Z'));
  Ledger.post(s, { venue_id: 'm', kind: 'expense', tag: 'expense', pnl_minor: -18000, legs: [{ account: 'cash', minor: -9000 }, { account: 'owner', minor: -9000 }] }, T(D + '10:00:00Z'));
  eq([cash(s), Ledger.balance(s, 'owner'), Ledger.totals(s).expense], [6000, -9000, 18000]);
});
test('Забута зміна: спільна звірка, виручка лишається у своїх днях', () => {
  const s = fresh(); Ledger.openShift(s, 'm', 10000, T('2026-12-23T07:00:00Z'));
  post(s, 'income', 5000, 'cash', '2026-12-23T15:00:00Z');
  assert(Ledger.isStale(s, 'm', T(D + '08:00:00Z')));
  post(s, 'income', 2000, 'cash', D + '08:00:00Z');
  eq(Ledger.totals(s, { from: '2026-12-23', to: '2026-12-23' }).revenue, 5000);
  const sh = Ledger.closeShift(s, 'm', 17000, 0, T(D + '09:00:00Z'));
  eq([sh.joint, sh.difference_minor], [true, 0]);
});
test('Повернення готівкою зменшує виручку, а не додає витрату', () => {
  const s = fresh(); Ledger.openShift(s, 'm', 10000, T(D + '07:00:00Z')); post(s, 'refund', 2400, 'cash', D + '10:00:00Z');
  eq([cash(s), Ledger.totals(s).revenue, Ledger.totals(s).expense], [7600, -2400, 0]);
});
test('Власник забрав 200, повернув 40: прибуток не змінився', () => {
  const s = fresh(); Ledger.openShift(s, 'm', 50000, T(D + '07:00:00Z')); post(s, 'owner_draw', 20000, 'cash', D + '10:00:00Z'); post(s, 'owner_deposit', 4000, 'cash', D + '11:00:00Z');
  eq([cash(s), Ledger.balance(s, 'owner'), Ledger.totals(s).result], [34000, 16000, 0]);
});
test('Вечір: має бути 509, є 487, бракує 22', () => {
  const s = fresh(); Ledger.openShift(s, 'm', 15000, T(D + '07:00:00Z')); post(s, 'income', 41200, 'cash', D + '18:00:00Z');
  for (const x of [2300, 1800, 1200]) post(s, 'expense', x, 'cash', D + '18:00:00Z');
  const sh = Ledger.closeShift(s, 'm', 48700, 0, T(D + '20:00:00Z'));
  eq([sh.expected_cash_minor, sh.difference_minor, cash(s)], [50900, -2200, 48700]);
});
test('Пізно знайдений чек 12 зменшує нестачу, а не списує гроші двічі', () => {
  const s = fresh(); Ledger.openShift(s, 'm', 10000, T('2026-12-23T07:00:00Z')); Ledger.closeShift(s, 'm', 7800, 0, T('2026-12-23T20:00:00Z'));
  Ledger.openShift(s, 'm', 7800, T(D + '07:00:00Z'));
  const op = post(s, 'expense', 1200, 'cash', D + '09:00:00Z', { business_date: '2026-12-23' });
  let t = Ledger.totals(s); eq([cash(s), t.expense, t.adjustment, t.result], [7800, 1200, -1000, -2200]);
  Ledger.reverse(s, op.id, 'помилка', T(D + '10:00:00Z'));
  t = Ledger.totals(s); eq([cash(s), t.expense, t.adjustment], [7800, 0, -2200]);
});
test('Виправлення закритої зміни вимагає причини і не рухає касу', () => {
  const s = fresh(); Ledger.openShift(s, 'm', 10000, T(D + '07:00:00Z')); const op = post(s, 'expense', 5000, 'cash', D + '09:00:00Z');
  Ledger.closeShift(s, 'm', 5000, 0, T(D + '20:00:00Z'));
  assert.throws(() => Ledger.reverse(s, op.id, ''));
  Ledger.replace(s, op.id, { ...Ledger.entry('expense', 4000, 'cash'), tag: 'expense' }, 'описка', T(D + '20:10:00Z'));
  eq([cash(s), Ledger.totals(s).expense, Ledger.totals(s).adjustment], [5000, 4000, -1000]);
  assert.throws(() => Ledger.reverse(s, op.id, 'ще раз'));
});
test('Інкасація не створює нестачі наступного дня', () => {
  const s = fresh(); Ledger.openShift(s, 'm', 10000, T('2026-12-23T07:00:00Z')); post(s, 'income', 90000, 'cash', '2026-12-23T18:00:00Z');
  eq(Ledger.closeShift(s, 'm', 100000, 80000, T('2026-12-23T20:00:00Z')).difference_minor, 0);
  Ledger.openShift(s, 'm', 20000, T(D + '07:00:00Z'));
  eq([Ledger.closeShift(s, 'm', 20000, 0, T(D + '20:00:00Z')).difference_minor, Ledger.balance(s, 'safe')], [0, 80000]);
});
test('Оренда частинами: каса зменшується, денний графік ні', () => {
  const s = fresh(); Ledger.openShift(s, 'm', 50000, T(D + '07:00:00Z'));
  post(s, 'expense', 30000, 'cash', D + '10:00:00Z', { scope: 'monthly_fixed' }); post(s, 'expense', 90000, 'transfer', D + '11:00:00Z', { scope: 'monthly_fixed' });
  const t = Ledger.totals(s); eq([cash(s), t.expense, t.fixed], [20000, 0, 120000]);
});
test('Чайові 46 з термінала 646 не є виручкою', () => {
  const s = fresh(); Ledger.openShift(s, 'm', 10000, T(D + '07:00:00Z'));
  Ledger.post(s, { venue_id: 'm', kind: 'income', tag: 'income', pnl_minor: 60000, legs: [{ account: 'card_pending', minor: 64600 }, { account: 'tips', minor: -4600 }] }, T(D + '20:00:00Z'));
  post(s, 'tips_payout', 4600, 'cash', D + '20:05:00Z');
  eq([Ledger.totals(s).revenue, cash(s), Math.abs(Ledger.balance(s, 'tips'))], [60000, 5400, 0]);
});
test('Доставка 300 = виплата 210 + комісія 90, без подвійного доходу', () => {
  const s = fresh(); post(s, 'income', 30000, 'delivery', D + '10:00:00Z'); post(s, 'payout', 21000, 'delivery', D + '11:00:00Z'); post(s, 'expense', 9000, 'delivery', D + '11:00:00Z');
  eq([Ledger.totals(s).revenue, Ledger.totals(s).expense, Ledger.balance(s, 'delivery_pending'), Ledger.balance(s, 'bank')], [30000, 9000, 0, 21000]);
});
test('Борг: спершу найстаріша накладна, сторно оплати повертає борг', () => {
  const s = fresh(); post(s, 'new_debt', 10000, '', D + '09:00:00Z', { sup: 'A' }); post(s, 'new_debt', 5000, '', D + '10:00:00Z', { sup: 'A' });
  const p = post(s, 'debt_payment', 12000, 'transfer', D + '11:00:00Z', { sup: 'A' });
  eq(Ledger.invoices(s, 'A').map(i => i.paid), [10000, 2000]); Ledger.reverse(s, p.id); eq(Ledger.invoices(s, 'A').map(i => i.paid), [0, 0]);
});
test('Z-звіт після сторно можна імпортувати знову', () => {
  const s = fresh(); const src = { type: 'photo', external_id: 'z:412' };
  const op = Ledger.post(s, { venue_id: 'm', kind: 'income', tag: 'income', pnl_minor: 2400, legs: [{ account: 'cash', minor: 980 }, { account: 'card_pending', minor: 1420 }], source: src }, T(D + '20:00:00Z'));
  assert(Ledger.activeExternal(s, 'm', 'z:412')); Ledger.reverse(s, op.id); eq([cash(s), Ledger.balance(s, 'card_pending'), Ledger.activeExternal(s, 'm', 'z:412')], [0, 0, null]);
});
test('Зміна 08:00-01:30: усе в одному дні', () => {
  const s = fresh(); const sh = Ledger.openShift(s, 'm', 0, T(D + '07:00:00Z'));
  const op = post(s, 'income', 100, 'cash', '2026-12-25T00:20:00Z'); eq([sh.business_date, op.business_date], ['2026-12-24', '2026-12-24']);
  assert(!Ledger.isStale(s, 'm', T('2026-12-25T00:30:00Z')));
});
test('Пекарня відкриває зміну о 04:00 новим днем', () => {
  const s = fresh(); eq(Ledger.openShift(s, 'm', 0, T(D + '03:00:00Z')).business_date, '2026-12-24');
  eq(post(s, 'income', 100, 'cash', D + '03:30:00Z').business_date, '2026-12-24');
});
test('Перехід на літній час не зсуває дату', () => { eq(Ledger.businessDate(T('2026-03-29T02:30:00Z'), 'Europe/Warsaw'), '2026-03-28'); eq(Ledger.businessDate(T('2026-03-29T03:30:00Z'), 'Europe/Warsaw'), '2026-03-29'); });
test('Копійки рахуються точно', () => { eq([Ledger.toMinor('0,1') + Ledger.toMinor('0.2'), Ledger.toMinor('1 250,5'), Ledger.toMinor('1.005')], [30, 125050, 101]); assert(Number.isNaN(Ledger.toMinor('12а'))); });
test('Операція з розбіжністю рухів не проходить', () => assert.throws(() => Ledger.post(fresh(), { venue_id: 'm', kind: 'expense', pnl_minor: -5, legs: [{ account: 'cash', minor: -4 }] })));
test('1000 випадкових дій: баланс завжди сходиться з перерахунком', () => {
  let r = 7; const rnd = (k) => (r = (r * 48271) % 2147483647) % k; const s = fresh(); let t = +T('2026-10-01T07:00:00Z'); Ledger.openShift(s, 'm', 100000, new Date(t)); let phys = 100000;
  for (let i = 0; i < 1000; i++) {
    t += 36e5 * (1 + rnd(3)); const now = new Date(t), k = rnd(6), a = 1 + rnd(5000);
    if (k < 2) { post(s, 'income', a, 'cash', now); phys += a; } else if (k === 2) { post(s, 'expense', a, 'cash', now); phys -= a; }
    else if (k === 3) { const c = s.operations.filter(o => !['reversal', 'adjustment'].includes(o.kind) && o.tag !== 'opening' && !Ledger.reversedBy(s, o.id)); if (c.length) { const o = c[rnd(c.length)], cov = Ledger.coveringShift(s, o); Ledger.reverse(s, o.id, 'тест', now); if (!cov) phys -= Ledger.cashDelta(o); } }
    else if (k === 4) { const o = post(s, 'expense', a, 'cash', now, { business_date: Ledger.addDays(Ledger.currentDate(s, 'm', now), -1) }); if (Ledger.coveringShift(s, o) === null) phys -= a; }
    else if (Ledger.openShiftOf(s, 'm')) { phys = Math.max(0, phys + rnd(200) - 100); Ledger.closeShift(s, 'm', phys, 0, now); }
    eq(cash(s), phys, `крок ${i}`);
  }
  eq(Ledger.verify(s), null);
});

// --- Парсер ---
const ctx = { Ledger, console, window: {}, state: { suppliers: [{ id: 'k', name: 'Кава Оптом', aliases: ['кава', 'каву'] }], staff: [{ id: 'o', name: 'Дмитро', aliases: [] }] }, ui: {} };
vm.createContext(ctx);
vm.runInContext("const getSuppliers=()=>state.suppliers,getStaff=()=>state.staff,activeVenueId=()=>'m',capitalize=s=>s.charAt(0).toUpperCase()+s.slice(1);" + fs.readFileSync(path.join(__dirname, '../parser.js'), 'utf8'), ctx);
const parse = (t) => ctx.parseVoiceBatch(t);
const phrases = [
  ['сир 2 кг по 80', [['expense', 16000, 'unknown']]], ['молоко 12,50', [['expense', 1250, 'unknown']]], ['молоко 12.50 готівкою', [['expense', 1250, 'cash']]],
  ['виручка 5000 готівка', [['income', 500000, 'cash']]], ['виручка 5 000 термінал', [['income', 500000, 'card']]], ['повернення клієнту 24 готівкою', [['refund', 2400, 'cash']]],
  ['забрав 200 з каси', [['owner_draw', 20000, 'cash']]], ['забрав собі 200', [['owner_draw', 20000, 'cash']]], ['поклав у касу 40', [['owner_deposit', 4000, 'cash']]],
  ['аванс Дмитро 500', [['staff_advance', 50000, 'unknown']]], ['видав Дмитро 500 готівкою', [['staff_advance', 50000, 'cash']]], ['накладна кава 900', [['new_debt', 90000, 'unknown']]], ['оливки 1400 в борг', [['new_debt', 140000, 'unknown']]],
  ['погасив борг кава 1000 готівкою', [['debt_payment', 100000, 'cash']]], ['купив сало 250 готівкою, 2 кг помідорів по 80 карткою', [['expense', 25000, 'cash'], ['expense', 16000, 'card']]],
  ['5 кг борошна 900 грн', [['expense', 90000, 'unknown']]], ['борошно 1,5 тис', [['expense', 150000, 'unknown']]], ['борошно 1.200', [['expense', 120000, 'unknown']]], ['молоко 3,2% 95 грн', [['expense', 9500, 'unknown']]],
  ['глово 300', [['income', 30000, 'delivery']]], ['виплата глово 210', [['payout', 21000, 'delivery']]], ['комісія глово 90', [['expense', 9000, 'delivery']]], ['інкасація 5000', [['collection', 500000, 'cash']]],
  ['таксі 180 грн, готівкою', [['expense', 18000, 'cash']]], ['борошно, 180', [['expense', 18000, 'unknown']]], ['2 банки огірків 90', [['expense', 9000, 'unknown']]], ['борошно 90 з каси, молоко 90 зі своєї картки', [['expense', 9000, 'cash'], ['expense', 9000, 'card']]]
];
for (const [t, want] of phrases) test(`«${t}»`, () => eq(JSON.parse(JSON.stringify(parse(t).map(p => [p.type, p.amount, p.channel]))), want));
test('«вчора купив хліб 300» іде у вчора', () => eq([parse('вчора купив хліб 300')[0].yesterday, parse('сир 450 вчора')[0].yesterday, parse('сир 450')[0].yesterday], [true, true, false]));
test('Оренда не потрапляє в денні витрати', () => eq(parse('оренда 300 готівкою')[0].scope, 'monthly_fixed'));
test('Своя картка = гроші власника', () => eq(parse('молоко 90 зі своєї картки')[0].funding, 'personal'));
test('Корявий вечірній звіт', () => eq(JSON.parse(JSON.stringify(parse('розм 150 нал 412 терм 638,5 глово 94 молоко 23 хліб 18 такс 12 ост 487').map(p => [p.type, p.amount]))),
  [['opening_count', 15000], ['income', 41200], ['income', 63850], ['income', 9400], ['expense', 2300], ['expense', 1800], ['expense', 1200], ['cash_count', 48700]]));
console.log(`\n${n - failed} з ${n} пройдено`);
process.exit(failed ? 1 : 0);
