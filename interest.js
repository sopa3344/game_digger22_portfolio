'use strict';
(() => {
  // Links to previously public sections still open them directly.
  function reveal(hash) {
    const id = hash === '#selected-work' ? 'recent' : hash.slice(1);
    const target = document.getElementById(id);
    if (!target || !target.closest('details.fold')) return;
    for (let el=target; el; el=el.parentElement) {
      if (el.tagName === 'DETAILS') el.open = true;
    }
    requestAnimationFrame(() => {
      target.scrollIntoView({block:'start'});
      window.dispatchEvent(new Event('resize'));
    });
  }
  window.addEventListener('hashchange', () => reveal(location.hash));
  document.addEventListener('click', event => {
    const link = event.target.closest('a[href^="#"]');
    if (!event.defaultPrevented && link && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) reveal(link.hash);
  });
  document.querySelector('.fold-story')?.addEventListener('toggle', () => window.dispatchEvent(new Event('resize')));
  reveal(location.hash);

  // Keep a proposal identifier only in memory on the landing page.
  const url = new URL(location.href);
  const token = url.searchParams.get('via') || '';
  const via = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(token) ? token.toLowerCase() : '';
  if (url.searchParams.has('via')) {
    url.searchParams.delete('via');
    history.replaceState(history.state, '', url);
  }
  const input = document.getElementById('company');
  const consent = document.getElementById('include-org');
  const warning = document.querySelector('.org-validation');
  const dialog = document.querySelector('.stats-info');
  const enabled = document.getElementById('allow-stats');
  const preference = 'gd:statistics-off';
  const blocked = navigator.globalPrivacyControl === true;
  function restore() {
    let optOut = false;
    try { optOut = localStorage.getItem(preference) === '1'; } catch {}
    enabled.checked = !blocked && !optOut;
    enabled.disabled = blocked;
    updateOrg();
  }
  const valid = name => /^[가-힣A-Za-z0-9㈜(),. &+_-]{1,50}$/.test(name) && /[가-힣A-Za-z]/.test(name) && !/(\d[ +().-]*){9}/.test(name);
  let currentName = '';
  function updateOrg() {
    const name = input.value.trim();
    if (name !== currentName || !enabled.checked) consent.checked = false;
    currentName = name;
    consent.parentElement.hidden = !enabled.checked || !valid(name);
    warning.hidden = !enabled.checked || !name || valid(name);
  }
  input.addEventListener('input',updateOrg);
  input.addEventListener('change',updateOrg);
  consent.checked = false;
  enabled.addEventListener('change', () => {
    try {
      if (!enabled.checked) localStorage.setItem(preference,'1');
      else localStorage.removeItem(preference);
    } catch {}
    updateOrg();
  });
  restore();
  window.addEventListener('pageshow', ev => { if (ev.persisted) restore(); });
  window.addEventListener('storage', ev => { if (ev.key === preference) restore(); });
  document.querySelector('[data-stats-info]').addEventListener('click', () => dialog.showModal());
  function company() {
    updateOrg();
    return consent.checked && !consent.parentElement.hidden ? currentName : '';
  }
  function send(action,product,name) {
    if (!enabled.checked || blocked) return;
    const body = {op:'record',action,product,via};
    if ((action === 'mail' || action === 'copy') && name && name === company()) {
      body.company = name;
      body.consent = true;
    }
    fetch('/api/insights',{method:'POST',headers:{'Content-Type':'application/json'},credentials:'same-origin',
      keepalive:true,referrerPolicy:'origin',cache:'no-store',body:JSON.stringify(body)}).catch(() => {});
  }
  window.gdInterest = Object.freeze({send,company});
})();
