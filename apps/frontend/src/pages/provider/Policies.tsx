import { useState } from 'react';
import { providerPolicyApi } from '../../lib/api';
import { date, dateTime, money, pct } from '../../lib/format';
import { assetRows, POLICY_STATUS_TEXT } from '../../lib/policy';
import type { Policy } from '../../lib/types';
import { PageHeader } from '../../components/PortalShell';
import PolicyList from '../../components/PolicyList';
import { Button, KeyValues, Modal, PageIntro, Pill } from '../../components/ui';
import { CertificateButton } from '../distributor/PolicyDetail';

// Policies sold on this provider's products. There is no single-policy
// endpoint for providers, so details come from the list row.
export default function ProviderPolicies() {
  const [open, setOpen] = useState<Policy | null>(null);
  return (
    <>
      <PageHeader eyebrow="Book of business" title="Policies" />
      <PageIntro>Policies distributors have sold on your products, newest first. Sandbox shows test sales.</PageIntro>
      <PolicyList
        fetch={providerPolicyApi.policies}
        showMode
        columns={[{ head: 'Distributor', cell: (p) => p.distributorName }]}
        actions={(p) => <Button variant="secondary" onClick={() => setOpen(p)}>Details</Button>}
      />
      {open ? (
        <Modal wide title={open.number} onClose={() => setOpen(null)} footer={<Button variant="secondary" onClick={() => setOpen(null)}>Close</Button>}>
          <p><Pill value={open.status} text={POLICY_STATUS_TEXT[open.status]} />{open.mode === 'SANDBOX' ? ' Sandbox' : ''}</p>
          <div className="dashboard-grid two-col">
            <KeyValues rows={[
              ['Product', `${open.productName} · ${open.planName}`],
              ['Distributor', open.distributorName],
              ['Premium', money(open.premium)],
              ['Cover', money(open.coverAmount)],
              ['Distributor commission', pct(open.commissionBps)],
              ['Starts', open.startsAt ? dateTime(open.startsAt) : '—'],
              ['Ends', open.endsAt ? date(open.endsAt) : '—'],
              ['Sold', dateTime(open.createdAt)],
            ]} />
            <KeyValues rows={[
              ['Policyholder', open.holder.name],
              ['Email', open.holder.email],
              ['Phone', open.holder.phone ?? '—'],
              ...assetRows(open.asset),
            ]} />
          </div>
          {open.status === 'ACTIVE' ? <CertificateButton policy={open} fetcher={providerPolicyApi.certificate} /> : null}
        </Modal>
      ) : null}
    </>
  );
}
