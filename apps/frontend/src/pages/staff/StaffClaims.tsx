import { useState } from 'react';
import type { ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useSession } from '../../context/SessionContext';
import { staffApi, staffClaimsApi } from '../../lib/api';
import { errorText, statusOf } from '../../lib/http';
import { money, toMoney } from '../../lib/format';
import { checkFile, uploadWithTicket } from '../../lib/upload';
import { KYC_ACCEPT } from '../../config/kyc';
import { useAction, useLoad } from '../../lib/useLoad';
import type { Claim } from '../../lib/types';
import { PageHeader } from '../../components/PortalShell';
import { AiFindings, ClaimDocuments, ClaimFacts, ClaimList, ClaimPill, ReceiptButton, SlaLine } from '../../components/claims';
import { Async, Banner, Button, Card, Field, KeyValues, Modal, PageIntro } from '../../components/ui';

export function StaffClaims() {
  return (
    <>
      <PageHeader eyebrow="Staff console" title="Claims" />
      <PageIntro>
        Every claim on the network. Approved claims wait for the insurer’s money; confirm it against the bank statement, then pay the
        policyholder or repair shop and upload the receipt.
      </PageIntro>
      <ClaimList fetch={staffClaimsApi.list} linkTo={(c) => `/staff/claims/${c.id}`} showOverdue forbiddenText="Your staff role cannot view claims." />
    </>
  );
}

type Dialog = 'funds' | 'redirect' | 'payout' | null;

export function StaffClaimDetail() {
  const { id = '' } = useParams();
  const { viewer } = useSession();
  const superAdmin = viewer?.role === 'SUPER_ADMIN';
  const claim = useLoad(() => staffClaimsApi.get(id), [id]);
  const c = claim.data;
  const policy = useLoad(() => (c ? staffApi.policy(c.policyId) : Promise.resolve(null)), [c?.policyId ?? '']);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const p = policy.data;
  const gadget = p?.productType === 'GADGET';

  const done = (text: string) => { setDialog(null); setNotice(text); claim.reload(); };

  return (
    <>
      <p className="ui-crumbs"><Link to="/staff/claims">Claims</Link> / {c?.number ?? 'Claim'}</p>
      <Async loading={claim.loading && !c} error={claim.status === 404 ? 'This claim could not be found.' : claim.error} onRetry={claim.reload}>
        {c ? (
          <>
            <PageHeader
              eyebrow={p ? `${p.productName} · ${p.providerName} · ${p.distributorName}` : 'Claim'}
              title={c.number}
              actions={<>
                <ClaimPill status={c.status} />
                {gadget && (c.status === 'APPROVED' || c.status === 'FUNDED') ? <Button variant="secondary" onClick={() => { setNotice(null); setDialog('redirect'); }}>{c.repairShop ? 'Change repair shop' : 'Send to repair shop'}</Button> : null}
                {superAdmin && c.status === 'APPROVED' ? <Button onClick={() => { setNotice(null); setDialog('funds'); }}>Confirm funds received</Button> : null}
                {superAdmin && c.status === 'FUNDED' ? <Button onClick={() => { setNotice(null); setDialog('payout'); }}>Pay claim</Button> : null}
              </>}
            />
            {c.mode === 'SANDBOX' ? <Banner tone="warn">Sandbox claim. No real money moves.</Banner> : null}
            {notice ? <Banner tone="ok">{notice}</Banner> : null}
            <SlaLine claim={c} />
            {c.status === 'APPROVED' ? <Banner tone="info">Waiting for {money(c.approvedAmount)} from the insurer, quoting {c.number}. Confirm only once the bank statement shows it.</Banner> : null}
            {c.status === 'FUNDED' && !superAdmin ? <Banner tone="info">Funds received. A Super Admin pays the claim.</Banner> : null}
            <div className="dashboard-grid two-col">
              <Card title="Claim">
                <ClaimFacts claim={c} policyLink={p ? <>{p.number}<small className="ui-sub">{p.holder.name} · {p.holder.email}</small></> : undefined} />
              </Card>
              <div>
                <Card title="Documents">
                  <ClaimDocuments claim={c} fetchUrl={(doc) => staffClaimsApi.documentUrl(c.id, doc)} />
                  {c.hasReceipt ? <div className="portal-actions"><ReceiptButton claim={c} fetchUrl={() => staffClaimsApi.receiptUrl(c.id)} /></div> : null}
                </Card>
                <AiFindings claim={c} />
              </div>
            </div>
          </>
        ) : null}
      </Async>
      {c && dialog === 'funds' ? <FundsDialog claim={c} onClose={() => setDialog(null)} onDone={() => done('Funds confirmed. The claim can now be paid.')} /> : null}
      {c && dialog === 'redirect' ? <RedirectDialog claim={c} onClose={() => setDialog(null)} onDone={() => done('Repair shop saved. The claim will be paid to the shop.')} /> : null}
      {c && dialog === 'payout' ? <PayoutDialog claim={c} onClose={() => setDialog(null)} onDone={() => done('Claim paid. Everyone can now see the receipt.')} /> : null}
    </>
  );
}

