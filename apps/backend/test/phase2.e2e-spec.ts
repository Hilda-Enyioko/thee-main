import request from 'supertest';
import {
  API,
  approveGrant,
  client,
  createCtx,
  makeActiveProduct,
  requestAccess,
  seedOrg,
  type Ctx,
} from './support/app';

const customer = {
  email: 'buyer@test.dev',
  fullName: 'Buyer One',
  consent: { accepted: true, noticeVersion: '2026-12' },
};
const risk = {
  vehicleCategory: 'PRIVATE',
  vehicleValue: '3000000.00',
  yearOfManufacture: 2021,
};

describe('phase 2', () => {
  let ctx: Ctx;
  beforeAll(async () => {
    ctx = await createCtx();
  });
  afterAll(() => ctx.app.close());

  async function setup() {
    const prov = await seedOrg(ctx, 'provider');
    const dist = await seedOrg(ctx, 'distributor');
    const product = await makeActiveProduct(ctx, prov.token);
    const grantId = await requestAccess(ctx, dist.token, product.productId);
    await approveGrant(ctx, prov.token, grantId).expect(200);
    return { dist, ...product };
  }

  it('dashboard user quotes a customer', async () => {
    const { dist, productId, planId } = await setup();
    const c = client(ctx, dist.token);
    const saved = await request(ctx.app.getHttpServer())
      .put(`${API}/distributors/customers`)
      .set('Authorization', `Bearer ${dist.token}`)
      .send(customer)
      .expect(200);
    await c
      .post('/distributors/quotes')
      .send({ productId, planId, customerId: saved.body.id, risk })
      .expect(201);
  });

  it('API key works only where allowed, and dies on revoke', async () => {
    const { dist } = await setup();
    const c = client(ctx, dist.token);
    const made = await c
      .post('/distributors/api-keys')
      .send({ mode: 'SANDBOX' })
      .expect(201);
    const withKey = (path: string) =>
      request(ctx.app.getHttpServer())
        .get(API + path)
        .set('x-api-key', made.body.key as string);

    await withKey('/distributors/customers').expect(200);
    await withKey('/distributors/me').expect(403);
    await c.post(`/distributors/api-keys/${made.body.id}/revoke`).expect(204);
    await withKey('/distributors/customers').expect(401);
  });
});
