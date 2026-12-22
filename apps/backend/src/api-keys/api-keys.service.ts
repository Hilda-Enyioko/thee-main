import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { actorOf, AuditService } from '../audit/audit.service';
import type { ApiScope, DistributorPrincipal } from '../auth/auth.types';
import type { DistributorApiKey, KeyMode } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import type { ApiKeyViewDto, CreatedApiKeyDto } from './dto/api-key.dto';

const KEY_PATTERN = /^(thk_(?:test|live)_[0-9a-f]{16})\.[A-Za-z0-9_-]{43}$/;
const MAX_ACTIVE_PER_MODE = 5; // allows rotation without downtime
const TOUCH_INTERVAL_MS = 5 * 60_000;
const SCOPES: ApiScope[] = [
  'catalogue:read',
  'customers:read',
  'customers:write',
  'quotes:read',
  'quotes:write',
  'policies:read',
  'policies:write',
  'payments:write',
  'claims:read',
  'claims:write',
];

// Keys carry 256 random bits, so a fast hash is enough (no scrypt per request).
const sha256 = (value: string): Buffer =>
  createHash('sha256').update(value).digest();

const toView = (k: DistributorApiKey): ApiKeyViewDto => ({
  id: k.id,
  prefix: k.prefix,
  mode: k.mode,
  scopes: k.scopes,
  revokedAt: k.revokedAt,
  lastUsedAt: k.lastUsedAt,
  createdAt: k.createdAt,
});

@Injectable()
export class ApiKeysService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async authenticate(raw: string): Promise<DistributorPrincipal> {
    const prefix = KEY_PATTERN.exec(raw)?.[1];
    if (!prefix) throw new UnauthorizedException();

    const row = await this.prisma.distributorApiKey.findUnique({
      where: { prefix },
      include: { distributor: { select: { status: true, type: true } } },
    });
    if (
      !row ||
      row.revokedAt ||
      !timingSafeEqual(Buffer.from(row.keyHash, 'hex'), sha256(raw))
    ) {
      throw new UnauthorizedException();
    }
    const { status, type } = row.distributor;
    if (status !== 'APPROVED' || type !== 'API_PARTNER') {
      throw new ForbiddenException('This organisation cannot use the API');
    }
    await this.touch(row.id, row.lastUsedAt);

    return {
      kind: 'distributor',
      id: row.id,
      role: 'MEMBER',
      orgId: row.distributorId,
      orgStatus: status,
      apiKey: { id: row.id, mode: row.mode, scopes: row.scopes },
    };
  }

  async create(
    p: DistributorPrincipal,
    mode: KeyMode,
  ): Promise<CreatedApiKeyDto> {
    await this.assertApiPartner(p);
    const env = mode === 'LIVE' ? 'live' : 'test';
    const prefix = `thk_${env}_${randomBytes(8).toString('hex')}`;
    const key = `${prefix}.${randomBytes(32).toString('base64url')}`;

    const row = await this.prisma.$transaction(async (tx) => {
      const active = await tx.distributorApiKey.count({
        where: { distributorId: p.orgId, mode, revokedAt: null },
      });
      if (active >= MAX_ACTIVE_PER_MODE) {
        throw new ConflictException('Revoke an existing key first');
      }
      const created = await tx.distributorApiKey.create({
        data: {
          distributorId: p.orgId,
          prefix,
          mode,
          scopes: SCOPES,
          keyHash: sha256(key).toString('hex'),
        },
      });
      await this.audit.record(tx, {
        ...actorOf(p),
        action: 'api_key.created',
        entityType: 'api_key',
        entityId: created.id,
        after: { prefix, mode },
      });
      return created;
    });
    return { ...toView(row), key };
  }

  async list(p: DistributorPrincipal): Promise<ApiKeyViewDto[]> {
    const rows = await this.prisma.distributorApiKey.findMany({
      where: { distributorId: p.orgId },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
    return rows.map(toView);
  }

  async revoke(p: DistributorPrincipal, id: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.distributorApiKey.updateMany({
        where: { id, distributorId: p.orgId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      if (count !== 1) throw new NotFoundException('Active key not found');
      await this.audit.record(tx, {
        ...actorOf(p),
        action: 'api_key.revoked',
        entityType: 'api_key',
        entityId: id,
      });
    });
  }

  private async assertApiPartner(p: DistributorPrincipal): Promise<void> {
    const org = await this.prisma.distributor.findUniqueOrThrow({
      where: { id: p.orgId },
      select: { type: true, status: true },
    });
    if (org.type !== 'API_PARTNER' || org.status !== 'APPROVED') {
      throw new ForbiddenException('Only approved API partners can hold keys');
    }
  }

  private async touch(id: string, last: Date | null): Promise<void> {
    if (last && Date.now() - last.getTime() < TOUCH_INTERVAL_MS) return;
    await this.prisma.distributorApiKey.update({
      where: { id },
      data: { lastUsedAt: new Date() },
    });
  }
}
