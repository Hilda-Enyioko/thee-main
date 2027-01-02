import { ConflictException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { toDataURL } from 'qrcode';
import { AuditService } from '../audit/audit.service';
import type { DistributorPrincipal } from '../auth/auth.types';
import { isUniqueViolation } from '../common/prisma-errors';
import type { Env } from '../config/env';
import {
  Prisma,
  type KeyMode,
  type Payment,
  type Policy,
} from '../generated/prisma/client';
import { LedgerService } from '../ledger/ledger.service';
import { PartnerWebhooksService } from '../partner-webhooks/partner-webhooks.service';
import { IssuanceQueue } from '../policies/issuance.queue';
import { PoliciesService } from '../policies/policies.service';
import { PrismaService } from '../prisma/prisma.service';
import { RemindersService } from '../automation/reminders.service';
import { BachsClient } from './bachs/bachs.client';

export interface BachsEvent {
  id: string;
  type: string;
  data: {
    checkout_id?: string | null;
    reference?: string | null;
    charge_id?: string | null;
    status?: string;
    amount?: string;
    received_amount?: string;
    currency?: string;
    processing_fee?: string | null;
    processing_fee_currency?: string | null;
  };
}

const D = Prisma.Decimal;
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
type Tx = Prisma.TransactionClient;
type Found = Payment & { policy: Policy };
type After = { issue?: string; delivery?: string | null; dun?: string };

@Injectable()
export class PaymentsService {
  private readonly logger = new Logger(PaymentsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly bachs: BachsClient,
    private readonly policies: PoliciesService,
    private readonly ledger: LedgerService,
    private readonly issuance: IssuanceQueue,
    private readonly webhooks: PartnerWebhooksService,
    private readonly reminders: RemindersService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  async createLink(p: DistributorPrincipal, policyId: string) {
    return this.linkFor(
      await this.policies.getRow({
        id: policyId,
        ...this.policies.scopeFor(p),
      }),
    );
  }

  async linkFor(policy: Policy) {
    if (policy.status !== 'PENDING_PAYMENT')
      throw new ConflictException('This policy is not awaiting payment');
    if (policy.quoteValidUntil <= new Date())
      throw new ConflictException('The quote expired. Start a new sale');

    const inReview = await this.prisma.payment.count({
      where: { policyId: policy.id, status: 'REVIEW' },
    });
    if (inReview > 0) {
      throw new ConflictException('A payment for this policy is under review');
    }

    let payment = await this.openPayment(policy);
    if (!payment.checkoutUrl) {
      const app = this.config
        .get('APP_URL', { infer: true })
        .replace(/\/$/, '');
      const session = await this.bachs.createCheckout(payment.gatewayMode, {
        paymentId: payment.id,
        policyId: policy.id,
        amount: payment.amount.toFixed(2),
        email: policy.holderEmail,
        name: policy.holderName,
        successUrl: `${app}/payment/complete`,
        cancelUrl: `${app}/payment/cancelled`,
      });
      payment = await this.prisma.payment.update({
        where: { id: payment.id },
        data: {
          checkoutId: session.checkout_id,
          checkoutUrl: session.checkout_url,
          expiresAt: new Date(session.expires_at),
        },
      });
    }
    const checkoutUrl = payment.checkoutUrl ?? '';
    return {
      paymentId: payment.id,
      checkoutUrl,
      qrDataUrl: await toDataURL(checkoutUrl),
      expiresAt: payment.expiresAt,
    };
  }

  /** Idempotent on event id. Any throw rolls back and becomes a 5xx, so Bachs retries. */
  async handle(gatewayMode: KeyMode, event: BachsEvent): Promise<void> {
    if (
      ![
        'collection.succeeded',
        'collection.failed',
        'checkout.expired',
      ].includes(event.type)
    )
      return;
    const after = await this.prisma.$transaction(async (tx): Promise<After> => {
      const { count } = await tx.paymentEvent.createMany({
        data: [{ id: event.id, type: event.type }],
        skipDuplicates: true,
      });
      if (count === 0) return {};
      const payment = await this.find(tx, gatewayMode, event.data);
      if (!payment) {
        this.logger.error(
          `Unmatched Bachs event ${event.id}: reconcile it by hand`,
        );
        return {};
      }
      if (event.type === 'collection.failed') return { dun: payment.policyId };
      return event.type === 'checkout.expired'
        ? this.expired(tx, payment)
        : this.succeeded(tx, payment, event);
    });
    if (after.issue) await this.issuance.issue(after.issue);
    await this.webhooks.dispatch(after.delivery);
    if (after.dun) await this.reminders.paymentFailed(after.dun);
  }

  async listByStatus(status: Payment['status'], cursor?: string) {
    const rows = await this.prisma.payment.findMany({
      where: { status, ...(cursor && { id: { lt: cursor } }) },
      orderBy: { id: 'desc' },
      take: 20,
      include: { policy: { select: { number: true, holderName: true } } },
    });
    return rows.map((r) => ({
      id: r.id,
      policyId: r.policyId,
      policyNumber: r.policy.number,
      holderName: r.policy.holderName,
      status: r.status,
      amount: r.amount.toFixed(2),
      chargeId: r.chargeId,
      paidAt: r.paidAt,
    }));
  }

  /** Staff refund in the Bachs dashboard first, then record it here. */
  async recordRefund(policyId: string, reference: string): Promise<void> {
    const policy = await this.policies.getRow({ id: policyId });
    if (policy.status === 'ISSUING')
      throw new ConflictException('Issuance is still in progress');
    await this.prisma.$transaction(
      async (tx) => {
        const held = (
          await this.ledger.balance(tx, policy.mode, 'SUSPENSE', policyId)
        ).neg();
        if (held.lte(0))
          throw new ConflictException('There is nothing to refund');
        const posted = await this.ledger.post(tx, {
          mode: policy.mode,
          type: 'REFUND',
          reference: `refund:${reference}`,
          policyId,
          lines: [
            { account: 'SUSPENSE', partyId: policyId, amount: held },
            { account: 'CASH', amount: held.neg() },
          ],
        });
        if (!posted)
          throw new ConflictException(
            'This refund reference was already recorded',
          );
        await tx.payment.updateMany({
          where: {
            policyId,
            status: {
              in:
                policy.status === 'ACTIVE'
                  ? ['REVIEW']
                  : ['REVIEW', 'SUCCEEDED'],
            },
          },
          data: { status: 'REFUNDED' },
        });
        await this.policies.cancelUnissued(tx, policyId);
      },
      { isolationLevel: 'Serializable' },
    );
  }

  private async openPayment(policy: Policy): Promise<Payment> {
    await this.prisma.payment.updateMany({
      where: {
        policyId: policy.id,
        status: 'PENDING',
        expiresAt: { lte: new Date() },
      },
      data: { status: 'EXPIRED' },
    });
    const where = { policyId: policy.id, status: 'PENDING' } as const;
    const existing = await this.prisma.payment.findFirst({ where });
    if (existing) return existing;
    const force = this.config.get('BACHS_FORCE_SANDBOX', { infer: true });
    try {
      return await this.prisma.payment.create({
        data: {
          policyId: policy.id,
          amount: policy.premium,
          gatewayMode: force ? 'SANDBOX' : policy.mode,
          expiresAt: new Date(Date.now() + 60 * 60_000),
        },
      });
    } catch (e) {
      if (!isUniqueViolation(e)) throw e;
      return this.prisma.payment.findFirstOrThrow({ where });
    }
  }

  private find(
    tx: Tx,
    gatewayMode: KeyMode,
    d: BachsEvent['data'],
  ): Promise<Found | null> {
    const or: Prisma.PaymentWhereInput[] = [];
    if (d.checkout_id) or.push({ checkoutId: d.checkout_id });
    if (d.reference && UUID.test(d.reference)) or.push({ id: d.reference });
    if (!or.length) return Promise.resolve(null);
    return tx.payment.findFirst({
      where: { gatewayMode, OR: or },
      include: { policy: true },
    });
  }

  // The policy stays PENDING_PAYMENT: a late bank transfer may still arrive.
  private async expired(tx: Tx, p: Found): Promise<After> {
    const { count } = await tx.payment.updateMany({
      where: { id: p.id, status: 'PENDING' },
      data: { status: 'EXPIRED' },
    });
    if (count !== 1) return {};
    const delivery = await this.webhooks.record(
      tx,
      p.policy.distributorId,
      p.policy.mode,
      'payment.expired',
      { policyId: p.policyId },
    );
    return { delivery, dun: p.policyId };
  }

  private async succeeded(tx: Tx, p: Found, event: BachsEvent): Promise<After> {
    const d = event.data;
    const amount = new D(d.received_amount ?? d.amount ?? '0');
    if (d.currency !== 'NGN') {
      await this.flag(tx, p.id, 'payment.unexpected_currency', event.id);
      await tx.payment.update({
        where: { id: p.id },
        data: { status: 'REVIEW' },
      });
      return {};
    }
    const fee =
      d.processing_fee && d.processing_fee_currency === 'NGN'
        ? new D(d.processing_fee)
        : new D(0);
    const posted = await this.ledger.post(tx, {
      mode: p.policy.mode,
      type: 'PREMIUM_RECEIVED',
      policyId: p.policyId,
      reference: `charge:${d.charge_id ?? event.id}`,
      lines: [
        { account: 'CASH', amount: amount.sub(fee) },
        { account: 'PROCESSOR_FEES', amount: fee },
        { account: 'SUSPENSE', partyId: p.policyId, amount: amount.neg() },
      ],
    });
    if (!posted) return {};

    const exact = d.status === 'SUCCEEDED' && amount.equals(p.amount);
    const { count } = await tx.payment.updateMany({
      where: { id: p.id, status: { in: ['PENDING', 'EXPIRED'] } },
      data: {
        status: exact ? 'SUCCEEDED' : 'REVIEW',
        chargeId: d.charge_id,
        paidAt: new Date(),
      },
    });
    if (count !== 1) {
      await this.flag(tx, p.id, 'payment.extra_charge', event.id);
      return {};
    }
    if (!exact) return {};
    if (!(await this.policies.markPaid(tx, p.policyId))) {
      await tx.payment.update({
        where: { id: p.id },
        data: { status: 'REVIEW' },
      });
      return {};
    }
    const delivery = await this.webhooks.record(
      tx,
      p.policy.distributorId,
      p.policy.mode,
      'payment.succeeded',
      { policyId: p.policyId },
    );
    return { issue: p.policyId, delivery };
  }

  private flag(
    tx: Tx,
    paymentId: string,
    action: string,
    eventId: string,
  ): Promise<void> {
    return this.audit.record(tx, {
      actorType: 'SYSTEM',
      action,
      entityType: 'payment',
      entityId: paymentId,
      after: { eventId },
    });
  }
}
