import type { Request } from 'express';
import type {
  KeyMode,
  OrgUserRole,
  PartnerStatus,
  StaffRole,
} from '../generated/prisma/client';

export type ApiScope =
  | 'catalogue:read'
  | 'customers:read'
  | 'customers:write'
  | 'quotes:read'
  | 'quotes:write'
  | 'policies:read'
  | 'policies:write'
  | 'payments:write'
  | 'claims:read'
  | 'claims:write';

export type ApiKeyContext = {
  id: string;
  mode: KeyMode;
  scopes: readonly string[];
};

export type StaffPrincipal = { kind: 'staff'; id: string; role: StaffRole };
export type ProviderPrincipal = {
  kind: 'provider';
  id: string;
  role: OrgUserRole;
  orgId: string;
  orgStatus: PartnerStatus;
};
export type DistributorPrincipal = {
  kind: 'distributor';
  id: string;
  role: OrgUserRole;
  orgId: string;
  orgStatus: PartnerStatus;
  apiKey?: ApiKeyContext;
};

export type Principal =
  StaffPrincipal | ProviderPrincipal | DistributorPrincipal;
export type PrincipalKind = Principal['kind'];

// Dashboard users always work on live data.
export const modeOf = (p: DistributorPrincipal): KeyMode =>
  p.apiKey?.mode ?? 'LIVE';

export interface TokenPayload {
  sub: string;
  kind: PrincipalKind;
  tv: number;
  typ: 'access' | 'refresh';
}

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
}

export interface AuthenticatedRequest extends Request {
  principal: Principal;
}
