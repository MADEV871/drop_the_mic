const $ = selector => document.querySelector(selector);
const PAWNS = [
  { id: 'mic', old: '🎤', label: 'Micro', color: '#52cfff' },
  { id: 'note', old: '🎸', label: 'Notes', color: '#ff5fa2' },
  { id: 'piano', old: '🎹', label: 'Piano', color: '#2eebc8' },
  { id: 'wave', old: '🥁', label: 'Onde', color: '#ffc94d' },
  { id: 'radio', old: '🎺', label: 'Radio', color: '#ff7a59' },
  { id: 'disc', old: '🎻', label: 'Disque', color: '#9b8cff' },
  { id: 'speaker', old: '🎷', label: 'Enceinte', color: '#7dff8a' },
  { id: 'star', old: '🪗', label: 'Étoile', color: '#ffffff' },
  { id: 'headphones', old: '🎧', label: 'Casque', color: '#4d8dff' },
  { id: 'bell', old: '🔔', label: 'Cloche', color: '#e272ff' }
];
const MIN_PLAYERS = 2;
// Les niveaux viennent de tools/build_words.py : plus un mot est fréquent dans les paroles, plus il est facile
const LEVELS = [
  { id: 'debutant', label: 'Tempo lent', bars: 1 },
  { id: 'confirme', label: 'Rythme soutenu', bars: 2 },
  { id: 'expert', label: 'Virtuose', bars: 3 },
  { id: 'surprise', label: 'Medley surprise', bars: 0 }
];
const WORD_LEVEL = { fr: {}, en: {} };
for (const lang of Object.keys(WORD_LEVEL)) {
  for (const level of ['debutant', 'confirme', 'expert']) {
    WORDS[lang][level].forEach(word => { WORD_LEVEL[lang][word] = level; });
  }
}
const levelFor = id => LEVELS.find(level => level.id === id) || LEVELS[LEVELS.length - 1];
const poolFor = (lang, level) => WORDS[lang][level] || [...WORDS[lang].debutant, ...WORDS[lang].confirme, ...WORDS[lang].expert];
const pointsFor = (word, lang) => WORD_LEVEL[lang][word] === 'expert' ? 2 : 1;
const icon = (id, className = '') => `<svg class="icon ${className}" aria-hidden="true"><use href="#icon-${id}"></use></svg>`;
const levelIcon = level => level.bars
  ? `<span class="bars" aria-hidden="true">${[1, 2, 3].map(n => `<i class="${n <= level.bars ? 'on' : ''}"></i>`).join('')}</span>`
  : icon('shuffle');
const logo = className => `<svg class="logo ${className || ''}" viewBox="0 0 64 64" aria-hidden="true"><use href="#logo"></use></svg>`;
const brand = size => `<div class="brand brand-${size}" role="img" aria-label="Drop the mic">${logo()}<span class="wordmark" aria-hidden="true"><span>Drop the</span><b>mic</b></span></div>`;
const pawnFor = value => PAWNS.find(p => p.id === value || p.old === value) || PAWNS[0];
const pawn = (value, extra = '') => {
  const p = pawnFor(value);
  return `<span class="pawn ${extra}" style="--c:${p.color}">${icon(p.id)}</span>`;
};

let state = null;
let undoStack = [];
let setupPlayers = PAWNS.slice(0, MIN_PLAYERS).map(p => p.id);
let setupLevel = 'surprise';
let audio;
let dealt = false;
// Mots déjà pigés, conservés d'une partie à l'autre jusqu'à une réinitialisation
const USED_KEY = 'micro2_used';
let used = { fr: [], en: [] };

try {
  const saved = localStorage.getItem('micro2');
  if (saved && saved !== 'null') {
    const parsed = JSON.parse(saved);
    if (Array.isArray(parsed.pl) && Array.isArray(parsed.muted)) state = parsed;
    else console.warn('La partie sauvegardée est invalide.');
  }
} catch (error) {
  console.warn('Impossible de lire la partie sauvegardée.', error);
}

try {
  const savedUsed = JSON.parse(localStorage.getItem(USED_KEY));
  if (savedUsed && Array.isArray(savedUsed.fr) && Array.isArray(savedUsed.en)) used = savedUsed;
} catch (error) {
  console.warn('Impossible de lire les mots déjà joués.', error);
}

