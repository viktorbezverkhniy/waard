// =========================================================================
// ЖОРСТКИЙ УКРАЇНСЬКИЙ NLP-ПАРСЕР + WEB SPEECH API (uk-UA)
// =========================================================================

function extractUkrainianAmount(text) {
  const lower = normUk(text);
  // Підтримка "1.5к", "2к", "3 тис"
  const kMatch = lower.match(/(\d+(?:[.,]\d+)?)\s*(к|k|тис\b|тисяч)/);
  if (kMatch) {
    const num = parseFloat(kMatch[1].replace(',', '.'));
    if (!isNaN(num) && num > 0) return Math.round(num * 1000);
  }
  // Звичайне число з можливими пробілами
  const numMatch = lower.match(/(\d[\d\s]{0,7}\d|\d+)/);
  if (numMatch) {
    const cleaned = parseInt(numMatch[1].replace(/\s+/g, ''), 10);
    if (!isNaN(cleaned) && cleaned > 0) return cleaned;
  }
  return 0;
}

function detectExpenseCategory(cleanLower) {
  if (/оливк|сир|соус|хліб|яйц|масло|борошн|цукор|спеці|риб|лосос|креветк|паст|макарон|олі|тунец|бекон|шинк|гриб|печериц|продукт|кухн|овоч|зелен|фрукт|лимон|молок|вершк|мяс|курк|лід|сироп/.test(cleanLower)) {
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
  let s = (rawText || '')
    .replace(/\d+(?:[.,]\d+)?\s*(к|k|тис\b|тисяч)/gi, ' ')
    .replace(/\d[\d\s]*\d|\d+/g, ' ')
    .replace(/\b(грн|гривень|гривні|гривня|готівкою|готівка|карткою|картка|термінал|з каси|в касу|купив|купила|взяв|взяла|привезли|поставили|оплатив|оплатила|закрив|закрила|погасив|погасила|віддав|віддала|розрахувався|розрахувалася|видав|видала|забрав|забрала|в борг|у борг|борг|накладна|на реалізацію|під реалізацію|відстрочка|на кухню|на бар|аванс|зарплата|зміна|собі|особисті|вилучення|на себе)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return s ? capitalize(s) : '';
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

function parseVoiceCommand(rawText) {
  const text = (rawText || '').trim();
  if (!text) return null;
  const cleanLower = normUk(text);
  const amount = extractUkrainianAmount(text);
  const method = /картк|термінал|рахунок|безнал|переказ|банк/.test(cleanLower) ? 'card' : 'cash';

  const matchedSup = matchExplicitSupplier(cleanLower);
  const matchedStaff = matchExplicitStaff(cleanLower);
  const itemLabel = extractCleanItemLabel(text);

  const hasDebtRepayWords = /(закрив|закрила|віддав|віддала|оплатив|оплатила)\s+борг|погасив|погасила|розрахувався\s+з|розрахувалася\s+з/.test(cleanLower);
  const hasNewDebtWords = /\b(в борг|у борг|накладна|відстрочка|на реалізацію|під реалізацію)\b/.test(cleanLower) || (/\bборг\b/.test(cleanLower) && !hasDebtRepayWords);
  const hasAdvanceWords = /\b(аванс|зарплат|зміна|зміну)\b/.test(cleanLower) || (/\b(видав|видала)\b/.test(cleanLower) && !!matchedStaff);
  const hasOwnerDrawWords = /(забрав\s+собі|забрала\s+собі|вилучення|особисті|на\s+себе)/.test(cleanLower);

  let type = 'expense';
  let category = detectExpenseCategory(cleanLower);
  let counterpartyId = 'cp_' + category.toLowerCase();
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
    category = 'Аванс персоналу';
    const st = matchedStaff || getStaff()[0] || state.staff[0];
    counterpartyId = st.id;
    counterpartyName = `${st.name} (${st.role})`;
    note = 'Аванс персоналу';
  } else if (hasDebtRepayWords) {
    type = 'debt_payment';
    category = 'Погашення FIFO';
    if (matchedSup) {
      counterpartyId = matchedSup.id;
      counterpartyName = matchedSup.name;
      needsSupplierConfirm = false;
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
      needsSupplierConfirm = false;
    } else {
      counterpartyId = 'new_supplier';
      counterpartyName = `Постачальник • ${itemLabel || 'Новий'}`;
      needsSupplierConfirm = true;
    }
  } else {
    type = 'expense';
    counterpartyId = 'cp_direct_' + category.toLowerCase();
    counterpartyName = `Закупівля • ${category}`;
    note = itemLabel || text;
  }

  return {
    rawText: text,
    type,
    amount: amount || 0,
    method,
    counterpartyId,
    counterpartyName,
    category,
    note,
    needsSupplierConfirm,
    venueId: activeVenueId(),
    externalId: 'voice_' + Date.now().toString().slice(-6),
    createdAt: new Date().toISOString()
  };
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
      ui.voiceParsed = parseVoiceCommand(transcript);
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
  ui.voiceParsed = parseVoiceCommand(val);
  renderVoicePreviewOnly();
}

function triggerVoicePreset(phrase) {
  ui.voiceFallbackHint = '';
  ui.voiceText = phrase;
  ui.voiceParsed = parseVoiceCommand(phrase);
  renderSheet();
}

function switchParsedType(newType) {
  if (!ui.voiceParsed) return;
  const p = ui.voiceParsed;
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

function pickSupplierForVoice(supId) {
  if (!ui.voiceParsed) return;
  if (supId === 'new_supplier') {
    ui.voiceParsed.counterpartyId = 'new_supplier';
    ui.voiceParsed.counterpartyName = `Постачальник • ${ui.voiceParsed.note || 'Новий'}`;
    ui.voiceParsed.needsSupplierConfirm = true;
  } else {
    const sup = state.suppliers.find(s => s.id === supId);
    if (sup) {
      ui.voiceParsed.counterpartyId = sup.id;
      ui.voiceParsed.counterpartyName = sup.name;
      ui.voiceParsed.needsSupplierConfirm = false;
    }
  }
  renderVoicePreviewOnly();
}

function updateVoiceStaff(stId) {
  const st = state.staff.find(s => s.id === stId);
  if (st && ui.voiceParsed) {
    ui.voiceParsed.counterpartyId = st.id;
    ui.voiceParsed.counterpartyName = `${st.name} (${st.role})`;
    renderVoicePreviewOnly();
  }
}

function commitVoiceParsed() {
  const p = ui.voiceParsed;
  if (!p || !p.amount || p.amount <= 0) {
    toast('Вкажіть суму більшу за 0 ₴');
    return;
  }

  if (p.type === 'debt_payment') {
    if (!p.counterpartyId) {
      toast('Оберіть постачальника для списання FIFO');
      return;
    }
    executeFifoPayment(p.counterpartyId, p.amount, p.method, 'voice', p.note || p.rawText);
    ui.voiceText = '';
    ui.voiceParsed = null;
    closeSheet();
    return;
  }

  if (p.type === 'new_debt') {
    let sup = state.suppliers.find(s => s.id === p.counterpartyId);
    if (!sup) {
      const newId = 'sup-' + Date.now();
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
      id: 'inv-' + Date.now(), num, date: 'Сьогодні', due: 'В межах строку', overdue: false, total: p.amount, paid: 0
    });
    saveState();
    ui.voiceText = '';
    ui.voiceParsed = null;
    closeSheet();
    render();
    toast(`Накладну ${num} (${fmt(p.amount)}) додано в борг: ${sup.name} ✓`);
    return;
  }

  if (p.type === 'staff_advance') {
    const st = state.staff.find(s => s.id === p.counterpartyId);
    const vId = st ? st.venueId : p.venueId;
    if (st) st.advances += p.amount;
    state.venues[vId][p.method] -= p.amount;
    state.transactions.unshift({
      id: 'tx-' + Date.now(), venueId: vId, dateGroup: 'Сьогодні', time: nowTime(),
      type: 'staff_advance', amount: -p.amount, method: p.method,
      counterparty: p.counterpartyName, counterpartyId: p.counterpartyId,
      category: 'Аванс персоналу', source: 'voice', externalId: p.externalId,
      comment: p.note || p.rawText
    });
    saveState();
    ui.voiceText = '';
    ui.voiceParsed = null;
    closeSheet();
    render();
    toast(`Аванс ${fmt(p.amount)} видано (${p.counterpartyName}) ✓`);
    return;
  }

  // Expense або Owner Draw
  state.venues[p.venueId][p.method] -= p.amount;
  state.transactions.unshift({
    id: 'tx-' + Date.now(), venueId: p.venueId, dateGroup: 'Сьогодні', time: nowTime(),
    type: p.type, amount: -p.amount, method: p.method,
    counterparty: p.counterpartyName, counterpartyId: p.counterpartyId,
    category: p.category, source: 'voice', externalId: p.externalId,
    comment: p.note || p.rawText
  });
  saveState();
  ui.voiceText = '';
  ui.voiceParsed = null;
  closeSheet();
  render();
  toast(`Списано ${fmt(p.amount)} (${p.note || p.category}) ✓`);
}
