import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { AuthController } from './auth.controller';
import { AuthGuard } from './auth.guard';
import { AuthService } from './auth.service';
import { PasswordService } from './password.service';
import { CredentialsService } from './credentials.service';
import { NotificationsModule } from '../notifications/notifications.module';
import { ApiKeysModule } from '../api-keys/api-keys.module';

@Module({
  imports: [
    ApiKeysModule,
    NotificationsModule,
    JwtModule.register({}),
  ],
  controllers: [AuthController],
  providers: [
    AuthService,
    PasswordService,
    CredentialsService,
    { provide: APP_GUARD, useClass: AuthGuard },
  ],
  exports: [PasswordService, CredentialsService],
})
export class AuthModule {}
