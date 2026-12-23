import { ConflictException, Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import {
  Prisma,
  type KeyMode,
  type LedgerAccount,
  type LedgerTxnType,
} from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';

type Named = { id: string; name: string };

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
export interface EntryFilter {
  mode: KeyMode;
  account?: LedgerAccount;
  partyId?: string;
  cursor?: string;
  limit: number;
}

@Injectable()
export class LedgerService {
  constructor(private readonly prisma: PrismaService) {}

  private async names(
    ids: string[],
    find: (ids: string[]) => Promise<Named[]>,
  ): Promise<Map<string, string>> {
    if (!ids.length) return new Map();
    return new Map((await find(ids)).map((r) => [r.id, r.name]));
  }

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

  async summaryWithNames(mode: KeyMode) {
    const rows = await this.summary(mode);
    const idsFor = (account: LedgerAccount): string[] => [
      ...new Set(
        rows.flatMap((r) =>
          r.account === account && r.partyId ? [r.partyId] : [],
        ),
      ),
    ];
    const [providers, distributors, policies, claims] = await Promise.all([
      this.names(idsFor('PROVIDER_PAYABLE'), async (id) =>
        (
          await this.prisma.provider.findMany({
            where: { id: { in: id } },
            select: { id: true, legalName: true, tradingName: true },
          })
        ).map((r) => ({ id: r.id, name: r.tradingName ?? r.legalName })),
      ),
      this.names(idsFor('DISTRIBUTOR_PAYABLE'), async (id) =>
        (
          await this.prisma.distributor.findMany({
            where: { id: { in: id } },
            select: { id: true, legalName: true, tradingName: true },
          })
        ).map((r) => ({ id: r.id, name: r.tradingName ?? r.legalName })),
      ),
      this.names(idsFor('SUSPENSE'), async (id) =>
        (
          await this.prisma.policy.findMany({
            where: { id: { in: id } },
            select: { id: true, number: true },
          })
        ).map((r) => ({ id: r.id, name: r.number })),
      ),
      this.names(idsFor('CLAIMS_HELD'), async (ids) =>
        (
          await this.prisma.claim.findMany({
            where: { id: { in: ids } },
            select: { id: true, number: true },
          })
        ).map((r) => ({ id: r.id, name: r.number })),
      ),
    ]);
    const lookup: Partial<Record<LedgerAccount, Map<string, string>>> = {
      PROVIDER_PAYABLE: providers,
      DISTRIBUTOR_PAYABLE: distributors,
      SUSPENSE: policies,
      CLAIMS_HELD: claims,
    };
    return rows.map((r) => ({
      ...r,
      partyName: (r.partyId && lookup[r.account]?.get(r.partyId)) || null,
    }));
  }

  async entries(f: EntryFilter, partyId = f.partyId) {
    const rows = await this.prisma.ledgerEntry.findMany({
      where: {
        mode: f.mode,
        account: f.account,
        partyId,
        ...(f.cursor && { id: { lt: f.cursor } }),
      },
      orderBy: { id: 'desc' },
      take: f.limit + 1,
      include: {
        transaction: {
          select: {
            type: true,
            reference: true,
            policyId: true,
            createdAt: true,
          },
        },
      },
    });
    const page = rows.slice(0, f.limit);
    const policyIds = [
      ...new Set(page.flatMap((r) => r.transaction.policyId ?? [])),
    ];
    const numbers = await this.names(policyIds, async (ids) =>
      (
        await this.prisma.policy.findMany({
          where: { id: { in: ids } },
          select: { id: true, number: true },
        })
      ).map((p) => ({ id: p.id, name: p.number })),
    );
    return {
      items: page.map(
        ({ id, account, partyId: party, amount, transaction: t }) => ({
          id,
          account,
          partyId: party,
          amount: amount.toFixed(2),
          type: t.type,
          reference: t.reference,
          policyId: t.policyId,
          policyNumber: (t.policyId && numbers.get(t.policyId)) || null,
          createdAt: t.createdAt,
        }),
      ),
      nextCursor: rows.length > f.limit ? (page.at(-1)?.id ?? null) : null,
    };
  }
}
