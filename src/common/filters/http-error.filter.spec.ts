import type { ArgumentsHost } from '@nestjs/common';
import { jest } from '@jest/globals';
import { ThrottlerException } from '@nestjs/throttler';
import { HttpErrorFilter } from './http-error.filter.js';

// Sesión 27: el nombre del error es el estándar HTTP, no el de la clase de excepción.
describe('HttpErrorFilter error name', () => {
  it('reports a throttled request as "Too Many Requests", as documented in OpenAPI', () => {
    const json = jest.fn();
    const response = { locals: {}, status: jest.fn(() => ({ json })) };
    const host = {
      switchToHttp: () => ({
        getRequest: () => ({ method: 'POST', originalUrl: '/auth/login' }),
        getResponse: () => response,
      }),
    } as unknown as ArgumentsHost;

    new HttpErrorFilter().catch(new ThrottlerException('Too many requests, please try again later'), host);

    expect(response.status).toHaveBeenCalledWith(429);
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({
        statusCode: 429,
        error: 'Too Many Requests',
        message: 'Too many requests, please try again later',
      }),
    );
  });
});
