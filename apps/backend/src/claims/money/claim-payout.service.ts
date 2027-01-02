import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash } from 'node:crypto';
import { actorOf, AuditService } from '../../audit/audit.service';
import type { StaffPrincipal } from '../../auth/auth.types';
import type { Env } from '../../config/env';
import {
  Prisma,
  type Claim,
  type KeyMode,
} from '../../generated/prisma/client';
import { LedgerService } from '../../ledger/ledger.service';
import { BachsClient, BachsError } from '../../payments/bachs/bachs.client';
import type { BachsEvent } from '../../payments/payments.service';
import { PrismaService } from '../../prisma/prisma.service';
import { UploadsService } from '../../uploads/uploads.service';
import { ClaimNotifier } from '../claim-notifier';
import { ClaimsService } from '../claims.service';
import type { PreparePayeeDto, ReleasePayoutDto } from '../dto/claim.dto';
import { renderReceipt } from './claim-receipt';

interface Payout {
  id: string;
  status: string;
  failure_reason: string | null;
  session_id?: string | null;
}
interface Destination {
  id: string;
  is_usable: boolean;
  account_name?: string;
  bank_name?: string;
}

const D = Prisma.Decimal;

@Injectable()
export class ClaimPayoutService {
  private readonly logger = new Logger(ClaimPayoutService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly ledger: LedgerService,
    private readonly audit: AuditService,
    private readonly bachs: BachsClient,
    private readonly claims: ClaimsService,
    private readonly uploads: UploadsService,
    private readonly notifier: ClaimNotifier,
    private readonly config: ConfigService<Env, true>,
  ) {}

  banks(mode: KeyMode) {
    return this.bachs.call<{ banks: { name: string; code: string }[] }>(
      this.gateway(mode),
      '/v1/reference/banks?country=NG',
    );
  }

  async prepare(a: StaffPrincipal, id: string, dto: PreparePayeeDto) {
    const c = await this.claims.get({}, id);
    if (c.status !== 'FUNDED' || c.transferredAt) {
      throw new ConflictException(
        'The payee can only be set before money moves',
      );
    }
    const payee = await this.payeeDetails(c, dto);
    const mode = this.gateway(c.mode);
    const hash = createHash('sha256')
      .update(JSON.stringify(payee))
      .digest('hex')
      .slice(0, 24);
    const [first, ...rest] = payee.accountName.trim().split(/\s+/);
    try {
      const account = await this.bachs.call<{ id: string }>(
        mode,
        '/v1/accounts',
        {
          key: `payee-${id}-${hash}`,
          body: {
            contact_email: payee.email,
            display_name: payee.accountName,
            country: 'NG',
            entity_type: 'individual',
            configuration: {
              recipient: {
                capabilities: {
                  transfers: { requested: true },
                  payouts: { requested: true },
                },
              },
            },
          },
        },
      );
      await this.bachs.call(mode, `/v1/accounts/${account.id}`, {
        key: `payee-details-${id}-${hash}`,
        body: {
          fields: {
            persons: [
              {
                first_name: first,
                last_name: rest.join(' ') || first,
                relationship: { representative: true },
              },
            ],
            payout_destination: {
              currency: 'NGN',
              type: 'bank_account',
              bank_code: dto.bankCode,
              account_number: payee.accountNumber,
              account_name: payee.accountName,
            },
          },
        },
      });
      const { items } = await this.bachs.call<{ items: Destination[] }>(
        mode,
        '/v1/payouts/destinations',
        {
          accountId: account.id,
        },
      );
      const destination = items.find((x) => x.is_usable);
      if (!destination)
        throw new ConflictException(
          'Bachs is still reviewing this account, try again later',
        );
      const name = destination.account_name ?? payee.accountName;
      await this.prisma.$transaction(async (tx) => {
        await tx.claim.update({
          where: { id },
          data: {
            payeeAccountId: account.id,
            payeeDestinationId: destination.id,
            payeeName: name,
          },
        });
        await this.audit.record(tx, {
          ...actorOf(a),
          action: 'claim.payee.prepared',
          entityType: 'claim',
          entityId: id,
        });
      });
      // staff compare this bank-resolved name with the claimant before releasing
      return { accountName: name, bankName: destination.bank_name ?? null };
    } catch (e) {
      if (e instanceof BachsError) throw new BadRequestException(e.message);
      throw e;
    }
  }

