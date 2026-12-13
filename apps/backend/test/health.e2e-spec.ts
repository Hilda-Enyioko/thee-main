import request from 'supertest';
import { createCtx, type Ctx } from './support/app';

describe('health', () => {
  let ctx: Ctx;
  const http = () => request(ctx.app.getHttpServer());
  beforeAll(async () => {
    ctx = await createCtx();
  });
  afterAll(() => ctx.app.close());

  it('GET /health is public and unprefixed', () =>
    http()
      .get('/health')
      .expect(200)
      .expect((r) => expect(r.body.status).toBe('ok')));

  it.each(['/health/db', '/health/queue'])(
    '%s rejects a missing or wrong secret',
    async (path) => {
      expect([401, 403]).toContain((await http().get(path)).status);
      expect([401, 403]).toContain(
        (await http().get(path).set('x-health-secret', 'nope')).status,
      );
    },
  );

  it.each(['/health/db', '/health/queue'])(
    '%s passes with the secret',
    (path) =>
      http()
        .get(path)
        .set('x-health-secret', process.env.HEALTH_CHECK_SECRET!)
        .expect(200),
  );
});
