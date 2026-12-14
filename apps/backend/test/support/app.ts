import type { INestApplication, Type } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { v2 as cloudinary } from 'cloudinary';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import { PasswordService } from '../../src/auth/password.service';
import type {
  OrgUserRole,
  PartnerStatus,
  StaffRole,
} from '../../src/generated/prisma/client';
import { NotificationsService } from '../../src/notifications/notifications.service';
import { PrismaService } from '../../src/prisma/prisma.service';
import { REQUIRED_KYC_KINDS } from '../../src/uploads/uploads.constants';

export const API = '/api/v1';
export const PASSWORD = 'Sup3r-secret-pw';
export type OrgKind = 'provider' | 'distributor';

export const TERMS = { durationMonths: 12 };
export const KYC_DETAILS = {};
export const PLAN = {
  name: 'Basic',
  coverAmount: '1000000',
  pricingRule: { kind: 'FLAT', premium: '25000' },
};

export class FakeNotifications {
  sent: { name: string; data: unknown }[] = [];
  enqueue(name: string, data: unknown) {
    this.sent.push({ name, data });
    return Promise.resolve();
  }
  last<T = Record<string, unknown>>(name: string): T | undefined {
    return this.sent.filter((s) => s.name === name).at(-1)?.data as
      T | undefined;
  }
}

export interface Ctx {
  app: INestApplication<App>;
  prisma: PrismaService;
  mail: FakeNotifications;
  hash: string;
}

export async function createCtx(controllers: Type[] = []): Promise<Ctx> {
  const mail = new FakeNotifications();
  const ref = await Test.createTestingModule({
    imports: [AppModule],
    controllers,
  })
    .overrideProvider(NotificationsService)
    .useValue(mail)
    .compile();
  const app = ref.createNestApplication<INestApplication<App>>({
    rawBody: true,
  });
  configureApp(app);
  await app.init();
  const prisma = app.get(PrismaService);
  const tables = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  await prisma.$executeRawUnsafe(
    `TRUNCATE ${tables.map((t) => `"${t.tablename}"`).join(', ')} RESTART IDENTITY CASCADE`,
  );
  return {
    app,
    prisma,
    mail,
    hash: await app.get(PasswordService).hash(PASSWORD),
  };
}

export function client(ctx: Ctx, token?: string) {
  const make = (m: 'get' | 'post' | 'patch') => (path: string) => {
    const r = request(ctx.app.getHttpServer())[m](API + path);
    return token ? r.set('Authorization', `Bearer ${token}`) : r;
  };
  return { get: make('get'), post: make('post'), patch: make('patch') };
}

export async function login(
  ctx: Ctx,
  kind: OrgKind | 'staff',
  email: string,
  password = PASSWORD,
): Promise<string> {
  const res = await client(ctx)
    .post(`/auth/${kind}/login`)
    .send({ email, password })
    .expect(200);
  return res.body.accessToken as string;
}

let counter = 0;
export const uid = () => ++counter;
export interface Seeded {
  orgId: string;
  userId: string;
  email: string;
  token: string;
}

export async function seedStaff(ctx: Ctx, role: StaffRole = 'SUPER_ADMIN') {
  const email = `staff${uid()}@test.dev`;
  const u = await ctx.prisma.staffUser.create({
    data: { email, fullName: 'Staff', role, passwordHash: ctx.hash },
  });
  return { userId: u.id, email, token: await login(ctx, 'staff', email) };
}

export async function seedOrg(
  ctx: Ctx,
  kind: OrgKind,
  o: { status?: PartnerStatus; role?: OrgUserRole } = {},
): Promise<Seeded> {
  const i = uid();
  const email = `${kind}${i}@test.dev`;
  const org = {
    legalName: `${kind} ${i} Ltd`,
    rcNumber: `RC${i}`,
    email: `org${i}@test.dev`,
    phone: '08000000000',
    status: o.status ?? 'APPROVED',
  };
  const user = {
    email,
    fullName: 'Admin',
    passwordHash: ctx.hash,
    role: o.role ?? 'ADMIN',
  };
  const row =
    kind === 'provider'
      ? await ctx.prisma.provider.create({
          data: { ...org, users: { create: user } },
          include: { users: true },
        })
      : await ctx.prisma.distributor.create({
          data: { ...org, type: 'API_PARTNER', users: { create: user } },
          include: { users: true },
        });
  return {
    orgId: row.id,
    userId: row.users[0].id,
    email,
    token: await login(ctx, kind, email),
  };
}

