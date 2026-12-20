import { useState } from 'react';
import { providerPolicyApi } from '../../lib/api';
import type { Policy } from '../../lib/types';
import { PageHeader } from '../../components/PortalShell';
import PolicyList from '../../components/PolicyList';
import PolicyDetailsModal from '../../components/PolicyDetailsModal';
import { Button, PageIntro } from '../../components/ui';
import { CertificateButton } from '../distributor/PolicyDetail';

// Policies sold on this provider's products. Details load the policy fresh.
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
        <PolicyDetailsModal id={open.id} initial={open} fetcher={providerPolicyApi.policy} onClose={() => setOpen(null)}>
          {(p) => (p.status === 'ACTIVE' ? <CertificateButton policy={p} fetcher={providerPolicyApi.certificate} /> : null)}
        </PolicyDetailsModal>
      ) : null}
    </>
  );
}
