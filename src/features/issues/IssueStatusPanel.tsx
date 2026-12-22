import type { IssueContext } from './issueReports';
import { issueIdentityLabel } from './issueIdentity';

interface Props {
  receipt: string;
  description: string;
  hasDraft?: boolean;
  pendingId?: string;
  close: () => void;
  another: () => void;
  discardDraft: () => void;
}
export default function IssueStatusPanel({receipt, description, hasDraft, pendingId, close, another, discardDraft}: Props) {
  return receipt ? <div role="status">
        <h2>Report received</h2>
        <p>Thank you. Your report is in the private review queue.</p>
        <p className="issue-reference">Reference: {receipt}</p>
        <div className="issue-actions"><button type="button" onClick={close}>Close</button><button type="button" className="text-button" onClick={another}>Report another issue</button></div>
      </div> : <div role="status">
        <h2>Issue reporting temporarily unavailable</h2>
        <p>The report queue accepts score sizes from 50% to 175% and the Piano, Concert grand, Warm grand, Organ, Nylon guitar, or Harpsichord instruments. This report’s settings are not supported.</p>
        {hasDraft || description || pendingId ? <>
          <p>Keep this page open to preserve your draft and its original settings.</p>
          <label>Saved description<textarea readOnly rows={5} value={description} /></label>
          {pendingId && <p className="issue-reference">Retry reference: {pendingId}. An earlier attempt may already have reached the queue.</p>}
        </> : <p>Close this panel and reopen it after changing the score settings.</p>}
        <div className="issue-actions"><button type="button" onClick={close}>Close</button>{(hasDraft || description || pendingId) && <button type="button" className="text-button" onClick={discardDraft}>Discard draft</button>}</div>
      </div>;
}

export function IssueContextDetails({captured,capturedLyricNote}: {captured?: IssueContext; capturedLyricNote?: string}) {
  return <details className="issue-context"><summary>Score details included</summary>
          <p>{captured && issueIdentityLabel(captured)}</p>
          <p>Parts: {captured?.parts.join(', ') || 'none'} · Key: {captured?.key} · Transpose: {captured?.transpose}</p>
          <p>Verses per tune: {captured?.versesPerTune} · Print verses: {captured?.printVerses.join(', ') || 'none'}</p>
          <p>Tempo: {captured?.tempo} · Instrument: {captured?.instrument} · Size: {Math.round((captured?.scale ?? 1) * 100)}% · Repeated accidentals: {captured?.learnerAccidentals ? 'on' : 'off'}</p>
          <p>Version: {captured?.appVersion} · Build: {captured?.build} · Corpus: {captured?.corpusVersion}</p>
          <p className="issue-reference">Source revision: {captured?.sourceSha256}</p>
          {capturedLyricNote && <p>{capturedLyricNote} This note is appended to your description.</p>}
        </details>;
}
