'use strict';
(() => {
  const selector = '.game-card, .prompt-card';
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const finePointer = matchMedia('(hover: hover) and (pointer: fine)');
  const cards = new Set();
  const timers = new WeakMap();
  const rings = new Set();
  let frame = 0;
  let pending = null;
  const nearest = target => target instanceof Element ? target.closest(selector) : null;
  function position(card, x, y) {
    const box = card.getBoundingClientRect();
    card.style.setProperty('--glow-x', `${Math.max(0, Math.min(box.width, x - box.left))}px`);
    card.style.setProperty('--glow-y', `${Math.max(0, Math.min(box.height, y - box.top))}px`);
  }
  function flash(card, event) {
    if (motion.matches || !card?.isConnected) return;
    card.classList.remove('card-arriving');
    card.classList.add('card-tapped');
    clearTimeout(timers.get(card));
    timers.set(card, setTimeout(() => card.classList.remove('card-tapped'), 550));
    const box = card.getBoundingClientRect();
    const x = event ? Math.max(0, Math.min(box.width, event.clientX - box.left)) : box.width / 2;
    const y = event ? Math.max(0, Math.min(box.height, event.clientY - box.top)) : box.height / 2;
    const ring = document.createElement('span');
    ring.className = 'card-tap-ring'; ring.setAttribute('aria-hidden', 'true');
    ring.style.left = `${x}px`; ring.style.top = `${y}px`;
    if (rings.size >= 8) { const oldest = rings.values().next().value; oldest.remove(); rings.delete(oldest); }
    card.append(ring); rings.add(ring);
    setTimeout(() => { ring.remove(); rings.delete(ring); }, 700);
  }
  const observer = 'IntersectionObserver' in window ? new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (motion.matches || !entry.target.isConnected) continue;
      if (entry.isIntersecting) {
        entry.target.classList.add('card-arriving');
        setTimeout(() => entry.target.classList.remove('card-arriving'), 900);
      } else entry.target.classList.remove('card-arriving');
    }
  }, { threshold: 0.12 }) : null;
  function synchronize() {
    for (const card of cards) if (!card.isConnected) { observer?.unobserve(card); clearTimeout(timers.get(card)); cards.delete(card); }
    document.querySelectorAll(selector).forEach(card => {
      if (!cards.has(card)) { cards.add(card); observer?.observe(card); }
    });
  }
  document.addEventListener('pointermove', event => {
    if (motion.matches || !finePointer.matches || event.pointerType !== 'mouse') return;
    const card = nearest(event.target);
    if (!card) return;
    pending = { card, x: event.clientX, y: event.clientY };
    if (!frame) frame = requestAnimationFrame(() => {
      frame = 0;
      if (pending?.card.isConnected && !motion.matches) {
        position(pending.card, pending.x, pending.y); pending.card.classList.add('is-pointer');
      }
      pending = null;
    });
  }, { passive: true });
  document.addEventListener('pointerout', event => {
    const card = nearest(event.target);
    if (card && !(event.relatedTarget instanceof Node && card.contains(event.relatedTarget))) {
      card.classList.remove('is-pointer');
      if (pending?.card === card) pending = null;
    }
  }, { passive: true });
  document.addEventListener('pointerdown', event => {
    if (event.button === 0 && event.isPrimary !== false) flash(nearest(event.target), event);
  }, { passive: true });
  document.addEventListener('keydown', event => {
    if (event.repeat || !['Enter', ' '].includes(event.key) || !(event.target instanceof Element) || !event.target.closest('button, a')) return;
    flash(nearest(event.target));
  });
  function resetMotion() {
    if (!motion.matches) return;
    cancelAnimationFrame(frame); frame = 0; pending = null;
    cards.forEach(card => { card.classList.remove('is-pointer', 'card-tapped', 'card-arriving'); clearTimeout(timers.get(card)); });
    rings.forEach(ring => ring.remove()); rings.clear();
  }
  motion.addEventListener('change', resetMotion);
  ['game-grid', 'prompt-grid'].forEach(id => {
    const grid = document.getElementById(id);
    if (grid) new MutationObserver(synchronize).observe(grid, { childList: true });
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { cancelAnimationFrame(frame); frame = 0; pending = null; }
  });
  synchronize();
  document.body.dataset.effects = 'ready';
})();