function save() {
  try {
    localStorage.setItem('micro2', JSON.stringify(state));
    localStorage.setItem(USED_KEY, JSON.stringify(used));
  } catch (error) {
    console.warn('Impossible de sauvegarder la partie.', error);
  }
}

function beep(notes) {
  try {
    const AudioEngine = window.AudioContext || window.webkitAudioContext;
    if (!AudioEngine) return;
    audio = audio || new AudioEngine();
    notes.forEach((frequency, index) => {
      const oscillator = audio.createOscillator();
      const gain = audio.createGain();
      const time = audio.currentTime + index * 0.13;
      oscillator.frequency.value = frequency;
      gain.gain.setValueAtTime(0.1, time);
      gain.gain.exponentialRampToValueAtTime(0.001, time + 0.25);
      oscillator.connect(gain).connect(audio.destination);
      oscillator.start(time);
      oscillator.stop(time + 0.26);
    });
  } catch (error) {
    console.warn('Le son ne peut pas être joué.', error);
  }
}

const available = (lang, level) => poolFor(lang, level).filter(word => !used[lang].includes(word));
const usedCount = () => used.fr.length + used.en.length;

function draw(lang) {
  const options = available(lang, state.level);
  state.word = options[Math.floor(Math.random() * options.length)];
  used[lang].push(state.word);
  state.lang = lang;
  state.muted = [];
  dealt = true;
}

function snapshot() {
  undoStack.push(JSON.stringify({ state, used }));
}

function dialog(title, content, buttons = [], layout = 'stack', footer = []) {
  const overlay = $('#overlay');
  $('#dialog').innerHTML = `<h2 id="dialog-title">${title}</h2>${content}<div class="sheet-actions ${layout}"></div>${footer.length ? '<div class="sheet-footer"></div>' : ''}`;
  const close = () => {
    overlay.hidden = true;
    document.removeEventListener('keydown', onKeydown);
    resumeTimer('dialog');
  };
  const onKeydown = event => {
    if (event.key === 'Escape') close();
  };
  overlay.onclick = event => {
    if (event.target === overlay) close();
  };
  const addButton = ({ label, html, action, kind = 'secondary', current = false }, container) => {
    const button = document.createElement('button');
    button.className = kind === 'tile' ? `tile${current ? ' is-current' : ''}` : `btn btn-${kind}`;
    if (html) {
      button.innerHTML = html;
      button.setAttribute('aria-label', label);
    } else {
      button.textContent = label;
    }
    button.onclick = () => {
      close();
      if (action) action();
    };
    container.append(button);
  };
  buttons.forEach(button => addButton(button, $('#dialog .sheet-actions')));
  footer.forEach(button => addButton(button, $('#dialog .sheet-footer')));
  overlay.hidden = false;
  pauseTimer('dialog');
  document.addEventListener('keydown', onKeydown);
  $('#dialog').focus();
}

function card() {
  if (!state.word) {
    return `<div class="card card-back" role="img" aria-label="Carte face cachée">${brand('card')}</div>`;
  }
  const lang = state.lang === 'fr' ? 'fr' : 'en';
  const points = pointsFor(state.word, lang);
  const animation = dealt ? ' deal' : '';
  dealt = false;
  return `<div id="card" class="card card-${lang}${animation}" role="group" aria-label="${lang === 'fr' ? 'Mot français' : 'Mot anglais'} : ${state.word}, ${points} ${points > 1 ? 'points' : 'point'}">
    <span class="card-tag">${lang === 'fr' ? 'FR' : 'EN'}</span>
    <span class="card-points points-top">+${points}</span>
    <strong class="word" style="--len:${state.word.length}">${state.word}</strong>
    <span class="card-points points-bottom">+${points}</span>
    ${timerMarkup()}
  </div>`;
}

