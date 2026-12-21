'use strict';

const menuButton = document.querySelector('.nav-toggle');
const nav = document.querySelector('#nav');
function toggleMenu(open) {
  nav.classList.toggle('open', open);
  menuButton.setAttribute('aria-expanded', String(open));
  menuButton.setAttribute('aria-label', open ? '메뉴 닫기' : '메뉴 열기');
}
menuButton.hidden = false;
menuButton.addEventListener('click', () => toggleMenu(!nav.classList.contains('open')));
document.addEventListener('click', event => {
  if (!menuButton.contains(event.target)) toggleMenu(false);
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && nav.classList.contains('open')) {
    toggleMenu(false);
    menuButton.focus();
  }
});

// Keep the links shared before the archive was split into pages.
const startingPage = document.body.dataset.page;
const oldLinks = { 'mmca':'museum', 'community':'game-huddlers', 'selected-work':'recent', 'town2':'seoul-game-town' };
function legacyRoute() {
  const key = location.hash.slice(1);
  if (startingPage !== 'home' || !key) return;
  const id = Object.hasOwn(oldLinks,key) ? oldLinks[key] : key;
  if (id === 'awards') location.replace('/awards.html');
  else if (['logitech','incheon','beaver','seoul-game-town','museum','namgang','anti-v','game-huddlers','game-aicon','dota','media','activity-map'].includes(id)) {
    location.replace('/projects.html#' + id);
  } else if (id !== key) document.getElementById(id)?.scrollIntoView();
}
legacyRoute();
window.addEventListener('hashchange',legacyRoute);

const mast = document.querySelector('.mast');
let prev = window.scrollY;
window.addEventListener('scroll', () => {
  const y = window.scrollY;
  if (Math.abs(y-prev)<8 && y>90) return;
  mast.classList.toggle('away', y > 108 && y > prev && !nav.classList.contains('open'));
  prev = y;
}, {passive:true});

// The same scene drives the desktop photo and the compact mobile chapter index.
const preview = document.querySelector('.preview');
const rows = [...document.querySelectorAll('.highlight, .piece a')];
const sceneLinks = [...document.querySelectorAll('.scene-jumps a')];
const wideView = matchMedia('(min-width:761px)');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
let activeScene, pendingScene;
function showPicture(row) {
  if (!row || !preview) return;
  if (sceneLinks.length && row !== activeScene) {
    if (activeScene) activeScene.classList.remove('is-current');
    activeScene = row;
    row.classList.add('is-current');
    sceneLinks.forEach(link => {
      if (link.hash === '#' + row.id) link.setAttribute('aria-current', 'step');
      else link.removeAttribute('aria-current');
    });
  }
  if (!wideView.matches) return;
  const origin = row.querySelector('img');
  const pic = preview.querySelector('img');
  if (sceneLinks.length) {
    if (pic.src === origin.src || pendingScene === row) return;
    pendingScene = row;
    origin.loading = 'eager';
    const present = () => {
      if (pendingScene === row) pendingScene = null;
      if (row !== activeScene || !wideView.matches || !origin.naturalWidth) return;
      const next = origin.cloneNode();
      next.alt = '';
      next.decoding = 'sync';
      preview.querySelector('img').replaceWith(next);
      preview.querySelector('figcaption').textContent = origin.alt;
      if (!reducedMotion.matches && next.animate) {
        next.animate([{opacity: .65}, {opacity: 1}], {duration: 220, easing: 'ease-out'});
      }
    };
    if (origin.complete) present();
    else origin.addEventListener('load', present, {once:true});
    return;
  }
  if (pic.src !== origin.src) pic.src = origin.src;
  pic.style.setProperty('--focus', origin.style.getPropertyValue('--focus') || '50%');
  preview.querySelector('figcaption').textContent = origin.alt;
}
if (preview) {
  const isStory = sceneLinks.length > 0;
  let ticking = false;
  const syncPreview = () => {
    ticking = false;
    if (!wideView.matches && !isStory) return;
    let closest, gap = Infinity;
    const focusLine = !isStory ? innerHeight * .37 :
      wideView.matches ? Math.min(253, innerHeight * .37) : Math.min(330, innerHeight * .47);
    for (const row of rows) {
      const box = row.getBoundingClientRect();
      if (!box.height || box.bottom < 0 || box.top > innerHeight) continue;
      const dist = isStory
        ? Math.max(box.top - focusLine, focusLine - box.bottom, 0)
        : Math.abs(box.top + box.height / 2 - focusLine);
      if (dist < gap) { closest = row; gap = dist; }
    }
    showPicture(closest);
  };
  const schedulePreview = () => {
    if (!ticking && (wideView.matches || isStory)) {
      ticking = true;
      requestAnimationFrame(syncPreview);
    }
  };
  rows.forEach(row => {
    row.addEventListener(isStory ? 'pointermove' : 'pointerenter', event => {
      if (event.pointerType !== 'touch' && !ticking && (!isStory || row !== activeScene)) showPicture(row);
    });
    row.addEventListener('focus', () => showPicture(row));
  });
  window.addEventListener('scroll',schedulePreview,{passive:true});
  wideView.addEventListener('change',syncPreview);
  if (isStory) {
    // Warm up photos as the story approaches; phones use the inline photos.
    if ('IntersectionObserver' in window) {
      const nearby = new IntersectionObserver(entries => {
        if (!wideView.matches) return;
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          entry.target.querySelector('img').loading = 'eager';
          nearby.unobserve(entry.target);
        }
      }, {rootMargin: '600px 0px'});
      rows.forEach(row => nearby.observe(row));
    }
    const alignChapter = () => {
      if (location.hash.startsWith('#scene-')) {
        prev = window.scrollY;
        mast.classList.remove('away');
      }
      schedulePreview();
    };
    showPicture(document.getElementById(location.hash.slice(1))?.closest('.highlight') || rows[0]);
    document.querySelector('.highlights').addEventListener('pointerleave', schedulePreview);
    sceneLinks.forEach(link => link.addEventListener('click', () => requestAnimationFrame(alignChapter)));
    window.addEventListener('resize', schedulePreview);
    window.addEventListener('pageshow', alignChapter);
    window.addEventListener('hashchange', alignChapter);
    document.fonts?.ready.then(schedulePreview);
    syncPreview();
  }
}


