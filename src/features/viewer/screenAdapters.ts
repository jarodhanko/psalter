// Only specific scores need these exact-source layout adapters. Keep their
// witnesses off the common path and preserve the synchronous order of repair.
import * as opening from './hymnOpeningWrap';
import { clearNearPickupWrap, reportNearPickupSettings, reflowNearScreenScore } from './nearPickupWrap';
import { clearSaviorWidthProbe, reflowSaviorScreenScore } from './saviorWidthProbe';
import { refineTwoHymnSizeScreenScore } from './twoHymnSizeWrap';
import {
  ALL_CREATURES_OPENING_ID, HIDETH_OPENING_ID, GOD_LEADS_OPENING_ID, MIGHTY_FORTRESS_OPENING_ID,
  SAVIORS_LOVE_OPENING_ID, PSALTER39_OPENING_ID, PSALTER46_LYRIC_ID, OH_HOW_OPENING_ID,
  HE_LEADETH_OPENING_ID, CHURCH_OPENING_ID, THOUSAND_OPENING_ID, PSALTER_BEAT_ID,
} from './openingBeatReflow';

export {
  PSALTER44_GROUPED_ID, PSALTER47_GROUPED_ID,
  newOpeningBeatSession, captureOpeningBeatFrame, reflowOpeningBeats, clearOpeningBeatReflow,
} from './openingBeatReflow';
export { clearPsalter46OpeningWrap } from './psalter46OpeningWrap';
export {
  clearPsalterGroupedOpeningWrap, hasPsalterGroupedOpeningSource, reflowPsalterGroupedOpeningScreenScore,
} from './psalter47OpeningWrap';

export const beatOpenings: readonly (string | undefined)[] = [
  ALL_CREATURES_OPENING_ID, HIDETH_OPENING_ID, GOD_LEADS_OPENING_ID, MIGHTY_FORTRESS_OPENING_ID,
  SAVIORS_LOVE_OPENING_ID, PSALTER39_OPENING_ID, PSALTER46_LYRIC_ID, OH_HOW_OPENING_ID,
  HE_LEADETH_OPENING_ID, CHURCH_OPENING_ID, THOUSAND_OPENING_ID, PSALTER_BEAT_ID,
];

export { refineAllCreaturesGroupingScreenScore } from './allCreaturesGroupingWrap';
export { clearChurchSizeWrap, refineChurchSizeScreenScore } from './churchSizeWrap';
export {
  hasCompleteInTheeWidthSource, hasOLoveWidthSource,
  hasWhateerWidthSource, hasSoftlyWidthSource,
  hasOldRuggedCrossWidthSource, renderCompleteInTheeScreenScore,
} from './completeInTheeWrap';
export { hasDayByDayWrapSource, reflowDayByDayScreenScore, reflowDayByDayEndingScreenScore } from './dayByDayWrap';
export { reflowHeKeepsDefault, clearHeKeepsDefaultWrap } from './heKeepsDefaultWrap';
export { hasHeKeepsSizeSource } from './heKeepsSizeSource';
export { refineHeKeepsSizeScreenScore } from './heKeepsSizeWrap';
export {
  reflowAllCreaturesOpeningScreenScore, reflowOLoveOpeningScreenScore,
  reflowFaithOpeningScreenScore,
} from './hymnOpeningWrap';
export { hasOhHowPickupSource } from './hymnPickupSource';
export { hasRollGroupingSource, renderRollGroupingScreenScore } from './rollGroupingWrap';
export {
  newRollInteriorSession, disposeRollInteriorSession,
  releaseRollInteriorFrame, captureRollInteriorFrame,
  reflowRollInterior, clearRollInteriorReflow,
} from './rollInteriorReflow';
export { observeSaviorWidthProbe } from './saviorWidthProbe';
export { clearSoftlyMusicOnlyWrap, reflowSoftlyMusicOnlyScreenScore } from './softlyMusicOnlyWrap';
export { clearTwoHymnSizeWrap } from './twoHymnSizeWrap';
export { refineWondrousGroupingScreenScore } from './wondrousGroupingWrap';

export const reports = [
  reportNearPickupSettings, opening.reportHymnOpeningSettings,
  opening.reportOLoveOpeningSettings, opening.reportHidethOpeningSettings,
  opening.reportFaithOpeningSettings, opening.reportSaviorsLoveOpeningSettings,
  opening.reportMelitaOpeningSettings, opening.reportCoronationOpeningSettings,
  opening.reportMightyFortressOpeningSettings, opening.reportOnlyTrustOpeningSettings,
  opening.reportHeLeadethOpeningSettings, opening.reportSweetHourOpeningSettings,
  opening.reportGodLeadsOpeningSettings, opening.reportItIsWellOpeningSettings,
  opening.reportSandsOpeningSettings, opening.reportOhHowOpeningSettings,
];

export const refinements = [
  refineTwoHymnSizeScreenScore, reflowSaviorScreenScore,
  reflowNearScreenScore, opening.reflowHymnOpeningScreenScore,
  opening.reflowHidethOpeningScreenScore, opening.reflowSaviorsLoveOpeningScreenScore,
  opening.reflowMelitaOpeningScreenScore, opening.reflowCoronationOpeningScreenScore,
  opening.reflowMightyFortressOpeningScreenScore, opening.reflowOnlyTrustOpeningScreenScore,
  opening.reflowHeLeadethOpeningScreenScore, opening.reflowSweetHourOpeningScreenScore,
  opening.reflowGodLeadsOpeningScreenScore, opening.reflowItIsWellOpeningScreenScore,
  opening.reflowSandsOpeningScreenScore, opening.reflowOhHowOpeningScreenScore,
];

export const resets = [
  clearSaviorWidthProbe, clearNearPickupWrap,
  opening.clearHymnOpeningWrap, opening.clearOLoveOpeningWrap,
  opening.clearHidethOpeningWrap, opening.clearFaithOpeningWrap,
  opening.clearSaviorsLoveOpeningWrap, opening.clearMelitaOpeningWrap,
  opening.clearCoronationOpeningWrap, opening.clearMightyFortressOpeningWrap,
  opening.clearOnlyTrustOpeningWrap, opening.clearHeLeadethOpeningWrap,
  opening.clearSweetHourOpeningWrap, opening.clearGodLeadsOpeningWrap,
  opening.clearItIsWellOpeningWrap, opening.clearSandsOpeningWrap,
  opening.clearOhHowOpeningWrap,
];
