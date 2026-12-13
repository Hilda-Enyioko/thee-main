import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CustomerDistributor, Prisma } from '../generated/prisma/client';
import {
  CustomerListQueryDto,
  CustomerPageDto,
  CustomerViewDto,
  UpsertCustomerDto,
} from './dto/customer.dto';
import { PrismaService } from '../prisma/prisma.service';
import { actorOf, AuditService } from '../audit/audit.service';
import { DistributorPrincipal, modeOf } from '../auth/auth.types';
import { isUniqueViolation } from '../common/prisma-errors';

const WITH_EMAIL = { customer: { select: { email: true } } } as const;
type Link = CustomerDistributor & { customer: { email: string } };

// The public "customer id" is the link id, so distributors can't correlate.
const toView = (l: Link): CustomerViewDto => ({
  id: l.id,
  fullName: l.fullName,
  email: l.customer.email,
  phone: l.phone,
  externalId: l.externalId,
  consentRecordedAt: l.consentRecordedAt,
  createdAt: l.createdAt,
});

@Injectable()
export class CustomersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async upsert(
    p: DistributorPrincipal,
    dto: UpsertCustomerDto,
  ): Promise<CustomerViewDto> {
    if (p.orgStatus !== 'APPROVED') {
      throw new ForbiddenException('Your organisation must pass KYC first');
    }
    try {
      return await this.write(p, dto);
    } catch (e) {
      if (!isUniqueViolation(e)) throw e;
    }

    try {
      return await this.write(p, dto);
    } catch (e) {
      if (isUniqueViolation(e)) {
        throw new ConflictException('externalId belongs to another customer');
      }
      throw e;
    }
  }

  async list(
    p: DistributorPrincipal,
    q: CustomerListQueryDto,
  ): Promise<CustomerPageDto> {
    const rows = await this.prisma.customerDistributor.findMany({
      where: {
        distributorId: p.orgId,
        mode: modeOf(p),
        ...(q.cursor && { id: { lt: q.cursor } }),
        ...(q.externalId && { externalId: q.externalId }),
        ...(q.email && { customer: { email: q.email } }),
      },
      orderBy: { id: 'desc' },
      take: q.limit + 1,
      include: WITH_EMAIL,
    });
    const items = rows.slice(0, q.limit).map(toView);
    const nextCursor =
      rows.length > q.limit ? (items.at(-1)?.id ?? null) : null;
    return { items, nextCursor };
  }

  async get(p: DistributorPrincipal, id: string): Promise<CustomerViewDto> {
    return toView(await this.getOwned(p, id));
  }

  async getOwned(p: DistributorPrincipal, id: string): Promise<Link> {
    const link = await this.prisma.customerDistributor.findFirst({
      where: { id, distributorId: p.orgId, mode: modeOf(p) },
      include: WITH_EMAIL,
    });
    if (!link) throw new NotFoundException('Customer not found');
    return link;
  }

  async linkProvider(
    tx: Prisma.TransactionClient,
    customerId: string,
    providerId: string,
  ): Promise<void> {
    await tx.customerProvider.createMany({
      data: [{ customerId, providerId }],
      skipDuplicates: true,
    });
  }

  private write(
    p: DistributorPrincipal,
    dto: UpsertCustomerDto,
  ): Promise<CustomerViewDto> {
    const mode = modeOf(p);
    const { email, fullName, phone, externalId, consent } = dto;
    const actor = actorOf(p);

    return this.prisma.$transaction(async (tx) => {
      const customer = await tx.customer.upsert({
        where: { mode_email: { mode, email } },
        create: { mode, email, fullName, phone },
        update: {}, // never overwrite identity from one distributor's data
        select: { id: true },
      });
      const data = { fullName, phone, externalId };
      let link = await tx.customerDistributor.upsert({
        where: {
          customerId_distributorId: {
            customerId: customer.id,
            distributorId: p.orgId,
          },
        },
        create: {
          ...data,
          mode,
          customerId: customer.id,
          distributorId: p.orgId,
        },
        update: data,
        include: WITH_EMAIL,
      });
      const { count } = await tx.customerConsent.createMany({
        data: [
          {
            customerDistributorId: link.id,
            noticeVersion: consent.noticeVersion,
            channel: p.apiKey ? 'API' : 'DASHBOARD',
            recordedById: actor.actorId,
          },
        ],
        skipDuplicates: true,
      });
      if (count === 1) {
        link = await tx.customerDistributor.update({
          where: { id: link.id },
          data: { consentRecordedAt: new Date() },
          include: WITH_EMAIL,
        });
      }
      await this.audit.record(tx, {
        ...actor,
        action: 'customer.upserted',
        entityType: 'customer',
        entityId: link.id,
        after: { mode, noticeVersion: consent.noticeVersion }, // no PII
      });
      return toView(link);
    });
  }
}
