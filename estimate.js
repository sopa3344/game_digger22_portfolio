'use strict';

// Exactly one scope per game, event or shoot. The three web deliverables are independent.
function calculatePrice(items) {
  const picked = items.filter(item => item.checked);
  if (!picked.length) return null;
  const won = value => (value / 10000).toLocaleString('ko-KR') + '만 원';
  const total = picked.reduce((sum, item) => sum + item.price, 0);
  const parts = picked.map(item => ({name: item.label, amount: won(item.price)}));
  return {
    total, parts, formatted: won(total),
    services: [...new Set(picked.map(item => item.service))].join(', '),
    lines: parts.map(part => part.name + '  ' + part.amount)
  };
}

function initEstimate(onChange) {
  const estimator = document.querySelector('#estimate');
  const inputs = [...estimator.querySelectorAll('input[data-price]')];
  const output = estimator.querySelector('output');
  const startOver = estimator.querySelector('#start-over');
  const detail = document.querySelector('.contact-quote');
  const continueLink = estimator.querySelector('[data-to-contact]');
  const clearButtons = [...estimator.querySelectorAll('[data-clear]')];
  const downloads = [...document.querySelectorAll('[data-download-quote]')];
  const notices = [...document.querySelectorAll('.pdf-message')];
  let generating = false;
  function enableDownloads(selected) {
    downloads.forEach(button => { button.disabled = generating || !selected; });
  }
  const products = [...document.querySelectorAll('[data-product]')].map(el => ({
    ...el.dataset, keys: el.dataset.costs.split(' ')
  }));
  const current = () => {
    const quote = calculatePrice(inputs.map(el => ({
    checked: el.checked,
    price: Number(el.dataset.price),
    label: el.dataset.label,
    service: el.closest('fieldset').dataset.title
    })));
    if (!quote) return null;
    const selection = inputs.filter(el => el.checked).map(el => el.value);
    // A package has a single fixed scope. Never show its deadline for a custom quote.
    const pack = products.find(p => p.keys.length === selection.length &&
      p.keys.every(key => selection.includes(key)));
    if (pack) {
      quote.pack = pack;
      quote.services = pack.name;
      quote.schedule = pack.prep + ' ' + pack.days;
    }
    // Keep the bundled links when another service is added to the exhibition.
    const expo = products.find(p => p.product === 'expo');
    if (expo && expo.keys.every(key => selection.includes(key))) {
      quote.bonus = '인터뷰한 세 팀의 부스별 링크와 QR 이미지 3종 포함';
      quote.parts[selection.indexOf('map')].included = quote.bonus;
      quote.lines.push(quote.bonus);
      if (!pack) quote.lines.push('추가 작업을 포함한 일정은 별도 협의');
    }
    return quote;
  };
  function refresh() {
    const quote = current();
    const active = !!quote;
    estimator.classList.toggle('selected',active);
    output.textContent = active ? quote.formatted + '부터' : '항목을 선택하세요';
    startOver.disabled = !active;
    enableDownloads(active);
    notices.forEach(notice => notice.textContent = '');
    continueLink.textContent = active ? '이 견적으로 문의 ↓' : '협업 문의 ↓';
    detail.hidden = !active;
    const packName = quote?.pack?.name;
    const label = estimator.querySelector('[data-package-label]');
    label.textContent = packName || '';
    label.hidden = !packName;
    detail.querySelector('[data-chosen]').textContent = packName || '선택한 작업';
    const schedule = detail.querySelector('[data-schedule]');
    schedule.hidden = !packName && !quote?.bonus;
    schedule.textContent = [quote?.schedule, quote?.bonus,
      !packName && quote?.bonus && '추가 작업을 포함한 일정은 별도 협의'].filter(Boolean).join(' / ');
    document.querySelector('.no-quote').hidden = active;
    document.querySelector('[data-contact-total]').textContent = active ? '예상 시작가 ' + quote.formatted + ' (세금과 실비 별도)' : '';
    for (const clear of clearButtons) {
      clear.disabled = !clear.closest('fieldset').querySelector('input:checked');
    }
    document.querySelectorAll('[data-cost-list]').forEach(target => {
      target.replaceChildren();
      if (!active) return;
      for (const part of quote.parts) {
        const row = document.createElement('div');
        const label = document.createElement('span');
        const cost = document.createElement('span');
        label.textContent = part.name;
        cost.textContent = part.amount;
        row.append(label,cost);
        target.append(row);
      }
    });
  }
  function update() {
    refresh();
    onChange();
  }
  estimator.addEventListener('change', () => {
    update();
    const quote = current();
    if (quote) window.gdInterest?.send('quote',quote.pack?.product || 'custom');
  });
  for (const button of downloads) {
    button.addEventListener('click', async () => {
      const quote = current();
      if (!quote || generating) return;
      const label = button.querySelector('span');
      const message = button.closest('.quote-box, .contact-quote').querySelector('.pdf-message');
      const original = label.textContent;
      message.textContent = '';
      generating = true;
      enableDownloads(true);
      button.setAttribute('aria-busy', 'true');
      label.textContent = '생성 중';
      try {
        await downloadEstimatePDF(quote);
        window.gdInterest?.send('pdf',quote.pack?.product || 'custom');
        if (current()?.lines.join() === quote.lines.join()) {
          message.textContent = '견적서 다운로드를 시작했습니다.';
        }
      } catch {
        message.textContent = 'PDF를 만들지 못했습니다. 다시 시도하거나 아래 문의 내용 복사를 이용해 주세요.';
      } finally {
        button.removeAttribute('aria-busy');
        label.textContent = original;
        generating = false;
        enableDownloads(!!current());
      }
    });
  }
  clearButtons.forEach(button => button.addEventListener('click', () => {
    const fieldset = button.closest('fieldset');
    fieldset.querySelectorAll('input').forEach(input => input.checked = false);
    fieldset.querySelector('input').focus({preventScroll:true});
    update();
  }));
  startOver.addEventListener('click', () => {
    inputs.forEach(input => input.checked=false);
    update();
    document.querySelector('#estimate-title').focus({preventScroll:true});
    estimator.scrollIntoView({block:'start'});
  });
  refresh();
  function selectPackage(key) {
    const pack = products.find(p => p.product === key);
    if (!pack || !pack.keys.every(value => inputs.some(item => item.value === value))) return;
    inputs.forEach(input => { input.checked = pack.keys.includes(input.value); });
    update();
    window.gdInterest?.send('quote',key);
  }
  return {current,update,selectPackage};
}
