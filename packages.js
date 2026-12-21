'use strict';
(() => {
  const storefront = document.querySelector('.storefront');
  if (!storefront) return;
  const panels = Array.from(storefront.querySelectorAll('dialog'));
  const activePanel = () => panels.find(panel => panel.open);
  const panelFor = hash => panels.find(panel => hash === '#' + panel.id);
  const section = document.getElementById('services');
  const clearPanel = () => {
    const was = activePanel();
    if (was) was.close();
  };
  function applyRoute() {
    const target = panelFor(location.hash);
    if (activePanel() === target) return;
    clearPanel();
    if (!target) return;
    if (!history.state?.packageView) section.scrollIntoView();
    target.querySelector('.share-note').textContent = '';
    target.querySelector('.share-url').hidden = true;
    target.showModal();
    window.gdInterest?.send('detail',target.closest('[data-product]').dataset.product);
    target.querySelector('.sheet-body').scrollTop = 0;
  }
  function leave() {
    const dialog = activePanel();
    if (!dialog) return;
    if (history.state?.packageView) history.back();
    else {
      clearPanel();
      history.replaceState(null, '', '#services');
      dialog.closest('.product').querySelector('.product-open').focus({preventScroll:true});
    }
  }
  for (const dialog of panels) {
    dialog.addEventListener('cancel', event => { event.preventDefault(); leave(); });
    dialog.querySelector('.dismiss').addEventListener('click', leave);
    dialog.addEventListener('click', e => {
      const rect = dialog.getBoundingClientRect();
      if (e.target === dialog &&
          (e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom)) leave();
    });
    dialog.querySelector('[data-share]').addEventListener('click',async () => {
      const url = location.origin + location.pathname + '#' + dialog.id;
      const msg = dialog.querySelector('.share-note');
      const fallback = dialog.querySelector('.share-url');
      dialog.querySelector('.sheet-body').scrollTop = 0;
      try {
        await navigator.clipboard.writeText(url);
        msg.textContent = '패키지 링크를 복사했습니다.';
        fallback.hidden = true;
      } catch {
        msg.textContent = '아래 링크를 복사해 주세요.';
        fallback.value = url;
        fallback.hidden = false;
        fallback.select();
      }
    });
  }
  storefront.addEventListener('click', event => {
    const link = event.target.closest('a');
    if (link?.matches('.sheet-end [download]') && !event.defaultPrevented) {
      window.gdInterest?.send('brief',link.closest('[data-product]').dataset.product);
    }
    if (!link || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.defaultPrevented) return;
    if (link.dataset.pick) {
      event.preventDefault();
      const fromPanel = activePanel();
      clearPanel();
      document.dispatchEvent(new CustomEvent('packagechosen', {detail:link.dataset.pick}));
      // Returning from the inquiry should bring the visitor straight back to the cards.
      if (fromPanel && !history.state?.packageView) history.replaceState(null,'','#services');
      if (fromPanel && history.state?.packageView) history.replaceState(null, '', '#contact');
      else history.pushState(null,'','#contact');
      document.querySelector('#contact').scrollIntoView({block:'start'});
      document.querySelector('#inquiry-title').focus({preventScroll:true});
    } else if (panelFor(link.hash) && 'showModal' in HTMLDialogElement.prototype) {
      event.preventDefault();
      history.pushState({packageView:true}, '', link.hash);
      applyRoute();
    }
  });
  window.addEventListener('hashchange', applyRoute);
  window.addEventListener('pageshow', applyRoute);
  applyRoute();
})();
