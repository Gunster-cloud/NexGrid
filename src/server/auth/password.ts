import { hash, verify } from '@node-rs/argon2';

// Algoritmo padrão do @node-rs/argon2 é argon2id.
export function hashPassword(password: string): Promise<string> {
  return hash(password);
}

/** false para senha errada ou hash malformado; nunca lança por entrada inválida. */
export async function verifyPassword(passwordHash: string, password: string): Promise<boolean> {
  try {
    return await verify(passwordHash, password);
  } catch {
    return false;
  }
}
