import type { JwtService } from '@nestjs/jwt';
import type { Socket } from 'socket.io';
import { toAuthenticatedUser } from '../auth/jwt-payload.parser.js';
import type {
  AuthenticatedUser,
  JwtPayload,
} from '../auth/types/jwt-payload.type.js';

export const UNAUTHORIZED = 'Unauthorized';

export type SocketIdentity = { user: AuthenticatedUser; expiresAt: number };

// El token viaja en `auth.token` del handshake (io(url, { auth: { token } })), nunca en la
// URL: las URL quedan en registros y en el historial. Se acepta con o sin el prefijo "Bearer ".
export function extractSocketToken(
  socket: Pick<Socket, 'handshake'>,
): string | null {
  const raw: unknown = socket.handshake.auth?.token;
  if (typeof raw !== 'string') return null;
  const token = raw.replace(/^Bearer\s+/i, '').trim();
  return token.length > 0 ? token : null;
}

// Misma verificación que el guard HTTP: firma, expiración y forma del payload.
// Cualquier fallo responde el mismo mensaje genérico (no revela por qué falló).
export async function authenticateSocket(
  socket: Pick<Socket, 'handshake'>,
  jwt: Pick<JwtService, 'verifyAsync'>,
): Promise<SocketIdentity> {
  const token = extractSocketToken(socket);
  if (!token) throw new Error(UNAUTHORIZED);
  let payload: JwtPayload & { exp?: number };
  try {
    payload = await jwt.verifyAsync<JwtPayload & { exp?: number }>(token);
  } catch {
    throw new Error(UNAUTHORIZED);
  }
  const user = toAuthenticatedUser(payload);
  if (!user || typeof payload.exp !== 'number') throw new Error(UNAUTHORIZED);
  return { user, expiresAt: payload.exp * 1000 };
}
