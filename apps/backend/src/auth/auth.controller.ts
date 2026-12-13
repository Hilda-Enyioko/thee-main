import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseEnumPipe,
  Post,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  Access,
  ANY_PRINCIPAL,
  CurrentPrincipal,
  Public,
} from './auth.decorators';
import { AuthService } from './auth.service';
import type { Principal } from './auth.types';
import { CredentialsService } from './credentials.service';
import {
  ChangePasswordDto,
  ForgotPasswordDto,
  LoginDto,
  MeDto,
  MessageDto,
  RefreshDto,
  SetPasswordDto,
  TokenPairDto,
} from './auth.dto';

export enum AuthKind {
  Staff = 'staff',
  Provider = 'provider',
  Distributor = 'distributor',
}

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly credentials: CredentialsService,
  ) {}

  @Public()
  @Post('staff/login')
  @HttpCode(200)
  staff(@Body() d: LoginDto): Promise<TokenPairDto> {
    return this.auth.login('staff', d.email, d.password);
  }

  @Public()
  @Post('provider/login')
  @HttpCode(200)
  provider(@Body() d: LoginDto): Promise<TokenPairDto> {
    return this.auth.login('provider', d.email, d.password);
  }

  @Public()
  @Post('distributor/login')
  @HttpCode(200)
  distributor(@Body() d: LoginDto): Promise<TokenPairDto> {
    return this.auth.login('distributor', d.email, d.password);
  }

  @Public()
  @Post('refresh')
  @HttpCode(200)
  refresh(@Body() d: RefreshDto): Promise<TokenPairDto> {
    return this.auth.refresh(d.refreshToken);
  }

  @Public()
  @Post(':kind/forgot-password')
  @HttpCode(200)
  async forgot(
    @Param('kind', new ParseEnumPipe(AuthKind)) kind: AuthKind,
    @Body() d: ForgotPasswordDto,
  ): Promise<MessageDto> {
    await this.credentials.requestReset(kind, d.email);
    return { message: 'If an account exists, an email is on its way' };
  }

  @Public()
  @Post('accept-invite')
  @HttpCode(200)
  async accept(@Body() d: SetPasswordDto): Promise<MessageDto> {
    await this.credentials.acceptInvite(d.token, d.password);
    return { message: 'Password set. You can sign in now' };
  }

  @Public()
  @Post('reset-password')
  @HttpCode(200)
  async reset(@Body() d: SetPasswordDto): Promise<MessageDto> {
    await this.credentials.resetPassword(d.token, d.password);
    return { message: 'Password updated. Sign in with your new password' };
  }

  @Access({ kind: ANY_PRINCIPAL })
  @Get('me')
  me(@CurrentPrincipal() p: Principal): Promise<MeDto> {
    return this.auth.me(p);
  }

  @Access({ kind: ANY_PRINCIPAL })
  @Post('change-password')
  @HttpCode(200)
  change(
    @CurrentPrincipal() p: Principal,
    @Body() d: ChangePasswordDto,
  ): Promise<TokenPairDto> {
    return this.credentials.changePassword(p, d.currentPassword, d.newPassword);
  }
}
