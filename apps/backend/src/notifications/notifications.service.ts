import { Injectable } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { QUEUES } from '../queue/queue.constants';
import { Queue } from 'bullmq';
import { NotificationName, NotificationPayloads } from './notifications.types';

@Injectable()
export class NotificationsService {
  constructor(
    @InjectQueue(QUEUES.NOTIFICATIONS) private readonly queue: Queue,
  ) {}

  enqueue<N extends NotificationName>(name: N, data: NotificationPayloads[N]) {
    // payloads carry one-time tokens
    return this.queue.add(name, data, {
      removeOnComplete: true,
      removeOnFail: { age: 24 * 3600 },
    });
  }
}
