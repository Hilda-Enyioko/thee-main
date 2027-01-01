import type { Prisma } from '../generated/prisma/client';

export const ownPolicies = (customerId: string): Prisma.PolicyWhereInput => ({
  mode: 'LIVE',
  quote: { customerDistributor: { customerId } },
  // hides unpaid and abandoned sales
  OR: [
    { startsAt: { not: null } },
    { status: { in: ['ISSUING', 'ISSUE_FAILED'] } },
  ],
});

export const ownClaims = (customerId: string): Prisma.ClaimWhereInput => ({
  mode: 'LIVE',
  policy: { quote: { customerDistributor: { customerId } } },
});
