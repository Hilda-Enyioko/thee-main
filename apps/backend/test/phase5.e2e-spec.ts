import { randomUUID } from 'node:crypto';
import { CONSENT_VERSION } from '../src/customers/consent';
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
  claimBody,
  http,
  sell,
  stubExternal,
} from './support/phase45';

const EMAIL = 'portal@test.dev';

describe('phase 5: customer portal and open items', () => {
  let ctx: Ctx;
  let prov: Seeded;
  let motor: Awaited<ReturnType<typeof sell>>;
  let gadget: Awaited<ReturnType<typeof sell>>;
  let other: Awaited<ReturnType<typeof sell>>;
  let token: string;

  const requestCode = (email: string) =>
    client(ctx).post('/portal/otp/request').send({ email }).expect(200);
  const verify = (email: string, code: string) =>
    client(ctx).post('/portal/otp/verify').send({ email, code });
  type MailData = { subject?: string; text?: string };

  const codeMails = () =>
    ctx.mail.sent.filter(
      (m) =>
        (m.data as MailData | undefined)?.subject ===
        'Your TheeInsurance sign-in code',
    );

  const latestCode = () => {
    const text = (codeMails().at(-1)?.data as MailData | undefined)?.text ?? '';
    const match = /\d{6}/.exec(text);
    if (!match) throw new Error('Expected 6-digit OTP code in email');
    return match[0];
  };

  async function signIn(email: string) {
    await ctx.prisma.otpChallenge.deleteMany({ where: { email } }); // skip the resend wait
    await requestCode(email);
    const code = latestCode();
    const res = await verify(email, code).expect(200);
    await verify(email, code).expect(401); // single use
    return res.body.accessToken as string;
  }

  beforeAll(async () => {
    ctx = await createCtx();
    stubCloudinary();
    stubExternal(ctx);
    prov = await seedOrg(ctx, 'provider');
    motor = await sell(ctx, prov, 'MOTOR', EMAIL);
    gadget = await sell(ctx, prov, 'GADGET', EMAIL);
    other = await sell(ctx, prov, 'MOTOR', 'other@test.dev');
    token = await signIn(EMAIL);
  });
  afterAll(() => ctx.app.close());

  it('does not reveal unknown emails and limits resends', async () => {
    const before = codeMails().length;
    const a = await requestCode('ghost@test.dev');
    await requestCode('other@test.dev');
    const b = await requestCode('other@test.dev');
    expect(a.body).toEqual(b.body);
    expect(codeMails().length).toBe(before + 1);
  });

  it('kills a code after five wrong tries, and expires it', async () => {
    const email = 'other@test.dev';
    await ctx.prisma.otpChallenge.deleteMany({ where: { email } });
    await requestCode(email);
    const code = latestCode();
    const wrong = code === '000000' ? '111111' : '000000';
    for (let i = 0; i < 5; i += 1) await verify(email, wrong).expect(401);
    await verify(email, code).expect(401);

    await ctx.prisma.otpChallenge.deleteMany({ where: { email } });
    await requestCode(email);
    const late = latestCode();
    await ctx.prisma.otpChallenge.updateMany({
      where: { email },
      data: { expiresAt: new Date(0) },
    });
    await verify(email, late).expect(401);
  });

  it('shows policies from every distributor, and only their own', async () => {
    const list = await client(ctx, token).get('/portal/policies').expect(200);
    expect(list.body.items.map((p: { id: string }) => p.id).sort()).toEqual(
      [motor.policyId, gadget.policyId].sort(),
    );
    expect(list.body.items[0].commissionBps).toBeUndefined();
    await client(ctx, token)
      .get(`/portal/policies/${other.policyId}`)
      .expect(404);
  });

  it('keeps portal and partner tokens apart', async () => {
    await client(ctx, token).get('/distributors/policies').expect(401);
    await client(ctx, motor.dist.token).get('/portal/policies').expect(401);
    await client(ctx).get('/portal/policies').expect(401);
  });

  it('files a claim, tracks its status, and hides it from others', async () => {
    const made = await http(ctx)
      .post(`${API}/portal/claims`)
      .set('Authorization', `Bearer ${token}`)
      .set('Idempotency-Key', randomUUID())
      .send(claimBody(motor.policyId))
      .expect(201);
    expect(made.body).toMatchObject({
      channel: 'PORTAL',
      status: 'AWAITING_DOCUMENTS',
    });
    const id = made.body.id as string;
    await attachAndSubmit(ctx, `/portal/claims/${id}`, token);
    const get = () =>
      client(ctx, token).get(`/portal/claims/${id}`).expect(200);
    expect((await get()).body.status).toBe('WITH_PROVIDER');
    await client(ctx, prov.token)
      .post(`/providers/claims/${id}/decision`)
      .send({ decision: 'DECLINED', note: 'Excluded incident' })
      .expect(200);
    expect((await get()).body).toMatchObject({
      status: 'DECLINED',
      decisionNote: 'Excluded incident',
    });
    const stranger = await signIn('other@test.dev');
    await client(ctx, stranger).get(`/portal/claims/${id}`).expect(404);
  });

  it('handles a support request end to end', async () => {
    const c = client(ctx, token);
    const body = {
      subject: 'Name is wrong',
      message: 'Please correct the name on my certificate.',
    };
    await c
      .post('/portal/support')
      .send({ ...body, policyId: other.policyId })
      .expect(404);
    const made = await c.post('/portal/support').send(body).expect(201);
    const staff = client(ctx, (await seedStaff(ctx, 'SUPPORT')).token);
    const resolve = () =>
      staff
        .patch(`/staff/support/${made.body.id}`)
        .send({ response: 'Corrected today.' });
    await resolve().expect(200);
    await resolve().expect(409);
  });

  it('verifies a policy publicly with a masked holder', async () => {
    const res = await client(ctx)
      .get(`/public/policies/${motor.number}`)
      .expect(200);
    expect(res.body).toMatchObject({ status: 'ACTIVE', holder: 'Buyer O.' });
  });

  it('searches policies within the tenant only', async () => {
    const find = (t: string, q: string) =>
      client(ctx, t).get(`/distributors/policies?search=${q}`);
    expect(
      (await find(motor.dist.token, 'LND%20123-AB').expect(200)).body.items,
    ).toHaveLength(1);
    expect(
      (await find(motor.dist.token, 'other@test.dev').expect(200)).body.items,
    ).toHaveLength(0);
    await find(motor.dist.token, 'ab').expect(400);
  });

  it('serves the consent notice and rejects old versions', async () => {
    const notice = await client(ctx).get('/public/consent-notice').expect(200);
    expect(notice.body.version).toBe(CONSENT_VERSION);
    expect(notice.body.text).toContain('privacy@test.dev');
    await http(ctx)
      .put(`${API}/distributors/customers`)
      .set('Authorization', `Bearer ${motor.dist.token}`)
      .send({
        email: 'x@test.dev',
        fullName: 'X Y',
        consent: { accepted: true, noticeVersion: '2026-12' },
      })
      .expect(400);
  });
});
