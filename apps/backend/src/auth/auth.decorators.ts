import {
  applyDecorators,
  createParamDecorator,
  ExecutionContext,
  SetMetadata,
} from '@nestjs/common';
import type {
  ApiScope,
  AuthenticatedRequest,
  PrincipalKind,
} from './auth.types';
import { ApiBearerAuth, ApiSecurity } from '@nestjs/swagger';
import { ApiStdErrors } from '../common/swagger/api-error';

export const IS_PUBLIC = 'isPublic';
export const ACCESS_RULE = 'accessRule';

export interface AccessRule {
  kind: PrincipalKind | readonly PrincipalKind[];
  roles?: readonly string[];
  apiScope?: ApiScope;
}

export const ANY_PRINCIPAL = [
  'staff',
  'provider',
  'distributor',
] as const satisfies readonly PrincipalKind[];

export const Public = () => SetMetadata(IS_PUBLIC, true);
export const Access = (rule: AccessRule) =>
  applyDecorators(
    SetMetadata(ACCESS_RULE, rule),
    ApiBearerAuth(),
    ...(rule.apiScope ? [ApiSecurity('api-key')] : []),
    ApiStdErrors(401, 403),
  );

export const CurrentPrincipal = createParamDecorator(
  (_: unknown, ctx: ExecutionContext) =>
    ctx.switchToHttp().getRequest<AuthenticatedRequest>().principal,
);
