import {
  createCtx,
  postKyc,
  seedOrg,
  signDocs,
  stubCloudinary,
  type Ctx,
} from './support/app';
import { v2 as cloudinary } from 'cloudinary';

describe('KYC upload ownership', () => {
  let ctx: Ctx;
  beforeAll(async () => {
    ctx = await createCtx();
  });
  afterAll(() => ctx.app.close());
  beforeEach(() => {
    stubCloudinary();
  });
  afterEach(() => jest.restoreAllMocks());

  it("a partner can't reference another partner's files", async () => {
    const a = await seedOrg(ctx, 'provider', { status: 'PENDING_KYC' });
    const b = await seedOrg(ctx, 'provider', { status: 'PENDING_KYC' });
    const docsA = await signDocs(ctx, 'provider', a.token);

    await postKyc(ctx, 'provider', b.token, docsA).expect(400);
    expect(cloudinary.api.resource).not.toHaveBeenCalled(); // rejected on the id, before any storage lookup
    expect(
      (await ctx.prisma.provider.findUniqueOrThrow({ where: { id: b.orgId } }))
        .status,
    ).toBe('PENDING_KYC');

    await postKyc(ctx, 'provider', a.token, docsA).expect(201); // control: the owner can use them
  });

  it("a distributor can't use a provider's files (and vice versa)", async () => {
    const prov = await seedOrg(ctx, 'provider', { status: 'PENDING_KYC' });
    const dist = await seedOrg(ctx, 'distributor', { status: 'PENDING_KYC' });
    await postKyc(
      ctx,
      'distributor',
      dist.token,
      await signDocs(ctx, 'provider', prov.token),
    ).expect(400);
    await postKyc(
      ctx,
      'provider',
      prov.token,
      await signDocs(ctx, 'distributor', dist.token),
    ).expect(400);
  });

  it('a file must match the document kind it was signed for', async () => {
    const a = await seedOrg(ctx, 'provider', { status: 'PENDING_KYC' });
    const docs = await signDocs(ctx, 'provider', a.token);
    const swapped = [
      { ...docs[0], publicId: docs[1].publicId },
      { ...docs[1], publicId: docs[0].publicId },
      ...docs.slice(2),
    ];
    await postKyc(ctx, 'provider', a.token, swapped).expect(400);
  });

  it('rejects an id that was never issued by the server', async () => {
    const a = await seedOrg(ctx, 'provider', { status: 'PENDING_KYC' });
    const docs = await signDocs(ctx, 'provider', a.token);
    const forged = [
      {
        ...docs[0],
        publicId: `kyc/provider/${a.orgId}/${docs[0].kind.toLowerCase()}-not-a-uuid`,
      },
      ...docs.slice(1),
    ];
    await postKyc(ctx, 'provider', a.token, forged).expect(400);
  });
});
