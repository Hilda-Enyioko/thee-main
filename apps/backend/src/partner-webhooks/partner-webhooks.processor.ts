import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Job } from 'bullmq';
import {
  PartnerWebhooksService,
  WEBHOOK_QUEUE,
} from './partner-webhooks.service';

@Processor(WEBHOOK_QUEUE)
export class PartnerWebhooksProcessor extends WorkerHost {
  constructor(private readonly webhooks: PartnerWebhooksService) {
    super();
  }

  async process(job: Job<{ id?: string }>): Promise<void> {
    if (job.name === 'sweep') return this.webhooks.sweep();
    const { id } = job.data;
    if (!id) return;
    try {
      await this.webhooks.deliver(id);
    } catch (e) {
      if (job.attemptsMade + 1 >= (job.opts.attempts ?? 1))
        await this.webhooks.fail(id);
      throw e;
    }
  }
}
