"""Generate optional Warm grand from pinned CC BY recordings.

Run from the project root with Python 3, numpy and imageio-ffmpeg.
Use an empty external scratch directory: --scratch /path/to/scratch.
See docs/audio/warm-grand.md for provenance and reproducibility details.
"""
import argparse
import hashlib
import json
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import subprocess
import time
from urllib.parse import quote
from urllib.request import urlopen

import imageio_ffmpeg
import numpy as np

REV = '3382bf9496bba2486f5ab0de55a264d1dfc38404'
SOURCE = 'https://raw.githubusercontent.com/sfzinstruments/SalamanderGrandPiano/' + REV + '/Samples/'
LAYER = 3
RATE = 32000
MAX_SECONDS = 5.25
SOURCES = 'C C# D D# E F F# G G# A A# B'.split()
NAMES = 'C Db D Eb E F Gb G Ab A Bb B'.split()
FFMPEG = imageio_ffmpeg.get_ffmpeg_exe()
ASSETS = Path('public/soundfonts')
TARGET = ASSETS / 'optional-v1/warm_grand_piano-mp3'
REFERENCE = ASSETS / 'FluidR3_Salamander_GM/acoustic_grand_piano-mp3'
DIGEST = hashlib.sha256


def run(args, data=None):
    return subprocess.run([FFMPEG, '-hide_banner', '-v', 'error', *args],
                          check=True, capture_output=True, input=data).stdout


def fetch(pitch):
    name = f'{SOURCES[pitch % 12]}{pitch // 12 - 1}v{LAYER}.flac'
    local = scratch / name
    if not local.exists():
        last = None
        for attempt in range(3):
            try:
                with urlopen(SOURCE + quote(name), timeout=20) as response:
                    content = response.read()
                if not content.startswith(b'fLaC'):
                    raise ValueError('Not a FLAC: ' + name)
                local.write_bytes(content)
                break
            except Exception as exc:
                last = exc
                time.sleep(attempt + 1)
        else:
            raise last
    return pitch, local


def pcm(path, filters=[]):
    frames = run(['-i', str(path), *filters, '-ar', str(RATE), '-ac', '1',
                  '-f', 'f32le', '-'])
    return np.frombuffer(frames, dtype='<f4').copy()


def rms(x):
    return float(np.sqrt(np.mean(np.square(x, dtype=np.float64))))


def render(pitch):
    name = f'{NAMES[pitch % 12]}{pitch // 12 - 1}'
    nearest = min(inputs, key=lambda p: abs(p - pitch))
    rate = round(48000 * 2 ** ((pitch - nearest) / 12))
    x = pcm(inputs[nearest], ['-af', f'asetrate={rate}', '-t', str(MAX_SECONDS)])
    ref = pcm(REFERENCE / f'{name}.mp3', ['-t', '0.75'])
    lead_in = RATE // 50  # One small block to distinguish lead-in from the attack.
    active = np.flatnonzero(np.abs(x) >= np.max(np.abs(x)) * 0.006)
    if not len(active) or len(x) < RATE // 4:
        raise ValueError(f'Silent/short source: {name}')
    x = x[max(0, active[0] - lead_in // 5):]
    level = rms(ref)
    x *= min(level / rms(x[:int(RATE * .75)]), .84 / np.max(np.abs(x)))
    tail = min(len(x)//5, RATE//5)
    x[-tail:] *= np.linspace(1, 0, tail, dtype=np.float32)
    mp3 = run(['-f', 'f32le', '-ar', str(RATE), '-ac', '1', '-i', '-', '-c:a', 'libmp3lame',
               '-q:a', '4', '-map_metadata', '-1', '-write_xing', '0', '-f', 'mp3', '-'],
              x.astype('<f4').tobytes())
    (TARGET / f'{name}.mp3').write_bytes(mp3)
    return {'name': name, 'bytes': len(mp3), 'sha256': DIGEST(mp3).hexdigest()}


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('--scratch', type=Path, required=True)
    args = ap.parse_args()
    scratch = args.scratch
    scratch.mkdir(parents=True, exist_ok=True)
    TARGET.mkdir(parents=True, exist_ok=True)
    with ThreadPoolExecutor(max_workers=6) as pool:
        inputs = dict(pool.map(fetch, range(21, 109, 3)))
        print(f'Prepared {len(inputs)} upstream recordings', flush=True)
        rows = sorted(pool.map(render, range(21, 110)), key=lambda v: v['name'] + '.mp3')
    paths = sorted(TARGET.glob('*.mp3'), key=lambda file: file.name)
    combined = DIGEST()
    for file in paths:
        combined.update(file.name.encode('ascii') + b'\x00' + file.read_bytes())
    provenance = {
        'bank': 'warm_grand_piano',
        'album': 'Salamander Grand Piano V3',
        'author': 'Alexander Holm',
        'license': 'CC BY 3.0',
        'licenseUrl': 'https://creativecommons.org/licenses/by/3.0/',
        'upstream': 'https://github.com/sfzinstruments/SalamanderGrandPiano/tree/' + REV,
        'revision': REV,
        'velocityLayer': LAYER,
        'sources': {file.name: DIGEST(file.read_bytes()).hexdigest() for file in inputs.values()},
        'fileCount': len(rows),
        'bytes': sum(row['bytes'] for row in rows),
        'sha256': combined.hexdigest(),
    }
    (scratch / 'warm-grand-manifest.json').write_text(json.dumps(rows, indent=2) + '\n')
    (scratch / 'warm-grand-provenance.json').write_text(json.dumps(provenance, indent=2) + '\n')
    print(json.dumps({p: provenance[p] for p in ('fileCount', 'bytes', 'sha256')}))
