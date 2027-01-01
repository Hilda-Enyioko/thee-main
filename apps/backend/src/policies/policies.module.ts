import { Module } from '@nestjs/common';
import { IssuanceProcessor } from './issuance.processor';
import { BullModule } from '@nestjs/bullmq';
import { ISSUANCE_QUEUE, IssuanceQueue } from './issuance.queue';
import { DistributorsModule } from '../distributors/distributors.module';
import { AccessModule } from '../access/access.module';
import { AdaptersModule } from '../adapters/adapters.module';
import { CustomersModule } from '../customers/customers.module';
import { LedgerModule } from '../ledger/ledger.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { ProductsModule } from '../products/products.module';
import { ProvidersModule } from '../providers/providers.module';
import { QuotesModule } from '../quotes/quotes.module';
import { PoliciesController } from './policies.controller';
import { PoliciesService } from './policies.service';
import { IssuanceService } from './issuance.service';
import { CertificateService } from './certificate.service';
import { PartnerWebhooksModule } from '../partner-webhooks/partner-webhooks.module';

@Module({
  imports: [
    BullModule.registerQueue({ name: ISSUANCE_QUEUE }),
    AccessModule,
    AdaptersModule,
    CustomersModule,
    DistributorsModule,
    LedgerModule,
    NotificationsModule,
    PartnerWebhooksModule,
    ProductsModule,
    ProvidersModule,
    QuotesModule,
  ],
  controllers: [PoliciesController],
  providers: [
    PoliciesService,
    IssuanceService,
    IssuanceQueue,
    IssuanceProcessor,
    CertificateService,
  ],
  exports: [PoliciesService, IssuanceQueue, CertificateService],
})
export class PoliciesModule {}
