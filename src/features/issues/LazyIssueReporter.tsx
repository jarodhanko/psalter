import { useState } from 'react';
import { DeferredFeature } from '../DeferredFeature';
import type { IssueReporterProps } from './IssueReporter';
import './IssueReporter.css';

const load = () => import('./IssueReporter').then(m => m.IssueReporter);

export function LazyIssueReporter(props: IssueReporterProps) {
  // The compact action is always visible, but the report code loads only when opened.
  const [opened, setOpened] = useState(false);
  return !opened ? <section className="issue-reporter" aria-label="Help improve this score">
    <div className="issue-reporter-header">
      <div className="issue-reporter-intro"><h2>Help improve this score</h2><p>Spotted a wrong note, missing word, or playback problem? Let us know.</p></div>
      <button type="button" className="issue-report-trigger" onClick={() => setOpened(true)}>Report an issue</button>
    </div>
  </section> : <DeferredFeature load={load} label="issue report" featureProps={{ ...props, initialOpen: true }} />;
}
