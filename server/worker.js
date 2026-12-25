// Service qui garde la clé Gemini et remet au navigateur un jeton temporaire pour le juge (Cloudflare Worker).
// Le jeton ne vaut que pour une session, expire en 10 minutes et est verrouillé sur la configuration de
// assets/judge-setup.json : il ne peut pas servir à autre chose qu'à ce juge.
import judge from '../assets/judge-setup.json' with { type: 'json' };

const TOKEN_API = 'https://generativelanguage.googleapis.com/v1beta/auth_tokens';

const reply = (body, status = 200, headers = {}) => new Response(JSON.stringify(body), {
  status,
  headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...headers }
});

export default {
  async fetch(request, env) {
    // Seuls les sites autorisés (variable ALLOWED_ORIGINS de wrangler.toml) peuvent demander un jeton
    const origin = request.headers.get('Origin') || '';
    const allowed = String(env.ALLOWED_ORIGINS || '').split(',').map(item => item.trim()).filter(Boolean);
    if (!allowed.includes(origin)) return reply({ error: 'origine refusée' }, 403);

    const cors = {
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Access-Control-Max-Age': '86400',
      Vary: 'Origin'
    };
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    if (request.method === 'GET') return reply({ available: Boolean(env.GEMINI_API_KEY) }, 200, cors);
    if (request.method !== 'POST') return reply({ error: 'méthode refusée' }, 405, cors);
    if (!env.GEMINI_API_KEY) return reply({ error: 'clé non configurée' }, 503, cors);

    const now = Date.now();
    const response = await fetch(TOKEN_API, {
      method: 'POST',
      headers: { 'x-goog-api-key': env.GEMINI_API_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        uses: 1,
        expireTime: new Date(now + 10 * 60 * 1000).toISOString(),
        newSessionExpireTime: new Date(now + 60 * 1000).toISOString(),
        bidiGenerateContentSetup: judge.setup
      })
    });
    if (!response.ok) return reply({ error: `Google a refusé la demande (HTTP ${response.status})` }, 502, cors);
    const { name } = await response.json();
    return name ? reply({ token: name }, 200, cors) : reply({ error: 'réponse sans jeton' }, 502, cors);
  }
};
