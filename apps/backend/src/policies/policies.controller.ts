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
  StreamableFile,
} from '@nestjs/common';
import { ApiHeader } from '@nestjs/swagger';
import { Access, CurrentPrincipal, Public } from '../auth/auth.decorators';
import {
  modeOf,
  type DistributorPrincipal,
  type ProviderPrincipal,
} from '../auth/auth.types';
import { IdempotencyService } from '../common/idempotency/idempotency.service';
import { CertificateService } from './certificate.service';
import { CreatePolicyDto, PolicyListQueryDto } from './dto/policy.dto';
import { IssuanceService } from './issuance.service';
import { PoliciesService } from './policies.service';
import { toPolicyView } from './policy.views';

const READ = { kind: 'distributor', apiScope: 'policies:read' } as const;
const STAFF = {
  kind: 'staff',
  roles: ['SUPER_ADMIN', 'ADMIN', 'SUPPORT'],
} as const;

@Controller()
export class PoliciesController {
  constructor(
    private readonly policies: PoliciesService,
    private readonly certificates: CertificateService,
    private readonly issuance: IssuanceService,
    private readonly idempotency: IdempotencyService,
  ) {}

  @Access({ kind: 'distributor', apiScope: 'policies:write' })
  @Post('distributors/policies')
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  create(
    @CurrentPrincipal() p: DistributorPrincipal,
    @Headers('idempotency-key') key: string | undefined,
    @Body() dto: CreatePolicyDto,
  ) {
    const scope = `${p.orgId}:${modeOf(p)}:policy.create`;
    return this.idempotency.run(scope, key, dto, () =>
      this.policies.create(p, dto),
    );
  }

  @Access(READ)
  @Get('distributors/policies')
  list(
    @CurrentPrincipal() p: DistributorPrincipal,
    @Query() q: PolicyListQueryDto,
  ) {
    const mode = p.apiKey ? modeOf(p) : (q.mode ?? 'LIVE');
    return this.policies.list({ distributorId: p.orgId, mode }, q);
  }

  @Access(READ)
  @Get('distributors/policies/:id')
  async get(
    @CurrentPrincipal() p: DistributorPrincipal,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return toPolicyView(
      await this.policies.getRow({ id, ...this.policies.scopeFor(p) }),
    );
  }

  @Access(READ)
  @Get('distributors/policies/:id/certificate')
  async certificate(
    @CurrentPrincipal() p: DistributorPrincipal,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.pdf(
      await this.policies.getRow({
        id,
        status: 'ACTIVE',
        ...this.policies.scopeFor(p),
      }),
    );
  }

  @Access({ kind: 'provider' })
  @Get('providers/policies')
  providerList(
    @CurrentPrincipal() p: ProviderPrincipal,
    @Query() q: PolicyListQueryDto,
  ) {
    return this.policies.list(
      { providerId: p.orgId, mode: q.mode ?? 'LIVE' },
      q,
    );
  }

  @Access({ kind: 'provider' })
  @Get('providers/policies/:id/certificate')
  async providerCertificate(
    @CurrentPrincipal() p: ProviderPrincipal,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.pdf(
      await this.policies.getRow({ id, providerId: p.orgId, status: 'ACTIVE' }),
    );
  }

  @Access(STAFF)
  @Get('staff/policies')
  staffList(@Query() q: PolicyListQueryDto) {
    return this.policies.list({ mode: q.mode ?? 'LIVE' }, q);
  }

  @Access(STAFF)
  @Post('staff/policies/:id/retry-issue')
  @HttpCode(204)
  retry(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.issuance.retry(id);
  }

  @Access(STAFF)
  @Get('staff/policies/:id')
  async staffGet(@Param('id', ParseUUIDPipe) id: string) {
    return toPolicyView(await this.policies.getRow({ id }));
  }

  @Access({ kind: 'provider' })
  @Get('providers/policies/:id')
  async providerGet(
    @CurrentPrincipal() p: ProviderPrincipal,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return toPolicyView(
      await this.policies.getRow({ id, providerId: p.orgId }),
    );
  }

  @Public()
  @Get('public/policies/:number')
  verify(@Param('number') number: string) {
    return this.policies.verify(number.toUpperCase());
  }

  private async pdf(
    row: Parameters<CertificateService['render']>[0],
  ): Promise<StreamableFile> {
    return new StreamableFile(await this.certificates.render(row), {
      type: 'application/pdf',
      disposition: `attachment; filename="${row.number}.pdf"`,
    });
  }
}
