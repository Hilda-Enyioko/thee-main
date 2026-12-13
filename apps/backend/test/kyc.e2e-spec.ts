import {
  client,
  createCtx,
  onboardBody,
  postKyc,
  seedStaff,
  signDocs,
  stubCloudinary,
  type Ctx,
  type OrgKind,
  PASSWORD,
} from './support/app';

describe.each<OrgKind>(['provider', 'distributor'])('KYC flow (%s)', (kind) => {
  let ctx: Ctx;
  const base = `/${kind}s`;
  const review = `/staff/kyc/${kind}s`;
  beforeAll(async () => {
    ctx = await createCtx();
  });
  afterAll(() => ctx.app.close());
  beforeEach(() => {
    stubCloudinary();
  });
  afterEach(() => jest.restoreAllMocks());

  async function onboard() {
    const body = onboardBody(kind);
    const res = await client(ctx)
      .post(`${base}/onboard`)
      .send(body)
      .expect(201);
    const login = await client(ctx)
      .post(`/auth/${kind}/login`)
      .send({ email: body.admin.email, password: PASSWORD })
      .expect(200);
    return {
      id: res.body.id as string,
      body,
      token: login.body.accessToken as string,
    };
  }

  it('onboards as PENDING_KYC and rejects a duplicate', async () => {
    const { body } = await onboard();
    await client(ctx).post(`${base}/onboard`).send(body).expect(409);
  });

  it('walks PENDING_KYC → UNDER_REVIEW → REJECTED → resubmit → APPROVED', async () => {
    const org = await onboard();
    const staff = await seedStaff(ctx, 'KYC_REVIEWER');
    const me = () => client(ctx, org.token).get(`${base}/me`);

    expect((await me()).body.status).toBe('PENDING_KYC');
    await client(ctx, org.token)
      .patch(`${base}/profile`)
      .send({ tradingName: 'Early' })
      .expect(403); // profile locked until approved

    const docs = await signDocs(ctx, kind, org.token);
    await postKyc(ctx, kind, org.token, docs)
      .expect(201)
      .expect((r) => expect(r.body.status).toBe('UNDER_REVIEW'));
    await postKyc(ctx, kind, org.token, docs).expect(409); // already under review
    await client(ctx, org.token)
      .post(`${base}/uploads/sign`)
      .send({ kind: docs[0].kind })
      .expect(409);

    const sc = client(ctx, staff.token);
    await sc
      .patch(`${review}/${org.id}`)
      .send({ decision: 'REJECTED' })
      .expect(400); // note required
    await sc
      .patch(`${review}/${org.id}`)
      .send({ decision: 'REJECTED', note: 'Blurry CAC' })
      .expect(200);
    expect((await me()).body.status).toBe('REJECTED');
    expect((await me()).body.latestKyc.reviewNote).toBe('Blurry CAC');

    await postKyc(
      ctx,
      kind,
      org.token,
      await signDocs(ctx, kind, org.token),
    ).expect(201); // resubmission allowed
    await sc
      .patch(`${review}/${org.id}`)
      .send({ decision: 'APPROVED' })
      .expect(200);
    await sc
      .patch(`${review}/${org.id}`)
      .send({ decision: 'APPROVED' })
      .expect(404); // nothing left to review
    expect((await me()).body.status).toBe('APPROVED');

    const upd = await client(ctx, org.token)
      .patch(`${base}/profile`)
      .send({
        settlement: {
          bankName: 'Stanbic',
          accountNumber: '0123456789',
          accountName: 'Acme Ltd',
        },
      })
      .expect(200);
    expect(upd.body.settlement.accountNumberLast4).toBe('6789');
    expect(JSON.stringify(upd.body)).not.toContain('0123456789');
  });

  it('only KYC-capable staff roles can review', async () => {
    const org = await onboard();
    const support = await seedStaff(ctx, 'SUPPORT');
    await client(ctx, support.token)
      .patch(`${review}/${org.id}`)
      .send({ decision: 'APPROVED' })
      .expect(403);
    await client(ctx, support.token).get(review).expect(403);
  });
});
