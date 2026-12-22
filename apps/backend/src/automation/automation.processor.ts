import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import { OnModuleInit } from '@nestjs/common/interfaces/hooks/index.js';
import { Job, Queue } from 'bullmq';
import { RemindersService } from './reminders.service';
import { ReconciliationService } from './reconciliation.service';

const QUEUE = 'automation';
const ONCE = { removeOnComplete: true, removeOnFail: true };

@Processor(QUEUE)
export class AutomationProcessor extends WorkerHost implements OnModuleInit {
  constructor(
    @InjectQueue(QUEUE) private readonly queue: Queue,
    private readonly reminders: RemindersService,
    private readonly reconciliation: ReconciliationService,
  ) {
    super();
  }

  async onModuleInit(): Promise<void> {
    await this.queue.upsertJobScheduler(
      'reminders',
      { every: 60 * 60_000 },
      { name: 'reminders', opts: ONCE },
    );
    await this.queue.upsertJobScheduler(
      'reconcile',
      { pattern: '0 6 * * *' },
      { name: 'reconcile', opts: ONCE },
    );
  }

  process(job: Job): Promise<void> {
    return job.name === 'reconcile'
      ? this.reconciliation.run()
      : this.reminders.sweep();
  }
}
