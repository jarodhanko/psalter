# Third-party notices

## King James Version Psalm text

The offline Psalm corpus at `src/data/psalms/kjvPsalms.json` is adapted
from eBible.org's King James (Authorized) Version (`eng-kjv2006`), which eBible
identifies as the standardized 1769 text and public domain. The source archive
is <https://ebible.org/Scriptures/eng-kjv2006_usfx.zip>; details and the source's
UK Letters Patent caveat are documented in [docs/kjv-psalms.md](docs/kjv-psalms.md).

## Existing third-party assets

This application ships the following third-party runtime components and assets.

## React and ReactDOM

Copyright (c) Meta Platforms, Inc. and affiliates.

React and ReactDOM are distributed under the MIT License:

    MIT License

    Copyright (c) Meta Platforms, Inc. and affiliates.

    Permission is hereby granted, free of charge, to any person obtaining a copy
    of this software and associated documentation files (the "Software"), to deal
    in the Software without restriction, including without limitation the rights
    to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
    copies of the Software, and to permit persons to whom the Software is
    furnished to do so, subject to the following conditions:

    The above copyright notice and this permission notice shall be included in all
    copies or substantial portions of the Software.

    THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
    IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
    FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
    AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
    LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
    OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
    SOFTWARE.

- Project: https://react.dev/
- License: https://github.com/facebook/react/blob/main/LICENSE

## ABCJS

Copyright (c) 2009-2026 Paul Rosen and Gregory Dyke. ABCJS is distributed under the MIT License:

    Copyright (c) 2009-2026 Paul Rosen and Gregory Dyke

    Permission is hereby granted, free of charge, to any person obtaining a copy
    of this software and associated documentation files (the "Software"), to deal
    in the Software without restriction, including without limitation the rights
    to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
    copies of the Software, and to permit persons to whom the Software is
    furnished to do so, subject to the following conditions:

    The above copyright notice and this permission notice shall be included in
    all copies or substantial portions of the Software.

    THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
    IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
    FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
    AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
    LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
    OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
    THE SOFTWARE.

- Project: https://github.com/paulrosen/abcjs
- License: https://github.com/paulrosen/abcjs/blob/main/LICENSE.md

## Workbox

The generated service worker includes Workbox code. This distribution modifies Workbox 7.4.1 to limit concurrent precache requests and wait for their cache writes before completing installation.

Copyright 2018 Google LLC

Workbox is distributed under the MIT License:

    Copyright 2018 Google LLC

    Permission is hereby granted, free of charge, to any person obtaining a copy
    of this software and associated documentation files (the "Software"), to deal
    in the Software without restriction, including without limitation the rights
    to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
    copies of the Software, and to permit persons to whom the Software is
    furnished to do so, subject to the following conditions:

    The above copyright notice and this permission notice shall be included in
    all copies or substantial portions of the Software.

    THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
    IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
    FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
    AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
    LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
    OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
    THE SOFTWARE.

- Project: https://github.com/GoogleChrome/workbox
- License: https://github.com/GoogleChrome/workbox/blob/main/LICENSE

## FluidR3 original soundfont attribution and MIT notice

Fluid (R3) SoundFont by Frank Wen. Copyright (c) 2000-2002, 2008 Frank Wen <getfrank@gmail.com>.

The original FluidR3 soundfont was released under MIT; its complete notice is preserved below. The vendored MIDI.js MP3 exports are identified by their immediate upstream as Creative Commons Attribution 3.0 United States, and that notice is also preserved in the instrument sections. These third-party grants are separate from this application's original-code MIT grant.

