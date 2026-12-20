import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { distributorApi } from '../../lib/api';
import { dateTime, label, money, pct } from '../../lib/format';
import { useLoad } from '../../lib/useLoad';
import { PageHeader } from '../../components/PortalShell';
import { Async, Banner, Card, KeyValues } from '../../components/ui';
import SellPolicy from './SellPolicy';

// One quote, addressed by id so a refresh still works (there is no quote list).
export default function QuoteView() {
  const { id = '' } = useParams();
  const quote = useLoad(() => distributorApi.quote(id), [id]);
  const q = quote.data;
  // Names for display only; the quote stands on its own if these fail.
  const customer = useLoad(() => (q ? distributorApi.customer(q.customerId) : Promise.resolve(null)), [q?.customerId ?? '']);
  const product = useLoad(() => (q ? distributorApi.sellableProduct(q.productId) : Promise.resolve(null)), [q?.productId ?? '']);
  const plan = product.data?.plans.find((x) => x.id === q?.planId);

  // The server's flag covers load time; a timer flips the page if the quote
  // expires while it is open.
  const [lapsedId, setLapsedId] = useState<string | null>(null);
  const validUntil = q?.validUntil;
  useEffect(() => {
    if (!validUntil) return;
    const ms = Math.min(new Date(validUntil).getTime() - Date.now(), 2 ** 31 - 1);
    const t = window.setTimeout(() => setLapsedId(id), Math.max(ms, 0));
    return () => window.clearTimeout(t);
  }, [validUntil, id]);
  const expired = !!q && (q.expired || lapsedId === id);
  const again = q ? `/distributor/sell?product=${q.productId}&plan=${q.planId}&customer=${q.customerId}` : '/distributor/sell';

  return (
    <>
      <p className="ui-crumbs"><Link to="/distributor/sell">New quote</Link> / Quote</p>
      <PageHeader eyebrow="Quote" title={product.data ? product.data.name : 'Quote'} actions={
        q ? <Link className={`portal-button ${expired ? '' : 'secondary'}`} to={again}>{expired ? 'Get a new quote' : 'Quote again'}</Link> : null
      } />
      <Async loading={quote.loading && !q} error={quote.status === 404 ? 'This quote could not be found.' : quote.error} onRetry={quote.reload}>
        {q ? (
          <>
            {expired ? (
              <Banner tone="warn">This quote expired on {dateTime(q.validUntil)}. Get a new quote to continue.</Banner>
            ) : (
              <Banner tone="info">Valid until {dateTime(q.validUntil)}. One quote makes one policy.</Banner>
            )}
            <div className="dashboard-grid two-col">
              <Card>
                <div className="quote-result">
                  <span>Premium</span>
                  <strong>{money(q.premium)}</strong>
                  <KeyValues rows={[
                    ['Cover', money(q.coverAmount)],
                    ['Cover length', `${q.durationMonths} months`],
                    ['Distributor commission', pct(q.commissionBps)],
                    ['Currency', q.currency],
                  ]} />
                </div>
              </Card>
              <Card title="Details">
                <KeyValues rows={[
                  ['Customer', customer.data ? `${customer.data.fullName} · ${customer.data.email}` : customer.loading ? '…' : '—'],
                  ['Product', product.data?.name ?? (product.loading ? '…' : '—')],
                  ['Plan', plan?.name ?? (product.loading ? '…' : '—')],
                  ...(q.deviceCategory ? [['Device', label(q.deviceCategory)] as [string, string]] : []),
                  ...(q.vehicleCategory ? [['Vehicle', label(q.vehicleCategory)] as [string, string]] : []),
                  ['Quoted', dateTime(q.createdAt)],
                  ['Valid until', dateTime(q.validUntil)],
                  ['Quote ID', <code>{q.id}</code>],
                ]} />
              </Card>
            </div>
            {!expired && product.data ? <SellPolicy quote={q} type={product.data.type} customerName={customer.data?.fullName} /> : null}
          </>
        ) : null}
      </Async>
    </>
  );
}
