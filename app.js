// =========================================================================
// 1. PWA BOOTSTRAP: ПРОГРАМНА ГЕНЕРАЦІЯ PNG-ІКОНОК (192/512) ТА MANIFEST
// =========================================================================
let deferredInstallPrompt = null;

function generateWaardIconPng(size) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  const r = size * 0.22;
  ctx.fillStyle = '#141619';
  ctx.beginPath();
  ctx.moveTo(r, 0);
  ctx.lineTo(size - r, 0);
  ctx.quadraticCurveTo(size, 0, size, r);
  ctx.lineTo(size, size - r);
  ctx.quadraticCurveTo(size, size, size - r, size);
  ctx.lineTo(r, size);
  ctx.quadraticCurveTo(0, size, 0, size - r);
  ctx.lineTo(0, r);
  ctx.quadraticCurveTo(0, 0, r, 0);
  ctx.closePath();
  ctx.fill();

  const scale = size / 64;
  ctx.save();
  ctx.scale(scale, scale);

  const ligaturePath = new Path2D('M16.2 21C10.6 21 6.8 24.7 6.8 29.7C6.8 34.8 10.6 38.5 16.1 38.5C18.9 38.5 21.1 37.3 22.4 35.5V38H26.4V24.7H30.1C28.9 26.1 28.2 27.8 28.2 29.7C28.2 34.8 32 38.5 37.5 38.5C40.3 38.5 42.5 37.3 43.8 35.5V38H47.8V21H16.2ZM16.7 34.9C13.4 34.9 11 32.7 11 29.7C11 26.7 13.4 24.6 16.7 24.6C20 24.6 22.4 26.7 22.4 29.7C22.4 32.7 20 34.9 16.7 34.9ZM38.1 34.9C34.8 34.9 32.4 32.7 32.4 29.7C32.4 26.7 34.8 24.6 38.1 24.6C41.4 24.6 43.8 26.7 43.8 29.7C43.8 32.7 41.4 34.9 38.1 34.9Z');
  ctx.fillStyle = '#FFFFFF';
  ctx.fill(ligaturePath, 'evenodd');

  ctx.fillStyle = '#F59E0B';
  ctx.beginPath();
  ctx.arc(55.5, 35, 3.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  return canvas.toDataURL('image/png');
}

function initPwaManifestAndIcons() {
  try {
    const icon192 = generateWaardIconPng(192);
    const icon512 = generateWaardIconPng(512);

    let appleLink = document.querySelector('link[rel="apple-touch-icon"]');
    if (!appleLink) {
      appleLink = document.createElement('link');
      appleLink.rel = 'apple-touch-icon';
      document.head.appendChild(appleLink);
    }
    appleLink.href = icon192;

    const manifest = {
      name: 'waard.',
      short_name: 'waard.',
      description: 'Щоденна каса, витрати й борги малого бізнесу',
      start_url: '.',
      display: 'standalone',
      background_color: '#141619',
      theme_color: '#141619',
      icons: [
        { src: icon192, sizes: '192x192', type: 'image/png', purpose: 'any maskable' },
        { src: icon512, sizes: '512x512', type: 'image/png', purpose: 'any maskable' }
      ]
    };
    const blob = new Blob([JSON.stringify(manifest)], { type: 'application/manifest+json' });
    const manifestUrl = URL.createObjectURL(blob);

    let manifestLink = document.querySelector('link[rel="manifest"]');
    if (!manifestLink) {
      manifestLink = document.createElement('link');
      manifestLink.rel = 'manifest';
      document.head.appendChild(manifestLink);
    }
    manifestLink.href = manifestUrl;
  } catch (e) {}
}

function isStandaloneMode() {
  return window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
}

function initInstallBanner() {
  if (isStandaloneMode() || localStorage.getItem('waard_install_dismissed') === '1') return;

  const banner = document.getElementById('install-banner');
  const textEl = document.getElementById('install-banner-text');
  const btnEl = document.getElementById('install-action-btn');

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
    textEl.innerHTML = 'Встанови <strong>waard.</strong> як додаток на телефон';
    btnEl.style.display = 'inline-block';
    banner.classList.add('show');
  });

  const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent);
  if (isIos) {
    textEl.innerHTML = 'iOS PWA: натисни <strong>Поділитися → На екран «Додому»</strong>';
    btnEl.style.display = 'none';
    banner.classList.add('show');
  }
}

async function triggerAndroidInstall() {
  if (!deferredInstallPrompt) return;
  deferredInstallPrompt.prompt();
  await deferredInstallPrompt.userChoice;
  deferredInstallPrompt = null;
  dismissInstallBanner();
}

function dismissInstallBanner() {
  document.getElementById('install-banner').classList.remove('show');
  try { localStorage.setItem('waard_install_dismissed', '1'); } catch (e) {}
}

// =========================================================================
// 2. СТАН ДОДАТКУ, КАНАЛИ ОПЛАТИ ТА LOCALSTORAGE
// =========================================================================
const STORAGE_KEY = 'waard_ledger_v1';
const DEMO_KEY = 'waard_ledger_demo_v1';
let demoMode = false;
let loadProblem = '';
let saveBlocked = false;
try { demoMode = localStorage.getItem('waard_mode') === 'demo'; } catch (e) {}
const storageKey = () => (demoMode ? DEMO_KEY : STORAGE_KEY);

const CURRENCIES = { UAH: '₴', EUR: '€', PLN: 'zł', CZK: 'Kč', GBP: '£' };
const CHANNELS = {
  cash: { label: 'Готівка' },
  card: { label: 'Картка' },
  delivery: { label: 'Доставка' },
  transfer: { label: 'Переказ' },
  unknown: { label: 'Уточнити' }
};
const SIMPLE_TAGS = ['expense', 'income', 'refund', 'staff_advance', 'owner_draw', 'owner_deposit', 'collection'];

// Зміна стану "все або нічого". Успіх показуємо лише після справжнього запису.
function mutate(fn) {
  const before = JSON.stringify(state);
  try { fn(); } catch (err) {
    state = JSON.parse(before);
    toast(err.message || 'Не вдалося зберегти');
    return false;
  }
  if (saveState()) return true;
  state = JSON.parse(before);
  toast('НЕ збережено: сховище телефона недоступне або переповнене');
  return false;
}

const cur = () => CURRENCIES[state.base_currency] || state.base_currency;
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const majorValue = (minor, zero = false) => (!minor && !zero ? '' : (minor % 100 ? (minor / 100).toFixed(2) : String(minor / 100)));
const scopeVenue = () => (state.venue === 'all' ? null : state.venue);
const scopeDate = () => Ledger.currentDate(state, activeVenueId());
const listOps = (venueId = scopeVenue()) => state.operations.filter(o => o.kind !== 'reversal' && (!venueId || o.venue_id === venueId));
const opAmount = (op) => {
  if (op.pnl_minor) return op.pnl_minor;
  const pick = op.legs.find(l => l.account === 'cash') || op.legs.find(l => l.account === 'bank') || op.legs.find(l => l.minor < 0) || op.legs[0];
  return pick.minor;
};
const ACCOUNT_CHANNEL = { cash: 'cash', bank: 'transfer', card_pending: 'card', delivery_pending: 'delivery', unclassified: 'unknown', owner: 'cash' };
function opChannel(op) {
  const main = op.legs.find(l => l.account === 'unclassified') || op.legs.find(l => l.account === 'cash') || op.legs[0];
  return main.account.startsWith('supplier:') ? 'debt' : (ACCOUNT_CHANNEL[main.account] || 'cash');
}
function opChannelLabel(op) {
  const main = op.legs.filter(l => l.account !== 'tips');
  if (op.kind === 'expense' && main.length > 1) return 'Частинами';
  if (op.kind === 'income' && main.length > 1) return 'Готівка + картка';
  const ch = opChannel(op);
  return ch === 'debt' ? 'В борг' : CHANNELS[ch].label;
}
const opTime = (op) => Ledger.localParts(new Date(op.occurred_at), state.venues[op.venue_id].timezone).hm;
function dayLabel(ymd, venueId = activeVenueId()) {
  const today = Ledger.currentDate(state, venueId);
  if (ymd === today) return 'Сьогодні';
  if (ymd === Ledger.addDays(today, -1)) return 'Вчора';
  return ymd.slice(8) + '.' + ymd.slice(5, 7);
}
const weekday = (ymd) => ['Нд', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'][new Date(ymd + 'T12:00:00Z').getUTCDay()];
const modalHead = (title) => `
  <div style="padding:14px 16px; border-bottom:1px solid var(--border);" class="row-between">
    <strong>${title}</strong>
    <button onclick="closeModal()" aria-label="Закрити" style="background:none; border:none; color:var(--text-muted); font-size:18px; cursor:pointer;">✕</button>
  </div>`;

function addSupplier(venueId, name) {
  const sup = { id: Ledger.uuid(), venueId, name, aliases: [] };
  state.suppliers.unshift(sup);
  return sup;
}
const staffOn = (st) => !!st.checkIn && !st.checkOut;
function staffAccrued(st) {
  if (!st.checkIn) return 0;
  const v = state.venues[st.venueId];
  return Ledger.businessDate(new Date(st.checkIn), v.timezone) === Ledger.currentDate(state, st.venueId) ? st.rate : 0;
}
const staffAdvances = (st) => {
  const d = Ledger.currentDate(state, st.venueId);
  return -state.operations.filter(o => o.tag === 'staff_advance' && o.counterparty_id === st.id && o.business_date === d).reduce((a, o) => a + o.pnl_minor, 0);
};
function lastCloseToday(venueId) {
  const s = Ledger.closedShifts(state, venueId).pop();
  return s && Ledger.businessDate(new Date(s.closed_at), s.timezone) === Ledger.currentDate(state, venueId) ? s : null;
}
function openAddStaffModal() {
  openModal(`
    ${modalHead('Новий працівник')}
    <div style="padding:16px; display:flex; flex-direction:column; gap:10px;">
      <input id="staff-name" class="input-field" placeholder="Ім’я" />
      <input id="staff-role" class="input-field" placeholder="Роль: бариста, майстер..." />
      <input id="staff-rate" class="input-field tabular" inputmode="decimal" placeholder="Ставка за зміну, ${cur()}" />
      <button class="btn btn-primary" onclick="addStaff()">Додати</button>
    </div>`);
}
function addStaff() {
  const v = (id) => document.getElementById(id).value.trim();
  const rate = v('staff-rate') ? Ledger.toMinor(v('staff-rate')) : 0;
  if (!v('staff-name') || !(rate >= 0)) { toast('Перевірте ім’я і ставку'); return; }
  if (!mutate(() => state.staff.push({ id: Ledger.uuid(), venueId: activeVenueId(), name: v('staff-name'), aliases: [], role: v('staff-role') || 'Працівник', rate, checkIn: null, checkOut: null }))) return;
  closeModal(); render();
}

// --- Початок дня, копія та відновлення ---
function startDay() {
  const counted = Ledger.toMinor(document.getElementById('rec-actual').value);
  if (!(counted >= 0)) { toast('Введіть перераховану суму'); return; }
  if (!mutate(() => Ledger.openShift(state, ui.count.venueId, counted))) return;
  closeModal(); render();
  toast('День розпочато ✓');
}
function saveFile(name, content, mime) {
  const url = URL.createObjectURL(new Blob([content], { type: mime }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
async function restoreBackup(e) {
  const file = e.target.files && e.target.files[0];
  if (!file) return;
  let data;
  try {
    data = JSON.parse(await file.text());
    if (data.schema_version !== Ledger.SCHEMA_VERSION || !Array.isArray(data.operations) || !Array.isArray(data.shifts) || !data.venues) throw new Error('Це не копія waard.');
    const problem = Ledger.verify(data);
    if (problem) throw new Error(problem);
  } catch (err) { toast('Копію не відновлено: ' + (err.message || 'файл пошкоджено')); return; }
  if (!confirm(`У копії ${data.operations.length} записів, зараз у телефоні ${state.operations.length}. Замінити поточний облік копією?`)) return;
  saveBlocked = false;
  if (!mutate(() => { state = data; })) return;
  loadProblem = '';
  render();
  toast('Облік відновлено ✓');
}
function toggleDemo() {
  demoMode = !demoMode;
  loadProblem = '';
  saveBlocked = false;
  try { localStorage.setItem('waard_mode', demoMode ? 'demo' : 'real'); } catch (e) {}
  state = loadState();
  saveState();
  render();
}
function statusStrips() {
  const strips = [];
  const strip = (text, btn = '') => `<div class="alert-strip"><span>${text}</span>${btn}</div>`;
  if (demoMode) strips.push(strip('<strong>ДЕМО.</strong> Усі цифри вигадані', '<button class="btn btn-accent btn-sm" onclick="toggleDemo()">До свого обліку</button>'));
  if (loadProblem) strips.push(strip(esc(loadProblem)));
  if (!demoMode && state.operations.length) {
    const days = state.last_backup_at ? Math.floor((Date.now() - new Date(state.last_backup_at)) / 864e5) : null;
    if (days === null || days >= 1) strips.push(strip(days === null ? 'Дані лише на цьому телефоні. Копії ще немає' : `Остання копія: ${days} дн. тому`, '<button class="btn btn-accent btn-sm" onclick="downloadExport(\'json\')">Зберегти копію</button>'));
  }
  return strips.join('');
}

// --- Фото документів: IndexedDB, а не localStorage ---
function photoDb() {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open('waard_photos', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('photos');
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}
async function storePhoto(file) {
  try {
    const small = await shrinkPhoto(file, 1600);
    const hash = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
    const sha256 = [...new Uint8Array(hash)].map(b => b.toString(16).padStart(2, '0')).join('');
    const db = await photoDb();
    await new Promise((resolve, reject) => {
      const t = db.transaction('photos', 'readwrite');
      t.objectStore('photos').put(small, sha256);
      t.oncomplete = resolve;
      t.onerror = () => reject(t.error);
    });
    return { sha256 };
  } catch (e) {
    toast('Фото не вдалося зберегти на телефоні');
    return null;
  }
}
async function showPhoto(sha) {
  const host = document.getElementById('photo-host');
  try {
    const db = await photoDb();
    const blob = await new Promise((resolve, reject) => {
      const r = db.transaction('photos').objectStore('photos').get(sha);
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
    host.innerHTML = blob ? `<img src="${URL.createObjectURL(blob)}" alt="Фото документа" style="width:100%; border-radius:12px;" />` : '<div class="label-xs">Фото немає на цьому телефоні</div>';
  } catch (e) { host.textContent = 'Фото недоступне'; }
}
async function shrinkPhoto(file, maxSide) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => { const i = new Image(); i.onload = () => resolve(i); i.onerror = reject; i.src = url; });
    const k = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.round(img.naturalWidth * k);
    c.height = Math.round(img.naturalHeight * k);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return await new Promise((resolve, reject) => c.toBlob(b => (b ? resolve(b) : reject(new Error('blob'))), 'image/jpeg', 0.82));
  } finally { URL.revokeObjectURL(url); }
}
async function callOcr(file, type) {
  const imageBase64 = await fileToBase64(await shrinkPhoto(file, 1600));
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), 30000);
  try {
    const resp = await fetch('/api/ocr', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ imageBase64, mimeType: 'image/jpeg', type }), signal: stop.signal });
    if (!resp.ok) throw new Error('OCR ' + resp.status);
    return await resp.json();
  } finally { clearTimeout(timer); }
}

