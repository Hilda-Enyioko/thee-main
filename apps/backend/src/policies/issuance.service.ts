import { ConflictException, Injectable } from '@nestjs/common';
import { AdapterRegistry } from '../adapters/adapter.registry';
import { AuditService } from '../audit/audit.service';
import { Prisma } from '../generated/prisma/client';
import { LedgerService } from '../ledger/ledger.service';
import { PartnerWebhooksService } from '../partner-webhooks/partner-webhooks.service';
import { PrismaService } from '../prisma/prisma.service';
import { IssuanceQueue } from './issuance.queue';

const D = Prisma.Decimal;
const share = (amount: Prisma.Decimal, bps: number) =>
  amount.mul(bps).div(10_000).toDecimalPlaces(2, D.ROUND_DOWN);

/** Clamps to month end: 31 Jan + 1 month = 28/29 Feb. */
function addMonths(from: Date, months: number): Date {
  const d = new Date(from);
  d.setUTCMonth(d.getUTCMonth() + months);
  if (d.getUTCDate() !== from.getUTCDate()) d.setUTCDate(0);
  return d;
}

@Injectable()
export class IssuanceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly adapters: AdapterRegistry,
    private readonly ledger: LedgerService,
    private readonly webhooks: PartnerWebhooksService,
    private readonly queue: IssuanceQueue,
  ) {}

  async issue(policyId: string): Promise<void> {
    const p = await this.prisma.policy.findUnique({ where: { id: policyId } });
    if (p?.status !== 'ISSUING') return;

    // Outside the transaction; the adapter must be idempotent on policyId.
    const { providerPolicyRef } = await this.adapters.get(p.adapterKey).issue({
      policyId,
      quoteRef: p.adapterRef,
      premium: p.premium.toFixed(2),
      coverAmount: p.coverAmount.toFixed(2),
      durationMonths: p.durationMonths,
      risk: p.risk,
      asset: p.asset,
      holder: {
        fullName: p.holderName,
        email: p.holderEmail,
        phone: p.holderPhone,
      },
    });

    const startsAt = new Date();
    const deliveryId = await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.policy.updateMany({
        where: { id: policyId, status: 'ISSUING' },
        data: {
          status: 'ACTIVE',
          providerPolicyRef,
          startsAt,
          endsAt: addMonths(startsAt, p.durationMonths),
          issueError: null,
        },
      });
      if (count !== 1) return null;
      const commission = share(p.premium, p.commissionBps);
      const fee = share(p.premium, p.platformFeeBps);
      await this.ledger.post(tx, {
        mode: p.mode,
        type: 'PREMIUM_ALLOCATED',
        reference: `alloc:${policyId}`,
        policyId,
        lines: [
          { account: 'SUSPENSE', partyId: policyId, amount: p.premium },
          {
            account: 'DISTRIBUTOR_PAYABLE',
            partyId: p.distributorId,
            amount: commission.neg(),
          },
          { account: 'PLATFORM_REVENUE', amount: fee.neg() },
          // provider takes the remainder, so rounding never unbalances the books
          {
            account: 'PROVIDER_PAYABLE',
            partyId: p.providerId,
            amount: p.premium.sub(commission).sub(fee).neg(),
          },
        ],
      });
      await this.audit.record(tx, {
        actorType: 'SYSTEM',
        action: 'policy.issued',
        entityType: 'policy',
        entityId: policyId,
        after: { providerPolicyRef },
      });
      return this.webhooks.record(
        tx,
        p.distributorId,
        p.mode,
        'policy.activated',
        { policyId, number: p.number },
      );
    });
    await this.webhooks.dispatch(deliveryId);
    if (p.mode === 'LIVE') await this.queue.email(policyId);
  }

  async fail(policyId: string, error: string): Promise<void> {
    const deliveryId = await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.policy.updateMany({
        where: { id: policyId, status: 'ISSUING' },
        data: { status: 'ISSUE_FAILED', issueError: error.slice(0, 500) },
      });
      if (count !== 1) return null;
      const p = await tx.policy.findUniqueOrThrow({ where: { id: policyId } });
      return this.webhooks.record(
        tx,
        p.distributorId,
        p.mode,
        'policy.issue_failed',
        { policyId, number: p.number },
      );
    });
    await this.webhooks.dispatch(deliveryId);
  }

  async retry(policyId: string): Promise<void> {
    const { count } = await this.prisma.policy.updateMany({
      where: { id: policyId, status: 'ISSUE_FAILED' },
      data: { status: 'ISSUING' },
    });
    if (count !== 1)
      throw new ConflictException('Only failed issuances can be retried');
    await this.queue.issue(policyId);
  }

  async requeueStuck(): Promise<void> {
    const stuck = await this.prisma.policy.findMany({
      where: {
        status: 'ISSUING',
        updatedAt: { lt: new Date(Date.now() - 5 * 60_000) },
      },
      select: { id: true },
      take: 100,
    });
    await Promise.all(stuck.map((x) => this.queue.issue(x.id)));
  }
}
