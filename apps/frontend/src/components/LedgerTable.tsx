import { ACCOUNT_LABEL, displayBalance, visibleRows } from '../lib/ledger';
import { money } from '../lib/format';
import type { LedgerAccount, LedgerRow } from '../lib/types';
import { Empty } from './ui';

// Balances only; there is no transaction history yet.
export default function LedgerTable({ rows, labels, party }: {
  rows: LedgerRow[];
  labels?: Partial<Record<LedgerAccount, string>>;
  party?: (row: LedgerRow) => string | null;
}) {
  const shown = visibleRows(rows);
  if (shown.length === 0) return <Empty title="Nothing recorded yet">Balances appear after the first paid policy.</Empty>;
  return (
    <table className="portal-table">
      <thead><tr><th>Account</th>{party ? <th>Party</th> : null}<th className="ui-num">Balance</th></tr></thead>
      <tbody>
        {shown.map((r) => (
          <tr key={`${r.account}:${r.partyId ?? ''}`}>
            <td>{labels?.[r.account] ?? ACCOUNT_LABEL[r.account] ?? r.account}</td>
            {party ? <td>{party(r) ?? '—'}</td> : null}
            <td className="ui-num">{money(displayBalance(r))}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
