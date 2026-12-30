import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { distributorApi, distributorClaimsApi } from '../../lib/api';
import { errorText, statusOf } from '../../lib/http';
import { date, money, toMoney } from '../../lib/format';
import { newIdempotencyKey } from '../../lib/idempotency';
import { useAction, useLoad } from '../../lib/useLoad';
import type { FileClaimBody, KeyMode, Policy } from '../../lib/types';
import { PageHeader } from '../../components/PortalShell';
import { Async, Banner, Button, Card, Field, KeyValues, Modal, PageIntro, Tabs } from '../../components/ui';

const ACCOUNT_RE = /^\d{10}$/;

// File a claim on an active policy. Payout details cannot be changed later,
// so the form ends in a confirmation step.
export default function FileClaim() {
  const [params] = useSearchParams();
  const preset = params.get('policy') ?? '';
  const [mode, setMode] = useState<KeyMode>('LIVE');
  const presetPolicy = useLoad(() => (preset ? distributorApi.policy(preset) : Promise.resolve(null)), [preset]);
  const active = useLoad(() => (preset ? Promise.resolve(null) : distributorApi.policies({ status: 'ACTIVE', mode, limit: 50 })), [preset, mode]);
  const [pickedId, setPickedId] = useState('');
  const policy: Policy | null = presetPolicy.data ?? active.data?.items.find((p) => p.id === pickedId) ?? null;

  return (
    <>
      <p className="ui-crumbs"><Link to="/distributor/claims">Claims</Link> / File a claim</p>
      <PageHeader eyebrow="Claims" title="File a claim" />
      <PageIntro>
        File a claim for an active policy. After filing, attach the documents the insurer asks for and submit. Documents are checked
        automatically, then the insurer decides. Payment details cannot be changed once the claim is filed.
      </PageIntro>

      {preset ? (
        <Async loading={presetPolicy.loading} error={presetPolicy.status === 404 ? 'That policy could not be found.' : presetPolicy.error} onRetry={presetPolicy.reload}>
          {presetPolicy.data && presetPolicy.data.status !== 'ACTIVE' ? (
            <Banner tone="warn">Only active policies can be claimed on. This one is {presetPolicy.data.status.toLowerCase().replace('_', ' ')}.</Banner>
          ) : null}
        </Async>
      ) : (
        <Card title="1. Choose the policy">
          <div className="ui-toolbar">
            <Tabs value={mode} onChange={(m) => { setMode(m); setPickedId(''); }} options={[{ value: 'LIVE', label: 'Live' }, { value: 'SANDBOX', label: 'Sandbox' }]} />
          </div>
          <Async loading={active.loading} error={active.error} onRetry={active.reload}>
            {active.data && active.data.items.length === 0 ? <p className="ui-hint">No active {mode === 'LIVE' ? '' : 'sandbox '}policies.</p> : (
              <Field label="Active policy" hint="Your 50 most recent active policies. To claim on an older one, open it from Policies and choose “File a claim”." full>
                <select value={pickedId} onChange={(e) => setPickedId(e.target.value)}>
                  <option value="">Choose a policy…</option>
                  {active.data?.items.map((p) => <option key={p.id} value={p.id}>{p.number} · {p.holder.name} · {p.productName}</option>)}
                </select>
              </Field>
            )}
          </Async>
        </Card>
      )}

      {policy && policy.status === 'ACTIVE' ? <ClaimForm key={policy.id} policy={policy} /> : null}
    </>
  );
}

