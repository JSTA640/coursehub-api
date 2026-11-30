import { jest } from '@jest/globals';
import { JwtService } from '@nestjs/jwt';
import { UserRole } from '../users/user-role.enum.js';
import {
  authenticateSocket,
  extractSocketToken,
  UNAUTHORIZED,
} from './socket-auth.js';

const SECRET = 'unit-test-secret-with-at-least-32-characters!!';
const jwt = new JwtService({ secret: SECRET });
const socketWith = (auth: Record<string, unknown>) =>
  ({ handshake: { auth } }) as never;

describe('socket authentication', () => {
  it('reads the token from handshake.auth, with or without the Bearer prefix', () => {
    expect(extractSocketToken(socketWith({ token: 'abc' }))).toBe('abc');
    expect(extractSocketToken(socketWith({ token: 'Bearer abc' }))).toBe('abc');
    expect(extractSocketToken(socketWith({}))).toBeNull();
    expect(extractSocketToken(socketWith({ token: 42 }))).toBeNull();
  });

  it('accepts a valid token and returns the identity with its expiry', async () => {
    const token = await jwt.signAsync(
      { sub: 3, email: 'ana@example.edu', role: UserRole.TEACHER },
      { expiresIn: '5m' },
    );

    const identity = await authenticateSocket(socketWith({ token }), jwt);

    expect(identity.user).toEqual({
      id: 3,
      email: 'ana@example.edu',
      role: UserRole.TEACHER,
    });
    expect(identity.expiresAt).toBeGreaterThan(Date.now());
  });

  it.each([
    ['no token', {}],
    ['a malformed token', { token: 'not-a-jwt' }],
  ])('rejects %s with a generic message', async (_case, auth) => {
    await expect(authenticateSocket(socketWith(auth), jwt)).rejects.toThrow(
      UNAUTHORIZED,
    );
  });

  it('rejects a token signed with another secret', async () => {
    const forged = await new JwtService({
      secret: 'another-secret-with-at-least-32-characters!!',
    }).signAsync(
      { sub: 1, email: 'x@example.edu', role: UserRole.ADMIN },
      { expiresIn: '5m' },
    );
    await expect(
      authenticateSocket(socketWith({ token: forged }), jwt),
    ).rejects.toThrow(UNAUTHORIZED);
  });

  it('rejects an expired token', async () => {
    const expired = await jwt.signAsync(
      { sub: 1, email: 'x@example.edu', role: UserRole.ADMIN },
      { expiresIn: '-1s' },
    );
    await expect(
      authenticateSocket(socketWith({ token: expired }), jwt),
    ).rejects.toThrow(UNAUTHORIZED);
  });

  it('rejects a signed token whose payload has an unknown role', async () => {
    const token = await jwt.signAsync(
      { sub: 1, email: 'x@example.edu', role: 'root' },
      { expiresIn: '5m' },
    );
    await expect(
      authenticateSocket(socketWith({ token }), jwt),
    ).rejects.toThrow(UNAUTHORIZED);
  });

  it('does not leak the verification error', async () => {
    const verifyAsync = jest
      .fn<() => Promise<never>>()
      .mockRejectedValue(new Error('invalid signature (secret=...)'));
    await expect(
      authenticateSocket(socketWith({ token: 'x' }), { verifyAsync } as never),
    ).rejects.toThrow(/^Unauthorized$/);
  });
});
