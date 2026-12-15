let selected: MIDIOutput | undefined;
export const selectedMidiOutput = () => selected;
export const rememberMidiOutput = (port?: MIDIOutput) => { selected = port; };
