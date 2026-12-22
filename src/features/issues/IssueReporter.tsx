import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import type { IssueContext, IssueSubmission, ReportType } from './issueReports';
import './IssueReporter.css';
import { readIssueReportingConfig } from './issueReportingConfig';
import { setUpdateBusy, UPDATE_PREPARE_EVENT } from '../pwa/updateSession';

const IssueStatusPanel = lazy(() => import('./IssueStatusPanel'));
const IssueContextDetails = lazy(() => import('./IssueStatusPanel').then(module => ({default: module.IssueContextDetails})));

// Keep these bounds aligned with the deployed Firestore rules. Unsupported
// snapshots stay unchanged so a saved draft or retry is never rewritten.
function supportsDeployedReportContext(context: IssueContext) {
  return Number.isFinite(context.scale) && context.scale >= 0.5 && context.scale <= 1.75
    && ['piano', 'concertGrand', 'warmGrand', 'organ', 'guitar', 'harpsichord'].includes(context.instrument);
}

export interface IssueReporterProps { context: IssueContext; lyricDisplayNote?: string; initialOpen?: boolean; }

export function IssueReporter({ context, lyricDisplayNote, initialOpen }: IssueReporterProps) {
  const [open, setOpen] = useState(!!initialOpen);
  const [captured, setCaptured] = useState(() => initialOpen ? structuredClone(context) : undefined);
  const [capturedLyricNote, setCapturedLyricNote] = useState(initialOpen ? lyricDisplayNote : undefined);
  const descriptionLimit = 2000 - (capturedLyricNote ? capturedLyricNote.length + 2 : 0);
  const [description, setDescription] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [reportType, setReportType] = useState<ReportType>('issue');
  const [website, setWebsite] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [receipt, setReceipt] = useState('');
  const [online, setOnline] = useState(navigator.onLine);
  const pending = useRef<IssueSubmission | undefined>(undefined);
  const inFlight = useRef(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const typeField = useRef<HTMLSelectElement>(null);
  const mounted = useRef(true);
  const draftDirty = useRef(false);
  const updateDraft = (text: string, name: string, type: ReportType) => {
    draftDirty.current = !!(text || name || type !== 'issue');
    setUpdateBusy('issue-report', draftDirty.current || inFlight.current);
    setDescription(text); setDisplayName(name); setReportType(type);
  };
  const updateDescription = (text: string) => updateDraft(text, displayName, reportType);

  useEffect(() => {
    mounted.current = true;
    const update = () => setOnline(navigator.onLine);
    const preserveDraft = (event: Event) => { if (draftDirty.current || inFlight.current) event.preventDefault(); };
    window.addEventListener(UPDATE_PREPARE_EVENT, preserveDraft);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => { mounted.current = false; setUpdateBusy('issue-report', false); window.removeEventListener(UPDATE_PREPARE_EVENT, preserveDraft); window.removeEventListener('online', update); window.removeEventListener('offline', update); };
  }, []);
  useEffect(() => { if (open && !receipt) typeField.current?.focus(); }, [open, receipt]);

  const close = () => { setOpen(false); trigger.current?.focus(); };
  const discardDraft = () => { pending.current = undefined; updateDraft('', '', 'issue'); setError(''); setCaptured(undefined); setCapturedLyricNote(undefined); close(); };
  const reportContext = pending.current?.context ?? captured ?? context;
  const unsupportedContext = !supportsDeployedReportContext(reportContext);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (inFlight.current || receipt || !captured || !supportsDeployedReportContext(pending.current?.context ?? captured)) return;
    setError('');
    if (website) { setError('Unable to send this report. Please reload and try again.'); return; }
    if (!online) { setError('You’re offline. Keep this page open and submit when connected. Nothing is sent automatically.'); return; }
    inFlight.current = true;
    setUpdateBusy('issue-report', true);
    setSending(true);
    try {
      const { createIssueSubmission, issueCooldown, submitIssue } = await import('./issueReports');
      if (!mounted.current) return;
      if (!pending.current && issueCooldown() > 0) { setError('Please wait 10 seconds between reports. Your text is still here.'); return; }
      try { pending.current ??= createIssueSubmission(description, captured, capturedLyricNote, reportType, displayName); }
      catch (error) { setError(error instanceof Error ? error.message : 'Please check the description.'); return; }
      const reference = await submitIssue(pending.current);
      if (mounted.current) { setReceipt(reference); updateDraft('', '', 'issue'); pending.current = undefined; }
    } catch (error) {
      if (mounted.current) setError(error instanceof Error ? error.message : 'Unable to send the report. Please retry.');
    } finally {
      inFlight.current = false;
      if (mounted.current) { setUpdateBusy('issue-report', draftDirty.current); setSending(false); }
    }
  };

  if (!readIssueReportingConfig()) return null;

  return <section className="issue-reporter" aria-labelledby="issue-reporter-heading">
    <div className="issue-reporter-header">
      <div className="issue-reporter-intro">
        <h2 id="issue-reporter-heading">Help improve this score</h2>
        <p>Spotted a wrong note, missing word, or playback problem? Let us know.</p>
      </div>
      <button type="button" className="issue-report-trigger" ref={trigger} autoFocus={initialOpen} disabled={sending} aria-expanded={open} aria-controls="issue-report-panel" onClick={() => {
        if (open) close();
        else { if (!captured || (!draftDirty.current && !pending.current && !receipt)) { setCaptured(structuredClone(context)); setCapturedLyricNote(lyricDisplayNote); } setOpen(true); }
      }}>Report an issue</button>
    </div>
    {open && <section id="issue-report-panel" className="issue-report-panel" aria-label="Report a score issue" onKeyDown={(event) => { if (event.key === 'Escape' && !sending) close(); }}>
      {receipt || unsupportedContext ? <Suspense fallback={<p role="status">Loading report details…</p>}>
        <IssueStatusPanel receipt={receipt} description={description} hasDraft={draftDirty.current} pendingId={pending.current?.id}
          close={close} discardDraft={discardDraft} another={() => { setReceipt(''); setCaptured(structuredClone(context)); setCapturedLyricNote(lyricDisplayNote); }} />
      </Suspense> : <form onSubmit={submit}>
        <h2>Report an issue</h2>
        <p>Report a problem, suggest a feature, or leave a comment.</p>
        <p id="issue-report-privacy">Your feedback, optional name and score settings are sent only to the site's maintainer's private review queue. No account is needed. Please don't include contact details or other personal information.</p>
        <label htmlFor="issue-type">Report type</label>
        <select id="issue-type" ref={typeField} value={reportType} disabled={sending || !!pending.current} onChange={event => updateDraft(description, displayName, event.target.value as ReportType)}><option value="issue">Issue</option><option value="feature-request">Feature request</option><option value="comment">Comment</option></select>
        <label htmlFor="issue-name">Name (optional)</label>
        <input id="issue-name" type="text" autoComplete="off" maxLength={48} value={displayName} readOnly={sending || !!pending.current} aria-describedby="issue-report-privacy" onChange={event => updateDraft(description, event.target.value, reportType)} />
        <label htmlFor="issue-description">Description</label>
        <textarea id="issue-description" minLength={10} maxLength={descriptionLimit} required rows={5} value={description} readOnly={sending || !!pending.current} aria-describedby="issue-report-privacy issue-report-length" onChange={(event) => updateDescription(event.target.value)} />
        <small id="issue-report-length">{description.length.toLocaleString()} / {descriptionLimit.toLocaleString()} characters. At least 10 characters.</small>
        <div className="issue-honeypot" aria-hidden="true"><label>Leave this field empty<input name="website" tabIndex={-1} autoComplete="off" value={website} onChange={(event) => setWebsite(event.target.value)} /></label></div>
        <Suspense fallback={null}><IssueContextDetails captured={captured} capturedLyricNote={capturedLyricNote} /></Suspense>
        {!online && <p className="notice">You’re offline. Keep this page open to keep your draft. Submit when connected; nothing is sent automatically.</p>}
        {error && <p className="notice error" role="alert">{error}</p>}
        {pending.current && !sending && <p className="issue-reference">Retry reference: {pending.current.id}. Retry keeps the original name, type, description and settings to avoid duplicates. Discarding stops retries; an earlier attempt may already have reached the queue.</p>}
        <div className="issue-actions"><button type="submit" disabled={sending || !online}>{sending ? 'Sending…' : pending.current ? 'Retry submission' : 'Submit report'}</button><button type="button" className="text-button" disabled={sending} onClick={close}>Close</button><button type="button" className="text-button" disabled={sending} onClick={discardDraft}>Discard draft</button></div>
        <p className="issue-draft-note">Drafts stay only on this page. Leaving or reloading the score clears an unsent draft.</p>
      </form>}
    </section>}
  </section>;
}
