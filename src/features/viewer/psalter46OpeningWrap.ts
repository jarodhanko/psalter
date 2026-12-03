import abcjs from 'abcjs';

export const psalter46OpeningAttribute = 'data-psalter46-opening-wrap';

// Frozen canonical source e70c7738, including all voices and all four stanzas.
// A changed canonical edition must be qualified again, not inherited by import.
const SOURCE = `
T:The Coronation of Jesus Christ
C:FALCONER; Alexander B. Morton
O:Psalm 21, L. M.
M:4/4
L:1/8
K:C
%%score (T1 T2)(B1 B2)
V:T1 clef=treble
V:T2 clef=treble
V:B1 clef=bass
V:B2 clef=bass
V:T1
E2 | E3 A G E C D | E4-E | E E E | E3 c AE ^F2 | G4-G
w:1.~The King re-joic-eth in Thy strength, * In Thy sal-va-tion, Lord * Most High, *
w:2.~A king-ly crown Thou giv-est Him, * Thy bless-ings meet Him on * His ways; *
w:3.~With maj-es-ty and hon-or crowned, * How great His glo-ry in * Thy grace! *
w:4.~The King doth in Je-ho-vah trust, * His lov-ing-kind-ness He * hath proved; *
G A B | c4-c e e d | c4-c | c B A | c2 G2 G3 F | E6 |]
w:For Thou hast filled * His heart's de-sire, * His prayer Thy love doth not de-ny.
w:He asked for life, * and un-to Him * Thou gav-est end-less length of days.
w:For-ev-er blest, * Thou mak-est Him * With joy to live be-fore Thy face.
w:Con-fid-ing in * the Lord Most High * He stand-eth ev-er-more un-moved.
V:T2
C2 | C3 F E C C C | C4-C | C D D | C3 E E2 D2 | D4-D
G ^F =F | E4-E G G F | E4-E | E G F | G2 E2 D3 B, | C6 |]
V:B1
G,2 | G,3 G, G, G, E, F, | G,4-G, | G, ^G, G, | A,3 A, C2 C2 | B,4-B,
B, C D | C4-C C C B, | C4-C | C C C | C2 C2 B,3 G, | G,6 |]
V:B2
C,2 | C,3 C, C, C, C, C, | C,4-C, | C, B,, B,, | A,,3 A,, A,,2 D,2 | G,4-G,
G, G, G, | C4-C C G, G, | C,4-C, | C, E, F, | E,2 C,2 G,,3 G,, | C,6 |]
N:Copyright, 1901, by United Presbyterian Board of Publication. Used by per.
N:[Selected Stanzas]
`;
export const psalter46Prepared = SOURCE.replace(/^[ \t]*[TCRSONWZ]:.*(?:\r?\n|$)/gm, '');
export const psalter46Wrapped = psalter46Prepared.replace(/^[ \t\r\n]+/, '');
/** Reuse the immutable edition for the separately bounded lyric prototype. */
export function hasPsalter46OpeningSource(source: string) { return source === SOURCE; }
export function psalter46WrappedNotation(prepared: string): string | undefined {
  if (prepared !== psalter46Prepared) return;
  const book = new abcjs.TuneBook(prepared);
  return !book.header && book.tunes.length === 1 && book.tunes[0].startPos === psalter46Prepared.length - psalter46Wrapped.length &&
    book.tunes[0].abc === psalter46Wrapped.trimEnd() ? book.tunes[0].abc : undefined;
}

export function clearPsalter46OpeningWrap(host: HTMLElement | null) { host?.removeAttribute(psalter46OpeningAttribute); }