function ClaimForm({ policy }: { policy: Policy }) {
  const [f, setF] = useState({ incidentAt: '', description: '', bankName: '', accountNumber: '', accountName: '', repairEstimate: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [review, setReview] = useState<{ body: FileClaimBody; key: string } | null>(null);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });

  const openReview = () => {
    const e: Record<string, string> = {};
    const when = f.incidentAt ? new Date(f.incidentAt) : null;
    if (!when || Number.isNaN(when.getTime())) e.incidentAt = 'Enter when it happened.';
    else if (when.getTime() > Date.now()) e.incidentAt = 'This is in the future.';
    else if (policy.startsAt && when < new Date(policy.startsAt)) e.incidentAt = `Cover started on ${date(policy.startsAt)}.`;
    else if (policy.endsAt && when > new Date(policy.endsAt)) e.incidentAt = `Cover ended on ${date(policy.endsAt)}.`;
    const description = f.description.trim();
    if (description.length < 20 || description.length > 2000) e.description = 'Describe what happened in 20 to 2000 characters.';
    const bankName = f.bankName.trim();
    const accountName = f.accountName.trim();
    const accountNumber = f.accountNumber.replace(/\s/g, '');
    if (bankName.length < 2 || bankName.length > 100) e.bankName = 'Enter the bank name.';
    if (!ACCOUNT_RE.test(accountNumber)) e.accountNumber = 'Enter the 10-digit account number.';
    if (accountName.length < 2 || accountName.length > 120) e.accountName = 'Enter the account name exactly as the bank shows it.';
    let repairEstimate: string | undefined;
    if (f.repairEstimate.trim()) {
      const v = toMoney(f.repairEstimate);
      if (!v) e.repairEstimate = 'Enter an amount, e.g. 250000, or leave it blank.'; else repairEstimate = v;
    }
    setErrors(e);
    if (Object.keys(e).length || !when) return;
    setReview({
      body: { policyId: policy.id, incidentAt: when.toISOString(), description, payout: { bankName, accountNumber, accountName }, ...(repairEstimate ? { repairEstimate } : {}) },
      key: newIdempotencyKey(),
    });
  };

  return (
    <>
      <Card title="Policy">
        <KeyValues rows={[
          ['Policy', <code>{policy.number}</code>],
          ['Policyholder', `${policy.holder.name} · ${policy.holder.email}`],
          ['Product', `${policy.productName} · ${policy.planName}`],
          ['Cover', `${money(policy.coverAmount)} · ${policy.startsAt ? date(policy.startsAt) : '—'} to ${policy.endsAt ? date(policy.endsAt) : '—'}`],
        ]} />
        {policy.mode === 'SANDBOX' ? <Banner tone="warn">Sandbox policy. This claim is a test.</Banner> : null}
      </Card>
      <Card title="What happened">
        <div className="portal-form-grid">
          <Field label="When did it happen?" error={errors.incidentAt}><input type="datetime-local" value={f.incidentAt} onChange={set('incidentAt')} /></Field>
          <Field label="Repair estimate (₦) · optional" error={errors.repairEstimate} hint="If there is a quote for the repair."><input inputMode="decimal" value={f.repairEstimate} onChange={set('repairEstimate')} placeholder="250000" /></Field>
          <Field label="Description" error={errors.description} hint={`${f.description.trim().length} of 2000 characters, at least 20.`} full>
            <textarea rows={4} maxLength={2000} value={f.description} onChange={set('description')} placeholder="Rear-ended at a junction, bumper and lamp damaged." />
          </Field>
        </div>
      </Card>
      <Card title="Where to pay the claim">
        <p className="ui-hint">The policyholder’s bank account. Check it carefully: it cannot be changed after you file.</p>
        <div className="portal-form-grid">
          <Field label="Bank" error={errors.bankName}><input value={f.bankName} maxLength={100} onChange={set('bankName')} placeholder="Access Bank" /></Field>
          <Field label="Account number" error={errors.accountNumber}><input inputMode="numeric" maxLength={12} value={f.accountNumber} onChange={set('accountNumber')} placeholder="0123456789" /></Field>
          <Field label="Account name" error={errors.accountName} full><input value={f.accountName} maxLength={120} onChange={set('accountName')} placeholder="Chidi Okafor" /></Field>
        </div>
        <div className="portal-actions"><Button onClick={openReview}>Review claim</Button></div>
      </Card>
      {review ? <ConfirmClaim policy={policy} body={review.body} idemKey={review.key} onClose={() => setReview(null)} /> : null}
    </>
  );
}

function ConfirmClaim({ policy, body, idemKey, onClose }: { policy: Policy; body: FileClaimBody; idemKey: string; onClose: () => void }) {
  const navigate = useNavigate();
  const action = useAction();
  const [problem, setProblem] = useState<string | null>(null);

  const submit = async () => {
    setProblem(null);
    const claim = await action.run(async () => {
      try {
        return await distributorClaimsApi.file(body, idemKey);
      } catch (e) {
        const s = statusOf(e);
        // 409: outside the cover period or an open claim already exists.
        if (s === 400 || s === 403 || s === 404 || s === 409 || s === 422) { setProblem(errorText(e)); return undefined; }
        throw e;
      }
    });
    if (claim) navigate(`/distributor/claims/${claim.id}`, { replace: true });
  };

  return (
    <Modal title="Confirm this claim" onClose={onClose} footer={<>
      <Button variant="secondary" onClick={onClose}>Go back</Button>
      <Button busy={action.busy} onClick={submit}>File claim</Button>
    </>}>
      {problem || action.error ? <Banner tone="error">{problem ?? action.error}</Banner> : null}
      <Banner tone="warn">The payment details cannot be changed after you file. Check them with the policyholder.</Banner>
      <KeyValues rows={[
        ['Policy', `${policy.number} · ${policy.holder.name}`],
        ['Incident', new Date(body.incidentAt).toLocaleString()],
        ['Repair estimate', body.repairEstimate ? money(body.repairEstimate) : '—'],
        ['Bank', body.payout.bankName],
        ['Account number', body.payout.accountNumber],
        ['Account name', body.payout.accountName],
      ]} />
      <p className="ui-hint">Next you will attach the documents the insurer asks for.</p>
    </Modal>
  );
}
