import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { distributorApi } from '../../lib/api';
import { errorText, statusOf } from '../../lib/http';
import { date, dateTime, money, pct } from '../../lib/format';
import { newIdempotencyKey, saveBlob } from '../../lib/idempotency';
import { assetRows, isSettled, POLICY_STATUS_TEXT } from '../../lib/policy';
import { useAction, useLoad } from '../../lib/useLoad';
import type { PaymentLink, Policy } from '../../lib/types';
import { PageHeader } from '../../components/PortalShell';
import { Async, Banner, Button, Card, KeyValues, Pill } from '../../components/ui';

const FAST_MS = 5_000;
const SLOW_MS = 20_000;
const FAST_FOR_MS = 2 * 60_000;

export default function PolicyDetail() {
  const { id = '' } = useParams();
  const policy = useLoad(() => distributorApi.policy(id), [id]);
  const p = policy.data;

  // Poll while the outcome is still open: every 5 s for two minutes, then
  // every 20 s. Stops on a settled status and when the page closes.
  const status = p?.status;
  const setData = policy.setData;
  useEffect(() => {
    if (!status || isSettled(status)) return;
    let live = true;
    let timer = 0;
    const started = Date.now();
    const tick = () => {
      timer = window.setTimeout(async () => {
        try {
          const fresh = await distributorApi.policy(id);
          if (!live) return;
          setData(() => fresh);
          if (isSettled(fresh.status)) return;
        } catch { /* keep polling through blips */ }
        if (live) tick();
      }, Date.now() - started < FAST_FOR_MS ? FAST_MS : SLOW_MS);
    };
    tick();
    return () => { live = false; window.clearTimeout(timer); };
  }, [id, status, setData]);

  return (
    <>
      <p className="ui-crumbs"><Link to="/distributor/policies">Policies</Link> / {p?.number ?? 'Policy'}</p>
      <Async loading={policy.loading && !p} error={policy.status === 404 ? 'This policy could not be found.' : policy.error} onRetry={policy.reload}>
        {p ? (
          <>
            <PageHeader eyebrow={`${p.productName} · ${p.planName}`} title={p.number} actions={<Pill value={p.status} text={POLICY_STATUS_TEXT[p.status]} />} />
            {p.mode === 'SANDBOX' ? <Banner tone="warn">Sandbox policy. Not real cover.</Banner> : null}
            <StatusPanel policy={p} />
            <div className="dashboard-grid two-col">
              <Card title="Cover">
                <KeyValues rows={[
                  ['Premium', money(p.premium)],
                  ['Cover', money(p.coverAmount)],
                  ['Cover length', `${p.durationMonths} months`],
                  ['Starts', p.startsAt ? dateTime(p.startsAt) : 'When issued'],
                  ['Ends', p.endsAt ? date(p.endsAt) : '—'],
                  ['Distributor commission', pct(p.commissionBps)],
                  ['Provider', p.providerName],
                  ['Sold', dateTime(p.createdAt)],
                ]} />
              </Card>
              <Card title="Policyholder and item">
                <KeyValues rows={[
                  ['Name', p.holder.name],
                  ['Email', p.holder.email],
                  ['Phone', p.holder.phone ?? '—'],
                  ...assetRows(p.asset),
                ]} />
              </Card>
            </div>
          </>
        ) : null}
      </Async>
    </>
  );
}

function StatusPanel({ policy: p }: { policy: Policy }) {
  switch (p.status) {
    case 'PENDING_PAYMENT':
      return <PaymentPanel policy={p} />;
    case 'ISSUING':
      return <Banner tone="info">Payment received. The policy is being issued; this page updates by itself.</Banner>;
    case 'ACTIVE':
      return (
        <Card title="Cover is active">
          <p>{p.mode === 'LIVE' ? 'The customer has been emailed the certificate. ' : ''}Download it here to print or share.</p>
          <div className="portal-actions">
            <CertificateButton policy={p} />
            <Link className="portal-button secondary" to={`/distributor/claims/new?policy=${p.id}`}>File a claim</Link>
          </div>
        </Card>
      );
    case 'ISSUE_FAILED':
      return <Banner tone="error">We could not issue this policy yet, although it is paid. Our team has to act. Do not ask the customer to pay again.</Banner>;
    case 'CANCELLED':
      return <Banner tone="error">Cancelled. This is not valid cover.</Banner>;
    case 'EXPIRED':
      return <Banner tone="warn">This cover period has ended.</Banner>;
  }
}

