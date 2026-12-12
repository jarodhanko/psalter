# External MIDI keyboard profiles

Open **Menu → Settings → MIDI keyboard**, connect MIDI, and choose the MIDI
port under **Playback output**. Open **Keyboard setup** to select your exact
model. Generic stays on MIDI channel 1 and sends no tone change. Except for
the previously supported exact PX-S3000 model name, a port name never assigns
a keyboard profile. Your explicit settings are local to this browser and
output; no MIDI permission or connection is restored on app launch.

- **Yamaha P-71 / P-71B:** Connect a data cable to the piano's USB TO HOST
  port and choose the model manually. The
  [P-71 owner's manual](https://data.yamaha.com/files/download/other_assets/8/792848/p71_en_om_a0.pdf#page=18)
  confirms Program and Control Change reception and lists the same ten voices
  as the [Yamaha P-45 MIDI Reference](https://data.yamaha.com/files/download/other_assets/6/333226/p45_en_mr_c0.pdf#page=2).
  Yamaha lists both models together in its
  [support guidance](https://faq.yamaha.com/uk/s/article/000001279?language=en_US).
  The P-71 profile uses that P-45 bank map (MSB 108); this is a compatibility
  mapping, not an independent measurement on a P-71. Tone changes go out
  on the next Play only. **Keep current tone** sends no patch change. This
  profile does not use the P-70's different bank values or a DIN adapter.
- **Roland FP-30X / FP-60X / FP-90X:** Pick a tone on the instrument. Per
  [Roland support](https://support.roland.com/hc/en-us/articles/14535225011611-FP-30X-FP-60X-FP-90X-How-to-play-the-selected-sound-via-MIDI),
  the profile plays that sound on MIDI channel 4. There is no app tone menu,
  bank/program change, input listener, or automatic sustain for this profile.
  The person playing can choose the sustain level. Model changes stop playback
  and release the App's pedal and sounding notes on their original channel.
- **Kawai ES120 (Multi-timbral Off):** Choose from all 25 native voices. Use
  MIDI channel 1 and the documented Multi-timbral **Off** mode. If you changed
  the factory setting, use FUNCTION + C♯2 for Off and FUNCTION + C3 for
  channel 1 on the ES120 itself. The app sends only Program Change (0–24 on the
  wire), no bank bytes or mode command. The **On** mode uses a different table
  and is not supported by this profile. See [ES120 MIDI Settings manual, pp. 2–5](https://www.kawai-global.com/data/manuals/es120/ES120_MIDI_Settings_Manual_EN_R100.pdf#page=4).
- **Korg B2 (original):** Choose from all 12 native voices. Keep MIDI receive
  channel 1 and Program Change / Control Change enabled (power-up settings).
  Bank MSB 121, table LSB, and the listed zero-based program apply to external
  playback, not the sound you hear when pressing the B2 keys. The B2 profile
  releases each note via Note On with velocity zero, supported by its MIDI
  implementation. This profile is not intended for B2+. See [B2 owner's
  manual, p. E-4](https://cdn.korg.com/us/support/download/files/ac1ed0140c35b26dc11aa935072e36c9.pdf#page=1)
  and [B2 MIDI Implementation, §2.1](https://cdn.korg.com/us/support/download/files/e2cf685908023aa03cff8fb1aac920a5.txt).

The ES120 and B2 keep their current tone until you choose a preset; the app
applies the preset on the next Play. Acoustic and electric pianos default to
Strong sustain. Other or unspecified tones default to Off. All can use an
explicit MIDI sustain level; this is separate from built-in-instrument sustain.
The app does not use SysEx or load any more audio samples for these profiles.

See also [Yamaha P-70/P-70S](yamaha-p70-midi.md) and
[Casio PX-S3000](casio-midi-tones.md).
