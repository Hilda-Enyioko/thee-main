import { InjectQueue } from '@nestjs/bullmq';
import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { Queue } from 'bullmq';

export const ISSUANCE_QUEUE = 'issuance';
const ONCE = { removeOnComplete: true, removeOnFail: true } as const;

@Injectable()
export class IssuanceQueue implements OnModuleInit {
  private readonly logger = new Logger(IssuanceQueue.name);

  constructor(@InjectQueue(ISSUANCE_QUEUE) private readonly queue: Queue) {}

  async onModuleInit(): Promise<void> {
    await this.queue.upsertJobScheduler(
      'issuance-sweep',
      { every: 5 * 60_000 },
      { name: 'sweep', opts: ONCE },
    );
  }

  // Never throws: the sweeper re-queues anything left in ISSUING.
  async issue(policyId: string): Promise<void> {
    await this.safeAdd('issue', policyId, {
      ...ONCE,
      attempts: 8,
      backoff: { type: 'exponential', delay: 30_000 },
    });
  }

  async email(policyId: string): Promise<void> {
    await this.safeAdd('email', policyId, {
      ...ONCE,
      attempts: 5,
      backoff: { type: 'exponential', delay: 30_000 },
    });
  }

  private async safeAdd(
    name: string,
    policyId: string,
    opts: Parameters<Queue['add']>[2],
  ): Promise<void> {
    try {
      await this.queue.add(
        name,
        { policyId },
        { ...opts, jobId: `${name}-${policyId}` },
      );
    } catch (e) {
      this.logger.error(
        `Could not queue ${name} for ${policyId}`,
        e instanceof Error ? e.stack : String(e),
      );
    }
  }
}