export function CertificateButton({ policy, fetcher = distributorApi.certificate }:
  { policy: Pick<Policy, 'id' | 'number'>; fetcher?: (id: string) => Promise<Blob> }) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const download = async () => {
    if (busy) return;
    setBusy(true);
    setProblem(null);
    try {
      saveBlob(await fetcher(policy.id), `${policy.number}.pdf`);
    } catch (e) {
      setProblem(statusOf(e) === 404 ? 'Only active policies have a certificate.' : errorText(e, 'Certificate unavailable. Please try again.'));
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <Button variant="secondary" busy={busy} onClick={download}>Download certificate</Button>
      {problem ? <Banner tone="error">{problem}</Banner> : null}
    </>
  );
}

// Payment link and QR for the customer. Polling happens in the parent.
function PaymentPanel({ policy }: { policy: Policy }) {
  const [link, setLink] = useState<PaymentLink | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [retryable, setRetryable] = useState(false);
  const [copied, setCopied] = useState(false);
  const action = useAction();
  // One key per "get link" action; retries of the same action reuse it.
  const key = useRef<string | null>(null);

  const get = async (fresh: boolean) => {
    if (fresh || !key.current) key.current = newIdempotencyKey();
    const k = key.current;
    setProblem(null);
    setRetryable(false);
    const res = await action.run(async () => {
      try {
        return await distributorApi.paymentLink(policy.id, k);
      } catch (e) {
        const s = statusOf(e);
        if (s === 503) { setProblem('Payments are unavailable right now.'); setRetryable(true); return undefined; }
        if (s === 409 && /still being processed/i.test(errorText(e))) { setProblem('Still creating the link.'); setRetryable(true); return undefined; }
        if (s === 409 || s === 404 || s === 422) { setProblem(errorText(e)); return undefined; }
        setRetryable(true);
        throw e;
      }
    });
    if (res) setLink(res);
  };

  const copy = async () => {
    if (!link) return;
    try { await navigator.clipboard.writeText(link.checkoutUrl); setCopied(true); } catch { setCopied(false); }
  };

  const remaining = useCountdown(link?.expiresAt);
  const expired = link !== null && remaining !== null && remaining <= 0;

  return (
    <Card title="Waiting for payment">
      {problem || action.error ? (
        <Banner tone="error">
          {problem ?? action.error}
          {retryable ? <Button variant="ghost" className="ui-inline-btn" onClick={() => get(false)}>Try again</Button> : null}
        </Banner>
      ) : null}
      {!link ? (
        <>
          <p>Get a payment link for the customer. They can scan the QR code or open the link on their own phone. It lasts about an hour.</p>
          <Button busy={action.busy} onClick={() => get(false)}>Get payment link</Button>
        </>
      ) : expired ? (
        <>
          <Banner tone="warn">This payment link has expired.</Banner>
          <Button busy={action.busy} onClick={() => get(true)}>Get a new payment link</Button>
        </>
      ) : (
        <div className="pay-panel">
          <img className="pay-qr" src={link.qrDataUrl} alt="Payment QR code" width={220} height={220} />
          <div className="pay-info">
            <p><strong>{money(policy.premium)}</strong> · {policy.holder.name}</p>
            <p className="ui-hint">Link expires in <strong>{formatRemaining(remaining ?? 0)}</strong> ({dateTime(link.expiresAt)}).</p>
            <div className="portal-actions">
              <a className="portal-button" href={link.checkoutUrl} target="_blank" rel="noreferrer noopener">Open payment page</a>
              <Button variant="secondary" onClick={copy}>{copied ? 'Copied' : 'Copy link'}</Button>
            </div>
            <p className="ui-hint">Waiting for the payment to arrive. This page updates by itself.</p>
            <p className="ui-hint">If the customer says they paid and this still says waiting, we are confirming the payment. Do not pay again.</p>
          </div>
        </div>
      )}
    </Card>
  );
}

// Milliseconds left until `iso`, updated every second. Null with no target.
function useCountdown(iso: string | undefined): number | null {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    if (!iso) return;
    const update = () => setNow(Date.now());
    const first = window.setTimeout(update, 0);
    const t = window.setInterval(update, 1000);
    return () => { window.clearTimeout(first); window.clearInterval(t); };
  }, [iso]);
  if (!iso || now === null) return null;
  return new Date(iso).getTime() - now;
}

const formatRemaining = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
