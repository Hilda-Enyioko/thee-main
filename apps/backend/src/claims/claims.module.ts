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

@Module({
  imports: [
    BullModule.registerQueue({ name: CLAIMS_QUEUE }),
    PoliciesModule,
    UploadsModule,
    NotificationsModule,
  ],
  controllers: [
    DistributorClaimsController,
    ProviderClaimsController,
    StaffClaimsController,
  ],
  providers: [ClaimsService, ClaimCheckService, ClaimNotifier, ClaimsProcessor],
})
export class ClaimsModule {}
