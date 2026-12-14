import { Module } from '@nestjs/common';
import { LedgerModule } from '../ledger/ledger.module';
import { PaymentsController } from './payments.controller';
import { PoliciesModule } from '../policies/policies.module';
import { PaymentsService } from './payments.service';
import { BachsClient } from './bachs.client';
import { PartnerWebhooksModule } from '../partner-webhooks/partner-webhooks.module';

@Module({
  imports: [LedgerModule, PartnerWebhooksModule, PoliciesModule],
  controllers: [PaymentsController],
  providers: [PaymentsService, BachsClient],
})
export class PaymentsModule {}
