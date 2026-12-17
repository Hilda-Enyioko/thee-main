import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { actorOf, AuditService } from '../audit/audit.service';
import type { StaffPrincipal } from '../auth/auth.types';
import { isUniqueViolation } from '../common/prisma-errors';
import type { StaffUser } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { UploadsService } from '../uploads/uploads.service';
import { SignedUrlDto, StaffViewDto } from './dto/staff-view.dto';
import { CredentialsService } from '../auth/credentials.service';
import {
  CreateStaffDto,
  DocumentUrlQueryDto,
  SetStaffStatusDto,
} from './dto/staff.dto';

const toView = (s: StaffUser): StaffViewDto => ({
  id: s.id,
  email: s.email,
  fullName: s.fullName,
  role: s.role,
  status: s.status,
  createdAt: s.createdAt,
});

@Injectable()
export class StaffService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly uploads: UploadsService,
    private readonly credentials: CredentialsService,
  ) {}

  async create(
    actor: StaffPrincipal,
    dto: CreateStaffDto,
  ): Promise<StaffViewDto> {
    try {
      const staff = await this.prisma.$transaction(async (tx) => {
        const s = await tx.staffUser.create({
          data: {
            email: dto.email,
            fullName: dto.fullName,
            role: dto.role,
            status: 'INVITED',
          },
        });
        await this.audit.record(tx, {
          ...actorOf(actor),
          action: 'staff.invited',
          entityType: 'staff',
          entityId: s.id,
          after: { role: s.role, email: s.email },
        });
        return s;
      });
      await this.credentials.invite('staff', staff);
      return toView(staff);
    } catch (e) {
      if (isUniqueViolation(e))
        throw new ConflictException('A staff account with this email exists');
      throw e;
    }
  }

  async resendInvite(id: string): Promise<{ status: 'INVITED' }> {
    const s = await this.prisma.staffUser.findUnique({ where: { id } });
    if (!s) throw new NotFoundException('Staff account not found');
    if (s.status !== 'INVITED')
      throw new ConflictException('This invitation was already accepted');
    await this.credentials.invite('staff', s);
    return { status: 'INVITED' as const };
  }

  async list(): Promise<StaffViewDto[]> {
    const rows = await this.prisma.staffUser.findMany({
      orderBy: { createdAt: 'asc' },
    });
    return rows.map(toView);
  }

  async setStatus(
    actor: StaffPrincipal,
    id: string,
    dto: SetStaffStatusDto,
  ): Promise<StaffViewDto> {
    if (id === actor.id)
      throw new BadRequestException('You cannot change your own status');
    const updated = await this.prisma.$transaction(async (tx) => {
      const before = await tx.staffUser.findUnique({ where: { id } });
      if (!before) throw new NotFoundException();
      if (dto.status === 'ACTIVE' && !before.passwordHash)
        throw new ConflictException(
          'This account has not accepted its invitation yet',
        );
      const row = await tx.staffUser.update({
        where: { id },
        data: { status: dto.status, tokenVersion: { increment: 1 } },
      });
      await this.audit.record(tx, {
        ...actorOf(actor),
        action: 'staff.status_changed',
        entityType: 'staff',
        entityId: id,
        before: { status: before.status },
        after: { status: row.status },
      });
      return row;
    });
    return toView(updated);
  }

  async kycDocumentUrl(
    actor: StaffPrincipal,
    q: DocumentUrlQueryDto,
  ): Promise<SignedUrlDto> {
    const link = this.uploads.signedDownloadUrl(q.publicId, q.format);
    await this.prisma.$transaction((tx) =>
      this.audit.record(tx, {
        ...actorOf(actor),
        action: 'kyc.document.viewed',
        entityType: 'kyc_document',
        entityId: q.publicId,
      }),
    );
    return link;
  }
}
