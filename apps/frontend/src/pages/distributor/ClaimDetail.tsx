import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { distributorApi, distributorClaimsApi } from '../../lib/api';
import { CLAIM_MAX_DOCS } from '../../lib/claims';
import { errorText, statusOf } from '../../lib/http';
import { money } from '../../lib/format';
import { checkFile, uploadWithTicket } from '../../lib/upload';
import { KYC_ACCEPT } from '../../config/kyc';
import { useAction, useLoad } from '../../lib/useLoad';
import type { Claim } from '../../lib/types';
import { PageHeader } from '../../components/PortalShell';
import { ClaimDocuments, ClaimFacts, ClaimPill, ReceiptButton } from '../../components/claims';
import { Async, Banner, Button, Card, Modal } from '../../components/ui';

const POLL_MS = 12_000;
const POLL_FOR_MS = 3 * 60_000;

export default function ClaimDetail() {
  const { id = '' } = useParams();
  const claim = useLoad(() => distributorClaimsApi.get(id), [id]);
  const c = claim.data;
  const policy = useLoad(() => (c ? distributorApi.policy(c.policyId) : Promise.resolve(null)), [c?.policyId ?? '']);

  // While the documents are being checked, refresh every 12 s for 3 minutes,
  // then stop: the move to the insurer can take several minutes.
  const [pollStopped, setPollStopped] = useState<string | null>(null);
  const status = c?.status;
  const setData = claim.setData;
  useEffect(() => {
    if (status !== 'CHECKING') return;
    let live = true;
    const started = Date.now();
    const t = window.setInterval(async () => {
      if (Date.now() - started > POLL_FOR_MS) { window.clearInterval(t); if (live) setPollStopped(id); return; }
      try {
        const fresh = await distributorClaimsApi.get(id);
        if (live) setData(() => fresh);
      } catch { /* keep trying */ }
    }, POLL_MS);
    return () => { live = false; window.clearInterval(t); };
  }, [id, status, setData]);

  const p = policy.data;
  const policyLink = p ? <Link to={`/distributor/policies/${p.id}`}>{p.number} · {p.holder.name}</Link> : undefined;

  return (
    <>
      <p className="ui-crumbs"><Link to="/distributor/claims">Claims</Link> / {c?.number ?? 'Claim'}</p>
      <Async loading={claim.loading && !c} error={claim.status === 404 ? 'This claim could not be found.' : claim.error} onRetry={claim.reload}>
        {c ? (
          <>
            <PageHeader eyebrow={p ? `${p.productName} · ${p.holder.name}` : 'Claim'} title={c.number} actions={<ClaimPill status={c.status} />} />
            {c.mode === 'SANDBOX' ? <Banner tone="warn">Sandbox claim. No real money moves.</Banner> : null}
            <StatusBanner claim={c} pollStopped={pollStopped === id} onRefresh={claim.reload} />
            {c.status === 'AWAITING_DOCUMENTS'
              ? <AddDocuments claim={c} onChanged={(fresh) => setData(() => fresh)} reload={claim.reload} />
              : null}
            <div className="dashboard-grid two-col">
              <Card title="Claim"><ClaimFacts claim={c} policyLink={policyLink} /></Card>
              <Card title="Documents">
                <ClaimDocuments claim={c} fetchUrl={(doc) => distributorClaimsApi.documentUrl(c.id, doc)} />
                {c.hasReceipt ? <div className="portal-actions"><ReceiptButton claim={c} fetchUrl={() => distributorClaimsApi.receiptUrl(c.id)} /></div> : null}
              </Card>
            </div>
          </>
        ) : null}
      </Async>
    </>
  );
}

function StatusBanner({ claim: c, pollStopped, onRefresh }: { claim: Claim; pollStopped: boolean; onRefresh: () => void }) {
  switch (c.status) {
    case 'AWAITING_DOCUMENTS':
      return <Banner tone="info">Attach the documents below, then submit the claim to the insurer.</Banner>;
    case 'CHECKING':
      return (
        <Banner tone="info">
          Submitted. The documents are being checked; this can take several minutes.
          {pollStopped ? <Button variant="ghost" className="ui-inline-btn" onClick={onRefresh}>Refresh</Button> : ' This page updates by itself for a few minutes.'}
        </Banner>
      );
    case 'WITH_PROVIDER':
      return <Banner tone="info">With the insurer for a decision. We email you when it changes.</Banner>;
    case 'APPROVED':
      return <Banner tone="ok">Approved for {money(c.approvedAmount)}. Waiting for the insurer’s funds to reach TheeInsurance.</Banner>;
    case 'FUNDED':
      return <Banner tone="ok">Approved for {money(c.approvedAmount)}. Payment to {c.repairShop ? 'the repair shop' : 'the policyholder'} is in progress.</Banner>;
    case 'SETTLED':
      return <Banner tone="ok">Paid {money(c.approvedAmount)}{c.repairShop ? ` to ${c.repairShop.name}` : ''}. The receipt is below.</Banner>;
    case 'DECLINED':
      return <Banner tone="error">Declined by the insurer.{c.decisionNote ? ` Reason: ${c.decisionNote}` : ''}</Banner>;
    case 'WITHDRAWN':
      return <Banner tone="warn">This claim was withdrawn.</Banner>;
  }
}

