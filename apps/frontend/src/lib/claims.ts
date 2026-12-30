import type { ClaimStatus, SignedUrl } from './types';

export const CLAIM_STATUS_TEXT: Record<ClaimStatus, string> = {
  AWAITING_DOCUMENTS: 'Add documents',
  CHECKING: 'Checking documents',
  WITH_PROVIDER: 'With the insurer',
  APPROVED: 'Approved, awaiting funds',
  FUNDED: 'Approved, payment in progress',
  SETTLED: 'Paid',
  DECLINED: 'Declined',
  WITHDRAWN: 'Withdrawn',
};

export const CLAIM_STATUSES = Object.keys(CLAIM_STATUS_TEXT) as ClaimStatus[];

export const CLAIM_MAX_DOCS = 10;

// Signed file links last 5 minutes. Open a tab straight away (so the click is
// not treated as a pop-up), then point it at the link once it arrives.
export async function openSignedFile(fetchUrl: () => Promise<SignedUrl>): Promise<void> {
  const tab = window.open('', '_blank');
  try {
    const { url } = await fetchUrl();
    if (tab) { tab.opener = null; tab.location.href = url; } else window.location.assign(url);
  } catch (e) {
    tab?.close();
    throw e;
  }
}

export const isOverdue = (slaDueAt: string | null, now: number) => !!slaDueAt && new Date(slaDueAt).getTime() < now;
