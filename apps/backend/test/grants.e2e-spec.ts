import {
  approveGrant,
  client,
  createCtx,
  makeActiveProduct,
  requestAccess,
  seedOrg,
  seedStaff,
  type Ctx,
} from './support/app';

describe('access grants', () => {
  let ctx: Ctx;
  beforeAll(async () => {
    ctx = await createCtx();
  });
  afterAll(() => ctx.app.close());

  async function setup() {
    const prov = await seedOrg(ctx, 'provider');
    const dist = await seedOrg(ctx, 'distributor');
    const { productId } = await makeActiveProduct(ctx, prov.token);
    return {
      prov,
      dist,
      productId,
      grantId: await requestAccess(ctx, dist.token, productId),
    };
  }

  it('a revoked grant cannot be re-approved, re-revoked or re-requested', async () => {
    const { prov, dist, productId, grantId } = await setup();
    const staff = await seedStaff(ctx, 'ADMIN');
    await approveGrant(ctx, prov.token, grantId).expect(200);
    await client(ctx, prov.token)
      .post(`/providers/access-requests/${grantId}/revoke`)
      .send({ note: 'Breach' })
      .expect(200);

    await approveGrant(ctx, prov.token, grantId).expect(409);
    await client(ctx, prov.token)
      .post(`/providers/access-requests/${grantId}/revoke`)
      .send({})
      .expect(409);
    await client(ctx, staff.token)
      .post(`/staff/distributor-access/${grantId}/revoke`)
      .send({})
      .expect(409);
    await client(ctx, dist.token)
      .post('/distributors/access-requests')
      .send({ productId })
      .expect(409);

    const cat = await client(ctx, dist.token)
      .get('/distributors/catalogue')
      .expect(200);
    expect(
      cat.body.find((p: { id: string }) => p.id === productId).accessStatus,
    ).toBe('REVOKED');
  });

  it('staff can revoke any grant', async () => {
    const { prov, grantId } = await setup();
    await approveGrant(ctx, prov.token, grantId).expect(200);
    const staff = await seedStaff(ctx, 'ADMIN');
    await client(ctx, staff.token)
      .post(`/staff/distributor-access/${grantId}/revoke`)
      .send({ note: 'Compliance' })
      .expect(200);
  });

  it('contrast: a rejected request CAN be re-requested', async () => {
    const { prov, dist, productId, grantId } = await setup();
    await client(ctx, prov.token)
      .patch(`/providers/access-requests/${grantId}`)
      .send({ decision: 'REJECTED', note: 'No' })
      .expect(200);
    await client(ctx, dist.token)
      .post('/distributors/access-requests')
      .send({ productId })
      .expect(201);
  });
});