function FundsDialog({ claim, onClose, onDone }: { claim: Claim; onClose: () => void; onDone: () => void }) {
  const [amount, setAmount] = useState('');
  const [reference, setReference] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const action = useAction();
  const submit = async () => {
    setProblem(null);
    const v = toMoney(amount);
    if (!v) { setProblem('Enter the amount received.'); return; }
    if (claim.approvedAmount && Number(v) !== Number(claim.approvedAmount)) { setProblem(`The amount must equal the approved ${money(claim.approvedAmount)} exactly.`); return; }
    const ref = reference.trim();
    if (ref.length < 4 || ref.length > 100) { setProblem('Enter the bank reference (4 to 100 characters).'); return; }
    const ok = await action.run(async () => {
      try { await staffClaimsApi.confirmFunds(claim.id, { amount: v, reference: ref }); return true; } catch (e) {
        if (statusOf(e) === 400 || statusOf(e) === 409) { setProblem(errorText(e)); return undefined; }
        throw e;
      }
    });
    if (ok) onDone();
  };
  return (
    <Modal title="Confirm funds received" onClose={onClose} footer={<>
      <Button variant="secondary" onClick={onClose}>Cancel</Button>
      <Button busy={action.busy} onClick={submit}>Confirm funds</Button>
    </>}>
      <Banner tone="warn">Only confirm after the bank statement shows the money.</Banner>
      {problem || action.error ? <Banner tone="error">{problem ?? action.error}</Banner> : null}
      <p>Approved amount: <strong>{money(claim.approvedAmount)}</strong> for {claim.number}.</p>
      <div className="portal-form-grid">
        <Field label="Amount received (₦)"><input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder={claim.approvedAmount ?? ''} /></Field>
        <Field label="Bank reference"><input value={reference} maxLength={100} onChange={(e) => setReference(e.target.value)} placeholder="BANK-REF-001" /></Field>
      </div>
    </Modal>
  );
}

function RedirectDialog({ claim, onClose, onDone }: { claim: Claim; onClose: () => void; onDone: () => void }) {
  const [name, setName] = useState(claim.repairShop?.name ?? '');
  const [address, setAddress] = useState(claim.repairShop?.address ?? '');
  const [problem, setProblem] = useState<string | null>(null);
  const action = useAction();
  const submit = async () => {
    setProblem(null);
    if (name.trim().length < 2) { setProblem('Enter the shop name.'); return; }
    if (address.trim().length < 5) { setProblem('Enter the shop address.'); return; }
    const ok = await action.run(async () => {
      try { await staffClaimsApi.repairRedirect(claim.id, { name: name.trim(), address: address.trim() }); return true; } catch (e) {
        if (statusOf(e) === 400 || statusOf(e) === 409) { setProblem(errorText(e)); return undefined; }
        throw e;
      }
    });
    if (ok) onDone();
  };
  return (
    <Modal title="Pay a repair shop instead" onClose={onClose} footer={<>
      <Button variant="secondary" onClick={onClose}>Cancel</Button>
      <Button busy={action.busy} onClick={submit}>Save repair shop</Button>
    </>}>
      <p>The claim money goes to the shop that repairs the device, not to the policyholder’s account.</p>
      {problem || action.error ? <Banner tone="error">{problem ?? action.error}</Banner> : null}
      <div className="portal-form-grid">
        <Field label="Shop name"><input value={name} maxLength={120} onChange={(e) => setName(e.target.value)} placeholder="FixIt Ikeja" /></Field>
        <Field label="Address"><input value={address} maxLength={300} onChange={(e) => setAddress(e.target.value)} placeholder="12 Allen Avenue, Ikeja" /></Field>
      </div>
    </Modal>
  );
}

