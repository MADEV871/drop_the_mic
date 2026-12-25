#!/usr/bin/env python3
"""Classe les mots de data/words.json selon leur présence dans des paroles de chansons.

Pour chaque langue et chaque mot, on mesure la part de chansons qui contiennent le mot
(mot entier, formes exactes), décennie par décennie, puis on fait la moyenne des décennies.
Un mot présent dans beaucoup de chansons, à toutes les époques, est un mot facile.
Les mots de chaque langue sont ensuite répartis en trois tiers : tempo lent, rythme soutenu, virtuose.

Sorties : assets/words.js (utilisé par le jeu) et data/word_levels.csv (les statistiques).
Seules des statistiques agrégées sont conservées, jamais les paroles.

Usage : python tools/build_words.py [--corpus chemin/vers/songs.parquet]
"""
import argparse
import csv
import json
import re
import sys
import tempfile
import textwrap
import urllib.request
from collections import Counter, defaultdict
from pathlib import Path

import pyarrow.parquet as pq

ROOT = Path(__file__).resolve().parent.parent
CORPUS_URL = ('https://huggingface.co/datasets/Nicolas-BZRD/English_French_Songs_Lyrics_Translation_Original'
              '/resolve/main/data/train-00000-of-00001-667351d80f76bb91.parquet')
DEFAULT_CORPUS = Path(tempfile.gettempdir()) / 'drop_the_mic' / 'songs.parquet'
LEVELS = ['debutant', 'confirme', 'expert']
MIN_DECADE_SONGS = 400
GLITCH = '\ufffd'  # les accents des paroles françaises du corpus sont remplacés par ce caractère

ACCENTED = 'àâäçéèêëîïôöùûüÿœæ'
FR_LETTERS = 'a-z' + ACCENTED + GLITCH
FR_TOKEN = re.compile(f'[{FR_LETTERS}]+(?:-[{FR_LETTERS}]+)*')
EN_TOKEN = re.compile(r"[a-z]+(?:'[a-z]+)*")
FR_STOPWORDS = {'le', 'la', 'les', 'de', 'des', 'je', 'tu', 'et', 'un', 'une', 'que', 'pas', 'qui', 'est', 'dans'}


