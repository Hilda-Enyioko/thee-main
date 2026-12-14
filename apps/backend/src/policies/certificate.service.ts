import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import PDFDocument from 'pdfkit';
import { toBuffer } from 'qrcode';
import type { Env } from '../config/env';
import type { Policy } from '../generated/prisma/client';

const day = (d: Date | null) => d?.toISOString().slice(0, 10) ?? '-';

@Injectable()
export class CertificateService {
  constructor(private readonly config: ConfigService<Env, true>) {}

  verifyUrl(number: string): string {
    return `${this.config.get('APP_URL', { infer: true }).replace(/\/$/, '')}/verify/${number}`;
  }

  /** Rendered on demand, so there is nothing to store or keep in sync. */
  async render(p: Policy): Promise<Buffer> {
    const url = this.verifyUrl(p.number);
    const qr = await toBuffer(url, { margin: 1, width: 180 });
    const asset = Object.entries(p.asset as Record<string, string>);
    return new Promise((resolve, reject) => {
      const doc = new PDFDocument({ size: 'A4', margin: 56 });
      const chunks: Buffer[] = [];
      doc.on('data', (c: Buffer) => chunks.push(c));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);
      doc.fontSize(20).text('Certificate of Insurance');
      if (p.mode === 'SANDBOX')
        doc.fontSize(14).text('TEST DOCUMENT: NOT VALID COVER');
      doc.moveDown().fontSize(11);
      const rows: [string, string][] = [
        ['Policy number', p.number],
        ['Insurer', p.providerName],
        ['Sold by', p.distributorName],
        ['Holder', p.holderName],
        ['Product', `${p.productName} (${p.planName})`],
        ['Cover amount', `NGN ${p.coverAmount.toFixed(2)}`],
        ['Premium', `NGN ${p.premium.toFixed(2)}`],
        ['Cover period', `${day(p.startsAt)} to ${day(p.endsAt)}`],
        ...asset,
      ];
      rows.forEach(([label, value]) => doc.text(`${label}: ${value}`));
      doc.moveDown().image(qr, { width: 130 });
      doc.text(`Verify at ${url}`);
      doc.end();
    });
  }
}