// The payee is fetched when this opens (every view is logged) and never cached.
function PayoutDialog({ claim, onClose, onDone }: { claim: Claim; onClose: () => void; onDone: () => void }) {
  const payee = useLoad(() => staffClaimsApi.payee(claim.id), [claim.id]);
  const [file, setFile] = useState<File | null>(null);
  const [reference, setReference] = useState('');
  const [payeeVerified, setPayeeVerified] = useState(false);
  const [repairConfirmed, setRepairConfirmed] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const action = useAction();
  const toShop = payee.data?.payTo === 'REPAIR_SHOP';

  const submit = async () => {
    setProblem(null);
    if (!file) { setProblem('Attach the bank transfer receipt.'); return; }
    const bad = checkFile(file);
    if (bad) { setProblem(bad); return; }
    const ref = reference.trim();
    if (ref.length < 4 || ref.length > 100) { setProblem('Enter the bank transfer reference (4 to 100 characters).'); return; }
    if (!payeeVerified) { setProblem('Tick that you checked who you paid.'); return; }
    if (toShop && !repairConfirmed) { setProblem('Tick that the repair is confirmed.'); return; }
    const ok = await action.run(async () => {
      const ticket = await staffClaimsApi.signReceipt(claim.id);
      const receiptPublicId = await uploadWithTicket(ticket, file);
      try {
        await staffClaimsApi.payout(claim.id, { receiptPublicId, reference: ref, payeeVerified: true, ...(toShop ? { repairConfirmed: true } : {}) });
        return true;
      } catch (e) {
        if (statusOf(e) === 400 || statusOf(e) === 409) { setProblem(errorText(e)); return undefined; }
        throw e;
      }
    });
    if (ok) onDone();
  };

  return (
    <Modal wide title={`Pay ${claim.number}`} onClose={onClose} footer={<>
      <Button variant="secondary" onClick={onClose}>Cancel</Button>
      <Button busy={action.busy} disabled={!payee.data} onClick={submit}>Record payment</Button>
    </>}>
      <Async loading={payee.loading} error={payee.error} onRetry={payee.reload}>
        {payee.data ? (
          <>
            <Banner tone="warn">Make the bank transfer first, then upload its receipt here. Viewing these details is logged.</Banner>
            <KeyValues rows={[
              ['Amount', <strong>{money(payee.data.amount)}</strong>],
              ['Pay to', toShop ? 'Repair shop' : 'Policyholder'],
              ...(payee.data.repairShop ? [['Repair shop', `${payee.data.repairShop.name}, ${payee.data.repairShop.address}`] as [string, string]] : []),
              ...(payee.data.account ? [
                ['Bank', payee.data.account.bankName] as [string, string],
                ['Account number', <code>{payee.data.account.accountNumber}</code>] as [string, ReactNode],
                ['Account name', payee.data.account.accountName] as [string, string],
              ] : []),
            ]} />
            {problem || action.error ? <Banner tone="error">{problem ?? action.error}</Banner> : null}
            <div className="portal-form-grid">
              <Field label="Bank transfer receipt" hint="JPG, PNG or PDF, up to 5 MB.">
                <input type="file" accept={KYC_ACCEPT} onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
              </Field>
              <Field label="Bank transfer reference"><input value={reference} maxLength={100} onChange={(e) => setReference(e.target.value)} placeholder="BANK-REF-002" /></Field>
            </div>
            <div className="ui-checks">
              <label className="ui-check"><input type="checkbox" checked={payeeVerified} onChange={(e) => setPayeeVerified(e.target.checked)} />
                {toShop ? 'I checked the repair shop’s details before paying.' : 'I checked the account name matches the policyholder before paying.'}</label>
              {toShop ? (
                <label className="ui-check"><input type="checkbox" checked={repairConfirmed} onChange={(e) => setRepairConfirmed(e.target.checked)} />
                  The shop confirmed the repair.</label>
              ) : null}
            </div>
          </>
        ) : null}
      </Async>
    </Modal>
  );
}
