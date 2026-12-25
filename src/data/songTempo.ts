// Editorial starting tempos, not changes to the printed score. Use the
// transport's conducted pulse, not quarter-note BPM. Shared hymn editions
// have the same id and source in both books. Re-review changed sources.
const reviewed: Readonly<Record<string, readonly [bpm: number, source: string]>> = {
  // Accompaniment-supported trial starts; not congregational listening sign-off.
  'psalter233': [57, '06a9a80ccffd9980c1dbe5445b332219f52f1675281567ddb2e9cd91b5c8b43c'], // half note
  'psalter90': [62, '05265b8be3210db85476765233267b6e8c5500d3e3b03cd63f2206f77d5f1c77'], // half note
  'psalter54': [65, '09e0440e6ea3ed7939293d821670657cd3e5cfeaff2df5b119a7153079700ab8'], // half note
  'psalter92': [65, '9c948cef5b10acbdeabc1e82e41e86c0f84ac5e98b85ca783e8e4eea2dc87e31'], // half note
  'psalter216': [70, 'b486caa8151370ca492c6fb5259e66eaf8ec1d28bc21936757145d4af07eeef8'], // quarter note
  'psalter225': [72, '30237f39c8c1ab41bc276b9a07cb103391487e9b620f5bdd1ef9a061bdc0a90a'], // quarter note
  'psalter141': [78, '2214410438aec43551de0a136b7d07e5581861dc3ba89a326b1652dabf6f91ae'], // quarter note
  // Publisher-performance and score-backed starts (conducted pulse).
  'psalter102': [60, '9a9c3c29dc7905a81c170d077c9d8ae9661625489353bb1364db0bff88453138'],
  // CUTTING: source-verified half-note trial start.
  'psalter298': [90, '7d8e692e22dfca656f339a6a231563bacdb88fbc66f0d224776ea7d92d954066'],
  'hymn-tt-supplemental-bringing-in-the-sheaves': [90, 'f9238fa3efb59de38a0a543c35d9d4b8f5d38e07a03af0d5d2179fb66de59384'],
  'hymn-final-tt-higher-ground': [90, '5578087fdb3f768d3b45109e1e42c8da70b6421477ac7d50432edda03959288c'],
  'hymn-final-htg-i-must-tell-jesus': [67, '17c44cc4a790dd46712f0f70f81ef25dfefa75f2ade73b855c286dec1ddb7faa'],
  'hymn-final-htg-love-lifted-me': [67, '24267d538beba5b948c516e30c603b07eb8698c43430524cf0d8f7cdcbb2c54b'],
  'hymn-ly_sands-of-time-rutherford': [48, '6d61697fefa5f51ca3b728179798713324d98f5d0bc91f47fc0f0c536846357b'],
  // 1912 · dotted half
  'psalter21': [64, '5d61ed01264bcff08ac12be42f756f9257347d4ab1a1c1342a308b64343f2a67'],
  'psalter28': [60, '2c7ad3294dc0d1a1793538bc8983495a60e12b4b0d81bfe9cdb02d78a283604f'],
  'psalter31': [60, '3b64c6b3fed6611959ae6846e962a3949bf5616d9477b89da610d428ff50f7c9'],
  'psalter39': [64, '19375884ceb3de3509cc9514ae6bb392b5ee14750280551c91250c7fc4518eb3'],
  'psalter184': [62, 'e79d8ab497e9290e48f7cde6f88d8867b38632e853cb87ca24ef6d12bb072649'],
  'psalter329': [60, '7f070b8d1ebf266b711ede2af0c6d6890bc0dbac4f089b6bda665b5e0b68e850'],
  'psalter373': [64, '96d458ceb79d987f9182081667367c70ad2cd075bbad5b82d362532e20ea2f01'],
  // 1912 · dotted quarter
  'psalter42': [64, 'b0ea8583d79cb390ae686a9c52698119da88a7fc5986f52c55d512f6bedcb9d8'],
  'psalter82': [65, '42fa75de918d74c8aeceeb6952b105edcdd86caa0d824ce1251e91c5c6db6a1c'],
  'psalter105': [64, '2933c39668e3e32770e1bc3ca9c22935536cbe8fb8d87069c5a29f425294ca10'],
  'psalter110': [64, '14e5c76fafaffdb7946c33106dd8b5a9145fba37dbbbd86687fcf1bb5d34463f'],
  'psalter123': [56, '4621387d2073fbe52af12888813035d82eda72e8342a3260972a53f0838becfa'],
  'psalter163': [68, '3b23b758736294c3c9a635799c54dba7cbadac7ef5e3681b05ca5842f4459ea5'],
  'psalter343': [65, 'cc20c7a872be5da8646e602fe555b8d5ad14b1c9962291346ff0ed24038d8c18'],
  // 2025 · dotted half
  '16B': [70, '48d3d24818144f109766bffa2468b39018069b52cfd4f285ad005a98f807d0f7'],
  '69A': [75, '9b3f0853988d9a9b3f2bdf16274633221803c5d52697b20399421824e02ef832'],
  '92A': [75, '663ffdc1791ee2663d7da11a159103d68c917db737b4c26e91bdab9e872263b2'],
  '102A': [75, '013509258a08bec79b794f7443cd71051547fccc0572a1fae89255c4f3748b96'],
  // 2025 · dotted quarter
  '40C': [80, 'aa0d34f618b98bff3be8167df1891f2bf8da4ea4e04a953b71c181c46e986456'],
  // Hymns · dotted quarter
  'hymn-remaining-tt-he-hideth-my-soul': [50, '542e943f9f6896e5b31264d4113b6ff44b275d2b859aa2afb1a42e199691df77'],
  'hymn-ly_softly-and-tenderly-thompson': [45, 'b6d67a4968a97da5a07cf241d24297aaa1457f0faa6c8f97ab590675d6c642a4'],
  'hymn-tt-supplemental-sweet-hour-of-prayer': [40, 'dd230ad877ac514e545ac6d831ff44319e84a4c7614abdf1c78d84b9f0ce41fa'],
  'hymn-final-htg-take-time-to-be-holy': [60, '4b3614db39be489c94ae40d658897c102890736b6e5ee793af140453a0225085'],
  'hymn-final-htg-god-leads-us-along': [53, '6affc0fd9540d9b6e8fb617c32d845c5c3a2ad7b11f532a9b68206180dbceb7b'],
  'hymn-tt-supplemental-my-redeemer': [65, '119d5844d02ea44e268e7d610da0662b06a2b70604b5124dc403af61dc9f1922'],
  'hymn-final-htg-oh-how-i-love-jesus': [67, '63836ac04c09952a78f1b9c12ccc688f80196fafa1038593225292183eb9b2bb'],
  'hymn-remaining-openpsalm-praise-him-praise-him': [81, 'eddbc510ce7f3ac5f5ec8f49528c2cd23e56811064bed28b34aad70ae16d3201'],
  // Hymns · quarter
  'hymn-remaining-tt-children-of-the-heavenly-father': [85, '0317892ac451e07a529a25222d18f2e6792933f7868e2bf37c019bc437826391'],
  // Hymns · half
  'hymn-tt-lead-kindly-light': [85, 'c974c091b47f8cd9b2ecceceb4452773eaa46e37cf38bc32af8a2d5af22e3120'],
  // Hymns · dotted half
  'hymn-mobile-does-jesus-care': [33, 'bbd5cc424df94491327e279b6dd353021faa6bd9e8b53eb928bff0ec85d7ed63'],
};

export function reviewedTempo(id: string, sourceSha256?: string) {
  const entry = reviewed[id];
  return entry && sourceSha256 && entry[1] === sourceSha256 ? entry[0] : undefined;
}
