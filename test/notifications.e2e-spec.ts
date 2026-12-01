import type { AddressInfo } from 'node:net';
import { INestApplication } from '@nestjs/common';
import { io, type Socket } from 'socket.io-client';
import request from 'supertest';
import { UserRole } from '../src/users/user-role.enum.js';
import { createTestApp, resetDatabase, tokenFor } from './utils/e2e-app.js';

// Sesión 30: el aviso `course.created` llega por WebSocket solo a clientes con JWT válido.
describe('WebSocket /notifications (e2e)', () => {
  let app: INestApplication;
  let baseUrl: string;
  const sockets: Socket[] = [];

  const connect = (token?: string): Socket => {
    const socket = io(`${baseUrl}/notifications`, {
      auth: token ? { token } : {},
      transports: ['websocket'],
      reconnection: false,
    });
    sockets.push(socket);
    return socket;
  };
  const connected = (socket: Socket) =>
    new Promise<void>((resolve, reject) => {
      socket.once('connect', () => resolve());
      socket.once('connect_error', reject);
    });
  const rejected = (socket: Socket) =>
    new Promise<Error>((resolve, reject) => {
      socket.once('connect', () => reject(new Error('should not connect')));
      socket.once('connect_error', resolve);
    });

  beforeEach(async () => {
    app = await createTestApp();
    await resetDatabase(app);
    await app.listen(0);
    const { port } = app.getHttpServer().address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${port}`;
  });

  afterEach(async () => {
    sockets.splice(0).forEach((socket) => socket.disconnect());
    await app.close();
  });

  it('rejects a connection without token', async () => {
    const error = await rejected(connect());
    expect(error.message).toBe('Unauthorized');
  });

  it('rejects a connection with an invalid token', async () => {
    const error = await rejected(connect('not-a-real-token'));
    expect(error.message).toBe('Unauthorized');
  });

  it('notifies connected users when a teacher creates a course', async () => {
    const teacher = await tokenFor(app, UserRole.TEACHER);
    const student = await tokenFor(app, UserRole.STUDENT);
    const listener = connect(student);
    await connected(listener);
    const received = new Promise<Record<string, unknown>>((resolve) =>
      listener.once('course.created', resolve),
    );

    const created = await request(app.getHttpServer())
      .post('/v1/courses')
      .set('Authorization', `Bearer ${teacher}`)
      .send({ title: 'Docker en producción', level: 'intermediate' })
      .expect(201);

    await expect(received).resolves.toEqual({
      id: created.body.id,
      title: 'Docker en producción',
      level: 'intermediate',
      createdByUserId: created.body.createdByUserId,
      occurredAt: expect.any(String),
    });
  });

  it('sends nothing when the REST request is rejected (403)', async () => {
    const student = await tokenFor(app, UserRole.STUDENT);
    const listener = connect(student);
    await connected(listener);
    const events: unknown[] = [];
    listener.on('course.created', (event) => events.push(event));

    await request(app.getHttpServer())
      .post('/v1/courses')
      .set('Authorization', `Bearer ${student}`)
      .send({ title: 'No permitido', level: 'beginner' })
      .expect(403);
    await new Promise((resolve) => setTimeout(resolve, 300));

    expect(events).toEqual([]);
  });
});
