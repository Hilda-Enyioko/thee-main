import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { NotificationsModule } from '../notifications/notifications.module';
import { RemindersService } from './reminders.service';
import { ReconciliationService } from './reconciliation.service';
import { AutomationProcessor } from './automation.processor';

@Module({
  imports: [
    BullModule.registerQueue({ name: 'automation' }),
    NotificationsModule,
  ],
  providers: [RemindersService, ReconciliationService, AutomationProcessor],
  exports: [RemindersService],
})
export class AutomationModule {}