const blankInvoice = () => ({ recognized: false, supplierId: 'new_supplier', supplierName: '', num: '', printedTotal: 0, total: 0, payMode: 'debt', split: { cash: 0, bank: 0, owner: 0 }, lines: [], doc: null });
const blankZ = () => ({ venueId: activeVenueId(), number: '', cash: 0, card: 0, tips: 0, tipsPaid: false, doc: null });
const invoiceDiffText = (diff, calc) => (diff ? `Рядки дають ${fmt(calc)}, різниця ${fmt(diff)}. Перевірте` : `Рядки сходяться: ${fmt(calc)} ✓`);
const invoiceRestText = (sc) => {
  const rest = sc.total - sc.split.cash - sc.split.bank - sc.split.owner;
  return rest < 0 ? `Оплачено на ${fmt(-rest)} більше, ніж у накладній` : (rest ? `Залишок у борг: ${fmt(rest)}` : 'Оплачено повністю');
};
// Оновлюємо лише підписи, щоб клавіатура телефона не закривалася на кожній цифрі.
function updateInvoiceTotals() {
  const sc = ui.invoiceScan;
  const calc = sc.lines.reduce((a, l) => a + Math.round(l.qty * l.price), 0);
  const d = document.getElementById('inv-diff'), r = document.getElementById('inv-rest');
  if (d) { d.textContent = invoiceDiffText(sc.total - calc, calc); d.className = 'badge ' + (sc.total !== calc ? 'badge-amber' : 'badge-emerald'); }
  if (r) r.textContent = invoiceRestText(sc);
  document.getElementById('inv-save').textContent = `Зберегти (${fmt(sc.total)})`;
}
function updateZTotal() {
  const z = ui.zScan;
  document.getElementById('z-save').textContent = `Зарахувати виручку (${fmt(z.cash + z.card - z.tips)})`;
}
function renderFifoList() {
  const plan = previewFifo(fifoModalState.supId, fifoModalState.amount);
  return Ledger.invoices(state, fifoModalState.supId).map((inv, idx) => {
    const owe = inv.total - inv.paid;
    const take = plan.find(p => p.invoiceId === inv.id);
    return `
      <div style="background:var(--bg-subtle); padding:10px 12px; border-radius:12px; border:1px solid ${take ? 'var(--accent-border)' : 'transparent'};">
        <div class="row-between" style="font-size:12.5px;">
          <strong>#${idx + 1} ${esc(inv.num)} <span style="font-weight:400; color:var(--text-muted);">(${dayLabel(inv.date)})</span></strong>
          <strong class="tabular" style="color:${owe === 0 ? 'var(--emerald)' : 'var(--text-main)'}">${owe === 0 ? 'Закрито ✓' : fmt(owe)}</strong>
        </div>
        <div class="progress-track"><div class="progress-fill" style="width:${Math.round((inv.paid / inv.total) * 100)}%; background:${owe === 0 ? 'var(--emerald)' : 'var(--accent)'};"></div></div>
        <div class="row-between label-xxs"><span>${dueLabel(inv)}</span>${take ? `<span style="color:var(--accent); font-weight:600;">Спишеться: ${fmt(-take.take)}</span>` : `<span>Сума: ${fmt(inv.total)}</span>`}</div>
      </div>`;
  }).join('');
}
function updateFifo() {
  document.getElementById('fifo-list').innerHTML = renderFifoList();
  document.getElementById('fifo-pay').textContent = `Оплатити ${fmt(Math.min(supDebt({ id: fifoModalState.supId }), fifoModalState.amount))}`;
}
const isOverdue = (inv) => inv.total > inv.paid && !!inv.due_date && inv.due_date < Ledger.currentDate(state, activeVenueId());
const dueLabel = (inv) => (inv.total <= inv.paid ? 'Сплачено' : (!inv.due_date ? 'Без строку' : (isOverdue(inv) ? 'Прострочено, до ' : 'До ') + inv.due_date.slice(8) + '.' + inv.due_date.slice(5, 7)));

// --- Демо-облік живе в окремому сховищі й ніколи не змішується зі справжнім ---
function createDemoState() {
  const s = createInitialState();
  const H = 36e5, now = Date.now(), at = (days, hour) => new Date(now - days * 24 * H - hour * H);
  const tz = s.venues.main.timezone;
  s.venues.main.name = 'Кав’ярня • Центр';
  const sup = (name, aliases) => { const x = { id: Ledger.uuid(), venueId: 'main', name, aliases }; s.suppliers.push(x); return x; };
  const kava = sup('Кава Оптом', ['кава', 'каву', 'зерно']), milk = sup('Молоко Ферма', ['молок', 'вершк']);
  const today = Ledger.businessDate(new Date(now), tz);
  const staff = (name, role, rate, on) => { const x = { id: Ledger.uuid(), venueId: 'main', name, aliases: [], role, rate, checkIn: on ? new Date(now).toISOString() : null, checkOut: null }; s.staff.push(x); return x; };
  staff('Олена', 'Старший бариста', 145000, true); staff('Максим', 'Бариста', 120000, false);
  const cook = staff('Дмитро', 'Кухар', 165000, true);
  const post = (t, tag, amount, channel, note, category, cp, doc) => Ledger.post(s, {
    ...Ledger.entry(tag, amount, channel, 'business', cp && cp.id), tag, venue_id: 'main', note, category, counterparty_id: cp ? cp.id : null, counterparty: cp ? cp.name : '', document: doc || null
  }, t);
  const bill = (number, due) => ({ id: Ledger.uuid(), sha256: null, number, currency: 'UAH', total_minor: null, due_date: Ledger.addDays(today, due) });
  const days = [[9200, 10000, 3400], [10100, 11400, 5200], [8700, 10200, 2500], [11200, 12200, 6100], [14100, 14800, 4800], [15300, 15900, 7600]];
  Ledger.openShift(s, 'main', 200000, at(6, 6));
  days.forEach(([cash, card, out], i) => {
    const d = 6 - i;
    if (i) Ledger.openShift(s, 'main', Ledger.balance(s, 'cash', 'main'), at(d, 6));
    post(at(d, 4), 'expense', out * 100, 'cash', 'Закупівля на кухню', 'Продукти');
    if (i === 1) post(at(d, 4), 'new_debt', 240000, '', 'Кава Оптом • КО-884', 'Накладна', kava, bill('КО-884', -1));
    if (i === 4) post(at(d, 4), 'new_debt', 340000, '', 'Молоко Ферма • МФ-402', 'Накладна', milk, bill('МФ-402', 4));
    post(at(d, 3), 'income', cash * 100, 'cash', 'Виручка готівкою', 'Виручка');
    post(at(d, 3), 'income', card * 100, 'card', 'Виручка термінал', 'Виручка');
    const c = Ledger.balance(s, 'cash', 'main') - [0, 2200, 0, -400, 0, 1700][i];
    Ledger.closeShift(s, 'main', c, c - 200000, at(d, 2.9));
  });
  Ledger.openShift(s, 'main', 200000, new Date(now - 60000));
  const t = new Date(now);
  post(t, 'expense', 145050, 'cash', 'Лимони та сир на кухню', 'Продукти');
  post(t, 'staff_advance', 50000, 'cash', 'Аванс: Дмитро', 'Аванс персоналу', cook);
  post(t, 'income', 380000, 'delivery', 'Glovo, очікуємо виплату', 'Виручка');
  post(t, 'income', 980000, 'cash', 'Виручка готівкою', 'Виручка');
  post(t, 'income', 1420000, 'card', 'Виручка термінал', 'Виручка');
  return s;
}

function createInitialState() {
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  return {
    schema_version: Ledger.SCHEMA_VERSION,
    workspace_id: Ledger.uuid(), device_id: Ledger.uuid(), base_currency: 'UAH', seq: 0, last_backup_at: null,
    theme: 'light', tab: 'kasa', venue: 'main', txFilter: 'all', chartPeriod: 7, searchOpen: false, searchQuery: '', selectedChartDay: 6,
    modules: { shifts: true, priceControl: true },
    venues: { main: { id: 'main', name: 'Мій заклад', timezone: tz } },
    suppliers: [], staff: [], openReplacements: [], operations: [], shifts: []
  };
}

let state = loadState();
function loadState() {
  let raw = null;
  try { raw = localStorage.getItem(storageKey()); } catch (e) { loadProblem = 'Браузер не дає доступу до сховища. Записи не збережуться.'; }
  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      const problem = parsed.schema_version === Ledger.SCHEMA_VERSION ? Ledger.verify(parsed) : 'Невідома версія даних';
      if (!problem) return parsed;
      throw new Error(problem);
    } catch (e) {
      // Пошкоджені дані не губимо і не підміняємо: відкладаємо копію.
      try {
        localStorage.setItem(storageKey() + '_damaged_' + Date.now(), raw);
        loadProblem = 'Дані пошкоджені. Копію відкладено, відновіть облік із JSON у «Зв’язках».';
      } catch (e2) { loadProblem = 'Дані пошкоджені, копію зробити не вдалося. Нічого не записуйте.'; saveBlocked = true; }
    }
  }
  return demoMode ? createDemoState() : createInitialState();
}
function saveState() {
  if (saveBlocked) return false;
  try { localStorage.setItem(storageKey(), JSON.stringify(state)); return true; } catch (e) { return false; }
}
function resetDemo() {
  if (!demoMode) { toggleDemo(); return; }
  state = createDemoState();
  saveState();
  render();
  toast('Демо-дані оновлено ✓');
}

const ui = {
  sheetTab: 'voice',
  voiceListening: false,
  voiceFallbackHint: '',
  voiceText: '',
  voiceBatch: [],
  invoicePhotoUrl: null,
  invoiceScan: null,
  invoiceLoading: false,
  zPhotoUrl: null,
  zScan: null,
  zLoading: false,
  count: null
};

