import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { actorOf, AuditService } from '../audit/audit.service';
import type { StaffPrincipal } from '../auth/auth.types';
import type { Prisma } from '../generated/prisma/client';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import type { CreateSupportDto, PageDto } from './dto/portal.dto';
import type { CustomerPrincipal } from './portal-auth';
import { ownPolicies } from './portal.scope';

const MAX_OPEN = 5;
const SELECT = {
  id: true,
  policyId: true,
  subject: true,
  message: true,
  status: true,
  response: true,
  createdAt: true,
  resolvedAt: true,
} as const;

@Injectable()
export class SupportService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

  async create(c: CustomerPrincipal, dto: CreateSupportDto) {
    if (dto.policyId) {
      const own = await this.prisma.policy.count({
        where: { AND: [ownPolicies(c.id), { id: dto.policyId }] },
      });
      if (!own) throw new NotFoundException('Policy not found');
    }
    const open = await this.prisma.supportRequest.count({
      where: { customerId: c.id, status: 'OPEN' },
    });
    if (open >= MAX_OPEN)
      throw new ConflictException('You already have several open requests');
    return this.prisma.supportRequest.create({
      data: { ...dto, customerId: c.id },
      select: SELECT,
    });
  }

  async list(where: Prisma.SupportRequestWhereInput, q: PageDto) {
    const rows = await this.prisma.supportRequest.findMany({
      where: { AND: [where, q.cursor ? { id: { lt: q.cursor } } : {}] },
      orderBy: { id: 'desc' },
      take: q.limit + 1,
      select: { ...SELECT, customer: { select: { email: true } } },
    });
    const items = rows.slice(0, q.limit);
    return {
      items,
      nextCursor: rows.length > q.limit ? (items.at(-1)?.id ?? null) : null,
    };
  }

  async resolve(a: StaffPrincipal, id: string, response: string) {
    const row = await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.supportRequest.updateMany({
        where: { id, status: 'OPEN' },
        data: {
          status: 'RESOLVED',
          response,
          resolvedById: a.id,
          resolvedAt: new Date(),
        },
      });
      if (count !== 1)
        throw new ConflictException('No open request with this id');
      await this.audit.record(tx, {
        ...actorOf(a),
        action: 'support.resolved',
        entityType: 'support_request',
        entityId: id,
      });
      return tx.supportRequest.findUniqueOrThrow({
        where: { id },
        include: { customer: { select: { email: true } } },
      });
    });
    await this.notifications.enqueue('mail.send', {
      to: row.customer.email,
      subject: `Re: ${row.subject}`,
      text: response,
    });
    return { id, status: row.status };
  }
}
