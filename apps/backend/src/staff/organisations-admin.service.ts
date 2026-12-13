import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AdapterRegistry } from '../adapters/adapter.registry';
import { actorOf, AuditService } from '../audit/audit.service';
import { StaffPrincipal } from '../auth/auth.types';
import { DistributorViewDto } from '../distributors/dto/distributor-view.dto';
import { toDistributorView } from '../distributors/distributors.service';
import { PartnerStatus } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { ProviderViewDto } from '../providers/dto/provider-view.dto';
import { toProviderView } from '../providers/providers.service';
import {
  OrgKind,
  ReinstateOrgDto,
  SetAdapterDto,
  SuspendOrgDto,
} from './dto/organisations.dto';

export class ProviderAdapterDto {
  id!: string;
  adapterKey!: string;
}

@Injectable()
export class OrganisationsAdminService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly adapters: AdapterRegistry,
  ) {}

  suspend(
    a: StaffPrincipal,
    kind: OrgKind,
    id: string,
    dto: SuspendOrgDto,
  ): Promise<ProviderViewDto | DistributorViewDto> {
    return this.move(a, kind, id, 'APPROVED', 'SUSPENDED', dto.note);
  }

  reinstate(
    a: StaffPrincipal,
    kind: OrgKind,
    id: string,
    dto: ReinstateOrgDto,
  ): Promise<ProviderViewDto | DistributorViewDto> {
    return this.move(a, kind, id, 'SUSPENDED', 'APPROVED', dto.note);
  }

  private move(
    actor: StaffPrincipal,
    kind: OrgKind,
    id: string,
    from: PartnerStatus,
    to: PartnerStatus,
    note?: string,
  ): Promise<ProviderViewDto | DistributorViewDto> {
    return this.prisma.$transaction(async (tx) => {
      const where = { id, status: from };
      const data = { status: to };
      const moved =
        kind === 'provider'
          ? await tx.provider.updateMany({ where, data })
          : await tx.distributor.updateMany({ where, data });
      if (moved.count !== 1) {
        const row =
          kind === 'provider'
            ? await tx.provider.findUnique({
                where: { id },
                select: { status: true },
              })
            : await tx.distributor.findUnique({
                where: { id },
                select: { status: true },
              });
        if (!row) throw new NotFoundException('Organisation not found');
        throw new ConflictException(
          `Organisation is ${row.status.toLowerCase()}, expected ${from.toLowerCase()}`,
        );
      }
      await this.audit.record(tx, {
        ...actorOf(actor),
        action: `${kind}.${to === 'SUSPENDED' ? 'suspended' : 'reinstated'}`,
        entityType: kind,
        entityId: id,
        before: { status: from },
        after: { status: to, note },
      });
      return kind === 'provider'
        ? toProviderView(await tx.provider.findUniqueOrThrow({ where: { id } }))
        : toDistributorView(
            await tx.distributor.findUniqueOrThrow({ where: { id } }),
          );
    });
  }

  async setAdapter(
    actor: StaffPrincipal,
    id: string,
    dto: SetAdapterDto,
  ): Promise<ProviderAdapterDto> {
    let found: unknown;
    try {
      found = this.adapters.get(dto.adapterKey);
    } catch {
      found = undefined;
    }
    if (!found)
      throw new BadRequestException(`Unknown adapter "${dto.adapterKey}"`);
    return this.prisma.$transaction(async (tx) => {
      const before = await tx.provider.findUnique({
        where: { id },
        select: { adapterKey: true },
      });
      if (!before) throw new NotFoundException('Provider not found');
      await tx.provider.update({
        where: { id },
        data: { adapterKey: dto.adapterKey },
      });
      await this.audit.record(tx, {
        ...actorOf(actor),
        action: 'provider.adapter_changed',
        entityType: 'provider',
        entityId: id,
        before: { adapterKey: before.adapterKey },
        after: { adapterKey: dto.adapterKey },
      });
      return { id, adapterKey: dto.adapterKey };
    });
  }
}
