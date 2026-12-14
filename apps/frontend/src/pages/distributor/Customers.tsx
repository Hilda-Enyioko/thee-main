import { useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { distributorApi } from '../../lib/api';
import { useAction, useLoad } from '../../lib/useLoad';
import { date, dateTime } from '../../lib/format';
import type { Customer } from '../../lib/types';
import { PageHeader } from '../../components/PortalShell';
import { Banner, Button, Card, Empty, Loading, PageIntro } from '../../components/ui';
import CustomerForm from './CustomerForm';

const PAGE = 20;

export default function Customers() {
  const [search, setSearch] = useState('');   // the input
  const [applied, setApplied] = useState(''); // the email the list is filtered by
  const first = useLoad(() => distributorApi.customers({ email: applied || undefined, limit: PAGE }), [applied]);
  // Pages after the first, kept only while the same filter is applied.
  const [more, setMore] = useState<{ key: string; items: Customer[]; cursor: string | null } | null>(null);
  const extra = more?.key === applied ? more : null;
  const items = [...(first.data?.items ?? []), ...(extra?.items ?? [])];
  const cursor = extra ? extra.cursor : first.data?.nextCursor ?? null;
  const loadMore = useAction();
  const [editing, setEditing] = useState<Customer | 'new' | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const apply = (email: string) => { setApplied(email); setMore(null); if (email === applied) first.reload(); };

  const submitSearch = (e: FormEvent) => {
    e.preventDefault();
    apply(search.trim().toLowerCase());
  };

  const next = async () => {
    if (!cursor) return;
    const key = applied;
    const page = await loadMore.run(() => distributorApi.customers({ email: key || undefined, cursor, limit: PAGE }));
    if (page) setMore((m) => ({ key, items: [...(m?.key === key ? m.items : []), ...page.items], cursor: page.nextCursor }));
  };

  const saved = (c: Customer) => {
    const isNew = !items.some((x) => x.id === c.id);
    const swap = (list: Customer[]) => list.map((x) => (x.id === c.id ? c : x));
    if (isNew) first.setData((d) => (d ? { ...d, items: [c, ...d.items] } : { items: [c], nextCursor: null }));
    else {
      first.setData((d) => (d ? { ...d, items: swap(d.items) } : d));
      setMore((m) => (m ? { ...m, items: swap(m.items) } : m));
    }
    setEditing(null);
    setNotice(isNew ? `${c.fullName} added.` : `${c.fullName} updated.`);
  };

  const error = first.error ?? loadMore.error;
  const retry = first.error ? first.reload : next;

  return (
    <>
      <PageHeader eyebrow="Selling" title="Customers" actions={<Button onClick={() => setEditing('new')}>Add customer</Button>} />
      <PageIntro>
        People you sell to. Customers belong to your organisation only. Saving with an email you already have updates that customer.
      </PageIntro>
      {notice ? <Banner tone="ok">{notice}</Banner> : null}

      <form className="ui-toolbar" onSubmit={submitSearch}>
        <input className="ui-search" type="search" placeholder="Find by exact email" value={search}
          onChange={(e) => setSearch(e.target.value)} aria-label="Customer email" />
        <Button type="submit" variant="secondary">Search</Button>
        {applied ? <Button variant="ghost" onClick={() => { setSearch(''); apply(''); }}>Show all</Button> : null}
      </form>

      <Card>
        {error ? (
          <Banner tone="error">{error}<Button variant="ghost" className="ui-inline-btn" onClick={retry}>Try again</Button></Banner>
        ) : null}
        {first.loading && items.length === 0 ? <Loading /> : items.length === 0 && !error ? (
          applied ? (
            <Empty title={`No customer with the email ${applied}`}>
              <Button onClick={() => setEditing('new')}>Add this customer</Button>
            </Empty>
          ) : <Empty title="No customers yet">Add a customer to start quoting.</Empty>
        ) : items.length > 0 ? (
          <>
            <table className="portal-table">
              <thead><tr><th>Name</th><th>Email</th><th>Phone</th><th>Your reference</th><th>Consent</th><th>Added</th><th /></tr></thead>
              <tbody>
                {items.map((c) => (
                  <tr key={c.id}>
                    <td><strong>{c.fullName}</strong></td>
                    <td>{c.email}</td>
                    <td>{c.phone ?? '—'}</td>
                    <td>{c.externalId ?? '—'}</td>
                    <td>{c.consentRecordedAt ? dateTime(c.consentRecordedAt) : '—'}</td>
                    <td>{date(c.createdAt)}</td>
                    <td className="ui-row-actions">
                      <Button variant="ghost" onClick={() => setEditing(c)}>Edit</Button>
                      <Link className="portal-button secondary" to={`/distributor/sell?customer=${c.id}`}>New quote</Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {cursor ? (
              <div className="ui-pager">
                <Button variant="secondary" busy={loadMore.busy} onClick={next}>Load more</Button>
              </div>
            ) : null}
          </>
        ) : null}
      </Card>

      {editing ? (
        <CustomerForm
          existing={editing === 'new' ? undefined : editing}
          initialEmail={editing === 'new' ? applied : undefined}
          onClose={() => setEditing(null)}
          onSaved={saved}
        />
      ) : null}
    </>
  );
}
