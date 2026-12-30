import { useState } from 'react';
import { useOrgKind } from '../../context/SessionContext';
import { distributorApi, ledgerHistoryApi, providerPolicyApi } from '../../lib/api';
import { useLoad } from '../../lib/useLoad';
import type { KeyMode } from '../../lib/types';
import { PageHeader } from '../../components/PortalShell';
import LedgerTable from '../../components/LedgerTable';
import LedgerHistory from '../../components/LedgerHistory';
import { Async, Card, PageIntro, Tabs } from '../../components/ui';

// What TheeInsurance holds for this organisation. Admins only.
export default function Balance() {
  const kind = useOrgKind();
  const [mode, setMode] = useState<KeyMode>('LIVE');
  const ledger = useLoad(() => (kind === 'provider' ? providerPolicyApi.ledger(mode) : distributorApi.ledger(mode)), [kind, mode]);
  const provider = kind === 'provider';
  const labels = provider ? { PROVIDER_PAYABLE: 'Owed to you' } : { DISTRIBUTOR_PAYABLE: 'Commission due' };

  return (
    <>
      <PageHeader eyebrow="Money" title="Balance" />
      <PageIntro>
        {provider
          ? 'Premiums collected for your policies, less distributor commission and fees, that TheeInsurance owes you. Payouts are made by bank transfer and recorded here.'
          : 'Commission earned on paid policies that TheeInsurance owes you. Payouts are made by bank transfer and recorded here.'}
      </PageIntro>
      <div className="ui-toolbar">
        <Tabs value={mode} onChange={setMode} options={[{ value: 'LIVE', label: 'Live' }, { value: 'SANDBOX', label: 'Sandbox' }]} />
      </div>
      <Card>
        <Async loading={ledger.loading && !ledger.data} error={ledger.status === 403 ? 'Only admins can see the balance.' : ledger.error} onRetry={ledger.reload}>
          <LedgerTable rows={ledger.data ?? []} labels={labels} />
        </Async>
      </Card>
      <Card title="History">
        <p className="ui-hint">Every movement, newest first. Positive amounts are owed to you; negative ones are payouts to your bank account.</p>
        <LedgerHistory fetch={provider ? ledgerHistoryApi.provider : ledgerHistoryApi.distributor} mode={mode} labels={labels} />
      </Card>
    </>
  );
}
