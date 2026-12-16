// The build compresses adjacent metadata fields together. This exact reader is
// used both in the app and to verify every reconstructed entry during the build.
export function catalogRows({ columns, steps, voices, voiceIndex }) {
  const fields = Object.entries(columns);
  let number = 0;
  return steps.map((step, i) => {
    number += step;
    const row = { id: 'psalter' + number + columns.variant[i], number };
    for (const [key, values] of fields) if (values[i] !== null) row[key] = values[i];
    // Voices must not be shared between songs, even when the parts are identical.
    row.voices = JSON.parse(voices[voiceIndex[i]]);
    return row;
  });
}
