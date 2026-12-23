import { InjectQueue } from '@nestjs/bullmq';
import {
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Queue } from 'bullmq';
import { createHmac } from 'node:crypto';
import type { Env } from '../config/env';
import { DistributorsService } from '../distributors/distributors.service';
import type {
  KeyMode,
  Prisma,
  WebhookEndpoint,
} from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { DeliveryQueryDto } from './dto/partner-webhook.dto';
import { assertPublicUrl } from './public-url';

export const WEBHOOK_QUEUE = 'partner-webhooks';
const ONCE = { removeOnComplete: true, removeOnFail: true } as const;

@Injectable()
export class PartnerWebhooksService implements OnModuleInit {
  private readonly logger = new Logger(PartnerWebhooksService.name);

  constructor(
    @InjectQueue(WEBHOOK_QUEUE) private readonly queue: Queue,
    private readonly prisma: PrismaService,
    private readonly distributors: DistributorsService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  async onModuleInit(): Promise<void> {
    await this.queue.upsertJobScheduler(
      'webhook-sweep',
      { every: 5 * 60_000 },
      { name: 'sweep', opts: ONCE },
    );
  }

  async save(distributorId: string, mode: KeyMode, url: string) {
    const org = (await this.distributors.getSummaries([distributorId])).get(
      distributorId,
    );
    if (org?.type !== 'API_PARTNER' || org.status !== 'APPROVED') {
      throw new ForbiddenException(
        'Only approved API partners can receive webhooks',
      );
    }
    await assertPublicUrl(url);
    const endpoint = await this.prisma.webhookEndpoint.upsert({
      where: { distributorId_mode: { distributorId, mode } },
      create: { distributorId, mode, url },
      update: { url },
    });
    return { url: endpoint.url, mode, secret: this.secret(endpoint) };
  }

  async rotate(distributorId: string, mode: KeyMode) {
    await this.get(distributorId, mode);
    const endpoint = await this.prisma.webhookEndpoint.update({
      where: { distributorId_mode: { distributorId, mode } },
      data: { secretVersion: { increment: 1 } },
    });
    return { url: endpoint.url, mode, secret: this.secret(endpoint) };
  }

  async record(
    tx: Prisma.TransactionClient,
    distributorId: string,
    mode: KeyMode,
    type: string,
    data: Prisma.InputJsonObject,
  ): Promise<string | null> {
    const endpoint = await tx.webhookEndpoint.findUnique({
      where: { distributorId_mode: { distributorId, mode } },
    });
    if (!endpoint) return null;
    const row = await tx.webhookDelivery.create({
      data: { endpointId: endpoint.id, type, data },
    });
    return row.id;
  }

  async dispatch(id: string | null | undefined): Promise<void> {
    if (!id) return;
    try {
      await this.queue.add(
        'deliver',
        { id },
        {
          ...ONCE,
          jobId: `wh-${id}`,
          attempts: 6,
          backoff: { type: 'exponential', delay: 60_000 },
        },
      );
    } catch (e) {
      this.logger.error(
        `Could not queue delivery ${id}`,
        e instanceof Error ? e.stack : String(e),
      );
    }
  }

  async deliver(id: string): Promise<void> {
    const d = await this.prisma.webhookDelivery.findUnique({
      where: { id },
      include: { endpoint: true },
    });
    if (d?.status !== 'PENDING') return;
    await assertPublicUrl(d.endpoint.url);
    const body = JSON.stringify({
      id: d.id,
      type: d.type,
      createdAt: d.createdAt,
      data: d.data,
    });
    const t = Math.floor(Date.now() / 1000);
    const signature = createHmac('sha256', this.secret(d.endpoint))
      .update(`${t}.${body}`)
      .digest('hex');
    const res = await fetch(d.endpoint.url, {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(10_000),
      headers: {
        'content-type': 'application/json',
        'x-thee-signature': `t=${t},v1=${signature}`,
      },
      body,
    });
    if (!res.ok) throw new Error(`Partner answered ${res.status}`);
    await this.prisma.webhookDelivery.update({
      where: { id },
      data: { status: 'DELIVERED' },
    });
  }

  async fail(id: string): Promise<void> {
    await this.prisma.webhookDelivery.updateMany({
      where: { id, status: 'PENDING' },
      data: { status: 'FAILED' },
    });
  }

  async sweep(): Promise<void> {
    const rows = await this.prisma.webhookDelivery.findMany({
      where: {
        status: 'PENDING',
        createdAt: { lt: new Date(Date.now() - 2 * 60_000) },
      },
      select: { id: true },
      take: 100,
    });
    await Promise.all(rows.map((r) => this.dispatch(r.id)));
  }

  async get(distributorId: string, mode: KeyMode) {
    const endpoint = await this.prisma.webhookEndpoint.findUnique({
      where: { distributorId_mode: { distributorId, mode } },
      select: { url: true, secretVersion: true },
    });
    if (!endpoint)
      throw new NotFoundException('No webhook saved for this mode');
    return { url: endpoint.url, mode, secretVersion: endpoint.secretVersion };
  }

  async history(distributorId: string, q: DeliveryQueryDto) {
    const rows = await this.prisma.webhookDelivery.findMany({
      where: {
        endpoint: { distributorId, mode: q.mode },
        status: q.status,
        ...(q.cursor && { id: { lt: q.cursor } }),
      },
      orderBy: { id: 'desc' },
      take: q.limit + 1,
      select: {
        id: true,
        type: true,
        status: true,
        data: true,
        createdAt: true,
      },
    });
    const items = rows.slice(0, q.limit);
    return {
      items,
      nextCursor: rows.length > q.limit ? (items.at(-1)?.id ?? null) : null,
    };
  }

  private secret(e: WebhookEndpoint): string {
    const key = this.config.get('WEBHOOK_SIGNING_KEY', { infer: true });
    return `whsec_${createHmac('sha256', key).update(`${e.id}:${e.secretVersion}`).digest('base64url')}`;
  }
}
