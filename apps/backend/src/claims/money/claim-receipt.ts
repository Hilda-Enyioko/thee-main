import PDFDocument from 'pdfkit';

export function renderReceipt(rows: [string, string][]): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 56 });
    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    doc.fontSize(20).text('Claim payment receipt').moveDown().fontSize(11);
    rows.forEach(([label, value]) => doc.text(`${label}: ${value}`));
    doc.end();
  });
}