function setup() {
  $('#app').innerHTML = `<main class="setup">
      ${brand('large')}
      <div class="levels">
        ${LEVELS.map(level => `<button class="level" data-level="${level.id}" aria-pressed="${level.id === setupLevel}">${levelIcon(level)}<span>${level.label}</span></button>`).join('')}
      </div>
      <div class="pawn-grid">
        ${setupPlayers.map((id, i) => `<button class="tile" data-player="${i}" aria-label="Joueur ${i + 1} : ${pawnFor(id).label}">${pawn(id)}</button>`).join('')}
        ${setupPlayers.length < PAWNS.length ? `<button id="add" class="tile-add" aria-label="Ajouter un joueur">${icon('plus')}</button>` : ''}
      </div>
      <section class="timer-setting">
        <button id="timer-toggle" class="timer-switch" type="button" role="switch" aria-checked="${timerSettings.on}">
          <span class="timer-switch-label">${icon('timer')}<span>Minuteur</span></span>
          <span class="switch" aria-hidden="true"><i></i></span>
        </button>
        ${timerSettings.on ? `<div class="timer-range">
          <input id="timer-seconds" type="range" min="${TIMER_MIN}" max="${TIMER_MAX}" step="${TIMER_STEP}" value="${timerSettings.seconds}" style="--p:${rangePercent(timerSettings.seconds)}%" aria-label="Durée du minuteur">
          <output id="timer-value" for="timer-seconds">${formatSeconds(timerSettings.seconds)}</output>
        </div>` : ''}
      </section>
      <div class="pills">
        ${Judge.supported() ? `<button id="judge-settings" class="used-pill" aria-label="Réglages du juge IA"><span class="dot ${Judge.enabled() ? 'on' : ''}"></span><span>Juge IA${Judge.mode() !== 'none' ? (Judge.config().on ? ' · activé' : ' · désactivé') : ''}</span></button>` : ''}
        ${usedCount() ? `<button id="words-reset" class="used-pill" aria-label="Réinitialiser les mots déjà joués">${icon('restart')}<span>${usedCount()} ${usedCount() > 1 ? 'mots joués' : 'mot joué'}</span></button>` : ''}
      </div>
    </main>
    <div class="dock"><button id="start" class="btn btn-primary">${icon('play', 'fill')} Jouer</button></div>`;
  document.querySelectorAll('[data-level]').forEach(button => button.onclick = () => { setupLevel = button.dataset.level; setup(); });
  document.querySelectorAll('[data-player]').forEach(button => button.onclick = () => editPlayer(Number(button.dataset.player)));
  const wordsReset = $('#words-reset');
  if (wordsReset) wordsReset.onclick = askWordReset;
  $('#timer-toggle').onclick = () => {
    saveTimerSettings({ on: !timerSettings.on });
    setup();
  };
  const timerSlider = $('#timer-seconds');
  if (timerSlider) {
    timerSlider.oninput = () => {
      saveTimerSettings({ seconds: timerSlider.value });
      timerSlider.style.setProperty('--p', `${rangePercent(timerSettings.seconds)}%`);
      $('#timer-value').textContent = formatSeconds(timerSettings.seconds);
    };
  }
  const judgeButton = $('#judge-settings');
  if (judgeButton) judgeButton.onclick = judgeSettings;
  const add = $('#add');
  if (add) {
    add.onclick = () => {
      const free = PAWNS.find(p => !setupPlayers.includes(p.id));
      setupPlayers.push(free.id);
      setup();
    };
  }
  $('#start').onclick = () => {
    state = { pl: setupPlayers.map(e => ({ e, s: 0 })), muted: [], done: false, word: '', lang: 'fr', level: setupLevel };
    undoStack = [];
    save();
    play();
  };
}

// Remet tous les mots en jeu (uniquement depuis l'accueil, entre deux parties)
function resetWords() {
  used = { fr: [], en: [] };
  save();
  setup();
}

function askWordReset() {
  dialog('Réinitialiser les mots ?', '<p class="sheet-note">Tous les mots déjà joués reviendront dans les paquets.</p>', [
    { label: 'Annuler' },
    { label: 'Réinitialiser', kind: 'primary', action: resetWords }
  ], 'pair');
}

