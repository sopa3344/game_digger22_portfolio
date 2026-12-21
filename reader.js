'use strict';

(() => {
  const reader = document.querySelector('.narrative');
  const stage = reader.querySelector('.stage');
  const steps = [...reader.querySelectorAll('.step')];
  const media = steps.map(step => step.querySelector('figure'));
  const links = [...reader.querySelectorAll('.chapter-links a')];
  const wide = matchMedia('(min-width:761px) and (min-height:560px)');
  let active=-1, pending=false;

  function choose(index) {
    if (active===index) return;
    active=index;
    steps.forEach((step,i) => {
      const current=i===active;
      if (current) links[i].setAttribute('aria-current','location');
      else links[i].removeAttribute('aria-current');
      step.classList.toggle('current',current);
      media[i].classList.toggle('shown',current);
      // In the single-column layout every illustration stays with its paragraph.
      media[i].inert=wide.matches && !current;
      if (wide.matches) media[i].setAttribute('aria-hidden',String(!current));
      else media[i].removeAttribute('aria-hidden');
    });
  }
  function render() {
    pending=false;
    const bounds=steps.map(s=>s.getBoundingClientRect());
    const guide=Math.max(155,innerHeight*.36);
    let i=0;
    while (i < bounds.length-1 && bounds[i+1].top <= guide) i++;
    choose(i);
    const bottom = i === bounds.length-1 ? bounds[i].bottom : bounds[i+1].top;
    const f = Math.max(0, Math.min(1, (guide-bounds[i].top)/Math.max(1,bottom-bounds[i].top)));
    const progress = (i + f)/bounds.length;
    reader.style.setProperty('--progress',progress.toFixed(4));
    media[i].style.setProperty('--travel',((f-.5)*4).toFixed(2)+'%');
  }
  function schedule() {
    if (!pending) {pending=true; requestAnimationFrame(render);}
  }
  function adapt() {
    active=-1;
    reader.classList.toggle('wide-reader',wide.matches);
    media.forEach((figure,i) => (wide.matches?stage:steps[i]).append(figure));
    render();
  }
  adapt();
  wide.addEventListener('change',adapt);
  window.addEventListener('resize',schedule,{passive:true});
  window.addEventListener('scroll',schedule,{passive:true});
  window.addEventListener('pageshow',schedule);
  window.addEventListener('load',schedule);
  if ('ResizeObserver' in window) new ResizeObserver(schedule).observe(reader);
})();
