import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env';
import type { Policy, ReminderKind } from '../generated/prisma/client';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import { payToken } from './pay-token';

const HOUR = 3_600_000;
const BATCH = 200;

@Injectable()
export class RemindersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  async paymentFailed(policyId: string): Promise<void> {
    const p = await this.prisma.policy.findFirst({
      where: {
        id: policyId,
        mode: 'LIVE',
        status: 'PENDING_PAYMENT',
        quoteValidUntil: { gt: new Date() },
      },
    });
    if (p) await this.dun(p, 'PAYMENT_FAILED');
  }

  async sweep(): Promise<void> {
    const now = Date.now();
    const closing = await this.prisma.policy.findMany({
      where: {
        mode: 'LIVE',
        status: 'PENDING_PAYMENT',
        quoteValidUntil: { gt: new Date(now), lt: new Date(now + 4 * HOUR) },
        reminders: { none: { kind: 'PAYMENT_FINAL' } },
      },
      take: BATCH,
    });
    for (const p of closing) await this.dun(p, 'PAYMENT_FINAL');

    for (const days of [1, 7, 30] as const) {
      const kind = `RENEWAL_${days}` as const;
      const previous = days === 30 ? 7 : days === 7 ? 1 : 0;
      const due = await this.prisma.policy.findMany({
        where: {
          mode: 'LIVE',
          status: 'ACTIVE',
          endsAt: {
            gt: new Date(now + previous * 24 * HOUR),
            lte: new Date(now + days * 24 * HOUR),
          },
          reminders: { none: { kind } },
        },
        take: BATCH,
      });
      for (const p of due) {
        await this.once(
          p,
          kind,
          `Your cover ${p.number} ends on ${p.endsAt!.toDateString()}. Contact ${p.distributorName} to renew.`,
        );
      }
    }
    await this.prisma.policy.updateMany({
      where: { status: 'ACTIVE', endsAt: { lt: new Date() } },
      data: { status: 'EXPIRED' },
    });

    await this.prisma.otpChallenge.deleteMany({
      where: { createdAt: { lt: new Date(Date.now() - 24 * 3_600_000) } },
    });
  }

  private dun(p: Policy, kind: ReminderKind): Promise<void> {
    const base = this.config.get('API_URL', { infer: true }).replace(/\/$/, '');
    const token = payToken(
      p.id,
      this.config.get('WEBHOOK_SIGNING_KEY', { infer: true }),
    );
    return this.once(
      p,
      kind,
      `Your payment for ${p.productName} is not complete, so you are not covered yet.\n` +
        `Pay here before ${p.quoteValidUntil.toUTCString()}:\n${base}/api/v1/public/pay/${p.id}?t=${token}\n` +
        `If you have already paid, do not pay again.`,
    );
  }

  private async once(
    p: Policy,
    kind: ReminderKind,
    text: string,
  ): Promise<void> {
    const { count } = await this.prisma.reminder.createMany({
      data: [{ policyId: p.id, kind }],
      skipDuplicates: true,
    });
    if (!count) return;
    try {
      await this.notifications.enqueue('mail.send', {
        to: p.holderEmail,
        subject: `Policy ${p.number}`,
        text,
      });
    } catch (e) {
      await this.prisma.reminder.deleteMany({
        where: { policyId: p.id, kind },
      }); // retry next sweep
      throw e;
    }
  }
}
