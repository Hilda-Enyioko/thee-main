import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import { Access, CurrentPrincipal } from '../auth/auth.decorators';
import type { StaffPrincipal } from '../auth/auth.types';
import { ClaimPaymentsService } from './claim-payments.service';
import { FundClaimDto, PayClaimDto, RepairShopDto } from './dto/claim.dto';

const MONEY = { kind: 'staff', roles: ['SUPER_ADMIN'] } as const;
const STAFF = {
  kind: 'staff',
  roles: ['SUPER_ADMIN', 'ADMIN', 'SUPPORT'],
} as const;
const Id = () => Param('id', ParseUUIDPipe);

@Controller('staff/claims')
export class ClaimPaymentsController {
  constructor(private readonly payments: ClaimPaymentsService) {}

  @Access(MONEY)
  @Post(':id/funds')
  @HttpCode(200)
  fund(
    @CurrentPrincipal() a: StaffPrincipal,
    @Id() id: string,
    @Body() d: FundClaimDto,
  ) {
    return this.payments.fund(a, id, d);
  }

  @Access(STAFF)
  @Post(':id/repair-redirect')
  @HttpCode(200)
  redirect(
    @CurrentPrincipal() a: StaffPrincipal,
    @Id() id: string,
    @Body() d: RepairShopDto,
  ) {
    return this.payments.redirect(a, id, d);
  }

  @Access(MONEY)
  @Get(':id/payee')
  payee(@CurrentPrincipal() a: StaffPrincipal, @Id() id: string) {
    return this.payments.payee(a, id);
  }

  @Access(MONEY)
  @Post(':id/receipt/sign')
  @HttpCode(200)
  sign(@Id() id: string) {
    return this.payments.signReceipt(id);
  }

  @Access(MONEY)
  @Post(':id/payout')
  @HttpCode(200)
  pay(
    @CurrentPrincipal() a: StaffPrincipal,
    @Id() id: string,
    @Body() d: PayClaimDto,
  ) {
    return this.payments.pay(a, id, d);
  }
}
