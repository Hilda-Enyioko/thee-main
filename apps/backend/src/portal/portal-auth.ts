import {
  applyDecorators,
  CanActivate,
  createParamDecorator,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { ApiBearerAuth } from '@nestjs/swagger';
import type { Request } from 'express';
import { createHmac } from 'node:crypto';
import { Public } from '../auth/auth.decorators';
import type { Env } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';

export type CustomerPrincipal = { id: string; email: string };
type PortalRequest = Request & { customer: CustomerPrincipal };

export const portalSecret = (config: ConfigService<Env, true>): string =>
  createHmac('sha256', config.get('JWT_ACCESS_SECRET', { infer: true }))
    .update('portal')
    .digest('base64url');

@Injectable()
export class CustomerGuard implements CanActivate {
  constructor(
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest<PortalRequest>();
    const [scheme, token] = req.headers.authorization?.split(' ') ?? [];
    if (scheme !== 'Bearer' || !token) throw new UnauthorizedException();
    let sub: string;
    try {
      const payload = await this.jwt.verifyAsync<{ sub: string }>(token, {
        secret: portalSecret(this.config),
      });
      sub = payload.sub;
    } catch {
      throw new UnauthorizedException();
    }
    const c = await this.prisma.customer.findFirst({
      where: { id: sub, mode: 'LIVE', status: 'ACTIVE' },
      select: { id: true, email: true },
    });
    if (!c) throw new UnauthorizedException();
    req.customer = c;
    return true;
  }
}

/** Skips the partner guard and applies the customer guard. Use at class level. */
export const PortalAuth = () =>
  applyDecorators(Public(), UseGuards(CustomerGuard), ApiBearerAuth());

export const CurrentCustomer = createParamDecorator(
  (_: unknown, ctx: ExecutionContext) =>
    ctx.switchToHttp().getRequest<PortalRequest>().customer,
);
