import { Module } from '@nestjs/common';
import { ApiKeysService } from './api-keys.service';
import { PrismaModule } from '../prisma/prisma.module';
import { AuditModule } from '../audit/audit.service';
import { ApiKeysController } from './api-keys.controller';

@Module({
    providers: [ApiKeysService],
    controllers: [ApiKeysController],
    exports: [ApiKeysService],
    imports: [PrismaModule, AuditModule]
})
export class ApiKeysModule {}
