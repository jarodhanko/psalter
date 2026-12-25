// Hand-authored interface only. Do not run this check over notation, lyrics, or vendor text.
export function validateInterfaceGlyphs(source) {
  const bad = ['\u00c2\u00b7', '\u00e2\u02c6\u2019', '\u00e2\u20ac\u2122', '\u00e2\u2122\u00af', '\u00e2\u2013\u00b6', '\u00e2\u20ac\u00a6', '\u00e2\u0153\u201c', '\ufffd'];
  if (bad.some(token => source.includes(token))) throw Error('Malformed score interface glyph');
}
export function validateScoreSettingsGlyphs(source) {
  validateInterfaceGlyphs(source);
  const button = source.match(/aria-label="Transpose down one semitone"[^\r\n]*?>([^<>]*)<\/button>/)?.[1];
  if (button !== '\u2212' && button !== '&#8722;') throw Error('Transpose down requires a U+2212 minus sign');
  if (!source.includes("' \u00b7 download on demand'") && !source.includes("' \\u00B7 download on demand'")) throw Error('Optional instrument suffix requires a U+00B7 middle dot');
}
