import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import type { OnModuleInit } from '@nestjs/common';
import { Job, Queue } from 'bullmq';
import { PrismaService } from '../prisma/prisma.service';
import { ClaimCheckService } from './claim-check.service';
import { ClaimNotifier } from './claim-notifier';
import { ClaimPayoutService } from './money/claim-payout.service';
import { CLAIMS_QUEUE } from './claims.service';

@Processor(CLAIMS_QUEUE, { concurrency: 1 })
export class ClaimsProcessor extends WorkerHost implements OnModuleInit {
  constructor(
    @InjectQueue(CLAIMS_QUEUE) private readonly queue: Queue,
    private readonly prisma: PrismaService,
    private readonly checks: ClaimCheckService,
    private readonly notifier: ClaimNotifier,
    private readonly money: ClaimPayoutService,
  ) {
    super();
  }

  async onModuleInit(): Promise<void> {
    await this.queue.upsertJobScheduler(
      'claims-sweep',
      { every: 15 * 60_000 },
      { name: 'sweep', opts: { removeOnComplete: true, removeOnFail: true } },
    );
  }

  async process(job: Job<{ id?: string }>): Promise<void> {
    if (job.name === 'sweep') return this.sweep();
    const { id } = job.data;
    if (!id) return;
    try {
      await this.checks.check(id);
    } catch (e) {
      if (job.attemptsMade + 1 < (job.opts.attempts ?? 1)) throw e;
      await this.checks.route(id, {
        verdict: 'UNAVAILABLE',
        findings: ['Automatic check failed'],
      });
    }
  }

  private async sweep(): Promise<void> {
    const stuck = await this.prisma.claim.findMany({
      where: {
        status: 'CHECKING',
        updatedAt: { lt: new Date(Date.now() - 10 * 60_000) },
      },
      select: { id: true },
      take: 20,
    });
    for (const { id } of stuck) {
      await this.checks.route(id, {
        verdict: 'UNAVAILABLE',
        findings: ['Automatic check timed out'],
      });
    }
    const late = await this.prisma.claim.findMany({
      where: {
        status: 'WITH_PROVIDER',
        slaDueAt: { lt: new Date() },
        escalatedAt: null,
      },
      take: 100,
    });
    for (const c of late) {
      const { count } = await this.prisma.claim.updateMany({
        where: { id: c.id, escalatedAt: null },
        data: { escalatedAt: new Date() },
      });
      if (count) {
        await this.notifier.notify(
          c,
          ['provider', 'staff'],
          `Claim ${c.number} is past its decision deadline.`,
        );
      }
    }
    await this.money.sweep();
  }
}
