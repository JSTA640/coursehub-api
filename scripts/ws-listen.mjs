// Sesión 30 · Cliente de práctica: se conecta a /notifications y muestra cada `course.created`.
// Uso:  TOKEN=<accessToken de POST /v1/auth/login> npm run ws:listen
// El token va en el handshake (auth.token), nunca en la URL.
import { io } from 'socket.io-client';

const baseUrl = process.env.API_URL ?? `http://localhost:${process.env.PORT ?? 3000}`;
const token = process.env.TOKEN;
const now = () => new Date().toLocaleTimeString();

if (!token) {
  console.error('Falta TOKEN. Ejemplo: TOKEN=eyJ... npm run ws:listen');
  process.exit(1);
}

const socket = io(`${baseUrl}/notifications`, { auth: { token }, transports: ['websocket'] });

socket.on('connect', () => {
  console.log(`[${now()}] Conectado a ${baseUrl}/notifications (socket ${socket.id})`);
  console.log(`[${now()}] Esperando course.created... (crea un curso con POST /v1/courses; Ctrl+C para salir)`);
});
socket.on('connect_error', (error) => {
  console.error(`[${now()}] Conexión rechazada: ${error.message}`);
  process.exit(1);
});
socket.on('course.created', (event) => {
  console.log(`[${now()}] course.created`);
  console.log(JSON.stringify(event, null, 2));
});
socket.on('session.expired', (event) => console.log(`[${now()}] session.expired: ${event.message}`));
socket.on('disconnect', (reason) => {
  console.log(`[${now()}] Desconectado: ${reason}`);
  if (reason === 'io server disconnect') process.exit(0);
});