// Checklist uploads, submit and withdraw. Documents cannot be removed, so each
// file is confirmed before it is attached.
function AddDocuments({ claim: c, onChanged, reload }: { claim: Claim; onChanged: (c: Claim) => void; reload: () => void }) {
  const docs = c.documents ?? [];
  const [pending, setPending] = useState<{ item: string; file: File } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [confirmWithdraw, setConfirmWithdraw] = useState(false);
  const submit = useAction();
  const withdraw = useAction();
  const full = docs.length >= CLAIM_MAX_DOCS;
  const missing = c.checklist.filter((item) => !docs.some((d) => d.item === item));

  const pick = (item: string, file: File | undefined) => {
    setProblem(null);
    if (!file) return;
    const bad = checkFile(file);
    if (bad) { setProblem(bad); return; }
    setPending({ item, file });
  };

  const doSubmit = async () => {
    setProblem(null);
    const fresh = await submit.run(async () => {
      try { return await distributorClaimsApi.submit(c.id); } catch (e) {
        if (statusOf(e) === 400 || statusOf(e) === 409) { setProblem(errorText(e)); return undefined; }
        throw e;
      }
    });
    if (fresh) onChanged(fresh);
  };

  const doWithdraw = async () => {
    const fresh = await withdraw.run(() => distributorClaimsApi.withdraw(c.id));
    setConfirmWithdraw(false);
    if (fresh) onChanged(fresh);
  };

  const rows = [...c.checklist, 'OTHER'];

  return (
    <Card title="Documents for the insurer" actions={<Button variant="ghost" onClick={() => setConfirmWithdraw(true)}>Withdraw claim</Button>}>
      <p className="ui-hint">JPG, PNG or PDF, up to 5 MB each, {CLAIM_MAX_DOCS} documents at most. A document cannot be removed once attached; if you attach the wrong one, withdraw and file again.</p>
      {problem || submit.error || withdraw.error ? <Banner tone="error">{problem ?? submit.error ?? withdraw.error}</Banner> : null}
      <ul className="doc-list">
        {rows.map((item) => {
          const attached = docs.filter((d) => d.item === item);
          return (
            <li key={item} className={`doc-row ${attached.length ? 'doc-done' : ''}`}>
              <div className="doc-meta">
                <strong>{item === 'OTHER' ? 'Anything else (optional)' : item}{item !== 'OTHER' ? <span className="doc-req">Required</span> : null}</strong>
                <small>{attached.length ? `${attached.length} attached` : 'Nothing attached yet'}</small>
              </div>
              <div className="doc-actions">
                <label className={`portal-button secondary file-button ${full ? 'disabled' : ''}`}>
                  {attached.length ? 'Attach another' : 'Choose file'}
                  <input type="file" accept={KYC_ACCEPT} disabled={full} onChange={(e) => { pick(item, e.target.files?.[0]); e.target.value = ''; }} />
                </label>
              </div>
            </li>
          );
        })}
      </ul>
      <div className="kyc-submit">
        <span className="ui-hint">{missing.length ? `Still needed: ${missing.join(', ')}.` : docs.length ? 'Everything on the checklist is attached.' : 'Attach at least one document.'}</span>
        <Button busy={submit.busy} disabled={missing.length > 0 || docs.length === 0} onClick={doSubmit}>Submit claim</Button>
      </div>
      {pending ? <AttachDialog claim={c} item={pending.item} file={pending.file} onClose={() => setPending(null)} onDone={() => { setPending(null); reload(); }} /> : null}
      {confirmWithdraw ? (
        <Modal title="Withdraw this claim?" onClose={() => setConfirmWithdraw(false)} footer={<>
          <Button variant="secondary" onClick={() => setConfirmWithdraw(false)}>Keep claim</Button>
          <Button variant="danger" busy={withdraw.busy} onClick={doWithdraw}>Withdraw</Button>
        </>}>
          <p>The claim closes and cannot be reopened. You can file a new claim on the same policy afterwards.</p>
        </Modal>
      ) : null}
    </Card>
  );
}

function AttachDialog({ claim, item, file, onClose, onDone }: { claim: Claim; item: string; file: File; onClose: () => void; onDone: () => void }) {
  const action = useAction();
  const attach = async () => {
    const ok = await action.run(async () => {
      const ticket = await distributorClaimsApi.signUpload(claim.id);
      const publicId = await uploadWithTicket(ticket, file);
      await distributorClaimsApi.addDocument(claim.id, item, publicId);
      return true;
    });
    if (ok) onDone();
  };
  return (
    <Modal title="Attach this document?" onClose={onClose} footer={<>
      <Button variant="secondary" onClick={onClose}>Cancel</Button>
      <Button busy={action.busy} onClick={attach}>Attach</Button>
    </>}>
      {action.error ? <Banner tone="error">{action.error}</Banner> : null}
      <p><strong>{file.name}</strong> as <strong>{item === 'OTHER' ? 'another document' : item}</strong>.</p>
      <Banner tone="warn">It cannot be removed after it is attached.</Banner>
    </Modal>
  );
}