// --- Juge IA (Gemini) : popup de la chanson reconnue et réglages ---
const esc = text => String(text).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const JUDGE_ERRORS = {
  mic: 'Micro refusé. Autorise-le dans les réglages du navigateur.',
  audio: 'Le son est bloqué. Touche le micro pour réessayer.',
  service: 'Le service du juge est injoignable. Touche le micro pour réessayer.',
  quota: 'Le crédit ou le quota de la clé Gemini est épuisé. Vérifie la facturation dans Google AI Studio.',
  key: 'Clé refusée par Google. Vérifie-la dans les réglages du juge.',
  network: 'Gemini est injoignable. Touche le micro pour réessayer.'
};
const JUDGE_STATUS_LABELS = {
  off: 'Juge IA en pause',
  connecting: 'Juge IA : connexion',
  listening: 'Juge IA à l\'écoute',
  hearing: 'Juge IA entend du chant',
  error: 'Juge IA indisponible'
};
let toastTimer;

function showToast(html, { kind = 'info', ms = 6000 } = {}) {
  const toast = $('#toast');
  toast.className = `toast toast-${kind}`;
  toast.innerHTML = html;
  toast.hidden = false;
  clearTimeout(toastTimer);
  if (ms) toastTimer = setTimeout(hideToast, ms);
}

function hideToast() {
  clearTimeout(toastTimer);
  $('#toast').hidden = true;
}

const notify = (text, kind = 'info', ms = 6000) => showToast(`<span class="toast-text"><strong>${esc(text)}</strong></span>`, { kind, ms });

// Message d'erreur du juge ; pour le micro, on donne la vraie cause plutôt que de tout appeler « refusé »
function judgeErrorMessage(reason, errorName) {
  if (reason !== 'mic') return JUDGE_ERRORS[reason] || JUDGE_ERRORS.network;
  const embedded = window.self !== window.top || /Electron|Code\//.test(navigator.userAgent);
  if (errorName === 'NotFoundError') return 'Aucun micro détecté sur cet appareil.';
  if (errorName === 'NotReadableError' || errorName === 'AbortError') return 'Le micro est occupé ou bloqué par le système. Ferme les autres applications qui l\'utilisent.';
  if (errorName === 'NotAllowedError' || errorName === 'SecurityError') {
    return embedded
      ? 'Ce navigateur intégré bloque le micro. Ouvre le jeu dans Chrome ou Edge.'
      : 'Micro bloqué (NotAllowedError). Vérifie le cadenas de la barre d\'adresse et, sous Windows, Paramètres > Confidentialité > Microphone.';
  }
  return `Le micro n'a pas pu démarrer${errorName ? ` (${errorName})` : ''}.`;
}

function showSong({ title, artist }) {
  showToast(
    `<span class="toast-icon">${icon('note')}</span><span class="toast-text"><small>Chanson reconnue</small><strong>${esc(title)}</strong>${artist ? `<span>${esc(artist)}</span>` : ''}</span>`,
    { kind: 'song', ms: 20000 }
  );
}

// --- Minuteur (facultatif) : réglé à l'accueil, il court pendant une carte. Le temps écoulé ne change pas la carte :
// c'est le joueur qui pige la suivante, ou qui relance le minuteur (droit de réplique) ---
const TIMER_KEY = 'micro2_timer';
const TIMER_MIN = 5;
const TIMER_MAX = 120;
const TIMER_STEP = 5;
const TIME_UP_MS = 1600; // durée de l'indication « Temps écoulé »
const JUDGE_GRACE_MS = 4000; // si quelqu'un chante encore à 0, on attend le verdict du juge, au plus ce délai
const RING = 2 * Math.PI * 19; // circonférence de l'anneau du minuteur (rayon 19)
const timer = { state: 'off', end: 0, remaining: 0, total: 0, id: 0 }; // off | running | paused | found | expired
const timerPauses = new Set(); // raisons de pause en cours (fenêtre ouverte, application en arrière-plan)
let timeUpTimeout = 0;

const clampSeconds = value => {
  const seconds = Math.round(Number(value) / TIMER_STEP) * TIMER_STEP;
  return Number.isFinite(seconds) ? Math.min(TIMER_MAX, Math.max(TIMER_MIN, seconds)) : 10;
};
const formatSeconds = seconds => (seconds < 60 ? `${seconds} s` : `${Math.floor(seconds / 60)} min${seconds % 60 ? ` ${seconds % 60} s` : ''}`);
const rangePercent = seconds => ((seconds - TIMER_MIN) / (TIMER_MAX - TIMER_MIN)) * 100; // remplissage du curseur de l'accueil

