import {
  Controller,
  HttpCode,
  Post,
  Put,
  Body,
  Get,
  Query,
} from '@nestjs/common';
import { PartnerWebhooksService } from './partner-webhooks.service';
import { Access, CurrentPrincipal } from '../auth/auth.decorators';
import { DistributorPrincipal } from '../auth/auth.types';
import {
  DeliveryQueryDto,
  RotateWebhookDto,
  SaveWebhookDto,
  WebhookQueryDto,
} from './dto/partner-webhook.dto';

const ADMIN = { kind: 'distributor', roles: ['ADMIN'] } as const;

@Controller('distributors/webhook')
export class PartnerWebhooksController {
  constructor(private readonly webhooks: PartnerWebhooksService) {}

  @Access(ADMIN)
  @Put()
  save(@CurrentPrincipal() p: DistributorPrincipal, @Body() d: SaveWebhookDto) {
    return this.webhooks.save(p.orgId, d.mode, d.url);
  }

  @Access(ADMIN)
  @Post('rotate')
  @HttpCode(200)
  rotate(
    @CurrentPrincipal() p: DistributorPrincipal,
    @Body() d: RotateWebhookDto,
  ) {
    return this.webhooks.rotate(p.orgId, d.mode);
  }

  @Access(ADMIN)
  @Get()
  read(
    @CurrentPrincipal() p: DistributorPrincipal,
    @Query() q: WebhookQueryDto,
  ) {
    return this.webhooks.get(p.orgId, q.mode);
  }

  @Access(ADMIN)
  @Get('deliveries')
  deliveries(
    @CurrentPrincipal() p: DistributorPrincipal,
    @Query() q: DeliveryQueryDto,
  ) {
    return this.webhooks.history(p.orgId, q);
  }
}
