import type {
  AuthenticatedUser,
  JwtPayload,
} from './types/jwt-payload.type.js';
import { UserRole } from '../users/user-role.enum.js';

const VALID_ROLES = new Set<string>(Object.values(UserRole));

// Única regla para convertir un payload verificado en identidad: la usan el guard HTTP
// (JwtStrategy) y el gateway WebSocket (Sesión 30). Devuelve null si el payload no es válido.
export function toAuthenticatedUser(
  payload: Partial<JwtPayload>,
): AuthenticatedUser | null {
  if (
    typeof payload.sub !== 'number' ||
    typeof payload.email !== 'string' ||
    payload.email.length === 0 ||
    typeof payload.role !== 'string' ||
    !VALID_ROLES.has(payload.role)
  ) {
    return null;
  }
  return { id: payload.sub, email: payload.email, role: payload.role };
}
