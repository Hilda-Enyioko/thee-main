import { useState } from 'react';
import type { EntryQuery } from '../lib/api';
import { dateTime, money } from '../lib/format';
import { ACCOUNT_LABEL, displayEntry, TXN_LABEL } from '../lib/ledger';
import { useAction, useLoad } from '../lib/useLoad';
import type { CursorPage, KeyMode, LedgerAccount, LedgerEntry } from '../lib/types';
import { Banner, Button, Empty, Loading } from './ui';

const PAGE = 25;

// Ledger entries newest first, with an account filter and "Load more".
// Amounts use the balance sign rule, so on a payable a positive number is
// money owed and a negative one is a payout.
export default function LedgerHistory({ fetch, mode, accounts, partyId, party, labels }: {
  fetch: (q: EntryQuery) => Promise<CursorPage<LedgerEntry>>;
  mode: KeyMode;
  accounts?: LedgerAccount[];
  partyId?: string;
  party?: (e: LedgerEntry) => string | null;
  labels?: Partial<Record<LedgerAccount, string>>;
}) {
  const [account, setAccount] = useState<LedgerAccount | ''>('');
  const filterKey = `${mode}|${account}|${partyId ?? ''}`;
  const q: EntryQuery = { mode, account: account || undefined, partyId };
  const first = useLoad(() => fetch({ ...q, limit: PAGE }), [mode, account, partyId ?? '']);
  const [more, setMore] = useState<{ key: string; items: LedgerEntry[]; cursor: string | null } | null>(null);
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
  const label = (a: LedgerAccount) => labels?.[a] ?? ACCOUNT_LABEL[a] ?? a;

  return (
    <>
      {accounts && accounts.length > 1 ? (
        <div className="ui-toolbar">
          <select className="ui-select" value={account} aria-label="Account" onChange={(e) => { setAccount(e.target.value as LedgerAccount | ''); setMore(null); }}>
            <option value="">All accounts</option>
            {accounts.map((a) => <option key={a} value={a}>{label(a)}</option>)}
          </select>
        </div>
      ) : null}
      {first.error || loadMore.error ? <Banner tone="error">{first.error ?? loadMore.error}<Button variant="ghost" className="ui-inline-btn" onClick={first.error ? first.reload : next}>Try again</Button></Banner> : null}
      {first.loading && items.length === 0 ? <Loading /> : items.length === 0 && !first.error ? (
        <Empty title="No transactions yet">Entries appear after the first paid policy.</Empty>
      ) : items.length > 0 ? (
        <>
          <table className="portal-table">
            <thead><tr><th>Date</th><th>What</th><th>Account</th>{party ? <th>Party</th> : null}<th>Policy</th><th className="ui-num">Amount</th></tr></thead>
            <tbody>
              {items.map((e) => (
                <tr key={e.id}>
                  <td>{dateTime(e.createdAt)}</td>
                  <td>{TXN_LABEL[e.type] ?? e.type}<small className="ui-sub">{e.reference}</small></td>
                  <td>{label(e.account)}</td>
                  {party ? <td>{party(e) ?? '—'}</td> : null}
                  <td>{e.policyNumber ? <code>{e.policyNumber}</code> : '—'}</td>
                  <td className="ui-num">{money(displayEntry(e))}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {cursor ? <div className="ui-pager"><span /><Button variant="secondary" busy={loadMore.busy} onClick={next}>Load more</Button></div> : null}
        </>
      ) : null}
    </>
  );
}
