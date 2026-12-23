import { Body, Controller, Get, HttpCode, Post, Query } from '@nestjs/common';
import { Type } from 'class-transformer';
import {
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { Access, CurrentPrincipal } from '../auth/auth.decorators';
import type {
  DistributorPrincipal,
  ProviderPrincipal,
} from '../auth/auth.types';
import { IsMoney } from '../common/dto/money';
import { Prisma } from '../generated/prisma/client';
import { KeyMode, LedgerAccount } from '../generated/prisma/enums';
import { LedgerService } from './ledger.service';

export class LedgerQueryDto {
  @IsOptional() @IsEnum(KeyMode) mode: KeyMode = 'LIVE';
}

export class LedgerEntryQueryDto extends LedgerQueryDto {
  @IsOptional() @IsEnum(LedgerAccount) account?: LedgerAccount;
  @IsOptional() @IsUUID() partyId?: string;
  @IsOptional() @IsUUID() cursor?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(50) limit = 20;
}

export class SettlementDto {
  @IsEnum(KeyMode) mode!: KeyMode;
  @IsIn(['provider', 'distributor']) partyType!: 'provider' | 'distributor';
  @IsUUID() partyId!: string;
  @IsMoney() amount!: string;
  @IsString() @MinLength(4) @MaxLength(100) reference!: string;
}

@Controller()
export class LedgerController {
  constructor(private readonly ledger: LedgerService) {}

  @Access({ kind: 'provider', roles: ['ADMIN'] })
  @Get('providers/ledger')
  provider(
    @CurrentPrincipal() p: ProviderPrincipal,
    @Query() q: LedgerQueryDto,
  ) {
    return this.ledger.summary(q.mode, p.orgId);
  }

  @Access({ kind: 'provider', roles: ['ADMIN'] })
  @Get('providers/ledger/entries')
  providerEntries(
    @CurrentPrincipal() p: ProviderPrincipal,
    @Query() q: LedgerEntryQueryDto,
  ) {
    return this.ledger.entries(q, p.orgId);
  }

  @Access({ kind: 'distributor', roles: ['ADMIN'] })
  @Get('distributors/ledger')
  distributor(
    @CurrentPrincipal() p: DistributorPrincipal,
    @Query() q: LedgerQueryDto,
  ) {
    return this.ledger.summary(q.mode, p.orgId);
  }

  @Access({ kind: 'distributor', roles: ['ADMIN'] })
  @Get('distributors/ledger/entries')
  distributorEntries(
    @CurrentPrincipal() p: DistributorPrincipal,
    @Query() q: LedgerEntryQueryDto,
  ) {
    return this.ledger.entries(q, p.orgId);
  }

  @Access({ kind: 'staff', roles: ['SUPER_ADMIN', 'ADMIN'] })
  @Get('staff/ledger')
  staff(@Query() q: LedgerQueryDto) {
    return this.ledger.summaryWithNames(q.mode);
  }

  @Access({ kind: 'staff', roles: ['SUPER_ADMIN', 'ADMIN'] })
  @Get('staff/ledger/entries')
  staffEntries(@Query() q: LedgerEntryQueryDto) {
    return this.ledger.entries(q);
  }

  @Access({ kind: 'staff', roles: ['SUPER_ADMIN'] })
  @Post('staff/settlements')
  @HttpCode(204)
  settle(@Body() d: SettlementDto): Promise<void> {
    const account =
      d.partyType === 'provider' ? 'PROVIDER_PAYABLE' : 'DISTRIBUTOR_PAYABLE';
    const amount = new Prisma.Decimal(d.amount);
    return this.ledger.settle(d.mode, account, d.partyId, amount, d.reference);
  }
}
