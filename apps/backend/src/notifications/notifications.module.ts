import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { QUEUES } from '../queue/queue.constants';
import { NotificationsProcessor } from './notifications.processor';
import { NotificationsService } from './notifications.service';
import { MailService } from './mail.service';
import { UploadsModule } from '../uploads/uploads.module';

@Module({
  imports: [
    BullModule.registerQueue({ name: QUEUES.NOTIFICATIONS }),
    UploadsModule,
  ],
  providers: [NotificationsService, NotificationsProcessor, MailService],
  exports: [NotificationsService, MailService],
})
export class NotificationsModule {}
