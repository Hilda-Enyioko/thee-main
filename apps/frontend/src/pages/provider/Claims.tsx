import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useSession } from '../../context/SessionContext';
import { providerApi, providerClaimsApi, providerPolicyApi } from '../../lib/api';
import { errorText, statusOf } from '../../lib/http';
import { money, pct, toMoney } from '../../lib/format';
import { useAction, useLoad } from '../../lib/useLoad';
import type { Claim } from '../../lib/types';
import { PageHeader } from '../../components/PortalShell';
import { AiFindings, ClaimDocuments, ClaimFacts, ClaimList, ClaimPill, ReceiptButton, SlaLine } from '../../components/claims';
import { Async, Banner, Button, Card, Field, KeyValues, Modal, PageIntro, Tabs } from '../../components/ui';

export function ProviderClaims() {
  return (
    <>
      <PageHeader eyebrow="Book of business" title="Claims" />
      <PageIntro>Claims on your products. “With the insurer” claims are waiting for your decision; overdue ones are past the decision time in your product terms.</PageIntro>
      <ClaimList fetch={providerClaimsApi.list} linkTo={(c) => `/provider/claims/${c.id}`} showOverdue defaultStatus="WITH_PROVIDER" />
    </>
  );
}

export function ProviderClaimDetail() {
  const { id = '' } = useParams();
  const { isAdmin } = useSession();
  const claim = useLoad(() => providerClaimsApi.get(id), [id]);
  const c = claim.data;
  const policy = useLoad(() => (c ? providerPolicyApi.policy(c.policyId) : Promise.resolve(null)), [c?.policyId ?? '']);
  const [deciding, setDeciding] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const p = policy.data;

  return (
    <>
      <p className="ui-crumbs"><Link to="/provider/claims">Claims</Link> / {c?.number ?? 'Claim'}</p>
      <Async loading={claim.loading && !c} error={claim.status === 404 ? 'This claim could not be found.' : claim.error} onRetry={claim.reload}>
        {c ? (
          <>
            <PageHeader
              eyebrow={p ? `${p.productName} · ${p.planName}` : 'Claim'}
              title={c.number}
              actions={<>
                <ClaimPill status={c.status} />
                {isAdmin && c.status === 'WITH_PROVIDER' ? <Button onClick={() => { setNotice(null); setDeciding(true); }}>Decide</Button> : null}
              </>}
            />
            {c.mode === 'SANDBOX' ? <Banner tone="warn">Sandbox claim. No real money moves.</Banner> : null}
            {notice ? <Banner tone="ok">{notice}</Banner> : null}
            <SlaLine claim={c} />
            {!isAdmin && c.status === 'WITH_PROVIDER' ? <Banner tone="info">An admin in your organisation makes the decision.</Banner> : null}
            {c.status === 'APPROVED' ? <FundingInstructions claim={c} /> : null}
            {c.status === 'DECLINED' ? <Banner tone="error">Declined.{c.decisionNote ? ` Reason: ${c.decisionNote}` : ''}</Banner> : null}
            <div className="dashboard-grid two-col">
              <Card title="Claim"><ClaimFacts claim={c} policyLink={p ? <>{p.number}<small className="ui-sub">{p.holder.name} · {p.distributorName}</small></> : undefined} /></Card>
              <div>
                <Card title="Documents">
                  <ClaimDocuments claim={c} fetchUrl={(doc) => providerClaimsApi.documentUrl(c.id, doc)} />
                  {c.hasReceipt ? <div className="portal-actions"><ReceiptButton claim={c} fetchUrl={() => providerClaimsApi.receiptUrl(c.id)} /></div> : null}
                </Card>
                <AiFindings claim={c} />
              </div>
            </div>
            {p ? (
              <Card title="Policy">
                <KeyValues rows={[
                  ['Cover', money(p.coverAmount)],
                  ['Premium', money(p.premium)],
                  ['Item', [p.asset.make, p.asset.model].filter(Boolean).join(' ') || '—'],
                  ['Sold by', p.distributorName],
                ]} />
              </Card>
            ) : null}
          </>
        ) : null}
      </Async>
      {deciding && c ? (
        <DecisionDialog
          claim={c}
          productName={p?.productName}
          onClose={() => setDeciding(false)}
          onDone={(fresh) => {
            claim.setData(() => ({ ...fresh, documents: c.documents }));
            setDeciding(false);
            setNotice(fresh.status === 'APPROVED' ? `Approved for ${money(fresh.approvedAmount)}.` : 'Claim declined.');
            claim.reload();
          }}
        />
      ) : null}
    </>
  );
}

