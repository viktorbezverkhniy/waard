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
      description: 'Живий гаманець поза касою, FIFO-борги та голосовий облік для HoReCa',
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
const STORAGE_KEY = 'waard_pwa_deploy_v1';

const CHANNELS = {
  cash: { label: 'Готівка', affectsCash: true },
  card: { label: 'Картка', affectsCash: false },
  delivery: { label: 'Доставка', affectsCash: false },
  transfer: { label: 'Переказ', affectsCash: false },
  unknown: { label: 'Уточнити', affectsCash: false }
};

function isoDaysAgo(n) {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return d.toISOString().slice(0, 10);
}

function createInitialState() {
  return {
    theme: 'light',
    tab: 'kasa',
    venue: 'center',
    txFilter: 'all',
    chartPeriod: 7,
    searchOpen: false,
    searchQuery: '',
    selectedChartDay: 6,

    dayClosed: { center: false, park: false },
    posLevels: { center: 1, park: 0 },
    importedExternalIds: ['poster_412_20261222', 'poster_198_20261222'],
    offlineQueue: [],

    modules: {
      shifts: true,
      priceControl: true
    },

    venues: {
      center: { id: 'center', name: 'Кав’ярня • Центр', cash: 18450, card: 32600 },
      park: { id: 'park', name: 'Бістро • Парк', cash: 24900, card: 41200 }
    },

    chartData: {
      center: [
        { day: 'Пн', in: 19200, out: 8400 },
        { day: 'Вт', in: 21500, out: 11200 },
        { day: 'Ср', in: 18900, out: 6500 },
        { day: 'Чт', in: 23400, out: 14100 },
        { day: 'Пт', in: 28900, out: 12800 },
        { day: 'Сб', in: 31200, out: 15600 },
        { day: 'Сьог', in: 24800, out: 5450 }
      ],
      park: [
        { day: 'Пн', in: 26400, out: 12100 },
        { day: 'Вт', in: 28100, out: 14500 },
        { day: 'Ср', in: 24700, out: 9800 },
        { day: 'Чт', in: 29500, out: 16200 },
        { day: 'Пт', in: 36800, out: 18900 },
        { day: 'Сб', in: 39400, out: 21100 },
        { day: 'Сьог', in: 31200, out: 4800 }
      ]
    },

    suppliers: [
      {
        id: 'sup-kava', venueId: 'center', name: 'Кава Оптом',
        aliases: ['кава', 'каво', 'зерно', 'арабік', 'еспресо'],
        priceAlert: '↑ Еспресо-зерно +10.2% (860 ₴/кг)',
        invoices: [
          { id: 'inv-k1', num: 'КО-884', date: '12 груд', due: 'Прострочено 3 дн', overdue: true, total: 2400, paid: 0 },
          { id: 'inv-k2', num: 'КО-901', date: '18 груд', due: 'До п’ятниці', overdue: false, total: 3100, paid: 0 }
        ]
      },
      {
        id: 'sup-moloko', venueId: 'center', name: 'Молоко Ферма',
        aliases: ['молок', 'вершк', 'ферм', 'сметан'],
        priceAlert: null,
        invoices: [
          { id: 'inv-m1', num: 'МФ-391', date: '16 груд', due: 'Завтра', overdue: false, total: 2950, paid: 0 },
          { id: 'inv-m2', num: 'МФ-402', date: '20 груд', due: 'В межах строку', overdue: false, total: 3400, paid: 0 }
        ]
      },
      {
        id: 'sup-myaso', venueId: 'park', name: 'М’ясо Трейд',
        aliases: ['мяс', 'курк', 'стейк', 'ялович', 'свинин'],
        priceAlert: '↑ Вирізка +8.5%',
        invoices: [
          { id: 'inv-mt1', num: 'МТ-114', date: '14 груд', due: 'Прострочено 2 дн', overdue: true, total: 6800, paid: 1000 },
          { id: 'inv-mt2', num: 'МТ-129', date: '19 груд', due: 'В межах строку', overdue: false, total: 5400, paid: 0 }
        ]
      },
      {
        id: 'sup-ovochi', venueId: 'park', name: 'Овочі Ринок',
        aliases: ['овоч', 'зелен', 'фрукт', 'базар', 'ринок', 'ринку'],
        priceAlert: null,
        invoices: [
          { id: 'inv-ov1', num: 'ОР-052', date: '21 груд', due: 'В межах строку', overdue: false, total: 2150, paid: 0 }
        ]
      }
    ],

    staff: [
      { id: 'st-olena', venueId: 'center', name: 'Олена', aliases: ['олен'], role: 'Старший бариста', status: 'on', checkIn: '08:02', accrued: 1450, advances: 0 },
      { id: 'st-maksym', venueId: 'center', name: 'Максим', aliases: ['максим', 'макс'], role: 'Бариста', status: 'expected', checkIn: 'Очікується о 15:00', accrued: 0, advances: 0 },
      { id: 'st-dmytro', venueId: 'center', name: 'Дмитро', aliases: ['дмитр', 'дім'], role: 'Кухар', status: 'on', checkIn: '08:15', accrued: 1650, advances: 500 },
      { id: 'st-iryna', venueId: 'park', name: 'Ірина', aliases: ['ірин', 'ір'], role: 'Шеф-кухар', status: 'on', checkIn: '08:00', accrued: 2100, advances: 0 }
    ],

    openReplacements: [
      { id: 'rep-1', venueId: 'center', role: 'Мийниця на вечір', time: 'Сьогодні, 18:00–22:00', rate: 1100, acceptedBy: null }
    ],

    transactions: [
      {
        id: 'tx-1', venueId: 'center', date: isoDaysAgo(0), dateGroup: 'Сьогодні', time: '19:40',
        type: 'income', amount: 24800, method: 'card', channel: 'card', funding: 'cash_drawer',
        counterparty: 'Виторг зміни #412', counterpartyId: 'pos_center',
        category: 'Виручка POS', source: 'pos_api', externalId: 'poster_412_20261222',
        comment: 'Автосинхронізація термінал + готівка'
      },
      {
        id: 'tx-del', venueId: 'center', date: isoDaysAgo(0), dateGroup: 'Сьогодні', time: '18:05',
        type: 'income', amount: 3800, method: 'card', channel: 'delivery', settlement: 'pending', funding: 'cash_drawer',
        counterparty: 'Glovo виплата', counterpartyId: 'glovo_center',
        category: 'Доставка', source: 'delivery', externalId: 'glovo_1805',
        comment: 'Glovo очікує зарахування на рахунок'
      },
      {
        id: 'tx-2', venueId: 'center', date: isoDaysAgo(0), dateGroup: 'Сьогодні', time: '14:15',
        type: 'expense', amount: -1450, method: 'cash', channel: 'cash', funding: 'cash_drawer',
        counterparty: 'Закупівля • Продукти', counterpartyId: 'cp_products',
        category: 'Продукти', source: 'voice', externalId: 'voice_1415_ua',
        comment: 'Лимони та сир на кухню'
      },
      {
        id: 'tx-3', venueId: 'center', date: isoDaysAgo(0), dateGroup: 'Сьогодні', time: '12:05',
        type: 'staff_advance', amount: -500, method: 'cash', channel: 'cash', funding: 'cash_drawer',
        counterparty: 'Дмитро (Кухар)', counterpartyId: 'st-dmytro',
        category: 'Аванс персоналу', source: 'shifts_module', externalId: 'shift_adv_1205',
        comment: 'Аванс із живої каси'
      },
      {
        id: 'tx-4', venueId: 'center', date: isoDaysAgo(1), dateGroup: 'Вчора', time: '18:20',
        type: 'expense', amount: -3500, method: 'cash', channel: 'cash', funding: 'cash_drawer',
        counterparty: 'Закупівля • Господарчі', counterpartyId: 'cp_household',
        category: 'Господарчі', source: 'invoice_photo', externalId: 'inv_ocr_8831',
        comment: 'Стакани та серветки #8831'
      },
      {
        id: 'tx-5', venueId: 'park', date: isoDaysAgo(0), dateGroup: 'Сьогодні', time: '19:30',
        type: 'income', amount: 31200, method: 'card', channel: 'card', funding: 'cash_drawer',
        counterparty: 'Виторг зміни #198', counterpartyId: 'pos_park',
        category: 'Виручка POS', source: 'pos_api', externalId: 'poster_198_20261222',
        comment: 'Зміна #198'
      },
      {
        id: 'tx-6', venueId: 'park', date: isoDaysAgo(0), dateGroup: 'Сьогодні', time: '11:10',
        type: 'debt_payment', amount: -1000, method: 'cash', channel: 'cash', funding: 'cash_drawer',
        counterparty: 'М’ясо Трейд', counterpartyId: 'sup-myaso',
        category: 'Погашення FIFO', source: 'voice', externalId: 'fifo_1110_mt',
        comment: 'Часткова оплата накладної МТ-114',
        fifoAllocations: [{ invoiceId: 'inv-mt1', num: 'МТ-114', amount: 1000 }]
      }
    ]
  };
}

