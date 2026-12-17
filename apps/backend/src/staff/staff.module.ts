import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { DistributorsModule } from '../distributors/distributors.module';
import { ProvidersModule } from '../providers/providers.module';
import { StaffController } from './staff.controller';
import { StaffService } from './staff.service';
import { UploadsModule } from '../uploads/uploads.module';
import { AccessModule } from '../access/access.module';
import { AdaptersModule } from '../adapters/adapters.module';
import { OrganisationsAdminController } from './organisations-admin.controller';
import { OrganisationsAdminService } from './organisations-admin.service';

@Module({
  imports: [
    AuthModule,
    ProvidersModule,
    DistributorsModule,
    AccessModule,
    UploadsModule,
    AdaptersModule,
  ],
  controllers: [StaffController, OrganisationsAdminController],
  providers: [StaffService, OrganisationsAdminService],
})
export class StaffModule {}
