import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import type { PolicyQuery } from '../lib/api';
import { date, money } from '../lib/format';
import { POLICY_STATUS_TEXT, POLICY_STATUSES } from '../lib/policy';
import { useAction, useLoad } from '../lib/useLoad';
import type { CursorPage, KeyMode, Policy, PolicyStatus } from '../lib/types';
import { Banner, Button, Card, Empty, Loading, Pill, Tabs } from './ui';

const PAGE = 20;

// Policies newest first with a status filter, an optional LIVE/SANDBOX toggle
// and "Load more". Used by the distributor, provider and staff screens.
export default function PolicyList({ fetch, showMode, columns, actions, emptyText, forbiddenText }: {
  fetch: (q: PolicyQuery) => Promise<CursorPage<Policy>>;
  showMode?: boolean;
  columns?: { head: string; cell: (p: Policy) => ReactNode }[];
  actions: (p: Policy, replace: (p: Policy) => void) => ReactNode;
  emptyText?: ReactNode;
  forbiddenText?: string;
}) {
  const [status, setStatus] = useState<PolicyStatus | ''>('');
  const [mode, setMode] = useState<KeyMode>('LIVE');
  // Search: 3 to 100 characters, applied 300 ms after typing stops. The
  // cursor resets with the text because "more" is keyed on the filters.
  const [text, setText] = useState('');
  const [search, setSearch] = useState('');
  useEffect(() => {
    const t = window.setTimeout(() => setSearch(text.trim().length >= 3 ? text.trim().slice(0, 100) : ''), 300);
    return () => window.clearTimeout(t);
  }, [text]);
  const filterKey = `${status}|${mode}|${search}`;
  const q = { status: status || undefined, mode, search: search || undefined };
  const first = useLoad(() => fetch({ ...q, limit: PAGE }), [status, mode, search]);
  const [more, setMore] = useState<{ key: string; items: Policy[]; cursor: string | null } | null>(null);
  const extra = more?.key === filterKey ? more : null;
  const items = [...(first.data?.items ?? []), ...(extra?.items ?? [])];
  const cursor = extra ? extra.cursor : first.data?.nextCursor ?? null;
  const loadMore = useAction();

  const next = async () => {
    if (!cursor) return;
    const key = filterKey;
    const page = await loadMore.run(() => fetch({ ...q, cursor, limit: PAGE }));
    if (page) setMore((m) => ({ key, items: [...(m?.key === key ? m.items : []), ...page.items], cursor: page.nextCursor }));
  };

  const replace = (p: Policy) => {
    const swap = (list: Policy[]) => list.map((x) => (x.id === p.id ? p : x));
    first.setData((d) => (d ? { ...d, items: swap(d.items) } : d));
    setMore((m) => (m ? { ...m, items: swap(m.items) } : m));
  };

  const searchUnsupported = !!search && first.status === 400 && /search/i.test(first.error ?? '');
  const error = first.status === 403 && forbiddenText ? forbiddenText
    : searchUnsupported ? 'Search is not available on the server yet. Clear the search box to see your policies.'
    : first.error ?? loadMore.error;

  return (
    <>
      <div className="ui-toolbar">
        {showMode ? (
          <Tabs value={mode} onChange={(m) => { setMode(m); setMore(null); }} options={[{ value: 'LIVE', label: 'Live' }, { value: 'SANDBOX', label: 'Sandbox' }]} />
        ) : null}
        <input
          className="ui-search"
          type="search"
          value={text}
          onChange={(e) => { setText(e.target.value); setMore(null); }}
          placeholder="Search number, name, phone, plate, IMEI…"
          aria-label="Search policies"
          maxLength={100}
        />
        <select className="ui-select" value={status} aria-label="Status" onChange={(e) => { setStatus(e.target.value as PolicyStatus | ''); setMore(null); }}>
          <option value="">All statuses</option>
          {POLICY_STATUSES.map((s) => <option key={s} value={s}>{POLICY_STATUS_TEXT[s]}</option>)}
        </select>
      </div>
      {status === 'ACTIVE' ? <p className="ui-hint">Policies that have only just passed their end date show as Expired but can still appear here.</p> : null}
      <Card>
        {error ? <Banner tone="error">{error}{first.error || loadMore.error ? <Button variant="ghost" className="ui-inline-btn" onClick={first.error ? first.reload : next}>Try again</Button> : null}</Banner> : null}
        {first.loading && items.length === 0 ? <Loading /> : items.length === 0 && !error ? (
          <Empty title={search ? `Nothing matches “${search}”` : status ? `No ${POLICY_STATUS_TEXT[status].toLowerCase()} policies` : 'No policies yet'}>{status || search ? null : emptyText}</Empty>
        ) : items.length > 0 ? (
          <>
            <table className="portal-table">
              <thead><tr><th>Policy</th><th>Holder</th><th>Product</th>{columns?.map((c) => <th key={c.head}>{c.head}</th>)}<th>Premium</th><th>Status</th><th>Sold</th><th /></tr></thead>
              <tbody>
                {items.map((p) => (
                  <tr key={p.id}>
                    <td><code>{p.number}</code>{p.mode === 'SANDBOX' ? <small className="ui-sub">Sandbox</small> : null}</td>
                    <td>{p.holder.name}<small className="ui-sub">{p.holder.email}</small></td>
                    <td>{p.productName}<small className="ui-sub">{p.planName}</small></td>
                    {columns?.map((c) => <td key={c.head}>{c.cell(p)}</td>)}
                    <td>{money(p.premium)}</td>
                    <td><Pill value={p.status} text={POLICY_STATUS_TEXT[p.status]} /></td>
                    <td>{date(p.createdAt)}</td>
                    <td className="ui-row-actions">{actions(p, replace)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {cursor ? <div className="ui-pager"><Button variant="secondary" busy={loadMore.busy} onClick={next}>Load more</Button></div> : null}
          </>
        ) : null}
      </Card>
    </>
  );
}
