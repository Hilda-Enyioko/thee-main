import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Redirect,
  Req,
  type RawBodyRequest,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiExcludeEndpoint, ApiHeader } from '@nestjs/swagger';
import {
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
} from 'class-validator';
import type { Request } from 'express';
import { Access, CurrentPrincipal, Public } from '../auth/auth.decorators';
import type { DistributorPrincipal } from '../auth/auth.types';
import { IdempotencyService } from '../common/idempotency/idempotency.service';
import type { Env } from '../config/env';
import { PaymentStatus } from '../generated/prisma/enums';
import { verifyBachsSignature } from './bachs-signature';
import { PaymentsService, type BachsEvent } from './payments.service';
import { validPayToken } from '../automation/pay-token';
import { PoliciesService } from '../policies/policies.service';
import { ClaimFundingService } from '../claims/money/claim-funding.service';
import { ClaimPayoutService } from '../claims/money/claim-payout.service';

export class RefundDto {
  @IsString() @MinLength(4) @MaxLength(100) reference!: string;
}
export class PaymentQueryDto {
  @IsOptional() @IsEnum(PaymentStatus) status: PaymentStatus = 'REVIEW';
  @IsOptional() @IsUUID() cursor?: string;
}

const isEvent = (v: unknown): v is BachsEvent => {
  const e = v as Partial<BachsEvent> | null;
  return (
    typeof e?.id === 'string' &&
    typeof e.type === 'string' &&
    typeof e.data === 'object' &&
    e.data !== null
  );
};

@Controller()
export class PaymentsController {
  constructor(
    private readonly payments: PaymentsService,
    private readonly idempotency: IdempotencyService,
    private readonly config: ConfigService<Env, true>,
    private readonly policies: PoliciesService,
    private readonly payouts: ClaimPayoutService,
    private readonly funding: ClaimFundingService,
  ) {}

  @Access({ kind: 'distributor', apiScope: 'payments:write' })
  @Post('distributors/policies/:id/payment')
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  pay(
    @CurrentPrincipal() p: DistributorPrincipal,
    @Param('id', ParseUUIDPipe) id: string,
    @Headers('idempotency-key') key: string | undefined,
  ) {
    return this.idempotency.run(`${p.orgId}:pay:${id}`, key, { id }, () =>
      this.payments.createLink(p, id),
    );
  }

  @Public()
  @Post('webhooks/bachs/:env')
  @HttpCode(200)
  @ApiExcludeEndpoint()
  async webhook(
    @Param('env') env: string,
    @Headers('x-bachs-signature-v2') signature: string | undefined,
    @Req() req: RawBodyRequest<Request>,
  ): Promise<{ received: true }> {
    if (env !== 'sandbox' && env !== 'live') throw new NotFoundException();
    const live = env === 'live';
    const secret = this.config.get(
      live ? 'BACHS_LIVE_WEBHOOK_SECRET' : 'BACHS_SANDBOX_WEBHOOK_SECRET',
      { infer: true },
    );
    if (
      !secret ||
      !req.rawBody ||
      !verifyBachsSignature(signature, req.rawBody, secret)
    ) {
      throw new BadRequestException('Invalid signature');
    }
    const body: unknown = JSON.parse(req.rawBody.toString('utf8'));
    if (!isEvent(body)) throw new BadRequestException('Invalid event');
    const mode = live ? 'LIVE' : 'SANDBOX';
    if (await this.payouts.handle(body)) return { received: true };
    if (await this.funding.handle(mode, body)) return { received: true };
    await this.payments.handle(mode, body);
    return { received: true };
  }

  @Access({ kind: 'staff', roles: ['SUPER_ADMIN', 'ADMIN'] })
  @Get('staff/payments')
  list(@Query() q: PaymentQueryDto) {
    return this.payments.listByStatus(q.status, q.cursor);
  }

  @Access({ kind: 'staff', roles: ['SUPER_ADMIN'] })
  @Post('staff/policies/:id/refunded')
  @HttpCode(204)
  refunded(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RefundDto,
  ): Promise<void> {
    return this.payments.recordRefund(id, dto.reference);
  }

  @Public()
  @Get('public/pay/:id')
  @Redirect()
  async resume(
    @Param('id', ParseUUIDPipe) id: string,
    @Query('t') t: string | undefined,
  ) {
    const key = this.config.get('WEBHOOK_SIGNING_KEY', { infer: true });
    if (typeof t !== 'string' || !validPayToken(id, t, key))
      throw new NotFoundException();
    const link = await this.payments.linkFor(
      await this.policies.getRow({ id }),
    );
    return { url: link.checkoutUrl, statusCode: 302 };
  }
}
