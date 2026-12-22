import type { Claim, ClaimDocument } from '../generated/prisma/client';

type Payout = { bankName: string; accountNumber: string; accountName: string };

export const hideReview = <T extends object>(v: T) => ({
  ...v,
  aiFindings: undefined,
  needsReview: undefined,
});

export const toClaimView = (
  c: Claim & { documents?: ClaimDocument[] },
  fullAccount = false,
) => {
  const payout = c.payout as Payout | null;
  return {
    id: c.id,
    number: c.number,
    policyId: c.policyId,
    mode: c.mode,
    channel: c.channel,
    status: c.status,
    incidentAt: c.incidentAt,
    description: c.description,
    checklist: c.checklist,
    documents: c.documents?.map((d) => ({
      id: d.id,
      item: d.item,
      format: d.format,
    })),
    payout: payout && {
      ...payout,
      accountNumber: fullAccount
        ? payout.accountNumber
        : `******${payout.accountNumber.slice(-4)}`,
    },
    repairEstimate: c.repairEstimate?.toFixed(2) ?? null,
    repairShop: c.repairShop,
    needsReview: c.aiVerdict !== null && c.aiVerdict !== 'CONSISTENT',
    aiFindings: c.aiFindings,
    slaDueAt: c.slaDueAt,
    escalated: c.escalatedAt !== null,
    approvedAmount: c.approvedAmount?.toFixed(2) ?? null,
    decisionNote: c.decisionNote,
    hasReceipt: c.receiptId !== null,
    settlementRef: c.settlementRef,
    settledAt: c.settledAt,
    createdAt: c.createdAt,
  };
};
