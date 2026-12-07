function escapeHtml(texto: string): string {
  return texto
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function loginCodeEmail(p: { code: string; brandName: string }): {
  subject: string;
  text: string;
  html: string;
} {
  const subject = `Seu código de acesso: ${p.code}`;

  const text = [
    `Seu código de acesso a ${p.brandName} é: ${p.code}`,
    '',
    'Ele expira em 10 minutos e só pode ser usado uma vez.',
    'Se você não pediu este código, ignore este e-mail.',
  ].join('\n');

  const html = [
    `<p>Seu código de acesso a ${escapeHtml(p.brandName)} é:</p>`,
    `<p style="font-size:24px;font-weight:bold;letter-spacing:4px">${escapeHtml(p.code)}</p>`,
    '<p>Ele expira em 10 minutos e só pode ser usado uma vez.</p>',
    '<p>Se você não pediu este código, ignore este e-mail.</p>',
  ].join('');

  return { subject, text, html };
}
