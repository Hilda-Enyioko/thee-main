import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ACCESS_RULE, AccessRule, IS_PUBLIC } from './auth.decorators';
import { AuthService } from './auth.service';
import type { AuthenticatedRequest, Principal } from './auth.types';
import { ApiKeysService } from '../api-keys/api-keys.service';

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly auth: AuthService,
    private readonly apiKeys: ApiKeysService,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const targets = [ctx.getHandler(), ctx.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets)) {
      return true;
    }

    const req = ctx.switchToHttp().getRequest<AuthenticatedRequest>();
    const principal = await this.resolve(req);
    req.principal = principal;

    const rule = this.reflector.getAllAndOverride<AccessRule | undefined>(
      ACCESS_RULE,
      targets,
    );
    if (!rule) throw new ForbiddenException();

    const kinds = typeof rule.kind === 'string' ? [rule.kind] : rule.kind;
    if (!kinds.includes(principal.kind)) throw new ForbiddenException();
    if (rule.roles && !rule.roles.includes(principal.role)) {
      throw new ForbiddenException();
    }
    if (principal.kind === 'distributor' && principal.apiKey) {
      const { scopes } = principal.apiKey;
      if (!rule.apiScope || !scopes.includes(rule.apiScope)) {
        throw new ForbiddenException('This API key cannot call this endpoint');
      }
    }
    return true;
  }

  private resolve(req: AuthenticatedRequest): Promise<Principal> {
    const key = req.headers['x-api-key'];
    if (typeof key === 'string') return this.apiKeys.authenticate(key);

    const [scheme, token] = req.headers.authorization?.split(' ') ?? [];
    if (scheme !== 'Bearer' || !token) throw new UnauthorizedException();
    return this.auth.authenticate(token);
  }
}
