import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { randomBytes } from 'node:crypto';
import { AuditService, toActor, type Actor } from '../audit/audit.service';
import {
  modeOf,
  type DistributorPrincipal,
  type Principal,
  type ProviderPrincipal,
} from '../auth/auth.types';
import { isUniqueViolation } from '../common/prisma-errors';
import {
  Prisma,
  type Claim,
  type ClaimChannel,
  type Policy,
} from '../generated/prisma/client';
import { PoliciesService } from '../policies/policies.service';
import { PrismaService } from '../prisma/prisma.service';
import { UploadsService } from '../uploads/uploads.service';
import { ClaimNotifier } from './claim-notifier';
import { toClaimView } from './claim.views';
import type {
  AddDocumentDto,
  ClaimListQueryDto,
  DecideClaimDto,
  FileClaimDto,
} from './dto/claim.dto';

export const CLAIMS_QUEUE = 'claims';
const MAX_DOCUMENTS = 10;
const DOCS = (id: string) => `claims/${id}/docs`;
type Scope = Prisma.ClaimWhereInput;

@Injectable()
export class ClaimsService {
  constructor(
    @InjectQueue(CLAIMS_QUEUE) private readonly queue: Queue,
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly policies: PoliciesService,
    private readonly uploads: UploadsService,
    private readonly notifier: ClaimNotifier,
  ) {}

  distributorScope(p: DistributorPrincipal): Scope {
    return { distributorId: p.orgId, ...(p.apiKey && { mode: modeOf(p) }) };
  }

  providerScope(p: ProviderPrincipal): Scope {
    return { providerId: p.orgId, submittedAt: { not: null } };
  }

  async file(p: DistributorPrincipal, dto: FileClaimDto) {
    if (p.orgStatus !== 'APPROVED') {
      throw new ForbiddenException('Your organisation must be approved');
    }
    const policy = await this.policies.getRow({
      id: dto.policyId,
      ...this.policies.scopeFor(p),
    });
    return this.createFor(policy, dto, p, p.apiKey ? 'API' : 'DASHBOARD');
  }

  /** The caller must already have checked that the actor may claim on this policy. */
  async createFor(
    policy: Policy,
    dto: FileClaimDto,
    actor: Principal | Actor,
    channel: ClaimChannel,
  ) {
    const at = new Date(dto.incidentAt);
    const covered =
      ['ACTIVE', 'EXPIRED'].includes(policy.status) &&
      policy.startsAt !== null &&
      policy.endsAt !== null &&
      at >= policy.startsAt &&
      at <= policy.endsAt &&
      at <= new Date();
    if (!covered) {
      throw new ConflictException(
        'The incident is not within an issued cover period',
      );
    }

    const quote = await this.prisma.quote.findUniqueOrThrow({
      where: { id: policy.quoteId },
      select: { product: { select: { terms: true } } },
    });
    const terms = quote.product.terms as {
      claimDocuments?: string[];
      claimSlaHours?: number;
    };
    try {
      return await this.prisma.$transaction(async (tx) => {
        const row = await tx.claim.create({
          data: {
            number: `CL-${new Date().getUTCFullYear()}-${randomBytes(5).toString('hex').toUpperCase()}`,
            policyId: policy.id,
            distributorId: policy.distributorId,
            providerId: policy.providerId,
            mode: policy.mode,
            channel,
            incidentAt: at,
            description: dto.description,
            checklist: terms.claimDocuments ?? [],
            slaHours: terms.claimSlaHours ?? 72,
            payout: { ...dto.payout },
            repairEstimate: dto.repairEstimate,
          },
        });
        await this.audit.record(tx, {
          ...toActor(actor),
          action: 'claim.filed',
          entityType: 'claim',
          entityId: row.id,
          after: { policyId: policy.id, channel },
        });
        return toClaimView(row);
      });
    } catch (e) {
      if (isUniqueViolation(e)) {
        throw new ConflictException('This policy already has an open claim');
      }
      throw e;
    }
  }