  async release(a: StaffPrincipal, id: string, dto: ReleasePayoutDto) {
    const c = await this.claims.get({}, id);
    if (!c.payeeAccountId || !c.payeeDestinationId)
      throw new ConflictException('Set up the payee first');
    if (c.repairShop && !dto.repairConfirmed) {
      throw new BadRequestException(
        'Confirm the repair is done before paying the shop',
      );
    }
    const attempt = c.payoutAttempt + 1;
    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.claim.updateMany({
        where: { id, status: 'FUNDED', payoutAttempt: c.payoutAttempt },
        data: {
          status: 'PAYING',
          payoutAttempt: attempt,
          payoutRef: `CLAIMPAY-${c.number}-${attempt}`,
          payoutError: null,
        },
      });
      if (count !== 1)
        throw new ConflictException('The claim has changed, reload it');
      await this.audit.record(tx, {
        ...actorOf(a),
        action: 'claim.payout.released',
        entityType: 'claim',
        entityId: id,
        after: { attempt },
      });
    });
    await this.execute(id);
    const row = await this.prisma.claim.findUniqueOrThrow({
      where: { id },
      select: { status: true, payoutError: true },
    });
    return row;
  }

  /** Safe to repeat: same keys, and it looks for the payout before creating one. */
  async execute(id: string): Promise<void> {
    const c = await this.prisma.claim.findUnique({ where: { id } });
    if (c?.status !== 'PAYING' || !c.approvedAmount) return;
    const {
      payeeAccountId: accountId,
      payeeDestinationId: destination,
      payoutRef: reference,
    } = c;
    if (!accountId || !destination || !reference) return;
    const mode = this.gateway(c.mode);
    const fee = this.config.get('BACHS_PAYOUT_FEE', { infer: true });
    try {
      if (!c.transferredAt) {
        await this.bachs.call(mode, '/v1/transfers', {
          key: `claimxfer-${id}-${c.payoutAttempt}`,
          body: {
            destination: accountId,
            currency: 'NGN',
            amount: c.approvedAmount.add(fee).toFixed(2),
            transfer_group: c.number,
            description: `CLAIM_PAYOUT ${c.number}`,
          },
        });
        await this.prisma.claim.update({
          where: { id },
          data: { transferredAt: new Date() },
        });
      }
      const found = await this.bachs.call<{ items: Payout[] }>(
        mode,
        `/v1/payouts?reference=${reference}`,
        {
          accountId,
        },
      );
      const payout =
        found.items[0] ??
        (await this.bachs.call<Payout>(mode, '/v1/payouts', {
          key: reference,
          accountId,
          body: {
            destination,
            amount: c.approvedAmount.toFixed(2),
            reference,
            narration: c.number,
          },
        }));
      await this.apply(c, payout);
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      this.logger.error(`Payout for ${c.number}: ${message}`);
      // an uncertain failure stays PAYING, and the sweep retries it
      if (e instanceof BachsError && e.definite) await this.reopen(id, message);
      else
        throw new ServiceUnavailableException(
          'Payout is pending confirmation. Do not pay by hand',
        );
    }
  }

  /** The event is only a nudge: the status is re-read from Bachs. */
  async handle(event: BachsEvent): Promise<boolean> {
    if (!event.type.startsWith('payout.')) return false;
    const reference = event.data.reference;
    if (!reference) return true;
    const c = await this.prisma.claim.findUnique({
      where: { payoutRef: reference },
      select: { id: true },
    });
    if (c) await this.execute(c.id);
    return true;
  }

  async sweep(): Promise<void> {
    const paying = await this.prisma.claim.findMany({
      where: {
        status: 'PAYING',
        updatedAt: { lt: new Date(Date.now() - 5 * 60_000) },
      },
      select: { id: true },
      take: 20,
    });
    for (const { id } of paying) await this.execute(id).catch(() => undefined);
    const unreceipted = await this.prisma.claim.findMany({
      where: { status: 'SETTLED', receiptId: null, payoutRef: { not: null } },
      take: 20,
    });
    for (const c of unreceipted) await this.receipt(c);
  }

  private async apply(c: Claim, payout: Payout): Promise<void> {
    if (payout.status === 'failed')
      return this.reopen(c.id, payout.failure_reason ?? 'Payout failed');
    if (payout.status !== 'completed' || !c.approvedAmount) return;
    const amount = c.approvedAmount;
    const fee = new D(this.config.get('BACHS_PAYOUT_FEE', { infer: true }));
    const settled = await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.claim.updateMany({
        where: { id: c.id, status: 'PAYING' },
        data: {
          status: 'SETTLED',
          settlementRef: payout.session_id ?? payout.id,
          settledAt: new Date(),
        },
      });
      if (!count) return null;
      await this.ledger.post(tx, {
        mode: c.mode,
        type: 'CLAIM_PAID',
        reference: `claimpay:${payout.id}`,
        policyId: c.policyId,
        lines: [
          { account: 'CLAIMS_HELD', partyId: c.id, amount },
          { account: 'PROCESSOR_FEES', amount: fee },
          { account: 'CASH', amount: amount.add(fee).neg() },
        ],
      });
      await this.audit.record(tx, {
        actorType: 'SYSTEM',
        action: 'claim.settled',
        entityType: 'claim',
        entityId: c.id,
        after: { payoutId: payout.id },
      });
      return tx.claim.findUniqueOrThrow({ where: { id: c.id } });
    });
    if (settled) await this.receipt(settled);
  }

  private async receipt(c: Claim): Promise<void> {
    try {
      const publicId = `claims/${c.id}/receipt/${c.id}`;
      const file = await renderReceipt([
        ['Claim', c.number],
        ['Amount', `NGN ${c.approvedAmount?.toFixed(2) ?? ''}`],
        ['Paid to', c.payeeName ?? ''],
        ['Bank reference', c.settlementRef ?? ''],
        ['Date', c.settledAt?.toISOString() ?? ''],
        ...(c.mode === 'SANDBOX'
          ? ([['Note', 'TEST PAYMENT']] as [string, string][])
          : []),
      ]);
      await this.uploads.uploadPdf(publicId, file);
      await this.prisma.claim.update({
        where: { id: c.id },
        data: { receiptId: publicId, receiptFormat: 'pdf' },
      });
      await this.notifier.notify(
        c,
        ['distributor', 'holder', 'provider'],
        `Claim ${c.number} has been paid. The receipt is attached.`,
        { publicId, format: 'pdf', filename: `${c.number}-receipt.pdf` },
      );
    } catch (e) {
      this.logger.error(
        `Receipt for ${c.number} failed`,
        e instanceof Error ? e.stack : String(e),
      );
    }
  }

  private async reopen(id: string, error: string): Promise<void> {
    await this.prisma.claim.updateMany({
      where: { id, status: 'PAYING' },
      data: { status: 'FUNDED', payoutError: error.slice(0, 500) },
    });
  }

  private async payeeDetails(c: Claim, dto: PreparePayeeDto) {
    if (c.repairShop) {
      const {
        shopEmail: email,
        shopAccountNumber: accountNumber,
        shopAccountName: accountName,
      } = dto;
      if (!email || !accountNumber || !accountName) {
        throw new BadRequestException(
          'Send the shop email, account number and account name',
        );
      }
      return { email, accountNumber, accountName, bankCode: dto.bankCode };
    }
    const payout = c.payout as {
      accountNumber: string;
      accountName: string;
    } | null;
    if (!payout)
      throw new ConflictException('This claim has no payout account');
    const { holderEmail } = await this.prisma.policy.findUniqueOrThrow({
      where: { id: c.policyId },
      select: { holderEmail: true },
    });
    return {
      email: holderEmail,
      accountNumber: payout.accountNumber,
      accountName: payout.accountName,
      bankCode: dto.bankCode,
    };
  }

  private gateway(mode: KeyMode): KeyMode {
    return this.config.get('BACHS_FORCE_SANDBOX', { infer: true })
      ? 'SANDBOX'
      : mode;
  }
}
