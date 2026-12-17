import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, Quote } from '../generated/prisma/client';
import {
  CreateQuoteDto,
  QuoteViewDto,
  SellableProductDto,
} from './dto/quote.dto';
import { PrismaService } from '../prisma/prisma.service';
import { actorOf, AuditService } from '../audit/audit.service';
import { AccessService } from '../access/access.service';
import { ProductsService } from '../products/products.service';
import { CustomersService } from '../customers/customers.service';
import { DistributorPrincipal, modeOf } from '../auth/auth.types';
import {
  DEVICE_CATEGORIES,
  MOTOR_CATEGORIES,
} from '../adapters/provider-adapter';
import type { AssetIdentifier } from './dto/quote.dto';

const isOneOf = <T extends string>(list: readonly T[], v: unknown): v is T =>
  list.some((x) => x === v);

const riskHints = (risk: Prisma.JsonValue) => {
  const r: Prisma.JsonObject =
    typeof risk === 'object' && risk !== null && !Array.isArray(risk)
      ? risk
      : {};
  const device = r.deviceCategory;
  const vehicle = r.vehicleCategory;
  const deviceCategory = isOneOf(DEVICE_CATEGORIES, device) ? device : null;
  const vehicleCategory = isOneOf(MOTOR_CATEGORIES, vehicle) ? vehicle : null;
  const identifierRequired: AssetIdentifier | null = deviceCategory
    ? deviceCategory === 'PHONE'
      ? 'IMEI'
      : 'SERIAL'
    : null;
  return { deviceCategory, vehicleCategory, identifierRequired };
};

const toView = (q: Quote): QuoteViewDto => ({
  id: q.id,
  productId: q.productId,
  planId: q.planId,
  customerId: q.customerDistributorId,
  currency: 'NGN',
  premium: q.premium.toFixed(2),
  coverAmount: q.coverAmount.toFixed(2),
  durationMonths: q.durationMonths,
  commissionBps: q.commissionBps,
  validUntil: q.validUntil,
  expired: q.validUntil.getTime() <= Date.now(),
  createdAt: q.createdAt,
  ...riskHints(q.risk),
});

@Injectable()
export class QuotesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly access: AccessService,
    private readonly products: ProductsService,
    private readonly customers: CustomersService,
  ) {}

  async sellable(
    p: DistributorPrincipal,
    productId: string,
  ): Promise<SellableProductDto> {
    await this.access.getApprovedGrant(p.orgId, productId);
    return this.products.getSellable(productId);
  }

  async create(
    p: DistributorPrincipal,
    dto: CreateQuoteDto,
  ): Promise<QuoteViewDto> {
    if (p.orgStatus !== 'APPROVED') {
      throw new ForbiddenException('Your organisation must pass KYC first');
    }
    const mode = modeOf(p);
    const [grant, customer, product] = await Promise.all([
      this.access.getApprovedGrant(p.orgId, dto.productId),
      this.customers.getOwned(p, dto.customerId),
      this.products.findRequestable(dto.productId),
    ]);
    if (!product) {
      throw new NotFoundException('This product is not available');
    }

    const result = await this.products.runQuote(
      grant.providerId,
      dto.productId,
      dto.planId,
      dto.risk,
      mode === 'SANDBOX' ? 'sandbox' : undefined,
    );
    const actor = actorOf(p);

    // The adapter call stays outside the transaction.
    const quote = await this.prisma.$transaction(async (tx) => {
      const row = await tx.quote.create({
        data: {
          mode,
          distributorId: p.orgId,
          providerId: grant.providerId,
          productId: dto.productId,
          planId: dto.planId,
          customerDistributorId: customer.id,
          risk: dto.risk as Prisma.InputJsonObject,
          premium: result.premium,
          coverAmount: result.coverAmount,
          commissionBps: grant.commissionBps,
          durationMonths: result.durationMonths,
          adapterKey: result.adapterKey,
          adapterRef: result.adapterRef,
          validUntil: new Date(result.validUntil),
          createdByType: actor.actorType,
          createdById: actor.actorId,
        },
      });
      await this.customers.linkProvider(
        tx,
        customer.customerId,
        grant.providerId,
      );
      await this.audit.record(tx, {
        ...actor,
        action: 'quote.created',
        entityType: 'quote',
        entityId: row.id,
        after: { productId: dto.productId, planId: dto.planId, mode },
      });
      return row;
    });
    return toView(quote);
  }

  async get(p: DistributorPrincipal, id: string): Promise<QuoteViewDto> {
    const row = await this.prisma.quote.findFirst({
      where: { id, distributorId: p.orgId, mode: modeOf(p) },
    });
    if (!row) throw new NotFoundException('Quote not found');
    return toView(row);
  }

  async getOwned(p: DistributorPrincipal, id: string): Promise<Quote> {
    const row = await this.prisma.quote.findFirst({
      where: { id, distributorId: p.orgId, mode: modeOf(p) },
    });
    if (!row) throw new NotFoundException('Quote not found');
    return row;
  }
}
