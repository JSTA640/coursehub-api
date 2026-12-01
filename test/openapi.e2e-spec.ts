import { INestApplication } from '@nestjs/common';
import type { OpenAPIObject } from '@nestjs/swagger';
import request from 'supertest';
import { App } from 'supertest/types';
import { BEARER_AUTH, buildOpenApiDocument } from '../src/config/swagger.config.js';
import { UserRole } from '../src/users/user-role.enum.js';
import { createTestApp, resetDatabase, tokenFor } from './utils/e2e-app.js';

// Sesión 27: la documentación OpenAPI se compara con solicitudes reales.
// Si alguien cambia la API sin actualizar los decoradores (o al revés), esta prueba falla.
type Method = 'get' | 'post' | 'patch' | 'delete';

function operation(doc: OpenAPIObject, path: string, method: Method) {
  const op = doc.paths[path]?.[method];
  if (!op) throw new Error(`${method.toUpperCase()} ${path} no está documentado`);
  return op;
}

function schemaName(doc: OpenAPIObject, path: string, method: Method, status: number): string {
  const response = operation(doc, path, method).responses[String(status)] as
    | { content?: Record<string, { schema?: { $ref?: string } }> }
    | undefined;
  if (!response) throw new Error(`${method.toUpperCase()} ${path} no documenta ${status}`);
  const ref = response.content?.['application/json']?.schema?.$ref;
  if (!ref) throw new Error(`${method.toUpperCase()} ${path} ${status} no tiene esquema`);
  return ref.split('/').pop()!;
}

// La respuesta real trae todos los campos obligatorios y ninguno sin documentar.
function expectMatchesSchema(doc: OpenAPIObject, name: string, body: Record<string, unknown>) {
  const schema = doc.components!.schemas![name] as { properties: object; required?: string[] };
  const documented = Object.keys(schema.properties);
  for (const field of schema.required ?? []) {
    expect({ schema: name, field, present: field in body }).toEqual({ schema: name, field, present: true });
  }
  expect(Object.keys(body).filter((key) => !documented.includes(key))).toEqual([]);
}

type ErrorExample = { statusCode: number; error: string; message: string | string[] };

function errorExample(doc: OpenAPIObject, path: string, method: Method, status: number): ErrorExample {
  const response = operation(doc, path, method).responses[String(status)] as {
    content: Record<string, { example?: ErrorExample }>;
  };
  return response.content['application/json'].example!;
}

// El ejemplo documentado para ese código es el que la API devuelve de verdad.
function expectSameError(doc: OpenAPIObject, path: string, method: Method, body: ErrorExample) {
  const example = errorExample(doc, path, method, body.statusCode);
  expect({ statusCode: body.statusCode, error: body.error, message: body.message }).toEqual({
    statusCode: example.statusCode,
    error: example.error,
    message: example.message,
  });
}

