# Following the Casio PX-S3000 tone

OldPsalter recognizes the PX-S3000 by its model name. If your piano appears as **CASIO USB-MIDI**, open **Settings → Set up a Casio PX-S3000** and select **Casio PX-S3000** as the keyboard model. Several Casio models share the USB name; leave the profile on Generic for an unknown model.

With the PX-S3000 profile, choose the tone on the piano. Reselect it once after connecting so OldPsalter can hear the change, then use **Play** or **Book Shuffle**. If the matching input is ambiguous, choose it under **Keyboard input**. Use the piano’s transmit channel (normally 1); use Upper 1 without a split or layer for tone matching.

The piano plays incoming MIDI through a separate sound part. The app sends a bank and program to that part only after receiving a matching tone change from the keyboard. Until then it leaves the MIDI playback tone unchanged. The old in-app Casio preset list is gone; other keyboard profiles keep their own tone choices. This does not change the piano’s local panel tone.

**Copy keyboard effects** is on by default for the PX-S3000 and off by default for other profiles. It uses supported effect controls the selected input actually sends, not a snapshot of the front panel. Some models send few or none; local brilliance, layered sounds, volume and pedals are not copied. Turning this off does not disable Casio tone matching. OldPsalter’s MIDI sustain setting still applies.

Sources: [Casio PX-S1000/PX-S3000 MIDI implementation](https://support.casio.com/storage/en/manual/pdf/EN/008/PXS1000_3000_MIDI_EN.pdf), §§1.3.2, 7.1 and 8, and the [MIDI Association control-change list](https://midi.org/midi-1-0-control-change-messages). No SysEx or tone query is used.
