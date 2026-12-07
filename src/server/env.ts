import { z } from 'zod';

const envSchema = z
  .object({
    DATABASE_URL: z.string().min(1),
    AUTH_SECRET: z.string().min(32),
    BASE_DOMAIN: z.string().min(1),
    MAIL_TRANSPORT: z.enum(['log', 'smtp']).default('log'),
    SMTP_HOST: z.string().min(1).optional(),
    SMTP_PORT: z.coerce.number().int().positive().optional(),
    SMTP_USER: z.string().min(1).optional(),
    SMTP_PASS: z.string().min(1).optional(),
    MAIL_FROM: z.string().min(1).default('NexGrid <nao-responda@nexgrid.com.br>'),
    NODE_ENV: z.string().default('development'),
  })
  .superRefine((e, ctx) => {
    if (e.MAIL_TRANSPORT === 'smtp' && !e.SMTP_HOST) {
      ctx.addIssue({
        code: 'custom',
        path: ['SMTP_HOST'],
        message: 'obrigatório quando MAIL_TRANSPORT=smtp',
      });
    }
  });

export type Env = z.infer<typeof envSchema>;

export function loadEnv(source: Record<string, string | undefined>): Env {
  // Variáveis vazias (ex.: "SMTP_HOST=") são tratadas como ausentes.
  const presentes = Object.fromEntries(
    Object.entries(source).filter(([, v]) => v !== undefined && v !== ''),
  );

  const result = envSchema.safeParse(presentes);
  if (!result.success) {
    // Só nome da variável e motivo: nunca o valor, para não vazar segredos.
    const detalhes = result.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('; ');
    throw new Error(`Configuração de ambiente inválida: ${detalhes}`);
  }
  return result.data;
}

let cached: Env | undefined;

export function env(): Env {
  cached ??= loadEnv(process.env);
  return cached;
}
