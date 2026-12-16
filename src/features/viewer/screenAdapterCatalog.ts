// Imported hymns and the opening-beat / grouped-opening Psalter profiles.
// This is a loading gate only. Each adapter still validates its complete source.
export const needsScreenAdapters = (id?: string) =>
  !!id && (id.startsWith('hymn-') || /^psalter(?:25|26|28|31|39|44|46|47|50)$/.test(id));
