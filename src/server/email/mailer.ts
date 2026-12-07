import nodemailer, { type Transporter } from 'nodemailer';
import type { Env } from '@/server/env';

export type EmailMessage = { to: string; subject: string; text: string; html: string };

export interface Mailer {
  send(m: EmailMessage): Promise<void>;
}

/** Guarda as mensagens em memória (uso em testes). */
export class MemoryMailer implements Mailer {
  sent: EmailMessage[] = [];

  async send(m: EmailMessage): Promise<void> {
    this.sent.push({ ...m });
  }
}

/** Escreve no console (desenvolvimento). Não imprime o HTML. */
class LogMailer implements Mailer {
  constructor(private readonly from: string) {}

  async send(m: EmailMessage): Promise<void> {
    console.log(
      [
        '--- e-mail (MAIL_TRANSPORT=log) ---',
        `De: ${this.from}`,
        `Para: ${m.to}`,
        `Assunto: ${m.subject}`,
        '',
        m.text,
        '---',
      ].join('\n'),
    );
  }
}

class SmtpMailer implements Mailer {
  private readonly transport: Transporter;

  constructor(private readonly from: string, host: string, port: number, auth?: { user: string; pass: string }) {
    this.transport = nodemailer.createTransport({
      host,
      port,
      secure: port === 465,
      auth,
    });
  }

  async send(m: EmailMessage): Promise<void> {
    await this.transport.sendMail({
      from: this.from,
      to: m.to,
      subject: m.subject,
      text: m.text,
      html: m.html,
    });
  }
}

export function createMailer(env: Env): Mailer {
  if (env.MAIL_TRANSPORT === 'log') return new LogMailer(env.MAIL_FROM);

  if (!env.SMTP_HOST) throw new Error('SMTP_HOST obrigatório quando MAIL_TRANSPORT=smtp');
  const auth =
    env.SMTP_USER && env.SMTP_PASS ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined;
  return new SmtpMailer(env.MAIL_FROM, env.SMTP_HOST, env.SMTP_PORT ?? 587, auth);
}