describe('OpenAPI vs API real (e2e)', () => {
  let app: INestApplication<App>;
  let doc: OpenAPIObject;

  beforeEach(async () => {
    app = await createTestApp();
    await resetDatabase(app);
    doc = buildOpenApiDocument(app);
  });

  afterEach(async () => {
    await app.close();
  });

  it('declares the Bearer JWT scheme', () => {
    expect(doc.components?.securitySchemes?.[BEARER_AUTH]).toMatchObject({
      type: 'http',
      scheme: 'bearer',
      bearerFormat: 'JWT',
    });
  });

  // Error corregido en la Sesión 27: 401/403 mostraban el ejemplo del 400.
  it('gives every documented error an example with its own status code', () => {
    for (const [path, item] of Object.entries(doc.paths)) {
      for (const [method, op] of Object.entries(item as Record<string, { responses: object }>)) {
        for (const [status, response] of Object.entries(op.responses)) {
          if (Number(status) < 400) continue;
          const example = (response as { content?: Record<string, { example?: ErrorExample }> })
            .content?.['application/json']?.example;
          expect({ at: `${method} ${path} ${status}`, statusCode: example?.statusCode }).toEqual({
            at: `${method} ${path} ${status}`,
            statusCode: Number(status),
          });
        }
      }
    }
  });

  it('does not publish the internal diagnostics route', () => {
    expect(Object.keys(doc.paths).some((path) => path.startsWith('/diagnostics'))).toBe(false);
  });

  // Rutas protegidas según el documento: sin token la API real responde 401 documentado.
  it.each<[Method, string, string]>([
    ['post', '/v1/courses', '/v1/courses'],
    ['patch', '/v1/courses/{id}', '/v1/courses/1'],
    ['delete', '/v1/courses/{id}', '/v1/courses/1'],
    ['get', '/v1/auth/me', '/v1/auth/me'],
    ['delete', '/v1/students/{id}', '/v1/students/1'],
    ['delete', '/v1/enrollments/{id}', '/v1/enrollments/1'],
  ])('%s %s requires Bearer and answers 401 without it', async (method, path, url) => {
    const op = operation(doc, path, method);
    expect(op.security).toEqual([{ [BEARER_AUTH]: [] }]);

    const response = await request(app.getHttpServer())[method](url).send({}).expect(401);
    expectMatchesSchema(doc, schemaName(doc, path, method, 401), response.body);
    expectSameError(doc, path, method, response.body);
  });

  it.each<[Method, string]>([
    ['get', '/v1/courses'],
    ['get', '/v1/courses/{id}'],
    ['post', '/v1/auth/register'],
    ['post', '/v1/auth/login'],
  ])('%s %s is documented as public', (method, path) => {
    expect(operation(doc, path, method).security).toBeUndefined();
  });

  it('follows the documented course flow with the documented status codes and bodies', async () => {
    const server = app.getHttpServer();
    const admin = { Authorization: `Bearer ${await tokenFor(app, UserRole.ADMIN)}` };
    const student = { Authorization: `Bearer ${await tokenFor(app, UserRole.STUDENT)}` };

    const created = await request(server)
      .post('/v1/courses')
      .set(admin)
      .send({ title: 'OpenAPI', level: 'beginner' })
      .expect(201);
    expectMatchesSchema(doc, schemaName(doc, '/v1/courses', 'post', 201), created.body);

    const invalid = await request(server)
      .post('/v1/courses')
      .set(admin)
      .send({ title: 'OpenAPI', level: 'expert', createdByUserId: 99 })
      .expect(400);
    expectMatchesSchema(doc, schemaName(doc, '/v1/courses', 'post', 400), invalid.body);
    expect(invalid.body.error).toBe(errorExample(doc, '/v1/courses', 'post', 400).error);

    const forbidden = await request(server)
      .post('/v1/courses')
      .set(student)
      .send({ title: 'OpenAPI', level: 'beginner' })
      .expect(403);
    expectMatchesSchema(doc, schemaName(doc, '/v1/courses', 'post', 403), forbidden.body);
    expectSameError(doc, '/v1/courses', 'post', forbidden.body);

    const page = await request(server).get('/v1/courses?level=beginner').expect(200);
    expectMatchesSchema(doc, schemaName(doc, '/v1/courses', 'get', 200), page.body);
    expectMatchesSchema(doc, 'CourseResponseDto', page.body.items[0]);
    expectMatchesSchema(doc, 'PageMetaDto', page.body.meta);

    const missing = await request(server).get('/v1/courses/999').expect(404);
    expectMatchesSchema(doc, schemaName(doc, '/v1/courses/{id}', 'get', 404), missing.body);
    expectSameError(doc, '/v1/courses/{id}', 'get', missing.body);

    const badId = await request(server).get('/v1/courses/abc').expect(400);
    expectSameError(doc, '/v1/courses/{id}', 'get', badId.body);

    const updated = await request(server)
      .patch(`/v1/courses/${created.body.id}`)
      .set(admin)
      .send({ title: 'OpenAPI y seguridad' })
      .expect(200);
    expectMatchesSchema(doc, schemaName(doc, '/v1/courses/{id}', 'patch', 200), updated.body);

    // Diferencia encontrada en la Sesión 27: antes el cuerpo llegaba sin id.
    const removed = await request(server).delete(`/v1/courses/${created.body.id}`).set(admin).expect(200);
    expectMatchesSchema(doc, schemaName(doc, '/v1/courses/{id}', 'delete', 200), removed.body);
    expect(removed.body.id).toBe(created.body.id);
  });

  it('documents the login response that the API really returns', async () => {
    const server = app.getHttpServer();
    const credentials = { email: 'docs@example.edu', password: 'practice-password-2026' };

    const registered = await request(server).post('/v1/auth/register').send(credentials).expect(201);
    expectMatchesSchema(doc, schemaName(doc, '/v1/auth/register', 'post', 201), registered.body);

    const duplicate = await request(server).post('/v1/auth/register').send(credentials).expect(409);
    expectSameError(doc, '/v1/auth/register', 'post', duplicate.body);

    const wrong = await request(server)
      .post('/v1/auth/login')
      .send({ ...credentials, password: 'wrong-password' })
      .expect(401);
    expectSameError(doc, '/v1/auth/login', 'post', wrong.body);

    const login = await request(server).post('/v1/auth/login').send(credentials).expect(200);
    expectMatchesSchema(doc, schemaName(doc, '/v1/auth/login', 'post', 200), login.body);
    expectMatchesSchema(doc, 'UserResponseDto', login.body.user);
    expect(login.body.user).not.toHaveProperty('passwordHash');

    const me = await request(server)
      .get('/v1/auth/me')
      .set('Authorization', `Bearer ${login.body.accessToken}`)
      .expect(200);
    expectMatchesSchema(doc, schemaName(doc, '/v1/auth/me', 'get', 200), me.body);
  });
});
