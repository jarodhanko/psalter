import { useEffect, useState } from 'react';

// Keep the reading surface steady while swipes or clicks step through
// several numbers. Give a slower fetch a quiet, nonanimated status.
export function ScorePending({ quiet = false, overlay = false }: { quiet?: boolean; overlay?: boolean }) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!quiet) return;
    const delay = window.setTimeout(() => setSlow(true), 450);
    return () => window.clearTimeout(delay);
  }, [quiet]);
  return <p className={overlay ? 'score-loading score-loading--overlay screen-only' : 'score-loading screen-only'} role="status">
    {(!quiet || slow) && 'Loading score…'}
  </p>;
}
