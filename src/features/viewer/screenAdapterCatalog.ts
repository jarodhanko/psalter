// Keep only the IDs of the exact-source layouts here, not their sizeable
// witnesses or probe implementations. Both hymn books share source IDs.
const hymnLayouts = new Set([
  'hymn-final-htg-day-by-day',
  'hymn-final-htg-god-leads-us-along',
  'hymn-final-htg-near-to-the-heart-of-god',
  'hymn-final-htg-oh-how-i-love-jesus',
  'hymn-ly_sands-of-time-rutherford',
  'hymn-ly_softly-and-tenderly-thompson',
  'hymn-mobile-complete-in-thee',
  'hymn-mobile-o-love',
  'hymn-mobile-only-trust-him',
  'hymn-oh_a-mighty-fortress-is-our-god-ein-feste-burg-isorhythmic',
  'hymn-oh_all-creatures-of-our-god-and-king-lasst-uns-erfreuen',
  'hymn-oh_all-hail-the-power-of-jesus-name-coronation',
  'hymn-oh_he-keeps-me-singing-he-keeps-me-singing-melody-of-love',
  'hymn-oh_he-leadeth-me-he-leadeth-me',
  'hymn-oh_it-is-well-with-my-soul-it-is-well-ville-du-havre',
  'hymn-oh_my-hope-is-built-melita',
  'hymn-oh_my-saviors-love-my-saviors-love-i-stand-amazed-in-the-presence',
  'hymn-oh_o-for-a-thousand-tongues-azmon',
  'hymn-oh_our-god-our-help-in-ages-past-st-anne',
  'hymn-oh_savior-like-a-shepherd-lead-us-bradbury',
  'hymn-oh_the-churchs-one-foundation-aurelia',
  'hymn-oh_the-old-rugged-cross-old-rugged-cross',
  'hymn-oh_when-the-roll-is-called-up-yonder-when-the-roll-is-called-up-yonder',
  'hymn-remaining-openpsalm-i-will-sing-the-wondrous-story',
  'hymn-remaining-tt-he-hideth-my-soul',
  'hymn-tt-my-faith-has-found-a-resting-place',
  'hymn-tt-supplemental-sweet-hour-of-prayer',
  'hymn-winkworth-whateer-gastorius',
]);

// Specific hymns and the opening-beat / grouped-opening Psalter profiles.
// This is a loading gate only. Each adapter still validates its complete source.
export const needsScreenAdapters = (id?: string) =>
  !!id && (hymnLayouts.has(id) || /^psalter(?:25|26|28|31|39|44|46|47|50)$/.test(id));
