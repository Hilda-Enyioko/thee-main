import { Module } from '@nestjs/common';
import {
  PartnerWebhooksService,
  WEBHOOK_QUEUE,
} from './partner-webhooks.service';
import { BullModule } from '@nestjs/bullmq';
import { DistributorsModule } from '../distributors/distributors.module';
import { PartnerWebhooksProcessor } from './partner-webhooks.processor';
import { PartnerWebhooksController } from './partner-webhooks.controller';

@Module({
  imports: [
    BullModule.registerQueue({ name: WEBHOOK_QUEUE }),
    DistributorsModule,
  ],
  controllers: [PartnerWebhooksController],
  providers: [PartnerWebhooksService, PartnerWebhooksProcessor],
  exports: [PartnerWebhooksService],
})
export class PartnerWebhooksModule {}