let timerSettings = { on: true, seconds: 10 };
try {
  const savedTimer = JSON.parse(localStorage.getItem(TIMER_KEY));
  if (savedTimer) timerSettings = { on: savedTimer.on !== false, seconds: clampSeconds(savedTimer.seconds) };
} catch (error) {
  console.warn('Impossible de lire les réglages du minuteur.', error);
}

function saveTimerSettings(changes) {
  timerSettings = { ...timerSettings, ...changes, seconds: clampSeconds(changes.seconds ?? timerSettings.seconds) };
  try {
    localStorage.setItem(TIMER_KEY, JSON.stringify(timerSettings));
  } catch (error) {
    console.warn('Impossible de sauvegarder les réglages du minuteur.', error);
  }
}

const timerLeft = () => (timer.state === 'running' ? Math.max(0, timer.end - Date.now()) : timer.remaining);

// Bouton de relance (toujours présent sur une carte active) et anneau du minuteur, groupés en bas à droite de la carte
function timerMarkup() {
  if (!timerSettings.on || !state || !state.word || state.done) return '';
  const button = `<button class="timer-restart${timer.state === 'expired' ? ' is-attn' : ''}" type="button" aria-label="Relancer le minuteur">${icon('replay')}</button>`;
  if (timer.state === 'off') return `<div class="timer-zone">${button}</div>`;
  const left = timerLeft();
  const fraction = timer.state === 'found' ? 1 : left / timer.total;
  const label = timer.state === 'found' ? 'Chanson reconnue' : `${Math.ceil(left / 1000)} secondes restantes`;
  return `<div class="timer-zone">${button}<div class="timer is-${timer.state}${timer.state === 'running' && left <= 3000 ? ' is-urgent' : ''}" role="timer" aria-label="${label}">
    <svg viewBox="0 0 44 44" aria-hidden="true"><circle class="timer-track" cx="22" cy="22" r="19"/><circle class="timer-ring" cx="22" cy="22" r="19" style="stroke-dasharray:${RING};stroke-dashoffset:${RING * (1 - fraction)}"/></svg>
    <span class="timer-num">${timer.state === 'found' ? icon('check') : Math.ceil(left / 1000)}</span>
  </div></div>`;
}

// Remplace le minuteur affiché par l'état courant (sans redessiner toute la carte)
function renderTimer() {
  const cardElement = $('#card');
  if (!cardElement) return;
  const old = cardElement.querySelector('.timer-zone');
  if (old) old.remove();
  const html = timerMarkup();
  if (html) cardElement.insertAdjacentHTML('beforeend', html);
}

function paintTimer() {
  const element = $('.timer');
  if (!element || timer.state !== 'running') return;
  const left = timerLeft();
  element.querySelector('.timer-num').textContent = Math.ceil(left / 1000);
  element.querySelector('.timer-ring').style.strokeDashoffset = RING * (1 - left / timer.total);
  element.classList.toggle('is-urgent', left <= 3000);
  element.setAttribute('aria-label', `${Math.ceil(left / 1000)} secondes restantes`);
}

function stopTimer(next = 'off') {
  clearInterval(timer.id);
  timer.id = 0;
  if (timer.state === 'running') timer.remaining = Math.max(0, timer.end - Date.now());
  timer.state = next;
}

function startTimer(ms = timerSettings.seconds * 1000, total = ms) {
  stopTimer('off');
  timer.state = 'running';
  timer.total = total;
  timer.remaining = ms;
  timer.end = Date.now() + ms;
  timer.id = setInterval(() => {
    paintTimer();
    if (timerLeft() <= 0 && !(Judge.busy() && Date.now() < timer.end + JUDGE_GRACE_MS)) timeUp();
  }, 200);
}

function pauseTimer(reason) {
  timerPauses.add(reason);
  if (timer.state !== 'running') return;
  stopTimer('paused');
}

function resumeTimer(reason) {
  timerPauses.delete(reason);
  if (timer.state === 'paused' && !timerPauses.size) startTimer(timer.remaining, timer.total);
  renderTimer();
}

// Arrête tout ce qui concerne le temps de la carte : à appeler quand quelqu'un donne les points ou change de carte
function cancelTimers() {
  clearTimeout(timeUpTimeout);
  timeUpTimeout = 0;
  stopTimer('off');
  clearTimeUp();
}