def download(path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    print(f'Téléchargement du corpus vers {path} ...', file=sys.stderr)
    urllib.request.urlretrieve(CORPUS_URL, path)


def french_pattern(word: str) -> re.Pattern:
    """Un mot français ; chaque lettre accentuée accepte aussi le caractère de remplacement,
    et « oe » accepte la ligature « œ » (cœur, sœur)."""
    parts = []
    for char in word.lower().replace('oe', '\x00'):
        if char == '\x00':
            parts.append(f'(?:oe|œ|{GLITCH})')
        elif char in ACCENTED:
            parts.append(f'[{char}{GLITCH}]')
        else:
            parts.append(re.escape(char))
    return re.compile('^' + ''.join(parts) + '$')


def french_variants(token: str):
    """Variantes d'un mot : le mot lui-même, ses parties avant/après un trait d'union et une apostrophe."""
    variants = {token}
    for part in re.split(f'[-{GLITCH}]', token):
        if part:
            variants.add(part)
    return variants


def load_songs(corpus: Path):
    table = pq.read_table(corpus, columns=['year', 'original_version', 'french_version', 'language'])
    songs = {'en': [], 'fr': []}
    for row in table.to_pylist():
        year = int(row['year']) if row['year'] and 1950 <= row['year'] <= 2029 else None
        if row['language'] == 'en' and row['original_version']:
            songs['en'].append((year, row['original_version']))
        elif row['language'] is None and row['french_version'] and not row['original_version']:
            words = set(re.findall(r'[a-z]+', row['french_version'].lower()))
            if len(words & FR_STOPWORDS) >= 4:
                songs['fr'].append((year, row['french_version']))
    return songs


def song_tokens(lang: str, text: str):
    text = text.lower().replace('\u2019', "'")
    if lang == 'en':
        return set(EN_TOKEN.findall(text))
    tokens = set()
    for token in FR_TOKEN.findall(text):
        tokens |= french_variants(token)
    return tokens


def measure(lang: str, vocabulary, songs):
    """Renvoie {mot: (nombre de chansons, part des chansons, score historique)}."""
    if lang == 'en':
        matches = {w.lower(): [w] for w in vocabulary}
        lookup = lambda token: matches.get(token, ())
    else:
        patterns = [(w, french_pattern(w)) for w in vocabulary]
        cache = {}

        def lookup(token):
            if token not in cache:
                cache[token] = [w for w, pattern in patterns if pattern.match(token)]
            return cache[token]

    total = Counter()
    by_decade = defaultdict(Counter)
    decade_sizes = Counter()
    for year, text in songs:
        found = {word for token in song_tokens(lang, text) for word in lookup(token)}
        total.update(found)
        if year:
            decade = year // 10 * 10
            decade_sizes[decade] += 1
            by_decade[decade].update(found)

    decades = [d for d, size in decade_sizes.items() if size >= MIN_DECADE_SONGS]
    result = {}
    for word in vocabulary:
        shares = [by_decade[d][word] / decade_sizes[d] for d in decades]
        result[word] = (total[word], total[word] / len(songs), sum(shares) / len(shares))
    return result, sorted(decades)


def split_levels(ranked):
    size = len(ranked)
    first, second = round(size / 3), round(2 * size / 3)
    return {word: LEVELS[0 if i < first else 1 if i < second else 2] for i, word in enumerate(ranked)}


def js_list(words):
    body = textwrap.fill(', '.join(json.dumps(w, ensure_ascii=False) for w in words), width=100,
                         initial_indent='      ', subsequent_indent='      ',
                         break_on_hyphens=False, break_long_words=False)
    return '[\n' + body + '\n    ]'


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('--corpus', type=Path, default=DEFAULT_CORPUS)
    args = parser.parse_args()
    if not args.corpus.exists():
        download(args.corpus)

    vocabulary = json.loads((ROOT / 'data' / 'words.json').read_text(encoding='utf-8'))
    songs = load_songs(args.corpus)
    rows, levels_by_lang = [], {}
    for lang in ('fr', 'en'):
        stats, decades = measure(lang, vocabulary[lang], songs[lang])
        ranked = sorted(vocabulary[lang], key=lambda w: (-stats[w][2], -stats[w][0], w))
        levels = split_levels(ranked)
        levels_by_lang[lang] = {level: [w for w in ranked if levels[w] == level] for level in LEVELS}
        print(f'{lang}: {len(songs[lang])} chansons, decennies {decades}', file=sys.stderr)
        for rank, word in enumerate(ranked, 1):
            count, share, score = stats[word]
            rows.append([lang, rank, word, levels[word], count, f'{share:.4f}', f'{score:.4f}'])

    with open(ROOT / 'data' / 'word_levels.csv', 'w', encoding='utf-8', newline='') as file:
        writer = csv.writer(file)
        writer.writerow(['langue', 'rang', 'mot', 'niveau', 'chansons', 'part_des_chansons', 'score_par_decennie'])
        writer.writerows(rows)

    lines = ['// Fichier généré par tools/build_words.py : ne pas modifier à la main.', 'const WORDS = {']
    for lang in ('fr', 'en'):
        lines.append(f'  {lang}: {{')
        for level in LEVELS:
            lines.append(f'    {level}: {js_list(levels_by_lang[lang][level])},')
        lines[-1] = lines[-1].rstrip(',')
        lines.append('  },')
    lines[-1] = '  }'
    lines.append('};')
    (ROOT / 'assets' / 'words.js').write_text('\n'.join(lines) + '\n', encoding='utf-8')


if __name__ == '__main__':
    main()
