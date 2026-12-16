# /// script
# requires-python = ">=3.10,<3.13"
# dependencies = ["faster-whisper==1.2.1", "av<19"]  # av 19 dropped an argument faster-whisper passes
# ///
"""Turn recorded narration takes into the YOLO-mode clips and their subtitles.

Each take is named for its clip, such as 02-sun-title.wav or 02-sun-fact.mp3
(the names are the headings in docs/narration-script.md). Every take is
trimmed to the voice, given longer pauses between sentences, levelled, put in
a soft hall and written to public/audio/narration/<name>.mp3. For each fact
the words of the script are timed against the take (faster-whisper, run
locally) and written to src/data/captions.json, which the card shows as
subtitles. Needs ffmpeg on PATH; uv installs the rest.

usage: uv run scripts/narration.py <folder of takes or single files>...
"""
import difflib, json, re, subprocess, sys, tempfile, wave
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
OUT = REPO / 'public/audio/narration'
SCRIPT = REPO / 'docs/narration-script.md'
CAPTIONS = REPO / 'src/data/captions.json'
NAME = re.compile(r'^\d\d[a-z]?-[a-z0-9-]+$')  # 04b-earth: a stop added between two recorded ones
LUFS = -21.0  # level with the music in tour-music.js, which dips under it
PEAK = -1.5
LEAD, TAIL = 0.04, 0.25  # seconds of room kept before and after the voice
PAUSE_MIN, PAUSE_ADD = 0.35, 0.45  # every pause this long gets this much longer
HALL_S, WET = 1.3, 0.09  # the reverb: time to fade by 60 dB, and its level (0.09 is about 18 dB under the voice)
RING_S = 0.9  # the reverb's tail after the last word
CAPTION_CHARS = 64  # a subtitle longer than this splits at its commas


def ffmpeg(*args):
    return subprocess.run(['ffmpeg', '-hide_banner', '-nostats', *args], capture_output=True, text=True, check=True).stderr


def duration(path):
    return float(subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0',
                                 str(path)], capture_output=True, text=True, check=True).stdout)


def silences(path, least):
    log = ffmpeg('-i', str(path), '-af', f'silencedetect=n=-45dB:d={least}', '-f', 'null', '-')
    starts = [float(x) for x in re.findall(r'silence_start: ([\d.]+)', log)]
    ends = [float(x) for x in re.findall(r'silence_end: ([\d.]+)', log)]
    return list(zip(starts, ends + [duration(path)] * (len(starts) - len(ends))))


def voice_span(path):
    """Where the voice starts and stops: the first and last sound above -45 dB."""
    length = duration(path)
    quiet = silences(path, 0.08)
    begin = quiet[0][1] if quiet and quiet[0][0] < 0.01 else 0.0
    end = quiet[-1][0] if quiet and quiet[-1][1] >= length - 0.05 else length
    return max(0.0, begin - LEAD), min(length, end + TAIL)


def stretch_pauses(src, dst):
    """Copy src to dst with every pause between words PAUSE_ADD longer."""
    length = duration(src)
    gaps = [(a + b) / 2 for a, b in silences(src, PAUSE_MIN) if a > 0.05 and b < length - 0.05]
    with wave.open(str(src)) as w:
        params, rate, frames = w.getparams(), w.getframerate(), w.readframes(w.getnframes())
    width = params.sampwidth * params.nchannels
    out, at = [], 0
    for t in gaps:
        cut = int(t * rate) * width
        out += [frames[at:cut], bytes(int(PAUSE_ADD * rate) * width)]
        at = cut
    with wave.open(str(dst), 'wb') as w:
        w.setparams(params)
        w.writeframes(b''.join(out + [frames[at:]]))


def loudness(path):
    log = ffmpeg('-i', str(path), '-af', 'loudnorm=print_format=json', '-f', 'null', '-')
    return float(json.loads(log[log.rindex('{'):log.rindex('}') + 1])['input_i'])


