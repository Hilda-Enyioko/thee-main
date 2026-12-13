import { client, createCtx, seedOrg, seedStaff, type Ctx } from './support/app';

describe('staff: suspend, reinstate, adapter', () => {
  let ctx: Ctx;
  beforeAll(async () => {
    ctx = await createCtx();
  });
  afterAll(() => ctx.app.close());

  it('suspend locks the org out immediately; reinstate restores it', async () => {
    const p = await seedOrg(ctx, 'provider');
    const staff = await seedStaff(ctx, 'ADMIN');
    const s = client(ctx, staff.token);
    await s
      .post(`/staff/organisations/provider/${p.orgId}/suspend`)
      .send({})
      .expect(400); // note required
    await s
      .post(`/staff/organisations/provider/${p.orgId}/suspend`)
      .send({ note: 'Regulator review' })
      .expect(200);
    await client(ctx, p.token).get('/providers/me').expect(403);
    await s
      .post(`/staff/organisations/provider/${p.orgId}/suspend`)
      .send({ note: 'again' })
      .expect(409);
    await s
      .post(`/staff/organisations/provider/${p.orgId}/reinstate`)
      .send({})
      .expect(200);
    await client(ctx, p.token).get('/providers/me').expect(200);
  });

  it('only SUPER_ADMIN can switch adapters, and only to a known one', async () => {
    const p = await seedOrg(ctx, 'provider');
    const admin = await seedStaff(ctx, 'ADMIN');
    const root = await seedStaff(ctx, 'SUPER_ADMIN');
    await client(ctx, admin.token)
      .patch(`/staff/providers/${p.orgId}/adapter`)
      .send({ adapterKey: 'sandbox' })
      .expect(403);
    await client(ctx, root.token)
      .patch(`/staff/providers/${p.orgId}/adapter`)
      .send({ adapterKey: 'does-not-exist' })
      .expect(400);
    await client(ctx, root.token)
      .patch(`/staff/providers/${p.orgId}/adapter`)
      .send({ adapterKey: 'sandbox' })
      .expect(200);
  });
});
