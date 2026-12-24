import { renderAura } from './aura-intro-renderer.js';

export function setupIntro(intro, shell) {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const dispose = reduced ? null : renderAura(intro.querySelector('canvas'));
  if (!dispose) intro.classList.add('no-webgl');
  intro.classList.add('is-running');
  const finish = () => {
    dispose?.();
    shell.inert = false;
    intro.remove();
  };
  intro.addEventListener('animationend', (event) => {
    if (event.target === intro && event.animationName === 'intro-exit') finish();
  });
  intro.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') finish();
  });
  const skip = intro.querySelector('button');
  skip.addEventListener('click', finish);
  skip.focus({ preventScroll: true });
}

