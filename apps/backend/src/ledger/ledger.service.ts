import { ConflictException, Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import {
  Prisma,
  type KeyMode,
  type LedgerAccount,
  type LedgerTxnType,
} from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';

export interface Line {
  account: LedgerAccount;
  amount: Prisma.Decimal;
  partyId?: string;
}
export interface Posting {
  mode: KeyMode;
  type: LedgerTxnType;
  reference: string;
  policyId?: string;
  lines: Line[];
}

@Injectable()
export class LedgerService {
  constructor(private readonly prisma: PrismaService) {}

  async post(tx: Prisma.TransactionClient, p: Posting): Promise<boolean> {
    const lines = p.lines.filter((l) => !l.amount.isZero());
    if (
      !lines
        .reduce((sum, l) => sum.add(l.amount), new Prisma.Decimal(0))
        .isZero()
    ) {
      throw new Error(`Unbalanced posting ${p.reference}`);
    }
    const id = randomUUID();
    const { count } = await tx.ledgerTransaction.createMany({
      data: [
        {
          id,
          mode: p.mode,
          type: p.type,
          reference: p.reference,
          policyId: p.policyId,
        },
      ],
      skipDuplicates: true,
    });
    if (count === 0) return false;
    await tx.ledgerEntry.createMany({
      data: lines.map((l) => ({ ...l, transactionId: id, mode: p.mode })),
    });
    return true;
  }

  async balance(
    db: Prisma.TransactionClient,
    mode: KeyMode,
    account: LedgerAccount,
    partyId: string,
  ): Promise<Prisma.Decimal> {
    const { _sum } = await db.ledgerEntry.aggregate({
      where: { mode, account, partyId },
      _sum: { amount: true },
    });
    return _sum.amount ?? new Prisma.Decimal(0);
  }

  async summary(mode: KeyMode, partyId?: string) {
    const rows = await this.prisma.ledgerEntry.groupBy({
      by: ['account', 'partyId'],
      where: { mode, ...(partyId && { partyId }) },
      _sum: { amount: true },
    });
    return rows.map((r) => ({
      account: r.account,
      partyId: r.partyId,
      balance: (r._sum.amount ?? new Prisma.Decimal(0)).toFixed(2),
    }));
  }

  /** Records a payout already made by hand. Serializable, so two staff cannot overpay. */
  async settle(
    mode: KeyMode,
    account: 'PROVIDER_PAYABLE' | 'DISTRIBUTOR_PAYABLE',
    partyId: string,
    amount: Prisma.Decimal,
    reference: string,
  ) {
    await this.prisma.$transaction(
      async (tx) => {
        const owed = (await this.balance(tx, mode, account, partyId)).neg();
        if (amount.gt(owed))
          throw new ConflictException(`Only ${owed.toFixed(2)} is owed`);
        const posted = await this.post(tx, {
          mode,
          type: 'SETTLEMENT',
          reference: `settle:${reference}`,
          lines: [
            { account, partyId, amount },
            { account: 'CASH', amount: amount.neg() },
          ],
        });
        if (!posted)
          throw new ConflictException(
            'This settlement reference was already recorded',
          );
      },
      { isolationLevel: 'Serializable' },
    );
  }
}
