// Démarrage de l'application : écran de chargement et mode hors ligne.
(() => {
  // Mode hors ligne (service worker) : nécessite HTTPS ou localhost
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('sw.js').catch(error => console.warn('Mode hors ligne indisponible.', error));
    });
  }

  const splash = document.getElementById('splash');
  const bar = document.getElementById('splash-bar');
  if (!splash || !bar) return;

  const MIN_MS = 1200; // durée minimale d'affichage, pour que la barre se remplisse en douceur
  const MAX_MS = 8000; // sécurité : on ne bloque jamais le jeu derrière l'écran de chargement
  const start = performance.now();
  const ready = { app: false, fonts: false, page: false };
  let target = 10;
  let shown = 0;
  let last = start;
  let finished = false;

  const milestone = value => { target = Math.max(target, value); };
  const markReady = key => {
    ready[key] = true;
    milestone({ app: 55, fonts: 80, page: 95 }[key]);
  };

  // Les trois étapes réelles du démarrage : l'app est dessinée, la police est chargée, la page est complète
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => markReady('app'), { once: true });
  else markReady('app');
  (document.fonts ? document.fonts.ready : Promise.resolve()).then(() => markReady('fonts'));
  if (document.readyState === 'complete') markReady('page');
  else window.addEventListener('load', () => markReady('page'), { once: true });

  function finish() {
    if (finished) return;
    finished = true;
    splash.setAttribute('aria-valuenow', '100');
    splash.classList.add('is-done');
    setTimeout(() => splash.remove(), 600);
  }

  function frame(now) {
    if (finished) return;
    const elapsed = now - start;
    const loaded = ready.app && ready.fonts && ready.page;
    // Tant que tout n'est pas chargé, la barre reste sous 95 % ; ensuite elle finit sa course d'ici la durée minimale
    const cap = loaded ? Math.min(100, (elapsed / MIN_MS) * 100) : Math.min(target, 95);
    shown += (cap - shown) * (1 - Math.exp(-(now - last) / 100));
    last = now;
    bar.style.transform = `scaleX(${shown / 100})`;
    splash.setAttribute('aria-valuenow', String(Math.round(shown)));
    if ((loaded && elapsed >= MIN_MS && shown > 99) || elapsed > MAX_MS) finish();
    else requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
