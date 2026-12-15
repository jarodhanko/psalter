# Warm grand (optional)

The source-only mirror does not track MP3 files. [Explicit audio setup](setup.md) downloads this separately licensed pack from OldPsalter and checks every file against its pinned size, SHA-256, and Git blob SHA-1. The complete build serves its own local copies; there is no runtime dependence on the OldPsalter host for a self-hosted build.

Warm grand uses a softer recorded touch from Alexander Holm's *Salamander
Grand Piano V3*, a Yamaha C5. The old Concert grand, Compact piano, and Church
organ remain unchanged. This is a separate acoustic piano preset, not an EQ
or reverb effect on the old bank. Notation, tempo, voicing, dynamics,
articulation, note following, and external MIDI routing keep their existing
logic. Warm grand changes each note's recorded timbre; it does not emulate
a continuum of hammer strikes or pedals.

The recordings are [CC BY 3.0 Unported](https://creativecommons.org/licenses/by/3.0/),
from the [original collection](https://archive.org/details/SalamanderGrandPianoV3)
via [the pinned FLAC edition](https://github.com/sfzinstruments/SalamanderGrandPiano/tree/3382bf9496bba2486f5ab0de55a264d1dfc38404).
OldPsalter selects velocity layer 3 of 16; copies recorded tones in minor thirds,
retunes intermediate keys from their nearest recording, converts to mono,
trims a short leading gap and the longest tails, and level-matches the first
0.75 seconds to the existing Concert grand before encoding MP3. A peak ceiling
prevents gain matching from clipping the attack. No reverb or piano FX are
added. Source and final digests are listed in warm-grand-provenance.json.

A0–Db8: 89 samples, 2,061,784 bytes. Selecting it fetches only the optional
pack, with the same per-file SHA-256 and offline cache checks as Guitar and
Harpsichord, and no initial SW precache. If its bank fails to download on Play,
the app plays Compact piano temporarily, preserving the selection. No MIDI
permission or internet-only playback is added. Short sample tails decay
naturally; unusually long holds can outlast the recorded sample.

Rebuild locally from the repository root using Python 3, NumPy, and
imageio-ffmpeg: `python tools/generate-warm-grand.py --scratch /path/to/scratch`.
The scratch directory receives the input FLACs, bank provenance, and sample
manifest. Update the Warm grand manifest entry and provenance only when
intentionally changing the bank, then run `npm run validate:audio-assets` and
the normal production build/validator. Exact MP3 bytes depend on the encoder
version; compare to committed digests before distributing.

Warm grand, Concert grand and Compact piano offer **Piano sustain** in
Score settings. Strong is the default; an older Warm grand switch set to
Off retains Off, and On reads as Strong. The level is remembered separately
for each piano and takes effect on the next Play. Light, Medium and Strong
carry eligible releases up to 160, 320 and 520 ms. Chord changes, same-pitch
re-attacks, detached notes and rests cut the carry. The virtual pedal adds
no room reverb and does not change written onsets, note following or MIDI.
Sustain is not applied to organ, guitar or harpsichord.
