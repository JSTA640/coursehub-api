import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { ThrottlerGuard } from '@nestjs/throttler';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module.js';
import { configureVersioning } from '../src/config/versioning.config.js';
import { Course } from '../src/courses/entities/course.entity.js';
import { Enrollment } from '../src/enrollments/entities/enrollment.entity.js';
import { Student } from '../src/students/entities/student.entity.js';
import { User } from '../src/users/entities/user.entity.js';
import { UserRole } from '../src/users/user-role.enum.js';
import { resetDatabase } from './utils/e2e-app.js';

describe('AppController (e2e)', () => {
  let app: INestApplication | undefined;
  let studentId: number | undefined;
  let otherStudentId: number | undefined;
  let enrollmentId: number | undefined;
  let otherEnrollmentId: number | undefined;
  let userId: number | undefined;
  let courseIds: number[] = [];

  async function createApp(): Promise<INestApplication> {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      // El límite de tasa tiene su propia prueba (auth.throttle.spec.ts); aquí
      // se desactiva para que el flujo completo no reciba 429.
      .overrideProvider(ThrottlerGuard)
      .useValue({ canActivate: () => true })
      .compile();

    const application = moduleFixture.createNestApplication();
    configureVersioning(application);
    application.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );
    await application.init();
    return application;
  }

  // Cuenta de práctica con rol admin asignado directamente en la base de datos.
  async function createAdminToken(
    server: ReturnType<INestApplication['getHttpServer']>,
    tag: string,
  ): Promise<string> {
    const email = `admin-e2e-${tag}@example.edu`;
    const password = 'practice-password-2026';
    const registration = await request(server)
      .post('/v1/auth/register')
      .send({ email, password })
      .expect(201);
    userId = registration.body.id;
    await app!.get(DataSource).getRepository(User).update(userId!, { role: UserRole.ADMIN });
    const login = await request(server).post('/v1/auth/login').send({ email, password }).expect(200);
    return login.body.accessToken;
  }

  beforeEach(async () => {
    studentId = undefined;
    otherStudentId = undefined;
    enrollmentId = undefined;
    otherEnrollmentId = undefined;
    userId = undefined;
    courseIds = [];
    app = await createApp();
    // Sesión 25: base coursehub_test reinicializada antes de cada caso.
    await resetDatabase(app);
  });

  it('registers and authenticates accounts without exposing credentials', async () => {
    const server = app!.getHttpServer();
    const email = `auth-e2e-${Date.now()}-${process.pid}@example.edu`;
    const password = 'practice-password-2026';

    const registration = await request(server)
      .post('/v1/auth/register')
      .send({ email, password })
      .expect(201);
    userId = registration.body.id;
    expect(registration.body).toEqual({
      id: userId,
      email,
      role: UserRole.STUDENT,
      createdAt: expect.any(String),
    });
    expect(registration.text).not.toContain('password');

    await request(server)
      .post('/v1/auth/register')
      .send({ email: ` ${email.toUpperCase()} `, password })
      .expect(409);

    const login = await request(server)
      .post('/v1/auth/login')
      .send({ email: ` ${email.toUpperCase()} `, password })
      .expect(200);
    expect(login.body).toEqual({ accessToken: expect.any(String), user: registration.body });
    expect(login.text).not.toContain('password');

    const incorrectPassword = await request(server)
      .post('/v1/auth/login')
      .send({ email, password: 'different-practice-password' })
      .expect(401);
    const unknownEmail = await request(server)
      .post('/v1/auth/login')
      .send({ email: `unknown-${email}`, password })
      .expect(401);
    // Mismo error público (sin pistas sobre la cuenta); solo cambian timestamp y requestId.
    const stable = ({ statusCode, error, message, path }: Record<string, unknown>) => ({
      statusCode, error, message, path,
    });
    expect(stable(unknownEmail.body)).toEqual(stable(incorrectPassword.body));

    await request(server)
      .post('/v1/auth/login')
      .send({ email: 'not-an-email', password: 'short' })
      .expect(400);
  });

  it('returns uniform public errors for 400, 404 and unexpected 500', async () => {
    const server = app!.getHttpServer();

    const badId = await request(server).get('/v1/courses/abc').expect(400);
    expect(badId.body).toMatchObject({ statusCode: 400, error: 'Bad Request', path: '/v1/courses/abc' });

    const missing = await request(server).get('/v1/courses/2147483647').expect(404);
    expect(missing.body).toMatchObject({ statusCode: 404, error: 'Not Found' });

    const unexpected = await request(server).get('/diagnostics/unexpected-error').expect(500);
    expect(unexpected.body).toEqual({
      statusCode: 500,
      error: 'Internal Server Error',
      message: 'Internal server error',
      path: '/diagnostics/unexpected-error',
      timestamp: expect.any(String),
      requestId: unexpected.headers['x-request-id'],
    });
    expect(unexpected.text).not.toMatch(/SELECT|password_hash|stack/);
    expect(unexpected.headers['x-response-time']).toMatch(/^\d+ms$/);
  });

  it('/ (GET)', () => {
    return request(app!.getHttpServer())
      .get('/')
      .expect(200)
      .expect('CourseHub API está en línea y funcionando correctamente.');
  });

  it('persists students and enrollments and enforces their business rules', async () => {
    const server = app!.getHttpServer();
    const uniqueTag = `${Date.now()}-${process.pid}`;
    const email = `e2e-${uniqueTag}@example.edu`;
    const career = `E2E-${uniqueTag}`;
    const adminToken = await createAdminToken(server, uniqueTag);
    const auth = { Authorization: `Bearer ${adminToken}` };

    const firstCourseResponse = await request(server)
      .post('/v1/courses')
      .set(auth)
      .send({ title: `Curso prueba ${uniqueTag}`, level: 'beginner' })
      .expect(201);
    const firstCourseId: number = firstCourseResponse.body.id;
    courseIds.push(firstCourseId);

    // PATCH pasa por UpdateCourseUseCase y el adaptador TypeORM: mismo contrato HTTP.
    const renamed = await request(server)
      .patch(`/v1/courses/${firstCourseId}`)
      .set(auth)
      .send({ title: `Curso prueba ${uniqueTag}` })
      .expect(200);
    expect(renamed.body).toMatchObject({ id: firstCourseId, title: `Curso prueba ${uniqueTag}` });
    await request(server).patch('/v1/courses/2147483647').set(auth).send({ title: 'x' }).expect(404);
    await request(server).patch(`/v1/courses/${firstCourseId}`).send({ title: 'x' }).expect(401);

    const paginationCourseTitles = [`Álgebra ${uniqueTag}`, `Biología ${uniqueTag}`,
      `Cálculo ${uniqueTag}`, `Diseño ${uniqueTag}`, `Estadística ${uniqueTag}`,
      `Física ${uniqueTag}`, `Geometría ${uniqueTag}`];
    for (const title of paginationCourseTitles) {
      const response = await request(server)
        .post('/v1/courses')
        .set(auth)
        .send({ title, level: 'beginner' })
        .expect(201);
      courseIds.push(response.body.id);
    }

    const secondCourseResponse = await request(server)
      .post('/v1/courses')
      .set(auth)
      .send({ title: `Otro curso ${uniqueTag}`, level: 'intermediate' })
      .expect(201);
    const secondCourseId: number = secondCourseResponse.body.id;
    courseIds.push(secondCourseId);

    const firstPage = await request(server)
      .get('/v1/courses')
      .query({ level: 'beginner', page: 1, limit: 3, sortBy: 'title', order: 'ASC' })
      .expect(200);
    const secondPage = await request(server)
      .get('/v1/courses')
      .query({ level: 'beginner', page: 2, limit: 3, sortBy: 'title', order: 'ASC' })
      .expect(200);
    expect(firstPage.body.items).toHaveLength(3);
    expect(secondPage.body.items).toHaveLength(3);
    expect(firstPage.body.meta).toMatchObject({ page: 1, limit: 3 });
    expect(firstPage.body.meta.total).toBeGreaterThanOrEqual(8);
    expect(firstPage.body.meta.totalPages).toBeGreaterThanOrEqual(3);
    expect(firstPage.body.items.map((course: Course) => course.id))
      .not.toEqual(expect.arrayContaining(secondPage.body.items.map((course: Course) => course.id)));
    for (const page of [firstPage.body, secondPage.body]) {
      const titles = page.items.map((course: Course) => course.title);
      expect(titles).toEqual([...titles].sort((left, right) => left.localeCompare(right)));
    }

    for (const invalidQuery of [
      { page: 0 },
      { limit: 200 },
      { sortBy: 'createdAt' },
      { order: 'sideways' },
    ]) {
      await request(server).get('/v1/courses').query(invalidQuery).expect(400);
    }

    const defaultList = await request(server).get('/v1/courses').expect(200);
    expect(defaultList.body).toHaveProperty('items');
    expect(defaultList.body).toHaveProperty('meta');
    expect(defaultList.body.items.length).toBeLessThanOrEqual(10);
    expect(defaultList.body.meta).toMatchObject({ page: 1, limit: 10 });

    const studentResponse = await request(server)
      .post('/v1/students')
      .send({
        name: 'Estudiante de prueba',
        email,
        age: 20,
        career,
        semester: 4,
        isActive: true,
      })
      .expect(201);
    studentId = studentResponse.body.id;
    expect(studentResponse.body).toMatchObject({ email, isActive: true, semester: 4 });

    await request(server)
      .post('/v1/students')
      .send({
        name: 'Correo duplicado',
        email,
        age: 20,
        career,
        semester: 4,
      })
      .expect(409);

    const filteredStudents = await request(server)
      .get('/v1/students')
      .query({ career, semester: 4, isActive: true })
      .expect(200);
    expect(filteredStudents.body.map((student: Student) => student.id)).toContain(studentId);

    await request(server)
      .patch(`/v1/students/${studentId}`)
      .send({ name: 'Estudiante actualizado' })
      .expect(200);

    const enrollmentResponse = await request(server)
      .post('/v1/enrollments')
      .send({ studentId, courseId: firstCourseId })
      .expect(201);
    enrollmentId = enrollmentResponse.body.id;

    const otherStudentResponse = await request(server)
      .post('/v1/students')
      .send({
        name: 'Otro estudiante de prueba',
        email: `otro-${uniqueTag}@example.edu`,
        age: 22,
        career,
        semester: 5,
        isActive: true,
      })
      .expect(201);
    otherStudentId = otherStudentResponse.body.id;
    const otherEnrollmentResponse = await request(server)
      .post('/v1/enrollments')
      .send({ studentId: otherStudentId, courseId: secondCourseId })
      .expect(201);
    otherEnrollmentId = otherEnrollmentResponse.body.id;

    const enrollmentPageOne = await request(server)
      .get('/v1/enrollments')
      .query({
        search: uniqueTag,
        activeOnly: 'true',
        page: 1,
        limit: 1,
      })
      .expect(200);
    const enrollmentPageTwo = await request(server)
      .get('/v1/enrollments')
      .query({
        search: uniqueTag,
        activeOnly: 'true',
        page: 2,
        limit: 1,
      })
      .expect(200);
    expect(enrollmentPageOne.body.items).toHaveLength(1);
    expect(enrollmentPageTwo.body.items).toHaveLength(1);
    expect(enrollmentPageOne.body.meta).toMatchObject({ total: 2, page: 1, limit: 1 });
    expect(enrollmentPageTwo.body.meta).toMatchObject({ total: 2, page: 2, limit: 1 });
    expect(enrollmentPageOne.body.items[0].id).not.toBe(enrollmentPageTwo.body.items[0].id);
    expect(enrollmentPageOne.body.items[0]).toHaveProperty('student.name');
    expect(enrollmentPageOne.body.items[0]).toHaveProperty('course.title');

    const combinedFilters = await request(server)
      .get('/v1/enrollments')
      .query({
        search: `CURSO PRUEBA ${uniqueTag}`,
        studentId,
        courseId: firstCourseId,
        activeOnly: 'true',
        page: 1,
        limit: 5,
      })
      .expect(200);
    expect(combinedFilters.body.items).toHaveLength(1);
    expect(combinedFilters.body.items[0].id).toBe(enrollmentId);

    const injectionSearch = await request(server)
      .get('/v1/enrollments')
      .query({ search: "' OR 1=1 --", page: 1, limit: 5 })
      .expect(200);
    expect(injectionSearch.body).toMatchObject({
      items: [],
      meta: { total: 0, page: 1, limit: 5 },
    });
    const missingSearch = await request(server)
      .get('/v1/enrollments')
      .query({ search: `no-match-${uniqueTag}` })
      .expect(200);
    expect(missingSearch.body).toMatchObject({
      items: [],
      meta: { total: 0, page: 1, limit: 10 },
    });
    const invalidPage = await request(server)
      .get('/v1/enrollments')
      .query({ page: 0 })
      .expect(400);
    expect(invalidPage.body).toBeDefined();
    await request(server)
      .get('/v1/enrollments')
      .query({ activeOnly: 'sometimes' })
      .expect(400);

    await request(server)
      .post('/v1/enrollments')
      .send({ studentId, courseId: firstCourseId })
      .expect(409);

    await request(server)
      .patch(`/v1/students/${studentId}/status`)
      .send({ isActive: false })
      .expect(200);

    const inactiveStudents = await request(server)
      .get('/v1/students')
      .query({ career, isActive: false })
      .expect(200);
    expect(inactiveStudents.body.map((student: Student) => student.id)).toContain(studentId);

    await request(server)
      .post('/v1/enrollments')
      .send({ studentId, courseId: secondCourseId })
      .expect(400);

    await request(server)
      .delete(`/v1/students/${studentId}`)
      .set(auth)
      .expect(400);

    await app!.close();
    app = await createApp();

    const persistedStudent = await request(app.getHttpServer())
      .get(`/v1/students/${studentId}`)
      .expect(200);
    expect(persistedStudent.body).toMatchObject({
      id: studentId,
      name: 'Estudiante actualizado',
      email,
      isActive: false,
    });

    const persistedEnrollment = await request(app.getHttpServer())
      .get('/v1/enrollments')
      .query({ studentId, courseId: firstCourseId })
      .expect(200);
    expect(persistedEnrollment.body.items).toHaveLength(1);
    expect(persistedEnrollment.body.items[0]).toMatchObject({
      id: enrollmentId,
      student: { id: studentId, email },
      course: { id: firstCourseId },
    });

    await request(app.getHttpServer())
      .delete(`/v1/enrollments/${enrollmentId}`)
      .set(auth)
      .expect(204);
    enrollmentId = undefined;

    const remainingEnrollments = await request(app.getHttpServer())
      .get('/v1/enrollments')
      .query({ studentId, courseId: firstCourseId })
      .expect(200);
    expect(remainingEnrollments.body.items).toHaveLength(0);

    await request(app.getHttpServer())
      .patch(`/v1/students/${studentId}/status`)
      .send({ isActive: true })
      .expect(200);
    await request(app.getHttpServer())
      .delete(`/v1/students/${studentId}`)
      .set(auth)
      .expect(204);
    studentId = undefined;
    await request(app.getHttpServer())
      .delete(`/v1/enrollments/${otherEnrollmentId}`)
      .set(auth)
      .expect(204);
    otherEnrollmentId = undefined;
    await request(app.getHttpServer())
      .delete(`/v1/students/${otherStudentId}`)
      .set(auth)
      .expect(204);
    otherStudentId = undefined;

    for (const courseId of courseIds) {
      await request(app.getHttpServer()).delete(`/v1/courses/${courseId}`).set(auth).expect(200);
    }
    courseIds = [];
  });

  afterEach(async () => {
    if (!app) return;
    try {
      const dataSource = app.get(DataSource);
      if (enrollmentId !== undefined) {
        await dataSource.getRepository(Enrollment).delete(enrollmentId);
      }
      if (otherEnrollmentId !== undefined) {
        await dataSource.getRepository(Enrollment).delete(otherEnrollmentId);
      }
      if (studentId !== undefined) {
        await dataSource.getRepository(Student).delete(studentId);
      }
      if (otherStudentId !== undefined) {
        await dataSource.getRepository(Student).delete(otherStudentId);
      }
      if (userId !== undefined) {
        await dataSource.getRepository(User).delete(userId);
      }
      if (courseIds.length > 0) {
        await dataSource.getRepository(Course).delete(courseIds);
      }
    } finally {
      await app.close();
      app = undefined;
    }
  });
});