function clearTimeUp() {
  const overlay = $('.timeup');
  if (overlay) overlay.remove();
  const cardElement = $('#card');
  if (cardElement) cardElement.classList.remove('is-timeup');
}

// Le temps est écoulé : le juge se tait et l'indication s'affiche un instant. La carte reste en jeu
function timeUp() {
  stopTimer('expired');
  timer.remaining = 0;
  Judge.stop();
  hideToast();
  beep([260, 170]);
  const cardElement = $('#card');
  if (cardElement) {
    renderTimer();
    cardElement.classList.add('is-timeup');
    cardElement.insertAdjacentHTML('beforeend', '<div class="timeup" role="alert"><strong>Temps écoulé !</strong></div>');
  }
  timeUpTimeout = setTimeout(() => {
    timeUpTimeout = 0;
    clearTimeUp();
  }, TIME_UP_MS);
}

// Droit de réplique : le minuteur repart de zéro sur la même carte, et le juge se remet à l'écoute
function restartTimer() {
  if (!timerSettings.on || !state || !state.word || state.done) return;
  cancelTimers();
  hideToast();
  startTimer();
  renderTimer();
  Judge.start({ word: state.word, lang: state.lang });
}
document.addEventListener('click', event => {
  if (event.target.closest('.timer-restart')) restartTimer();
});

// En arrière-plan, le minuteur s'arrête (et reprend au retour)
document.addEventListener('visibilitychange', () => {
  if (document.hidden) pauseTimer('hidden');
  else resumeTimer('hidden');
});

function refreshJudgeChip() {
  const chip = $('#judge');
  if (!chip) return;
  chip.className = `icon-btn judge-chip is-${Judge.status()}`;
  chip.setAttribute('aria-label', JUDGE_STATUS_LABELS[Judge.status()]);
}

// Touche le micro de l'en-tête : réessayer après une erreur, ou mettre le juge en pause / le relancer
function toggleJudge() {
  if (!state || !state.word || state.done) return;
  if (Judge.status() === 'off' || Judge.status() === 'error') Judge.start({ word: state.word, lang: state.lang });
  else {
    Judge.stop();
    hideToast();
  }
}

function judgeSettings() {
  const config = Judge.config();
  if (Judge.mode() === 'service') {
    // Le service garde la clé : rien à saisir, on peut seulement activer ou désactiver le juge
    dialog('Juge IA', `<p class="sheet-note">Pendant chaque carte, Gemini écoute le chant et affiche la chanson qu'il reconnaît, sans jamais parler. Le son est envoyé à Google pendant la carte. Aucune clé à saisir.</p>`,
      [{ label: config.on ? 'Désactiver le juge' : 'Activer le juge', kind: config.on ? 'secondary' : 'primary', action: () => { Judge.save({ on: !config.on }); setup(); } }]);
    return;
  }
  dialog('Juge IA', `<p class="sheet-note">Pendant chaque carte, Gemini écoute le chant et affiche la chanson qu'il reconnaît, sans jamais parler. Le son est envoyé à Google pendant la carte ; la clé reste sur cet appareil. <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener">Obtenir une clé</a></p>
    <input id="judge-key" class="field" type="password" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" aria-label="Clé API Gemini" placeholder="${config.key ? 'Clé enregistrée (vide pour la garder)' : 'Clé API Gemini'}">`,
  [{ label: config.key ? 'Enregistrer' : 'Activer le juge', kind: 'primary', action: saveJudgeKey }],
  'stack',
  config.key ? [
    { label: config.on ? 'Désactiver le juge' : 'Réactiver le juge', action: () => { Judge.save({ on: !config.on }); setup(); } },
    { label: 'Supprimer la clé', kind: 'danger', action: () => { Judge.save({ key: '', on: true }); notify('Clé supprimée de cet appareil.'); setup(); } }
  ] : []);
}

