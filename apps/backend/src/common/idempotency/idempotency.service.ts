import {
  BadRequestException,
  ConflictException,
  Injectable,
  UnprocessableEntityException,
} from '@nestjs/common';
import { createHash } from 'node:crypto';
import { Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

const STALE_MS = 2 * 60_000;

@Injectable()
export class IdempotencyService {
  constructor(private readonly prisma: PrismaService) {}

  async run<T>(
    scope: string,
    key: string | undefined,
    body: unknown,
    work: () => Promise<T>,
  ): Promise<T> {
    if (!key || key.length < 8 || key.length > 128) {
      throw new BadRequestException(
        'Send an Idempotency-Key header of 8 to 128 characters',
      );
    }
    const requestHash = createHash('sha256')
      .update(JSON.stringify(body))
      .digest('hex');
    const { count } = await this.prisma.idempotencyKey.createMany({
      data: [{ scope, key, requestHash }],
      skipDuplicates: true,
    });
    if (count === 0) {
      const row = await this.prisma.idempotencyKey.findUniqueOrThrow({
        where: { scope_key: { scope, key } },
      });
      if (row.requestHash !== requestHash) {
        throw new UnprocessableEntityException(
          'This key was already used for a different request',
        );
      }
      if (row.response !== null) return row.response as T;
      const taken = await this.prisma.idempotencyKey.updateMany({
        where: {
          id: row.id,
          response: { equals: Prisma.DbNull },
          createdAt: { lt: new Date(Date.now() - STALE_MS) },
        },
        data: { createdAt: new Date() },
      });
      if (taken.count !== 1)
        throw new ConflictException('This request is still being processed');
    }
    try {
      const result = await work();
      await this.prisma.idempotencyKey.update({
        where: { scope_key: { scope, key } },
        data: {
          response: JSON.parse(JSON.stringify(result)) as Prisma.InputJsonValue,
        },
      });
      return result;
    } catch (e) {
      await this.prisma.idempotencyKey.deleteMany({ where: { scope, key } });
      throw e;
    }
  }
}
