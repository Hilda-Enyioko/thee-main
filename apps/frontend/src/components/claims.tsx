import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import type { ClaimQuery } from '../lib/api';
import { CLAIM_STATUS_TEXT, CLAIM_STATUSES, isOverdue, openSignedFile } from '../lib/claims';
import { date, dateTime, money } from '../lib/format';
import { errorText } from '../lib/http';
import { useAction, useLoad } from '../lib/useLoad';
import type { Claim, ClaimStatus, CursorPage, KeyMode, SignedUrl } from '../lib/types';
import { Banner, Button, Card, Empty, KeyValues, Loading, Pill, Tabs } from './ui';

const PAGE = 20;

export function ClaimPill({ status }: { status: ClaimStatus }) {
  return <Pill value={status} text={CLAIM_STATUS_TEXT[status]} />;
}

// Refreshes "now" once a minute so overdue flags stay right without calling
// Date.now() during render.
function useNow(): number {
  const [now, setNow] = useState(0);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const first = window.setTimeout(tick, 0);
    const t = window.setInterval(tick, 60_000);
    return () => { window.clearTimeout(first); window.clearInterval(t); };
  }, []);
  return now;
}

// Claims newest first with a status filter, LIVE/SANDBOX and "Load more".
// Used by the distributor, provider and staff screens.
export function ClaimList({ fetch, linkTo, showOverdue, emptyText, forbiddenText, defaultStatus = '' }: {
  fetch: (q: ClaimQuery) => Promise<CursorPage<Claim>>;
  linkTo: (c: Claim) => string;
  showOverdue?: boolean;
  emptyText?: ReactNode;
  forbiddenText?: string;
  defaultStatus?: ClaimStatus | '';
}) {
  const [status, setStatus] = useState<ClaimStatus | ''>(defaultStatus);
  const [mode, setMode] = useState<KeyMode>('LIVE');
  const filterKey = `${status}|${mode}`;
  const first = useLoad(() => fetch({ status: status || undefined, mode, limit: PAGE }), [status, mode]);
  const [more, setMore] = useState<{ key: string; items: Claim[]; cursor: string | null } | null>(null);
  const extra = more?.key === filterKey ? more : null;
  const items = [...(first.data?.items ?? []), ...(extra?.items ?? [])];
  const cursor = extra ? extra.cursor : first.data?.nextCursor ?? null;
  const loadMore = useAction();
  const now = useNow();

  const next = async () => {
    if (!cursor) return;
    const key = filterKey;
    const page = await loadMore.run(() => fetch({ status: status || undefined, mode, cursor, limit: PAGE }));
    if (page) setMore((m) => ({ key, items: [...(m?.key === key ? m.items : []), ...page.items], cursor: page.nextCursor }));
  };

  const error = first.status === 403 && forbiddenText ? forbiddenText : first.error ?? loadMore.error;

  return (
    <>
      <div className="ui-toolbar">
        <Tabs value={mode} onChange={(m) => { setMode(m); setMore(null); }} options={[{ value: 'LIVE', label: 'Live' }, { value: 'SANDBOX', label: 'Sandbox' }]} />
        <select className="ui-select" value={status} aria-label="Status" onChange={(e) => { setStatus(e.target.value as ClaimStatus | ''); setMore(null); }}>
          <option value="">All statuses</option>
          {CLAIM_STATUSES.map((s) => <option key={s} value={s}>{CLAIM_STATUS_TEXT[s]}</option>)}
        </select>
      </div>
      <Card>
        {error ? <Banner tone="error">{error}{first.error || loadMore.error ? <Button variant="ghost" className="ui-inline-btn" onClick={first.error ? first.reload : next}>Try again</Button> : null}</Banner> : null}
        {first.loading && items.length === 0 ? <Loading /> : items.length === 0 && !error ? (
          <Empty title={status ? `No claims that are “${CLAIM_STATUS_TEXT[status].toLowerCase()}”` : 'No claims yet'}>{status ? null : emptyText}</Empty>
        ) : items.length > 0 ? (
          <>
            <table className="portal-table">
              <thead><tr><th>Claim</th><th>Incident</th><th className="ui-num">Estimate</th><th className="ui-num">Approved</th><th>Status</th><th>Filed</th><th /></tr></thead>
              <tbody>
                {items.map((c) => (
                  <tr key={c.id}>
                    <td>
                      <code>{c.number}</code>
                      {c.mode === 'SANDBOX' ? <small className="ui-sub">Sandbox</small> : null}
                    </td>
                    <td>{date(c.incidentAt)}<small className="ui-sub">{c.description.slice(0, 60)}{c.description.length > 60 ? '…' : ''}</small></td>
                    <td className="ui-num">{c.repairEstimate ? money(c.repairEstimate) : '—'}</td>
                    <td className="ui-num">{c.approvedAmount ? money(c.approvedAmount) : '—'}</td>
                    <td>
                      <ClaimPill status={c.status} />
                      {showOverdue && c.status === 'WITH_PROVIDER' && (c.escalated || isOverdue(c.slaDueAt, now)) ? <small className="ui-sub ui-overdue">Overdue</small> : null}
                      {showOverdue && c.needsReview ? <small className="ui-sub">Check flagged</small> : null}
                    </td>
                    <td>{date(c.createdAt)}</td>
                    <td className="ui-row-actions"><Link className="portal-button secondary" to={linkTo(c)}>Open</Link></td>
                  </tr>
                ))}
              </tbody>
            </table>
            {cursor ? <div className="ui-pager"><span /><Button variant="secondary" busy={loadMore.busy} onClick={next}>Load more</Button></div> : null}
          </>
        ) : null}
      </Card>
    </>
  );
}

