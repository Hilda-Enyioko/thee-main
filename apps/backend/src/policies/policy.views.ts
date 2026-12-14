import type { Policy } from '../generated/prisma/client';

export const effectiveStatus = (p: Policy) =>
  p.status === 'ACTIVE' && p.endsAt && p.endsAt < new Date()
    ? 'EXPIRED'
    : p.status;

export const toPolicyView = (p: Policy) => ({
  id: p.id,
  number: p.number,
  mode: p.mode,
  status: effectiveStatus(p),
  productType: p.productType,
  productName: p.productName,
  planName: p.planName,
  providerName: p.providerName,
  distributorName: p.distributorName,
  holder: { name: p.holderName, email: p.holderEmail, phone: p.holderPhone },
  asset: p.asset,
  premium: p.premium.toFixed(2),
  coverAmount: p.coverAmount.toFixed(2),
  commissionBps: p.commissionBps,
  durationMonths: p.durationMonths,
  startsAt: p.startsAt,
  endsAt: p.endsAt,
  createdAt: p.createdAt,
});
export type PolicyView = ReturnType<typeof toPolicyView>;
