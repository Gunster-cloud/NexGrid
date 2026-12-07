export type Actor = {
  userId: string;
  agencyId: string;
  role: 'owner' | 'staff' | 'client';
  clientId: string | null;
};

export class AccessDenied extends Error {
  constructor(message = 'Acesso negado.') {
    super(message);
    this.name = 'AccessDenied';
  }
}

/** Agência: mesma agência. Pessoa de cliente: somente o próprio cliente. */
export function assertClientAccess(actor: Actor, client: { id: string; agencyId: string }): void {
  if (actor.role === 'client') {
    if (actor.clientId === null || client.id !== actor.clientId) throw new AccessDenied();
    return;
  }
  if (client.agencyId !== actor.agencyId) throw new AccessDenied();
}
