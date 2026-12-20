import type { ReactNode } from 'react';
import { date, dateTime, money, pct } from '../lib/format';
import { assetRows, POLICY_STATUS_TEXT } from '../lib/policy';
import { useLoad } from '../lib/useLoad';
import type { Policy } from '../lib/types';
import { Async, Button, KeyValues, Modal, Pill } from './ui';

// One policy, fetched fresh so the status is current. A list row, when there
// is one, shows straight away while the fresh copy loads.
export default function PolicyDetailsModal({ id, initial, fetcher, showProvider, footer, children, onClose }: {
  id: string;
  initial?: Policy;
  fetcher: (id: string) => Promise<Policy>;
  showProvider?: boolean;
  footer?: (p: Policy) => ReactNode;
  children?: (p: Policy) => ReactNode;
  onClose: () => void;
}) {
  const fresh = useLoad(() => fetcher(id), [id]);
  const p = fresh.data ?? initial ?? null;
  return (
    <Modal wide title={p?.number ?? 'Policy'} onClose={onClose} footer={<>
      {p && footer ? footer(p) : null}
      <Button variant="secondary" onClick={onClose}>Close</Button>
    </>}>
      <Async loading={fresh.loading && !p} error={p ? null : fresh.status === 404 ? 'This policy could not be found.' : fresh.error} onRetry={fresh.reload}>
        {p ? (
          <>
            <p><Pill value={p.status} text={POLICY_STATUS_TEXT[p.status]} />{p.mode === 'SANDBOX' ? ' Sandbox' : ''}</p>
            <div className="dashboard-grid two-col">
              <KeyValues rows={[
                ['Product', `${p.productName} · ${p.planName}`],
                ...(showProvider ? [['Provider', p.providerName] as [string, string]] : []),
                ['Distributor', p.distributorName],
                ['Premium', money(p.premium)],
                ['Cover', money(p.coverAmount)],
                ['Distributor commission', pct(p.commissionBps)],
                ['Starts', p.startsAt ? dateTime(p.startsAt) : '—'],
                ['Ends', p.endsAt ? date(p.endsAt) : '—'],
                ['Sold', dateTime(p.createdAt)],
                ['Policy ID', <code>{p.id}</code>],
              ]} />
              <KeyValues rows={[
                ['Policyholder', p.holder.name],
                ['Email', p.holder.email],
                ['Phone', p.holder.phone ?? '—'],
                ...assetRows(p.asset),
              ]} />
            </div>
            {children ? children(p) : null}
          </>
        ) : null}
      </Async>
    </Modal>
  );
}
