import type { LedgerAccount, LedgerRow } from './types';

// Ledger balances are signed. Liability-style accounts are shown with the sign
// flipped so "owed to you" reads positive; CASH and PROCESSOR_FEES as stored.
const FLIP: Record<LedgerAccount, boolean> = {
  PROVIDER_PAYABLE: true,
  DISTRIBUTOR_PAYABLE: true,
  PLATFORM_REVENUE: true,
  SUSPENSE: true,
  CASH: false,
  PROCESSOR_FEES: false,
};

export const ACCOUNT_LABEL: Record<LedgerAccount, string> = {
  PROVIDER_PAYABLE: 'Owed to provider',
  DISTRIBUTOR_PAYABLE: 'Commission due to distributor',
  PLATFORM_REVENUE: 'TheeInsurance fee',
  SUSPENSE: 'Received, not yet allocated',
  CASH: 'Cash held',
  PROCESSOR_FEES: 'Payment processor fees',
};

// Display value as a 2-decimal string. String maths only on the sign, so no
// float rounding touches the amount.
export function displayBalance(row: LedgerRow): string {
  const b = row.balance.trim();
  if (!FLIP[row.account]) return b;
  if (/^-?0+(\.0+)?$/.test(b)) return '0.00';
  return b.startsWith('-') ? b.slice(1) : `-${b}`;
}

export const isZero = (v: string) => /^-?0+(\.0+)?$/.test(v.trim());

// SUSPENSE rows with nothing in them are noise.
export const visibleRows = (rows: LedgerRow[]) => rows.filter((r) => !(r.account === 'SUSPENSE' && isZero(r.balance)));