let state = loadState();
function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (!parsed.offlineQueue) parsed.offlineQueue = [];
      if (!parsed.chartPeriod) parsed.chartPeriod = 7;
      if (Array.isArray(parsed.transactions)) {
        parsed.transactions.forEach(tx => {
          if (!tx.channel) tx.channel = tx.method || 'cash';
          if (!tx.funding) tx.funding = 'cash_drawer';
          if (!tx.date) tx.date = tx.dateGroup === 'Вчора' ? isoDaysAgo(1) : isoDaysAgo(0);
        });
      }
      return parsed;
    }
  } catch (e) {}
  return createInitialState();
}
function saveState() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (e) {}
}
function resetDemo() {
  localStorage.removeItem(STORAGE_KEY);
  state = createInitialState();
  render();
  toast('Демо-дані скинуто до початкового стану ✓');
}

const ui = {
  sheetTab: 'voice',
  voiceListening: false,
  voiceFallbackHint: '',
  voiceText: '',
  voiceParsed: null,
  voiceBatch: [],
  voiceShowJson: false,
  invoicePhotoUrl: null,
  invoiceScan: null,
  invoiceLoading: false,
  zPhotoUrl: null,
  zScan: null
};

// =========================================================================
// 3. УТИЛІТИ, РАДАР ПЕРЕПЛАТ ТА FIFO
// =========================================================================
const fmt = (n) => {
  const sign = n < 0 ? '-' : '';
  return sign + Math.abs(Math.round(n)).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + ' ₴';
};
const activeVenueId = () => state.venue === 'all' ? Object.keys(state.venues)[0] : state.venue;
const nowTime = () => {
  const d = new Date();
  return d.getHours().toString().padStart(2, '0') + ':' + d.getMinutes().toString().padStart(2, '0');
};
const normUk = (s) => (s || '').toLowerCase().replace(/[’'`ʼ]/g, '').trim();
const capitalize = (s) => s ? s.charAt(0).toUpperCase() + s.slice(1) : '';

const getSuppliers = () => state.venue === 'all' ? state.suppliers : state.suppliers.filter(s => s.venueId === state.venue);
const getStaff = () => state.venue === 'all' ? state.staff : state.staff.filter(s => s.venueId === state.venue);
const getReplacements = () => state.venue === 'all' ? state.openReplacements : state.openReplacements.filter(r => r.venueId === state.venue);
const supDebt = (s) => s.invoices.reduce((a, inv) => a + Math.max(0, inv.total - inv.paid), 0);
const supOverdue = (s) => s.invoices.reduce((a, inv) => a + (inv.overdue ? Math.max(0, inv.total - inv.paid) : 0), 0);

function computeOverpayAlert(tx) {
  if (!state.modules.priceControl || !tx.unitPrice || !tx.comment) return null;
  const key = normUk(tx.comment);
  const prev = state.transactions
    .filter(x => x.id !== tx.id && x.unitPrice && normUk(x.comment) === key && (x.date || '') <= (tx.date || ''))
    .sort((a, b) => (b.date || '').localeCompare(a.date || ''))[0];
  if (!prev || prev.unitPrice <= 0) return null;
  const pct = Math.round(((tx.unitPrice - prev.unitPrice) / prev.unitPrice) * 100);
  if (pct >= 10) return `+${pct}% (${tx.unitPrice} vs ${prev.unitPrice} ₴/${tx.unit || 'шт'})`;
  return null;
}

function calcWallet(venueScope = state.venue) {
  const vs = venueScope === 'all' ? Object.values(state.venues) : [state.venues[venueScope]].filter(Boolean);
  const cash = vs.reduce((a, v) => a + v.cash, 0);
  const card = vs.reduce((a, v) => a + v.card, 0);
  const sups = venueScope === 'all' ? state.suppliers : state.suppliers.filter(s => s.venueId === venueScope);
  const totalDebt = sups.reduce((a, s) => a + supDebt(s), 0);
  const overdueDebt = sups.reduce((a, s) => a + supOverdue(s), 0);
  const priceAlerts = sups.filter(s => s.priceAlert).length;

  const scopedTxs = venueScope === 'all' ? state.transactions : state.transactions.filter(t => t.venueId === venueScope);
  const todayTxs = scopedTxs.filter(t => t.dateGroup === 'Сьогодні');
  const todayRev = todayTxs.filter(t => t.amount > 0).reduce((a, t) => a + t.amount, 0);
  const todayOffPos = todayTxs.filter(t => t.amount < 0 && t.funding !== 'personal').reduce((a, t) => a + Math.abs(t.amount), 0);
  const personalSpent = scopedTxs.filter(t => t.amount < 0 && t.funding === 'personal').reduce((a, t) => a + Math.abs(t.amount), 0);
  const staffAdvances = todayTxs.filter(t => t.type === 'staff_advance').reduce((a, t) => a + Math.abs(t.amount), 0);
  const deliveryPending = scopedTxs.filter(t => t.channel === 'delivery' && t.settlement === 'pending').reduce((a, t) => a + Math.max(0, t.amount), 0);
  const unknownCount = scopedTxs.filter(t => (t.channel || 'unknown') === 'unknown').length;

  return { cash, card, totalDebt, overdueDebt, priceAlerts, todayRev, todayOffPos, personalSpent, staffAdvances, deliveryPending, unknownCount };
}

function previewFifo(supplierId, amount) {
  const sup = state.suppliers.find(s => s.id === supplierId);
  if (!sup || !amount || amount <= 0) return [];
  let left = amount;
  const plan = [];
  for (const inv of sup.invoices) {
    if (left <= 0) break;
    const owe = inv.total - inv.paid;
    if (owe > 0) {
      const take = Math.min(owe, left);
      plan.push({ invoiceId: inv.id, num: inv.num, date: inv.date, take, willClose: take >= owe, remainingAfter: owe - take });
      left -= take;
    }
  }
  return plan;
}

function executeFifoPayment(supplierId, amount, method, source = 'voice', comment = '', channel = null, funding = 'cash_drawer') {
  const sup = state.suppliers.find(s => s.id === supplierId);
  if (!sup || amount <= 0) return;
  const plan = previewFifo(supplierId, amount);
  const actualPaid = plan.reduce((a, p) => a + p.take, 0);
  if (actualPaid <= 0) {
    toast(`У «${sup.name}» немає відкритих боргів`);
    return;
  }

  plan.forEach(p => {
    const inv = sup.invoices.find(i => i.id === p.invoiceId);
    if (inv) {
      inv.paid += p.take;
      if (inv.paid >= inv.total) inv.overdue = false;
    }
  });

  const ch = channel || method || 'cash';
  if (funding !== 'personal') {
    if (ch === 'cash') state.venues[sup.venueId].cash -= actualPaid;
    else if (ch === 'card') state.venues[sup.venueId].card -= actualPaid;
  }

  const txId = 'tx-' + Date.now();
  state.transactions.unshift({
    id: txId,
    venueId: sup.venueId,
    date: isoDaysAgo(0),
    dateGroup: 'Сьогодні',
    time: nowTime(),
    type: 'debt_payment',
    amount: -actualPaid,
    method: ch === 'cash' ? 'cash' : 'card',
    channel: ch,
    funding,
    counterparty: sup.name,
    counterpartyId: sup.id,
    category: 'Погашення FIFO',
    source,
    externalId: 'fifo_' + Date.now().toString().slice(-6),
    comment: comment || `Погашено: ${plan.map(p => p.num).join(', ')}`,
    fifoAllocations: plan.map(p => ({ invoiceId: p.invoiceId, num: p.num, amount: p.take }))
  });
  if (!navigator.onLine) state.offlineQueue.push(txId);

  saveState();
  render();
  toast(`Погашено ${fmt(actualPaid)} по FIFO (${sup.name}) ✓`);
}

function toast(msg) {
  const host = document.getElementById('toast-host');
  host.innerHTML = `<div class="toast"><span style="width:7px;height:7px;border-radius:50%;background:#F59E0B;flex-shrink:0;"></span><span>${msg}</span></div>`;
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
  sel.innerHTML = venueList.map(v => `<option value="${v.id}">${v.name}</option>`).join('') +
    `<option value="all">Усі точки (${venueList.length})</option>`;
  sel.value = state.venue;
}

function buildMonthBuckets(txs) {
  const days = [];
  for (let i = 29; i >= 0; i--) days.push(isoDaysAgo(i));
  const buckets = [];
  for (let i = 0; i < days.length; i += 6) {
    const chunk = days.slice(i, i + 6);
    const lbl = chunk[0].slice(8, 10) + '–' + chunk[chunk.length - 1].slice(8, 10);
    let sumIn = 0, sumOut = 0;
    for (const tx of txs) {
      if (chunk.includes(tx.date)) {
        if (tx.amount > 0) sumIn += tx.amount;
        else sumOut += Math.abs(tx.amount);
      }
    }
    buckets.push({ day: lbl, in: sumIn, out: sumOut });
  }
  return buckets;
}

function viewKasa() {
  const w = calcWallet();
  const vId = activeVenueId();
  const allScopedTxs = state.venue === 'all' ? state.transactions : state.transactions.filter(t => t.venueId === state.venue);

  let chart = [];
  if (state.chartPeriod === 30) {
    chart = buildMonthBuckets(allScopedTxs);
  } else {
    const vs = state.venue === 'all' ? Object.keys(state.venues) : [vId];
    chart = (state.chartData[vs[0]] || state.chartData.center).map((c, i) => {
      let sumIn = 0, sumOut = 0;
      vs.forEach(id => {
        const arr = state.chartData[id] || state.chartData.center;
        if (arr[i]) { sumIn += arr[i].in; sumOut += arr[i].out; }
      });
      return { day: c.day, in: sumIn, out: sumOut };
    });
  }

  if (state.selectedChartDay >= chart.length) state.selectedChartDay = chart.length - 1;
  const maxVal = Math.max(...chart.map(d => Math.max(d.in, d.out)), 1);
  const selDay = chart[state.selectedChartDay] || chart[chart.length - 1];

  let txs = allScopedTxs.slice();
  if (state.txFilter === 'expense') txs = txs.filter(t => t.type === 'expense' || t.type === 'owner_draw');
  else if (state.txFilter === 'debt') txs = txs.filter(t => t.type === 'debt_payment');
  else if (state.txFilter === 'income') txs = txs.filter(t => t.type === 'income');
  else if (state.txFilter === 'advance') txs = txs.filter(t => t.type === 'staff_advance');
  else if (state.txFilter === 'unknown') txs = txs.filter(t => (t.channel || 'unknown') === 'unknown');

  if (state.searchQuery.trim()) {
    const q = normUk(state.searchQuery);
    txs = txs.filter(t => normUk(t.counterparty).includes(q) || normUk(t.category).includes(q) || normUk(t.comment).includes(q));
  }

  const posLvl = state.posLevels[vId] ?? 0;
  const posBadge = state.venue === 'all' ? 'Зведено' : (posLvl === 0 ? 'Zero-API' : (posLvl === 1 ? 'Poster API' : 'Full Sync'));

  let worstVenueBanner = '';
  if (state.venue === 'all') {
    let worst = null;
    for (const v of Object.values(state.venues)) {
      const vw = calcWallet(v.id);
      if (vw.overdueDebt > 0 || vw.totalDebt > 0) {
        if (!worst || vw.overdueDebt > worst.overdueDebt || (vw.overdueDebt === worst.overdueDebt && vw.totalDebt > worst.totalDebt)) {
          worst = { name: v.name, debt: vw.totalDebt, overdueDebt: vw.overdueDebt };
        }
      }
    }
    if (worst) {
      worstVenueBanner = `
        <div class="alert-strip">
          <span>Увага: <strong>${worst.name}</strong> — борг ${fmt(worst.debt)}</span>
          <button class="btn btn-accent btn-sm" onclick="switchTab('debts')">До боргів</button>
        </div>
      `;
    }
  }

  const offlineBanner = (!navigator.onLine || (state.offlineQueue && state.offlineQueue.length > 0))
    ? `<div class="alert-strip"><span>Офлайн-черга: події збережені локально</span><span class="badge badge-amber">${state.offlineQueue.length}</span></div>`
    : '';

  return `
    ${offlineBanner}
    ${worstVenueBanner}

    <section class="card card-hero">
      <div class="row-between">
        <span class="label-xs">Живий кеш у касі</span>
        <span class="badge ${posLvl > 0 || state.venue === 'all' ? 'badge-emerald' : 'badge-amber'}">${posBadge}</span>
      </div>
      <div class="hero-amount tabular">${fmt(w.cash)}</div>
      <div class="metrics-grid">
        <div class="metric-cell">
          <span class="metric-label">Виручка сьог.</span>
          <span class="metric-val tabular" style="color:var(--emerald)">+${fmt(w.todayRev)}</span>
        </div>
        <div class="metric-cell bordered">
          <span class="metric-label">Поза касою</span>
          <span class="metric-val tabular">-${fmt(w.todayOffPos)}</span>
        </div>
        <div class="metric-cell bordered" style="cursor:pointer;" onclick="switchTab('debts')">
          <span class="metric-label">Борги (FIFO)</span>
          <span class="metric-val tabular" style="color:${w.overdueDebt > 0 ? 'var(--danger)' : 'var(--text-main)'}">${fmt(w.totalDebt)}</span>
        </div>
      </div>
      <div class="channel-strip">
        <span class="badge badge-neutral">З особистих: ${fmt(w.personalSpent)}</span>
        ${w.deliveryPending > 0 ? `<span class="badge badge-amber">Доставка очікує: ${fmt(w.deliveryPending)}</span>` : ''}
        ${w.unknownCount > 0 ? `<span class="badge badge-amber">Уточнити: ${w.unknownCount}</span>` : ''}
      </div>
      <div style="margin-top:12px;">
        <button class="btn btn-subtle btn-sm" style="width:100%;" onclick="openReconcileModal()">Звірка каси (10 сек)</button>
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
        <strong>${selDay.day}:</strong> <span style="color:var(--emerald)">+${fmt(selDay.in)}</span> / <span style="color:var(--text-muted)">-${fmt(selDay.out)}</span>
      </div>
      <div class="chart-bars ${state.chartPeriod === 30 ? 'month-mode' : ''}">
        ${chart.map((d, i) => `
          <div class="chart-col ${state.selectedChartDay === i ? 'selected' : ''}" onclick="state.selectedChartDay=${i}; render();">
            <div class="bar-pair">
              <div class="bar in" style="height:${Math.max(6, Math.round((d.in / maxVal) * 48))}px;"></div>
              <div class="bar out" style="height:${Math.max(4, Math.round((d.out / maxVal) * 48))}px;"></div>
            </div>
            <span class="chart-day">${d.day}</span>
          </div>
        `).join('')}
      </div>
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

    ${state.searchOpen ? `<input class="input-field" placeholder="Пошук по товару або контрагенту..." value="${state.searchQuery}" oninput="state.searchQuery=this.value; render();" autofocus />` : ''}

    ${txs.length ? `<div class="tx-list">${txs.map(renderTxRow).join('')}</div>` : `
      <div class="card" style="text-align:center; padding:24px;"><div class="label-xs">Операцій за цим фільтром не знайдено</div></div>
    `}
  `;
}

function renderTxRow(tx) {
  const iconClass = tx.amount > 0 ? 'in' : (tx.type === 'debt_payment' ? 'debt' : '');
  const chKey = tx.channel || tx.method || 'unknown';
  const chLabel = CHANNELS[chKey]?.label || 'Уточнити';
  const overpay = computeOverpayAlert(tx);
  return `
    <button class="tx-item" onclick="openTxModal('${tx.id}')">
      <div class="tx-icon ${iconClass}">${tx.amount > 0 ? '↑' : (tx.type === 'debt_payment' ? '⇄' : '↓')}</div>
      <div class="tx-info">
        <div class="tx-title">${tx.comment || tx.counterparty}</div>
        <div class="tx-meta">
          <span class="badge ${chKey === 'unknown' ? 'badge-amber' : 'badge-neutral'}" style="padding:1px 6px; font-size:10px;">${chLabel}</span>
          ${tx.funding === 'personal' ? '<span class="badge badge-neutral" style="padding:1px 6px; font-size:10px;">З особистих</span>' : ''}
          ${overpay ? `<span class="badge badge-amber" style="padding:1px 6px; font-size:10px;">⚠ ${overpay}</span>` : ''}
          <span>• ${tx.time}</span>
        </div>
      </div>
      <div class="tx-amount tabular" style="color:${tx.amount > 0 ? 'var(--emerald)' : 'var(--text-main)'}">
        ${tx.amount > 0 ? '+' : ''}${fmt(tx.amount)}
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
      const unpaidCount = s.invoices.filter(i => i.total > i.paid).length;
      const oldest = s.invoices.find(i => i.total > i.paid);
      return `
        <section class="card" style="cursor:pointer; padding:14px;" onclick="openSupplierModal('${s.id}')">
          <div class="row-between">
            <div>
              <div style="font-size:14.5px; font-weight:700;">${s.name}</div>
              <div class="row-gap" style="margin-top:5px; flex-wrap:wrap;">
                ${oldest
                  ? `<span class="badge ${oldest.overdue ? 'badge-danger' : 'badge-amber'}">${oldest.due}</span>`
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
          ${state.modules.priceControl && s.priceAlert ? `
            <div style="margin-top:10px; padding-top:8px; border-top:1px solid var(--border);">
              <span class="badge badge-amber">${s.priceAlert}</span>
            </div>
          ` : ''}
        </section>
      `;
    }).join('')}
  `;
}

function viewShifts() {
  const list = getStaff();
  const reps = getReplacements();
  const onShift = list.filter(s => s.status === 'on').length;
  const totalAccrued = list.reduce((a, s) => a + s.accrued, 0);
  const totalAdv = list.reduce((a, s) => a + s.advances, 0);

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

    <span class="section-title">Команда на точці</span>
    ${list.map(st => `
      <section class="card" style="padding:14px;">
        <div class="row-between" style="margin-bottom:10px;">
          <div>
            <div style="font-size:14px; font-weight:700;">${st.name} <span style="font-weight:400; color:var(--text-muted);">• ${st.role}</span></div>
            <div class="label-xxs" style="margin-top:3px; color:${st.status === 'on' ? 'var(--emerald)' : 'var(--text-muted)'};">
              ${st.status === 'on' ? `● На зміні з ${st.checkIn}` : (st.status === 'closed' ? '✓ Зміна закрита' : `○ ${st.checkIn}`)}
            </div>
          </div>
          <div style="text-align:right;">
            <div class="tabular" style="font-size:13.5px; font-weight:700;">${fmt(st.accrued)}</div>
            ${st.advances > 0 ? `<div class="label-xxs tabular" style="color:var(--accent);">Аванс: ${fmt(st.advances)}</div>` : ''}
          </div>
        </div>
        <div style="display:grid; grid-template-columns: 1fr 1fr; gap:8px;">
          <button class="btn btn-subtle btn-sm" style="width:100%;" onclick="openQrModal('${st.id}')">
            ${st.status === 'on' ? 'QR Чек-аут' : 'QR Чек-ін'}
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
            <div style="font-size:14px; font-weight:700; margin-top:5px;">${r.role}</div>
            <div class="label-xs">${r.time}</div>
          </div>
          <strong class="tabular" style="font-size:15px;">${fmt(r.rate)}</strong>
        </div>
        ${r.acceptedBy
          ? `<div class="label-xs" style="color:var(--emerald); font-weight:600;">Вийде: ${r.acceptedBy}</div>`
          : `<button class="btn btn-primary" onclick="simulateAcceptReplacement('${r.id}')">Симулювати відгук заміни</button>`
        }
      </section>
    `).join('')}
  `;
}

function viewLinks() {
  const vId = activeVenueId();
  const lvl = state.posLevels[vId] ?? 0;

  const isHttps = location.protocol === 'https:' || location.hostname === 'localhost';
  const hasSpeech = !!(window.SpeechRecognition || window.webkitSpeechRecognition);
  const isStandalone = isStandaloneMode();

  const levels = [
    { id: 0, title: 'Zero-API (Фото Z-звіту)', desc: 'Працює з будь-якою касою світу без технічних інтеграцій.' },
    { id: 1, title: 'Poster API (Read)', desc: 'Автоматично підтягує виручку та готівку з дедуплікацією по external_id.' },
    { id: 2, title: 'Full Sync', desc: 'Відскановані в waard. накладні автоматично створюють прихід у POS.' }
  ];

  return `
    <div class="row-between">
      <span class="section-title">POS-підключення (${state.venues[vId].name})</span>
      <button class="btn btn-sm btn-primary" onclick="openAddVenueModal()">+ Додати заклад</button>
    </div>
    <div style="display:flex; flex-direction:column; gap:8px;">
      ${levels.map(l => `
        <div class="card" style="padding:13px; border-color:${lvl === l.id ? 'var(--accent)' : 'var(--border)'}; cursor:pointer;" onclick="setPosLevel(${l.id})">
          <div class="row-between">
            <strong style="font-size:13px;">${l.title}</strong>
            <span class="badge ${lvl === l.id ? 'badge-amber' : 'badge-neutral'}">${lvl === l.id ? 'Активно' : 'Обрати'}</span>
          </div>
          <div class="label-xs" style="margin-top:4px;">${l.desc}</div>
          ${lvl === l.id && l.id > 0 ? `
            <button class="btn btn-primary btn-sm" style="margin-top:10px; width:100%;" onclick="event.stopPropagation(); syncPosNow();">
              ↻ Синхронізувати POS
            </button>
          ` : ''}
        </div>
      `).join('')}
    </div>

    <span class="section-title">Модулі waard.</span>
    <section class="card" style="padding:4px 14px;">
      <div class="row-between" style="padding:11px 0; border-bottom:1px solid var(--border);">
        <div>
          <div style="font-size:13px; font-weight:600;">Зміни і персонал</div>
          <div class="label-xxs">QR-відмітки, заміни та аванси в касу</div>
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
        <button class="btn btn-subtle btn-sm" style="width:100%;" onclick="downloadExport('json')">Завантажити JSON</button>
      </div>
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
      <button class="btn btn-subtle btn-sm" style="width:100%;" onclick="resetDemo()">Скинути демо-дані</button>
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
      'Фріланс Таня 1200 з особистих',
      'Таксі 180 грн',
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

      <input id="voice-nlp-input" class="input-field" placeholder="Наприклад: сало 250 готівкою, помідори 2 кг по 80 карткою" value="${(ui.voiceText || '').replace(/"/g, '&quot;')}" oninput="onVoiceInputChange(this.value)" />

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
      <button class="btn btn-primary btn-sm" style="width:100%;" onclick="loadDemoInvoice()">Демо-скан (Помилка постачальника +300 ₴)</button>
      ${ui.invoicePhotoUrl ? `<img src="${ui.invoicePhotoUrl}" alt="Фото накладної" style="width:100%; max-height:130px; object-fit:cover; border-radius:12px; border:1px solid var(--border);" />` : ''}
      ${ui.invoiceScan ? renderInvoiceScanEditor() : `<div class="label-xs" style="text-align:center; padding:10px;">Завантаж фото накладної (Gemini Vision через /api/ocr) або запусти демо-скан</div>`}
    `;
  } else {
    body.innerHTML = `
      <div style="display:flex; gap:8px;">
        <label class="btn btn-subtle btn-sm" style="flex:1;">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M14.5 4h-5L7 7H4a2 2 0 00-2 2v9a2 2 0 002 2h16a2 2 0 002-2V9a2 2 0 00-2-2h-3l-2.5-3z"/><circle cx="12" cy="13" r="3"/></svg>
          <span>Фото Z-звіту</span>
          <input type="file" accept="image/*" style="display:none;" onchange="handleZPhoto(event)" />
        </label>
        <button class="btn btn-primary btn-sm" style="flex:1;" onclick="loadDemoZReport()">Демо Z-звіт</button>
      </div>
      ${ui.zPhotoUrl ? `<img src="${ui.zPhotoUrl}" alt="Z-звіт" style="width:100%; max-height:120px; object-fit:cover; border-radius:12px; border:1px solid var(--border);" />` : ''}
      ${ui.zScan ? renderZScanPreview() : `<div class="label-xs" style="text-align:center; padding:14px;">Zero-API: фото Z-звіту із захистом від дубля за <code>external_id</code>.</div>`}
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
    { id: 'new_debt', label: 'В борг' },
    { id: 'debt_payment', label: 'FIFO' },
    { id: 'staff_advance', label: 'Аванс' },
    { id: 'owner_draw', label: 'Собі' }
  ];

  const openDebtSuppliers = state.suppliers.filter(s => supDebt(s) > 0);
  const keepCount = batch.filter(x => x.keep).length;

  host.innerHTML = `
    <div style="display:flex; flex-direction:column; gap:8px;">
      ${batch.map((p, idx) => `
        <div class="batch-card ${p.missingAmount || !p.amount ? 'needs-fix' : ''}">
          <div class="row-between">
            <label style="display:flex; align-items:center; gap:7px; font-weight:700; font-size:13px;">
              <input type="checkbox" ${p.keep ? 'checked' : ''} onchange="ui.voiceBatch[${idx}].keep=this.checked; renderVoicePreviewOnly();" />
              <span>${p.note || p.rawText}</span>
            </label>
            <div class="row-gap">
              ${p.missingAmount || !p.amount ? '<span class="badge badge-amber">Перевір суму</span>' : `<span class="badge badge-neutral">${p.dateGroup || 'Сьогодні'}</span>`}
            </div>
          </div>

          <div class="filter-row">
            ${opTypes.map(t => `<button class="chip ${p.type === t.id ? 'active' : ''}" style="font-size:10.5px; padding:4px 8px;" onclick="switchParsedType(${idx}, '${t.id}')">${t.label}</button>`).join('')}
          </div>

          <div style="display:grid; grid-template-columns: 1fr 1.2fr; gap:8px;">
            <div>
              <span class="label-xxs">Сума (₴)</span>
              <input class="input-field tabular" type="number" style="margin-top:3px; font-weight:700;" value="${p.amount || ''}" placeholder="0" oninput="ui.voiceBatch[${idx}].amount=parseInt(this.value,10)||0; ui.voiceBatch[${idx}].missingAmount=!this.value; renderVoicePreviewOnly();" />
            </div>
            <div>
              <span class="label-xxs">Канал оплати</span>
              <select class="select-field" style="margin-top:3px;" onchange="ui.voiceBatch[${idx}].channel=this.value;">
                ${Object.entries(CHANNELS).map(([k, v]) => `<option value="${k}" ${p.channel === k ? 'selected' : ''}>${v.label}</option>`).join('')}
              </select>
            </div>
          </div>

          <div class="row-between label-xxs">
            <span>${p.qty ? `${p.qty} ${p.unit} • ${p.unitPrice || '?'} ₴/${p.unit}` : p.category}</span>
            <label style="display:flex; align-items:center; gap:5px; cursor:pointer;">
              <input type="checkbox" ${p.funding === 'personal' ? 'checked' : ''} onchange="ui.voiceBatch[${idx}].funding=this.checked?'personal':'cash_drawer';" />
              З особистих
            </label>
          </div>

          ${p.type === 'debt_payment' ? `
            <div style="display:flex; flex-wrap:wrap; gap:5px;">
              ${openDebtSuppliers.map(s => `<button class="chip ${p.counterpartyId === s.id ? 'active' : ''}" style="font-size:10.5px; padding:4px 8px;" onclick="pickSupplierForVoice(${idx}, '${s.id}')">${s.name} (${fmt(supDebt(s))})</button>`).join('')}
            </div>
          ` : ''}
        </div>
      `).join('')}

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
  renderSheet();

  try {
    const imageBase64 = await fileToBase64(file);
    const resp = await fetch('/api/ocr', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ imageBase64, mimeType: file.type || 'image/jpeg' })
    });

    if (!resp.ok) throw new Error('OCR unavailable');
    const data = await resp.json();
    if (!data || !Array.isArray(data.lines) || !data.lines.length) throw new Error('Empty OCR');

    ui.invoiceScan = {
      supplierId: state.suppliers[0]?.id || 'sup-moloko',
      supplierName: data.supplier || 'Постачальник з фото',
      num: data.num || ('НК-' + Math.floor(400 + Math.random() * 500)),
      printedTotal: Number(data.printedTotal) || data.lines.reduce((a, l) => a + (Number(l.qty) * Number(l.price)), 0),
      payMode: 'debt',
      lines: data.lines.map(l => ({ name: l.name || 'Позиція', qty: Number(l.qty) || 1, price: Number(l.price) || 0 }))
    };
    toast('Накладну розпізнано через Gemini Vision ✓');
  } catch (err) {
    loadDemoInvoice();
    toast('OCR ще не налаштований у Vercel (додай GEMINI_API_KEY) — показано демо-скан');
  } finally {
    ui.invoiceLoading = false;
    renderSheet();
  }
}

function loadDemoInvoice() {
  ui.invoiceScan = {
    supplierId: 'sup-moloko',
    supplierName: 'Молоко Ферма',
    num: 'МФ-415',
    printedTotal: 5120,
    payMode: 'debt',
    lines: [
      { name: 'Молоко 3.2% (40 л)', qty: 40, price: 48 },
      { name: 'Вершки 33% (20 л)', qty: 20, price: 145 }
    ]
  };
  renderSheet();
}

function renderInvoiceScanEditor() {
  const sc = ui.invoiceScan;
  const calcSum = sc.lines.reduce((a, l) => a + (l.qty * l.price), 0);
  const diff = sc.printedTotal - calcSum;

  return `
    <div class="card" style="padding:13px; display:flex; flex-direction:column; gap:10px;">
      <div class="row-between">
        <strong style="font-size:13.5px;">${sc.supplierName} • ${sc.num}</strong>
        <span class="label-xxs tabular">На папері: ${fmt(sc.printedTotal)}</span>
      </div>

      ${diff !== 0 ? `
        <div style="background:var(--danger-soft); border:1px solid var(--danger-border); color:var(--danger); padding:9px 11px; border-radius:11px; font-size:12px; font-weight:600;">
          Помилка постачальника на ${diff > 0 ? '+' : ''}${fmt(diff)}! Реальна сума позицій: ${fmt(calcSum)}
        </div>
      ` : `
        <span class="badge badge-emerald">Арифметика сходиться: ${fmt(calcSum)} ✓</span>
      `}

      <div style="display:flex; flex-direction:column; gap:6px;">
        ${sc.lines.map((l, idx) => `
          <div style="display:grid; grid-template-columns: 1.5fr 54px 66px; gap:6px; align-items:center;">
            <span style="font-size:12px;">${l.name}</span>
            <input class="input-field tabular" type="number" style="padding:5px 6px; font-size:12px;" value="${l.qty}" oninput="ui.invoiceScan.lines[${idx}].qty=parseFloat(this.value)||0; renderSheet();" />
            <input class="input-field tabular" type="number" style="padding:5px 6px; font-size:12px;" value="${l.price}" oninput="ui.invoiceScan.lines[${idx}].price=parseFloat(this.value)||0; renderSheet();" />
          </div>
        `).join('')}
      </div>

      <div class="seg-control">
        <button class="seg-btn ${sc.payMode === 'debt' ? 'active' : ''}" onclick="ui.invoiceScan.payMode='debt'; renderSheet();">В борг (FIFO)</button>
        <button class="seg-btn ${sc.payMode === 'cash' ? 'active' : ''}" onclick="ui.invoiceScan.payMode='cash'; renderSheet();">Оплачено готівкою</button>
      </div>

      <button class="btn btn-accent" onclick="commitInvoiceScan(${calcSum})">
        Виправити та зберегти (${fmt(calcSum)})
      </button>
    </div>
  `;
}

function commitInvoiceScan(finalSum) {
  const sc = ui.invoiceScan;
  if (!sc || finalSum <= 0) return;
  const sup = state.suppliers.find(s => s.id === sc.supplierId);
  if (sc.payMode === 'debt' && sup) {
    sup.invoices.push({ id: 'inv-' + Date.now(), num: sc.num, date: 'Сьогодні', due: 'В межах строку', overdue: false, total: finalSum, paid: 0 });
  } else {
    const vId = sup ? sup.venueId : activeVenueId();
    state.venues[vId].cash -= finalSum;
    state.transactions.unshift({
      id: 'tx-' + Date.now(), venueId: vId, date: isoDaysAgo(0), dateGroup: 'Сьогодні', time: nowTime(),
      type: 'expense', amount: -finalSum, method: 'cash', channel: 'cash', funding: 'cash_drawer',
      counterparty: sc.supplierName, counterpartyId: sc.supplierId,
      category: 'Накладна (готівка)', source: 'invoice_photo', externalId: 'inv_' + sc.num.toLowerCase(),
      comment: `Скан накладної ${sc.num}`
    });
  }
  ui.invoiceScan = null;
  ui.invoicePhotoUrl = null;
  saveState();
  closeSheet();
  render();
  toast(`Накладну ${sc.num} (${fmt(finalSum)}) збережено ✓`);
}

// --- Z-ЗВІТ + ЗАХИСТ ВІД ДУБЛЯ ---
function handleZPhoto(e) {
  const file = e.target.files && e.target.files[0];
  if (!file) return;
  ui.zPhotoUrl = URL.createObjectURL(file);
  loadDemoZReport();
}

function loadDemoZReport() {
  const vId = activeVenueId();
  ui.zScan = {
    externalId: `zrep_20261223_${vId}`,
    cash: vId === 'center' ? 9800 : 12400,
    card: vId === 'center' ? 14200 : 18600,
    venueId: vId
  };
  renderSheet();
}

function renderZScanPreview() {
  const z = ui.zScan;
  const isDup = state.importedExternalIds.includes(z.externalId);
  return `
    <div class="card" style="padding:13px; display:flex; flex-direction:column; gap:10px;">
      <div class="row-between">
        <strong style="font-size:13.5px;">Z-звіт • ${state.venues[z.venueId].name}</strong>
        <span class="badge badge-neutral">${z.externalId}</span>
      </div>
      <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px;">
        <div style="background:var(--bg-subtle); padding:10px; border-radius:11px;">
          <div class="label-xxs">Готівка зміни</div>
          <strong class="tabular" style="font-size:15px; color:var(--emerald);">+${fmt(z.cash)}</strong>
        </div>
        <div style="background:var(--bg-subtle); padding:10px; border-radius:11px;">
          <div class="label-xxs">Термінал</div>
          <strong class="tabular" style="font-size:15px;">+${fmt(z.card)}</strong>
        </div>
      </div>
      ${isDup ? `
        <div style="background:var(--accent-soft); border:1px solid var(--accent-border); padding:9px 11px; border-radius:11px; font-size:12px;">
          Цей Z-звіт вже імпортовано (захист від дубля за <strong>${z.externalId}</strong>).
        </div>
        <button class="btn btn-subtle" onclick="closeSheet()">Закрити (дубль заблоковано)</button>
      ` : `
        <button class="btn btn-emerald" onclick="commitZReport()">Зарахувати Z-звіт (+${fmt(z.cash + z.card)})</button>
      `}
    </div>
  `;
}

function commitZReport() {
  const z = ui.zScan;
  if (!z || state.importedExternalIds.includes(z.externalId)) return;
  state.importedExternalIds.push(z.externalId);
  state.venues[z.venueId].cash += z.cash;
  state.venues[z.venueId].card += z.card;
  state.transactions.unshift({
    id: 'tx-' + Date.now(), venueId: z.venueId, date: isoDaysAgo(0), dateGroup: 'Сьогодні', time: nowTime(),
    type: 'income', amount: z.cash + z.card, method: 'cash', channel: 'cash', funding: 'cash_drawer',
    counterparty: 'Z-звіт зміни (Zero-API)', counterpartyId: 'z_report',
    category: 'Виручка Z-звіт', source: 'z_report_photo', externalId: z.externalId,
    comment: `Готівка ${fmt(z.cash)} + Термінал ${fmt(z.card)}`
  });
  ui.zScan = null;
  ui.zPhotoUrl = null;
  saveState();
  closeSheet();
  render();
  toast('Z-звіт зараховано • Захист від дубля активовано ✓');
}

// =========================================================================
// 7. МОДАЛКИ: ДЕТАЛІ ОПЕРАЦІЇ, ЗВІРКА КАСИ, ДОДАТИ ЗАКЛАД, FIFO, QR, ПУЛЬС
// =========================================================================
function openModal(html) {
  document.getElementById('modal-card').innerHTML = html;
  document.getElementById('modal-overlay').classList.add('open');
}
function closeModal() { document.getElementById('modal-overlay').classList.remove('open'); }

function openTxModal(txId) {
  const tx = state.transactions.find(t => t.id === txId);
  if (!tx) return;
  const chKey = tx.channel || tx.method || 'unknown';
  openModal(`
    <div style="padding:14px 16px; border-bottom:1px solid var(--border);" class="row-between">
      <strong>Деталі операції</strong>
      <button onclick="closeModal()" style="background:none; border:none; color:var(--text-muted); font-size:18px; cursor:pointer;">✕</button>
    </div>
    <div style="padding:16px; overflow-y:auto; display:flex; flex-direction:column; gap:12px;">
      <div class="row-between">
        <div>
          <div style="font-size:15px; font-weight:700;">${tx.counterparty}</div>
          <div class="label-xxs">${tx.category} • ${tx.source} • ${tx.dateGroup}, ${tx.time}</div>
        </div>
        <strong class="tabular" style="font-size:18px; color:${tx.amount > 0 ? 'var(--emerald)' : 'var(--text-main)'}">${tx.amount > 0 ? '+' : ''}${fmt(tx.amount)}</strong>
      </div>
      <div>
        <span class="label-xxs">Сума (₴)</span>
        <input id="edit-tx-sum" class="input-field tabular" type="number" style="margin-top:3px;" value="${Math.abs(tx.amount)}" />
      </div>
      <div>
        <span class="label-xxs">Примітка</span>
        <input id="edit-tx-comment" class="input-field" style="margin-top:3px;" value="${(tx.comment || '').replace(/"/g, '&quot;')}" />
      </div>
      <div>
        <span class="label-xxs">Канал оплати</span>
        <select id="edit-tx-channel" class="select-field" style="margin-top:3px;">
          ${Object.entries(CHANNELS).map(([k, v]) => `<option value="${k}" ${chKey === k ? 'selected' : ''}>${v.label}</option>`).join('')}
        </select>
      </div>
      <label class="row-between label-xs" style="background:var(--bg-subtle); padding:9px 12px; border-radius:11px; cursor:pointer;">
        <span>Оплачено з особистих грошей</span>
        <input id="edit-tx-personal" type="checkbox" ${tx.funding === 'personal' ? 'checked' : ''} />
      </label>
      <details style="font-size:11px; color:var(--text-muted);">
        <summary style="cursor:pointer; user-select:none;">Технічні дані</summary>
        <div class="code-box" style="margin-top:6px;">${JSON.stringify({ source: tx.source, external_id: tx.externalId, venue_id: tx.venueId, counterparty_id: tx.counterpartyId, amount: tx.amount }, null, 2)}</div>
      </details>
      <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px;">
        <button class="btn btn-danger-soft" onclick="deleteTransaction('${tx.id}')">Скасувати операцію</button>
        <button class="btn btn-primary" onclick="updateTransaction('${tx.id}')">Зберегти</button>
      </div>
    </div>
  `);
}

function updateTransaction(txId) {
  const tx = state.transactions.find(t => t.id === txId);
  if (!tx) return;
  const newAbs = parseInt(document.getElementById('edit-tx-sum').value, 10);
  const newComment = document.getElementById('edit-tx-comment').value.trim();
  const newChannel = document.getElementById('edit-tx-channel').value;
  const newFunding = document.getElementById('edit-tx-personal').checked ? 'personal' : 'cash_drawer';
  if (!newAbs || newAbs <= 0) return;

  // Відкотити старий вплив на баланс
  const oldCh = tx.channel || tx.method || 'cash';
  if (tx.funding !== 'personal') {
    if (oldCh === 'cash') state.venues[tx.venueId].cash -= tx.amount;
    else if (oldCh === 'card') state.venues[tx.venueId].card -= tx.amount;
  }

  const newSigned = tx.amount >= 0 ? newAbs : -newAbs;
  tx.amount = newSigned;
  tx.comment = newComment;
  tx.channel = newChannel;
  tx.method = newChannel === 'cash' ? 'cash' : 'card';
  tx.funding = newFunding;

  // Застосувати новий вплив на баланс
  if (newFunding !== 'personal') {
    if (newChannel === 'cash') state.venues[tx.venueId].cash += newSigned;
    else if (newChannel === 'card') state.venues[tx.venueId].card += newSigned;
  }

  saveState();
  closeModal();
  render();
  toast('Операцію оновлено ✓');
}

function deleteTransaction(txId) {
  const idx = state.transactions.findIndex(t => t.id === txId);
  if (idx === -1) return;
  const tx = state.transactions[idx];
  const ch = tx.channel || tx.method || 'cash';
  if (tx.funding !== 'personal') {
    if (ch === 'cash') state.venues[tx.venueId].cash -= tx.amount;
    else if (ch === 'card') state.venues[tx.venueId].card -= tx.amount;
  }
  if (tx.type === 'debt_payment' && tx.fifoAllocations) {
    const sup = state.suppliers.find(s => s.id === tx.counterpartyId);
    if (sup) tx.fifoAllocations.forEach(a => { const inv = sup.invoices.find(i => i.id === a.invoiceId); if (inv) inv.paid = Math.max(0, inv.paid - a.amount); });
  }
  if (tx.type === 'staff_advance') {
    const st = state.staff.find(s => s.id === tx.counterpartyId);
    if (st) st.advances = Math.max(0, st.advances - Math.abs(tx.amount));
  }
  state.transactions.splice(idx, 1);
  saveState();
  closeModal();
  render();
  toast('Операцію скасовано, баланс відновлено ✓');
}

function openReconcileModal() {
  const w = calcWallet();
  openModal(`
    <div style="padding:14px 16px; border-bottom:1px solid var(--border);" class="row-between">
      <strong>Звірка каси (10 сек)</strong>
      <button onclick="closeModal()" style="background:none; border:none; color:var(--text-muted); font-size:18px; cursor:pointer;">✕</button>
    </div>
    <div style="padding:16px; display:flex; flex-direction:column; gap:10px;">
      <div>
        <span class="label-xxs">Було вранці (розмін), ₴</span>
        <input id="rec-opening" class="input-field tabular" type="number" value="2000" style="margin-top:3px;" oninput="calcReconcile()" />
      </div>
      <div>
        <span class="label-xxs">Інкасація за день, ₴</span>
        <input id="rec-incas" class="input-field tabular" type="number" value="0" style="margin-top:3px;" oninput="calcReconcile()" />
      </div>
      <div style="background:var(--bg-subtle); padding:10px 12px; border-radius:12px;">
        <div class="label-xxs">Має бути в шухляді (тільки готівка):</div>
        <strong id="rec-expected" class="tabular" style="font-size:20px;">${fmt(2000 + w.cash)}</strong>
      </div>
      <div>
        <span class="label-xxs">Факт у шухляді на ранок, ₴</span>
        <input id="rec-actual" class="input-field tabular" type="number" placeholder="Введи перераховану суму" style="margin-top:3px;" oninput="calcReconcile()" />
      </div>
      <div id="rec-diff-box" class="label-xs"></div>
      <button class="btn btn-primary" onclick="saveReconcile()">Зафіксувати звірку</button>
    </div>
  `);
}

function calcReconcile() {
  const opening = parseInt(document.getElementById('rec-opening')?.value, 10) || 0;
  const incas = parseInt(document.getElementById('rec-incas')?.value, 10) || 0;
  const w = calcWallet();
  const expected = opening + w.cash - incas;
  const expEl = document.getElementById('rec-expected');
  if (expEl) expEl.textContent = fmt(expected);
  const rawActual = document.getElementById('rec-actual')?.value;
  const box = document.getElementById('rec-diff-box');
  if (!box) return;
  if (rawActual === '') { box.textContent = ''; return; }
  const diff = (parseInt(rawActual, 10) || 0) - expected;
  box.innerHTML = diff === 0
    ? '<strong style="color:var(--emerald);">Ідеально сходиться! ✓</strong>'
    : `<strong style="color:${diff < 0 ? 'var(--danger)' : 'var(--accent)'};">${diff < 0 ? 'Недостача' : 'Надлишок'}: ${fmt(diff)}</strong>`;
}

function saveReconcile() {
  const rawActual = document.getElementById('rec-actual')?.value;
  if (rawActual === '') return;
  const opening = parseInt(document.getElementById('rec-opening')?.value, 10) || 0;
  const incas = parseInt(document.getElementById('rec-incas')?.value, 10) || 0;
  const w = calcWallet();
  const expected = opening + w.cash - incas;
  const diff = (parseInt(rawActual, 10) || 0) - expected;
  const vId = activeVenueId();
  if (diff !== 0) {
    state.venues[vId].cash += diff;
    state.transactions.unshift({
      id: 'tx-' + Date.now(), venueId: vId, date: isoDaysAgo(0), dateGroup: 'Сьогодні', time: nowTime(),
      type: 'expense', amount: diff, method: 'cash', channel: 'cash', funding: 'cash_drawer',
      counterparty: 'Звірка каси', counterpartyId: 'reconcile',
      category: 'Звірка', source: 'reconcile', externalId: 'rec_' + Date.now().toString().slice(-6),
      comment: diff < 0 ? 'Недостача при звірці каси' : 'Надлишок при звірці каси'
    });
    saveState();
  }
  closeModal();
  render();
  toast(diff === 0 ? 'Каса сходиться ✓' : `Зафіксовано різницю ${fmt(diff)} ✓`);
}

function openAddVenueModal() {
  openModal(`
    <div style="padding:14px 16px; border-bottom:1px solid var(--border);" class="row-between">
      <strong>Новий заклад</strong>
      <button onclick="closeModal()" style="background:none; border:none; color:var(--text-muted); font-size:18px; cursor:pointer;">✕</button>
    </div>
    <div style="padding:16px; display:flex; flex-direction:column; gap:10px;">
      <div>
        <span class="label-xxs">Назва точки</span>
        <input id="new-venue-name" class="input-field" placeholder="Наприклад: Пекарня • Поділ" style="margin-top:3px;" />
      </div>
      <div>
        <span class="label-xxs">Режим підключення</span>
        <select id="new-venue-pos" class="select-field" style="margin-top:3px;">
          <option value="0">Zero-API (Фото Z-звіту)</option>
          <option value="1">Poster API (Read)</option>
          <option value="2">Full Sync</option>
        </select>
      </div>
      <button class="btn btn-primary" onclick="addVenue()">Додати заклад</button>
    </div>
  `);
}

function addVenue() {
  const name = document.getElementById('new-venue-name')?.value.trim();
  const posLvl = parseInt(document.getElementById('new-venue-pos')?.value, 10) || 0;
  if (!name) return;
  const id = 'v_' + Date.now().toString(36);
  state.venues[id] = { id, name, cash: 0, card: 0 };
  state.posLevels[id] = posLvl;
  state.dayClosed[id] = false;
  state.chartData[id] = [
    { day: 'Пн', in: 0, out: 0 }, { day: 'Вт', in: 0, out: 0 }, { day: 'Ср', in: 0, out: 0 },
    { day: 'Чт', in: 0, out: 0 }, { day: 'Пт', in: 0, out: 0 }, { day: 'Сб', in: 0, out: 0 },
    { day: 'Сьог', in: 0, out: 0 }
  ];
  state.venue = id;
  saveState();
  closeModal();
  render();
  toast(`Додано заклад «${name}» ✓`);
}

let fifoModalState = { supId: null, amount: 0, method: 'cash' };
function openSupplierModal(supId) {
  const sup = state.suppliers.find(s => s.id === supId);
  if (!sup) return;
  fifoModalState = { supId, amount: Math.min(supDebt(sup), 3500), method: 'cash' };
  renderSupplierModal();
}

function renderSupplierModal() {
  const sup = state.suppliers.find(s => s.id === fifoModalState.supId);
  if (!sup) return;
  const rem = supDebt(sup);
  const plan = previewFifo(sup.id, fifoModalState.amount);
  openModal(`
    <div style="padding:14px 16px; border-bottom:1px solid var(--border);" class="row-between">
      <div><strong>${sup.name}</strong><div class="label-xxs">Борг: <strong class="tabular">${fmt(rem)}</strong></div></div>
      <button onclick="closeModal()" style="background:none; border:none; color:var(--text-muted); font-size:18px; cursor:pointer;">✕</button>
    </div>
    <div style="padding:14px 16px; overflow-y:auto; display:flex; flex-direction:column; gap:12px;">
      <div style="display:flex; flex-direction:column; gap:8px;">
        ${sup.invoices.map((inv, idx) => {
          const owe = inv.total - inv.paid;
          const pct = Math.min(100, Math.round((inv.paid / inv.total) * 100));
          const willTake = plan.find(p => p.invoiceId === inv.id);
          return `
            <div style="background:var(--bg-subtle); padding:10px 12px; border-radius:12px; border:1px solid ${willTake ? 'var(--accent-border)' : 'transparent'};">
              <div class="row-between" style="font-size:12.5px;">
                <strong>#${idx + 1} ${inv.num} <span style="font-weight:400; color:var(--text-muted);">(${inv.date})</span></strong>
                <strong class="tabular" style="color:${owe === 0 ? 'var(--emerald)' : 'var(--text-main)'}">${owe === 0 ? 'Закрито ✓' : fmt(owe)}</strong>
              </div>
              <div class="progress-track"><div class="progress-fill" style="width:${pct}%; background:${owe === 0 ? 'var(--emerald)' : 'var(--accent)'};"></div></div>
              <div class="row-between label-xxs">
                <span>${inv.due}</span>
                ${willTake ? `<span style="color:var(--accent); font-weight:600;">Спишеться: -${fmt(willTake.take)}</span>` : `<span>Сума: ${fmt(inv.total)}</span>`}
              </div>
            </div>
          `;
        }).join('')}
      </div>
      ${rem > 0 ? `
        <div class="card" style="padding:12px; display:flex; flex-direction:column; gap:9px;">
          <strong style="font-size:13px;">FIFO-калькулятор оплати</strong>
          <input class="input-field tabular" type="number" value="${fifoModalState.amount}" max="${rem}" oninput="fifoModalState.amount=parseInt(this.value,10)||0; renderSupplierModal();" />
          <div class="seg-control">
            <button class="seg-btn ${fifoModalState.method === 'cash' ? 'active' : ''}" onclick="fifoModalState.method='cash'; renderSupplierModal();">З живої каси</button>
            <button class="seg-btn ${fifoModalState.method === 'card' ? 'active' : ''}" onclick="fifoModalState.method='card'; renderSupplierModal();">З рахунку</button>
          </div>
          <button class="btn btn-accent" onclick="executeFifoPayment('${sup.id}', fifoModalState.amount, fifoModalState.method, 'invoice_photo'); closeModal();">
            Списати ${fmt(Math.min(rem, fifoModalState.amount))} по FIFO
          </button>
        </div>
      ` : ''}
    </div>
  `);
}

function openQrModal(staffId) {
  const st = state.staff.find(s => s.id === staffId);
  if (!st) return;
  const isClosing = st.status === 'on';
  openModal(`
    <div style="padding:14px 16px; border-bottom:1px solid var(--border);" class="row-between">
      <strong>QR-відмітка зміни</strong>
      <button onclick="closeModal()" style="background:none; border:none; color:var(--text-muted); font-size:18px; cursor:pointer;">✕</button>
    </div>
    <div style="padding:20px 16px; display:flex; flex-direction:column; align-items:center; gap:14px; text-align:center;">
      <div style="width:128px; height:128px; background:#FFFFFF; padding:12px; border-radius:18px; border:1px solid var(--border); display:grid; grid-template-columns:repeat(5,1fr); gap:4px;">
        ${Array.from({ length: 25 }).map((_, i) => `<div style="background:${(i * 7 + st.name.length) % 2 === 0 ? '#141619' : 'transparent'}; border-radius:2px;"></div>`).join('')}
      </div>
      <div><div style="font-size:15px; font-weight:700;">${st.name} • ${st.role}</div></div>
      <button class="btn ${isClosing ? 'btn-primary' : 'btn-emerald'}" onclick="toggleStaffCheckIn('${st.id}')">
        ${isClosing ? 'Підтвердити Чек-аут ✓' : 'Підтвердити Чек-ін ✓'}
      </button>
    </div>
  `);
}

function toggleStaffCheckIn(staffId) {
  const st = state.staff.find(s => s.id === staffId);
  if (!st) return;
  if (st.status === 'on') { st.status = 'closed'; toast(`${st.name}: зміну закрито ✓`); }
  else { st.status = 'on'; st.checkIn = nowTime(); if (st.accrued === 0) st.accrued = 1200; toast(`${st.name}: на зміні з ${st.checkIn} ✓`); }
  saveState(); closeModal(); render();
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
      <div class="label-xs">${st.name} (${st.role})</div>
      <input id="adv-amount" class="input-field tabular" type="number" value="1000" />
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
  const sum = parseInt(document.getElementById('adv-amount').value, 10);
  const isPersonal = !!document.getElementById('adv-personal')?.checked;
  if (!st || !sum || sum <= 0) return;
  st.advances += sum;
  if (!isPersonal) state.venues[st.venueId].cash -= sum;
  state.transactions.unshift({
    id: 'tx-' + Date.now(), venueId: st.venueId, date: isoDaysAgo(0), dateGroup: 'Сьогодні', time: nowTime(),
    type: 'staff_advance', amount: -sum, method: 'cash', channel: 'cash',
    funding: isPersonal ? 'personal' : 'cash_drawer',
    counterparty: `${st.name} (${st.role})`, counterpartyId: st.id,
    category: 'Аванс персоналу', source: 'shifts_module', externalId: 'shifts_adv_' + Date.now().toString().slice(-5),
    comment: isPersonal ? 'Аванс із особистих грошей' : 'Аванс із модуля Зміни'
  });
  saveState(); closeModal(); render();
  toast(`Аванс ${fmt(sum)} видано (${st.name}) ✓`);
}

function openPostShiftModal() {
  openModal(`
    <div style="padding:14px 16px; border-bottom:1px solid var(--border);" class="row-between">
      <strong>Термінова заміна</strong>
      <button onclick="closeModal()" style="background:none; border:none; color:var(--text-muted); font-size:18px; cursor:pointer;">✕</button>
    </div>
    <div style="padding:16px; display:flex; flex-direction:column; gap:10px;">
      <input id="rep-role" class="input-field" value="Бариста на підміну" />
      <input id="rep-time" class="input-field" value="Завтра, 09:00–17:00" />
      <input id="rep-rate" class="input-field tabular" type="number" value="1350" />
      <button class="btn btn-accent" onclick="submitPostShift()">Опублікувати запит</button>
    </div>
  `);
}

function submitPostShift() {
  const role = document.getElementById('rep-role').value.trim() || 'Помічник';
  const time = document.getElementById('rep-time').value.trim() || 'Сьогодні';
  const rate = parseInt(document.getElementById('rep-rate').value, 10) || 1200;
  state.openReplacements.unshift({ id: 'rep-' + Date.now(), venueId: activeVenueId(), role, time, rate, acceptedBy: null });
  saveState(); closeModal(); render();
  toast('Запит на заміну опубліковано ✓');
}

function simulateAcceptReplacement(repId) {
  const r = state.openReplacements.find(x => x.id === repId);
  if (!r) return;
  r.acceptedBy = 'Анна К. (рейтинг 4.9★)';
  saveState(); render();
  toast('Заміну підтверджено: Анна К. ✓');
}

function setPosLevel(lvl) { state.posLevels[activeVenueId()] = lvl; saveState(); render(); toast('Рівень POS оновлено ✓'); }

function syncPosNow() {
  const vId = activeVenueId();
  const extId = `poster_sync_${vId}_${isoDaysAgo(0).replace(/-/g, '')}`;
  if (state.importedExternalIds.includes(extId)) { toast('Дані вже актуальні (дедуплікація по external_id) ✓'); return; }
  state.importedExternalIds.push(extId);
  state.venues[vId].cash += 3400;
  state.venues[vId].card += 5200;
  state.transactions.unshift({
    id: 'tx-' + Date.now(), venueId: vId, date: isoDaysAgo(0), dateGroup: 'Сьогодні', time: nowTime(),
    type: 'income', amount: 8600, method: 'card', channel: 'card', funding: 'cash_drawer',
    counterparty: 'Poster API • Вечірній зріз', counterpartyId: 'pos_sync',
    category: 'Виручка POS', source: 'pos_api', externalId: extId,
    comment: 'Синхронізовано: 3 400 ₴ готівка + 5 200 ₴ термінал'
  });
  saveState(); render();
  toast('Синхронізовано з Poster API: +8 600 ₴ ✓');
}

function toggleModule(key) {
  state.modules[key] = !state.modules[key];
  if (key === 'shifts' && !state.modules.shifts && state.tab === 'shifts') state.tab = 'kasa';
  saveState(); render();
}

function downloadExport(format) {
  const txs = state.venue === 'all' ? state.transactions : state.transactions.filter(t => t.venueId === state.venue);
  let content = '', mime = '', ext = '';
  if (format === 'csv') {
    const header = 'id,venue_id,date,time,type,counterparty,amount,channel,funding,source,external_id\n';
    const rows = txs.map(t => `${t.id},${t.venueId},${t.date || t.dateGroup},${t.time},${t.type},"${t.counterparty}",${t.amount},${t.channel || t.method},${t.funding || 'cash_drawer'},${t.source},${t.externalId}`).join('\n');
    content = '\uFEFF' + header + rows;
    mime = 'text/csv;charset=utf-8;';
    ext = 'csv';
  } else {
    content = JSON.stringify({ exported_at: new Date().toISOString(), transactions: txs, suppliers: getSuppliers() }, null, 2);
    mime = 'application/json;charset=utf-8;';
    ext = 'json';
  }
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `waard_register_${activeVenueId()}.${ext}`;
  a.click();
  URL.revokeObjectURL(url);
  toast(`Реєстр вивантажено (.${ext}) ✓`);
}

function openPulseModal() {
  const w = calcWallet();
  const vId = activeVenueId();
  const closed = state.dayClosed[vId];
  openModal(`
    <div style="padding:14px 16px; border-bottom:1px solid var(--border);" class="row-between">
      <div><strong>Вечірній пульс • 22:00</strong><div class="label-xxs">${state.venue === 'all' ? 'Усі точки' : state.venues[vId].name}</div></div>
      <button onclick="closeModal()" style="background:none; border:none; color:var(--text-muted); font-size:18px; cursor:pointer;">✕</button>
    </div>
    <div style="padding:16px; overflow-y:auto; display:flex; flex-direction:column; gap:12px;">
      <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px;">
        <div style="background:var(--bg-subtle); padding:10px; border-radius:12px;">
          <div class="label-xxs">Живий кеш у касі</div>
          <strong class="tabular" style="font-size:15px;">${fmt(w.cash)}</strong>
        </div>
        <div style="background:var(--bg-subtle); padding:10px; border-radius:12px;">
          <div class="label-xxs">Позакасові витрати</div>
          <strong class="tabular" style="font-size:15px;">-${fmt(w.todayOffPos)}</strong>
        </div>
        <div style="background:var(--bg-subtle); padding:10px; border-radius:12px;">
          <div class="label-xxs">Доставка очікує</div>
          <strong class="tabular" style="font-size:15px; color:var(--accent);">${fmt(w.deliveryPending)}</strong>
        </div>
        <div style="background:var(--bg-subtle); padding:10px; border-radius:12px;">
          <div class="label-xxs">Записів «Уточнити»</div>
          <strong class="tabular" style="font-size:15px; color:${w.unknownCount > 0 ? 'var(--accent)' : 'var(--emerald)'};">${w.unknownCount}</strong>
        </div>
      </div>
      <button class="btn ${closed ? 'btn-subtle' : 'btn-emerald'}" onclick="closeDayPulse()">
        ${closed ? 'День вже закрито ✓' : 'День зійшовся • Закрити ✓'}
      </button>
    </div>
  `);
}

function closeDayPulse() {
  state.dayClosed[activeVenueId()] = true;
  saveState(); closeModal(); render();
  toast('День зійшовся і закрито! ✓');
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

  document.getElementById('pulse-dot').style.display = state.dayClosed[activeVenueId()] ? 'none' : 'block';
  renderNav();

  const main = document.getElementById('main-content');
  if (state.tab === 'kasa') main.innerHTML = viewKasa();
  else if (state.tab === 'debts') main.innerHTML = viewDebts();
  else if (state.tab === 'shifts') main.innerHTML = viewShifts();
  else main.innerHTML = viewLinks();
}

window.addEventListener('online', () => {
  if (state.offlineQueue && state.offlineQueue.length) {
    state.offlineQueue = [];
    saveState();
    toast('Офлайн-черга синхронізована ✓');
  }
  render();
});
window.addEventListener('offline', render);

initPwaManifestAndIcons();
initInstallBanner();
render();
