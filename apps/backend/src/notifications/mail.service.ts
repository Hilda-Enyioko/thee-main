import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Resend } from 'resend';
import { Env } from '../config/env';

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private readonly resend: Resend | null;
  private readonly from: string;

  constructor(config: ConfigService<Env, true>) {
    const key = config.get('RESEND_API_KEY', { infer: true });
    this.resend = key ? new Resend(key) : null;
    this.from = config.get('MAIL_FROM', { infer: true });
  }

  async send(m: {
    to: string;
    subject: string;
    html: string;
    text: string;
    attachments?: { filename: string; content: Buffer }[];
  }): Promise<void> {
    if (!this.resend) {
      this.logger.warn(`RESEND_API_KEY unset, email "${m.subject}" not sent`);
      return;
    }

    const { error } = await this.resend.emails.send({ from: this.from, ...m });
    if (error) throw new Error(error.message);
  }
}
