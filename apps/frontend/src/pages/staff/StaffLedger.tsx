import { useState } from 'react';
import { useSession } from '../../context/SessionContext';
import { ledgerHistoryApi, staffApi } from '../../lib/api';
import { errorText, statusOf } from '../../lib/http';
import { money, toMoney } from '../../lib/format';
import { displayBalance, isZero } from '../../lib/ledger';
import { useAction, useLoad } from '../../lib/useLoad';
import type { KeyMode, LedgerAccount, LedgerEntry, LedgerRow } from '../../lib/types';
import { PageHeader } from '../../components/PortalShell';
import LedgerTable from '../../components/LedgerTable';
import LedgerHistory from '../../components/LedgerHistory';
import { Async, Banner, Button, Card, Field, Modal, PageIntro, Tabs } from '../../components/ui';

const ALL_ACCOUNTS: LedgerAccount[] = ['PROVIDER_PAYABLE', 'DISTRIBUTOR_PAYABLE', 'PLATFORM_REVENUE', 'CLAIMS_HELD', 'SUSPENSE', 'CASH', 'PROCESSOR_FEES'];

export default function StaffLedger() {
  const { viewer } = useSession();
  const superAdmin = viewer?.role === 'SUPER_ADMIN';
  const [mode, setMode] = useState<KeyMode>('LIVE');
  const ledger = useLoad(() => staffApi.ledger(mode), [mode]);
  const [settling, setSettling] = useState<LedgerRow | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const rows = ledger.data ?? [];
  const payable = rows.filter((r) => (r.account === 'PROVIDER_PAYABLE' || r.account === 'DISTRIBUTOR_PAYABLE') && r.partyId && !isZero(r.balance));

  const party = (r: LedgerRow) => {
    if (!r.partyId) return null;
    if (r.account === 'SUSPENSE') return `Policy ${r.partyName ?? `${r.partyId.slice(0, 8)}…`}`;
    return r.partyName ?? `${r.partyId.slice(0, 8)}…`;
  };

  // Entries carry only a party id; names come from the balance rows.
  const names = new Map(rows.filter((r) => r.partyId && r.partyName).map((r) => [r.partyId!, r.partyName!]));
  const entryParty = (e: LedgerEntry) => (e.partyId ? names.get(e.partyId) ?? `${e.partyId.slice(0, 8)}…` : null);

  return (
    <>
      <PageHeader eyebrow="Staff console" title="Ledger" />
      <PageIntro>Balances by account and party. Payables show what is owed. Claim money held is what insurers have sent for approved claims and not yet paid out.</PageIntro>
      {notice ? <Banner tone="ok">{notice}</Banner> : null}
      <div className="ui-toolbar">
        <Tabs value={mode} onChange={(m) => { setMode(m); setNotice(null); }} options={[{ value: 'LIVE', label: 'Live' }, { value: 'SANDBOX', label: 'Sandbox' }]} />
      </div>
      <Card>
        <Async loading={ledger.loading && !ledger.data} error={ledger.status === 403 ? 'Only Admins and Super Admins can view the ledger.' : ledger.error} onRetry={ledger.reload}>
          <LedgerTable rows={rows} party={party} />
        </Async>
      </Card>
      <Card title="History">
        <LedgerHistory fetch={ledgerHistoryApi.staff} mode={mode} accounts={ALL_ACCOUNTS} party={entryParty} />
      </Card>
      {superAdmin ? (
        <Card title="Record a settlement">
          <p className="ui-hint">Pay by bank transfer first, then record it here.</p>
          {payable.length === 0 ? <p>Nothing is owed right now.</p> : (
            <table className="portal-table">
              <thead><tr><th>Party</th><th>Account</th><th className="ui-num">Owed</th><th /></tr></thead>
              <tbody>
                {payable.map((r) => (
                  <tr key={`${r.account}:${r.partyId}`}>
                    <td>{party(r)}</td>
                    <td>{r.account === 'PROVIDER_PAYABLE' ? 'Provider' : 'Distributor commission'}</td>
                    <td className="ui-num">{money(displayBalance(r))}</td>
                    <td className="ui-row-actions"><Button variant="secondary" onClick={() => { setNotice(null); setSettling(r); }}>Record payout</Button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
      ) : null}
      {settling ? (
        <SettleDialog
          row={settling}
          mode={mode}
          name={party(settling) ?? ''}
          onClose={() => setSettling(null)}
          onDone={(amount) => { setNotice(`Payout of ${money(amount)} to ${party(settling)} recorded.`); setSettling(null); ledger.reload(); }}
        />
      ) : null}
    </>
  );
}

function SettleDialog({ row, mode, name, onClose, onDone }:
  { row: LedgerRow; mode: KeyMode; name: string; onClose: () => void; onDone: (amount: string) => void }) {
  const owed = displayBalance(row);
  const [amount, setAmount] = useState(owed);
  const [reference, setReference] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const action = useAction();

  const submit = async () => {
    setProblem(null);
    const value = toMoney(amount);
    if (!value || isZero(value)) { setProblem('Enter the amount paid.'); return; }
    const ref = reference.trim();
    if (ref.length < 4 || ref.length > 100) { setProblem('Enter the bank transfer reference (4 to 100 characters).'); return; }
    const ok = await action.run(async () => {
      try {
        await staffApi.recordSettlement({
          mode,
          partyType: row.account === 'PROVIDER_PAYABLE' ? 'provider' : 'distributor',
          partyId: row.partyId!,
          amount: value,
          reference: ref,
        });
        return true;
      } catch (e) {
        if (statusOf(e) === 409) { setProblem(errorText(e)); return undefined; }
        throw e;
      }
    });
    if (ok) onDone(value);
  };

  return (
    <Modal title="Record a payout" onClose={onClose} footer={<>
      <Button variant="secondary" onClick={onClose}>Cancel</Button>
      <Button busy={action.busy} onClick={submit}>Record payout</Button>
    </>}>
      <Banner tone="warn">Make the bank transfer first. This only records it.</Banner>
      {problem || action.error ? <Banner tone="error">{problem ?? action.error}</Banner> : null}
      <p>{name} · owed {money(owed)} ({mode === 'LIVE' ? 'live' : 'sandbox'})</p>
      <div className="portal-form-grid">
        <Field label="Amount paid (₦)"><input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>
        <Field label="Bank transfer reference"><input value={reference} maxLength={100} onChange={(e) => setReference(e.target.value)} placeholder="BANK-REF-001" /></Field>
      </div>
    </Modal>
  );
}
