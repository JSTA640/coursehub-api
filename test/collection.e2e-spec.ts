import { readFileSync } from 'node:fs';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { INestApplication } from '@nestjs/common';
import type { OpenAPIObject } from '@nestjs/swagger';
import { DataSource } from 'typeorm';
import { buildOpenApiDocument } from '../src/config/swagger.config.js';
import { User } from '../src/users/entities/user.entity.js';
import { UserRole } from '../src/users/user-role.enum.js';
import { PRACTICE_PASSWORD, createTestApp, resetDatabase } from './utils/e2e-app.js';

// Sesión 28: la colección de Postman es un consumidor real de la API.
// Esta prueba comprueba, sin dependencias extra, que la colección y la API no se separan:
//   1) cada solicitud apunta a una operación documentada en OpenAPI con el código que espera;
//   2) no hay secretos guardados en la colección ni en el entorno;
//   3) las mismas solicitudes, enviadas a una instancia real, reciben el código esperado.
// Las aserciones de detalle (pm.test) se ejecutan en Postman → Run collection.

type PostmanRequest = {
  method: string;
  url: { raw: string };
  auth?: { type: string; bearer?: { key: string; value: string }[] };
  body?: { raw: string };
};
type PostmanEvent = { listen: string; script: { exec: string[] } };
type PostmanItem = { name: string; item?: PostmanItem[]; request?: PostmanRequest; event?: PostmanEvent[] };
type Step = { folder: string; name: string; request: PostmanRequest; expected: number; tests: string };

const collection = JSON.parse(
  readFileSync(new URL('../postman/coursehub-v1.postman_collection.json', import.meta.url), 'utf8'),
) as { item: PostmanItem[]; variable: { key: string; value: string }[] };
const environment = JSON.parse(
  readFileSync(new URL('../postman/coursehub-local.postman_environment.json', import.meta.url), 'utf8'),
) as { values: { key: string; value: string }[] };

function steps(items: PostmanItem[], folder = ''): Step[] {
  return items.flatMap((item) => {
    if (item.item) return steps(item.item, item.name);
    const tests = item.event?.find((event) => event.listen === 'test')?.script.exec.join('\n') ?? '';
    const status = /have\.status\((\d{3})\)/.exec(tests);
    if (!status) throw new Error(`"${item.name}" no declara el código esperado`);
    return [{ folder, name: item.name, request: item.request!, expected: Number(status[1]), tests }];
  });
}

const flow = steps(collection.item);

// '{{baseUrl}}/v1/courses/{{courseId}}?page=1' → '/v1/courses/{id}' (forma de OpenAPI).
function documentedPath(raw: string): string {
  return raw
    .replace('{{baseUrl}}', '')
    .split('?')[0]
    .replace(/\{\{\w+\}\}/g, '{id}');
}

describe('Postman collection vs API (e2e)', () => {
  let app: INestApplication;
  let doc: OpenAPIObject;

  beforeEach(async () => {
    app = await createTestApp();
    await resetDatabase(app);
    doc = buildOpenApiDocument(app);
  });

  afterEach(async () => {
    await app.close();
  });

  it('only calls documented /v1 operations with documented status codes', () => {
    for (const step of flow) {
      const path = documentedPath(step.request.url.raw);
      const method = step.request.method.toLowerCase();
      // Única excepción intencional: la ruta antigua sin versión, que debe dar 404.
      if (!path.startsWith('/v1/')) {
        expect({ step: step.name, expected: step.expected }).toEqual({ step: step.name, expected: 404 });
        continue;
      }
      const operation = (doc.paths[path] as Record<string, { responses: object }> | undefined)?.[method];
      expect({ step: step.name, documented: Boolean(operation) }).toEqual({ step: step.name, documented: true });
      expect({ step: step.name, statuses: Object.keys(operation!.responses) }).toEqual({
        step: step.name,
        statuses: expect.arrayContaining([String(step.expected)]),
      });
    }
  });

  it('keeps URL, tokens and credentials in variables, never in the files', () => {
    const files = JSON.stringify(collection) + JSON.stringify(environment);
    expect(files).not.toMatch(/eyJ[\w-]+\.[\w-]+\./); // ningún JWT pegado
    expect(files).not.toContain(PRACTICE_PASSWORD);
    for (const step of flow) {
      expect(step.request.url.raw.startsWith('{{baseUrl}}')).toBe(true);
      for (const { value } of step.request.auth?.bearer ?? []) expect(value).toMatch(/^\{\{\w+\}\}x?$/);
      const body = step.request.body ? JSON.parse(step.request.body.raw) : {};
      if ('password' in body) expect(body.password).toMatch(/^\{\{\w+\}\}$/);
    }
    for (const variable of [...collection.variable, ...environment.values]) {
      if (variable.key !== 'baseUrl') expect({ [variable.key]: variable.value }).toEqual({ [variable.key]: '' });
    }
  });

  it('runs the collection flow against a live instance and gets the expected codes', async () => {
    // Cuenta docente/admin de práctica para la carpeta de escritura (rol asignado en la base de prueba).
    const writerEmail = 'writer-collection@example.edu';
    const register = await fetchJson(app, 'POST', '/v1/auth/register', undefined, {
      email: writerEmail,
      password: PRACTICE_PASSWORD,
    });
    await app.get(DataSource).getRepository(User).update(register.body.id, { role: UserRole.ADMIN });

    // Mismos valores que dejan los scripts de la colección en sus variables.
    const vars: Record<string, string> = {
      studentEmail: 'client-e2e@example.edu',
      studentPassword: 'pw-collection-e2e',
      writerEmail,
      writerPassword: PRACTICE_PASSWORD,
      $timestamp: '1',
    };
    const fill = (text: string) => text.replace(/\{\{(\$?\w+)\}\}/g, (_, key: string) => vars[key] ?? '');

    for (const step of flow) {
      const { request } = step;
      const url = fill(request.url.raw.replace('{{baseUrl}}', ''));
      const bearer = request.auth?.bearer?.find((entry) => entry.key === 'token')?.value;
      const response = await fetchJson(
        app,
        request.method,
        url,
        bearer ? fill(bearer) : undefined,
        request.body ? JSON.parse(fill(request.body.raw)) : undefined,
      );
      expect({ step: `${step.folder} › ${step.name}`, status: response.status }).toEqual({
        step: `${step.folder} › ${step.name}`,
        status: step.expected,
      });
      // Variables que guardan los scripts pm.collectionVariables.set(...) de la colección.
      if (step.tests.includes("set('token'")) vars.token = response.body.accessToken;
      if (step.tests.includes("set('writerToken'")) vars.writerToken = response.body.accessToken;
      if (step.tests.includes("set('courseId'")) vars.courseId = String(response.body.id);
    }
  });
});

// Solicitud HTTP real (como Postman) contra la aplicación escuchando en un puerto efímero.
async function fetchJson(
  app: INestApplication,
  method: string,
  url: string,
  token?: string,
  body?: unknown,
): Promise<{ status: number; body: Record<string, unknown> & { id?: number; accessToken?: string } }> {
  const server = app.getHttpServer() as Server;
  if (!server.listening) await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  const response = await fetch(`http://127.0.0.1:${port}${url}`, {
    method,
    headers: {
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...(token === undefined ? {} : { Authorization: `Bearer ${token}` }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  return { status: response.status, body: text ? JSON.parse(text) : {} };
}
