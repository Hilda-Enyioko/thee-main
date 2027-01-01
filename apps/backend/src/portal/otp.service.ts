import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import { AuditService } from '../audit/audit.service';
import type { Env } from '../config/env';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import { portalSecret } from './portal-auth';

const CODE_TTL_MS = 10 * 60_000;
const RESEND_MS = 60_000;
const HOUR_MS = 3_600_000;
const MAX_PER_HOUR = 5;
const MAX_ATTEMPTS = 5;
const SESSION_SECONDS = 3600;

@Injectable()
export class OtpService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  /** Behaves the same for known and unknown emails. */
  async request(email: string): Promise<void> {
    const code = randomInt(1_000_000).toString().padStart(6, '0');
    const created = await this.prisma.$transaction(async (tx) => {
      // serialises concurrent requests for one email
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${email}))`;
      const recent = await tx.otpChallenge.findMany({
        where: { email, createdAt: { gt: new Date(Date.now() - HOUR_MS) } },
        orderBy: { createdAt: 'desc' },
        take: MAX_PER_HOUR,
        select: { createdAt: true },
      });
      const last = recent[0]?.createdAt.getTime() ?? 0;
      if (recent.length >= MAX_PER_HOUR || Date.now() - last < RESEND_MS)
        return false;
      await tx.otpChallenge.create({
        data: {
          email,
          codeHash: this.hash(email, code),
          expiresAt: new Date(Date.now() + CODE_TTL_MS),
        },
      });
      return true;
    });
    if (!created) return;

    const customer = await this.find(email);
    if (customer?.status !== 'ACTIVE') return;
    await this.notifications.enqueue('mail.send', {
      to: email,
      subject: 'Your TheeInsurance sign-in code',
      text: `Your code is ${code}. It expires in 10 minutes. Do not share it.`,
    });
  }

  async verify(email: string, code: string) {
    const bad = () =>
      new UnauthorizedException('That code is wrong or has expired');
    const challenge = await this.prisma.otpChallenge.findFirst({
      where: { email },
      orderBy: { createdAt: 'desc' },
    });
    if (!challenge) throw bad();
    // count the attempt before comparing, so parallel guesses can't skip the limit
    const attempt = await this.prisma.otpChallenge.updateMany({
      where: {
        id: challenge.id,
        consumedAt: null,
        expiresAt: { gt: new Date() },
        attempts: { lt: MAX_ATTEMPTS },
      },
      data: { attempts: { increment: 1 } },
    });
    const matches = timingSafeEqual(
      Buffer.from(challenge.codeHash),
      Buffer.from(this.hash(email, code)),
    );
    if (attempt.count !== 1 || !matches) throw bad();

    const customer = await this.find(email);
    if (customer?.status !== 'ACTIVE') throw bad();

    await this.prisma.$transaction(async (tx) => {
      const used = await tx.otpChallenge.updateMany({
        where: { id: challenge.id, consumedAt: null },
        data: { consumedAt: new Date() },
      });
      if (used.count !== 1) throw bad();
      await tx.customer.updateMany({
        where: { id: customer.id, emailVerifiedAt: null },
        data: { emailVerifiedAt: new Date() },
      });
      await this.audit.record(tx, {
        actorType: 'CUSTOMER',
        actorId: customer.id,
        action: 'portal.login',
        entityType: 'customer',
        entityId: customer.id,
      });
    });

    const accessToken = await this.jwt.signAsync(
      { sub: customer.id },
      { secret: portalSecret(this.config), expiresIn: SESSION_SECONDS },
    );
    return { accessToken, expiresIn: SESSION_SECONDS };
  }

  private find(email: string) {
    return this.prisma.customer.findUnique({
      where: { mode_email: { mode: 'LIVE', email } },
      select: { id: true, status: true },
    });
  }

  private hash(email: string, code: string): string {
    return createHmac('sha256', portalSecret(this.config))
      .update(`otp:${email}:${code}`)
      .digest('hex');
  }
}
