// Printed Table of Copyright Permissions, p. 688. These are identifiers and
// component facts only; visual witnesses/holder material are not app assets.
const scope = {
  lyrics: '18A 26A 28B 32A 33B 35A 36B 38A 41B 41C 49A 51A 54A 55B 62C 64B 68A 69E 71A 72A 75B 77B 82B 89A 91A 94B 111B 112A 113A 120A 123A 127B 128B 129A 131A 134B 140A SS11',
  music: '7A 51D 55B 60B 94B 146B',
  harmony: '3B 6B 25C 41B 68A 81A 84C 87D 103B 119W 133D 138A 150B',
} as const;
const restrictedStanzas: Readonly<Record<string, string>> = { '48A':'1–3', '55A':'4–5', '75C':'1', '81A':'1–2', '149A':'5' };
const lists = Object.entries(scope) as [keyof typeof scope, string][];
export const restrictedRevisedSettings = [...new Set([
  ...lists.flatMap(([, ids]) => ids.split(' ')), ...Object.keys(restrictedStanzas),
])].sort((a,b) => a.localeCompare(b, 'en', { numeric:true }));
export const revisedRightsNotice = (id: string) => {
  const components: string[] = lists.filter(([, ids]) => ids.split(' ').includes(id)).map(([name]) => name);
  if (Object.hasOwn(restrictedStanzas, id)) components.push('lyrics for '+(restrictedStanzas[id].length === 1 ? 'stanza ' : 'stanzas ')+restrictedStanzas[id]);
  return components.length ? 'Omitted for copyright: '+components.join(', ')+'. The entire setting is withheld for now; no score or lyrics are included.' : undefined;
};
