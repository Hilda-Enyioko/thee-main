import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Job } from 'bullmq';
import { MailService } from '../notifications/mail.service';
import { CertificateService } from './certificate.service';
import { ISSUANCE_QUEUE } from './issuance.queue';
import { IssuanceService } from './issuance.service';
import { PoliciesService } from './policies.service';

@Processor(ISSUANCE_QUEUE)
export class IssuanceProcessor extends WorkerHost {
  constructor(
    private readonly issuance: IssuanceService,
    private readonly policies: PoliciesService,
    private readonly certificates: CertificateService,
    private readonly mail: MailService,
  ) {
    super();
  }

  async process(job: Job<{ policyId?: string }>): Promise<void> {
    if (job.name === 'sweep') return this.issuance.requeueStuck();
    const { policyId } = job.data;
    if (!policyId) return;
    if (job.name === 'email') return this.email(policyId);
    try {
      await this.issuance.issue(policyId);
    } catch (e) {
      if (job.attemptsMade + 1 >= (job.opts.attempts ?? 1)) {
        await this.issuance.fail(
          policyId,
          e instanceof Error ? e.message : String(e),
        );
      }
      throw e;
    }
  }

  private async email(policyId: string): Promise<void> {
    const p = await this.policies.getRow({ id: policyId, status: 'ACTIVE' });
    const url = this.certificates.verifyUrl(p.number);
    await this.mail.send({
      to: p.holderEmail,
      subject: `Your policy ${p.number}`,
      text: `Your cover is active. Your certificate is attached.\nVerify it at ${url}\n`,
      html: `<p>Your cover is active. Your certificate is attached.</p><p><a href="${url}">Verify your policy</a></p>`,
      attachments: [
        {
          filename: `${p.number}.pdf`,
          content: await this.certificates.render(p),
        },
      ],
    });
  }
}
