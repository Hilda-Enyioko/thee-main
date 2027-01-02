import { createHmac, randomUUID } from 'node:crypto';
import request from 'supertest';
import { ClaimCheckService } from '../../src/claims/claim-check.service';
import { CONSENT_VERSION } from '../../src/customers/consent';
import { BachsClient } from '../../src/payments/bachs/bachs.client';
import { IssuanceService } from '../../src/policies/issuance.service';
import { UploadsService } from '../../src/uploads/uploads.service';
import {
  API,
  approveGrant,
  client,
  requestAccess,
  seedOrg,
  uid,
  type Ctx,
  type Seeded,
} from './app';

export const http = (ctx: Ctx) => request(ctx.app.getHttpServer());
export const bachsState = { payoutStatus: 'completed', payoutDown: false };

export function stubExternal(ctx: Ctx) {
  const bachs = ctx.app.get(BachsClient);
  const checkout = (ref: string) => ({
    checkout_id: `chk_${ref}`,
    checkout_url: 'https://checkout.bachs.io/c/test',
    expires_at: new Date(Date.now() + 3_600_000).toISOString(),
  });
  jest
    .spyOn(bachs, 'createCheckout')
    .mockImplementation((_m, i) => Promise.resolve(checkout(i.paymentId)));

  const payouts = new Map<string, object>();
  const call = jest.spyOn(bachs, 'call').mockImplementation((async (
    _m: string,
    path: string,
    opts: { body?: { reference?: string } } = {},
  ) => {
    const ref = opts.body?.reference ?? '';
    if (path === '/v1/checkout-sessions') return checkout(ref);
    if (path === '/v1/accounts') return { id: 'acct_payee' };
    if (path.startsWith('/v1/payouts/destinations')) {
      return {
        items: [
          {
            id: 'pd_1',
            is_usable: true,
            account_name: 'BUYER ONE',
            bank_name: 'Test Bank',
          },
        ],
      };
    }
    if (path.startsWith('/v1/payouts?reference=')) {
      const found = payouts.get(path.split('=')[1]);
      return { items: found ? [found] : [] };
    }
    if (path === '/v1/payouts') {
      if (bachsState.payoutDown) throw new Error('timeout');
      const p = {
        id: `pay_${ref}`,
        status: bachsState.payoutStatus,
        failure_reason: 'Bank declined',
      };
      // a failed payout is not remembered: the next attempt has a new reference anyway
      payouts.set(ref, p);
      return p;
    }
    return { id: 'ok' };
  }) as never);

  const checks = ctx.app.get(ClaimCheckService);
  jest
    .spyOn(checks, 'check')
    .mockImplementation((id) =>
      checks.route(id, { verdict: 'UNAVAILABLE', findings: [] }),
    );
  jest.spyOn(ctx.app.get(UploadsService), 'uploadPdf').mockResolvedValue();
  return { call };
}

export function webhook(ctx: Ctx, event: object) {
  const body = JSON.stringify(event);
  const t = Math.floor(Date.now() / 1000);
  const v1 = createHmac('sha256', 'whsec_test')
    .update(`${t}.${body}`)
    .digest('hex');
  return http(ctx)
    .post(`${API}/webhooks/bachs/sandbox`)
    .set('content-type', 'application/json')
    .set('x-bachs-signature-v2', `t=${t},v1=${v1}`)
    .send(body);
}

export const collected = (ref: string, amount: string) => ({
  id: `evt_${randomUUID()}`,
  type: 'collection.succeeded',
  data: {
    checkout_id: `chk_${ref}`,
    charge_id: `ch_${ref}`,
    status: 'SUCCEEDED',
    currency: 'NGN',
    amount,
    processing_fee: '100.00',
    processing_fee_currency: 'NGN',
  },
});

export async function makeProduct(
  ctx: Ctx,
  token: string,
  type: 'MOTOR' | 'GADGET',
) {
  const c = client(ctx, token);
  const code = `P${uid()}`;
  const made = await c
    .post('/providers/products')
    .send({
      type,
      code,
      name: code,
      terms: { durationMonths: 12, claimDocuments: ['Police report'] },
    })
    .expect(201);
  const productId = made.body.id as string;
  const plan = await c
    .post(`/providers/products/${productId}/plans`)
    .send({
      name: 'Basic',
      coverAmount: '1000000',
      pricingRule: { kind: 'FLAT', premium: '25000' },
    })
    .expect(201);
  await c
    .patch(`/providers/products/${productId}`)
    .send({ status: 'ACTIVE' })
    .expect(200);
  return { productId, planId: plan.body.id as string };
}

/** Quote, sale, payment and issuance through a dealer. */
export async function sell(
  ctx: Ctx,
  prov: Seeded,
  type: 'MOTOR' | 'GADGET',
  email: string,
) {
  const dist = await seedOrg(ctx, 'distributor');
  const { productId, planId } = await makeProduct(ctx, prov.token, type);
  await approveGrant(
    ctx,
    prov.token,
    await requestAccess(ctx, dist.token, productId),
  ).expect(200);
  const auth = { Authorization: `Bearer ${dist.token}` };
  const customer = await http(ctx)
    .put(`${API}/distributors/customers`)
    .set(auth)
    .send({
      email,
      fullName: 'Buyer One',
      consent: { accepted: true, noticeVersion: CONSENT_VERSION },
    })
    .expect(200);
  const risk =
    type === 'MOTOR'
      ? {
          vehicleCategory: 'PRIVATE',
          vehicleValue: '3000000.00',
          yearOfManufacture: 2021,
        }
      : { deviceCategory: 'PHONE', deviceValue: '450000.00' };
  const quote = await client(ctx, dist.token)
    .post('/distributors/quotes')
    .send({ productId, planId, customerId: customer.body.id, risk })
    .expect(201);
  const asset =
    type === 'MOTOR'
      ? {
          make: 'Toyota',
          model: 'Corolla',
          chassisNumber: `1HGCM82633A00${1000 + uid()}`,
          registrationNumber: 'LND123AB',
        }
      : { make: 'Apple', model: 'iPhone', imei: '490154203237518' };
  const sale = await http(ctx)
    .post(`${API}/distributors/policies`)
    .set(auth)
    .set('Idempotency-Key', randomUUID())
    .send({ quoteId: quote.body.id, asset })
    .expect(201);
  const policyId = sale.body.id as string;
  const link = await http(ctx)
    .post(`${API}/distributors/policies/${policyId}/payment`)
    .set(auth)
    .set('Idempotency-Key', randomUUID())
    .expect(201);
  await webhook(ctx, collected(link.body.paymentId, sale.body.premium)).expect(
    200,
  );
  await ctx.app.get(IssuanceService).issue(policyId);
  return { dist, policyId, number: sale.body.number as string };
}

export const claimBody = (policyId: string) => ({
  policyId,
  incidentAt: new Date().toISOString(),
  description: 'Damaged in a collision at a junction yesterday.',
  payout: {
    bankName: 'Test Bank',
    accountNumber: '0123456789',
    accountName: 'Buyer One',
  },
});

export async function attachAndSubmit(ctx: Ctx, base: string, token: string) {
  const c = client(ctx, token);
  await c.post(`${base}/submit`).expect(400); // checklist incomplete
  const ticket = await c.post(`${base}/uploads/sign`).expect(200);
  await c
    .post(`${base}/documents`)
    .send({ item: 'Police report', publicId: ticket.body.fields.public_id })
    .expect(201);
  await c.post(`${base}/submit`).expect(200);
  await ctx.app.get(ClaimCheckService).check(base.split('/').pop()!);
}
