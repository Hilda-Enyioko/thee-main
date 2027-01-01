import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomBytes } from 'node:crypto';
import { AccessService } from '../access/access.service';
import { actorOf, AuditService } from '../audit/audit.service';
import { modeOf, type DistributorPrincipal } from '../auth/auth.types';
import { isUniqueViolation } from '../common/prisma-errors';
import type { Env } from '../config/env';
import { CustomersService } from '../customers/customers.service';
import { DistributorsService } from '../distributors/distributors.service';
import type { KeyMode, Policy, Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { ProductsService } from '../products/products.service';
import { ProvidersService } from '../providers/providers.service';
import { QuotesService } from '../quotes/quotes.service';
import { parseAsset } from './asset';
import type { CreatePolicyDto, PolicyListQueryDto } from './dto/policy.dto';
import { effectiveStatus, toPolicyView, type PolicyView } from './policy.views';
import { buildSearchText, searchWhere } from './search';

const ABANDONED_MS = 60 * 60_000;
type Tx = Prisma.TransactionClient;

@Injectable()
export class PoliciesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly quotes: QuotesService,
    private readonly customers: CustomersService,
    private readonly products: ProductsService,
    private readonly providers: ProvidersService,
    private readonly distributors: DistributorsService,
    private readonly access: AccessService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  async create(
    p: DistributorPrincipal,
    dto: CreatePolicyDto,
  ): Promise<PolicyView> {
    if (p.orgStatus !== 'APPROVED')
      throw new ForbiddenException('Your organisation must pass KYC first');
    const quote = await this.quotes.getOwned(p, dto.quoteId);
    if (quote.validUntil <= new Date())
      throw new ConflictException('This quote has expired');

    await this.access.getApprovedGrant(p.orgId, quote.productId); // may have been revoked since quoting
    const [customer, product, providers, distributors] = await Promise.all([
      this.customers.getOwned(p, quote.customerDistributorId),
      this.products.getSellable(quote.productId),
      this.providers.getSummaries([quote.providerId]),
      this.distributors.getSummaries([p.orgId]),
    ]);
    const plan = product.plans.find((x) => x.id === quote.planId);
    if (!plan)
      throw new ConflictException(
        'This plan is no longer sold. Get a new quote',
      );
    const { assetKey, details } = parseAsset(
      product.type,
      quote.risk,
      dto.asset,
    );

    const policyNumber = `TI-${new Date().getUTCFullYear()}-${randomBytes(6).toString('hex').toUpperCase()}`;
    const providerName = providers.get(quote.providerId)?.name ?? '';
    const distributorName = distributors.get(p.orgId)?.name ?? '';

    try {
      return await this.prisma.$transaction(async (tx) => {
        await this.releaseAsset(tx, quote.mode, assetKey);
        const row = await tx.policy.create({
          data: {
            number: policyNumber,
            mode: quote.mode,
            quoteId: quote.id,
            quoteValidUntil: quote.validUntil,
            distributorId: p.orgId,
            providerId: quote.providerId,
            productType: product.type,
            productName: product.name,
            planName: plan.name,
            providerName,
            distributorName,
            holderName: customer.fullName,
            holderEmail: customer.customer.email,
            holderPhone: customer.phone,
            assetKey,
            asset: details,
            risk: quote.risk as Prisma.InputJsonValue,
            premium: quote.premium,
            coverAmount: quote.coverAmount,
            commissionBps: quote.commissionBps,
            platformFeeBps: this.config.get('PLATFORM_FEE_BPS', {
              infer: true,
            }),
            durationMonths: quote.durationMonths,
            adapterKey: quote.adapterKey,
            adapterRef: quote.adapterRef,
            searchText: buildSearchText([
              policyNumber,
              product.type,
              product.name,
              plan.name,
              providerName,
              distributorName,
              customer.fullName,
              customer.customer.email,
              customer.phone,
              assetKey,
              quote.adapterRef,
            ]),
          },
        });
        await this.audit.record(tx, {
          ...actorOf(p),
          action: 'policy.created',
          entityType: 'policy',
          entityId: row.id,
          after: { number: row.number, quoteId: quote.id },
        });
        return toPolicyView(row);
      });
    } catch (e) {
      if (isUniqueViolation(e)) {
        throw new ConflictException(
          'This quote was already used, or this item already has a policy',
        );
      }
      throw e;
    }
  }

  async list(scope: Prisma.PolicyWhereInput, q: PolicyListQueryDto) {
    const rows = await this.prisma.policy.findMany({
      where: {
        AND: [
          scope,
          q.search ? searchWhere(q.search) : {},
          { status: q.status, ...(q.cursor && { id: { lt: q.cursor } }) },
        ],
      },
      orderBy: { id: 'desc' },
      take: q.limit + 1,
    });
    const items = rows.slice(0, q.limit).map(toPolicyView);
    return {
      items,
      nextCursor: rows.length > q.limit ? (items.at(-1)?.id ?? null) : null,
    };
  }

  async getRow(where: Prisma.PolicyWhereInput): Promise<Policy> {
    const row = await this.prisma.policy.findFirst({ where });
    if (!row) throw new NotFoundException('Policy not found');
    return row;
  }

  /** API keys stay inside their mode; dashboard users may open either. */
  scopeFor(p: DistributorPrincipal): Prisma.PolicyWhereInput {
    return { distributorId: p.orgId, ...(p.apiKey && { mode: modeOf(p) }) };
  }

  async verify(number: string) {
    const p = await this.getRow({
      number,
      status: { in: ['ACTIVE', 'EXPIRED', 'CANCELLED'] },
    });
    const [first = '', ...rest] = p.holderName.split(' ');
    return {
      number: p.number,
      status: effectiveStatus(p),
      isTest: p.mode === 'SANDBOX',
      productType: p.productType,
      productName: p.productName,
      providerName: p.providerName,
      holder: `${first} ${rest.map((x) => `${x.charAt(0)}.`).join(' ')}`.trim(),
      item: `ending ${p.assetKey.slice(-4)}`,
      startsAt: p.startsAt,
      endsAt: p.endsAt,
    };
  }

  async markPaid(tx: Tx, id: string): Promise<boolean> {
    const { count } = await tx.policy.updateMany({
      where: { id, status: 'PENDING_PAYMENT' },
      data: { status: 'ISSUING' },
    });
    return count === 1;
  }

  async cancelUnissued(tx: Tx, id: string): Promise<void> {
    await tx.policy.updateMany({
      where: { id, status: { in: ['PENDING_PAYMENT', 'ISSUE_FAILED'] } },
      data: { status: 'CANCELLED' },
    });
  }

  private async releaseAsset(
    tx: Tx,
    mode: KeyMode,
    assetKey: string,
  ): Promise<void> {
    await tx.policy.updateMany({
      where: { mode, assetKey, status: 'ACTIVE', endsAt: { lt: new Date() } },
      data: { status: 'EXPIRED' },
    });
    await tx.policy.updateMany({
      where: {
        mode,
        assetKey,
        status: 'PENDING_PAYMENT',
        createdAt: { lt: new Date(Date.now() - ABANDONED_MS) },
        payments: {
          none: { status: 'PENDING', expiresAt: { gt: new Date() } },
        },
      },
      data: { status: 'CANCELLED' },
    });
  }
}