export async function addOrgUser(
  ctx: Ctx,
  kind: OrgKind,
  orgId: string,
  role: OrgUserRole = 'ADMIN',
): Promise<Seeded> {
  const email = `${kind}${uid()}@test.dev`;
  const data = { email, fullName: 'Teammate', passwordHash: ctx.hash, role };
  const u =
    kind === 'provider'
      ? await ctx.prisma.providerUser.create({
          data: { ...data, providerId: orgId },
        })
      : await ctx.prisma.distributorUser.create({
          data: { ...data, distributorId: orgId },
        });
  return { orgId, userId: u.id, email, token: await login(ctx, kind, email) };
}

export const activeAdmins = (ctx: Ctx, kind: OrgKind, orgId: string) =>
  kind === 'provider'
    ? ctx.prisma.providerUser.count({
        where: { providerId: orgId, role: 'ADMIN', status: 'ACTIVE' },
      })
    : ctx.prisma.distributorUser.count({
        where: { distributorId: orgId, role: 'ADMIN', status: 'ACTIVE' },
      });

export const onboardBody = (kind: OrgKind) => {
  const i = uid();
  return {
    legalName: `Acme ${i} Ltd`,
    rcNumber: `RC-ONB-${i}`,
    email: `acme${i}@test.dev`,
    phone: '08012345678',
    ...(kind === 'distributor' && { type: 'API_PARTNER', city: 'Lagos' }),
    admin: {
      fullName: 'Ada Admin',
      email: `ada${i}@test.dev`,
      password: PASSWORD,
    },
  };
};

/** Cloudinary is only ever asked "does this file exist?". Stub that one call. */
export const stubCloudinary = () =>
  jest
    .spyOn(cloudinary.api, 'resource')
    .mockResolvedValue({ bytes: 2048, format: 'pdf' } as never);

/** Uses the real signing endpoint, so public ids are exactly what the server issues. */
export async function signDocs(ctx: Ctx, kind: OrgKind, token: string) {
  const docs: { kind: string; publicId: string }[] = [];
  for (const k of REQUIRED_KYC_KINDS) {
    const res = await client(ctx, token)
      .post(`/${kind}s/uploads/sign`)
      .send({ kind: k })
      .expect(200);
    docs.push({ kind: k, publicId: res.body.fields.public_id as string });
  }
  return docs;
}
export const postKyc = (
  ctx: Ctx,
  kind: OrgKind,
  token: string,
  documents: unknown[],
) =>
  client(ctx, token)
    .post(`/${kind}s/kyc`)
    .send({ details: KYC_DETAILS, documents });

export async function makeActiveProduct(ctx: Ctx, providerToken: string) {
  const c = client(ctx, providerToken);
  const code = `P${uid()}`;
  const created = await c
    .post('/providers/products')
    .send({ type: 'MOTOR', code, name: code, terms: TERMS })
    .expect(201);
  const productId = created.body.id as string;
  const plan = await c
    .post(`/providers/products/${productId}/plans`)
    .send(PLAN)
    .expect(201);
  await c
    .patch(`/providers/products/${productId}`)
    .send({ status: 'ACTIVE' })
    .expect(200);
  return { productId, planId: plan.body.id as string };
}

export async function requestAccess(
  ctx: Ctx,
  distToken: string,
  productId: string,
): Promise<string> {
  const res = await client(ctx, distToken)
    .post('/distributors/access-requests')
    .send({ productId })
    .expect(201);
  return res.body.id as string;
}
export const approveGrant = (ctx: Ctx, provToken: string, id: string) =>
  client(ctx, provToken)
    .patch(`/providers/access-requests/${id}`)
    .send({ decision: 'APPROVED', commissionBps: 500 });
