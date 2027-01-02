import {
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../../config/env';
import type { KeyMode } from '../../generated/prisma/client';

export class BachsError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }

  /** True only when Bachs definitely did not act. */
  get definite(): boolean {
    return (
      this.status >= 400 &&
      this.status < 500 &&
      ![408, 409, 429].includes(this.status)
    );
  }
}

export interface CheckoutInput {
  paymentId: string;
  policyId: string;
  amount: string;
  email: string;
  name: string;
  successUrl: string;
  cancelUrl: string;
}
export interface Checkout {
  checkout_id: string;
  checkout_url: string;
  expires_at: string;
}

@Injectable()
export class BachsClient {
  private readonly logger = new Logger(BachsClient.name);

  constructor(private readonly config: ConfigService<Env, true>) {}

  async call<T>(
    mode: KeyMode,
    path: string,
    opts: { body?: object; key?: string; accountId?: string } = {},
  ): Promise<T> {
    const live = mode === 'LIVE';
    const apiKey = this.config.get(
      live ? 'BACHS_LIVE_API_KEY' : 'BACHS_SANDBOX_API_KEY',
      { infer: true },
    );
    if (!apiKey) throw new BachsError(400, 'Payments are not configured');
    let res: Response;
    try {
      res = await fetch(
        `https://${live ? 'api' : 'sandbox-api'}.bachs.io${path}`,
        {
          method: opts.body ? 'POST' : 'GET',
          signal: AbortSignal.timeout(15_000),
          headers: {
            authorization: `Bearer ${apiKey}`,
            'content-type': 'application/json',
            ...(opts.key && { 'idempotency-key': opts.key }),
            ...(opts.accountId && { 'x-account-id': opts.accountId }),
          },
          body: opts.body && JSON.stringify(opts.body),
        },
      );
    } catch (e) {
      throw new BachsError(0, e instanceof Error ? e.message : String(e));
    }
    if (!res.ok)
      throw new BachsError(
        res.status,
        `Bachs ${res.status}: ${(await res.text()).slice(0, 300)}`,
      );
    return (await res.json()) as T;
  }

  async createCheckout(mode: KeyMode, i: CheckoutInput): Promise<Checkout> {
    const live = mode === 'LIVE';
    const key = this.config.get(
      live ? 'BACHS_LIVE_API_KEY' : 'BACHS_SANDBOX_API_KEY',
      { infer: true },
    );
    if (!key)
      throw new ServiceUnavailableException('Payments are not configured');
    const base = live ? 'https://api.bachs.io' : 'https://sandbox-api.bachs.io';
    try {
      const res = await fetch(`${base}/v1/checkout-sessions`, {
        method: 'POST',
        signal: AbortSignal.timeout(10_000),
        headers: {
          authorization: `Bearer ${key}`,
          'content-type': 'application/json',
          'idempotency-key': i.paymentId,
        },
        body: JSON.stringify({
          pricing: { currency: 'NGN', amount: i.amount, price_type: 'fixed' },
          customer: { email: i.email, name: i.name },
          reference: i.paymentId,
          metadata: { purpose: 'PREMIUM', policy_id: i.policyId },
          success_url: i.successUrl,
          cancel_url: i.cancelUrl,
          expires_in_minutes: 60,
        }),
      });
      if (!res.ok)
        throw new Error(
          `Bachs ${res.status}: ${(await res.text()).slice(0, 300)}`,
        );
      return (await res.json()) as Checkout;
    } catch (e) {
      this.logger.error(e instanceof Error ? e.message : String(e));
      throw new ServiceUnavailableException(
        'The payment provider is unavailable, try again',
      );
    }
  }
}