def render(src, name, dry):
    begin, end = voice_span(src)
    with tempfile.TemporaryDirectory() as tmp:
        cut = Path(tmp) / 'cut.wav'
        ffmpeg('-y', '-ss', f'{begin:.3f}', '-to', f'{end:.3f}', '-i', str(src), '-ac', '1', '-ar', '44100',
               '-af', f'afade=t=in:d=0.01,afade=t=out:st={max(0.0, end - begin - 0.08):.3f}:d=0.08', str(cut))
        stretch_pauses(cut, dry)
    gain = LUFS - loudness(dry)
    length = duration(dry) + RING_S
    # The hall: decaying pink noise, a different one on each side, heard 30 ms
    # late and without the voice's lows and hiss.
    decay = f"aeval='val(0)*exp(-{6.91 / HALL_S:.3f}*t)':c=same,aformat=channel_layouts=mono"
    hall = ';'.join(f'anoisesrc=d={HALL_S}:c=pink:r=44100:seed={seed},{decay}[ir{seed}]' for seed in (11, 23))
    graph = (f'[0:a]volume={gain:.2f}dB,pan=stereo|c0=c0|c1=c0,apad=pad_dur={RING_S},asplit=2[dry][send];{hall};'
             '[ir11][ir23]join=inputs=2:channel_layout=stereo[ir];'
             '[send]highpass=f=250,lowpass=f=5500,adelay=30|30[sent];[sent][ir]afir=irnorm=2[wet];'
             f'[dry][wet]amix=inputs=2:weights=1 {WET}:normalize=0,atrim=end={length:.3f},'
             f'afade=t=out:st={length - 0.6:.3f}:d=0.6,'
             f'alimiter=limit={10 ** (PEAK / 20):.3f}:attack=5:release=50:level=disabled[out]')
    ffmpeg('-y', '-i', str(dry), '-filter_complex', graph, '-map', '[out]', '-c:a', 'libmp3lame', '-b:a', '128k',
           str(OUT / f'{name}.mp3'))
    print(f'{name:24s} {length:5.1f}s  {gain:+.1f} dB', file=sys.stderr)


def script_lines():
    body = SCRIPT.read_text().split('\n---\n', 1)[1]
    return {head.strip(): ' '.join(rest.split()) for head, rest in
            (block.split('\n', 1) for block in re.split(r'^## ', body, flags=re.M)[1:])}


def phrases(text):
    """The subtitles: one per sentence, long sentences split at their commas."""
    out = []
    for sentence in re.split(r'(?<=[.!?])\s+', text):
        if len(sentence) <= CAPTION_CHARS:
            out.append(sentence)
            continue
        parts, line = re.split(r'(?<=[,:;])\s+', sentence), ''
        for part in parts:
            if line and len(line) + 1 + len(part) > CAPTION_CHARS:
                out.append(line)
                line = part
            else:
                line = f'{line} {part}'.strip()
        out.append(line)
    return out


def token(word):
    return re.sub(r'[^a-z0-9]', '', word.lower())


def caption(model, dry, text):
    """[start in seconds, words] for each subtitle of text, timed against the take."""
    heard = [w for seg in model.transcribe(str(dry), word_timestamps=True)[0] for w in seg.words]
    lines = phrases(text)
    words = [(i, token(w)) for i, line in enumerate(lines) for w in line.split()]
    match = difflib.SequenceMatcher(None, [w for _, w in words], [token(w.word) for w in heard], autojunk=False)
    starts = {}
    for a, b, size in match.get_matching_blocks():
        for k in range(size):
            starts.setdefault(words[a + k][0], heard[b + k].start)
    cues, last = [], 0.0
    for i, line in enumerate(lines):
        last = max(last, starts.get(i, last) - 0.1) if i else 0.0  # up just before it is said
        cues.append([round(last, 2), line])
    return cues


def main():
    takes = []
    for arg in map(Path, sys.argv[1:]):
        takes += sorted(p for p in arg.iterdir() if p.is_file()) if arg.is_dir() else [arg]
    takes = [p for p in takes if NAME.match(p.stem)]
    if not takes:
        sys.exit(__doc__)
    OUT.mkdir(parents=True, exist_ok=True)
    text = script_lines()
    captions = json.loads(CAPTIONS.read_text()) if CAPTIONS.exists() else {}
    model = None
    with tempfile.TemporaryDirectory() as tmp:
        for p in takes:
            dry = Path(tmp) / f'{p.stem}.wav'
            render(p, p.stem, dry)
            if p.stem.endswith('-fact'):
                if model is None:
                    from faster_whisper import WhisperModel
                    model = WhisperModel('small.en', compute_type='int8')
                captions[p.stem] = caption(model, dry, text[p.stem])
    CAPTIONS.write_text(json.dumps(dict(sorted(captions.items())), indent=1, ensure_ascii=False) + '\n')


if __name__ == '__main__':
    main()
