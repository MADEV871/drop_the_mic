#!/usr/bin/env python3
"""Serveur local de développement : sert le jeu et alimente le juge Gemini sans saisir de clé.

La clé API (GOOGLE_API_KEY ou GEMINI_API_KEY) est lue dans le fichier .env ou dans l'environnement. Elle ne
quitte jamais cet ordinateur : le navigateur demande à POST /api/judge-token un jeton temporaire (une seule
session, 10 minutes, verrouillé sur la configuration de assets/judge-setup.json) et se connecte à Gemini avec lui.

Usage : python tools/dev_server.py [port]      puis ouvrir http://localhost:8765
"""
import json
import os
import re
import sys
import urllib.error
import urllib.request
from datetime import datetime, timedelta, timezone
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
TOKEN_API = 'https://generativelanguage.googleapis.com/v1beta/auth_tokens'
LOCAL_HOSTS = {'localhost', '127.0.0.1', '[::1]'}


def read_api_key() -> str:
    for name in ('GOOGLE_API_KEY', 'GEMINI_API_KEY'):
        if os.environ.get(name):
            return os.environ[name].strip()
    env_file = ROOT / '.env'
    if env_file.exists():
        for line in env_file.read_text(encoding='utf-8').splitlines():
            match = re.match(r'\s*(?:GOOGLE_API_KEY|GEMINI_API_KEY)\s*=\s*(.+?)\s*$', line)
            if match:
                return match.group(1).strip('"\'')
    return ''


def iso(moment: datetime) -> str:
    return moment.strftime('%Y-%m-%dT%H:%M:%SZ')


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')  # en développement, toujours la dernière version
        super().end_headers()

    def send_json(self, status: int, payload: dict) -> None:
        body = json.dumps(payload).encode('utf-8')
        self.send_response(status)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def local_request(self) -> bool:
        # Refuse les noms d'hôte inattendus (protection contre le « DNS rebinding »)
        return re.sub(r':\d+$', '', self.headers.get('Host', '')) in LOCAL_HOSTS

    def route(self) -> str:
        return self.path.split('?', 1)[0]

    def do_GET(self):
        if self.route() == '/api/judge-token':
            if not self.local_request():
                return self.send_json(403, {'error': 'hôte refusé'})
            return self.send_json(200, {'available': True}) if read_api_key() else self.send_json(404, {'available': False})
        return super().do_GET()

    def do_POST(self):
        if self.route() != '/api/judge-token':
            return self.send_json(404, {'error': 'introuvable'})
        if not self.local_request():
            return self.send_json(403, {'error': 'hôte refusé'})
        api_key = read_api_key()
        if not api_key:
            return self.send_json(404, {'error': 'aucune clé dans .env'})
        setup = json.loads((ROOT / 'assets' / 'judge-setup.json').read_text(encoding='utf-8'))['setup']
        now = datetime.now(timezone.utc)
        body = {
            'uses': 1,
            'expireTime': iso(now + timedelta(minutes=10)),
            'newSessionExpireTime': iso(now + timedelta(minutes=1)),
            'bidiGenerateContentSetup': setup,
        }
        request = urllib.request.Request(
            TOKEN_API, data=json.dumps(body).encode('utf-8'),
            headers={'x-goog-api-key': api_key, 'Content-Type': 'application/json'},
        )
        try:
            with urllib.request.urlopen(request, timeout=15) as response:
                token = json.load(response).get('name', '')
        except urllib.error.HTTPError as error:
            return self.send_json(502, {'error': f'Google a refusé la demande (HTTP {error.code})'})
        except (urllib.error.URLError, TimeoutError):
            return self.send_json(502, {'error': 'Google est injoignable'})
        return self.send_json(200, {'token': token}) if token else self.send_json(502, {'error': 'réponse sans jeton'})


def main() -> None:
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8765
    server = ThreadingHTTPServer(('127.0.0.1', port), Handler)
    print(f'Drop the mic : http://localhost:{port}')
    print('Juge IA       :', 'clé trouvée, aucune saisie nécessaire' if read_api_key() else 'aucune clé dans .env (le juge demandera une clé)')
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print('\nArrêt.')


if __name__ == '__main__':
    main()