  async list(scope: Scope, q: ClaimListQueryDto, full = false) {
    const rows = await this.prisma.claim.findMany({
      where: {
        AND: [
          scope,
          { status: q.status, ...(q.cursor && { id: { lt: q.cursor } }) },
        ],
      },
      orderBy: { id: 'desc' },
      take: q.limit + 1,
    });
    const items = rows.slice(0, q.limit).map((r) => toClaimView(r, full));
    return {
      items,
      nextCursor: rows.length > q.limit ? (items.at(-1)?.id ?? null) : null,
    };
  }

  async get(scope: Scope, id: string) {
    const row = await this.prisma.claim.findFirst({
      where: { AND: [scope, { id }] },
      include: { documents: true },
    });
    if (!row) throw new NotFoundException('Claim not found');
    return row;
  }

  async signDocument(scope: Scope, id: string) {
    this.expect(await this.get(scope, id), 'AWAITING_DOCUMENTS');
    return this.uploads.signClaimUpload(DOCS(id));
  }

  async addDocument(scope: Scope, id: string, dto: AddDocumentDto) {
    const claim = await this.get(scope, id);
    this.expect(claim, 'AWAITING_DOCUMENTS');
    if (dto.item !== 'OTHER' && !claim.checklist.includes(dto.item)) {
      throw new BadRequestException('item must be on the checklist, or OTHER');
    }
    if (claim.documents.length >= MAX_DOCUMENTS) {
      throw new ConflictException('Too many documents');
    }
    const file = await this.uploads.verifyClaimFile(DOCS(id), dto.publicId);
    try {
      const d = await this.prisma.claimDocument.create({
        data: { ...dto, ...file, claimId: id },
      });
      return { id: d.id, item: d.item, format: d.format };
    } catch (e) {
      if (isUniqueViolation(e)) {
        throw new ConflictException('This file is already attached');
      }
      throw e;
    }
  }

  submit(p: DistributorPrincipal, id: string) {
    return this.submitScoped(this.distributorScope(p), p, id);
  }

  async submitScoped(scope: Scope, actor: Principal | Actor, id: string) {
    const claim = await this.get(scope, id);
    const have = new Set(claim.documents.map((d) => d.item));
    const missing = claim.checklist.filter((x) => !have.has(x));
    if (missing.length || !have.size) {
      throw new BadRequestException(
        `Missing documents: ${missing.join(', ') || 'at least one'}`,
      );
    }
    const now = new Date();
    const row = await this.move(actor, id, 'AWAITING_DOCUMENTS', {
      status: 'CHECKING',
      submittedAt: now,
      slaDueAt: new Date(now.getTime() + claim.slaHours * 3_600_000),
    });
    await this.queue.add(
      'check',
      { id },
      {
        jobId: `check-${id}`,
        attempts: 3,
        removeOnComplete: true,
        removeOnFail: true,
        backoff: { type: 'exponential', delay: 30_000 },
      },
    );
    const { accountNumber } = row.payout as { accountNumber: string };
    await this.notifier.notify(
      row,
      ['holder'],
      `A claim was submitted with payout account ending ${accountNumber.slice(-4)}. Contact us if this is not yours.`,
    );
    if (row.channel === 'PORTAL') {
      await this.notifier.notify(
        row,
        ['distributor'],
        `Your customer filed claim ${row.number} through the portal.`,
      );
    }
    return toClaimView(row);
  }

  async withdraw(p: DistributorPrincipal, id: string) {
    return this.withdrawScoped(this.distributorScope(p), p, id);
  }

  async withdrawScoped(scope: Scope, actor: Principal | Actor, id: string) {
    await this.get(scope, id);
    return toClaimView(
      await this.move(actor, id, 'AWAITING_DOCUMENTS', { status: 'WITHDRAWN' }),
    );
  }

