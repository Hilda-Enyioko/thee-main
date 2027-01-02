import { createHmac, randomUUID } from 'node:crypto';
import request from 'supertest';
import { BachsClient } from '../src/payments/bachs/bachs.client';
import { IssuanceService } from '../src/policies/issuance.service';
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

describe('phase 3: sell, pay, issue', () => {
  let ctx: Ctx;
  beforeAll(async () => {
    ctx = await createCtx();
    jest
      .spyOn(ctx.app.get(BachsClient), 'createCheckout')
      .mockImplementation((_mode, i) =>
        Promise.resolve({
          checkout_id: `chk_${i.paymentId}`,
          checkout_url: 'https://checkout.bachs.io/c/test',
          expires_at: new Date(Date.now() + 3_600_000).toISOString(),
        }),
      );
  });
  afterAll(() => ctx.app.close());

  const webhook = (body: string, secret: string) => {
    const t = Math.floor(Date.now() / 1000);
    const v1 = createHmac('sha256', secret)
      .update(`${t}.${body}`)
      .digest('hex');
    return request(ctx.app.getHttpServer())
      .post(`${API}/webhooks/bachs/sandbox`)
      .set('content-type', 'application/json')
      .set('x-bachs-signature-v2', `t=${t},v1=${v1}`)
      .send(body);
  };

  it('issues a motor policy once, with a balanced ledger', async () => {
    const prov = await seedOrg(ctx, 'provider');
    const dist = await seedOrg(ctx, 'distributor');
    const { productId, planId } = await makeActiveProduct(ctx, prov.token);
    await approveGrant(
      ctx,
      prov.token,
      await requestAccess(ctx, dist.token, productId),
    ).expect(200);
    const auth = { Authorization: `Bearer ${dist.token}` };
    const http = () => request(ctx.app.getHttpServer());

    const customer = await http()
      .put(`${API}/distributors/customers`)
      .set(auth)
      .send({
        email: 'buyer@test.dev',
        fullName: 'Buyer One',
        consent: { accepted: true, noticeVersion: '2026-12' },
      })
      .expect(200);
    const risk = {
      vehicleCategory: 'PRIVATE',
      vehicleValue: '3000000.00',
      yearOfManufacture: 2021,
    };
    const quote = await client(ctx, dist.token)
      .post('/distributors/quotes')
      .send({ productId, planId, customerId: customer.body.id, risk })
      .expect(201);

    const sale = {
      quoteId: quote.body.id,
      asset: {
        make: 'Toyota',
        model: 'Corolla',
        chassisNumber: '1HGCM82633A004352',
        registrationNumber: 'LND123AB',
      },
    };
    const key = randomUUID();
    const sell = () =>
      http()
        .post(`${API}/distributors/policies`)
        .set(auth)
        .set('Idempotency-Key', key)
        .send(sale);
    const first = await sell().expect(201);
    expect((await sell().expect(201)).body.id).toBe(first.body.id);

    const policyId = first.body.id as string;
    const link = await http()
      .post(`${API}/distributors/policies/${policyId}/payment`)
      .set(auth)
      .set('Idempotency-Key', randomUUID())
      .expect(201);

    const event = JSON.stringify({
      id: 'evt_1',
      type: 'collection.succeeded',
      data: {
        checkout_id: `chk_${link.body.paymentId}`,
        charge_id: 'ch_1',
        status: 'SUCCEEDED',
        currency: 'NGN',
        amount: first.body.premium,
        processing_fee: '100.00',
        processing_fee_currency: 'NGN',
      },
    });
    await webhook(event, 'wrong').expect(400);
    await webhook(event, 'whsec_test').expect(200);
    await webhook(event, 'whsec_test').expect(200); // duplicate is a no-op
    await ctx.app.get(IssuanceService).issue(policyId);

    await client(ctx)
      .get(`/public/policies/${first.body.number}`)
      .expect(200)
      .expect((r) => expect(r.body.status).toBe('ACTIVE'));
    const total = await ctx.prisma.ledgerEntry.aggregate({
      _sum: { amount: true },
    });
    expect(total._sum.amount?.toNumber()).toBe(0);
    expect(await ctx.prisma.ledgerTransaction.count()).toBe(2);
  });
});
