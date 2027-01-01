import { Injectable } from '@nestjs/common';
import type { Principal } from '../auth/auth.types';
import type { ActorType, Prisma } from '../generated/prisma/client';

export interface AuditEntry {
  actorType: ActorType;
  actorId?: string;
  action: string;
  entityType: string;
  entityId: string;
  before?: Prisma.InputJsonValue;
  after?: Prisma.InputJsonValue;
}

export function actorOf(p: Principal): {
  actorType: ActorType;
  actorId: string;
} {
  if (p.kind === 'staff') return { actorType: 'STAFF', actorId: p.id };
  if (p.kind === 'provider') {
    return { actorType: 'PROVIDER_USER', actorId: p.id };
  }
  return p.apiKey
    ? { actorType: 'API_KEY', actorId: p.apiKey.id }
    : { actorType: 'DISTRIBUTOR_USER', actorId: p.id };
}

export type Actor = { actorType: ActorType; actorId: string };

export const toActor = (a: Principal | Actor): Actor =>
  'actorType' in a ? a : actorOf(a);

@Injectable()
export class AuditService {
  async record(tx: Prisma.TransactionClient, e: AuditEntry): Promise<void> {
    await tx.auditLog.create({ data: e });
  }
}
