import { createHmac, timingSafeEqual } from 'node:crypto';

const TOLERANCE_S = 300;

export function verifyBachsSignature(
  header: string | undefined,
  raw: Buffer,
  secret: string,
): boolean {
  const parts = (header ?? '').split(',').map((p) => p.trim().split('='));
  const t = Number(parts.find(([k]) => k === 't')?.[1]);
  if (!Number.isFinite(t) || Math.abs(Date.now() / 1000 - t) > TOLERANCE_S)
    return false;
  const expected = createHmac('sha256', secret)
    .update(`${t}.`)
    .update(raw)
    .digest();
  return parts.some(([k, v]) => {
    const given = Buffer.from(v ?? '', 'hex');
    return (
      k === 'v1' &&
      given.length === expected.length &&
      timingSafeEqual(given, expected)
    );
  });
}
