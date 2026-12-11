"""Render the YOLO-mode narration clips with Kokoro, a free local voice model.

Reads docs/narration-script.md and writes public/audio/narration/<name>.mp3.
Each clip is the title, a beat, then the body, pitched down a little.

Setup (Python 3.12, ffmpeg on PATH):
  uv venv -p 3.12 .venv && VIRTUAL_ENV=.venv uv pip install kokoro soundfile
  (Keep VIRTUAL_ENV set on the first run: it downloads a spaCy model.)

usage: VIRTUAL_ENV=.venv .venv/bin/python scripts/narration.py [--voice am_michael] [names...]
  names: clip names such as 16-crux; none means all of them.
"""
import argparse, re, subprocess, sys, tempfile
from pathlib import Path

import numpy as np
import soundfile as sf
from kokoro import KPipeline

REPO = Path(__file__).resolve().parent.parent
SCRIPT = REPO / 'docs/narration-script.md'
SR = 24000

# Spoken forms the G2P would get wrong or can't read.
SAY = {
    '1781': 'seventeen eighty-one', '1846': 'eighteen forty-six', '1930': 'nineteen thirty',
    '2011': 'twenty eleven', '2015': 'twenty fifteen', '2019': 'twenty nineteen',
    '2178': 'twenty-one seventy-eight', '48th': 'forty-eighth',
    'Urbain Le Verrier': '[Urbain Le Verrier](/ʊɹbˈæn lə vɛɹjˈA/)',
    'Herschel': '[Herschel](/hˈɜɹʃəl/)',
    'Ursa Major': '[Ursa](/ˈɜɹsə/) Major',
    'Crux. The Southern': 'Crux, the Southern',
}


def parse():
    body = SCRIPT.read_text().split('\n---\n', 1)[1]
    clips = {}
    for block in re.split(r'^## ', body, flags=re.M)[1:]:
        head, *lines = [l.strip() for l in block.strip().splitlines() if l.strip()]
        clips[head.removesuffix('.mp3')] = (lines[0], ' '.join(lines[1:]))
    return clips


def spoken(text):
    for k, v in SAY.items():
        text = text.replace(k, v)
    return text


def synth(pipe, voice, speed, text):
    parts = [a.audio.numpy() for a in pipe(spoken(text), voice=voice, speed=speed, split_pattern=r'(?<=[.!?])\s+')
             if a.audio is not None]
    gap = np.zeros(int(0.3 * SR), dtype=np.float32)
    out = []
    for p in parts:
        out += [p, gap]
    return np.concatenate(out[:-1])


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--voice', default='am_michael')
    ap.add_argument('--speed', type=float, default=0.88)
    ap.add_argument('--semitones', type=float, default=-1.5)
    ap.add_argument('--out', default=str(REPO / 'public/audio/narration'))
    ap.add_argument('names', nargs='*')
    a = ap.parse_args()

    clips = parse()
    names = a.names or list(clips)
    pipe = KPipeline(lang_code='b' if a.voice.startswith('b') else 'a', repo_id='hexgrad/Kokoro-82M')
    r = 2 ** (a.semitones / 12)
    out = Path(a.out); out.mkdir(parents=True, exist_ok=True)
    for n in names:
        title, body = clips[n]
        audio = np.concatenate([synth(pipe, a.voice, a.speed, title), np.zeros(int(0.8 * SR), np.float32),
                                synth(pipe, a.voice, a.speed, body)])
        with tempfile.NamedTemporaryFile(suffix='.wav') as w:
            sf.write(w.name, audio, SR)
            af = f'asetrate={SR * r:.1f},aresample={SR},atempo={1 / r:.5f},loudnorm=I=-19:TP=-1.5:LRA=11'
            subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', w.name, '-af', af,
                            '-ar', str(SR), '-ac', '1', '-b:a', '64k', str(out / f'{n}.mp3')], check=True)
        print(n, f'{len(audio) / SR:.1f}s', file=sys.stderr)


if __name__ == '__main__':
    main()
