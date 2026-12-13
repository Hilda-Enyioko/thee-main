import {
  activeAdmins,
  addOrgUser,
  client,
  createCtx,
  seedOrg,
  type Ctx,
  type OrgKind,
} from './support/app';

describe.each<OrgKind>(['provider', 'distributor'])(
  'team rules (%s)',
  (kind) => {
    let ctx: Ctx;
    const base = `/${kind}s/team`;
    beforeAll(async () => {
      ctx = await createCtx();
    });
    afterAll(() => ctx.app.close());

    it('cannot deactivate yourself', async () => {
      const a = await seedOrg(ctx, kind);
      await client(ctx, a.token)
        .post(`${base}/${a.userId}/deactivate`)
        .expect(400);
    });

    it('an org always keeps an active admin', async () => {
      const a1 = await seedOrg(ctx, kind);
      const a2 = await addOrgUser(ctx, kind, a1.orgId, 'ADMIN');
      await client(ctx, a1.token)
        .post(`${base}/${a2.userId}/deactivate`)
        .expect(200);
      expect([401, 403]).toContain(
        (await client(ctx, a2.token).get(base)).status,
      ); // deactivated user is locked out
      await client(ctx, a1.token)
        .post(`${base}/${a1.userId}/deactivate`)
        .expect(400); // now the sole admin
      expect(await activeAdmins(ctx, kind, a1.orgId)).toBe(1);
    });

    it("an admin can't touch another org's users", async () => {
      const a = await seedOrg(ctx, kind);
      const other = await seedOrg(ctx, kind);
      await client(ctx, a.token)
        .post(`${base}/${other.userId}/deactivate`)
        .expect(404);
    });

    it('members cannot manage the team', async () => {
      const admin = await seedOrg(ctx, kind);
      const member = await addOrgUser(ctx, kind, admin.orgId, 'MEMBER');
      await client(ctx, member.token).get(base).expect(403);
      await client(ctx, member.token)
        .post(`${base}/${admin.userId}/deactivate`)
        .expect(403);
    });

    it('only deactivated users can be reactivated', async () => {
      const a1 = await seedOrg(ctx, kind);
      const a2 = await addOrgUser(ctx, kind, a1.orgId, 'MEMBER');
      await client(ctx, a1.token)
        .post(`${base}/${a2.userId}/reactivate`)
        .expect(409);
      await client(ctx, a1.token)
        .post(`${base}/${a2.userId}/deactivate`)
        .expect(200);
      await client(ctx, a1.token)
        .post(`${base}/${a2.userId}/reactivate`)
        .expect(200);
    });

    // Unreachable sequentially (the actor is itself an active admin). Only a race breaks it. January: row lock.
    it.todo(
      'two admins deactivating each other concurrently cannot leave the org with zero admins',
    );
  },
);
