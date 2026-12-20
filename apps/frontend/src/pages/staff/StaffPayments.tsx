import { useState } from 'react';
import { useSession } from '../../context/SessionContext';
import { staffApi } from '../../lib/api';
import { dateTime, money } from '../../lib/format';
import { useAction, useLoad } from '../../lib/useLoad';
import type { PaymentStatus, StaffPayment } from '../../lib/types';
import { PageHeader } from '../../components/PortalShell';
import { Async, Banner, Button, Card, Empty, PageIntro, Pill, Tabs } from '../../components/ui';
import PolicyDetailsModal from '../../components/PolicyDetailsModal';
import RefundDialog from './RefundDialog';

const PAGE = 20;
const STATUSES: { value: PaymentStatus; label: string }[] = [
  { value: 'REVIEW', label: 'In review' },
  { value: 'PENDING', label: 'Pending' },
  { value: 'SUCCEEDED', label: 'Succeeded' },
  { value: 'EXPIRED', label: 'Expired' },
  { value: 'REFUNDED', label: 'Refunded' },
];

export default function StaffPayments() {
  const { viewer } = useSession();
  const superAdmin = viewer?.role === 'SUPER_ADMIN';
  const [status, setStatus] = useState<PaymentStatus>('REVIEW');
  const first = useLoad(() => staffApi.payments({ status }), [status]);
  // Next pages: the cursor is the last item's id; a short page means the end.
  const [more, setMore] = useState<{ key: PaymentStatus; items: StaffPayment[]; done: boolean } | null>(null);
  const extra = more?.key === status ? more : null;
  const items = [...(first.data ?? []), ...(extra?.items ?? [])];
  const done = extra ? extra.done : (first.data?.length ?? 0) < PAGE;
  const loadMore = useAction();
  const [refunding, setRefunding] = useState<StaffPayment | null>(null);
  const [viewing, setViewing] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const next = async () => {
    const last = items.at(-1);
    if (!last) return;
    const key = status;
    const page = await loadMore.run(() => staffApi.payments({ status: key, cursor: last.id }));
    if (page) setMore((m) => ({ key, items: [...(m?.key === key ? m.items : []), ...page], done: page.length < PAGE }));
  };

  return (
    <>
      <PageHeader eyebrow="Staff console" title="Payments" />
      <PageIntro>
        Payments in review arrived with the wrong amount or after the policy changed; the policy stays pending until someone acts.
        The amount shown is what was expected, not what arrived. Check the charge in the Bachs dashboard.
      </PageIntro>
      {notice ? <Banner tone="ok">{notice}</Banner> : null}
      <div className="ui-toolbar">
        <Tabs value={status} onChange={(s) => { setStatus(s); setMore(null); setNotice(null); }} options={STATUSES} />
      </div>
      <Card>
        <Async loading={first.loading && !first.data} error={first.status === 403 ? 'Only Admins and Super Admins can view payments.' : first.error} onRetry={first.reload}>
          {items.length === 0 ? <Empty title={status === 'REVIEW' ? 'Nothing waiting for review' : 'No payments with this status'} /> : (
            <>
              <table className="portal-table">
                <thead><tr><th>Payment</th><th>Policy</th><th className="ui-num">Expected amount</th><th>Charge</th><th>Paid</th><th>Status</th><th /></tr></thead>
                <tbody>
                  {items.map((p) => (
                    <tr key={p.id}>
                      <td><code>{p.id.slice(0, 8)}…</code></td>
                      <td><code>{p.policyNumber}</code><small className="ui-sub">{p.holderName}</small></td>
                      <td className="ui-num">{money(p.amount)}</td>
                      <td>{p.chargeId ? <code>{p.chargeId}</code> : '—'}</td>
                      <td>{dateTime(p.paidAt)}</td>
                      <td><Pill value={p.status} /></td>
                      <td className="ui-row-actions">
                        <Button variant="secondary" onClick={() => setViewing(p.policyId)}>Policy</Button>
                        {superAdmin && (p.status === 'REVIEW' || p.status === 'SUCCEEDED')
                          ? <Button variant="danger" onClick={() => { setNotice(null); setRefunding(p); }}>Record refund</Button> : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {loadMore.error ? <Banner tone="error">{loadMore.error}</Banner> : null}
              {!done ? <div className="ui-pager"><Button variant="secondary" busy={loadMore.busy} onClick={next}>Load more</Button></div> : null}
            </>
          )}
        </Async>
      </Card>
      {refunding ? (
        <RefundDialog
          policyId={refunding.policyId}
          label={`${refunding.policyNumber} · ${refunding.holderName}`}
          amount={refunding.amount}
          onClose={() => setRefunding(null)}
          onDone={() => { setRefunding(null); setNotice(`Refund recorded for ${refunding.policyNumber}.`); setMore(null); first.reload(); }}
        />
      ) : null}
      {viewing ? <PolicyDetailsModal id={viewing} fetcher={staffApi.policy} showProvider onClose={() => setViewing(null)} /> : null}
    </>
  );
}