async function saveJudgeKey() {
  const key = $('#judge-key').value.trim() || Judge.config().key;
  if (!key) {
    notify('Colle ta clé API Gemini pour activer le juge.', 'error');
    return;
  }
  showToast('<span class="toast-text"><strong>Vérification de la clé…</strong></span>', { ms: 0 });
  const result = await Judge.test(key);
  if (!result.ok) {
    notify(JUDGE_ERRORS[result.reason] || JUDGE_ERRORS.network, 'error');
    return;
  }
  Judge.save({ key, on: true });
  notify('Juge IA activé.', 'ok');
  setup();
}

function editPlayer(index) {
  const remove = setupPlayers.length > MIN_PLAYERS
    ? [{ label: 'Retirer ce joueur', html: `${icon('trash')}<span>Retirer</span>`, kind: 'danger', action: () => { setupPlayers.splice(index, 1); setup(); } }]
    : [];
  dialog('Icône', '', PAWNS.map(p => ({
    label: p.label,
    html: pawn(p.id),
    kind: 'tile',
    current: p.id === setupPlayers[index],
    action: () => {
      const other = setupPlayers.indexOf(p.id);
      if (other >= 0) setupPlayers[other] = setupPlayers[index];
      setupPlayers[index] = p.id;
      setup();
    }
  })), 'grid', remove);
}

function play() {
  const scrollY = window.scrollY;
  const boardScroll = $('.board') ? $('.board').scrollTop : 0;
  const previous = Array.from(document.querySelectorAll('.track .pawn'), element => element.getBoundingClientRect().left);
  const points = state.word ? pointsFor(state.word, state.lang) : 1;
  const level = levelFor(state.level);
  const drawButton = (lang, name) => `<button class="btn btn-${lang}" data-lang="${lang}" ${state.done || !available(lang, state.level).length ? 'disabled' : ''}>${name}</button>`;
  $('#app').innerHTML = `<header class="bar">
      ${brand('small')}
      <div class="bar-actions">
        ${Judge.enabled() ? `<button id="judge" class="icon-btn judge-chip is-${Judge.status()}" aria-label="${JUDGE_STATUS_LABELS[Judge.status()]}">${icon('mic')}</button>` : ''}
        <span class="level-chip" role="img" aria-label="Niveau : ${level.label}">${levelIcon(level)}</span>
        <button id="undo" class="icon-btn" aria-label="Annuler" ${undoStack.length ? '' : 'disabled'}>${icon('undo')}</button>
        <button id="new" class="icon-btn" aria-label="Nouvelle partie">${icon('restart')}</button>
      </div>
    </header>
    <main class="game" style="--n:${state.pl.length}">
      <section class="stage">
        ${card()}
        <div class="draw">
          ${drawButton('fr', 'Français')}
          ${drawButton('en', 'Anglais')}
        </div>
      </section>
      <section class="board">
        <div class="scale" aria-hidden="true"><div class="scale-numbers">${Array.from({ length: 11 }, (_, n) => `<span>${n}</span>`).join('')}</div></div>
        ${state.pl.map((p, i) => {
          const info = pawnFor(p.e);
          const muted = state.muted.includes(i);
          return `<div class="lane ${muted ? 'is-muted' : ''}" style="--c:${info.color}">
            <button class="track" data-score="${i}" aria-label="Donner ${points} ${points > 1 ? 'points' : 'point'} à ${info.label}, joueur ${i + 1}, ${p.s} sur 10" ${state.done || !state.word || muted ? 'disabled' : ''}>
              ${Array.from({ length: 11 }, (_, n) => `<span class="cell ${n <= p.s ? 'passed' : ''} ${n === 10 ? 'finish' : ''}">${n === p.s ? pawn(p.e) : n === 10 ? icon('star') : ''}</span>`).join('')}
            </button>
            <button class="mute ${muted ? 'active' : ''}" data-mute="${i}" aria-label="Silence, joueur ${i + 1}" ${muted || !state.word || state.done ? 'disabled' : ''}>${icon('mute')}</button>
          </div>`;
        }).join('')}
      </section>
    </main>`;
  window.scrollTo(0, scrollY);
  if ($('.board')) $('.board').scrollTop = boardScroll;
  glide(previous);
  document.querySelectorAll('[data-lang]').forEach(button => button.onclick = () => next(button.dataset.lang));
  document.querySelectorAll('[data-score]').forEach(button => button.onclick = () => score(Number(button.dataset.score), points));
  document.querySelectorAll('[data-mute]').forEach(button => button.onclick = () => mute(Number(button.dataset.mute)));
  const judgeChip = $('#judge');
  if (judgeChip) judgeChip.onclick = toggleJudge;
  $('#undo').onclick = () => {
    cancelTimers();
    Judge.stop();
    hideToast();
    const previous = JSON.parse(undoStack.pop());
    state = previous.state;
    used = previous.used;
    save();
    play();
  };
  $('#new').onclick = () => dialog('Recommencer ?', '', [
    { label: 'Annuler' },
    { label: 'Oui', kind: 'primary', action: reset }
  ], 'pair');
}

