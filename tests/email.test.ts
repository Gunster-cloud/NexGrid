import { describe, expect, it } from 'vitest';
import { MemoryMailer } from '@/server/email/mailer';
import { loginCodeEmail } from '@/server/email/templates';

describe('MemoryMailer', () => {
  it('guarda as mensagens enviadas em ordem', async () => {
    const mailer = new MemoryMailer();
    await mailer.send({ to: 'a@x.com', subject: 'Um', text: 't1', html: '<p>t1</p>' });
    await mailer.send({ to: 'b@x.com', subject: 'Dois', text: 't2', html: '<p>t2</p>' });

    expect(mailer.sent.map((m) => [m.to, m.subject])).toEqual([
      ['a@x.com', 'Um'],
      ['b@x.com', 'Dois'],
    ]);
  });
});

describe('loginCodeEmail', () => {
  const email = loginCodeEmail({ code: '123456', brandName: 'Vila da Madeira' });

  it('põe o código no assunto', () => {
    expect(email.subject).toBe('Seu código de acesso: 123456');
    expect(email.subject).toContain('123456');
  });

  it('informa validade de 10 minutos e a marca no texto', () => {
    expect(email.text).toContain('10 minutos');
    expect(email.text).toContain('Vila da Madeira');
    expect(email.text).toContain('123456');
  });

  it('informa validade de 10 minutos no html', () => {
    expect(email.html).toContain('10 minutos');
    expect(email.html).toContain('123456');
  });

  it('escapa o nome da marca no html', () => {
    const e = loginCodeEmail({ code: '000001', brandName: `<b>"A"&'B'</b>` });
    expect(e.html).not.toContain('<b>');
    expect(e.html).toContain('&lt;b&gt;&quot;A&quot;&amp;&#39;B&#39;&lt;/b&gt;');
  });
});
