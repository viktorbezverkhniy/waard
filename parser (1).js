// =========================================================================
// УКРАЇНСЬКИЙ BATCH NLP-ПАРСЕР + WEB SPEECH API (uk-UA)
// =========================================================================

const VOICE_SYNONYMS = {
  'село': 'сало',
  'олівці': 'оливки',
  'олівки': 'оливки',
  'помідор': 'томати',
  'помідори': 'томати',
  'помідорів': 'томати',
  'огірки': 'огірок',
  'огірків': 'огірок'
};

const VOICE_STOP_WORDS = [
  'купив', 'купила', 'взяв', 'взяла', 'потратив', 'потратила', 'витратив', 'витратила',
  'заплатив', 'заплатила', 'оплатив', 'оплатила', 'віддав', 'віддала', 'привезли', 'поставили',
  'закрив', 'закрила', 'погасив', 'погасила', 'розрахувався', 'розрахувалася',
  'видав', 'видала', 'забрав', 'забрала', 'на базарі', 'на ринку', 'на кухню', 'на бар',
  'в борг', 'у борг', 'борг', 'накладна', 'відстрочка', 'на реалізацію', 'під реалізацію',
  'готівкою', 'готівка', 'кеш', 'налом', 'карткою', 'картка', 'термінал', 'рахунок',
  'безнал', 'переказ', 'переказом', 'доставка', 'glovo', 'bolt', 'choice',
  'з каси', 'в касу', 'з особистих', 'особисті', 'власні', 'мої гроші', 'собі', 'на себе',
  'вчора', 'сьогодні', 'аванс', 'зарплата', 'зміна', 'зміну', 'ще', 'а також', 'і ще',
  'грн', 'гривень', 'гривні', 'гривня', 'за', 'по'
];

function applyVoiceSynonyms(text) {
  let out = text || '';
  for (const [wrong, right] of Object.entries(VOICE_SYNONYMS)) {
    out = out.replace(new RegExp('\\b' + wrong + '\\b', 'gi'), right);
  }
  return out;
}

function detectChannelFromText(cleanLower) {
  if (/glovo|bolt|choice|доставк|курєр/.test(cleanLower)) return 'delivery';
  if (/картк|термінал|безнал|apple pay|google pay/.test(cleanLower)) return 'card';
  if (/переказ|рахунок|iban|банк/.test(cleanLower)) return 'transfer';
  if (/готівк|кеш|налом|з каси|в касу/.test(cleanLower)) return 'cash';
  return 'unknown';
}

function detectExpenseCategory(cleanLower) {
  if (/оливк|сир|соус|хліб|яйц|масло|борошн|цукор|спеці|риб|лосос|креветк|паст|макарон|олі|тунец|бекон|шинк|гриб|печериц|продукт|кухн|овоч|томат|огірок|зелен|фрукт|лимон|молок|вершк|мяс|курк|сал[оа]|лід|сироп|мандарин/.test(cleanLower)) {
    return 'Продукти';
  }
  if (/серветк|хімі|миюч|пакет|фольг|пергамент|рукавичк|губк|папір|госп|стакан/.test(cleanLower)) {
    return 'Господарчі';
  }
  if (/таксі|такси|доставк|курєр|пальн|бензин/.test(cleanLower)) {
    return 'Логістика';
  }
  return 'Інше';
}

