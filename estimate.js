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