// =========================================================================
// 3. УТИЛІТИ, РАДАР ПЕРЕПЛАТ ТА FIFO
// =========================================================================
// Приймає суму в мінорних одиницях. Копійки показує, лише коли вони є.
const fmt = (minor) => {
  const abs = Math.abs(minor), cents = abs % 100;
  return (minor < 0 ? '-' : '') + Math.trunc(abs / 100).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + (cents ? ',' + String(cents).padStart(2, '0') : '') + ' ' + cur();
};
const activeVenueId = () => state.venue === 'all' ? Object.keys(state.venues)[0] : state.venue;
const normUk = (s) => (s || '').toLowerCase().replace(/[’'`ʼ]/g, '').trim();
const capitalize = (s) => s ? s.charAt(0).toUpperCase() + s.slice(1) : '';

const getSuppliers = () => state.venue === 'all' ? state.suppliers : state.suppliers.filter(s => s.venueId === state.venue);
const getStaff = () => state.venue === 'all' ? state.staff : state.staff.filter(s => s.venueId === state.venue);
const getReplacements = () => state.venue === 'all' ? state.openReplacements : state.openReplacements.filter(r => r.venueId === state.venue);
const supDebt = (s) => Math.max(0, -Ledger.balance(state, 'supplier:' + s.id));
const supOverdue = (s) => Ledger.invoices(state, s.id).filter(isOverdue).reduce((a, i) => a + i.total - i.paid, 0);

function computeOverpayAlert(op) {
  const price = op.item && op.item.unit_price_minor;
  if (!state.modules.priceControl || !price || !op.note) return null;
  const key = normUk(op.note);
  const prev = state.operations
    .filter(x => x.local_seq < op.local_seq && x.item && x.item.unit_price_minor && x.item.unit === op.item.unit && x.kind !== 'reversal' && normUk(x.note) === key && !Ledger.reversedBy(state, x.id))
    .pop();
  if (!prev) return null;
  const was = prev.item.unit_price_minor;
  const pct = Math.round(((price - was) / was) * 100);
  return pct >= 10 ? `+${pct}% (${fmt(price)} vs ${fmt(was)}/${op.item.unit || 'шт'})` : null;
}

function calcWallet(scope = state.venue) {
  const venueId = scope === 'all' ? null : scope;
  const ids = venueId ? [venueId] : Object.keys(state.venues);
  const bal = (a) => Ledger.balance(state, a, venueId);
  const day = { revenue: 0, expense: 0 };
  let advances = 0;
  for (const id of ids) {
    const d = Ledger.currentDate(state, id);
    const t = Ledger.totals(state, { venueId: id, from: d, to: d });
    day.revenue += t.revenue; day.expense += t.expense;
    advances += -state.operations.filter(o => o.venue_id === id && o.business_date === d && o.tag === 'staff_advance').reduce((a, o) => a + o.pnl_minor, 0);
  }
  const sups = venueId ? state.suppliers.filter(s => s.venueId === venueId) : state.suppliers;
  return {
    cash: bal('cash'), totalDebt: sups.reduce((a, s) => a + supDebt(s), 0), overdueDebt: sups.reduce((a, s) => a + supOverdue(s), 0),
    priceAlerts: state.modules.priceControl ? listOps(venueId).filter(o => computeOverpayAlert(o)).length : 0,
    todayRev: day.revenue, todayOffPos: day.expense, staffAdvances: advances, owner: bal('owner'), deliveryPending: bal('delivery_pending'),
    cardPending: bal('card_pending'), tips: -bal('tips'),
    unknownCount: listOps(venueId).filter(o => !Ledger.reversedBy(state, o.id) && opChannel(o) === 'unknown').length
  };
}

function previewFifo(supplierId, amount) {
  let left = amount > 0 ? amount : 0;
  const plan = [];
  for (const inv of Ledger.invoices(state, supplierId)) {
    const take = Math.min(inv.total - inv.paid, left);
    if (take > 0) plan.push({ invoiceId: inv.id, num: inv.num, take });
    left -= take;
  }
  return plan;
}

function executeFifoPayment(supplierId, amount, channel) {
  const sup = state.suppliers.find(s => s.id === supplierId);
  const pay = Math.min(amount, supDebt(sup));
  if (!sup || !(pay > 0)) { toast('Введіть суму оплати'); return; }
  const nums = previewFifo(supplierId, pay).map(p => p.num).join(', ');
  const ok = mutate(() => Ledger.post(state, {
    ...Ledger.entry('debt_payment', pay, channel, 'business', sup.id), tag: 'debt_payment', venue_id: sup.venueId,
    counterparty_id: sup.id, counterparty: sup.name, category: 'Погашення боргу', note: `Оплата: ${nums}`
  }));
  if (!ok) return;
  closeModal(); render();
  toast(`Погашено ${fmt(pay)} (${sup.name}) ✓`);
}

function toast(msg) {
  const host = document.getElementById('toast-host');
  host.innerHTML = `<div class="toast"><span style="width:7px;height:7px;border-radius:50%;background:#F59E0B;flex-shrink:0;"></span><span>${esc(msg)}</span></div>`;
  clearTimeout(window._toastTimer);
  window._toastTimer = setTimeout(() => { host.innerHTML = ''; }, 2800);
}

// =========================================================================
// 5. ЕКРАНИ: КАСА, БОРГИ, ЗМІНИ, ЗВ’ЯЗКИ
// =========================================================================
function syncVenueDropdown() {
  const sel = document.getElementById('venue-select');
  if (!sel) return;
  const venueList = Object.values(state.venues);
  sel.innerHTML = venueList.map(v => `<option value="${v.id}">${esc(v.name)}</option>`).join('') +
    `<option value="all">Усі точки (${venueList.length})</option>`;
  sel.value = state.venue;
}

function buildMonthBuckets() {
  const today = scopeDate();
  const buckets = [];
  for (let i = 29; i >= 0; i -= 6) {
    const from = Ledger.addDays(today, -i), to = Ledger.addDays(today, -i + 5);
    const t = Ledger.totals(state, { venueId: scopeVenue(), from, to });
    buckets.push({ day: from.slice(8) + '–' + to.slice(8), in: t.revenue, out: t.expense, adj: t.adjustment });
  }
  return buckets;
}

function viewKasa() {
  const w = calcWallet();
  const vId = activeVenueId();
  const today = scopeDate();
  const month = state.chartPeriod === 30;
  const chart = month ? buildMonthBuckets() : [6, 5, 4, 3, 2, 1, 0].map(i => {
    const d = Ledger.addDays(today, -i);
    const t = Ledger.totals(state, { venueId: scopeVenue(), from: d, to: d });
    return { day: i ? weekday(d) : 'Сьог', in: t.revenue, out: t.expense, adj: t.adjustment };
  });
  if (state.selectedChartDay >= chart.length) state.selectedChartDay = chart.length - 1;
  const maxVal = Math.max(...chart.map(d => Math.max(d.in, d.out)), 1);
  const selDay = chart[state.selectedChartDay];
  const monthTotals = Ledger.totals(state, { venueId: scopeVenue(), from: today.slice(0, 7) + '-01', to: today.slice(0, 7) + '-31' });
  const sh = Ledger.openShiftOf(state, vId);
  const needsStart = !sh || !sh.opening_confirmed;
  const stale = Ledger.isStale(state, vId);
  const strips = [];
  if (stale) strips.push(`<div class="alert-strip"><span>Зміну за ${dayLabel(sh.business_date, vId)} не закрито</span><button class="btn btn-accent btn-sm" onclick="openReconcileModal()">Порахувати касу</button></div>`);
  else if (needsStart && state.venue !== 'all') strips.push(`<div class="alert-strip"><span>${lastCloseToday(vId) ? 'Зміну закрито' : 'Скільки зараз готівки в касі?'}</span><button class="btn btn-accent btn-sm" onclick="openReconcileModal()">${lastCloseToday(vId) ? 'Нова зміна' : 'Почати день'}</button></div>`);

  return `
    ${strips.join('')}

    <section class="card card-hero">
      <div class="row-between">
        <span class="label-xs">Живий кеш у касі</span>
        <span class="badge ${sh && !stale ? 'badge-emerald' : 'badge-neutral'}">${state.venue === 'all' ? 'Зведено' : (sh ? 'Зміна відкрита' : 'Зміна закрита')}</span>
      </div>
      <div class="hero-amount tabular">${fmt(w.cash)}</div>
      <div class="metrics-grid">
        <div class="metric-cell">
          <span class="metric-label">Виручка сьог.</span>
          <span class="metric-val tabular" style="color:var(--emerald)">+${fmt(w.todayRev)}</span>
        </div>
        <div class="metric-cell bordered">
          <span class="metric-label">Витрати сьог.</span>
          <span class="metric-val tabular">${fmt(-w.todayOffPos)}</span>
        </div>
        <div class="metric-cell bordered" style="cursor:pointer;" onclick="switchTab('debts')">
          <span class="metric-label">Борги (FIFO)</span>
          <span class="metric-val tabular" style="color:${w.overdueDebt > 0 ? 'var(--danger)' : 'var(--text-main)'}">${fmt(w.totalDebt)}</span>
        </div>
      </div>
      <div class="channel-strip">
        ${w.owner ? `<span class="badge badge-neutral">${w.owner < 0 ? 'Винні власнику' : 'У власника'}: ${fmt(Math.abs(w.owner))}</span>` : ''}
        ${w.cardPending > 0 ? `<span class="badge badge-neutral">Термінал очікує: ${fmt(w.cardPending)}</span>` : ''}
        ${w.tips > 0 ? `<span class="badge badge-amber">Чайові до видачі: ${fmt(w.tips)}</span>` : ''}
        ${w.deliveryPending > 0 ? `<span class="badge badge-amber">Доставка очікує: ${fmt(w.deliveryPending)}</span>` : ''}
        ${w.unknownCount > 0 ? `<span class="badge badge-amber">Уточнити: ${w.unknownCount}</span>` : ''}
      </div>
      <div style="margin-top:12px;">
        <button class="btn btn-subtle btn-sm" style="width:100%;" onclick="openReconcileModal()">${needsStart ? 'Почати день' : 'Звірка каси'}</button>
      </div>
    </section>

    <section class="card" style="padding:13px 14px;">
      <div class="row-between">
        <span class="section-title" style="padding:0;">${state.chartPeriod === 30 ? 'Рух за місяць' : 'Рух за 7 днів'}</span>
        <div class="period-seg">
          <button class="${state.chartPeriod === 7 ? 'active' : ''}" onclick="state.chartPeriod=7; state.selectedChartDay=6; render();">7 днів</button>
          <button class="${state.chartPeriod === 30 ? 'active' : ''}" onclick="state.chartPeriod=30; state.selectedChartDay=4; render();">Місяць</button>
        </div>
      </div>
      <div class="label-xxs tabular" style="margin-top:6px;">
        <strong>${selDay.day}:</strong> <span style="color:var(--emerald)">+${fmt(selDay.in)}</span> / <span style="color:var(--text-muted)">${fmt(-selDay.out)}</span>${selDay.adj ? ` <span style="color:var(--accent)">• звірка ${fmt(selDay.adj)}</span>` : ''}
      </div>
      <div class="chart-bars ${state.chartPeriod === 30 ? 'month-mode' : ''}">
        ${chart.map((d, i) => `
          <div class="chart-col ${state.selectedChartDay === i ? 'selected' : ''}" onclick="state.selectedChartDay=${i}; render();">
            <div class="bar-pair">
              <div class="bar in" style="height:${Math.max(2, Math.round((d.in / maxVal) * 48))}px;"></div>
              <div class="bar out" style="height:${Math.max(2, Math.round((d.out / maxVal) * 48))}px;"></div>
            </div>
            <span class="chart-day">${d.day}</span>
          </div>
        `).join('')}
      </div>
      ${month ? `<div class="label-xxs tabular" style="margin-top:8px; padding-top:8px; border-top:1px solid var(--border);">Цей місяць: виручка ${fmt(monthTotals.revenue)}, витрати ${fmt(-monthTotals.expense)}, постійні ${fmt(-monthTotals.fixed)}${monthTotals.adjustment ? `, звірка ${fmt(monthTotals.adjustment)}` : ''}. <strong>Результат за записами: ${fmt(monthTotals.result)}</strong></div>` : ''}
    </section>

    <div class="row-between">
      <div class="filter-row" style="flex:1;">
        ${[
          { id: 'all', label: 'Усі' },
          { id: 'expense', label: 'Витрати' },
          { id: 'debt', label: 'Борги' },
          { id: 'income', label: 'Виторг' },
          { id: 'advance', label: 'Аванси' },
          { id: 'unknown', label: 'Уточнити' }
        ].map(f => `<button class="chip ${state.txFilter === f.id ? 'active' : ''}" onclick="state.txFilter='${f.id}'; render();">${f.label}</button>`).join('')}
      </div>
      <button class="icon-btn" style="height:30px;min-width:30px;padding:0;" onclick="state.searchOpen=!state.searchOpen; if(!state.searchOpen) state.searchQuery=''; render();" aria-label="Пошук">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="11" cy="11" r="8"/><path d="M21 21l-4.35-4.35"/></svg>
      </button>
    </div>

    ${state.searchOpen ? `<input class="input-field" placeholder="Пошук по товару або контрагенту..." value="${esc(state.searchQuery)}" oninput="state.searchQuery=this.value; document.getElementById('tx-host').innerHTML=renderTxList();" autofocus />` : ''}

    <div id="tx-host">${renderTxList()}</div>
  `;
}

function renderTxList() {
  const f = state.txFilter;
  let ops = listOps().slice().sort((a, b) => b.business_date.localeCompare(a.business_date) || b.local_seq - a.local_seq);
  if (f === 'expense') ops = ops.filter(o => o.kind === 'expense' || o.tag === 'owner_draw');
  else if (f === 'debt') ops = ops.filter(o => o.tag === 'debt_payment' || o.tag === 'new_debt');
  else if (f === 'income') ops = ops.filter(o => o.kind === 'income' || o.kind === 'refund');
  else if (f === 'advance') ops = ops.filter(o => o.tag === 'staff_advance');
  else if (f === 'unknown') ops = ops.filter(o => opChannel(o) === 'unknown' && !Ledger.reversedBy(state, o.id));
  const q = normUk(state.searchQuery);
  if (q) ops = ops.filter(o => normUk(`${o.counterparty} ${o.category} ${o.note}`).includes(q));
  const shown = ops.slice(0, 100);
  if (!shown.length) return '<div class="card" style="text-align:center; padding:24px;"><div class="label-xs">Операцій за цим фільтром не знайдено</div></div>';
  return `<div class="tx-list">${shown.map(renderTxRow).join('')}</div>${ops.length > 100 ? '<div class="label-xxs" style="text-align:center;">Показано останні 100. Решта є в CSV</div>' : ''}`;
}

function renderTxRow(op) {
  const amount = opAmount(op);
  const cancelled = !!Ledger.reversedBy(state, op.id);
  const ch = opChannel(op);
  const move = op.pnl_minor === 0;
  const iconClass = move ? 'debt' : (amount > 0 ? 'in' : '');
  const overpay = cancelled ? null : computeOverpayAlert(op);
  const small = 'style="padding:1px 6px; font-size:10px;"';
  return `
    <button class="tx-item" ${cancelled ? 'style="opacity:.5;"' : ''} onclick="openTxModal('${op.id}')">
      <div class="tx-icon ${iconClass}">${move ? '⇄' : (amount > 0 ? '↑' : '↓')}</div>
      <div class="tx-info">
        <div class="tx-title">${esc(op.note || op.counterparty || op.category)}</div>
        <div class="tx-meta">
          ${cancelled ? `<span class="badge badge-neutral" ${small}>Скасовано</span>` : ''}
          <span class="badge ${ch === 'unknown' ? 'badge-amber' : 'badge-neutral'}" ${small}>${opChannelLabel(op)}</span>
          ${op.legs.some(l => l.account === 'owner') && op.kind === 'expense' ? `<span class="badge badge-neutral" ${small}>З особистих</span>` : ''}
          ${overpay ? `<span class="badge badge-amber" ${small}>⚠ ${esc(overpay)}</span>` : ''}
          <span>• ${dayLabel(op.business_date, op.venue_id)}, ${opTime(op)}</span>
        </div>
      </div>
      <div class="tx-amount tabular" style="color:${amount > 0 && !move ? 'var(--emerald)' : 'var(--text-main)'}; ${cancelled ? 'text-decoration:line-through;' : ''}">
        ${amount > 0 ? '+' : ''}${fmt(amount)}
      </div>
    </button>
  `;
}

function viewDebts() {
  const sups = getSuppliers();
  const w = calcWallet();
  return `
    <section class="card card-hero">
      <div class="row-between">
        <span class="label-xs">Загальний борг постачальникам</span>
        <span class="badge badge-neutral">FIFO черга</span>
      </div>
      <div class="hero-amount tabular">${fmt(w.totalDebt)}</div>
      <div class="metrics-grid" style="grid-template-columns: 1fr 1fr;">
        <div class="metric-cell">
          <span class="metric-label">Прострочено</span>
          <span class="metric-val tabular" style="color:${w.overdueDebt > 0 ? 'var(--danger)' : 'var(--emerald)'}">${fmt(w.overdueDebt)}</span>
        </div>
        <div class="metric-cell bordered">
          <span class="metric-label">Алерти цін</span>
          <span class="metric-val">${w.priceAlerts} активних</span>
        </div>
      </div>
    </section>

    <div class="row-between">
      <span class="section-title">Постачальники (${sups.length})</span>
      <button class="btn btn-sm btn-subtle" onclick="openSheet('invoice')">+ Накладна</button>
    </div>

    ${sups.map(s => {
      const debt = supDebt(s);
      const open = Ledger.invoices(state, s.id).filter(i => i.total > i.paid);
      const unpaidCount = open.length;
      const oldest = open[0];
      return `
        <section class="card" style="cursor:pointer; padding:14px;" onclick="openSupplierModal('${s.id}')">
          <div class="row-between">
            <div>
              <div style="font-size:14.5px; font-weight:700;">${esc(s.name)}</div>
              <div class="row-gap" style="margin-top:5px; flex-wrap:wrap;">
                ${oldest
                  ? `<span class="badge ${isOverdue(oldest) ? 'badge-danger' : 'badge-amber'}">${dueLabel(oldest)}</span>`
                  : `<span class="badge badge-emerald">Закрито ✓</span>`
                }
                <span class="label-xxs">${unpaidCount} відкритих накл.</span>
              </div>
            </div>
            <div style="text-align:right;">
              <div class="tabular" style="font-size:16px; font-weight:800; color:${debt === 0 ? 'var(--emerald)' : 'var(--text-main)'}">${fmt(debt)}</div>
              <span class="label-xxs">FIFO оплата →</span>
            </div>
          </div>
        </section>
      `;
    }).join('')}
  `;
}

function viewShifts() {
  const list = getStaff();
  const reps = getReplacements();
  const onShift = list.filter(staffOn).length;
  const totalAccrued = list.reduce((a, s) => a + staffAccrued(s), 0);
  const totalAdv = list.reduce((a, s) => a + staffAdvances(s), 0);

  return `
    <section class="card card-hero">
      <div class="row-between">
        <span class="label-xs">Зміни сьогодні • waard. Team</span>
        <span class="badge badge-emerald">${onShift} на зміні</span>
      </div>
      <div class="metrics-grid" style="border-top:none; padding-top:8px; grid-template-columns: 1fr 1fr;">
        <div class="metric-cell">
          <span class="metric-label">Нараховано за день</span>
          <span class="metric-val tabular" style="font-size:18px;">${fmt(totalAccrued)}</span>
        </div>
        <div class="metric-cell bordered">
          <span class="metric-label">Видано авансів</span>
          <span class="metric-val tabular" style="font-size:18px; color:var(--accent);">${fmt(totalAdv)}</span>
        </div>
      </div>
    </section>

    <div class="row-between"><span class="section-title">Команда на точці</span><button class="btn btn-sm btn-subtle" onclick="openAddStaffModal()">+ Додати</button></div>
    ${list.map(st => `
      <section class="card" style="padding:14px;">
        <div class="row-between" style="margin-bottom:10px;">
          <div>
            <div style="font-size:14px; font-weight:700;">${esc(st.name)} <span style="font-weight:400; color:var(--text-muted);">• ${esc(st.role)}</span></div>
            <div class="label-xxs" style="margin-top:3px; color:${staffOn(st) ? 'var(--emerald)' : 'var(--text-muted)'};">
              ${staffOn(st) ? `● На зміні з ${Ledger.localParts(new Date(st.checkIn), state.venues[st.venueId].timezone).hm}` : (st.checkOut ? '✓ Зміна закрита' : '○ Не на зміні')}
            </div>
          </div>
          <div style="text-align:right;">
            <div class="tabular" style="font-size:13.5px; font-weight:700;">${fmt(staffAccrued(st))}</div>
            ${staffAdvances(st) > 0 ? `<div class="label-xxs tabular" style="color:var(--accent);">Аванс: ${fmt(staffAdvances(st))}</div>` : ''}
          </div>
        </div>
        <div style="display:grid; grid-template-columns: 1fr 1fr; gap:8px;">
          <button class="btn btn-subtle btn-sm" style="width:100%;" onclick="openQrModal('${st.id}')">
            ${staffOn(st) ? 'Чек-аут' : 'Чек-ін'}
          </button>
          <button class="btn btn-primary btn-sm" style="width:100%;" onclick="openAdvanceModal('${st.id}')">
            Видати аванс
          </button>
        </div>
      </section>
    `).join('')}

    <div class="row-between" style="margin-top:4px;">
      <span class="section-title">Термінова заміна</span>
      <button class="btn btn-sm btn-accent" onclick="openPostShiftModal()">+ Запит</button>
    </div>

    ${reps.map(r => `
      <section class="card" style="border-color:${r.acceptedBy ? 'var(--emerald-border)' : 'var(--accent-border)'}; background:${r.acceptedBy ? 'var(--emerald-soft)' : 'var(--accent-soft)'};">
        <div class="row-between" style="margin-bottom:8px;">
          <div>
            <span class="badge ${r.acceptedBy ? 'badge-emerald' : 'badge-amber'}">${r.acceptedBy ? 'Заміну знайдено ✓' : 'Пошук заміни'}</span>
            <div style="font-size:14px; font-weight:700; margin-top:5px;">${esc(r.role)}</div>
            <div class="label-xs">${esc(r.time)}</div>
          </div>
          <strong class="tabular" style="font-size:15px;">${fmt(r.rate)}</strong>
        </div>
        ${r.acceptedBy
          ? `<div class="label-xs" style="color:var(--emerald); font-weight:600;">Вийде: ${esc(r.acceptedBy)}</div>`
          : `<button class="btn btn-primary" onclick="markReplacementFound('${r.id}')">Заміну знайдено</button>`
        }
      </section>
    `).join('')}
  `;
}

function viewLinks() {
  const vId = activeVenueId();
  const isHttps = location.protocol === 'https:' || location.hostname === 'localhost';
  const hasSpeech = !!(window.SpeechRecognition || window.webkitSpeechRecognition);
  const isStandalone = isStandaloneMode();

  return `
    <div class="row-between">
      <span class="section-title">Заклади</span>
      <button class="btn btn-sm btn-primary" onclick="openAddVenueModal()">+ Додати заклад</button>
    </div>
    <div style="display:flex; flex-direction:column; gap:8px;">
      ${Object.values(state.venues).map(v => `
        <div class="card" style="padding:13px; cursor:pointer;" onclick="openAddVenueModal('${v.id}')">
          <div class="row-between"><strong style="font-size:13px;">${esc(v.name)}</strong><span class="badge badge-neutral">Змінити</span></div>
          <div class="label-xs" style="margin-top:4px;">Виручка: фото Z-звіту, голос або текст. ${state.base_currency}, ${esc(v.timezone)}</div>
        </div>`).join('')}
    </div>

    <span class="section-title">Модулі waard.</span>
    <section class="card" style="padding:4px 14px;">
      <div class="row-between" style="padding:11px 0; border-bottom:1px solid var(--border);">
        <div>
          <div style="font-size:13px; font-weight:600;">Зміни і персонал</div>
          <div class="label-xxs">Відмітки, заміни та аванси. На розрахунок каси не впливає</div>
        </div>
        <button class="toggle ${state.modules.shifts ? 'on' : ''}" onclick="toggleModule('shifts')"><div class="toggle-knob"></div></button>
      </div>
      <div class="row-between" style="padding:11px 0;">
        <div>
          <div style="font-size:13px; font-weight:600;">Контроль цін у накладних</div>
          <div class="label-xxs">Попередження при зростанні закупівельної ціни ≥10%</div>
        </div>
        <button class="toggle ${state.modules.priceControl ? 'on' : ''}" onclick="toggleModule('priceControl')"><div class="toggle-knob"></div></button>
      </div>
    </section>

    <section class="card">
      <strong style="font-size:13.5px;">Експорт для бухгалтера</strong>
      <div class="label-xxs" style="margin:3px 0 10px;">Управлінський реєстр операцій та відкритих боргів (не замінює податковий облік).</div>
      <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px;">
        <button class="btn btn-primary btn-sm" style="width:100%;" onclick="downloadExport('csv')">Завантажити CSV</button>
        <button class="btn btn-subtle btn-sm" style="width:100%;" onclick="downloadExport('json')">Зберегти копію</button>
      </div>
      <label class="btn btn-subtle btn-sm" style="width:100%; margin-top:8px;"><span>Відновити з копії</span><input type="file" accept="application/json,.json" style="display:none;" onchange="restoreBackup(event)" /></label>
      <div class="label-xxs" style="margin-top:6px;">Фото документів у копію не входять: вони лишаються на цьому телефоні.</div>
    </section>

    <span class="section-title">Бренд-прев’ю waard.</span>
    <section class="card" style="display:flex; flex-direction:column; gap:12px;">
      <div class="brand-grid">
        <div class="brand-swatch swatch-light">
          ${renderWordmarkSvg('#141619', 19)}
          <span style="font-size:10px; color:#64748B;">Світлий (#FFFFFF)</span>
        </div>
        <div class="brand-swatch swatch-dark">
          ${renderWordmarkSvg('#FFFFFF', 19)}
          <span style="font-size:10px; color:#94A3B8;">Темний (#141619)</span>
        </div>
      </div>
      <div style="display:flex; justify-content:space-around; padding-top:4px;">
        <div style="display:flex; flex-direction:column; align-items:center; gap:5px;">
          <div class="ios-icon" style="background:#141619;">${renderIconAaSvg('#FFFFFF')}</div>
          <span class="label-xxs">Іконка (Графіт)</span>
        </div>
        <div style="display:flex; flex-direction:column; align-items:center; gap:5px;">
          <div class="ios-icon" style="background:#FFFFFF; border:1px solid #E2E8F0;">${renderIconAaSvg('#141619')}</div>
          <span class="label-xxs">Іконка (Біла)</span>
        </div>
      </div>
      <div style="background:var(--bg-subtle); border-radius:12px; padding:6px 12px;">
        <div class="diag-row">
          <span>HTTPS (для мікрофона)</span>
          <span class="badge ${isHttps ? 'badge-emerald' : 'badge-amber'}">${isHttps ? 'Готово ✓' : 'Потрібен HTTPS'}</span>
        </div>
        <div class="diag-row">
          <span>Web Speech API (uk-UA)</span>
          <span class="badge ${hasSpeech ? 'badge-emerald' : 'badge-danger'}">${hasSpeech ? 'Підтримується ✓' : 'Не підтримується'}</span>
        </div>
        <div class="diag-row">
          <span>Режим PWA (Standalone)</span>
          <span class="badge ${isStandalone ? 'badge-emerald' : 'badge-neutral'}">${isStandalone ? 'Встановлено ✓' : 'У браузері'}</span>
        </div>
      </div>
      <button class="btn btn-subtle btn-sm" style="width:100%;" onclick="toggleDemo()">${demoMode ? 'Вийти з демо' : 'Подивитися демо'}</button>
    </section>
  `;
}

function renderWordmarkSvg(color, height) {
  return `<svg height="${height}" viewBox="0 0 132 34" fill="none">
    <path d="M2.5 10.5L8.2 27.5H12.2L16.8 14.8L21.4 27.5H25.4L31.1 10.5H26.9L23.3 22.3L18.9 10.5H14.7L10.3 22.3L6.7 10.5H2.5Z" fill="${color}"/>
    <path fill-rule="evenodd" clip-rule="evenodd" d="M43.2 10.5C37.6 10.5 33.8 14.2 33.8 19.2C33.8 24.3 37.6 28 43.1 28C45.9 28 48.1 26.8 49.4 25V27.5H53.4V14.2H57.1C55.9 15.6 55.2 17.3 55.2 19.2C55.2 24.3 59 28 64.5 28C67.3 28 69.5 26.8 70.8 25V27.5H74.8V10.5H43.2ZM43.7 24.4C40.4 24.4 38 22.2 38 19.2C38 16.2 40.4 14.1 43.7 14.1C47 14.1 49.4 16.2 49.4 19.2C49.4 22.2 47 24.4 43.7 24.4ZM65.1 24.4C61.8 24.4 59.4 22.2 59.4 19.2C59.4 16.2 61.8 14.1 65.1 14.1C68.4 14.1 70.8 16.2 70.8 19.2C70.8 22.2 68.4 24.4 65.1 24.4Z" fill="${color}"/>
    <path d="M80 27.5H84.1V19.3C84.1 15.8 86.2 14.3 89.2 14.3H90.4V10.5H89C86.5 10.5 84.8 11.6 83.9 13.5V10.5H80V27.5Z" fill="${color}"/>
    <path fill-rule="evenodd" clip-rule="evenodd" d="M108.4 3.5V13.1C107.1 11.4 104.9 10.3 102.1 10.3C96.7 10.3 92.8 14.1 92.8 19.2C92.8 24.3 96.7 28 102.1 28C104.9 28 107.1 26.8 108.4 25V27.5H112.5V3.5H108.4ZM102.7 24.4C99.4 24.4 97 22.2 97 19.2C97 16.2 99.4 14 102.7 14C106 14 108.4 16.2 108.4 19.2C108.4 22.2 106 24.4 102.7 24.4Z" fill="${color}"/>
    <circle cx="122.5" cy="24.5" r="3.4" fill="#F59E0B"/>
  </svg>`;
}

function renderIconAaSvg(color) {
  return `<svg width="36" height="20" viewBox="0 0 56 24" fill="none">
    <path fill-rule="evenodd" clip-rule="evenodd" d="M11.2 3C5.6 3 1.8 6.7 1.8 11.7C1.8 16.8 5.6 20.5 11.1 20.5C13.9 20.5 16.1 19.3 17.4 17.5V20H21.4V6.7H25.1C23.9 8.1 23.2 9.8 23.2 11.7C23.2 16.8 27 20.5 32.5 20.5C35.3 20.5 37.5 19.3 38.8 17.5V20H42.8V3H11.2ZM11.7 16.9C8.4 16.9 6 14.7 6 11.7C6 8.7 8.4 6.6 11.7 6.6C15 6.6 17.4 8.7 17.4 11.7C17.4 14.7 15 16.9 11.7 16.9ZM33.1 16.9C29.8 16.9 27.4 14.7 27.4 11.7C27.4 8.7 29.8 6.6 33.1 6.6C36.4 6.6 38.8 8.7 38.8 11.7C38.8 14.7 36.4 16.9 33.1 16.9Z" fill="${color}"/>
    <circle cx="50.5" cy="17" r="3.2" fill="#F59E0B"/>
  </svg>`;
}

// =========================================================================
// 6. BOTTOM SHEET: ГОЛОС (BATCH) / ФОТО НАКЛАДНОЇ (OCR) / Z-ЗВІТ
// =========================================================================
function openSheet(tab = 'voice') {
  ui.sheetTab = tab;
  document.getElementById('sheet-root').classList.add('open');
  renderSheet();
}
function closeSheet() {
  if (ui.voiceListening && recognition) { try { recognition.stop(); } catch (e) {} }
  ui.voiceListening = false;
  document.getElementById('sheet-root').classList.remove('open');
}
function setSheetTab(tab) { ui.sheetTab = tab; renderSheet(); }

function renderSheet() {
  document.querySelectorAll('.sheet-tab').forEach(b => b.classList.toggle('active', b.dataset.stab === ui.sheetTab));
  const body = document.getElementById('sheet-body');

  if (ui.sheetTab === 'voice') {
    const presets = [
      'Купив сало 250 готівкою, 2 кг помідорів по 80 карткою',
      'Виручка 5000 готівка, виручка 7200 термінал',
      'розм 150 нал 412 терм 638,5 молоко 23 таксі 12 ост 527',
      'Оливки 1400 в борг'
    ];
    body.innerHTML = `
      <div style="display:flex; flex-direction:column; align-items:center; gap:8px; padding:2px 0;">
        <button class="mic-circle ${ui.voiceListening ? 'listening' : ''}" onclick="toggleVoiceRecognition()" aria-label="Голосовий ввід">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path stroke-linecap="round" stroke-linejoin="round" d="M12 1a3 3 0 00-3 3v8a3 3 0 006 0V4a3 3 0 00-3-3z"/>
            <path stroke-linecap="round" stroke-linejoin="round" d="M19 10v2a7 7 0 01-14 0v-2M12 19v4m-4 0h8"/>
          </svg>
        </button>
        <div class="waveform ${ui.voiceListening ? 'active' : ''}">
          <div class="wave-bar"></div><div class="wave-bar"></div><div class="wave-bar"></div>
          <div class="wave-bar"></div><div class="wave-bar"></div><div class="wave-bar"></div>
          <div class="wave-bar"></div>
        </div>
        <div class="label-xxs" style="font-weight:600; color:${ui.voiceListening ? 'var(--danger)' : 'var(--text-muted)'};">
          ${ui.voiceListening ? 'Слухаю українську (uk-UA)... натисни, щоб зупинити' : 'Можна кілька покупок через кому або слово «вчора»'}
        </div>
      </div>

      ${ui.voiceFallbackHint ? `
        <div style="background:var(--accent-soft); border:1px solid var(--accent-border); color:var(--text-main); padding:9px 11px; border-radius:12px; font-size:11.5px; line-height:1.4;">
          ${ui.voiceFallbackHint}
        </div>
      ` : ''}

      <input id="voice-nlp-input" class="input-field" placeholder="Наприклад: сало 250 готівкою, помідори 2 кг по 80 карткою" value="${esc(ui.voiceText)}" oninput="onVoiceInputChange(this.value)" />

      <div style="display:flex; flex-wrap:wrap; gap:6px;">
        ${presets.map(pr => `<button class="chip" style="font-size:11px;" onclick="triggerVoicePreset('${pr.replace(/'/g, "\\'")}')">«${pr}»</button>`).join('')}
      </div>

      <div id="voice-preview-host"></div>
    `;
    renderVoicePreviewOnly();
  } else if (ui.sheetTab === 'invoice') {
    body.innerHTML = `
      <label class="btn btn-subtle btn-sm" style="width:100%;">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M14.5 4h-5L7 7H4a2 2 0 00-2 2v9a2 2 0 002 2h16a2 2 0 002-2V9a2 2 0 00-2-2h-3l-2.5-3z"/><circle cx="12" cy="13" r="3"/></svg>
        <span>${ui.invoiceLoading ? 'Розпізнаю накладну...' : 'Фото накладної (камера / галерея)'}</span>
        <input type="file" accept="image/*" style="display:none;" onchange="handleInvoicePhoto(event)" />
      </label>
      ${demoMode ? '<button class="btn btn-primary btn-sm" style="width:100%;" onclick="loadDemoInvoice()">Демо-скан з помилкою постачальника</button>' : '<button class="btn btn-subtle btn-sm" style="width:100%;" onclick="ui.invoiceScan=blankInvoice(); renderSheet();">Ввести вручну</button>'}
      ${ui.invoicePhotoUrl ? `<img src="${ui.invoicePhotoUrl}" alt="Фото накладної" style="width:100%; max-height:130px; object-fit:cover; border-radius:12px; border:1px solid var(--border);" />` : ''}
      ${ui.invoiceScan ? renderInvoiceScanEditor() : `<div class="label-xs" style="text-align:center; padding:10px;">Сфотографуй накладну або введи суму вручну</div>`}
    `;
  } else {
    body.innerHTML = `
      <div style="display:flex; gap:8px;">
        <label class="btn btn-subtle btn-sm" style="flex:1;">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M14.5 4h-5L7 7H4a2 2 0 00-2 2v9a2 2 0 002 2h16a2 2 0 002-2V9a2 2 0 00-2-2h-3l-2.5-3z"/><circle cx="12" cy="13" r="3"/></svg>
          <span>${ui.zLoading ? 'Розпізнаю...' : 'Фото Z-звіту'}</span>
          <input type="file" accept="image/*" style="display:none;" onchange="handleZPhoto(event)" />
        </label>
        ${demoMode ? '<button class="btn btn-primary btn-sm" style="flex:1;" onclick="loadDemoZReport()">Демо Z-звіт</button>' : '<button class="btn btn-subtle btn-sm" style="flex:1;" onclick="ui.zScan=blankZ(); renderSheet();">Ввести вручну</button>'}
      </div>
      ${ui.zPhotoUrl ? `<img src="${ui.zPhotoUrl}" alt="Z-звіт" style="width:100%; max-height:120px; object-fit:cover; border-radius:12px; border:1px solid var(--border);" />` : ''}
      ${ui.zScan ? renderZScanPreview() : `<div class="label-xs" style="text-align:center; padding:14px;">Сфотографуй Z-звіт або введи цифри вручну. Той самий номер двічі не зарахується.</div>`}
    `;
  }
}

function renderVoicePreviewOnly() {
  const host = document.getElementById('voice-preview-host');
  if (!host) return;
  const batch = ui.voiceBatch || [];
  if (!batch.length) { host.innerHTML = ''; return; }

  const opTypes = [
    { id: 'expense', label: 'Витрата' },
    { id: 'income', label: 'Виручка' },
    { id: 'new_debt', label: 'В борг' },
    { id: 'debt_payment', label: 'Борг' },
    { id: 'staff_advance', label: 'Аванс' },
    { id: 'refund', label: 'Повернення' },
    { id: 'owner_draw', label: 'Собі' },
    { id: 'owner_deposit', label: 'Вніс у касу' },
    { id: 'collection', label: 'Інкасація' },
    { id: 'payout', label: 'Виплата' },
    { id: 'tips_payout', label: 'Чайові' }
  ];

  const openDebtSuppliers = getSuppliers().filter(s => supDebt(s) > 0);
  const keepCount = batch.filter(x => x.keep).length;

  host.innerHTML = `
    <div style="display:flex; flex-direction:column; gap:8px;">
      ${batch.map((p, idx) => {
        const count = p.type === 'cash_count' || p.type === 'opening_count';
        const fix = !p.amount && !count;
        return `
        <div class="batch-card ${fix || p.check ? 'needs-fix' : ''}">
          <div class="row-between">
            <label style="display:flex; align-items:center; gap:7px; font-weight:700; font-size:13px;">
              <input type="checkbox" ${p.keep ? 'checked' : ''} onchange="ui.voiceBatch[${idx}].keep=this.checked; renderVoicePreviewOnly();" />
              <span>${esc(p.note || p.rawText)}</span>
            </label>
            ${fix || p.check ? '<span class="badge badge-amber">Перевір</span>' : `<span class="badge badge-neutral">${p.yesterday ? 'Вчора' : 'Сьогодні'}</span>`}
          </div>
          ${count ? '' : `<div class="filter-row">
            ${opTypes.map(t => `<button class="chip ${p.type === t.id ? 'active' : ''}" style="font-size:10.5px; padding:4px 8px;" onclick="switchParsedType(${idx}, '${t.id}')">${t.label}</button>`).join('')}
          </div>`}
          <div style="display:grid; grid-template-columns: 1fr 1.2fr; gap:8px;">
            <div>
              <span class="label-xxs">Сума (${cur()})</span>
              <input class="input-field tabular" inputmode="decimal" style="margin-top:3px; font-weight:700;" value="${majorValue(p.amount)}" placeholder="0" oninput="ui.voiceBatch[${idx}].amount=Ledger.toMinor(this.value)||0; ui.voiceBatch[${idx}].unitPrice=null;" />
            </div>
            ${count || p.type === 'new_debt' ? '<div></div>' : `<div>
              <span class="label-xxs">Канал оплати</span>
              <select class="select-field" style="margin-top:3px;" onchange="ui.voiceBatch[${idx}].channel=this.value;">
                ${Object.entries(CHANNELS).map(([k, v]) => `<option value="${k}" ${p.channel === k ? 'selected' : ''}>${v.label}</option>`).join('')}
              </select>
            </div>`}
          </div>
          ${count ? `<div class="label-xxs">${p.type === 'cash_count' ? 'Після збереження відкриється звірка з цією сумою' : 'Звіримо з ранковим розміном'}</div>` : `
          <div class="row-between label-xxs">
            <span>${esc(p.unitPrice ? `${p.qty} ${p.unit} • ${fmt(p.unitPrice)}/${p.unit}` : p.category + (p.counterpartyName ? ' • ' + p.counterpartyName : ''))}</span>
            ${['expense', 'staff_advance', 'debt_payment'].includes(p.type) ? `<label style="display:flex; align-items:center; gap:5px; cursor:pointer;">
              <input type="checkbox" ${p.funding === 'personal' ? 'checked' : ''} onchange="ui.voiceBatch[${idx}].funding=this.checked?'personal':'business';" />
              З особистих
            </label>` : ''}
          </div>`}
          ${p.type === 'debt_payment' ? `
            <div style="display:flex; flex-wrap:wrap; gap:5px;">
              ${openDebtSuppliers.length ? openDebtSuppliers.map(s => `<button class="chip ${p.counterpartyId === s.id ? 'active' : ''}" style="font-size:10.5px; padding:4px 8px;" onclick="pickSupplierForVoice(${idx}, '${s.id}')">${esc(s.name)} (${fmt(supDebt(s))})</button>`).join('') : '<span class="label-xxs">Відкритих боргів немає</span>'}
            </div>
          ` : ''}
        </div>`;
      }).join('')}

      <button class="btn btn-accent" onclick="commitVoiceBatch()" ${keepCount === 0 ? 'disabled' : ''}>
        ${keepCount > 1 ? `Зберегти всі (${keepCount})` : 'Підтвердити та зберегти'}
      </button>
    </div>
  `;
}

// --- ФОТО НАКЛАДНОЇ: /api/ocr (Gemini Vision) + fallback на демо-скан ---
function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result.split(',')[1]);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

async function handleInvoicePhoto(e) {
  const file = e.target.files && e.target.files[0];
  if (!file) return;
  ui.invoicePhotoUrl = URL.createObjectURL(file);
  ui.invoiceLoading = true;
  ui.invoiceScan = null;
  renderSheet();
  const doc = await storePhoto(file);
  let data = null;
  try { data = await callOcr(file, 'invoice'); } catch (err) { data = null; }
  ui.invoiceLoading = false;
  ui.invoiceScan = blankInvoice();
  ui.invoiceScan.doc = doc;
  if (data) {
    const lines = (Array.isArray(data.lines) ? data.lines : []).slice(0, 60).map(l => ({
      name: String(l.name || 'Позиція'), qty: Number(l.qty) > 0 ? Number(l.qty) : 1, price: Math.max(0, Math.round(Number(l.price) * 100) || 0)
    }));
    const linesSum = lines.reduce((a, l) => a + Math.round(l.qty * l.price), 0);
    const printed = Math.max(0, Math.round(Number(data.printedTotal) * 100) || 0);
    const sup = data.supplier ? matchExplicitSupplier(String(data.supplier)) : null;
    Object.assign(ui.invoiceScan, {
      recognized: true, supplierId: sup ? sup.id : 'new_supplier', supplierName: String(data.supplier || ''), num: String(data.num || ''),
      lines, printedTotal: printed, total: printed || linesSum
    });
    toast('Перевірте суму й постачальника');
  } else {
    toast('Не вдалося розпізнати. Фото збережено, введіть суму вручну');
  }
  renderSheet();
}

function loadDemoInvoice() {
  ui.invoiceScan = {
    ...blankInvoice(), recognized: true, supplierId: (state.suppliers.find(s => s.name === 'Молоко Ферма') || {}).id || 'new_supplier',
    supplierName: 'Молоко Ферма', num: 'МФ-415', printedTotal: 512000, total: 512000,
    lines: [{ name: 'Молоко 3.2% (40 л)', qty: 40, price: 4800 }, { name: 'Вершки 33% (20 л)', qty: 20, price: 14500 }]
  };
  renderSheet();
}

function renderInvoiceScanEditor() {
  const sc = ui.invoiceScan;
  const calc = sc.lines.reduce((a, l) => a + Math.round(l.qty * l.price), 0);
  const diff = sc.total - calc;
  const seen = sc.doc && state.operations.some(o => o.document && o.document.sha256 && o.document.sha256 === sc.doc.sha256 && !Ledger.reversedBy(state, o.id));
  const inp = 'class="input-field tabular" inputmode="decimal"';
  return `
    <div class="card" style="padding:13px; display:flex; flex-direction:column; gap:10px;">
      ${seen ? '<div class="alert-strip"><span>Це фото вже є в обліку. Можливий дубль.</span></div>' : ''}
      <select class="select-field" onchange="ui.invoiceScan.supplierId=this.value; renderSheet();">
        <option value="new_supplier" ${sc.supplierId === 'new_supplier' ? 'selected' : ''}>+ Новий постачальник</option>
        ${getSuppliers().map(s => `<option value="${s.id}" ${sc.supplierId === s.id ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}
      </select>
      ${sc.supplierId === 'new_supplier' ? `<input class="input-field" placeholder="Назва постачальника" value="${esc(sc.supplierName)}" oninput="ui.invoiceScan.supplierName=this.value;" />` : ''}
      <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px;">
        <div><span class="label-xxs">Номер</span><input class="input-field" value="${esc(sc.num)}" oninput="ui.invoiceScan.num=this.value;" /></div>
        <div><span class="label-xxs">Сума на папері (${cur()})</span><input ${inp} style="font-weight:700;" value="${majorValue(sc.total)}" placeholder="0" oninput="ui.invoiceScan.total=Ledger.toMinor(this.value)||0; updateInvoiceTotals();" /></div>
      </div>
      ${sc.lines.length ? `
        <div id="inv-diff" class="badge ${diff ? 'badge-amber' : 'badge-emerald'}">${invoiceDiffText(diff, calc)}</div>
        <div style="display:flex; flex-direction:column; gap:6px;">
          ${sc.lines.map((l, i) => `
            <div style="display:grid; grid-template-columns: 1.5fr 54px 72px; gap:6px; align-items:center;">
              <span style="font-size:12px;">${esc(l.name)}</span>
              <input ${inp} style="padding:5px 6px; font-size:12px;" value="${l.qty}" oninput="ui.invoiceScan.lines[${i}].qty=parseFloat(this.value.replace(',','.'))||0; updateInvoiceTotals();" />
              <input ${inp} style="padding:5px 6px; font-size:12px;" value="${majorValue(l.price)}" oninput="ui.invoiceScan.lines[${i}].price=Ledger.toMinor(this.value)||0; updateInvoiceTotals();" />
            </div>`).join('')}
        </div>` : ''}
      <div class="seg-control" style="grid-template-columns:repeat(3,1fr);">
        ${[['debt', 'В борг'], ['cash', 'Готівкою'], ['split', 'Частинами']].map(([k, l]) => `<button class="seg-btn ${sc.payMode === k ? 'active' : ''}" onclick="ui.invoiceScan.payMode='${k}'; renderSheet();">${l}</button>`).join('')}
      </div>
      ${sc.payMode === 'split' ? `
        <div style="display:grid; grid-template-columns:1fr 1fr 1fr; gap:6px;">
          ${[['cash', 'З каси'], ['bank', 'З рахунку'], ['owner', 'З особистих']].map(([k, l]) => `<div><span class="label-xxs">${l}</span><input ${inp} value="${majorValue(sc.split[k])}" placeholder="0" oninput="ui.invoiceScan.split.${k}=Ledger.toMinor(this.value)||0; updateInvoiceTotals();" /></div>`).join('')}
        </div>
        <div id="inv-rest" class="label-xxs">${invoiceRestText(sc)}</div>` : ''}
      <button id="inv-save" class="btn btn-accent" onclick="commitInvoiceScan()">Зберегти (${fmt(sc.total)})</button>
    </div>
  `;
}

function commitInvoiceScan() {
  const sc = ui.invoiceScan;
  if (!sc) return;
  if (!(sc.total > 0)) { toast('Введіть суму накладної'); return; }
  const vId = activeVenueId();
  const paid = sc.payMode === 'cash' ? { cash: sc.total, bank: 0, owner: 0 } : (sc.payMode === 'split' ? sc.split : { cash: 0, bank: 0, owner: 0 });
  const rest = sc.total - paid.cash - paid.bank - paid.owner;
  if (rest < 0) { toast('Оплачено більше, ніж сума накладної'); return; }
  let sup = state.suppliers.find(s => s.id === sc.supplierId);
  if (!sup && !sc.supplierName.trim()) { toast('Вкажіть постачальника'); return; }
  const dup = sup && sc.num.trim() && state.operations.some(o => o.counterparty_id === sup.id && o.document && o.document.number === sc.num.trim() && o.kind === 'expense' && !Ledger.reversedBy(state, o.id));
  if (dup && !confirm(`Накладна ${sc.num} від «${sup.name}» вже є. Зберегти ще одну?`)) return;
  const ok = mutate(() => {
    if (!sup) sup = addSupplier(vId, sc.supplierName.trim());
    Ledger.post(state, {
      venue_id: vId, kind: 'expense', tag: rest ? 'new_debt' : 'expense', pnl_minor: -sc.total,
      legs: [{ account: 'cash', minor: -paid.cash }, { account: 'bank', minor: -paid.bank }, { account: 'owner', minor: -paid.owner }, { account: 'supplier:' + sup.id, minor: -rest }],
      counterparty_id: sup.id, counterparty: sup.name, category: 'Накладна', note: `${sup.name}${sc.num.trim() ? ' • ' + sc.num.trim() : ''}`,
      document: { id: Ledger.uuid(), sha256: sc.doc ? sc.doc.sha256 : null, number: sc.num.trim() || null, currency: state.base_currency, total_minor: sc.total, due_date: null },
      source: { type: sc.doc ? 'photo' : 'manual', external_id: null, confirmed_by_user: true }
    });
  });
  if (!ok) return;
  ui.invoiceScan = null;
  ui.invoicePhotoUrl = null;
  closeSheet(); render();
  toast(`Накладну (${fmt(sc.total)}) збережено ✓`);
}

// --- Z-ЗВІТ + ЗАХИСТ ВІД ДУБЛЯ ---
async function handleZPhoto(e) {
  const file = e.target.files && e.target.files[0];
  if (!file) return;
  ui.zPhotoUrl = URL.createObjectURL(file);
  ui.zLoading = true;
  ui.zScan = null;
  renderSheet();
  const doc = await storePhoto(file);
  let d = null;
  try { d = await callOcr(file, 'zreport'); } catch (err) { d = null; }
  ui.zLoading = false;
  ui.zScan = { ...blankZ(), doc };
  if (d) {
    const n = (x) => Math.max(0, Math.round(Number(x) * 100) || 0);
    Object.assign(ui.zScan, { number: String(d.number || ''), cash: n(d.cash), card: n(d.card), tips: n(d.tips) });
    toast('Перевірте цифри перед збереженням');
  } else toast('Не вдалося розпізнати. Фото збережено, введіть цифри');
  renderSheet();
}

function loadDemoZReport() {
  ui.zScan = { ...blankZ(), number: '1042', cash: 980000, card: 1420000, tips: 46000 };
  renderSheet();
}

function renderZScanPreview() {
  const z = ui.zScan;
  const date = Ledger.currentDate(state, z.venueId);
  const day = Ledger.totals(state, { venueId: z.venueId, from: date, to: date });
  const field = (k, l) => `<div><span class="label-xxs">${l}</span><input class="input-field tabular" inputmode="decimal" style="font-weight:700;" value="${majorValue(z[k])}" placeholder="0" oninput="ui.zScan.${k}=Ledger.toMinor(this.value)||0; updateZTotal();" /></div>`;
  return `
    <div class="card" style="padding:13px; display:flex; flex-direction:column; gap:10px;">
      <div class="row-between">
        <strong style="font-size:13.5px;">Z-звіт • ${esc(state.venues[z.venueId].name)}</strong>
        <span class="badge badge-neutral">${dayLabel(date, z.venueId)}</span>
      </div>
      ${day.revenue > 0 ? `<div class="label-xs" style="color:var(--accent);">Сьогодні вже записано виручку ${fmt(day.revenue)}. Z-звіт додасть ще.</div>` : ''}
      <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px;">
        ${field('cash', 'Готівка')}${field('card', 'Термінал')}${field('tips', 'З них чайові')}
        <div><span class="label-xxs">Номер звіту</span><input class="input-field" value="${esc(z.number)}" oninput="ui.zScan.number=this.value;" /></div>
      </div>
      <label class="row-between label-xs" style="cursor:pointer;"><span>Чайові вже видали з каси</span><input type="checkbox" ${z.tipsPaid ? 'checked' : ''} onchange="ui.zScan.tipsPaid=this.checked;" /></label>
      <button id="z-save" class="btn btn-emerald" onclick="commitZReport()">Зарахувати виручку (${fmt(z.cash + z.card - z.tips)})</button>
    </div>
  `;
}

function commitZReport() {
  const z = ui.zScan;
  if (!z) return;
  const total = z.cash + z.card, sales = total - z.tips;
  if (!(sales > 0)) { toast('Перевірте суми Z-звіту'); return; }
  const ext = z.number.trim() ? 'z:' + z.number.trim() : null;
  if (ext && Ledger.activeExternal(state, z.venueId, ext)) { toast(`Z-звіт № ${z.number.trim()} уже зараховано`); return; }
  const ok = mutate(() => {
    const base = { venue_id: z.venueId, counterparty: 'Каса', source: { type: z.doc ? 'photo' : 'manual', external_id: ext, confirmed_by_user: true } };
    Ledger.post(state, {
      ...base, kind: 'income', tag: 'income', pnl_minor: sales, category: 'Виручка Z-звіт', note: `Z-звіт${z.number.trim() ? ' № ' + z.number.trim() : ''}`,
      legs: [{ account: 'cash', minor: z.cash }, { account: 'card_pending', minor: z.card }, { account: 'tips', minor: -z.tips }],
      document: { id: Ledger.uuid(), sha256: z.doc ? z.doc.sha256 : null, number: z.number.trim() || null, currency: state.base_currency, total_minor: total, due_date: null }
    });
    if (z.tips && z.tipsPaid) Ledger.post(state, { ...Ledger.entry('tips_payout', z.tips), venue_id: z.venueId, tag: 'tips_payout', category: 'Чайові персоналу', note: 'Чайові видано з каси' });
  });
  if (!ok) return;
  ui.zScan = null;
  ui.zPhotoUrl = null;
  closeSheet(); render();
  toast('Z-звіт зараховано ✓');
}

// =========================================================================
// 7. МОДАЛКИ: ДЕТАЛІ ОПЕРАЦІЇ, ЗВІРКА КАСИ, ДОДАТИ ЗАКЛАД, FIFO, QR, ПУЛЬС
// =========================================================================
function openModal(html) {
  document.getElementById('modal-card').innerHTML = html;
  document.getElementById('modal-overlay').classList.add('open');
}
function closeModal() { document.getElementById('modal-overlay').classList.remove('open'); }

function openTxModal(opId) {
  const op = state.operations.find(t => t.id === opId);
  if (!op) return;
  const amount = opAmount(op);
  const rev = Ledger.reversedBy(state, op.id);
  const locked = op.kind === 'adjustment' || op.tag === 'opening' || !!rev;
  const closed = !!Ledger.coveringShift(state, op);
  const editable = !locked && SIMPLE_TAGS.includes(op.tag) && op.legs.length === (op.pnl_minor ? 1 : 2);
  const names = { cash: 'Каса', bank: 'Рахунок', card_pending: 'Термінал, очікуємо', delivery_pending: 'Доставка, очікуємо', owner: 'Власник', safe: 'Сейф', tips: 'Чайові', unclassified: 'Уточнити', opening_balance: 'Старт' };
  openModal(`
    ${modalHead('Деталі операції')}
    <div style="padding:16px; overflow-y:auto; display:flex; flex-direction:column; gap:12px;">
      <div class="row-between">
        <div>
          <div style="font-size:15px; font-weight:700;">${esc(op.note || op.counterparty)}</div>
          <div class="label-xxs">${esc(op.category)} • ${dayLabel(op.business_date, op.venue_id)}, ${opTime(op)}</div>
        </div>
        <strong class="tabular" style="font-size:18px; color:${amount > 0 && op.pnl_minor ? 'var(--emerald)' : 'var(--text-main)'}">${amount > 0 ? '+' : ''}${fmt(amount)}</strong>
      </div>
      <div style="background:var(--bg-subtle); border-radius:12px; padding:8px 12px;">
        ${op.legs.map(l => `<div class="row-between label-xs"><span>${l.account.startsWith('supplier:') ? 'Борг постачальнику' : names[l.account]}</span><span class="tabular">${l.minor > 0 ? '+' : ''}${fmt(l.minor)}</span></div>`).join('')}
      </div>
      ${rev ? `<div class="label-xs">Скасовано. Причина: ${esc(rev.correction_reason)}</div>` : ''}
      ${op.document && op.document.sha256 ? `<button class="btn btn-subtle btn-sm" onclick="showPhoto('${op.document.sha256}')">Показати фото</button><div id="photo-host"></div>` : ''}
      ${editable ? `
        <div><span class="label-xxs">Сума (${cur()})</span><input id="edit-tx-sum" class="input-field tabular" inputmode="decimal" style="margin-top:3px;" value="${majorValue(Math.abs(amount))}" /></div>
        <div><span class="label-xxs">Примітка</span><input id="edit-tx-comment" class="input-field" style="margin-top:3px;" value="${esc(op.note)}" /></div>
        ${['expense', 'income', 'refund', 'staff_advance'].includes(op.tag) ? `
          <div><span class="label-xxs">Канал оплати</span><select id="edit-tx-channel" class="select-field" style="margin-top:3px;">
            ${Object.entries(CHANNELS).map(([k, v]) => `<option value="${k}" ${opChannel(op) === k ? 'selected' : ''}>${v.label}</option>`).join('')}
          </select></div>` : ''}
        ${['expense', 'staff_advance'].includes(op.tag) ? `
          <label class="row-between label-xs" style="background:var(--bg-subtle); padding:9px 12px; border-radius:11px; cursor:pointer;">
            <span>Оплачено з особистих грошей</span><input id="edit-tx-personal" type="checkbox" ${op.legs[0].account === 'owner' ? 'checked' : ''} />
          </label>` : ''}` : ''}
      ${locked ? '' : `
        <div><span class="label-xxs">Причина ${closed ? '(зміна закрита, обов’язково)' : '(необов’язково)'}</span><input id="edit-tx-reason" class="input-field" style="margin-top:3px;" placeholder="Наприклад: помилка в сумі" /></div>
        <div style="display:grid; grid-template-columns:${editable ? '1fr 1fr' : '1fr'}; gap:8px;">
          <button class="btn btn-danger-soft" onclick="deleteTransaction('${op.id}')">Скасувати операцію</button>
          ${editable ? `<button class="btn btn-primary" onclick="updateTransaction('${op.id}')">Зберегти</button>` : ''}
        </div>`}
    </div>
  `);
}

function updateTransaction(opId) {
  const op = state.operations.find(t => t.id === opId);
  const val = (id) => document.getElementById(id);
  const minor = Ledger.toMinor(val('edit-tx-sum').value);
  if (!op || !(minor > 0)) { toast('Перевірте суму'); return; }
  const channel = val('edit-tx-channel') ? val('edit-tx-channel').value : 'cash';
  const personal = !!(val('edit-tx-personal') && val('edit-tx-personal').checked);
  const reason = val('edit-tx-reason').value;
  const ok = mutate(() => Ledger.replace(state, opId, {
    ...Ledger.entry(op.tag, minor, channel, personal ? 'personal' : 'business'), tag: op.tag, scope: op.scope,
    counterparty_id: op.counterparty_id, counterparty: op.counterparty, category: op.category, note: val('edit-tx-comment').value.trim(),
    document: op.document, source: op.source
  }, reason));
  if (!ok) return;
  closeModal(); render();
  toast('Виправлено. Стару версію збережено в історії ✓');
}

function deleteTransaction(opId) {
  const reason = document.getElementById('edit-tx-reason').value;
  if (!mutate(() => Ledger.reverse(state, opId, reason))) return;
  closeModal(); render();
  toast('Операцію скасовано, запис лишився в історії ✓');
}

function openReconcileModal(prefill = null) {
  const vId = activeVenueId();
  const sh = Ledger.openShiftOf(state, vId);
  const starting = !sh || !sh.opening_confirmed;
  ui.count = { venueId: vId, actual: prefill, collected: 0 };
  const hint = starting ? 'Перерахуйте готівку, з якої починаєте день. Далі касу рахуватиме waard.'
    : (Ledger.isStale(state, vId) ? `Зміну за ${dayLabel(sh.business_date, vId)} не закрито. Перерахуйте касу зараз: звіримо всі дні разом.` : 'Спершу перерахуйте гроші в шухляді. Очікувану суму покажемо після цього.');
  openModal(`
    ${modalHead(starting ? 'Початок дня' : 'Звірка каси')}
    <div style="padding:16px; display:flex; flex-direction:column; gap:10px;">
      <div class="label-xs">${esc(state.venues[vId].name)}. ${hint}</div>
      <div>
        <span class="label-xxs">Скільки готівки в касі, ${cur()}</span>
        <input id="rec-actual" class="input-field tabular" inputmode="decimal" placeholder="Введи перераховану суму" style="margin-top:3px; font-weight:700;" value="${prefill === null ? '' : majorValue(prefill, true)}" />
      </div>
      <button class="btn btn-primary" onclick="${starting ? 'startDay()' : 'calcReconcile()'}">${starting ? 'Почати день' : 'Звірити'}</button>
    </div>
  `);
}

function calcReconcile() {
  const actual = Ledger.toMinor(document.getElementById('rec-actual').value);
  if (!(actual >= 0)) { toast('Введіть перераховану суму'); return; }
  const vId = ui.count.venueId;
  ui.count.actual = actual;
  const expected = Ledger.balance(state, 'cash', vId);
  const diff = actual - expected;
  const w = calcWallet(vId);
  openModal(`
    ${modalHead('Звірка каси')}
    <div style="padding:16px; display:flex; flex-direction:column; gap:10px;">
      <div style="background:var(--bg-subtle); padding:10px 12px; border-radius:12px;">
        <div class="row-between label-xs"><span>Має бути</span><strong id="rec-expected" class="tabular">${fmt(expected)}</strong></div>
        <div class="row-between label-xs"><span>Порахували</span><strong class="tabular">${fmt(actual)}</strong></div>
      </div>
      <strong id="rec-diff-box" style="font-size:18px; color:${diff === 0 ? 'var(--emerald)' : (diff < 0 ? 'var(--danger)' : 'var(--accent)')};">${diff === 0 ? 'Сходиться ✓' : `${diff < 0 ? 'Бракує' : 'Зайві'} ${fmt(Math.abs(diff))}`}</strong>
      ${w.unknownCount ? `<div class="label-xs" style="color:var(--accent);">${w.unknownCount} операцій без каналу оплати. Можливо, різниця в них.</div>` : ''}
      <div>
        <span class="label-xxs">Забираєте з каси зараз (інкасація), ${cur()}</span>
        <input id="rec-incas" class="input-field tabular" inputmode="decimal" placeholder="0" style="margin-top:3px;" />
      </div>
      <button class="btn btn-primary" onclick="saveReconcile()">Закрити зміну</button>
      <button class="btn btn-subtle" onclick="openReconcileModal(ui.count.actual)">Перерахувати ще раз</button>
    </div>
  `);
}

function saveReconcile() {
  const raw = document.getElementById('rec-incas').value.trim();
  const collected = raw ? Ledger.toMinor(raw) : 0;
  let sh = null;
  if (!mutate(() => { sh = Ledger.closeShift(state, ui.count.venueId, ui.count.actual, collected); })) return;
  closeModal(); render();
  toast(sh.difference_minor === 0 ? 'Каса сходиться, зміну закрито ✓' : `Зміну закрито. Різниця ${fmt(sh.difference_minor)}`);
}

function openAddVenueModal(editId = null) {
  const v = editId ? state.venues[editId] : null;
  openModal(`
    ${modalHead(v ? 'Заклад' : 'Новий заклад')}
    <div style="padding:16px; display:flex; flex-direction:column; gap:10px;">
      <div><span class="label-xxs">Назва точки</span><input id="new-venue-name" class="input-field" placeholder="Наприклад: Пекарня • Поділ" style="margin-top:3px;" value="${v ? esc(v.name) : ''}" /></div>
      ${state.operations.length === 0 ? `<div><span class="label-xxs">Валюта обліку (після першого запису не змінюється)</span><select id="new-venue-cur" class="select-field" style="margin-top:3px;">${Object.keys(CURRENCIES).map(c => `<option ${state.base_currency === c ? 'selected' : ''}>${c}</option>`).join('')}</select></div>` : ''}
      <button class="btn btn-primary" onclick="addVenue(${v ? `'${v.id}'` : ''})">${v ? 'Зберегти' : 'Додати заклад'}</button>
    </div>
  `);
}

function addVenue(editId = null) {
  const name = document.getElementById('new-venue-name').value.trim();
  const curSel = document.getElementById('new-venue-cur');
  if (!name) { toast('Введіть назву'); return; }
  const ok = mutate(() => {
    if (curSel && state.operations.length === 0) state.base_currency = curSel.value;
    if (editId) state.venues[editId].name = name;
    else {
      const id = 'v_' + Ledger.uuid();
      state.venues[id] = { id, name, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC' };
      state.venue = id;
    }
  });
  if (!ok) return;
  closeModal(); render();
  toast(`«${name}» збережено ✓`);
}

let fifoModalState = { supId: null, amount: 0, method: 'cash' };
function openSupplierModal(supId) {
  const sup = state.suppliers.find(s => s.id === supId);
  if (!sup) return;
  fifoModalState = { supId, amount: supDebt(sup), method: 'cash' };
  renderSupplierModal();
}

function renderSupplierModal() {
  const sup = state.suppliers.find(s => s.id === fifoModalState.supId);
  if (!sup) return;
  const rem = supDebt(sup);
  openModal(`
    ${modalHead(`${esc(sup.name)}<div class="label-xxs">Борг: <strong class="tabular">${fmt(rem)}</strong></div>`)}
    <div style="padding:14px 16px; overflow-y:auto; display:flex; flex-direction:column; gap:12px;">
      <div id="fifo-list" style="display:flex; flex-direction:column; gap:8px;">${renderFifoList()}</div>
      ${rem > 0 ? `
        <div class="card" style="padding:12px; display:flex; flex-direction:column; gap:9px;">
          <strong style="font-size:13px;">Оплата: спершу найстаріші</strong>
          <input class="input-field tabular" inputmode="decimal" value="${majorValue(fifoModalState.amount)}" oninput="fifoModalState.amount=Ledger.toMinor(this.value)||0; updateFifo();" />
          <div class="seg-control">
            <button class="seg-btn ${fifoModalState.method === 'cash' ? 'active' : ''}" onclick="fifoModalState.method='cash'; renderSupplierModal();">З живої каси</button>
            <button class="seg-btn ${fifoModalState.method === 'card' ? 'active' : ''}" onclick="fifoModalState.method='card'; renderSupplierModal();">З рахунку</button>
          </div>
          <button id="fifo-pay" class="btn btn-accent" onclick="executeFifoPayment('${sup.id}', fifoModalState.amount, fifoModalState.method);">Оплатити ${fmt(Math.min(rem, fifoModalState.amount))}</button>
        </div>` : ''}
    </div>
  `);
}

function openQrModal(staffId) {
  const st = state.staff.find(s => s.id === staffId);
  if (!st) return;
  const isClosing = staffOn(st);
  openModal(`
    <div style="padding:14px 16px; border-bottom:1px solid var(--border);" class="row-between">
      <strong>Відмітка зміни</strong>
      <button onclick="closeModal()" style="background:none; border:none; color:var(--text-muted); font-size:18px; cursor:pointer;">✕</button>
    </div>
    <div style="padding:20px 16px; display:flex; flex-direction:column; align-items:center; gap:14px; text-align:center;">
      <div><div style="font-size:15px; font-weight:700;">${esc(st.name)} • ${esc(st.role)}</div></div>
      <button class="btn ${isClosing ? 'btn-primary' : 'btn-emerald'}" onclick="toggleStaffCheckIn('${st.id}')">
        ${isClosing ? 'Підтвердити Чек-аут ✓' : 'Підтвердити Чек-ін ✓'}
      </button>
    </div>
  `);
}

function toggleStaffCheckIn(staffId) {
  const st = state.staff.find(s => s.id === staffId);
  if (!st) return;
  const on = staffOn(st);
  const ok = mutate(() => {
    if (on) st.checkOut = new Date().toISOString();
    else { st.checkIn = new Date().toISOString(); st.checkOut = null; }
  });
  if (!ok) return;
  closeModal(); render();
  toast(on ? `${st.name}: зміну закрито ✓` : `${st.name}: на зміні ✓`);
}

function openAdvanceModal(staffId) {
  const st = state.staff.find(s => s.id === staffId);
  if (!st) return;
  openModal(`
    <div style="padding:14px 16px; border-bottom:1px solid var(--border);" class="row-between">
      <strong>Видати аванс</strong>
      <button onclick="closeModal()" style="background:none; border:none; color:var(--text-muted); font-size:18px; cursor:pointer;">✕</button>
    </div>
    <div style="padding:16px; display:flex; flex-direction:column; gap:12px;">
      <div class="label-xs">${esc(st.name)} (${esc(st.role)})</div>
      <input id="adv-amount" class="input-field tabular" inputmode="decimal" placeholder="Сума, ${cur()}" />
      <label class="row-between label-xs" style="background:var(--bg-subtle); padding:9px 12px; border-radius:11px; cursor:pointer;">
        <span>Видати з особистих грошей (не з каси)</span>
        <input id="adv-personal" type="checkbox" />
      </label>
      <button class="btn btn-accent" onclick="submitAdvance('${st.id}')">Видати аванс</button>
    </div>
  `);
}

function submitAdvance(staffId) {
  const st = state.staff.find(s => s.id === staffId);
  const sum = Ledger.toMinor(document.getElementById('adv-amount').value);
  const personal = document.getElementById('adv-personal').checked;
  if (!st || !(sum > 0)) { toast('Введіть суму'); return; }
  const ok = mutate(() => Ledger.post(state, {
    ...Ledger.entry('staff_advance', sum, 'cash', personal ? 'personal' : 'business'), tag: 'staff_advance', venue_id: st.venueId,
    counterparty_id: st.id, counterparty: st.name, category: 'Аванс персоналу', note: `Аванс: ${st.name}`
  }));
  if (!ok) return;
  closeModal(); render();
  toast(`Аванс ${fmt(sum)} видано (${st.name}) ✓`);
}

function openPostShiftModal() {
  openModal(`
    <div style="padding:14px 16px; border-bottom:1px solid var(--border);" class="row-between">
      <strong>Термінова заміна</strong>
      <button onclick="closeModal()" style="background:none; border:none; color:var(--text-muted); font-size:18px; cursor:pointer;">✕</button>
    </div>
    <div style="padding:16px; display:flex; flex-direction:column; gap:10px;">
      <input id="rep-role" class="input-field" placeholder="Роль: бариста, майстер..." />
      <input id="rep-time" class="input-field" placeholder="Коли: завтра, 09:00–17:00" />
      <input id="rep-rate" class="input-field tabular" inputmode="decimal" placeholder="Ставка, ${cur()}" />
      <button class="btn btn-accent" onclick="submitPostShift()">Записати запит</button>
    </div>
  `);
}

function submitPostShift() {
  const v = (id) => document.getElementById(id).value.trim();
  const rate = Ledger.toMinor(v('rep-rate'));
  if (!v('rep-role') || !v('rep-time')) { toast('Заповніть роль і час'); return; }
  if (!mutate(() => state.openReplacements.unshift({ id: Ledger.uuid(), venueId: activeVenueId(), role: v('rep-role'), time: v('rep-time'), rate: rate > 0 ? rate : 0, acceptedBy: null }))) return;
  closeModal(); render();
  toast('Запит записано на цьому телефоні. Команді він не надсилається');
}

function markReplacementFound(repId) {
  const r = state.openReplacements.find(x => x.id === repId);
  const name = r && prompt('Хто вийде на заміну?');
  if (!name || !mutate(() => { r.acceptedBy = name.trim(); })) return;
  render();
}



function toggleModule(key) {
  if (!mutate(() => {
    state.modules[key] = !state.modules[key];
    if (key === 'shifts' && !state.modules.shifts && state.tab === 'shifts') state.tab = 'kasa';
  })) return;
  render();
}

function downloadExport(format) {
  const day = Ledger.currentDate(state, activeVenueId());
  if (format === 'csv') {
    const cell = (x) => {
      let s = String(x ?? '');
      if (/^[=+@\t\r]/.test(s) || (/^-/.test(s) && !/^-\d+(\.\d+)?$/.test(s))) s = "'" + s;
      return `"${s.replace(/"/g, '""')}"`;
    };
    const cols = ['cash', 'bank', 'card_pending', 'delivery_pending', 'owner', 'safe', 'tips', 'unclassified', 'opening_balance'];
    const head = ['id', 'business_date', 'time', 'venue', 'kind', 'type', 'counterparty', 'category', 'note', 'document_no', 'currency', 'result', ...cols, 'supplier_debt', 'corrects_id', 'reason'];
    const rows = state.operations.filter(o => state.venue === 'all' || o.venue_id === state.venue).map(o => {
      const leg = (f) => Ledger.toMajor(o.legs.reduce((a, l) => a + (f(l.account) ? l.minor : 0), 0));
      return [o.id, o.business_date, opTime(o), state.venues[o.venue_id].name, o.kind, o.tag, o.counterparty, o.category, o.note, o.document && o.document.number, o.base_currency, Ledger.toMajor(o.pnl_minor),
        ...cols.map(c => leg(a => a === c)), leg(a => a.startsWith('supplier:')), o.corrects_id, o.correction_reason];
    });
    saveFile(`waard_register_${day}.csv`, '\uFEFF' + [head, ...rows].map(r => r.map(cell).join(',')).join('\r\n'), 'text/csv;charset=utf-8');
  } else {
    if (!mutate(() => { state.last_backup_at = new Date().toISOString(); })) return;
    saveFile(`waard_backup_${day}.json`, JSON.stringify(state, null, 1), 'application/json');
    render();
  }
  toast('Файл збережено ✓');
}

function openPulseModal() {
  const vId = activeVenueId();
  const w = calcWallet(vId);
  const last = lastCloseToday(vId);
  const cell = (l, v, c = 'var(--text-main)') => `<div style="background:var(--bg-subtle); padding:10px; border-radius:12px;"><div class="label-xxs">${l}</div><strong class="tabular" style="font-size:15px; color:${c};">${v}</strong></div>`;
  openModal(`
    ${modalHead(`Вечірній пульс<div class="label-xxs">${esc(state.venues[vId].name)}</div>`)}
    <div style="padding:16px; overflow-y:auto; display:flex; flex-direction:column; gap:12px;">
      <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px;">
        ${cell('Виручка сьогодні', fmt(w.todayRev), 'var(--emerald)')}${cell('Витрати сьогодні', fmt(-w.todayOffPos))}
        ${cell('Доставка очікує', fmt(w.deliveryPending), 'var(--accent)')}${cell('Записів «Уточнити»', w.unknownCount, w.unknownCount ? 'var(--accent)' : 'var(--emerald)')}
      </div>
      ${last ? `<div class="label-xs">Остання зміна закрита о ${Ledger.localParts(new Date(last.closed_at), last.timezone).hm}. Різниця при перерахунку: <strong>${fmt(last.difference_minor)}</strong>${last.joint ? ' (спільна звірка за кілька днів)' : ''}</div>` : ''}
      <button class="btn btn-emerald" onclick="openReconcileModal()">${Ledger.openShiftOf(state, vId) ? 'Перерахувати касу і закрити' : 'Почати нову зміну'}</button>
    </div>
  `);
}


// =========================================================================
// 8. ТЕМА, НАВІГАЦІЯ ТА ГОЛОВНИЙ РЕНДЕР
// =========================================================================
function toggleTheme() {
  state.theme = state.theme === 'light' ? 'dark' : 'light';
  saveState();
  render();
}

function renderThemeIcon() {
  const btn = document.getElementById('theme-toggle');
  btn.innerHTML = state.theme === 'light'
    ? `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M20.354 15.354A9 9 0 018.646 3.646 9.003 9.003 0 0012 21a9.003 9.003 0 008.354-5.646z"/></svg>`
    : `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#F59E0B" stroke-width="2"><circle cx="12" cy="12" r="5"/><path stroke-linecap="round" d="M12 1v2m0 18v2M4.22 4.22l1.42 1.42m12.72 12.72l1.42 1.42M1 12h2m18 0h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42"/></svg>`;
}

function switchTab(t) { state.tab = t; saveState(); render(); }
function changeVenue(v) { state.venue = v; saveState(); render(); }

function renderNav() {
  const w = calcWallet();
  document.getElementById('app-nav').innerHTML = `
    <button class="nav-btn ${state.tab === 'kasa' ? 'active' : ''}" onclick="switchTab('kasa')">
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path stroke-linecap="round" stroke-linejoin="round" d="M21 12V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2h14a2 2 0 002-2v-5zm-4 0a1.5 1.5 0 100 3h4v-3h-4z"/></svg>
      <span>Каса</span>
    </button>
    <button class="nav-btn ${state.tab === 'debts' ? 'active' : ''}" onclick="switchTab('debts')">
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path stroke-linecap="round" stroke-linejoin="round" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"/></svg>
      <span>Борги</span>
      ${w.overdueDebt > 0 ? '<span class="nav-dot"></span>' : ''}
    </button>
    <div class="fab-wrap">
      <button class="fab-btn" onclick="openSheet('voice')" aria-label="Голос або скан">
        <span class="fab-dot"></span>
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path stroke-linecap="round" stroke-linejoin="round" d="M12 1a3 3 0 00-3 3v8a3 3 0 006 0V4a3 3 0 00-3-3z"/>
          <path stroke-linecap="round" stroke-linejoin="round" d="M19 10v2a7 7 0 01-14 0v-2M12 19v4m-4 0h8"/>
        </svg>
      </button>
    </div>
    ${state.modules.shifts ? `
      <button class="nav-btn ${state.tab === 'shifts' ? 'active' : ''}" onclick="switchTab('shifts')">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path stroke-linecap="round" stroke-linejoin="round" d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z"/></svg>
        <span>Зміни</span>
      </button>
    ` : ''}
    <button class="nav-btn ${state.tab === 'links' ? 'active' : ''}" onclick="switchTab('links')">
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path stroke-linecap="round" stroke-linejoin="round" d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1"/></svg>
      <span>Зв’язки</span>
    </button>
  `;
}

function render() {
  document.documentElement.setAttribute('data-theme', state.theme);
  document.getElementById('meta-theme-color').setAttribute('content', state.theme === 'light' ? '#F8F9FA' : '#141619');
  syncVenueDropdown();
  renderThemeIcon();

  document.getElementById('pulse-dot').style.display = Ledger.openShiftOf(state, activeVenueId()) ? 'block' : 'none';
  renderNav();

  const main = document.getElementById('main-content');
  const view = { kasa: viewKasa, debts: viewDebts, shifts: viewShifts }[state.tab] || viewLinks;
  main.innerHTML = statusStrips() + view();
}

// Друга вкладка записала дані: беремо їх, а не затираємо своїми.
window.addEventListener('storage', (e) => { if (e.key === storageKey() && e.newValue) { state = loadState(); render(); } });
// Після півночі або повернення в застосунок перераховуємо «Сьогодні».
document.addEventListener('visibilitychange', () => { if (!document.hidden) render(); });
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

initPwaManifestAndIcons();
initInstallBanner();
render();
