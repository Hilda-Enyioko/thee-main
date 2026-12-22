import {
  BadRequestException,
  ConflictException,
  Injectable,
} from '@nestjs/common';
import { actorOf, AuditService } from '../audit/audit.service';
import type { StaffPrincipal } from '../auth/auth.types';
import {
  Prisma,
  type Claim,
  type LedgerTxnType,
} from '../generated/prisma/client';
import { LedgerService, type Line } from '../ledger/ledger.service';
import { PrismaService } from '../prisma/prisma.service';
import { UploadsService } from '../uploads/uploads.service';
import { ClaimNotifier } from './claim-notifier';
import { toClaimView } from './claim.views';
import { ClaimsService } from './claims.service';
import type { FundClaimDto, PayClaimDto, RepairShopDto } from './dto/claim.dto';

const RECEIPT = (id: string) => `claims/${id}/receipt`;
type Posting = { type: LedgerTxnType; reference: string; lines: Line[] };

@Injectable()
export class ClaimPaymentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ledger: LedgerService,
    private readonly audit: AuditService,
    private readonly uploads: UploadsService,
    private readonly notifier: ClaimNotifier,
    private readonly claims: ClaimsService,
  ) {}

  async fund(a: StaffPrincipal, id: string, dto: FundClaimDto) {
    const c = await this.load(id, ['APPROVED']);
    const amount = this.approved(c);
    if (!amount.equals(dto.amount)) {
      throw new BadRequestException(`Expected exactly ${amount.toFixed(2)}`);
    }
    const row = await this.transition(
      a,
      c,
      { status: 'FUNDED', fundingRef: dto.reference, fundedAt: new Date() },
      {
        type: 'CLAIM_FUNDED',
        reference: `claimfund:${dto.reference}`,
        lines: [
          { account: 'CASH', amount },
          { account: 'CLAIMS_HELD', partyId: id, amount: amount.neg() },
        ],
      },
    );
    await this.notifier.notify(
      row,
      ['provider'],
      `We have received the funds for claim ${row.number}.`,
    );
    return toClaimView(row);
  }

  async redirect(a: StaffPrincipal, id: string, dto: RepairShopDto) {
    const c = await this.load(id, ['APPROVED', 'FUNDED']);
    const policy = await this.prisma.policy.findUniqueOrThrow({
      where: { id: c.policyId },
      select: { productType: true },
    });
    if (policy.productType !== 'GADGET') {
      throw new ConflictException('Repair redirect is for gadget claims');
    }
    const row = await this.transition(a, c, { repairShop: { ...dto } });
    await this.notifier.notify(
      row,
      ['distributor', 'holder'],
      `Take your device to ${dto.name}, ${dto.address}. Quote claim ${row.number}.`,
    );
    return toClaimView(row);
  }

  /** Full account number, only for the person making the transfer. Every view is logged. */
  async payee(a: StaffPrincipal, id: string) {
    const c = await this.load(id, ['FUNDED']);
    await this.prisma.$transaction((tx) =>
      this.audit.record(tx, {
        ...actorOf(a),
        action: 'claim.payee.viewed',
        entityType: 'claim',
        entityId: id,
      }),
    );
    return {
      amount: this.approved(c).toFixed(2),
      payTo: c.repairShop ? ('REPAIR_SHOP' as const) : ('CLAIMANT' as const),
      repairShop: c.repairShop,
      account: c.repairShop ? null : c.payout,
    };
  }

  async signReceipt(id: string) {
    await this.load(id, ['FUNDED']);
    return this.uploads.signClaimUpload(RECEIPT(id));
  }

  async pay(a: StaffPrincipal, id: string, dto: PayClaimDto) {
    const c = await this.load(id, ['FUNDED']);
    if (!c.payout && !c.repairShop) {
      throw new ConflictException(
        'There is no payout account or repair shop on this claim',
      );
    }
    if (c.repairShop && !dto.repairConfirmed) {
      throw new BadRequestException(
        'Confirm the repair is done before paying the shop',
      );
    }
    const amount = this.approved(c);
    const file = await this.uploads.verifyClaimFile(
      RECEIPT(id),
      dto.receiptPublicId,
    );
    const row = await this.transition(
      a,
      c,
      {
        status: 'SETTLED',
        receiptId: dto.receiptPublicId,
        receiptFormat: file.format,
        settlementRef: dto.reference,
        settledAt: new Date(),
      },
      {
        type: 'CLAIM_PAID',
        reference: `claimpay:${dto.reference}`,
        lines: [
          { account: 'CLAIMS_HELD', partyId: id, amount },
          { account: 'CASH', amount: amount.neg() },
        ],
      },
    );
    await this.notifier.notify(
      row,
      ['distributor', 'holder', 'provider'],
      `Claim ${row.number} has been settled. The receipt is attached.`,
      {
        publicId: dto.receiptPublicId,
        format: file.format,
        filename: `${row.number}-receipt.${file.format}`,
      },
    );
    return toClaimView(row);
  }

  private async load(id: string, allowed: Claim['status'][]): Promise<Claim> {
    const c = await this.claims.get({}, id);
    if (!allowed.includes(c.status))
      throw new ConflictException(`This claim is ${c.status.toLowerCase()}`);
    return c;
  }

  private approved(c: Claim): Prisma.Decimal {
    if (!c.approvedAmount)
      throw new ConflictException('This claim has no approved amount');
    return c.approvedAmount;
  }

  /** Status change, ledger posting and audit succeed or fail together. */
  private transition(
    a: StaffPrincipal,
    c: Claim,
    data: Prisma.ClaimUpdateManyMutationInput,
    posting?: Posting,
  ): Promise<Claim> {
    return this.prisma.$transaction(async (tx) => {
      const { count } = await tx.claim.updateMany({
        where: { id: c.id, status: c.status },
        data,
      });
      if (count !== 1)
        throw new ConflictException('The claim has changed, reload it');
      if (
        posting &&
        !(await this.ledger.post(tx, {
          ...posting,
          mode: c.mode,
          policyId: c.policyId,
        }))
      ) {
        throw new ConflictException('This bank reference was already used');
      }
      const row = await tx.claim.findUniqueOrThrow({ where: { id: c.id } });
      await this.audit.record(tx, {
        ...actorOf(a),
        action: 'claim.updated',
        entityType: 'claim',
        entityId: c.id,
        before: { status: c.status },
        after: { status: row.status },
      });
      return row;
    });
  }
}