Original source credits: Suren M. Seron; Scott Hanan; Steve Aupperle; Chris Gillman; Alex Taubr; Chris Prola; Andrew Klenk; Winfried Hubbe; Dylan; Tim; Gort; Uros Katic; Ethan Winer (https://www.ethanwiner.com/). The original author also thanks Toby Smithe.

Original README: https://sources.debian.org/data/main/f/fluid-soundfont/3.1-5/README
Original MIT notice: https://sources.debian.org/data/main/f/fluid-soundfont/3.1-5/COPYING
Immediate export source and license: https://github.com/paulrosen/midi-js-soundfonts/blob/cbd6b6f6d1af89ebfb69402860741288f08ff8b7/README.md

    Copyright (c) 2000-2002, 2008 Frank Wen <getfrank@gmail.com>

    Permission is hereby granted, free of charge, to any person
    obtaining a copy of this software and associated documentation
    files (the "Software"), to deal in the Software without
    restriction, including without limitation the rights to use,
    copy, modify, merge, publish, distribute, sublicense, and/or sell
    copies of the Software, and to permit persons to whom the
    Software is furnished to do so, subject to the following
    conditions:

    The above copyright notice and this permission notice shall be
    included in all copies or substantial portions of the Software.

    THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND,
    EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES
    OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND
    NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT
    HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY,
    WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING
    FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR
    OTHER DEALINGS IN THE SOFTWARE.

## FluidR3_GM acoustic grand piano samples

The files under `public/soundfonts/FluidR3_GM/acoustic_grand_piano-mp3/` are generated from the FluidR3_GM soundfont and distributed under the Creative Commons Attribution 3.0 United States license.

They were vendored from Paul Rosen's `midi-js-soundfonts` fork at commit `cbd6b6f6d1af89ebfb69402860741288f08ff8b7` on 2026-09-20. The repository credits the original MIDI.js soundfont project and identifies FluidR3_GM as CC BY 3.0.

- Source: https://github.com/paulrosen/midi-js-soundfonts/tree/cbd6b6f6d1af89ebfb69402860741288f08ff8b7/FluidR3_GM/acoustic_grand_piano-mp3
- Source notes: https://github.com/paulrosen/midi-js-soundfonts/blob/cbd6b6f6d1af89ebfb69402860741288f08ff8b7/README.md
- License: https://creativecommons.org/licenses/by/3.0/us/

Changes: no audio content was modified; the individual MP3 sample files were copied unchanged so ABCJS can play while offline.

`npm run validate:audio-assets` checks all 89 files, their total byte size, MP3 signatures, and the repository's pinned aggregate SHA-256 digest.

## Salamander concert-grand piano samples

Location: `public/soundfonts/FluidR3_Salamander_GM/acoustic_grand_piano-mp3/`

These 89 MP3 files were copied byte-for-byte from Educandu's exports of Salamander Grand Piano V3+2020-06-02 by Alexander Holm, at commit ebd5724f5d334b5b6347562b0044f75e16df90b7, on 2026-09-23. Educandu used the 44.1 kHz/16-bit recordings, selected velocity layer 5, pitch-shifted intervening notes with SoundStretch, and encoded 128 kb/s MP3s. This project made no further audio changes.

The original sample release is available under Creative Commons Attribution 3.0 Unported (CC BY 3.0): https://creativecommons.org/licenses/by/3.0/. We retain that attribution and license basis rather than relying on worldwide public-domain status. The creator later stated that the library is public domain, using the date “4.3.2022” on the linked page; that statement is additional provenance, not a warranty of rights in every jurisdiction.

Attribution: Salamander Grand Piano by Alexander Holm. Upstream MP3 preparation by Educandu.

Source: https://github.com/educandu/abcjs-soundfonts/tree/ebd5724f5d334b5b6347562b0044f75e16df90b7/FluidR3_Salamander_GM/acoustic_grand_piano-mp3
Source notes: https://github.com/educandu/abcjs-soundfonts/blob/ebd5724f5d334b5b6347562b0044f75e16df90b7/README.md
Original sample license and attribution: https://github.com/educandu/abcjs-soundfonts/blob/ebd5724f5d334b5b6347562b0044f75e16df90b7/SalamanderGrandPianoV3_44.1khz16bit/README
Creator's page: https://rytmenpinne.wordpress.com/sounds-and-such/salamander-grandpiano/
Upstream conversion recipe: https://github.com/educandu/abcjs-soundfonts/blob/ebd5724f5d334b5b6347562b0044f75e16df90b7/gulpfile.js
License: https://creativecommons.org/licenses/by/3.0/

All 89 files remain available offline. The audio asset validator checks their count, total bytes, MP3 signatures, and pinned aggregate SHA-256 digest.

## FluidR3_GM church organ samples

The 88 source files under `public/soundfonts/FluidR3_GM/church_organ-mp3/` were vendored from the same Paul Rosen `midi-js-soundfonts` fork and commit on 2026-09-22. They are generated from FluidR3_GM and distributed under Creative Commons Attribution 3.0 United States.

- Source: https://github.com/paulrosen/midi-js-soundfonts/tree/cbd6b6f6d1af89ebfb69402860741288f08ff8b7/FluidR3_GM/church_organ-mp3
- Source notes: https://github.com/paulrosen/midi-js-soundfonts/blob/cbd6b6f6d1af89ebfb69402860741288f08ff8b7/README.md
- License: https://creativecommons.org/licenses/by/3.0/us/

Changes: the source MP3 files were copied unchanged. The extra `Db8.mp3` was derived from `C8.mp3` for the app's full transposition range using FFmpeg 4.4 (`asetrate=46722,aresample=44100`, `libmp3lame -q:a 2`); it retains the same CC BY 3.0 US license.

`npm run validate:audio-assets` checks all 89 organ files, their total byte size, MP3 signatures, and the pinned aggregate SHA-256 digest.
# Additional hymn editions

The two additional hymnbooks retain source-specific credits and rights in each song's attribution section and original ABC. Most selected sources assert public-domain status in the United States only; their statements do not establish worldwide clearance. OpenPsalm arrangements are licensed under [Creative Commons Attribution 4.0](https://creativecommons.org/licenses/by/4.0/), with the credited creators, source links and conversion/normalization statement retained for each edition. New contributions in David Berger and Chuck Israels' *The Public Domain Song Anthology* (Aperio Press, 2020, [DOI](https://doi.org/10.32881/book2)) are dedicated under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/); underlying-work and territorial qualifications remain separate.

The app preserves the selected source editions. Transcription, ABC conversion and display-only normalization do not confer rights to unrelated recording arrangements or protected modern additions. See the original edition and attribution for each hymn.

## Optional FluidR3_GM instrument packs

The optional nylon guitar and harpsichord samples in `public/soundfonts/optional-v1/`
are based on FluidR3_GM, distributed under Creative Commons Attribution 3.0
United States. They were obtained from Paul Rosen's `midi-js-soundfonts` fork,
commit `cbd6b6f6d1af89ebfb69402860741288f08ff8b7`, on 2026-10-04. The fork credits
the original MIDI.js soundfont project (gleitz / MIDI.js).

- Source and credits: https://github.com/paulrosen/midi-js-soundfonts/blob/cbd6b6f6d1af89ebfb69402860741288f08ff8b7/README.md
- Original samples: https://github.com/paulrosen/midi-js-soundfonts/tree/cbd6b6f6d1af89ebfb69402860741288f08ff8b7/FluidR3_GM
- License: https://creativecommons.org/licenses/by/3.0/us/

Changes: 176 original MP3 files are copied unchanged. Each instrument adds a
`Db8.mp3` derived from its own `C8.mp3` using FFmpeg 7.1.5
(`asetrate=46722,aresample=44100`, `libmp3lame -q:a 2`). Both derived files retain
the same CC BY 3.0 US license. Detailed source blob hashes, derivation filter,
final bytes, and aggregate SHA-256 digests are recorded in
`docs/audio/optional-instruments-provenance.json` and the adjacent upstream
manifests. Runtime per-sample SHA-256 checks use
`src/features/viewer/optionalInstrumentManifest.json`.

These two packs download only when selected. They are excluded from the app's
initial offline precache; a successful complete download is saved for offline
playback when browser storage permits. This does not change the three existing
fully precached instruments.

Audio source-only distribution and reproduction

This source repository excludes all MP3 binaries. The explicit audio:prepare setup fetches the pinned upstream originals and creates the three documented Db8 extensions. See docs/audio/setup.md and docs/audio/source-manifest.json for exact pins and reproduction requirements. A prepared distribution retains every notice above. The organ Db8 can be reproduced with FFmpeg 7.1.5 plus hash-gated historical encoder-label/length/CRC metadata reconstruction; it has identical audio frames and decoded PCM and retains the historical MP3 bytes. This reconstruction does not mean FFmpeg 4.4 was run. Guitar and harpsichord reproduce directly with the documented FFmpeg 7.1.5 recipe.

The screen renderer includes abc2svg 1.22.1 under LGPL-3.0-or-later and its music font under OFL-1.1. The applicable notices, source download and build instructions are listed in [the bundled notices](public/THIRD_PARTY_NOTICES.txt). The corresponding sources are tracked in [vendor/abc2svg-1.22.1](vendor/abc2svg-1.22.1).

## Warm grand (separately licensed optional piano)

*Salamander Grand Piano V3*, recordings by Alexander Holm,
[CC BY 3.0 Unported](https://creativecommons.org/licenses/by/3.0/).
[Original collection](https://archive.org/details/SalamanderGrandPianoV3);
[pinned FLAC edition](https://github.com/sfzinstruments/SalamanderGrandPiano/tree/3382bf9496bba2486f5ab0de55a264d1dfc38404).
OldPsalter adapts the third touch layer into 89 MP3s, converting to mono,
transposing nearest samples, matching gain, trimming and fading the tails.
The project's MIT grant does not cover these samples. See [auditable audio
provenance and preparation](docs/audio/warm-grand.md).
