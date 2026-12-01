import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { buildOpenApiDocument } from '../src/config/swagger.config.js';
import { createTestApp } from './utils/e2e-app.js';

// Sesión 29: la ruta que usa el HEALTHCHECK del contenedor.
describe('GET /health (e2e)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    app = await createTestApp();
  });

  afterAll(async () => {
    await app.close();
  });

  it('answers 200 with the API and database status', async () => {
    const response = await request(app.getHttpServer())
      .get('/health')
      .expect(200);
    expect(response.body).toEqual({ status: 'ok', database: 'up' });
  });

  it('is infrastructure: unversioned and absent from OpenAPI', async () => {
    await request(app.getHttpServer()).get('/v1/health').expect(404);
    expect(Object.keys(buildOpenApiDocument(app).paths)).not.toContain(
      '/health',
    );
  });
});
