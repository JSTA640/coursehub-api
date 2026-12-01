import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { UserRole } from '../src/users/user-role.enum.js';
import { createTestApp, resetDatabase, tokenFor } from './utils/e2e-app.js';

// Sesión 31 · Riesgo R1: DELETE /v1/students/:id y DELETE /v1/enrollments/:id eran públicos.
// Ahora siguen el mismo criterio que DELETE /v1/courses/:id: JWT (401) y rol admin (403).
// Cada rechazo comprueba además que el recurso sigue existiendo.
describe('Rutas destructivas de estudiantes y matrículas (e2e)', () => {
  let app: INestApplication<App>;
  let bearer: Record<UserRole, { Authorization: string }>;
  let studentId: number;
  let enrollmentId: number;

  beforeEach(async () => {
    app = await createTestApp();
    await resetDatabase(app);
    const server = app.getHttpServer();

    bearer = {} as typeof bearer;
    for (const role of [UserRole.ADMIN, UserRole.TEACHER, UserRole.STUDENT]) {
      bearer[role] = { Authorization: `Bearer ${await tokenFor(app, role)}` };
    }

    const course = await request(server)
      .post('/v1/courses')
      .set(bearer[UserRole.TEACHER])
      .send({ title: 'Seguridad de APIs', level: 'beginner' })
      .expect(201);
    const student = await request(server)
      .post('/v1/students')
      .send({ name: 'Ana Torres', email: 'ana.torres@example.edu', age: 20, career: 'Software', semester: 4 })
      .expect(201);
    studentId = student.body.id;
    const enrollment = await request(server)
      .post('/v1/enrollments')
      .send({ studentId, courseId: course.body.id })
      .expect(201);
    enrollmentId = enrollment.body.id;
  });

  afterEach(async () => {
    await app.close();
  });

  describe.each([
    ['students', () => `/v1/students/${studentId}`, () => `/v1/students/${studentId}`],
    ['enrollments', () => `/v1/enrollments/${enrollmentId}`, () => `/v1/enrollments?studentId=${studentId}`],
  ])('DELETE /v1/%s/:id', (_name, target, check) => {
    const stillExists = async () => {
      const response = await request(app.getHttpServer()).get(check()).expect(200);
      if ('items' in response.body) expect(response.body.items).toHaveLength(1);
    };

    it('responde 401 sin token y no borra nada', async () => {
      const response = await request(app.getHttpServer()).delete(target()).expect(401);
      expect(response.body).toMatchObject({ statusCode: 401, message: 'Unauthorized' });
      await stillExists();
    });

    it.each([UserRole.STUDENT, UserRole.TEACHER])('responde 403 a un %s y no borra nada', async (role) => {
      const response = await request(app.getHttpServer()).delete(target()).set(bearer[role]).expect(403);
      expect(response.body).toMatchObject({ statusCode: 403, message: 'Forbidden resource' });
      await stillExists();
    });
  });

  it('un admin cancela la matrícula y luego elimina al estudiante (204)', async () => {
    const server = app.getHttpServer();
    const admin = bearer[UserRole.ADMIN];

    await request(server).delete(`/v1/enrollments/${enrollmentId}`).set(admin).expect(204);
    const remaining = await request(server).get(`/v1/enrollments?studentId=${studentId}`).expect(200);
    expect(remaining.body.items).toHaveLength(0);

    await request(server).delete(`/v1/students/${studentId}`).set(admin).expect(204);
    await request(server).get(`/v1/students/${studentId}`).expect(404);
  });
});
