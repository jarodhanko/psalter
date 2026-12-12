# Casio PX-S3000 MIDI tones

In Score settings, connect MIDI and choose the output. OldPsalter selects the
Casio profile automatically only when the output name identifies the PX-S3000.
If your PX-S3000 appears as **CASIO USB-MIDI**, choose **Keyboard model →
Casio PX-S3000** once. Other Casio models may share that USB name, so the
app does not assign a profile based on that name alone. Alesis and Recital
ports remain generic; use their onboard tone controls.

The Casio profile defaults to **Grand Piano Mellow**. An explicitly chosen
tone (including **Keep current tone**) and model are remembered for this
output on this browser, but not the MIDI connection or permission. Generic
outputs stay on the keyboard's own tone. To disable the Casio tone choices,
select **Generic MIDI keyboard**. Tone choice applies on the next Play, not
as soon as a setting is opened.

The 19 presets are native sounds on the keyboard: no extra samples or
downloads, no SysEx, and no changes to the keyboard's firmware or layout.
The app sends channel 1 Bank Select MSB (CC0), Bank Select LSB 0 (CC32),
then Program Change once per Play. It sends none of these for Keep current
tone. Piano and electric piano presets default to Strong MIDI sustain; other
presets default to Off, unless you've chosen a level explicitly for that output.

Tone values come from Casio's [PX-S3000 Built-in Music Data Lists, Tone List](https://support.casio.com/storage/en/manual/pdf/EN/008/PXS3000_builtinmusicdatalist_A_EN.pdf#page=1).
Message order and damper behavior follow Casio's [MIDI Implementation](https://support.casio.com/storage/en/manual/pdf/EN/008/PXS1000_3000_MIDI_EN.pdf#page=7).
Casio's [connection guide](https://support.casio.com/storage/en/manual/pdf/EN/008/PXS3000_connectionguide_A_EN.pdf#page=5)
documents the generic device name.
