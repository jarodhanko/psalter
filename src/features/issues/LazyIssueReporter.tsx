import { useRef, useState, type ComponentType } from 'react';
import type { IssueReporterProps } from './IssueReporter';
import './IssueReporter.css';

const load = () => import('./IssueReporter').then(m => m.IssueReporter);

export function LazyIssueReporter(props: IssueReporterProps) {
  // Keep the focused opener mounted until the lazy report module is ready.
  const [Reporter, setReporter] = useState<ComponentType<IssueReporterProps>>();
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const generation = useRef(0);
  const open = () => {
    if (loading) return;
    const attempt = ++generation.current;
    setLoading(true); setFailed(false);
    void load().then(Component => {
      if (attempt === generation.current) setReporter(() => Component);
    }).catch(() => {
      if (attempt === generation.current) { setLoading(false); setFailed(true); }
    });
  };
  if (Reporter) return <Reporter {...props} initialOpen />;
  return <section className="issue-reporter" aria-label="Help improve this score">
    <div className="issue-reporter-header">
      <div className="issue-reporter-intro"><h2>Help improve this score</h2><p>Spotted a wrong note, missing word, or playback problem? Let us know.</p></div>
      <button type="button" className="issue-report-trigger" aria-expanded={false} aria-disabled={loading || undefined} onClick={open} onKeyDown={event => {
        if (event.key === 'Escape' && loading) { event.preventDefault(); event.stopPropagation(); generation.current++; setLoading(false); }
      }}>{failed ? 'Retry issue report' : 'Report an issue'}</button>
    </div>
    {loading && <p role="status">Loading issue report.</p>}
    {failed && <p role="alert">Issue report could not be loaded. Check your connection and try again; your score settings are unchanged.</p>}
  </section>;
}
