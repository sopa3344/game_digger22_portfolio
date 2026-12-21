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
  const current = () => calculatePrice(inputs.map(el => ({
    checked: el.checked,
    price: Number(el.dataset.price),
    label: el.dataset.label,
    service: el.closest('fieldset').dataset.title
  })));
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
  estimator.addEventListener('change', update);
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
  return {current,update};
}