function extractCleanItemLabel(rawText) {
  let s = applyVoiceSynonyms(rawText || '')
    .replace(/\d+(?:[.,]\d+)?\s*(к|k|тис\b|тисяч)/gi, ' ')
    .replace(/\d+(?:[.,]\d+)?\s*(кг|л|шт|ящ)\b/gi, ' ')
    .replace(/\d[\d\s]*\d|\d+/g, ' ');
  for (const w of VOICE_STOP_WORDS) {
    s = s.replace(new RegExp('(^|\\s)' + w + '(?=\\s|$)', 'gi'), ' ');
  }
  s = s.replace(/[.,;:!?()«»"']+/g, ' ').replace(/\s+/g, ' ').trim();
  return s ? capitalize(s) : '';
}

function extractQtyAndAmount(text) {
  const lower = normUk(text);
  let qty = null, unit = null, unitPrice = null, amount = 0;

  // "2 кг по 80" або "2 по 80"
  const mulMatch = lower.match(/(\d+(?:[.,]\d+)?)\s*(кг|л|шт|ящ)?[^0-9]{0,22}\bпо\s*(\d+(?:[.,]\d+)?)/);
  if (mulMatch) {
    qty = parseFloat(mulMatch[1].replace(',', '.'));
    unit = mulMatch[2] || 'шт';
    unitPrice = parseFloat(mulMatch[3].replace(',', '.'));
    amount = Math.round(qty * unitPrice);
    return { qty, unit, unitPrice, amount, missingAmount: amount <= 0 };
  }

  // "5 кг 900" або "5 кг за 900 грн"
  const qtyTotalMatch = lower.match(/(\d+(?:[.,]\d+)?)\s*(кг|л|шт|ящ)\s+(?:за\s+)?(\d+(?:[.,]\d+)?)(\s*(?:к|k|тис\b|тисяч))?/);
  if (qtyTotalMatch) {
    qty = parseFloat(qtyTotalMatch[1].replace(',', '.'));
    unit = qtyTotalMatch[2];
    let tot = parseFloat(qtyTotalMatch[3].replace(',', '.'));
    if (qtyTotalMatch[4]) tot *= 1000;
    amount = Math.round(tot);
    unitPrice = qty > 0 ? Math.round(amount / qty) : null;
    return { qty, unit, unitPrice, amount, missingAmount: amount <= 0 };
  }

  // "1.5к", "2 тис"
  const kMatch = lower.match(/(\d+(?:[.,]\d+)?)\s*(к|k|тис\b|тисяч)/);
  if (kMatch) {
    const num = parseFloat(kMatch[1].replace(',', '.'));
    if (!isNaN(num) && num > 0) amount = Math.round(num * 1000);
  } else {
    const nums = lower.match(/\d+(?:[.,]\d+)?/g);
    if (nums && nums.length) {
      amount = Math.round(parseFloat(nums[nums.length - 1].replace(',', '.')));
    }
  }

  // Підсвітка, якщо сказали "грн" без цифри перед ним
  const missingGrnNumber = /(^|\s)(?:за\s+)?(?:грн|гривень|гривні)(?=\s|$)/.test(lower) && !/\d+(?:[.,]\d+)?\s*(?:к|k|тис|тисяч)?\s*(?:грн|гривень|гривні)/.test(lower);
  const missingAmount = amount <= 0 || missingGrnNumber;

  return { qty, unit, unitPrice, amount: missingGrnNumber && amount <= 0 ? 0 : amount, missingAmount };
}

function matchExplicitSupplier(cleanLower) {
  return state.suppliers.find(s => {
    const cleanName = normUk(s.name);
    if (cleanLower.includes(cleanName)) return true;
    return (s.aliases || []).some(alias => cleanLower.includes(normUk(alias)));
  }) || null;
}

function matchExplicitStaff(cleanLower) {
  return state.staff.find(st => {
    const cleanName = normUk(st.name);
    if (cleanLower.includes(cleanName)) return true;
    return (st.aliases || []).some(alias => cleanLower.includes(normUk(alias)));
  }) || null;
}

function parseSingleChunk(chunk, sharedDateGroup) {
  const text = (chunk || '').trim();
  if (!text) return null;
  const normalized = applyVoiceSynonyms(text);
  const cleanLower = normUk(normalized);

  const { qty, unit, unitPrice, amount, missingAmount } = extractQtyAndAmount(normalized);
  const channel = detectChannelFromText(cleanLower);
  const funding = /з особист|особисті|мої гроші|сам дав|віктор дав/.test(cleanLower) ? 'personal' : 'cash_drawer';
  const dateGroup = /\bвчора\b/.test(cleanLower) ? 'Вчора' : sharedDateGroup;

  const matchedSup = matchExplicitSupplier(cleanLower);
  const matchedStaff = matchExplicitStaff(cleanLower);
  const isTaxi = /таксі|такси/.test(cleanLower);
  const isFreelance = /фріланс|підмін/.test(cleanLower);

  let itemLabel = extractCleanItemLabel(normalized);
  if (isTaxi && !/таксі/i.test(itemLabel)) itemLabel = itemLabel ? `Таксі • ${itemLabel}` : 'Таксі';

  const hasDebtRepayWords = /(закрив|закрила|віддав|віддала|оплатив|оплатила)\s+борг|погасив|погасила|розрахувався\s+з|розрахувалася\s+з/.test(cleanLower);
  const hasNewDebtWords = /\b(в борг|у борг|накладна|відстрочка|на реалізацію|під реалізацію)\b/.test(cleanLower) || (/\bборг\b/.test(cleanLower) && !hasDebtRepayWords);
  const hasAdvanceWords = isFreelance || /\b(аванс|зарплат|зміна|зміну|мийк)\b/.test(cleanLower) || (/\b(видав|видала)\b/.test(cleanLower) && !!matchedStaff);
  const hasOwnerDrawWords = /(забрав\s+собі|забрала\s+собі|вилучення|на\s+себе)/.test(cleanLower);

  let type = 'expense';
  let category = detectExpenseCategory(cleanLower);
  let counterpartyId = 'cp_direct_' + category.toLowerCase();
  let counterpartyName = `Закупівля • ${category}`;
  let note = itemLabel || text;
  let needsSupplierConfirm = false;

  if (hasOwnerDrawWords) {
    type = 'owner_draw';
    category = 'Вилучення власника';
    counterpartyId = 'owner_self';
    counterpartyName = 'Власник (особисте)';
    note = itemLabel || 'Вилучення з каси';
  } else if (hasAdvanceWords) {
    type = 'staff_advance';
    category = isFreelance ? 'Фріланс / зміна' : 'Аванс персоналу';
    const st = matchedStaff || getStaff()[0] || state.staff[0];
    counterpartyId = matchedStaff ? st.id : 'freelance';
    counterpartyName = matchedStaff ? `${st.name} (${st.role})` : (itemLabel || 'Фріланс');
    note = isFreelance ? (itemLabel || 'Фріланс / підміна') : 'Аванс персоналу';
  } else if (hasDebtRepayWords) {
    type = 'debt_payment';
    category = 'Погашення FIFO';
    if (matchedSup) {
      counterpartyId = matchedSup.id;
      counterpartyName = matchedSup.name;
    } else {
      counterpartyId = '';
      counterpartyName = 'Оберіть постачальника';
      needsSupplierConfirm = true;
    }
  } else if (hasNewDebtWords) {
    type = 'new_debt';
    category = 'Накладна в борг';
    if (matchedSup) {
      counterpartyId = matchedSup.id;
      counterpartyName = matchedSup.name;
    } else {
      counterpartyId = 'new_supplier';
      counterpartyName = `Постачальник • ${itemLabel || 'Новий'}`;
      needsSupplierConfirm = true;
    }
  }

  return {
    keep: true,
    rawText: text,
    type,
    amount: amount || 0,
    missingAmount,
    qty,
    unit,
    unitPrice,
    method: channel === 'card' || channel === 'transfer' ? 'card' : 'cash',
    channel,
    funding,
    dateGroup,
    counterpartyId,
    counterpartyName,
    category,
    note,
    needsSupplierConfirm,
    venueId: activeVenueId(),
    externalId: 'voice_' + Date.now().toString().slice(-6) + '_' + Math.random().toString(36).slice(2, 5),
    createdAt: new Date().toISOString()
  };
}

function parseVoiceCommand(rawText) {
  const batch = parseVoiceBatch(rawText);
  return batch[0] || null;
}

function parseVoiceBatch(rawText) {
  const text = (rawText || '').trim();
  if (!text) return [];
  const sharedDateGroup = /\bвчора\b/i.test(text) ? 'Вчора' : 'Сьогодні';
  const chunks = text.split(/,|;|\n|\bі ще\b|\bа також\b/i).map(c => c.trim()).filter(Boolean);
  return chunks.map(c => parseSingleChunk(c, sharedDateGroup)).filter(Boolean);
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
      ui.voiceParsed = ui.voiceBatch[0] || null;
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
  ui.voiceParsed = ui.voiceBatch[0] || null;
  renderVoicePreviewOnly();
}

function triggerVoicePreset(phrase) {
  ui.voiceFallbackHint = '';
  ui.voiceText = phrase;
  ui.voiceBatch = parseVoiceBatch(phrase);
  ui.voiceParsed = ui.voiceBatch[0] || null;
  renderSheet();
}

function switchParsedType(idx, newType) {
  const p = ui.voiceBatch[idx];
  if (!p) return;
  p.type = newType;
  p.needsSupplierConfirm = false;

  if (newType === 'expense') {
    p.category = detectExpenseCategory(normUk(p.note || p.rawText));
    p.counterpartyId = 'cp_direct_' + p.category.toLowerCase();
    p.counterpartyName = `Закупівля • ${p.category}`;
  } else if (newType === 'new_debt') {
    p.category = 'Накладна в борг';
    const mSup = matchExplicitSupplier(normUk(p.rawText));
    if (mSup) {
      p.counterpartyId = mSup.id;
      p.counterpartyName = mSup.name;
    } else {
      p.counterpartyId = 'new_supplier';
      p.counterpartyName = `Постачальник • ${p.note || 'Новий'}`;
      p.needsSupplierConfirm = true;
    }
  } else if (newType === 'debt_payment') {
    p.category = 'Погашення FIFO';
    const mSup = matchExplicitSupplier(normUk(p.rawText));
    if (mSup) {
      p.counterpartyId = mSup.id;
      p.counterpartyName = mSup.name;
    } else {
      p.counterpartyId = '';
      p.counterpartyName = 'Оберіть постачальника';
      p.needsSupplierConfirm = true;
    }
  } else if (newType === 'staff_advance') {
    p.category = 'Аванс персоналу';
    const st = matchExplicitStaff(normUk(p.rawText)) || getStaff()[0] || state.staff[0];
    p.counterpartyId = st.id;
    p.counterpartyName = `${st.name} (${st.role})`;
  } else if (newType === 'owner_draw') {
    p.category = 'Вилучення власника';
    p.counterpartyId = 'owner_self';
    p.counterpartyName = 'Власник (особисте)';
  }
  renderVoicePreviewOnly();
}

function pickSupplierForVoice(idx, supId) {
  const p = ui.voiceBatch[idx];
  if (!p) return;
  if (supId === 'new_supplier') {
    p.counterpartyId = 'new_supplier';
    p.counterpartyName = `Постачальник • ${p.note || 'Новий'}`;
    p.needsSupplierConfirm = true;
  } else {
    const sup = state.suppliers.find(s => s.id === supId);
    if (sup) {
      p.counterpartyId = sup.id;
      p.counterpartyName = sup.name;
      p.needsSupplierConfirm = false;
    }
  }
  renderVoicePreviewOnly();
}

function commitVoiceBatch() {
  const items = (ui.voiceBatch || []).filter(p => p.keep);
  if (!items.length) {
    toast('Оберіть хоча б одну операцію');
    return;
  }

  let savedCount = 0;
  for (const p of items) {
    if (!p.amount || p.amount <= 0) {
      toast(`Перевір суму для «${p.note || p.rawText}»`);
      return;
    }
    const ch = p.channel || 'unknown';
    const funding = p.funding || 'cash_drawer';
    const dateStr = p.dateGroup === 'Вчора' ? isoDaysAgo(1) : isoDaysAgo(0);

    if (p.type === 'debt_payment') {
      if (!p.counterpartyId) {
        toast('Оберіть постачальника для списання FIFO');
        return;
      }
      executeFifoPayment(p.counterpartyId, p.amount, ch === 'cash' ? 'cash' : 'card', 'voice', p.note || p.rawText, ch, funding);
      savedCount++;
      continue;
    }

    if (p.type === 'new_debt') {
      let sup = state.suppliers.find(s => s.id === p.counterpartyId);
      if (!sup) {
        const newId = 'sup-' + Date.now() + '-' + savedCount;
        const newName = p.counterpartyName || `Постачальник • ${p.note || 'Новий'}`;
        sup = {
          id: newId,
          venueId: p.venueId,
          name: newName,
          aliases: p.note ? [normUk(p.note)] : [],
          priceAlert: null,
          invoices: []
        };
        state.suppliers.unshift(sup);
      }
      const num = 'НК-' + Math.floor(400 + Math.random() * 500);
      sup.invoices.push({
        id: 'inv-' + Date.now() + '-' + savedCount,
        num,
        date: p.dateGroup || 'Сьогодні',
        due: 'В межах строку',
        overdue: false,
        total: p.amount,
        paid: 0
      });
      savedCount++;
      continue;
    }

    if (p.type === 'staff_advance') {
      const st = state.staff.find(s => s.id === p.counterpartyId);
      const vId = st ? st.venueId : p.venueId;
      if (st) st.advances += p.amount;
      if (funding !== 'personal' && ch === 'cash') state.venues[vId].cash -= p.amount;
      else if (funding !== 'personal' && ch === 'card') state.venues[vId].card -= p.amount;
      const txId = 'tx-' + Date.now() + '-' + savedCount;
      state.transactions.unshift({
        id: txId,
        venueId: vId,
        date: dateStr,
        dateGroup: p.dateGroup || 'Сьогодні',
        time: nowTime(),
        type: 'staff_advance',
        amount: -p.amount,
        method: ch === 'cash' ? 'cash' : 'card',
        channel: ch,
        funding,
        qty: p.qty,
        unit: p.unit,
        unitPrice: p.unitPrice,
        counterparty: p.counterpartyName,
        counterpartyId: p.counterpartyId,
        category: p.category || 'Аванс персоналу',
        source: 'voice',
        externalId: p.externalId,
        comment: p.note || p.rawText
      });
      if (!navigator.onLine) state.offlineQueue.push(txId);
      savedCount++;
      continue;
    }

    // Expense або Owner Draw
    if (funding !== 'personal') {
      if (ch === 'cash') state.venues[p.venueId].cash -= p.amount;
      else if (ch === 'card') state.venues[p.venueId].card -= p.amount;
    }
    const txId = 'tx-' + Date.now() + '-' + savedCount;
    state.transactions.unshift({
      id: txId,
      venueId: p.venueId,
      date: dateStr,
      dateGroup: p.dateGroup || 'Сьогодні',
      time: nowTime(),
      type: p.type,
      amount: -p.amount,
      method: ch === 'cash' ? 'cash' : 'card',
      channel: ch,
      funding,
      qty: p.qty,
      unit: p.unit,
      unitPrice: p.unitPrice,
      counterparty: p.counterpartyName,
      counterpartyId: p.counterpartyId,
      category: p.category,
      source: 'voice',
      externalId: p.externalId,
      comment: p.note || p.rawText
    });
    if (!navigator.onLine) state.offlineQueue.push(txId);
    savedCount++;
  }

  saveState();
  ui.voiceText = '';
  ui.voiceBatch = [];
  ui.voiceParsed = null;
  closeSheet();
  render();
  toast(savedCount > 1 ? `Збережено операцій: ${savedCount} ✓` : 'Операцію збережено ✓');
}
