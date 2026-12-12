# Casio PX-S3000 MIDI tones

In Score settings, connect MIDI and choose the output. OldPsalter selects the
Casio profile automatically only when the output name identifies the PX-S3000.
If your PX-S3000 appears as **CASIO USB-MIDI**, open **Set up a Casio PX-S3000**, then choose **Keyboard model →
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

## Follow the piano's panel tone

On the PX-S3000, opt in under **Settings → Keyboard tone → Use piano’s tone**. See **Keyboard setup** for the piano’s transmit-channel setting. If the two ports are not a unique matching pair, select your PX-S3000 under **Casio tone input** (disconnect other Casios with identical names if unsure). Leave the piano in single-tone mode with Upper 1 on **Keyboard Channel 1** (Casio’s FUNCTION MIDI menu, setting 89). Select or reselect a tone on the piano after connecting. The app can't read the tone already showing on the piano; until it sees a new choice it uses Grand Piano Mellow. Detaching the port clears the captured sound, not the opt-in preference or chosen input ID.

[Casio MIDI Implementation](https://www.casio.com/content/dam/casio/global/support/manuals/electronic-musical-instruments/pdf/2022/mutual/PXS1000_3000_MIDI_EN.pdf), §§1.3.2, 7.1, and 8: a panel selection transmits Bank Select and Program Change, and the receiver applies them in the matching external part. An opted-in, matched input listens only for an Upper 1 (channel 1) CC0 followed by a channel 1 Program Change within 500 ms, with no conflicting bank LSB. It does not mirror other messages or play anything from input. The tuple is sent to the external channel 1 part only on the next app Play; choosing a new tone mid-song or mid-repeat does not change that pass. Known pianos keep the normal Strong default; other or unknown tones default to no MIDI sustain unless explicitly selected. No SysEx, note logging, layer/split/effect copying, or tone query. See [PX-S3000 User's Guide](https://www.casio.com/content/dam/casio/global/support/manuals/electronic-musical-instruments/pdf/008-en/p/PXS3000_usersguide_EN.pdf#page=60) for Keyboard Channel.
