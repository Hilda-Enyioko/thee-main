import { Module } from '@nestjs/common';
import { CLAIMS_QUEUE, ClaimsService } from './claims.service';
import { ClaimNotifier } from './claim-notifier';
import { BullModule } from '@nestjs/bullmq';
import { PoliciesModule } from '../policies/policies.module';
import { UploadsModule } from '../uploads/uploads.module';
import { NotificationsModule } from '../notifications/notifications.module';
import {
  DistributorClaimsController,
  ProviderClaimsController,
  StaffClaimsController,
} from './claims.controller';
import { ClaimsProcessor } from './claims.processor';
import { ClaimCheckService } from './claim-check.service';
import { LedgerModule } from '../ledger/ledger.module';
import { BachsModule } from '../payments/bachs/bachs.module';
import { ClaimPayoutService } from './money/claim-payout.service';
import { ClaimFundingService } from './money/claim-funding.service';

@Module({
  imports: [
    BullModule.registerQueue({ name: CLAIMS_QUEUE }),
    PoliciesModule,
    UploadsModule,
    NotificationsModule,
    LedgerModule,
    BachsModule,
  ],
  controllers: [
    DistributorClaimsController,
    ProviderClaimsController,
    StaffClaimsController,
  ],
  providers: [
    ClaimsService,
    ClaimCheckService,
    ClaimNotifier,
    ClaimsProcessor,
    ClaimPayoutService,
    ClaimFundingService,
  ],
  exports: [ClaimsService, ClaimPayoutService, ClaimFundingService],
})
export class ClaimsModule {}
