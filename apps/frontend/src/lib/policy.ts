import type { PolicyAsset, PolicyStatus } from './types';

export const POLICY_STATUS_TEXT: Record<PolicyStatus, string> = {
  PENDING_PAYMENT: 'Waiting for payment',
  ISSUING: 'Issuing',
  ACTIVE: 'Active',
  ISSUE_FAILED: 'Issue failed',
  CANCELLED: 'Cancelled',
  EXPIRED: 'Expired',
};

export const POLICY_STATUSES = Object.keys(POLICY_STATUS_TEXT) as PolicyStatus[];

// Statuses that will not change by themselves, so polling can stop.
export const isSettled = (s: PolicyStatus) => s === 'ACTIVE' || s === 'ISSUE_FAILED' || s === 'CANCELLED' || s === 'EXPIRED';

export const assetRows = (a: PolicyAsset): [string, string][] => [
  ['Make', a.make],
  ['Model', a.model],
  ...(a.chassisNumber ? [['Chassis number (VIN)', a.chassisNumber] as [string, string]] : []),
  ...(a.registrationNumber ? [['Registration number', a.registrationNumber] as [string, string]] : []),
  ...(a.imei ? [['IMEI', a.imei] as [string, string]] : []),
  ...(a.serialNumber ? [['Serial number', a.serialNumber] as [string, string]] : []),
];

// The same check the server runs (Luhn), so a typo is caught before submitting.
export function validImei(imei: string): boolean {
  if (!/^\d{15}$/.test(imei)) return false;
  const sum = [...imei].reduce((acc, ch, i) => {
    const d = Number(ch) * (i % 2 === 0 ? 1 : 2);
    return acc + (d > 9 ? d - 9 : d);
  }, 0);
  return sum % 10 === 0;
}

export const CHASSIS_RE = /^[A-HJ-NPR-Z0-9]{17}$/i;
export const REG_RE = /^[A-Za-z0-9 -]{5,15}$/;
export const SERIAL_RE = /^[A-Za-z0-9-]{5,40}$/;
