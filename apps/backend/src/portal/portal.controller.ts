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
import { Public } from '../auth/auth.decorators';
import { hideReview, toClaimView } from '../claims/claim.views';
import { ClaimsService } from '../claims/claims.service';
import { AddDocumentDto, FileClaimDto } from '../claims/dto/claim.dto';
import { IdempotencyService } from '../common/idempotency/idempotency.service';
import { CertificateService } from '../policies/certificate.service';
import { PoliciesService } from '../policies/policies.service';
import { toPolicyView, type PolicyView } from '../policies/policy.views';
import {
  CreateSupportDto,
  OtpRequestDto,
  OtpVerifyDto,
  PageDto,
} from './dto/portal.dto';
import { OtpService } from './otp.service';
import {
  CurrentCustomer,
  PortalAuth,
  type CustomerPrincipal,
} from './portal-auth';
import { ownClaims, ownPolicies } from './portal.scope';
import { SupportService } from './support.service';

const actor = (c: CustomerPrincipal) => ({
  actorType: 'CUSTOMER' as const,
  actorId: c.id,
});
const toPortalPolicy = (v: PolicyView) => ({
  ...v,
  commissionBps: undefined,
  mode: undefined,
});
const Id = () => Param('id', ParseUUIDPipe);

@Controller('portal/otp')
export class PortalAuthController {
  constructor(private readonly otp: OtpService) {}

  @Public()
  @Post('request')
  @HttpCode(200)
  async request(@Body() d: OtpRequestDto) {
    await this.otp.request(d.email);
    return {
      message: 'If we have a policy for this email, a code is on its way',
    };
  }

  @Public()
  @Post('verify')
  @HttpCode(200)
  verify(@Body() d: OtpVerifyDto) {
    return this.otp.verify(d.email, d.code);
  }
}

@PortalAuth()
@Controller('portal')
export class PortalController {
  constructor(
    private readonly policies: PoliciesService,
    private readonly certificates: CertificateService,
    private readonly claims: ClaimsService,
    private readonly support: SupportService,
    private readonly idempotency: IdempotencyService,
  ) {}

  @Get('me')
  me(@CurrentCustomer() c: CustomerPrincipal) {
    return { email: c.email };
  }

  @Get('policies')
  async list(@CurrentCustomer() c: CustomerPrincipal, @Query() q: PageDto) {
    const page = await this.policies.list(ownPolicies(c.id), q);
    return { ...page, items: page.items.map(toPortalPolicy) };
  }

  @Get('policies/:id')
  async policy(@CurrentCustomer() c: CustomerPrincipal, @Id() id: string) {
    return toPortalPolicy(toPolicyView(await this.owned(c, id)));
  }

  @Get('policies/:id/certificate')
  async certificate(@CurrentCustomer() c: CustomerPrincipal, @Id() id: string) {
    const row = await this.owned(c, id);
    // only issued cover has a certificate
    const active = await this.policies.getRow({ id: row.id, status: 'ACTIVE' });
    return new StreamableFile(await this.certificates.render(active), {
      type: 'application/pdf',
      disposition: `attachment; filename="${active.number}.pdf"`,
    });
  }

  @Post('claims')
  file(
    @CurrentCustomer() c: CustomerPrincipal,
    @Headers('idempotency-key') key: string | undefined,
    @Body() d: FileClaimDto,
  ) {
    return this.idempotency.run(
      `customer:${c.id}:claim.file`,
      key,
      d,
      async () => {
        const policy = await this.owned(c, d.policyId);
        return hideReview(
          await this.claims.createFor(policy, d, actor(c), 'PORTAL'),
        );
      },
    );
  }

  @Get('claims')
  async claimList(
    @CurrentCustomer() c: CustomerPrincipal,
    @Query() q: PageDto,
  ) {
    const page = await this.claims.list(ownClaims(c.id), q);
    return { ...page, items: page.items.map(hideReview) };
  }

  @Get('claims/:id')
  async claim(@CurrentCustomer() c: CustomerPrincipal, @Id() id: string) {
    return hideReview(toClaimView(await this.claims.get(ownClaims(c.id), id)));
  }

  @Post('claims/:id/uploads/sign')
  @HttpCode(200)
  sign(@CurrentCustomer() c: CustomerPrincipal, @Id() id: string) {
    return this.claims.signDocument(ownClaims(c.id), id);
  }

  @Post('claims/:id/documents')
  add(
    @CurrentCustomer() c: CustomerPrincipal,
    @Id() id: string,
    @Body() d: AddDocumentDto,
  ) {
    return this.claims.addDocument(ownClaims(c.id), id, d);
  }

  @Post('claims/:id/submit')
  @HttpCode(200)
  async submit(@CurrentCustomer() c: CustomerPrincipal, @Id() id: string) {
    return hideReview(
      await this.claims.submitScoped(ownClaims(c.id), actor(c), id),
    );
  }

  @Post('claims/:id/withdraw')
  @HttpCode(200)
  async withdraw(@CurrentCustomer() c: CustomerPrincipal, @Id() id: string) {
    return hideReview(
      await this.claims.withdrawScoped(ownClaims(c.id), actor(c), id),
    );
  }

  @Get('claims/:id/documents/:documentId/url')
  document(
    @CurrentCustomer() c: CustomerPrincipal,
    @Id() id: string,
    @Param('documentId', ParseUUIDPipe) documentId: string,
  ) {
    return this.claims.fileUrl(actor(c), ownClaims(c.id), id, documentId);
  }

  @Get('claims/:id/receipt')
  receipt(@CurrentCustomer() c: CustomerPrincipal, @Id() id: string) {
    return this.claims.fileUrl(actor(c), ownClaims(c.id), id);
  }

  @Post('support')
  ask(@CurrentCustomer() c: CustomerPrincipal, @Body() d: CreateSupportDto) {
    return this.support.create(c, d);
  }

  @Get('support')
  requests(@CurrentCustomer() c: CustomerPrincipal, @Query() q: PageDto) {
    return this.support.list({ customerId: c.id }, q);
  }

  private owned(c: CustomerPrincipal, id: string) {
    return this.policies.getRow({ AND: [ownPolicies(c.id), { id }] });
  }
}
