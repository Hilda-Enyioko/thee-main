import {
  client,
  createCtx,
  PLAN,
  seedOrg,
  TERMS,
  uid,
  type Ctx,
} from './support/app';

describe('product and plan rules', () => {
  let ctx: Ctx;
  let c: ReturnType<typeof client>;
  beforeAll(async () => {
    ctx = await createCtx();
    c = client(ctx, (await seedOrg(ctx, 'provider')).token);
  });
  afterAll(() => ctx.app.close());

  const newProduct = async () =>
    (
      await c
        .post('/providers/products')
        .send({
          type: 'GADGET',
          code: `G${uid()}`,
          name: 'Phone',
          terms: TERMS,
        })
        .expect(201)
    ).body.id as string;
  const addPlan = async (id: string) =>
    (await c.post(`/providers/products/${id}/plans`).send(PLAN).expect(201))
      .body.id as string;

  it('locks terms once the product leaves draft, but still allows renaming', async () => {
    const id = await newProduct();
    await c
      .patch(`/providers/products/${id}`)
      .send({ terms: { ...TERMS, durationMonths: 24 } })
      .expect(200);
    await addPlan(id);
    await c
      .patch(`/providers/products/${id}`)
      .send({ status: 'ACTIVE' })
      .expect(200);
    await c
      .patch(`/providers/products/${id}`)
      .send({ terms: TERMS })
      .expect(409);
    await c
      .patch(`/providers/products/${id}`)
      .send({ name: 'Renamed' })
      .expect(200);
  });

  it('needs an active plan to activate', async () => {
    await c
      .patch(`/providers/products/${await newProduct()}`)
      .send({ status: 'ACTIVE' })
      .expect(409);
  });

  it("won't deactivate the last active plan of an active product", async () => {
    const id = await newProduct();
    const p1 = await addPlan(id);
    await c
      .patch(`/providers/products/${id}`)
      .send({ status: 'ACTIVE' })
      .expect(200);
    await c
      .patch(`/providers/products/${id}/plans/${p1}`)
      .send({ active: false })
      .expect(409);
    const p2 = await addPlan(id);
    await c
      .patch(`/providers/products/${id}/plans/${p1}`)
      .send({ active: false })
      .expect(200);
    await c
      .patch(`/providers/products/${id}/plans/${p2}`)
      .send({ active: false })
      .expect(409);
    await c
      .patch(`/providers/products/${id}/plans/${p1}`)
      .send({ active: true })
      .expect(200);
  });

  it('archived is terminal and takes no new plans', async () => {
    const id = await newProduct();
    await c
      .patch(`/providers/products/${id}`)
      .send({ status: 'ARCHIVED' })
      .expect(200);
    await c
      .patch(`/providers/products/${id}`)
      .send({ status: 'ACTIVE' })
      .expect(409);
    await c.post(`/providers/products/${id}/plans`).send(PLAN).expect(409);
  });

  it('members and unapproved providers cannot manage products', async () => {
    const member = await seedOrg(ctx, 'provider', { role: 'MEMBER' });
    const pending = await seedOrg(ctx, 'provider', { status: 'PENDING_KYC' });
    const body = { type: 'MOTOR', code: 'X1', name: 'X', terms: TERMS };
    await client(ctx, member.token)
      .post('/providers/products')
      .send(body)
      .expect(403);
    await client(ctx, pending.token)
      .post('/providers/products')
      .send(body)
      .expect(403);
  });
});
