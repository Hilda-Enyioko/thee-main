import { Injectable } from '@nestjs/common';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class ReconciliationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}

  /** Read-only: reports problems, never "fixes" money. */
  async run(): Promise<void> {
    const since = new Date(Date.now() - 48 * 3_600_000);
    const [
      unbalanced,
      paid,
      review,
      failed,
      silent,
      staleApproved,
      staleFunded,
    ] = await Promise.all([
      this.prisma.ledgerEntry.groupBy({
        by: ['transactionId'],
        where: { transaction: { createdAt: { gte: since } } },
        having: { amount: { _sum: { not: 0 } } },
      }),
      this.prisma.payment.findMany({
        where: {
          status: 'SUCCEEDED',
          paidAt: { gte: since },
          chargeId: { not: null },
        },
        select: { chargeId: true },
      }),
      this.prisma.payment.count({ where: { status: 'REVIEW' } }),
      this.prisma.policy.count({ where: { status: 'ISSUE_FAILED' } }),
      this.prisma.payment.count({
        where: { status: 'PENDING', expiresAt: { lt: since } },
      }),
      this.prisma.claim.count({
        where: { status: 'APPROVED', mode: 'LIVE', decidedAt: { lt: since } },
      }),
      this.prisma.claim.count({
        where: { status: 'FUNDED', mode: 'LIVE', fundedAt: { lt: since } },
      }),
    ]);
    const booked = await this.prisma.ledgerTransaction.count({
      where: { reference: { in: paid.map((x) => `charge:${x.chargeId}`) } },
    });
    const issues = [
      ['Unbalanced ledger transactions', unbalanced.length],
      ['Paid charges missing from the ledger', paid.length - booked],
      ['Payments awaiting review', review],
      ['Failed issuances', failed],
      ['Payments with no webhook after 48h', silent],
      ['Approved claims not funded after 48h', staleApproved],
      ['Funded claims not paid after 48h', staleFunded],
    ] as const;
    const lines = issues
      .filter(([, n]) => n > 0)
      .map(([label, n]) => `${label}: ${n}`);
    if (!lines.length) return;
    const staff = await this.prisma.staffUser.findMany({
      where: { status: 'ACTIVE', role: { in: ['SUPER_ADMIN', 'ADMIN'] } },
      select: { email: true },
    });
    await Promise.all(
      staff.map((s) =>
        this.notifications.enqueue('mail.send', {
          to: s.email,
          subject: 'Daily reconciliation',
          text: lines.join('\n'),
        }),
      ),
    );
  }
}
