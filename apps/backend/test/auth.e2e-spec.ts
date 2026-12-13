import { Controller, Get } from '@nestjs/common';
import {
  client,
  createCtx,
  PASSWORD,
  seedOrg,
  seedStaff,
  type Ctx,
} from './support/app';

@Controller('test-bare') // no @Public, no @Access
class BareController {
  @Get() get() {
    return 'x';
  }
}

describe('auth', () => {
  let ctx: Ctx;
  beforeAll(async () => {
    ctx = await createCtx([BareController]);
  });
  afterAll(() => ctx.app.close());
  const post = (p: string) => client(ctx).post(p);

  it('denies by default: a route with no rule is 403 when authenticated, 401 when not', async () => {
    const p = await seedOrg(ctx, 'provider');
    await client(ctx, p.token).get('/test-bare').expect(403);
    await client(ctx).get('/test-bare').expect(401);
  });

  it('logs in and returns a token pair', async () => {
    const p = await seedOrg(ctx, 'provider');
    const res = await post('/auth/provider/login')
      .send({ email: p.email, password: PASSWORD })
      .expect(200);
    expect(res.body).toEqual({
      accessToken: expect.any(String),
      refreshToken: expect.any(String),
      expiresIn: 900,
    });
  });

  it('gives the same 401 for a wrong password, an unknown email and the wrong portal', async () => {
    const p = await seedOrg(ctx, 'provider');
    const bad = await post('/auth/provider/login')
      .send({ email: p.email, password: 'wrong-password' })
      .expect(401);
    const none = await post('/auth/provider/login')
      .send({ email: 'ghost@test.dev', password: PASSWORD })
      .expect(401);
    await post('/auth/distributor/login')
      .send({ email: p.email, password: PASSWORD })
      .expect(401);
    expect(bad.body.message).toBe(none.body.message);
  });

  it('refresh issues a new pair; token types cannot be swapped', async () => {
    const p = await seedOrg(ctx, 'provider');
    const t = (
      await post('/auth/provider/login').send({
        email: p.email,
        password: PASSWORD,
      })
    ).body;
    await post('/auth/refresh')
      .send({ refreshToken: t.refreshToken })
      .expect(200);
    await post('/auth/refresh')
      .send({ refreshToken: t.accessToken })
      .expect(401);
    await client(ctx, t.refreshToken).get('/providers/me').expect(401);
  });

  it('enforces portal kind and role', async () => {
    const prov = await seedOrg(ctx, 'provider');
    const member = await seedOrg(ctx, 'provider', { role: 'MEMBER' });
    const dist = await seedOrg(ctx, 'distributor');
    const staff = await seedStaff(ctx);
    await client(ctx, dist.token).get('/providers/me').expect(403);
    await client(ctx, staff.token).get('/providers/me').expect(403);
    await client(ctx, prov.token).get('/providers/me').expect(200);
    await client(ctx, member.token).post('/providers/kyc').send({}).expect(403); // ADMIN-only route
  });

  it('rejects deactivated users, suspended orgs and bumped token versions', async () => {
    const a = await seedOrg(ctx, 'provider');
    await ctx.prisma.providerUser.update({
      where: { id: a.userId },
      data: { status: 'DEACTIVATED' },
    });
    expect([401, 403]).toContain(
      (await client(ctx, a.token).get('/providers/me')).status,
    );
    await post('/auth/provider/login')
      .send({ email: a.email, password: PASSWORD })
      .expect(403);

    const b = await seedOrg(ctx, 'provider');
    await ctx.prisma.provider.update({
      where: { id: b.orgId },
      data: { status: 'SUSPENDED' },
    });
    await client(ctx, b.token).get('/providers/me').expect(403);
    await post('/auth/provider/login')
      .send({ email: b.email, password: PASSWORD })
      .expect(403);

    const s = await seedStaff(ctx);
    await ctx.prisma.staffUser.update({
      where: { id: s.userId },
      data: { tokenVersion: { increment: 1 } },
    });
    await client(ctx, s.token).get('/staff/accounts').expect(401);
  });
});
