import { createHmac, timingSafeEqual } from 'node:crypto';

export const payToken = (policyId: string, key: string): string =>
  createHmac('sha256', key).update(`pay:${policyId}`).digest('base64url');

export function validPayToken(
  policyId: string,
  token: string,
  key: string,
): boolean {
  const a = Buffer.from(token);
  const b = Buffer.from(payToken(policyId, key));
  return a.length === b.length && timingSafeEqual(a, b);
}
