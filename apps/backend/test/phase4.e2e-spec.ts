import { randomUUID } from 'node:crypto';
import {
  API,
  client,
  createCtx,
  seedOrg,
  seedStaff,
  stubCloudinary,
  type Ctx,
  type Seeded,
} from './support/app';
import {
  attachAndSubmit,
  bachsState,
  claimBody,
  collected,
  http,
  sell,
  stubExternal,
  webhook,
} from './support/phase45';

describe('phase 4: claims and claim money', () => {
  let ctx: Ctx;
  let prov: Seeded;
  let staff: { token: string };
  let call: jest.SpyInstance;

  beforeAll(async () => {
    ctx = await createCtx();
    stubCloudinary();
    ({ call } = stubExternal(ctx));
    prov = await seedOrg(ctx, 'provider');
    staff = await seedStaff(ctx);
  });
  beforeEach(() => {
    Object.assign(bachsState, { payoutStatus: 'completed', payoutDown: false });
    call.mockClear();
  });
  afterAll(() => ctx.app.close());

  const status = async (id: string) =>
    (await ctx.prisma.claim.findUniqueOrThrow({ where: { id } })).status;
  const transfers = () =>
    call.mock.calls.filter((c) => c[1] === '/v1/transfers').length;
  const release = (id: string) =>
    client(ctx, staff.token)
      .post(`/staff/claims/${id}/release`)
      .send({ payeeVerified: true, repairConfirmed: true });

  async function fundedClaim(type: 'MOTOR' | 'GADGET') {
    const sale = await sell(ctx, prov, type, `buyer-${randomUUID()}@test.dev`);
    const made = await http(ctx)
      .post(`${API}/distributors/claims`)
      .set('Authorization', `Bearer ${sale.dist.token}`)
      .set('Idempotency-Key', randomUUID())
      .send(claimBody(sale.policyId))
      .expect(201);
    const id = made.body.id as string;
    await attachAndSubmit(ctx, `/distributors/claims/${id}`, sale.dist.token);
    const p = client(ctx, prov.token);
    await p
      .post(`/providers/claims/${id}/decision`)
      .send({ decision: 'APPROVED', amount: '2000000.00' })
      .expect(400);
    await p
      .post(`/providers/claims/${id}/decision`)
      .send({ decision: 'APPROVED', amount: '230000.00' })
      .expect(200);
    if (type === 'GADGET') {
      await client(ctx, staff.token)
        .post(`/staff/claims/${id}/repair-redirect`)
        .send({ name: 'FixIt Ikeja', address: '12 Allen Avenue, Ikeja' })
        .expect(200);
    }
    const link = await p.post(`/providers/claims/${id}/payment`).expect(201);
    expect(link.body).toMatchObject({
      claimAmount: '230000.00',
      totalToPay: '232100.00',
    });
    const funding = await ctx.prisma.claimFunding.findFirstOrThrow({
      where: { claimId: id },
    });
    const event = collected(funding.id, '232100.00');
    await webhook(ctx, event).expect(200);
    await webhook(ctx, event).expect(200); // duplicate is a no-op
    expect(await status(id)).toBe('FUNDED');
    return { id, sale };
  }

  const prepare = (id: string, extra: object = {}) =>
    client(ctx, staff.token)
      .post(`/staff/claims/${id}/payee`)
      .send({ bankCode: '044', ...extra })
      .expect(201);

  async function expectBalanced(claimId: string) {
    const held = await ctx.prisma.ledgerEntry.aggregate({
      where: { account: 'CLAIMS_HELD', partyId: claimId },
      _sum: { amount: true },
    });
    const all = await ctx.prisma.ledgerEntry.aggregate({
      _sum: { amount: true },
    });
    expect(held._sum.amount?.toNumber()).toBe(0);
    expect(all._sum.amount?.toNumber()).toBe(0);
  }

  it('motor: filed, approved, funded, paid, receipt visible to all', async () => {
    const { id, sale } = await fundedClaim('MOTOR');
    await release(id).expect(409); // no payee yet
    await prepare(id);
    await release(id).expect(200);
    expect(await status(id)).toBe('SETTLED');
    for (const [base, token] of [
      ['distributors', sale.dist.token],
      ['providers', prov.token],
      ['staff', staff.token],
    ]) {
      await client(ctx, token).get(`/${base}/claims/${id}/receipt`).expect(200);
    }
    await expectBalanced(id);
    const mine = await client(ctx, sale.dist.token)
      .get(`/distributors/claims/${id}`)
      .expect(200);
    expect(mine.body.needsReview).toBeUndefined();
    expect(mine.body.payout.accountNumber).toBe('******6789');
  });

  it('gadget: repair shop payment needs confirmation', async () => {
    const { id } = await fundedClaim('GADGET');
    await prepare(id, {
      shopEmail: 'shop@test.dev',
      shopAccountNumber: '0987654321',
      shopAccountName: 'FixIt Ikeja',
    });
    await client(ctx, staff.token)
      .post(`/staff/claims/${id}/release`)
      .send({ payeeVerified: true })
      .expect(400);
    await release(id).expect(200);
    await expectBalanced(id);
  });

  it('a failed payout reopens, transfers only once, and blocks manual payment', async () => {
    const { id } = await fundedClaim('MOTOR');
    await prepare(id);
    bachsState.payoutStatus = 'failed';
    const failed = await release(id).expect(200);
    expect(failed.body).toEqual({
      status: 'FUNDED',
      payoutError: 'Bank declined',
    });
    await client(ctx, staff.token)
      .post(`/staff/claims/${id}/payout`)
      .send({
        receiptPublicId: 'x',
        reference: 'MANUAL-1',
        payeeVerified: true,
      })
      .expect(409);
    bachsState.payoutStatus = 'completed';
    await release(id).expect(200);
    expect(transfers()).toBe(1);
    await expectBalanced(id);
  });

  it('an uncertain payout stays PAYING until the webhook retries it', async () => {
    const { id } = await fundedClaim('MOTOR');
    await prepare(id);
    bachsState.payoutDown = true;
    await release(id).expect(503);
    expect(await status(id)).toBe('PAYING');
    await release(id).expect(409);
    bachsState.payoutDown = false;
    const claim = await ctx.prisma.claim.findUniqueOrThrow({ where: { id } });
    await webhook(ctx, {
      id: 'evt_paid',
      type: 'payout.paid',
      data: { reference: claim.payoutRef },
    }).expect(200);
    expect(await status(id)).toBe('SETTLED');
    expect(transfers()).toBe(1);
  });

  it('a failed premium payment sends one reminder', async () => {
    // same sale flow as sell(), stopped before payment
    const sale = await sell(ctx, prov, 'MOTOR', 'dunning@test.dev');
    await ctx.prisma.policy.update({
      where: { id: sale.policyId },
      data: { status: 'PENDING_PAYMENT' },
    });
    const payment = await ctx.prisma.payment.findFirstOrThrow({
      where: { policyId: sale.policyId },
    });
    const before = ctx.mail.sent.length;
    for (const eventId of ['evt_f1', 'evt_f2']) {
      await webhook(ctx, {
        id: eventId,
        type: 'collection.failed',
        data: { checkout_id: payment.checkoutId },
      }).expect(200);
    }
    expect(ctx.mail.sent.length).toBe(before + 1);
  });
});
