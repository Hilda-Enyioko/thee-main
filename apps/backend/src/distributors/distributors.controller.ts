import { Body, Controller, Get, HttpCode, Patch, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Access, CurrentPrincipal, Public } from '../auth/auth.decorators';
import type { DistributorPrincipal } from '../auth/auth.types';
import { SubmitKycDto, UpdateProfileDto } from '../common/dto/kyc.dto';
import { ApiStdErrors } from '../common/swagger/api-error';
import { KycSubmittedDto } from '../providers/dto/provider-view.dto';
import { SignUploadDto, UploadTicketDto } from '../uploads/dto/sign-upload.dto';
import { DistributorsService } from './distributors.service';
import {
  DistributorMeDto,
  DistributorViewDto,
} from './dto/distributor-view.dto';
import { OnboardDistributorDto } from './dto/onboard-distributor.dto';

@ApiTags('Distributor portal')
@Controller('distributors')
export class DistributorsController {
  constructor(private readonly distributors: DistributorsService) {}

  @Public()
  @Post('onboard')
  @ApiStdErrors(400, 409)
  onboard(@Body() dto: OnboardDistributorDto): Promise<DistributorViewDto> {
    return this.distributors.onboard(dto);
  }

  @Access({ kind: 'distributor' })
  @Get('me')
  me(@CurrentPrincipal() p: DistributorPrincipal): Promise<DistributorMeDto> {
    return this.distributors.me(p);
  }

  @Access({ kind: 'distributor', roles: ['ADMIN'] })
  @Post('kyc')
  @ApiStdErrors(400, 409)
  submitKyc(
    @CurrentPrincipal() p: DistributorPrincipal,
    @Body() dto: SubmitKycDto,
  ): Promise<KycSubmittedDto> {
    return this.distributors.submitKyc(p, dto);
  }

  @Access({ kind: 'distributor', roles: ['ADMIN'] })
  @Patch('profile')
  @ApiStdErrors(400, 403)
  updateProfile(
    @CurrentPrincipal() p: DistributorPrincipal,
    @Body() dto: UpdateProfileDto,
  ): Promise<DistributorViewDto> {
    return this.distributors.updateProfile(p, dto);
  }

  @Access({ kind: 'distributor', roles: ['ADMIN'] })
  @Post('uploads/sign')
  @HttpCode(200)
  @ApiStdErrors(400, 409)
  signUpload(
    @CurrentPrincipal() p: DistributorPrincipal,
    @Body() dto: SignUploadDto,
  ): Promise<UploadTicketDto> {
    return this.distributors.signUpload(p, dto);
  }
}
