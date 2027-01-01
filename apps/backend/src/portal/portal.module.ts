import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { ClaimsModule } from '../claims/claims.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { PoliciesModule } from '../policies/policies.module';
import { StaffSupportController } from './support.controller';
import { PortalAuthController, PortalController } from './portal.controller';
import { OtpService } from './otp.service';
import { SupportService } from './support.service';
import { CustomerGuard } from './portal-auth';

@Module({
  imports: [
    JwtModule.register({}),
    ClaimsModule,
    NotificationsModule,
    PoliciesModule,
  ],
  controllers: [PortalAuthController, PortalController, StaffSupportController],
  providers: [OtpService, SupportService, CustomerGuard],
})
export class PortalModule {}