const archive = document.querySelector('.catalog .year-group')?.closest('.catalog');
if (archive) {
  const groups = [...archive.querySelectorAll('.year-group')];
  const periods = [...archive.querySelectorAll('[data-period]')];
  const topics = [...archive.querySelectorAll('[data-filter]')];
  const status = archive.querySelector('[data-filter-status]');
  const empty = archive.querySelector('.archive-empty');
  const params = new URLSearchParams(location.search);
  let year = periods.find(b => b.dataset.period === params.get('year'))?.dataset.period || 'all';
  let category = topics.find(b => b.dataset.filter === params.get('category'))?.dataset.filter || 'all';
  function renderArchive() {
    // Each project can have an entry per active year. Only count its detail page once overall.
    const unique = new Set();
    let first;
    for (const group of groups) {
      const inYear = year === 'all' || year === group.dataset.year;
      let count = 0;
      for (const piece of group.querySelectorAll('.piece')) {
        piece.hidden = !inYear || (category !== 'all' && !piece.dataset.category.split(' ').includes(category));
        if (piece.hidden) continue;
        first ||= piece;
        count++;
        unique.add(piece.querySelector('a').href);
      }
      group.hidden = !count;
      group.querySelector('.year-heading span').textContent = count + '개';
    }
    preview.hidden = !first;
    empty.hidden = !!first;
    showPicture(first);
    periods.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.period === year)));
    topics.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.filter === category)));
    status.textContent = (year === 'all' ? '전체 연도' : year + '년') + ' 프로젝트 ' + unique.size + '개';
  }
  function choose(nextYear, nextCategory, hash = '') {
    year = nextYear;
    category = nextCategory;
    const url = new URL(location.href);
    for (const [key, value] of [['year', year], ['category', category]]) {
      if (value === 'all') url.searchParams.delete(key);
      else url.searchParams.set(key, value);
    }
    url.hash = hash;
    history.replaceState(history.state, '', url);
    renderArchive();
    if (!hash && archive.getBoundingClientRect().top < 0) archive.scrollIntoView({block:'start'});
  }
  archive.querySelectorAll('.filters').forEach(group => group.hidden = false);
  periods.forEach(b => b.addEventListener('click', () => choose(b.dataset.period,category)));
  topics.forEach(b => b.addEventListener('click', () => choose(year,b.dataset.filter)));
  empty.querySelector('button').addEventListener('click', () => {
    choose('all','all');
    periods[0].focus({preventScroll:true});
  });
  renderArchive();
  function revealHash() {
    const id = location.hash.slice(1);
    const target = document.getElementById(Object.hasOwn(oldLinks, id) ? oldLinks[id] : id);
    if (!target) return;
    let reposition = id !== target.id;
    if (target.closest('.year-group[hidden],.piece[hidden]')) {
      choose('all','all',target.id);
      reposition = true;
    }
    if (reposition) target.scrollIntoView({ block:'start' });
  }
  revealHash();
  window.addEventListener('hashchange', revealHash);
}

