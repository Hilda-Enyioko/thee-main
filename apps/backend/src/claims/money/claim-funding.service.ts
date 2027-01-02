import {
  ConflictException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AuditService } from '../../audit/audit.service';
import type { ProviderPrincipal } from '../../auth/auth.types';
import type { Env } from '../../config/env';
import {
  Prisma,
  type ClaimFunding,
  type KeyMode,
} from '../../generated/prisma/client';
import { LedgerService } from '../../ledger/ledger.service';
import { BachsClient } from '../../payments/bachs/bachs.client';
import type { BachsEvent } from '../../payments/payments.service';
import { PrismaService } from '../../prisma/prisma.service';
import { ClaimNotifier } from '../claim-notifier';
import { ClaimsService } from '../claims.service';

const D = Prisma.Decimal;
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const LINK_MINUTES = 1440;

@Injectable()
export class ClaimFundingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ledger: LedgerService,
    private readonly audit: AuditService,
    private readonly bachs: BachsClient,
    private readonly claims: ClaimsService,
    private readonly notifier: ClaimNotifier,
    private readonly config: ConfigService<Env, true>,
  ) {}

  async link(p: ProviderPrincipal, claimId: string) {
    const claim = await this.claims.get(this.claims.providerScope(p), claimId);
    if (claim.status !== 'APPROVED' || !claim.approvedAmount) {
      throw new ConflictException('This claim is not awaiting funds');
    }
    let funding = await this.openFunding(
      claimId,
      claim.mode,
      this.chargeFor(claim.approvedAmount),
    );
    if (!funding.checkoutUrl) {
      const app = this.config
        .get('APP_URL', { infer: true })
        .replace(/\/$/, '');
      const provider = await this.prisma.providerUser.findUniqueOrThrow({
        where: { id: p.id },
        select: { email: true, fullName: true },
      });
      try {
        const s = await this.bachs.call<{
          checkout_id: string;
          checkout_url: string;
          expires_at: string;
        }>(funding.gatewayMode, '/v1/checkout-sessions', {
          key: funding.id,
          body: {
            pricing: {
              currency: 'NGN',
              amount: funding.amount.toFixed(2),
              price_type: 'fixed',
            },
            payment_method_types: ['NGN_BANK_TRANSFER'],
            customer: { email: provider.email, name: provider.fullName },
            reference: funding.id,
            metadata: {
              purpose: 'CLAIM_FUNDING',
              claim_id: claimId,
              claim_number: claim.number,
            },
            success_url: `${app}/payment/complete`,
            cancel_url: `${app}/payment/cancelled`,
            expires_in_minutes: LINK_MINUTES,
          },
        });
        funding = await this.prisma.claimFunding.update({
          where: { id: funding.id },
          data: {
            checkoutId: s.checkout_id,
            checkoutUrl: s.checkout_url,
            expiresAt: new Date(s.expires_at),
          },
        });
      } catch {
        throw new ServiceUnavailableException(
          'The payment provider is unavailable, try again',
        );
      }
    }
    return {
      checkoutUrl: funding.checkoutUrl,
      expiresAt: funding.expiresAt,
      claimAmount: claim.approvedAmount.toFixed(2),
      totalToPay: funding.amount.toFixed(2),
    };
  }

  /** Returns false when the event is not a claim funding. */
  async handle(mode: KeyMode, event: BachsEvent): Promise<boolean> {
    const d = event.data;
    const or: Prisma.ClaimFundingWhereInput[] = [];
    if (d.checkout_id) or.push({ checkoutId: d.checkout_id });
    if (d.reference && UUID.test(d.reference)) or.push({ id: d.reference });
    if (!or.length) return false;
    const f = await this.prisma.claimFunding.findFirst({
      where: { gatewayMode: mode, OR: or },
      include: { claim: true },
    });
    if (!f) return false;
    if (event.type !== 'collection.succeeded') return true; // failed or expired: a new link can be made

    const received = new D(d.received_amount ?? d.amount ?? '0');
    const fee =
      d.processing_fee && d.processing_fee_currency === 'NGN'
        ? new D(d.processing_fee)
        : new D(0);
    const approved = f.claim.approvedAmount ?? new D(0);
    const exact =
      d.currency === 'NGN' &&
      d.status === 'SUCCEEDED' &&
      received.equals(f.amount);

    const funded = await this.prisma.$transaction(async (tx) => {
      const seen = await tx.paymentEvent.createMany({
        data: [{ id: event.id, type: event.type }],
        skipDuplicates: true,
      });
      if (!seen.count) return null;
      const moved = exact
        ? await tx.claim.updateMany({
            where: { id: f.claimId, status: 'APPROVED' },
            data: {
              status: 'FUNDED',
              fundingRef: d.charge_id ?? event.id,
              fundedAt: new Date(),
            },
          })
        : { count: 0 };
      const ok = moved.count === 1;
      await tx.claimFunding.update({
        where: { id: f.id },
        data: {
          status: ok ? 'SUCCEEDED' : 'REVIEW',
          chargeId: d.charge_id,
          paidAt: new Date(),
        },
      });
      if (d.currency === 'NGN') {
        // an unexpected amount is held against the claim until staff sort it out
        const held = ok ? approved : received;
        await this.ledger.post(tx, {
          mode: f.claim.mode,
          type: 'CLAIM_FUNDED',
          reference: `charge:${d.charge_id ?? event.id}`,
          policyId: f.claim.policyId,
          lines: [
            { account: 'CASH', amount: received.sub(fee) },
            { account: 'PROCESSOR_FEES', amount: fee },
            { account: 'CLAIMS_HELD', partyId: f.claimId, amount: held.neg() },
            { account: 'PLATFORM_REVENUE', amount: held.sub(received) }, // fee recovery
          ],
        });
      }
      await this.audit.record(tx, {
        actorType: 'SYSTEM',
        action: ok ? 'claim.funded' : 'claim.funding_review',
        entityType: 'claim',
        entityId: f.claimId,
        after: { fundingId: f.id, eventId: event.id },
      });
      return ok;
    });

    if (funded !== null) {
      await this.notifier.notify(
        f.claim,
        funded ? ['staff', 'provider'] : ['staff'],
        funded
          ? `Funds received for claim ${f.claim.number}.`
          : `A payment for claim ${f.claim.number} needs review.`,
      );
    }
    return true;
  }

  private chargeFor(approved: Prisma.Decimal): Prisma.Decimal {
    const base = approved.add(
      this.config.get('BACHS_PAYOUT_FEE', { infer: true }),
    );
    const bps = this.config.get('CLAIM_PAYIN_FEE_BPS', { infer: true });
    const fee = D.min(
      base.mul(bps).div(10_000 - bps),
      this.config.get('CLAIM_PAYIN_FEE_CAP', { infer: true }),
    );
    return base.add(fee).toDecimalPlaces(2, D.ROUND_UP);
  }

  private async openFunding(
    claimId: string,
    mode: KeyMode,
    amount: Prisma.Decimal,
  ): Promise<ClaimFunding> {
    await this.prisma.claimFunding.updateMany({
      where: { claimId, status: 'PENDING', expiresAt: { lte: new Date() } },
      data: { status: 'EXPIRED' },
    });
    const existing = await this.prisma.claimFunding.findFirst({
      where: { claimId, status: 'PENDING' },
    });
    if (existing) return existing;
    const force = this.config.get('BACHS_FORCE_SANDBOX', { infer: true });
    // the partial unique index rejects a concurrent second link
    return this.prisma.claimFunding.create({
      data: {
        claimId,
        amount,
        gatewayMode: force ? 'SANDBOX' : mode,
        expiresAt: new Date(Date.now() + LINK_MINUTES * 60_000),
      },
    });
  }
}