// Fait glisser les pions de leur ancienne case vers la nouvelle
function glide(previous) {
  const tokens = document.querySelectorAll('.track .pawn');
  if (previous.length !== tokens.length || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  tokens.forEach((element, i) => {
    const distance = previous[i] - element.getBoundingClientRect().left;
    if (Math.abs(distance) > 1) {
      element.animate([{ transform: `translateX(${distance}px)` }, { transform: 'none' }], { duration: 380, easing: 'cubic-bezier(.2,.8,.2,1)' });
    }
  });
}

function next(lang) {
  if (state.done || !available(lang, state.level).length) return;
  cancelTimers();
  snapshot();
  draw(lang);
  save();
  hideToast();
  if (timerSettings.on) startTimer(); // le temps écoulé ne change pas la carte : le joueur pige la suivante quand il est prêt
  play();
  Judge.start({ word: state.word, lang: state.lang }); // le juge écoute dès qu'un nouveau mot arrive, jusqu'au prochain mot ou aux points
}

function score(index, points) {
  if (state.done || !state.word || state.muted.includes(index)) return;
  cancelTimers();
  Judge.stop();
  hideToast();
  snapshot();
  const player = state.pl[index];
  player.s = Math.min(10, player.s + points);
  if (player.s === 10) {
    state.done = true;
    save();
    play();
    win(player);
  } else {
    beep([660, 880]);
    save();
    play();
  }
}

// Le joueur qui touche son bouton silence se tait pour la carte en cours ; il peut le refaire à chaque carte
function mute(index) {
  if (state.done || !state.word || state.muted.includes(index)) return;
  snapshot();
  state.muted.push(index);
  beep([300, 200]);
  save();
  play();
}

function reset() {
  cancelTimers();
  Judge.stop();
  hideToast();
  if (state) {
    setupPlayers = state.pl.map(p => pawnFor(p.e).id);
    setupLevel = levelFor(state.level).id;
  }
  state = null;
  undoStack = [];
  save();
  setup();
}

function confetti() {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const colors = ['#2f80ff', '#54c2b7', '#e84682', '#ffffff'];
  for (let i = 0; i < 80; i++) {
    const piece = document.createElement('i');
    piece.className = 'confetti';
    piece.style.cssText = `left:${Math.random() * 100}%;background:${colors[i % colors.length]};animation-delay:${Math.random()}s`;
    document.body.append(piece);
    setTimeout(() => piece.remove(), 4200);
  }
}

function win(player) {
  beep([523, 659, 784, 1047, 784, 1047]);
  confetti();
  dialog('Victoire !', `<div class="winner">${pawn(player.e, 'pawn-xl')}</div>`, [
    { label: 'Pointage' },
    { label: 'Rejouer', kind: 'primary', action: reset }
  ], 'pair');
}

Judge.onStatus((status, reason, errorName) => {
  refreshJudgeChip();
  if (status === 'error') notify(judgeErrorMessage(reason, errorName), 'error', 10000);
});
// Une chanson reconnue est une réponse : le minuteur s'arrête (coche) pour laisser le temps de donner les points
Judge.onSong(song => {
  if (timer.state === 'running' || timer.state === 'paused') {
    stopTimer('found');
    renderTimer();
  }
  showSong(song);
});
$('#toast').onclick = hideToast;
// Quand un service de jetons est détecté, le juge devient disponible sans clé : on rafraîchit l'écran affiché
Judge.ready.then(() => {
  if (!$('#overlay').hidden) return;
  if ($('#start')) setup();
  else if (state && $('.game')) play();
});

state ? play() : setup();
