# Yamaha P-70 / P-70S MIDI support

The P-70 and P-70S use round 5-pin DIN MIDI IN/OUT. With a USB MIDI
interface, connect the interface's **MIDI OUT** to the Yamaha's **MIDI IN**.
No connection to MIDI OUT on the piano is required for OldPsalter playback.
The interface's Web MIDI name does not identify the keyboard.

In OldPsalter open **Menu → Settings → MIDI keyboard**, connect MIDI, and
choose the interface under **Playback output**. Open **Keyboard setup**,
then set **Keyboard model → Yamaha P-70 / P-70S**. **Keyboard tone** lists all
ten onboard sounds. **Keep current tone** sends no patch change until you
choose a preset. The last Yamaha preset is remembered separately from your
Casio setting, for the same output on this browser. The app applies changes
only when you press Play. It does not read or change the Yamaha's panel tone.

[Yamaha P-70/P-70S Owner's Manual](https://de.yamaha.com/files/download/other_assets/3/334063/p70_fr_om.pdf#page=28),
MIDI Data Format section 4, lists Bank MSB/LSB and one-based program numbers.
The app transmits CC0, CC32 and zero-based Program Change on channel 1; the
two Grand Pianos, two Church Organs, and two Harpsichords use distinct bank LSBs
despite sharing their respective program numbers. Default sustain is Strong
on the four piano sounds and Off on the six others, unless explicitly set.
No samples are downloaded or SysEx used.
