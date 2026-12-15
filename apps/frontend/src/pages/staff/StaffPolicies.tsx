import { useState } from 'react';
import { useSession } from '../../context/SessionContext';
import { staffApi } from '../../lib/api';
import { errorText, statusOf } from '../../lib/http';
import { date, dateTime, money, pct } from '../../lib/format';
import { assetRows, POLICY_STATUS_TEXT } from '../../lib/policy';
import type { Policy } from '../../lib/types';
import { PageHeader } from '../../components/PortalShell';
import PolicyList from '../../components/PolicyList';
import { Banner, Button, KeyValues, Modal, PageIntro, Pill } from '../../components/ui';
import RefundDialog from './RefundDialog';

export default function StaffPolicies() {
  const { viewer } = useSession();
  const superAdmin = viewer?.role === 'SUPER_ADMIN';
  const [open, setOpen] = useState<Policy | null>(null);
  const [refunding, setRefunding] = useState<Policy | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const retry = async (p: Policy, replace: (p: Policy) => void) => {
    setBusyId(p.id);
    setNotice(null);
    setProblem(null);
    try {
      await staffApi.retryIssue(p.id);
      replace({ ...p, status: 'ISSUING' });
      setNotice(`Issuance of ${p.number} queued again. Refresh in a moment to see the result.`);
    } catch (e) {
      setProblem(statusOf(e) === 409 ? `${p.number} is no longer in “Issue failed”.` : errorText(e));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <>
      <PageHeader eyebrow="Staff console" title="Policies" />
      <PageIntro>All policies across providers and distributors. Retry issuance for paid policies that failed to issue{superAdmin ? ', and record refunds made in Bachs' : ''}.</PageIntro>
      {notice ? <Banner tone="ok">{notice}</Banner> : null}
      {problem ? <Banner tone="error">{problem}</Banner> : null}
      <PolicyList
        fetch={staffApi.policies}
        showMode
        forbiddenText="Your staff role cannot view policies."
        columns={[{ head: 'Sold by', cell: (p) => <>{p.distributorName}<small className="ui-sub">{p.providerName}</small></> }]}
        actions={(p, replace) => (
          <>
            {p.status === 'ISSUE_FAILED' ? <Button busy={busyId === p.id} onClick={() => retry(p, replace)}>Retry issue</Button> : null}
            <Button variant="secondary" onClick={() => setOpen(p)}>Details</Button>
          </>
        )}
      />
      {open ? (
        <Modal wide title={open.number} onClose={() => setOpen(null)} footer={<>
          {superAdmin && open.status !== 'CANCELLED' ? <Button variant="danger" onClick={() => { setRefunding(open); setOpen(null); }}>Record refund</Button> : null}
          <Button variant="secondary" onClick={() => setOpen(null)}>Close</Button>
        </>}>
          <p><Pill value={open.status} text={POLICY_STATUS_TEXT[open.status]} />{open.mode === 'SANDBOX' ? ' Sandbox' : ''}</p>
          <div className="dashboard-grid two-col">
            <KeyValues rows={[
              ['Product', `${open.productName} · ${open.planName}`],
              ['Provider', open.providerName],
              ['Distributor', open.distributorName],
              ['Premium', money(open.premium)],
              ['Cover', money(open.coverAmount)],
              ['Distributor commission', pct(open.commissionBps)],
              ['Starts', open.startsAt ? dateTime(open.startsAt) : '—'],
              ['Ends', open.endsAt ? date(open.endsAt) : '—'],
              ['Policy ID', <code>{open.id}</code>],
            ]} />
            <KeyValues rows={[
              ['Policyholder', open.holder.name],
              ['Email', open.holder.email],
              ['Phone', open.holder.phone ?? '—'],
              ...assetRows(open.asset),
            ]} />
          </div>
        </Modal>
      ) : null}
      {refunding ? (
        <RefundDialog
          policyId={refunding.id}
          label={`${refunding.number} · ${refunding.holder.name}`}
          amount={refunding.premium}
          onClose={() => setRefunding(null)}
          onDone={() => { setNotice(`Refund recorded for ${refunding.number}.`); setRefunding(null); }}
        />
      ) : null}
    </>
  );
}
