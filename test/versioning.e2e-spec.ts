import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { buildOpenApiDocument } from '../src/config/swagger.config.js';
import { createTestApp, resetDatabase } from './utils/e2e-app.js';

// Sesión 28: la versión se observa en las rutas reales y en la documentación.
describe('API versioning /v1 (e2e)', () => {
  let app: INestApplication;

  beforeEach(async () => {
    app = await createTestApp();
    await resetDatabase(app);
  });

  afterEach(async () => {
    await app.close();
  });

  it('serves the public resources only under /v1', async () => {
    const server = app.getHttpServer();
    await request(server).get('/v1/courses').expect(200);
    await request(server).get('/v1/students').expect(200);
    await request(server).get('/v1/enrollments').expect(200);
    await request(server).get('/v1/auth/me').expect(401);
  });

  // Cambio incompatible explícito: un cliente que siga usando la ruta antigua recibe 404
  // con la forma de error uniforme, en lugar de un comportamiento distinto sin aviso.
  it.each(['/courses', '/auth/me', '/students', '/enrollments'])(
    'answers 404 for the unversioned route %s',
    async (url) => {
      const response = await request(app.getHttpServer()).get(url).expect(404);
      expect(response.body).toMatchObject({ statusCode: 404, error: 'Not Found', path: url });
    },
  );

  it('documents in OpenAPI the same /v1 routes the API serves', () => {
    const paths = Object.keys(buildOpenApiDocument(app).paths);
    expect(paths).toEqual(
      expect.arrayContaining(['/v1/courses', '/v1/courses/{id}', '/v1/auth/login', '/v1/auth/me']),
    );
    const resources = paths.filter((path) => /^\/(v\d+\/)?(courses|auth|students|enrollments)/.test(path));
    expect(resources.filter((path) => !path.startsWith('/v1/'))).toEqual([]);
  });
});
