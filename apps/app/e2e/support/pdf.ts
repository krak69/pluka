/**
 * Un PDF d'une page, écrit à la main comme les fixtures de `packages/sources`
 * (`tests/fixtures/make-pdf.mjs`) : une couche texte réelle, qu'un organisateur
 * déposerait, sans bibliothèque de génération. Texte ASCII, police Helvetica.
 */
export function onePagePdf(lines: readonly string[]): Buffer {
  const content = lines
    .map((text, index) =>
      [
        'BT',
        '/F1 12 Tf',
        `1 0 0 1 72 ${String(720 - index * 24)} Tm`,
        `(${escape(text)}) Tj`,
        'ET',
      ].join('\n'),
    )
    .join('\n');

  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>',
    `<< /Length ${String(Buffer.byteLength(content, 'latin1'))} >>\nstream\n${content}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
  ];

  let pdf = '%PDF-1.7\n';
  const offsets: number[] = [];
  objects.forEach((body, index) => {
    offsets.push(Buffer.byteLength(pdf, 'latin1'));
    pdf += `${String(index + 1)} 0 obj\n${body}\nendobj\n`;
  });
  const xref = Buffer.byteLength(pdf, 'latin1');
  pdf += `xref\n0 ${String(objects.length + 1)}\n0000000000 65535 f \n`;
  for (const offset of offsets) pdf += `${String(offset).padStart(10, '0')} 00000 n \n`;
  pdf += `trailer\n<< /Size ${String(objects.length + 1)} /Root 1 0 R >>\nstartxref\n${String(xref)}\n%%EOF\n`;

  return Buffer.from(pdf, 'latin1');
}

function escape(text: string): string {
  return text.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}