  async decide(p: ProviderPrincipal, id: string, dto: DecideClaimDto) {
    const claim = await this.get(this.providerScope(p), id);
    this.expect(claim, 'WITH_PROVIDER');
    const approve = dto.decision === 'APPROVED';
    if (approve ? !dto.amount : !dto.note?.trim()) {
      throw new BadRequestException(
        approve ? 'amount is required' : 'note is required',
      );
    }
    const amount = approve ? new Prisma.Decimal(dto.amount!) : null;
    // Serializable: two approvals cannot together exceed the cover amount.
    const row = await this.prisma.$transaction(
      async (tx) => {
        if (amount) {
          const [{ coverAmount }, used] = await Promise.all([
            tx.policy.findUniqueOrThrow({
              where: { id: claim.policyId },
              select: { coverAmount: true },
            }),
            tx.claim.aggregate({
              where: {
                policyId: claim.policyId,
                status: { in: ['APPROVED', 'FUNDED', 'SETTLED', 'PAYING'] },
              },
              _sum: { approvedAmount: true },
            }),
          ]);
          const left = coverAmount.sub(used._sum.approvedAmount ?? 0);
          if (amount.lte(0) || amount.gt(left)) {
            throw new BadRequestException(
              `amount must be between 0.01 and ${left.toFixed(2)}`,
            );
          }
        }
        return this.apply(tx, p, id, 'WITH_PROVIDER', {
          status: dto.decision,
          approvedAmount: amount,
          decisionNote: dto.note,
          decidedById: p.id,
          decidedAt: new Date(),
        });
      },
      { isolationLevel: 'Serializable' },
    );
    await this.notifier.notify(
      row,
      ['distributor', 'holder'],
      `Claim ${row.number} was ${dto.decision.toLowerCase()}.${dto.note ? `\n${dto.note}` : ''}`,
    );
    if (approve) {
      await this.notifier.notify(
        row,
        ['provider'],
        `Claim ${row.number} is approved for NGN ${row.approvedAmount!.toFixed(2)}. Pay it from your claims queue.`,
      );
      await this.notifier.notify(
        row,
        ['staff'],
        `Claim ${row.number} is approved and awaiting funds.`,
      );
    }
    return toClaimView(row);
  }

  async fileUrl(
    actor: Principal | Actor,
    scope: Scope,
    id: string,
    documentId?: string,
  ) {
    const claim = await this.get(scope, id);
    const doc = documentId
      ? claim.documents.find((d) => d.id === documentId)
      : claim.receiptId && claim.receiptFormat
        ? { publicId: claim.receiptId, format: claim.receiptFormat }
        : undefined;
    if (!doc) throw new NotFoundException('File not found');
    await this.prisma.$transaction((tx) =>
      this.audit.record(tx, {
        ...toActor(actor),
        action: 'claim.file.viewed',
        entityType: 'claim',
        entityId: id,
        after: { documentId: documentId ?? 'receipt' },
      }),
    );
    return this.uploads.signedDownloadUrl(doc.publicId, doc.format);
  }

  private expect(c: Claim, status: Claim['status']): void {
    if (c.status !== status) {
      throw new ConflictException(`This claim is ${c.status.toLowerCase()}`);
    }
  }

  private move(
    actor: Principal | Actor,
    id: string,
    from: Claim['status'],
    data: Prisma.ClaimUpdateManyMutationInput,
  ) {
    return this.prisma.$transaction((tx) =>
      this.apply(tx, actor, id, from, data),
    );
  }

  private async apply(
    tx: Prisma.TransactionClient,
    actor: Principal | Actor,
    id: string,
    from: Claim['status'],
    data: Prisma.ClaimUncheckedUpdateManyInput,
  ): Promise<Claim> {
    const { count } = await tx.claim.updateMany({
      where: { id, status: from },
      data,
    });
    if (count !== 1) {
      throw new ConflictException('The claim has changed, reload it');
    }
    const row = await tx.claim.findUniqueOrThrow({ where: { id } });
    await this.audit.record(tx, {
      ...toActor(actor),
      action: 'claim.updated',
      entityType: 'claim',
      entityId: id,
      before: { status: from },
      after: { status: row.status },
    });
    return row;
  }
}
