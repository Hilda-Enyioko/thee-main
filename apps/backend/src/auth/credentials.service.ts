import { BadRequestException, Injectable } from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import { AuditService } from '../audit/audit.service';
import type {
  ActorType,
  Prisma,
  TokenPurpose,
  UserStatus,
} from '../generated/prisma/client';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import { AuthService } from './auth.service';
import type { Principal, PrincipalKind, TokenPair } from './auth.types';
import { PasswordService } from './password.service';

type Tx = Prisma.TransactionClient;
type Person = { id: string; email: string; fullName: string };
const DB_KIND = {
  staff: 'STAFF',
  provider: 'PROVIDER',
  distributor: 'DISTRIBUTOR',
} as const;
const ACTOR: Record<PrincipalKind, ActorType> = {
  staff: 'STAFF',
  provider: 'PROVIDER_USER',
  distributor: 'DISTRIBUTOR_USER',
};
const TTL_MS = { INVITE: 7 * 24 * 3600_000, PASSWORD_RESET: 3600_000 } as const;
const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

@Injectable()
export class CredentialsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordService,
    private readonly audit: AuditService,
    private readonly auth: AuthService,
    private readonly notifications: NotificationsService,
  ) {}

  /** Call after the user row is committed. Safe to call again to resend. */
  async invite(kind: PrincipalKind, user: Person): Promise<void> {
    const { token, expiresAt } = await this.prisma.$transaction((tx) =>
      this.issueToken(tx, kind, user.id, 'INVITE'),
    );
    await this.notifications.enqueue('auth.invite', {
      to: user.email,
      name: user.fullName,
      kind,
      token,
      expiresAt: expiresAt.toISOString(),
    });
  }

  /** Always resolves; the caller returns the same message whether or not the account exists. */
  async requestReset(kind: PrincipalKind, email: string): Promise<void> {
    const u = await this.findByEmail(kind, email);
    if (!u) return;
    if (u.status === 'INVITED') return this.invite(kind, u); // lost invite: forgot-password re-sends it
    if (u.status !== 'ACTIVE') return;
    const { token, expiresAt } = await this.prisma.$transaction((tx) =>
      this.issueToken(tx, kind, u.id, 'PASSWORD_RESET'),
    );
    await this.notifications.enqueue('auth.password-reset', {
      to: u.email,
      name: u.fullName,
      kind,
      token,
      expiresAt: expiresAt.toISOString(),
    });
  }

  acceptInvite(token: string, password: string) {
    return this.consume(token, 'INVITE', password);
  }
  resetPassword(token: string, password: string) {
    return this.consume(token, 'PASSWORD_RESET', password);
  }

  async changePassword(
    p: Principal,
    current: string,
    next: string,
  ): Promise<TokenPair> {
    if (current === next)
      throw new BadRequestException('Choose a different password');
    await this.auth.assertPassword(p, current);
    const hash = await this.passwords.hash(next);
    await this.prisma.$transaction(async (tx) => {
      if ((await this.writePassword(tx, p.kind, p.id, hash, 'ACTIVE')) !== 1)
        throw new BadRequestException('Account is not active');
      await this.audit.record(tx, {
        actorType: ACTOR[p.kind],
        actorId: p.id,
        action: 'auth.password.changed',
        entityType: `${p.kind}_user`,
        entityId: p.id,
      });
    });
    return this.auth.reissue(p.kind, p.id); // tokenVersion was bumped: every other session dies
  }

  // ── internals ──

  private async consume(
    token: string,
    purpose: TokenPurpose,
    password: string,
  ): Promise<void> {
    const bad = () =>
      new BadRequestException('This link is invalid or has expired');
    const row = await this.prisma.authToken.findUnique({
      where: { tokenHash: sha256(token) },
    });
    if (
      !row ||
      row.purpose !== purpose ||
      row.usedAt ||
      row.expiresAt < new Date()
    )
      throw bad();
    const kind = row.kind.toLowerCase() as PrincipalKind;
    const hash = await this.passwords.hash(password);
    await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.authToken.updateMany({
        where: { id: row.id, usedAt: null },
        data: { usedAt: new Date() },
      });
      if (claimed.count !== 1) throw bad();
      // INVITE only activates INVITED users; RESET only works for ACTIVE ones, so neither can un-deactivate anyone
      const from: UserStatus = purpose === 'INVITE' ? 'INVITED' : 'ACTIVE';
      if ((await this.writePassword(tx, kind, row.userId, hash, from)) !== 1)
        throw bad();
      await this.audit.record(tx, {
        actorType: ACTOR[kind],
        actorId: row.userId,
        action:
          purpose === 'INVITE' ? 'auth.invite.accepted' : 'auth.password.reset',
        entityType: `${kind}_user`,
        entityId: row.userId,
      });
    });
  }

  private async issueToken(
    tx: Tx,
    kind: PrincipalKind,
    userId: string,
    purpose: TokenPurpose,
  ) {
    // a new token supersedes any unused older one
    await tx.authToken.updateMany({
      where: { kind: DB_KIND[kind], userId, purpose, usedAt: null },
      data: { usedAt: new Date() },
    });
    const token = randomBytes(32).toString('base64url');
    const expiresAt = new Date(Date.now() + TTL_MS[purpose]);
    await tx.authToken.create({
      data: {
        kind: DB_KIND[kind],
        userId,
        purpose,
        tokenHash: sha256(token),
        expiresAt,
      },
    });
    return { token, expiresAt };
  }

  private async writePassword(
    tx: Tx,
    kind: PrincipalKind,
    id: string,
    passwordHash: string,
    from: UserStatus,
  ) {
    const where = { id, status: from };
    const data = {
      passwordHash,
      status: 'ACTIVE' as const,
      tokenVersion: { increment: 1 },
    };
    const r =
      kind === 'staff'
        ? await tx.staffUser.updateMany({ where, data })
        : kind === 'provider'
          ? await tx.providerUser.updateMany({ where, data })
          : await tx.distributorUser.updateMany({ where, data });
    return r.count;
  }

  private async findByEmail(
    kind: PrincipalKind,
    email: string,
  ): Promise<(Person & { status: UserStatus }) | null> {
    const pick = <T extends Person & { status: UserStatus }>(u: T | null) =>
      u && { id: u.id, email: u.email, fullName: u.fullName, status: u.status };
    if (kind === 'staff')
      return pick(await this.prisma.staffUser.findUnique({ where: { email } }));
    if (kind === 'provider')
      return pick(
        await this.prisma.providerUser.findUnique({ where: { email } }),
      );
    return pick(
      await this.prisma.distributorUser.findUnique({ where: { email } }),
    );
  }
}
