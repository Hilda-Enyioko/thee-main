import { Logger } from '@nestjs/common';
import { Processor, WorkerHost } from '@nestjs/bullmq';
import type { Job } from 'bullmq';
import { QUEUES } from '../queue/queue.constants';
import { MailService } from './mail.service';
import { ConfigService } from '@nestjs/config';
import { NotificationName, NotificationPayloads } from './notifications.types';
import { Env } from '../config/env';
import { UploadsService } from '../uploads/uploads.service';

@Processor(QUEUES.NOTIFICATIONS)
export class NotificationsProcessor extends WorkerHost {
  private readonly logger = new Logger(NotificationsProcessor.name);
  private readonly appUrl: string;

  constructor(
    private readonly uploads: UploadsService,
    private readonly mail: MailService,
    config: ConfigService<Env, true>,
  ) {
    super();
    this.appUrl = config.get('APP_URL', { infer: true }).replace(/\/$/, '');
  }

  async process(job: Job): Promise<void> {
    this.logger.log(`Job ${job.id} (${job.name}) received`); // never log job.data: it holds tokens
    const esc = (s: string) =>
      s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
    switch (job.name as NotificationName) {
      case 'auth.invite': {
        const d = job.data as NotificationPayloads['auth.invite'];
        const url = `${this.appUrl}/accept-invite?token=${d.token}&kind=${d.kind}`;
        return this.mail.send({
          to: d.to,
          subject: 'You have been invited to TheeInsurance',
          text: `Hi ${d.name},\n\nSet your password to activate your account (valid 7 days):\n${url}\n`,
          html: `<p>Hi ${esc(d.name)},</p><p><a href="${url}">Set your password</a> to activate your account. The link is valid for 7 days.</p>`,
        });
      }
      case 'auth.password-reset': {
        const d = job.data as NotificationPayloads['auth.password-reset'];
        const url = `${this.appUrl}/reset-password?token=${d.token}&kind=${d.kind}`;
        return this.mail.send({
          to: d.to,
          subject: 'Reset your TheeInsurance password',
          text: `Hi ${d.name},\n\nReset your password (valid 1 hour). Ignore this email if it wasn't you:\n${url}\n`,
          html: `<p>Hi ${esc(d.name)},</p><p><a href="${url}">Reset your password</a>. The link is valid for 1 hour. Ignore this email if it wasn't you.</p>`,
        });
      }
      case 'mail.send': {
        const d = job.data as NotificationPayloads['mail.send'];
        const attachments = d.attachment && [
          {
            filename: d.attachment.filename,
            content: await this.uploads.download(
              d.attachment.publicId,
              d.attachment.format,
            ),
          },
        ];
        return this.mail.send({
          to: d.to,
          subject: d.subject,
          text: d.text,
          html: `<p>${esc(d.text).replace(/\n/g, '<br>')}</p>`,
          attachments,
        });
      }
      default:
        this.logger.warn(`Ignoring unknown job "${job.name}"`); // e.g. leftover smoke-test jobs; don't retry
    }
  }
}
