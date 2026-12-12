# Automatic MIDI sustain

Connect a keyboard in Score settings, choose it under Playback output, and
set **MIDI sustain** to **Off**, **Light**, **Medium**, or **Strong**. The
choice applies on the next Play. Strong is the default for a named piano or
electric piano tone. Other tones and **Keep current tone** default to Off,
which sends no pedal messages. An explicit choice is remembered locally for
that output. This is independent of **Piano sustain** for built-in instruments.

The player sends standard channel 1 damper pedal CC64 with values 127 (on)
and 0 (off). The levels control maximum hold time (100, 200, or 360 ms), not
pedal pressure; they can sound alike on passages that need a quick release.
The pedal adds resonance while chords are held and only catches released
pitches while other notes remain held. It lifts before new attacks or
silence and skips marked detached notes. Written notes, articulation, and
note following are unchanged.
A solo melody or a tightly spaced passage may use little or no pedal.

An enabled session releases the pedal at the start and end of playback, between
passes, on Stop, and when switching outputs. It attempts the same when a MIDI
device disconnects, but a physically unplugged keyboard cannot receive that
last message; if it keeps ringing, release or reset the keyboard's own pedal.
No SysEx or firmware changes are involved.

The [Casio PX-S1000/PX-S3000 MIDI implementation, section 7.8](https://www.casio.com/content/dam/casio/global/support/manuals/electronic-musical-instruments/pdf/008-en/p/PXS3000_midiimplementation_A_EN.pdf#page=9)
document confirms receipt of controller 64. Some of its piano tones can
interpret intermediate values; using 0/127 also works with binary damper
implementations. A connected instrument has to support receiving this message.
