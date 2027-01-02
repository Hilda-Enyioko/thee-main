import { Module } from '@nestjs/common';
import { LedgerModule } from '../ledger/ledger.module';
import { PaymentsController } from './payments.controller';
import { PoliciesModule } from '../policies/policies.module';
import { PaymentsService } from './payments.service';
import { PartnerWebhooksModule } from '../partner-webhooks/partner-webhooks.module';
import { AutomationModule } from '../automation/automation.module';
import { BachsModule } from './bachs/bachs.module';
import { ClaimsModule } from '../claims/claims.module';

@Module({
  imports: [
    AutomationModule,
    LedgerModule,
    PartnerWebhooksModule,
    PoliciesModule,
    BachsModule,
    ClaimsModule,
  ],
  controllers: [PaymentsController],
  providers: [PaymentsService],
})
export class PaymentsModule {}
