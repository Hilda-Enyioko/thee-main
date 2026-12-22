// claims/claims.controller.ts
import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import { Access, CurrentPrincipal } from '../auth/auth.decorators';
import {
  modeOf,
  type DistributorPrincipal,
  type ProviderPrincipal,
  type StaffPrincipal,
} from '../auth/auth.types';
import { IdempotencyService } from '../common/idempotency/idempotency.service';
import { toClaimView } from './claim.views';
import { ClaimsService } from './claims.service';
import {
  AddDocumentDto,
  ClaimListQueryDto,
  DecideClaimDto,
  FileClaimDto,
  RepairShopDto,
  SettleClaimDto,
} from './dto/claim.dto';

const READ = { kind: 'distributor', apiScope: 'claims:read' } as const;
const WRITE = { kind: 'distributor', apiScope: 'claims:write' } as const;
const PROVIDER = { kind: 'provider' } as const;
const PROVIDER_ADMIN = { kind: 'provider', roles: ['ADMIN'] } as const;
const STAFF = {
  kind: 'staff',
  roles: ['SUPER_ADMIN', 'ADMIN', 'SUPPORT'],
} as const;
const Id = () => Param('id', ParseUUIDPipe);
const DocId = () => Param('documentId', ParseUUIDPipe);

@Controller('distributors/claims')
export class DistributorClaimsController {
  constructor(
    private readonly claims: ClaimsService,
    private readonly idempotency: IdempotencyService,
  ) {}

  @Access(WRITE)
  @Post()
  file(
    @CurrentPrincipal() p: DistributorPrincipal,
    @Headers('idempotency-key') key: string | undefined,
    @Body() d: FileClaimDto,
  ) {
    return this.idempotency.run(
      `${p.orgId}:${modeOf(p)}:claim.file`,
      key,
      d,
      () => this.claims.file(p, d),
    );
  }

  @Access(READ)
  @Get()
  list(
    @CurrentPrincipal() p: DistributorPrincipal,
    @Query() q: ClaimListQueryDto,
  ) {
    const mode = p.apiKey ? modeOf(p) : (q.mode ?? 'LIVE');
    return this.claims.list({ distributorId: p.orgId, mode }, q);
  }

  @Access(READ)
  @Get(':id')
  async get(@CurrentPrincipal() p: DistributorPrincipal, @Id() id: string) {
    return toClaimView(
      await this.claims.get(this.claims.distributorScope(p), id),
    );
  }

  @Access(WRITE)
  @Post(':id/uploads/sign')
  @HttpCode(200)
  sign(@CurrentPrincipal() p: DistributorPrincipal, @Id() id: string) {
    return this.claims.signDocument(this.claims.distributorScope(p), id);
  }

  @Access(WRITE)
  @Post(':id/documents')
  add(
    @CurrentPrincipal() p: DistributorPrincipal,
    @Id() id: string,
    @Body() d: AddDocumentDto,
  ) {
    return this.claims.addDocument(this.claims.distributorScope(p), id, d);
  }

  @Access(WRITE)
  @Post(':id/submit')
  @HttpCode(200)
  submit(@CurrentPrincipal() p: DistributorPrincipal, @Id() id: string) {
    return this.claims.submit(p, id);
  }

  @Access(WRITE)
  @Post(':id/withdraw')
  @HttpCode(200)
  withdraw(@CurrentPrincipal() p: DistributorPrincipal, @Id() id: string) {
    return this.claims.withdraw(p, id);
  }

  @Access(READ)
  @Get(':id/documents/:documentId/url')
  document(
    @CurrentPrincipal() p: DistributorPrincipal,
    @Id() id: string,
    @DocId() doc: string,
  ) {
    return this.claims.fileUrl(p, this.claims.distributorScope(p), id, doc);
  }

  @Access(READ)
  @Get(':id/receipt')
  receipt(@CurrentPrincipal() p: DistributorPrincipal, @Id() id: string) {
    return this.claims.fileUrl(p, this.claims.distributorScope(p), id);
  }
}

@Controller('providers/claims')
export class ProviderClaimsController {
  constructor(private readonly claims: ClaimsService) {}

  @Access(PROVIDER)
  @Get()
  list(
    @CurrentPrincipal() p: ProviderPrincipal,
    @Query() q: ClaimListQueryDto,
  ) {
    return this.claims.list(
      { ...this.claims.providerScope(p), mode: q.mode ?? 'LIVE' },
      q,
      true,
    );
  }

  @Access(PROVIDER)
  @Get(':id')
  async get(@CurrentPrincipal() p: ProviderPrincipal, @Id() id: string) {
    return toClaimView(
      await this.claims.get(this.claims.providerScope(p), id),
      true,
    );
  }

  @Access(PROVIDER_ADMIN)
  @Post(':id/decision')
  @HttpCode(200)
  decide(
    @CurrentPrincipal() p: ProviderPrincipal,
    @Id() id: string,
    @Body() d: DecideClaimDto,
  ) {
    return this.claims.decide(p, id, d);
  }

  @Access(PROVIDER_ADMIN)
  @Post(':id/repair-redirect')
  @HttpCode(200)
  repair(
    @CurrentPrincipal() p: ProviderPrincipal,
    @Id() id: string,
    @Body() d: RepairShopDto,
  ) {
    return this.claims.redirectToRepair(p, id, d);
  }

  @Access(PROVIDER_ADMIN)
  @Post(':id/receipt/sign')
  @HttpCode(200)
  sign(@CurrentPrincipal() p: ProviderPrincipal, @Id() id: string) {
    return this.claims.signReceipt(p, id);
  }

  @Access(PROVIDER_ADMIN)
  @Post(':id/settle')
  @HttpCode(200)
  settle(
    @CurrentPrincipal() p: ProviderPrincipal,
    @Id() id: string,
    @Body() d: SettleClaimDto,
  ) {
    return this.claims.settle(p, id, d);
  }

  @Access(PROVIDER)
  @Get(':id/documents/:documentId/url')
  document(
    @CurrentPrincipal() p: ProviderPrincipal,
    @Id() id: string,
    @DocId() doc: string,
  ) {
    return this.claims.fileUrl(p, this.claims.providerScope(p), id, doc);
  }

  @Access(PROVIDER)
  @Get(':id/receipt')
  receipt(@CurrentPrincipal() p: ProviderPrincipal, @Id() id: string) {
    return this.claims.fileUrl(p, this.claims.providerScope(p), id);
  }
}

@Controller('staff/claims')
export class StaffClaimsController {
  constructor(private readonly claims: ClaimsService) {}

  @Access(STAFF)
  @Get()
  list(@Query() q: ClaimListQueryDto) {
    return this.claims.list({ mode: q.mode ?? 'LIVE' }, q);
  }

  @Access(STAFF)
  @Get(':id')
  async get(@Id() id: string) {
    return toClaimView(await this.claims.get({}, id));
  }

  @Access(STAFF)
  @Get(':id/documents/:documentId/url')
  document(
    @CurrentPrincipal() a: StaffPrincipal,
    @Id() id: string,
    @DocId() doc: string,
  ) {
    return this.claims.fileUrl(a, {}, id, doc);
  }

  @Access(STAFF)
  @Get(':id/receipt')
  receipt(@CurrentPrincipal() a: StaffPrincipal, @Id() id: string) {
    return this.claims.fileUrl(a, {}, id);
  }
}
