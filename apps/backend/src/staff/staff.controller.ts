import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { AccessService } from '../access/access.service';
import { GrantViewDto } from '../access/dto/access-view.dto';
import {
  RevokeGrantDto,
  StaffGrantListQueryDto,
} from '../access/dto/access.dto';
import { Access, CurrentPrincipal } from '../auth/auth.decorators';
import type { StaffPrincipal } from '../auth/auth.types';
import { ReviewKycDto, ReviewListQueryDto } from '../common/dto/kyc.dto';
import {
  ApiPaginatedOk,
  ApiStdErrors,
  type Page,
} from '../common/swagger/api-error';
import { DistributorsService } from '../distributors/distributors.service';
import {
  DistributorReviewItemDto,
  DistributorViewDto,
} from '../distributors/dto/distributor-view.dto';
import {
  ProviderReviewItemDto,
  ProviderViewDto,
} from '../providers/dto/provider-view.dto';
import { ProvidersService } from '../providers/providers.service';
import { SignedUrlDto, StaffViewDto } from './dto/staff-view.dto';
import {
  CreateStaffDto,
  DocumentUrlQueryDto,
  SetStaffStatusDto,
} from './dto/staff.dto';
import { StaffService } from './staff.service';

const KYC_ROLES = ['SUPER_ADMIN', 'ADMIN', 'KYC_REVIEWER'] as const;

@ApiTags('Staff portal')
@Controller('staff')
export class StaffController {
  constructor(
    private readonly staff: StaffService,
    private readonly providers: ProvidersService,
    private readonly distributors: DistributorsService,
    private readonly access: AccessService,
  ) {}

  @Access({ kind: 'staff', roles: ['SUPER_ADMIN'] })
  @Post('accounts')
  @ApiStdErrors(404, 409)
  create(
    @CurrentPrincipal() a: StaffPrincipal,
    @Body() dto: CreateStaffDto,
  ): Promise<StaffViewDto> {
    return this.staff.create(a, dto);
  }

  @Access({ kind: 'staff', roles: ['SUPER_ADMIN'] })
  @Post('accounts/:id/resend-invite')
  @HttpCode(200)
  @ApiStdErrors(404, 409)
  resendInvite(
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<{ status: 'INVITED' }> {
    return this.staff.resendInvite(id);
  }

  @Access({ kind: 'staff', roles: ['SUPER_ADMIN'] })
  @Get('accounts')
  list(): Promise<StaffViewDto[]> {
    return this.staff.list();
  }

  @Access({ kind: 'staff', roles: ['SUPER_ADMIN'] })
  @Patch('accounts/:id/status')
  @ApiStdErrors(400, 404)
  setStatus(
    @CurrentPrincipal() a: StaffPrincipal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SetStaffStatusDto,
  ): Promise<StaffViewDto> {
    return this.staff.setStatus(a, id, dto);
  }

  @Access({ kind: 'staff', roles: KYC_ROLES })
  @Get('kyc/providers')
  @ApiPaginatedOk(ProviderReviewItemDto)
  listProviders(
    @Query() q: ReviewListQueryDto,
  ): Promise<Page<ProviderReviewItemDto>> {
    return this.providers.listForReview(q);
  }

  @Access({ kind: 'staff', roles: KYC_ROLES })
  @Patch('kyc/providers/:id')
  @ApiStdErrors(400, 404, 409)
  reviewProvider(
    @CurrentPrincipal() a: StaffPrincipal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReviewKycDto,
  ): Promise<ProviderViewDto> {
    return this.providers.reviewKyc(a, id, dto);
  }

  @Access({ kind: 'staff', roles: KYC_ROLES })
  @Get('kyc/distributors')
  @ApiPaginatedOk(DistributorReviewItemDto)
  listDistributors(
    @Query() q: ReviewListQueryDto,
  ): Promise<Page<DistributorReviewItemDto>> {
    return this.distributors.listForReview(q);
  }

  @Access({ kind: 'staff', roles: KYC_ROLES })
  @Patch('kyc/distributors/:id')
  @ApiStdErrors(400, 404, 409)
  reviewDistributor(
    @CurrentPrincipal() a: StaffPrincipal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReviewKycDto,
  ): Promise<DistributorViewDto> {
    return this.distributors.reviewKyc(a, id, dto);
  }

  @Access({ kind: 'staff', roles: KYC_ROLES })
  @Get('kyc/documents/url')
  @ApiStdErrors(400)
  documentUrl(
    @CurrentPrincipal() a: StaffPrincipal,
    @Query() q: DocumentUrlQueryDto,
  ): Promise<SignedUrlDto> {
    return this.staff.kycDocumentUrl(a, q);
  }

  @Access({ kind: 'staff', roles: ['SUPER_ADMIN', 'ADMIN', 'SUPPORT'] })
  @Get('distributor-access')
  @ApiPaginatedOk(GrantViewDto)
  listAccess(@Query() q: StaffGrantListQueryDto): Promise<Page<GrantViewDto>> {
    return this.access.listForStaff(q);
  }

  @Access({ kind: 'staff', roles: ['SUPER_ADMIN', 'ADMIN'] })
  @Post('distributor-access/:id/revoke')
  @HttpCode(200)
  @ApiStdErrors(400, 404, 409)
  revokeAccess(
    @CurrentPrincipal() a: StaffPrincipal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RevokeGrantDto,
  ): Promise<GrantViewDto> {
    return this.access.revoke(a, id, dto);
  }
}
