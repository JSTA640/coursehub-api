import { Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import {
  type OnGatewayConnection,
  type OnGatewayDisconnect,
  type OnGatewayInit,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import type { Namespace, Socket } from 'socket.io';
import type {
  CourseCreatedEvent,
  CourseEventsPublisher,
} from '../courses/application/ports/course-events.publisher.js';
import { authenticateSocket, type SocketIdentity } from './socket-auth.js';

export const NOTIFICATIONS_NAMESPACE = 'notifications';
export const COURSE_CREATED = 'course.created';
export const SESSION_EXPIRED = 'session.expired';

// Sesión 30 · Extensión WebSocket: aviso en tiempo real cuando se crea un curso.
// - Solo servidor → cliente: el gateway no declara @SubscribeMessage, así que no acepta comandos.
// - Toda conexión pasa por JWT en el handshake; sin token válido no hay conexión.
// - Al expirar el token, el servidor cierra la conexión (no queda "sesión eterna").
// La REST API sigue siendo la única forma de crear cursos.
@WebSocketGateway({ namespace: NOTIFICATIONS_NAMESPACE })
export class CourseEventsGateway
  implements
    OnGatewayInit,
    OnGatewayConnection,
    OnGatewayDisconnect,
    CourseEventsPublisher
{
  @WebSocketServer()
  private readonly namespace: Namespace;

  private readonly logger = new Logger('Notifications');
  private readonly expiryTimers = new Map<string, NodeJS.Timeout>();

  constructor(private readonly jwt: JwtService) {}

  // Middleware de socket.io: se ejecuta antes de aceptar la conexión. Un rechazo llega
  // al cliente como `connect_error` con mensaje "Unauthorized".
  afterInit(namespace: Namespace): void {
    namespace.use((socket, next) => {
      authenticateSocket(socket, this.jwt)
        .then((identity) => {
          socket.data.identity = identity;
          next();
        })
        .catch((error: Error) => {
          this.logger.warn(`rejected socket ${socket.id}: ${error.message}`);
          next(error);
        });
    });
  }

  handleConnection(socket: Socket): void {
    const { user, expiresAt } = socket.data.identity as SocketIdentity;
    const timer = setTimeout(
      () => {
        socket.emit(SESSION_EXPIRED, {
          message: 'Token expired, reconnect with a new token',
        });
        socket.disconnect(true);
      },
      Math.max(expiresAt - Date.now(), 0),
    );
    timer.unref();
    this.expiryTimers.set(socket.id, timer);
    // Sin correo ni token en el registro: id y rol bastan para diagnosticar.
    this.logger.log(
      `connected user=${user.id} role=${user.role} clients=${this.expiryTimers.size}`,
    );
  }

  handleDisconnect(socket: Socket): void {
    clearTimeout(this.expiryTimers.get(socket.id));
    this.expiryTimers.delete(socket.id);
  }

  courseCreated(event: CourseCreatedEvent): void {
    this.namespace.emit(COURSE_CREATED, event);
    this.logger.log(
      `${COURSE_CREATED} id=${event.id} sent to ${this.expiryTimers.size} client(s)`,
    );
  }
}