// The claim's facts, shared by every detail screen.
export function ClaimFacts({ claim: c, policyLink, extra = [] }: { claim: Claim; policyLink?: ReactNode; extra?: [string, ReactNode][] }) {
  return (
    <KeyValues rows={[
      ['Claim number', <code>{c.number}</code>],
      ['Policy', policyLink ?? <code>{c.policyId}</code>],
      ['Incident', dateTime(c.incidentAt)],
      ['What happened', c.description],
      ['Repair estimate', c.repairEstimate ? money(c.repairEstimate) : '—'],
      ['Pay to', c.payout ? `${c.payout.accountName} · ${c.payout.bankName} · ${c.payout.accountNumber}` : '—'],
      ...(c.repairShop ? [['Repair shop', `${c.repairShop.name}, ${c.repairShop.address}`] as [string, ReactNode]] : []),
      ...(c.approvedAmount ? [['Approved amount', money(c.approvedAmount)] as [string, ReactNode]] : []),
      ...(c.decisionNote ? [['Insurer’s note', c.decisionNote] as [string, ReactNode]] : []),
      ...(c.settlementRef ? [['Payment reference', c.settlementRef] as [string, ReactNode]] : []),
      ...(c.settledAt ? [['Paid on', dateTime(c.settledAt)] as [string, ReactNode]] : []),
      ...extra,
      ['Filed', `${dateTime(c.createdAt)}${c.channel === 'API' ? ' · via API' : ''}`],
    ]} />
  );
}

// Attached documents, each opened through a 5-minute signed link.
export function ClaimDocuments({ claim, fetchUrl }: { claim: Claim; fetchUrl: (docId: string) => Promise<SignedUrl> }) {
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const docs = claim.documents ?? [];
  const open = async (id: string) => {
    setProblem(null);
    setBusy(id);
    try { await openSignedFile(() => fetchUrl(id)); } catch (e) { setProblem(errorText(e, 'Could not open the file. Please try again.')); }
    setBusy(null);
  };
  return (
    <>
      {problem ? <Banner tone="error">{problem}</Banner> : null}
      {docs.length === 0 ? <p className="ui-hint">No documents attached yet.</p> : (
        <ul className="doc-list">
          {docs.map((d) => (
            <li key={d.id} className="doc-row doc-done">
              <div className="doc-meta"><strong>{d.item === 'OTHER' ? 'Other document' : d.item}</strong><small>{d.format.toUpperCase()}</small></div>
              <div className="doc-actions"><Button variant="secondary" busy={busy === d.id} onClick={() => open(d.id)}>View</Button></div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

export function ReceiptButton({ claim, fetchUrl }: { claim: Claim; fetchUrl: () => Promise<SignedUrl> }) {
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (!claim.hasReceipt) return null;
  const open = async () => {
    setProblem(null);
    setBusy(true);
    try { await openSignedFile(fetchUrl); } catch (e) { setProblem(errorText(e, 'Could not open the receipt. Please try again.')); }
    setBusy(false);
  };
  return (
    <>
      <Button variant="secondary" busy={busy} onClick={open}>View payment receipt</Button>
      {problem ? <Banner tone="error">{problem}</Banner> : null}
    </>
  );
}

// AI findings are advice only. They never pre-select a decision.
export function AiFindings({ claim }: { claim: Claim }) {
  const findings = claim.aiFindings ?? [];
  if (claim.status === 'AWAITING_DOCUMENTS' || claim.status === 'CHECKING') return null;
  return (
    <Card title="Automatic document check">
      <p className="ui-hint">Advice from an automated check of the documents. It can be wrong. Make your own decision from the documents.</p>
      {claim.needsReview ? <Banner tone="warn">The check flagged something to look at.</Banner> : <Banner tone="info">The check found nothing unusual.</Banner>}
      {findings.length ? <ul className="ui-list">{findings.map((f, i) => <li key={i}>{f}</li>)}</ul> : null}
    </Card>
  );
}

export function SlaLine({ claim }: { claim: Claim }) {
  const now = useNow();
  if (claim.status !== 'WITH_PROVIDER' || !claim.slaDueAt) return null;
  const late = claim.escalated || isOverdue(claim.slaDueAt, now);
  return <Banner tone={late ? 'warn' : 'info'}>{late ? 'Overdue. ' : ''}Decision due by {dateTime(claim.slaDueAt)}.</Banner>;
}
