// Juge Gemini : pendant une carte, écoute le micro et signale la chanson reconnue (API Gemini Live).
// Gemini ne répond jamais à voix haute : il appelle seulement l'outil « song_found » quand il reconnaît
// au moins une phrase d'une vraie chanson, sinon il reste muet et rien ne s'affiche.
//
// Authentification, par ordre de préférence :
//  1. un service qui garde la clé et remet un jeton temporaire (serveur local tools/dev_server.py, ou
//     le service en ligne server/worker.js dont l'adresse est dans assets/judge-setup.json) : rien à saisir ;
//  2. la clé API du joueur, conservée uniquement dans le navigateur de l'appareil.
const Judge = (() => {
  const SETUP_URL = 'assets/judge-setup.json'; // modèle, consigne et outil : partagés avec les serveurs
  const KEY_ENDPOINT = 'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent';
  const TOKEN_ENDPOINT = KEY_ENDPOINT.replace('BidiGenerateContent', 'BidiGenerateContentConstrained');
  const STORE = 'micro2_judge';
  const MAX_SESSION_MS = 10 * 60 * 1000; // sécurité : le micro ne reste jamais ouvert indéfiniment
  const MAX_QUEUED_CHUNKS = 40; // environ 4 s d'audio gardées pendant la connexion
  const VERDICT_MS = 2500; // délai maximal entre la fin de la voix et la réponse de Gemini

  const listeners = { status: () => {}, song: () => {} };
  let status = 'off'; // off | connecting | listening | hearing | error
  let wanted = false; // l'app veut que le juge écoute (une carte est active)
  let session = null;
  let counter = 0; // invalide les étapes asynchrones d'une session abandonnée
  let audioContext = null;
  let workletReady = null;
  let setupPromise = null;
  let serviceUrl = ''; // adresse du service de jetons, si disponible
  let card = null; // { word, lang } : le mot de la carte en cours, communiqué à Gemini pour qu'il vérifie les paroles

  const cardContext = ({ word, lang }) => `Card word: "${word}" (${lang === 'fr' ? 'French' : 'English'} card).`;

  const supported = () => Boolean(
    navigator.mediaDevices && navigator.mediaDevices.getUserMedia
    && (window.AudioContext || window.webkitAudioContext) && window.AudioWorkletNode && 'WebSocket' in window
  );

  function loadSetup() {
    if (!setupPromise) {
      setupPromise = fetch(SETUP_URL).then(response => {
        if (!response.ok) throw new Error('judge-setup.json introuvable');
        return response.json();
      }).catch(error => { setupPromise = null; throw error; });
    }
    return setupPromise;
  }

  // Cherche un service de jetons : d'abord le serveur local de développement, puis celui de la configuration
  async function detectService() {
    try {
      const { tokenUrl } = await loadSetup();
      const local = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
      for (const url of [local && '/api/judge-token', tokenUrl].filter(Boolean)) {
        try {
          const response = await fetch(url, { cache: 'no-store' });
          if (response.ok && (await response.json()).available) {
            serviceUrl = url;
            return;
          }
        } catch (error) { /* ce service n'existe pas, on essaie le suivant */ }
      }
    } catch (error) {
      console.warn('Configuration du juge indisponible.', error);
    }
  }
  const ready = detectService();

  function config() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORE));
      return { key: typeof saved?.key === 'string' ? saved.key : '', on: saved?.on !== false };
    } catch (error) {
      return { key: '', on: true };
    }
  }

  function save(changes) {
    try {
      localStorage.setItem(STORE, JSON.stringify({ ...config(), ...changes }));
    } catch (error) {
      console.warn('Impossible de sauvegarder les réglages du juge.', error);
    }
  }

  // service : rien à saisir ; key : clé du joueur ; none : le juge n'est pas configuré
  const mode = () => (serviceUrl ? 'service' : config().key ? 'key' : 'none');
  const enabled = () => supported() && mode() !== 'none' && config().on;

  function setStatus(next, reason, errorName) {
    if (status === next && !reason) return;
    status = next;
    listeners.status(next, reason, errorName);
  }

  async function socketUrl() {
    if (serviceUrl) {
      const response = await fetch(serviceUrl, { method: 'POST', cache: 'no-store' });
      const data = await response.json().catch(() => ({}));
      if (data.token) return `${TOKEN_ENDPOINT}?access_token=${encodeURIComponent(data.token)}`;
      throw new Error(/429|quota/i.test(data.error || '') ? 'quota' : 'token');
    }
    return `${KEY_ENDPOINT}?key=${encodeURIComponent(config().key)}`;
  }

  function closeReason(event) {
    const reason = event.reason || '';
    if (/quota|credits|billing|exhausted|rate.?limit/i.test(reason)) return 'quota';
    return /api key|permission|unauthenticated|token/i.test(reason) ? 'key' : 'network';
  }

  function toBase64(bytes) {
    let binary = '';
    for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
    return btoa(binary);
  }

  function teardown() {
    counter++;
    const current = session;
    session = null;
    if (!current) return;
    clearTimeout(current.timer);
    try { if (current.ws && current.ws.readyState <= 1) current.ws.close(1000, 'fin'); } catch (error) { /* déjà fermé */ }
    if (current.stream) current.stream.getTracks().forEach(track => track.stop());
    [current.node, current.source, current.mute].forEach(node => { try { if (node) node.disconnect(); } catch (error) { /* déjà déconnecté */ } });
  }

  function fail(id, reason, errorName) {
    if (id !== counter) return;
    teardown();
    setStatus('error', reason, errorName);
  }

  // Minuscules, sans accents ni ponctuation : « Père » et « pere » se comparent pareil
  const plain = text => String(text || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

  // Même racine : les mêmes premières lettres (aimer / aimera, snow / snowing)
  function sameRoot(a, b) {
    const x = plain(a).replace(/ /g, '');
    const y = plain(b).replace(/ /g, '');
    let n = 0;
    while (n < x.length && n < y.length && x[n] === y[n]) n++;
    return n >= Math.min(4, x.length, y.length) && n >= 3;
  }

  // Gemini peut se tromper sur les paroles : on ne montre la chanson que si le mot qu'il cite a vraiment été chanté
  // (transcription de l'audio) et s'il est proche du mot de la carte (même racine, ou équivalent déclaré : papa pour père).
  function confirmed(candidate) {
    if (!card || Date.now() - candidate.at > 6000) return false;
    if (!` ${plain(session.heard)} `.includes(` ${plain(candidate.lyricWord)} `)) return false;
    return sameRoot(candidate.lyricWord, card.word) || candidate.match === 'equivalent';
  }

  function announce() {
    const candidate = session && session.candidate;
    if (!candidate || candidate.signature === session.lastSong || !confirmed(candidate)) return;
    session.candidate = null;
    session.lastSong = candidate.signature;
    listeners.song({ title: candidate.title, artist: candidate.artist });
  }

  function handleMessage(id, message) {
    if (id !== counter || !session) return;
    if (message.setupComplete) {
      session.ready = true;
      // Le mot de la carte est donné avant l'audio, sans demander de réponse (turnComplete: false)
      if (card) session.ws.send(JSON.stringify({ clientContent: { turns: [{ role: 'user', parts: [{ text: cardContext(card) }] }], turnComplete: false } }));
      session.queue.forEach(chunk => session.ws.send(chunk));
      session.queue = [];
      setStatus('listening');
    } else if (message.voiceActivity) {
      const started = message.voiceActivity.type === 'ACTIVITY_START';
      if (started) session.lastSong = '';
      session.pending = started ? 0 : Date.now(); // la voix s'arrête : le verdict de Gemini arrive dans la seconde qui suit
      setStatus(started ? 'hearing' : 'listening');
    } else if (message.toolCall) {
      session.pending = 0;
      for (const call of message.toolCall.functionCalls || []) {
        const title = String(call.args?.title || '').trim();
        const artist = String(call.args?.artist || '').trim();
        const lyricWord = String(call.args?.lyric_word || '').trim();
        const sure = String(call.args?.confidence || '').trim().toLowerCase() === 'high';
        const none = /^(unknown|none|null|n\/a|na|no|aucun|inconnu|-+)$/i;
        // Il rappelle parfois l'outil pour la même chanson : une seule fois par passage chanté.
        if (call.name === 'song_found' && title && sure && !none.test(title) && !none.test(lyricWord)) {
          session.candidate = { title, artist, lyricWord, match: String(call.args?.match || '').trim().toLowerCase(), signature: plain(title), at: Date.now() };
          announce();
        }
        session.ws.send(JSON.stringify({
          toolResponse: { functionResponses: [{ id: call.id, name: call.name, response: { result: 'ok', scheduling: 'SILENT' } }] }
        }));
      }
    } else if (message.serverContent) {
      const content = message.serverContent;
      if (content.inputTranscription?.text) {
        session.heard = `${session.heard} ${content.inputTranscription.text}`.slice(-3000);
        announce(); // la transcription peut arriver après la réponse de Gemini
      }
      if (content.turnComplete) session.pending = 0;
    } else if (message.goAway) {
      fail(id, 'network');
    }
  }

  async function open() {
    teardown();
    const id = ++counter;
    const current = session = { ws: null, stream: null, source: null, node: null, mute: null, queue: [], ready: false, timer: null, lastSong: '', pending: 0, heard: '', candidate: null };
    setStatus('connecting');
    try {
      // Le contexte audio doit être créé pendant le geste de l'utilisateur (obligatoire sur iPhone)
      audioContext = audioContext || new (window.AudioContext || window.webkitAudioContext)();
      audioContext.resume();
      // Contraintes de traitement du son ; si l'appareil ne les accepte pas, on réessaie avec un micro simple
      const microphone = navigator.mediaDevices
        .getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } })
        .catch(error => (error && error.name === 'OverconstrainedError' ? navigator.mediaDevices.getUserMedia({ audio: true }) : Promise.reject(error)));
      microphone.then(stream => { if (id !== counter) stream.getTracks().forEach(track => track.stop()); }, () => {});

      let url;
      let setup;
      try {
        [url, { setup }] = await Promise.all([socketUrl(), loadSetup()]);
      } catch (error) {
        return fail(id, error && error.message === 'quota' ? 'quota' : 'service');
      }
      if (id !== counter) return;

      const ws = current.ws = new WebSocket(url);
      ws.onopen = () => ws.send(JSON.stringify({ setup }));
      ws.onmessage = async event => {
        const raw = typeof event.data === 'string' ? event.data : await event.data.text();
        try { handleMessage(id, JSON.parse(raw)); } catch (error) { console.warn('Message Gemini illisible.', error); }
      };
      ws.onerror = () => fail(id, 'network');
      ws.onclose = event => { if (id === counter) fail(id, closeReason(event)); };

      let stream;
      try {
        stream = await microphone;
      } catch (error) {
        return fail(id, 'mic', error && error.name);
      }
      if (id !== counter) { stream.getTracks().forEach(track => track.stop()); return; }
      current.stream = stream;

      workletReady = workletReady || audioContext.audioWorklet.addModule('assets/pcm-worklet.js').catch(error => { workletReady = null; throw error; });
      await workletReady;
      if (id !== counter) return;

      current.source = audioContext.createMediaStreamSource(stream);
      current.node = new AudioWorkletNode(audioContext, 'pcm16k');
      current.mute = audioContext.createGain(); // le traitement audio exige une sortie ; elle est coupée : aucun son n'est joué
      current.mute.gain.value = 0;
      current.node.port.onmessage = event => {
        if (id !== counter || !session) return;
        const chunk = JSON.stringify({ realtimeInput: { audio: { data: toBase64(new Uint8Array(event.data)), mimeType: 'audio/pcm;rate=16000' } } });
        if (session.ready) {
          if (session.ws.readyState === WebSocket.OPEN) session.ws.send(chunk);
        } else {
          session.queue.push(chunk);
          if (session.queue.length > MAX_QUEUED_CHUNKS) session.queue.shift();
        }
      };
      current.source.connect(current.node);
      current.node.connect(current.mute);
      current.mute.connect(audioContext.destination);
      current.timer = setTimeout(() => { wanted = false; teardown(); setStatus('off'); }, MAX_SESSION_MS);
      // Sans geste de l'utilisateur (retour d'une autre app), le navigateur peut garder le son bloqué
      setTimeout(() => { if (id === counter && audioContext.state !== 'running') fail(id, 'audio'); }, 1500);
    } catch (error) {
      console.warn('Le juge Gemini n\'a pas pu démarrer.', error);
      fail(id, 'network');
    }
  }

  // Vérifie une clé personnelle sans micro : la connexion doit aboutir jusqu'à « setupComplete »
  async function test(key) {
    let setup;
    try {
      ({ setup } = await loadSetup());
    } catch (error) {
      return { ok: false, reason: 'service' };
    }
    return new Promise(resolve => {
      let settled = false;
      const finish = result => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        try { ws.close(1000, 'fin'); } catch (error) { /* déjà fermé */ }
        resolve(result);
      };
      const ws = new WebSocket(`${KEY_ENDPOINT}?key=${encodeURIComponent(key)}`);
      const timer = setTimeout(() => finish({ ok: false, reason: 'network' }), 8000);
      ws.onopen = () => ws.send(JSON.stringify({ setup }));
      ws.onmessage = async event => {
        const raw = typeof event.data === 'string' ? event.data : await event.data.text();
        try { if (JSON.parse(raw).setupComplete) finish({ ok: true }); } catch (error) { /* ignoré */ }
      };
      ws.onerror = () => finish({ ok: false, reason: 'network' });
      ws.onclose = event => finish({ ok: false, reason: closeReason(event) });
    });
  }

  function start(info) {
    if (info) card = info;
    wanted = true;
    if (enabled() && !document.hidden) open();
  }

  function stop() {
    wanted = false;
    teardown();
    setStatus('off');
  }

  // Le micro est libéré dès que la page passe en arrière-plan, et repris au retour si une carte est active
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      if (session) { teardown(); setStatus('off'); }
    } else if (wanted && enabled()) {
      open();
    }
  });

  return {
    supported,
    config,
    save,
    mode,
    enabled,
    ready,
    test,
    start,
    stop,
    status: () => status,
    busy: () => status === 'hearing' || Boolean(session && session.pending && Date.now() - session.pending < VERDICT_MS), // quelqu'un chante, ou Gemini délibère encore
    onStatus: callback => { listeners.status = callback; },
    onSong: callback => { listeners.song = callback; }
  };
})();