function FundingInstructions({ claim: c }: { claim: Claim }) {
  return (
    <Banner tone="warn">
      <strong>Send {money(c.approvedAmount)} to TheeInsurance, quoting {c.number}.</strong> Our team pays the claim once the money arrives.
      {' '}{/* TODO(Hilda): the receiving bank account for claim money. */}Contact TheeInsurance for the account details.
    </Banner>
  );
}

// Approve with an amount or decline with a reason. The AI check is advice and
// never pre-selects anything here.
function DecisionDialog({ claim, productName, onClose, onDone }:
  { claim: Claim; productName?: string; onClose: () => void; onDone: (c: Claim) => void }) {
  const [decision, setDecision] = useState<'APPROVED' | 'DECLINED' | ''>('');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const action = useAction();
  // Excess is not deducted automatically: show the product's excess next to the amount.
  const products = useLoad(() => providerApi.products().catch(() => []), []);
  const excessBps = products.data?.find((x) => x.name === productName)?.terms?.excessBps;

  const submit = async () => {
    setProblem(null);
    if (!decision) { setProblem('Choose approve or decline.'); return; }
    const trimmed = note.trim();
    let body: Parameters<typeof providerClaimsApi.decide>[1];
    if (decision === 'APPROVED') {
      const v = toMoney(amount);
      if (!v || Number(v) <= 0) { setProblem('Enter the amount to pay, e.g. 230000.'); return; }
      body = { decision, amount: v, ...(trimmed ? { note: trimmed } : {}) };
    } else {
      if (trimmed.length < 3) { setProblem('Give the reason for declining. The distributor sees it.'); return; }
      body = { decision, note: trimmed };
    }
    const fresh = await action.run(async () => {
      try { return await providerClaimsApi.decide(claim.id, body); } catch (e) {
        // 400 names the cover left when the amount is too high.
        if (statusOf(e) === 400 || statusOf(e) === 409) { setProblem(errorText(e)); return undefined; }
        throw e;
      }
    });
    if (fresh) onDone(fresh);
  };

  return (
    <Modal title={`Decide ${claim.number}`} onClose={onClose} footer={<>
      <Button variant="secondary" onClick={onClose}>Cancel</Button>
      <Button variant={decision === 'DECLINED' ? 'danger' : 'primary'} busy={action.busy} disabled={!decision} onClick={submit}>
        {decision === 'DECLINED' ? 'Decline claim' : 'Approve claim'}
      </Button>
    </>}>
      {problem || action.error ? <Banner tone="error">{problem ?? action.error}</Banner> : null}
      <div className="ui-toolbar">
        <Tabs<'APPROVED' | 'DECLINED' | ''> value={decision} onChange={setDecision} options={[{ value: 'APPROVED', label: 'Approve' }, { value: 'DECLINED', label: 'Decline' }]} />
      </div>
      {decision === 'APPROVED' ? (
        <div className="portal-form-grid">
          <Field label="Amount to pay (₦)" hint={excessBps !== undefined ? `Product excess: ${pct(excessBps)}. It is not deducted for you.` : 'Any excess is not deducted for you.'}>
            <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder={claim.repairEstimate ?? '230000'} />
          </Field>
          <Field label="Note · optional"><input value={note} maxLength={1000} onChange={(e) => setNote(e.target.value)} placeholder="Less excess" /></Field>
          {claim.repairEstimate ? <p className="ui-hint portal-field-full">Repair estimate on the claim: {money(claim.repairEstimate)}.</p> : null}
        </div>
      ) : decision === 'DECLINED' ? (
        <Field label="Reason" hint="Shown to the distributor and the policyholder." full>
          <textarea rows={3} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Incident is excluded" />
        </Field>
      ) : <p className="ui-hint">Read the documents first. The automatic check is advice only.</p>}
      {decision === 'APPROVED' ? <p className="ui-hint">After approving, send the amount to TheeInsurance quoting {claim.number}.</p> : null}
    </Modal>
  );
}
