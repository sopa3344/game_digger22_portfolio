'use strict';

(() => {
  const form = document.querySelector('#contact-form');
  if (!form) return;
  const button = form.querySelector('[data-contact-submit]');
  const status = form.querySelector('[data-contact-status]');
  const fields = {
    name: form.querySelector('#contact-name'), email: form.querySelector('#reply-email'),
    company: form.querySelector('#company'), service: form.querySelector('#service'),
    message: form.querySelector('#project'), schedule: form.querySelector('#when'),
    budget: form.querySelector('#budget'), consent: form.querySelector('#contact-privacy')
  };
  let challenge = null, preparation = null, pending = null, busy = false, completed = false;
  const savedDisabled = new Map();
  const quoteControls = [...document.querySelectorAll('#estimate input[data-price], #estimate [data-clear], #start-over')];
  Object.defineProperty(window, 'gdInquiryLocked', {get: () => busy || !!pending || completed});

  function announce(message, state = '', focus = false) {
    status.textContent = message;
    status.dataset.state = state;
    if (focus) status.focus({preventScroll: true});
  }
  async function request(payload) {
    const response = await fetch('/api/inquiries', {
      method: 'POST', credentials: 'same-origin', cache: 'no-store',
      headers: {'Content-Type': 'application/json', Accept: 'application/json'},
      body: JSON.stringify(payload), signal: AbortSignal.timeout(16000)
    });
    const result = await response.json();
    if (!response.ok || result.ok !== true) {
      const error = new Error(result.message || '접수 결과를 확인하지 못했습니다. 다시 시도해 주세요.');
      error.code = result.code;
      error.field = result.field;
      error.status = response.status;
      throw error;
    }
    return result;
  }
  async function prepare() {
    if (challenge && Date.parse(challenge.expiresAt) > Date.now() + 10000) return challenge;
    if (!preparation) {
      preparation = request({op: 'prepare'}).then(result => {
        if (!/^[a-f0-9]{64}$/.test(result.token || '') || !Number.isFinite(Date.parse(result.expiresAt))) {
          throw new Error('접수 준비를 마치지 못했습니다. 다시 시도해 주세요.');
        }
        challenge = {...result, readyAt: Date.now() + 2200};
        return challenge;
      }).finally(() => { preparation = null; });
    }
    return preparation;
  }
  function lock(locked) {
    if (locked) {
      for (const field of [...Object.values(fields), ...quoteControls]) {
        if (!savedDisabled.has(field)) savedDisabled.set(field, field.disabled);
        field.disabled = true;
      }
    } else {
      for (const [field, disabled] of savedDisabled) field.disabled = disabled;
      savedDisabled.clear();
    }
  }
  function clearErrors() {
    Object.values(fields).forEach(field => field.setCustomValidity(''));
  }
  for (const field of Object.values(fields)) field.addEventListener('input', () => field.setCustomValidity(''));
  document.addEventListener('click', event => {
    if (!window.gdInquiryLocked || !event.target.closest('[data-pick], [data-inquiry], #estimate [data-clear], #start-over')) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    announce(completed ? '접수한 견적입니다. 변경해 문의하려면 ‘새 문의 작성’을 눌러주세요.' : '접수 결과를 확인할 때까지 선택한 견적을 유지합니다.', '', true);
  }, true);
  form.addEventListener('focusin', () => {
    if (!pending && !completed) prepare().catch(() => {});
  });

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (busy) return;
    if (completed) {
      completed = false;
      lock(false);
      form.reset();
      challenge = null;
      announce('새 문의를 작성해 주세요.');
      button.textContent = '문의 보내기 ↗';
      fields.name.focus();
      return;
    }
    if (!pending) {
      clearErrors();
      for (const key of ['name', 'email', 'message']) fields[key].value = fields[key].value.trim();
      if (fields.message.value.length < 10) fields.message.setCustomValidity('프로젝트 목적과 필요한 작업을 10자 이상 적어주세요.');
      if (!form.reportValidity()) return;
    }
    busy = true;
    lock(true);
    button.disabled = true;
    button.setAttribute('aria-busy', 'true');
    button.textContent = pending ? '접수 결과 확인 중' : '문의 접수 중';
    announce(pending ? '같은 접수 번호로 결과를 확인하고 있습니다.' : '문의 내용을 안전하게 접수하고 있습니다.');
    try {
      if (!pending) {
        const prepared = await prepare();
        const context = window.getPortfolioInquiryContext?.() || {};
        pending = {
          op: 'submit', requestId: crypto.randomUUID(), token: prepared.token,
          name: fields.name.value, email: fields.email.value.trim(), company: fields.company.value.trim(),
          service: fields.service.value, message: fields.message.value,
          schedule: fields.schedule.value.trim(), budget: fields.budget.value.trim(),
          selections: context.selections || [], reference: context.reference || null,
          consent: fields.consent.checked, consentVersion: '2026-12-22', website: ''
        };
        const remaining = prepared.readyAt - Date.now();
        if (remaining > 0) await new Promise(resolve => setTimeout(resolve, remaining));
      }
      const result = await request(pending);
      if (!result.receiptId || !Number.isFinite(Date.parse(result.receivedAt))) throw new Error('접수 결과를 확인하지 못했습니다.');
      const receipt = String(result.receiptId);
      announce('문의가 접수되었습니다. 접수 번호 ' + receipt + '. 내용을 확인한 뒤 남겨주신 이메일로 회신하겠습니다.', 'success', true);
      pending = null;
      challenge = null;
      completed = true;
      button.textContent = '새 문의 작성';
    } catch (error) {
      const definite = error.status && error.status < 500;
      if (definite) {
        pending = null;
        if (['invalid_token', 'too_fast', 'already_removed'].includes(error.code)) challenge = null;
        lock(false);
        if (fields[error.field]) {
          fields[error.field].setCustomValidity(error.message);
          fields[error.field].reportValidity();
        }
        announce(error.message, 'error', true);
        button.textContent = '문의 다시 보내기 ↗';
      } else {
        // Keep the exact payload and idempotency key until the uncertain result
        // is resolved. A retry must never create a second inquiry.
        lock(!!pending);
        announce('접수 결과를 확인하지 못했습니다. 입력 내용은 유지했습니다. ‘접수 결과 다시 확인’을 누르면 중복 접수 없이 확인합니다. 이메일 문의와 내용 복사도 이용할 수 있습니다.', 'error', true);
        button.textContent = pending ? '접수 결과 다시 확인' : '문의 다시 보내기 ↗';
      }
    } finally {
      busy = false;
      button.disabled = false;
      button.removeAttribute('aria-busy');
    }
  });
})();
