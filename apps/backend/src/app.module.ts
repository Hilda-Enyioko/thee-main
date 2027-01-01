import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { validateEnv } from './config/env';
import { HealthModule } from './health/health.module';
import { PrismaModule } from './prisma/prisma.module';
import { QueueModule } from './queue/queue.module';
import { NotificationsModule } from './notifications/notifications.module';
import { StaffModule } from './staff/staff.module';
import { AuthModule } from './auth/auth.module';
import { AuditModule } from './audit/audit.module';
import { ProvidersModule } from './providers/providers.module';
import { DistributorsModule } from './distributors/distributors.module';
import { TeamModule } from './team/team.module';
import { AccessModule } from './access/access.module';
import { ProductsModule } from './products/products.module';
import { ApiKeysModule } from './api-keys/api-keys.module';
import { CustomersModule } from './customers/customers.module';
import { QuotesModule } from './quotes/quotes.module';
import { LedgerModule } from './ledger/ledger.module';
import { PoliciesModule } from './policies/policies.module';
import { PaymentsModule } from './payments/payments.module';
import { IdempotencyModule } from './common/idempotency/idempotency.module';
import { PartnerWebhooksModule } from './partner-webhooks/partner-webhooks.module';
import { ClaimsModule } from './claims/claims.module';
import { AutomationModule } from './automation/automation.module';
import { PortalModule } from './portal/portal.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validate: validateEnv,
    }),
    HealthModule,
    PrismaModule,
    QueueModule,
    NotificationsModule,
    AuditModule,
    AuthModule,
    ProvidersModule,
    DistributorsModule,
    StaffModule,
    ProductsModule,
    AccessModule,
    TeamModule,
    ApiKeysModule,
    CustomersModule,
    QuotesModule,
    IdempotencyModule,
    LedgerModule,
    PoliciesModule,
    PaymentsModule,
    PartnerWebhooksModule,
    ClaimsModule,
    AutomationModule,
    PortalModule,
  ],
})
export class AppModule {}
