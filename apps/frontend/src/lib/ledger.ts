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
  CLAIMS_HELD: true,
};

export const ACCOUNT_LABEL: Record<LedgerAccount, string> = {
  PROVIDER_PAYABLE: 'Owed to provider',
  DISTRIBUTOR_PAYABLE: 'Commission due to distributor',
  PLATFORM_REVENUE: 'TheeInsurance fee',
  SUSPENSE: 'Received, not yet allocated',
  CASH: 'Cash held',
  PROCESSOR_FEES: 'Payment processor fees',
  CLAIMS_HELD: 'Claim money held',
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

// One history entry for display: same sign rule as balances, so on a payable
// a negative stored amount (more owed) shows positive.
export function displayEntry(e: { account: LedgerAccount; amount: string }): string {
  return displayBalance({ account: e.account, partyId: null, balance: e.amount });
}

export const TXN_LABEL: Record<string, string> = {
  PREMIUM_RECEIVED: 'Premium received',
  PREMIUM_ALLOCATED: 'Premium allocated',
  SETTLEMENT: 'Payout',
  REFUND: 'Refund',
  CLAIM_FUNDED: 'Claim money received',
  CLAIM_PAID: 'Claim paid',
};
