import { Injectable, Logger } from '@nestjs/common';
import type { Claim } from '../generated/prisma/client';
import { NotificationsService } from '../notifications/notifications.service';
import type { NotificationPayloads } from '../notifications/notifications.types';
import { PrismaService } from '../prisma/prisma.service';

export type Party = 'provider' | 'distributor' | 'staff' | 'holder';
type Attachment = NotificationPayloads['mail.send']['attachment'];

@Injectable()
export class ClaimNotifier {
  private readonly logger = new Logger(ClaimNotifier.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}

  /** Never throws: a mail problem must not undo a claim action. */
  async notify(
    c: Claim,
    parties: Party[],
    message: string,
    attachment?: Attachment,
  ): Promise<void> {
    try {
      const emails = (
        await Promise.all(parties.map((p) => this.emails(c, p)))
      ).flat();
      await Promise.all(
        [...new Set(emails)].map((to) =>
          this.notifications.enqueue('mail.send', {
            to,
            subject: `Claim ${c.number}`,
            text: message,
            attachment,
          }),
        ),
      );
    } catch (e) {
      this.logger.error(
        `Notify failed for ${c.number}`,
        e instanceof Error ? e.stack : String(e),
      );
    }
  }

  private async emails(c: Claim, party: Party): Promise<string[]> {
    if (party === 'holder') {
      const p = await this.prisma.policy.findUniqueOrThrow({
        where: { id: c.policyId },
        select: { holderEmail: true },
      });
      return c.mode === 'LIVE' ? [p.holderEmail] : [];
    }
    const select = { email: true } as const;
    const active = { status: 'ACTIVE' } as const;
    const rows =
      party === 'provider'
        ? await this.prisma.providerUser.findMany({
            where: { ...active, providerId: c.providerId, role: 'ADMIN' },
            select,
          })
        : party === 'distributor'
          ? await this.prisma.distributorUser.findMany({
              where: {
                ...active,
                distributorId: c.distributorId,
                role: 'ADMIN',
              },
              select,
            })
          : await this.prisma.staffUser.findMany({
              where: { ...active, role: { in: ['SUPER_ADMIN', 'ADMIN'] } },
              select,
            });
    return rows.map((r) => r.email);
  }
}
