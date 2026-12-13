// providers/providers.controller.ts
import { Body, Controller, Get, HttpCode, Patch, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Access, CurrentPrincipal, Public } from '../auth/auth.decorators';
import type { ProviderPrincipal } from '../auth/auth.types';
import { ApiStdErrors } from '../common/swagger/api-error';
import { SubmitKycDto, UpdateProfileDto } from '../common/dto/kyc.dto';
import { OnboardOrgDto } from '../common/dto/onboard-org.dto';
import { SignUploadDto, UploadTicketDto } from '../uploads/dto/sign-upload.dto';
import {
  KycSubmittedDto,
  ProviderMeDto,
  ProviderViewDto,
} from './dto/provider-view.dto';
import { ProvidersService } from './providers.service';

@ApiTags('Provider portal')
@Controller('providers')
export class ProvidersController {
  constructor(private readonly providers: ProvidersService) {}

  @Public()
  @Post('onboard')
  @ApiStdErrors(400, 409)
  onboard(@Body() dto: OnboardOrgDto): Promise<ProviderViewDto> {
    return this.providers.onboard(dto);
  }

  @Access({ kind: 'provider' })
  @Get('me')
  me(@CurrentPrincipal() p: ProviderPrincipal): Promise<ProviderMeDto> {
    return this.providers.me(p);
  }

  @Access({ kind: 'provider', roles: ['ADMIN'] })
  @Post('kyc')
  @ApiStdErrors(400, 409)
  submitKyc(
    @CurrentPrincipal() p: ProviderPrincipal,
    @Body() dto: SubmitKycDto,
  ): Promise<KycSubmittedDto> {
    return this.providers.submitKyc(p, dto);
  }

  @Access({ kind: 'provider', roles: ['ADMIN'] })
  @Patch('profile')
  @ApiStdErrors(400, 403)
  updateProfile(
    @CurrentPrincipal() p: ProviderPrincipal,
    @Body() dto: UpdateProfileDto,
  ): Promise<ProviderViewDto> {
    return this.providers.updateProfile(p, dto);
  }

  @Access({ kind: 'provider', roles: ['ADMIN'] })
  @Post('uploads/sign')
  @HttpCode(200)
  @ApiStdErrors(400, 409)
  signUpload(
    @CurrentPrincipal() p: ProviderPrincipal,
    @Body() dto: SignUploadDto,
  ): Promise<UploadTicketDto> {
    return this.providers.signUpload(p, dto);
  }
}