const viewer = document.querySelector('.viewer');
if (viewer) {
  const largeImage = viewer.querySelector('img');
  document.querySelectorAll('.view-photo').forEach(button => {
    button.addEventListener('click', () => {
      const photo = button.querySelector('img');
      largeImage.src = photo.src;
      largeImage.alt = photo.alt;
      viewer.querySelector('figcaption').textContent = photo.alt;
      viewer.showModal();
    });
  });
  viewer.addEventListener('click', event => { if (event.target === viewer) viewer.close(); });
}

const compose = document.querySelector('.compose');
if (compose) {
  const projects = {
    "logitech": [
      "로지텍 MX Master 4",
      1
    ],
    "incheon": [
      "인천 대학연합 인디게임 전시회",
      2
    ],
    "beaver": [
      "비버롹스 2026",
      3
    ],
    "seoul-game-town": [
      "서울게임타운 1회와 2회",
      2
    ],
    "mmca": [
      "국립현대미술관 고객자문단",
      3
    ],
    "namgang": [
      "진주남강",
      3
    ],
    "anti-v": [
      "Anti-V: Reboot",
      1
    ],
    "game-huddlers": [
      "게임허들러즈",
      2
    ],
    "game-aicon": [
      "GAME AiCON Seoul",
      2
    ],
    "dota": [
      "Dota 2 Korea 뷰잉 파티",
      2
    ],
    "media": [
      "@game_digger22",
      4
    ]
  };
  const selected = new URLSearchParams(location.search).get('work');
  const ref = Object.hasOwn(projects, selected) ? projects[selected] : null;
  const email = 'gamedigger3@gmail.com';
  const service = document.querySelector('#service');
  const copyStatus = compose.querySelector('.copy-status');
  const mail = compose.querySelector('.mail-draft');
  const fallback = compose.querySelector('.fallback');
  const addrCopy = document.querySelector('[data-copy-mail]');
  const addrStatus = document.querySelector('.address-status');
  if (ref) {
    service.selectedIndex = ref[1];
    const indicator = compose.querySelector('.reference');
    indicator.hidden = false;
    indicator.textContent = '참고 프로젝트  ' + ref[0];
  }
  function makeDraft() {
    const when = document.querySelector('#when').value.trim();
    const budget = document.querySelector('#budget').value.trim();
    const project = document.querySelector('#project').value.trim();
    const quote = estimate.current();
    const requested = quote?.services || service.value || '프로젝트 상담';
    const subject = '[협업 문의] ' + requested + (ref ? ' / ' + ref[0] : '');
    const body = [
      '안녕하세요, game_digger22 담당자님.', '',
      ref ? '포트폴리오에서 ‘' + ref[0] + '’ 사례를 보고 연락드립니다.' : '포트폴리오를 보고 협업을 문의드립니다.',
      '', '의뢰 분야  ' + requested,
      ...(quote ? ['', ...quote.lines, '예상 시작가  ' + quote.formatted + ' (세금과 실비 별도)', ''] : []),
      '희망 일정  ' + (when || '협의 가능'), '희망 예산  ' + (budget || '협의 가능'),
      '', project || '구체적인 작업 범위와 진행 방식을 함께 논의하고 싶습니다.', '', '감사합니다.'
    ].join('\r\n');
    return { subject, body };
  }
  function syncMail() {
    const draft = makeDraft();
    mail.href = 'mailto:' + email + '?subject=' + encodeURIComponent(draft.subject) + '&body=' + encodeURIComponent(draft.body);
    copyStatus.textContent = '';
    fallback.hidden = true;
  }
  async function copyText(value, status, success) {
    fallback.hidden = true;
    try {
      await navigator.clipboard.writeText(value);
      status.textContent = success;
    } catch {
      status.textContent = '아래에서 직접 복사해 주세요.';
      fallback.hidden = false;
      fallback.value = value;
      fallback.focus();
      fallback.select();
    }
  }
  const estimate = initEstimate(syncMail);
  compose.hidden = false;
  addrCopy.hidden = false;
  compose.querySelectorAll('select, input, textarea:not([readonly])').forEach(field => {
    field.addEventListener('input', syncMail);
    field.addEventListener('change', syncMail);
  });
  syncMail();
  window.addEventListener('pageshow', estimate.update);
  addrCopy.addEventListener('click', () => copyText(email, addrStatus, '이메일 주소를 복사했습니다.'));
  compose.querySelector('[data-copy-text]').addEventListener('click', () => {
    const draft = makeDraft();
    copyText(draft.subject + '\n\n' + draft.body, copyStatus, '문의 제목과 본문을 복사했습니다.');
  });
}
