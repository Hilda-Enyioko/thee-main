import { Module } from '@nestjs/common';
import { BachsClient } from './bachs.client';

@Module({ providers: [BachsClient], exports: [BachsClient] })
export class BachsModule {}
