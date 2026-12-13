import {
  client,
  createCtx,
  makeActiveProduct,
  requestAccess,
  seedOrg,
  type Ctx,
  type Seeded,
} from './support/app';

describe('tenant isolation', () => {
  let ctx: Ctx;
  let a: Seeded, b: Seeded, d: Seeded, e: Seeded;
  let productId: string, planId: string, grantId: string;

  beforeAll(async () => {
    ctx = await createCtx();
    [a, b] = [await seedOrg(ctx, 'provider'), await seedOrg(ctx, 'provider')];
    [d, e] = [
      await seedOrg(ctx, 'distributor'),
      await seedOrg(ctx, 'distributor'),
    ];
    ({ productId, planId } = await makeActiveProduct(ctx, a.token));
    grantId = await requestAccess(ctx, d.token, productId);
  });
  afterAll(() => ctx.app.close());

  it("provider B cannot see or change provider A's products", async () => {
    const cb = client(ctx, b.token);
    expect((await cb.get('/providers/products')).body).toEqual([]);
    await cb.get(`/providers/products/${productId}`).expect(404);
    await cb
      .patch(`/providers/products/${productId}`)
      .send({ name: 'Hijacked' })
      .expect(404);
    await cb
      .post(`/providers/products/${productId}/plans`)
      .send({
        name: 'x',
        coverAmount: '1',
        pricingRule: { kind: 'FLAT', premium: '1' },
      })
      .expect(404);
    await cb
      .patch(`/providers/products/${productId}/plans/${planId}`)
      .send({ active: false })
      .expect(404);
  });

  it("provider B cannot see or act on A's grants; A can (control)", async () => {
    expect(
      (await client(ctx, b.token).get('/providers/access-requests')).body.total,
    ).toBe(0);
    expect(
      (await client(ctx, a.token).get('/providers/access-requests')).body.total,
    ).toBe(1);
    await client(ctx, b.token)
      .patch(`/providers/access-requests/${grantId}`)
      .send({ decision: 'APPROVED', commissionBps: 500 })
      .expect(404);
    await client(ctx, b.token)
      .post(`/providers/access-requests/${grantId}/revoke`)
      .send({})
      .expect(404);
  });

  it("distributor E cannot see distributor D's requests", async () => {
    expect(
      (await client(ctx, e.token).get('/distributors/access-requests')).body
        .total,
    ).toBe(0);
    expect(
      (await client(ctx, d.token).get('/distributors/access-requests')).body
        .total,
    ).toBe(1);
  });

  it('a distributor cannot approve or revoke its own request', async () => {
    await client(ctx, d.token)
      .patch(`/providers/access-requests/${grantId}`)
      .send({ decision: 'APPROVED', commissionBps: 9000 })
      .expect(403);
    await client(ctx, d.token)
      .post(`/providers/access-requests/${grantId}/revoke`)
      .send({})
      .expect(403);
    expect(
      (
        await ctx.prisma.distributorAccessGrant.findUniqueOrThrow({
          where: { id: grantId },
        })
      ).status,
    ).toBe('PENDING');
  });
});
