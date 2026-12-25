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
  return `<div class="card card-${lang}${animation}" role="img" aria-label="${lang === 'fr' ? 'Mot français' : 'Mot anglais'} : ${state.word}, ${points} ${points > 1 ? 'points' : 'point'}">
    <span class="card-tag">${lang === 'fr' ? 'FR' : 'EN'}</span>
    <span class="card-points points-top">+${points}</span>
    <strong class="word" style="--len:${state.word.length}">${state.word}</strong>
    <span class="card-points points-bottom">+${points}</span>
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
      ${usedCount() ? `<button id="words-reset" class="used-pill" aria-label="Réinitialiser les mots déjà joués">${icon('restart')}<span>${usedCount()} ${usedCount() > 1 ? 'mots joués' : 'mot joué'}</span></button>` : ''}
    </main>
    <div class="dock"><button id="start" class="btn btn-primary">${icon('play', 'fill')} Jouer</button></div>`;
  document.querySelectorAll('[data-level]').forEach(button => button.onclick = () => { setupLevel = button.dataset.level; setup(); });
  document.querySelectorAll('[data-player]').forEach(button => button.onclick = () => editPlayer(Number(button.dataset.player)));
  const wordsReset = $('#words-reset');
  if (wordsReset) wordsReset.onclick = () => askWordReset('Réinitialiser les mots ?');
  const add = $('#add');
  if (add) {
    add.onclick = () => {
      const free = PAWNS.find(p => !setupPlayers.includes(p.id));
      setupPlayers.push(free.id);
      setup();
    };
  }
  $('#start').onclick = () => {
    state = { pl: setupPlayers.map(e => ({ e, s: 0, t: 1 })), muted: [], done: false, word: '', lang: 'fr', level: setupLevel };
    undoStack = [];
    save();
    play();
  };
}

// Remet tous les mots en jeu ; la carte affichée reste exclue pour ne pas être repigée tout de suite
function resetWords() {
  used = { fr: [], en: [] };
  if (state && state.word && !state.done) used[state.lang].push(state.word);
  undoStack = [];
  save();
  if (state) play();
  else setup();
}

function askWordReset(title) {
  dialog(title, '<p class="sheet-note">Tous les mots déjà joués reviendront dans les paquets.</p>', [
    { label: 'Annuler' },
    { label: 'Réinitialiser', kind: 'primary', action: resetWords }
  ], 'pair');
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
  const left = { fr: available('fr', state.level).length, en: available('en', state.level).length };
  const drawButton = (lang, name) => `<button class="btn btn-${lang} ${left[lang] ? '' : 'is-empty'}" data-lang="${lang}" aria-label="${name}, ${left[lang]} ${left[lang] > 1 ? 'mots restants' : 'mot restant'}" ${state.done ? 'disabled' : ''}>${name}<span class="count">${left[lang]}</span></button>`;
  $('#app').innerHTML = `<header class="bar">
      ${brand('small')}
      <div class="bar-actions">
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
            <button class="mute ${muted ? 'active' : ''}" data-mute="${i}" aria-label="Silence, joueur ${i + 1}" ${!p.t || !state.word || state.done ? 'disabled' : ''}>${icon('mute')}</button>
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
  $('#undo').onclick = () => {
    const previous = JSON.parse(undoStack.pop());
    state = previous.state;
    used = previous.used;
    save();
    play();
  };
  $('#new').onclick = () => dialog('Recommencer ?', '', [
    { label: 'Annuler' },
    { label: 'Oui', kind: 'primary', action: reset }
  ], 'pair', [
    { label: 'Réinitialiser les mots', html: `${icon('restart')}<span>Réinitialiser les mots</span>`, kind: 'danger', action: () => askWordReset('Réinitialiser les mots ?') }
  ]);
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
  if (state.done) return;
  if (!available(lang, state.level).length) {
    askWordReset(`Plus de mots en ${lang === 'fr' ? 'français' : 'anglais'}`);
    return;
  }
  snapshot();
  draw(lang);
  save();
  play();
}

function score(index, points) {
  if (state.done || !state.word || state.muted.includes(index)) return;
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

// Le joueur qui touche son bouton silence se tait pour la carte en cours
function mute(index) {
  const player = state.pl[index];
  if (state.done || !state.word || !player.t || state.muted.includes(index)) return;
  snapshot();
  player.t = 0;
  state.muted.push(index);
  beep([300, 200]);
  save();
  play();
}

function reset() {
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

state ? play() : setup();
