// Sesión 32 · Demostración reproducible, SOLO contra una API y una base locales.
// Uso:  npm run start:dev        (en otra terminal)
//       npm run demo             (o DEMO_PAUSE=1 npm run demo para avanzar bloque a bloque con Enter)
// No pide secretos personales: usa cuentas de práctica ficticias (@example.edu) y una contraseña de práctica.
// Cada paso declara el estado esperado y lo compara con el real. La salida se guarda en demo-results/
// (ignorado por git): es el plan alterno si algo falla en vivo, no un sustituto del sistema funcionando.
import { mkdirSync, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline/promises';
import pg from 'pg';
import { io } from 'socket.io-client';

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);
const baseUrl = process.env.API_URL ?? `http://localhost:${process.env.PORT ?? 3000}`;
const API = `${baseUrl}/v1`;
const PASSWORD = process.env.DEMO_PASSWORD ?? 'practice-password-2026';
const ACCOUNTS = {
  admin: 'admin.demo@example.edu',
  teacher: 'docente.demo@example.edu',
  otherTeacher: 'otro.docente.demo@example.edu',
  student: 'estudiante.demo@example.edu',
};
const ROLES = { admin: 'admin', teacher: 'teacher', otherTeacher: 'teacher', student: 'student' };

// Barreras: nunca contra un servidor remoto ni contra producción.
if (!LOCAL_HOSTS.has(new URL(baseUrl).hostname) || !LOCAL_HOSTS.has(process.env.DB_HOST ?? 'localhost')) {
  console.error('Rechazado: la demostración solo se ejecuta contra una API y una base locales.');
  process.exit(1);
}
if (process.env.NODE_ENV === 'production') {
  console.error('Rechazado: NODE_ENV=production. La demostración asigna roles directamente en la base.');
  process.exit(1);
}

const lines = [];
const out = (text = '') => {
  console.log(text);
  lines.push(text);
};
let failures = 0;
const rl = process.env.DEMO_PAUSE ? createInterface({ input: process.stdin, output: process.stdout }) : null;

async function block(title) {
  if (rl) await rl.question(`\n[Enter] ${title}`);
  out(`\n## ${title}`);
}

async function call(method, path, { token, body } = {}) {
  const response = await fetch(`${API}${path}`, {
    method,
    headers: {
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await response.text();
  return { status: response.status, body: text ? JSON.parse(text) : null };
}

// Muestra la solicitud, el estado esperado, el real y el mensaje de error si lo hay (nunca el token).
async function step(label, expected, method, path, options = {}) {
  const result = await call(method, path, options);
  const ok = result.status === expected;
  if (!ok) failures++;
  const who = options.token ? ` [${options.as}]` : options.as === 'anon' ? ' [sin token]' : '';
  const detail = result.status >= 400 ? ` → "${[].concat(result.body?.message).join('; ')}"` : '';
  out(`${ok ? '✓' : '✗'} ${label}: ${method} /v1${path}${who} · esperado ${expected}, obtenido ${result.status}${detail}`);
  return result;
}

const health = await fetch(`${baseUrl}/health`).catch(() => null);
if (!health?.ok) {
  console.error(`La API no responde en ${baseUrl}/health. Iníciala antes (npm run start:dev).`);
  process.exit(1);
}

out(`# Demostración CourseHub API · ${new Date().toISOString()}`);
out(`API: ${baseUrl} · Node ${process.version} · NODE_ENV=${process.env.NODE_ENV ?? 'development'}`);

// ---------------------------------------------------------------- 0. Datos mínimos
await block('Preparación: cuentas de práctica y datos mínimos');
for (const email of Object.values(ACCOUNTS)) {
  const r = await call('POST', '/auth/register', { body: { email, password: PASSWORD } });
  if (r.status !== 201 && r.status !== 409) throw new Error(`Registro de ${email}: ${r.status}`);
}
// No existe endpoint para elegir rol (decisión de la Sesión 19): se asigna en la base local.
const db = new pg.Client({
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT ?? 5432),
  database: process.env.DB_NAME,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
});
await db.connect();
for (const [key, email] of Object.entries(ACCOUNTS)) {
  await db.query('UPDATE users SET role = $1 WHERE email = $2', [ROLES[key], email]);
}
await db.end();
const tokens = {};
for (const [key, email] of Object.entries(ACCOUNTS)) {
  const r = await call('POST', '/auth/login', { body: { email, password: PASSWORD } });
  if (r.status !== 200) throw new Error(`Login de ${email}: ${r.status} (¿límite de 5/min? espera un minuto)`);
  tokens[key] = r.body.accessToken;
}
out(`Cuentas listas: ${Object.entries(ACCOUNTS).map(([k, e]) => `${e} (${ROLES[k]})`).join(', ')}`);
const as = (key) => ({ token: tokens[key], as: key });

// ---------------------------------------------------------------- 2. Arquitectura + extensión
await block('Bloque 2 · Arquitectura: ruta → caso de uso → puerto → TypeORM (y aviso WebSocket)');
const socket = io(`${baseUrl}/notifications`, { auth: { token: tokens.student }, transports: ['websocket'] });
await new Promise((resolve, reject) => {
  socket.on('connect', resolve);
  socket.on('connect_error', reject);
});
const notified = new Promise((resolve) => socket.once('course.created', resolve));
const created = await step('Docente crea un curso (es su propietario)', 201, 'POST', '/courses', {
  ...as('teacher'),
  body: { title: `Demo defensa ${Date.now()}`, level: 'beginner' },
});
const courseId = created.body.id;
const event = await Promise.race([notified, new Promise((r) => setTimeout(() => r(null), 3000))]);
socket.close();
if (!event) failures++;
out(`${event ? '✓' : '✗'} Extensión: un estudiante conectado por WebSocket recibe course.created (id ${event?.id})`);
await step('Propietario edita su curso (UpdateCourseUseCase)', 200, 'PATCH', `/courses/${courseId}`, {
  ...as('teacher'),
  body: { title: 'Demo defensa (editado)' },
});

// ---------------------------------------------------------------- 3. Seguridad
await block('Bloque 3 · Seguridad: autenticación (401), autorización (403) y manejo de error');
await step('Sin token', 401, 'GET', '/auth/me', { as: 'anon' });
await step('Token alterado', 401, 'GET', '/auth/me', { token: `${tokens.student}x`, as: 'token alterado' });
await step('Identidad del token', 200, 'GET', '/auth/me', as('student'));
await step('Rol insuficiente (student crea curso)', 403, 'POST', '/courses', {
  ...as('student'),
  body: { title: 'No debería existir', level: 'beginner' },
});
await step('Propiedad: otro docente edita el curso', 403, 'PATCH', `/courses/${courseId}`, {
  ...as('otherTeacher'),
  body: { title: 'Intento ajeno' },
});
await step('Validación del DTO', 400, 'POST', '/courses', { ...as('teacher'), body: { title: '', level: 'expert' } });
await step('Recurso inexistente', 404, 'GET', '/courses/999999');

// Corrección de la Sesión 31: borrar ya no es público.
const student = await step('Alta de estudiante', 201, 'POST', '/students', {
  body: { name: 'Ana Demo', email: `ana.demo.${Date.now()}@example.edu`, age: 20, career: 'Software', semester: 4 },
});
const enrollment = await step('Matrícula', 201, 'POST', '/enrollments', {
  body: { studentId: student.body.id, courseId },
});
await step('Cancelar matrícula sin token (Sesión 31)', 401, 'DELETE', `/enrollments/${enrollment.body.id}`, { as: 'anon' });
await step('Cancelar matrícula como docente (Sesión 31)', 403, 'DELETE', `/enrollments/${enrollment.body.id}`, as('teacher'));
await step('Cancelar matrícula como admin', 204, 'DELETE', `/enrollments/${enrollment.body.id}`, as('admin'));
await step('Eliminar estudiante como admin', 204, 'DELETE', `/students/${student.body.id}`, as('admin'));
await step('Eliminar curso como admin (limpieza)', 200, 'DELETE', `/courses/${courseId}`, as('admin'));

rl?.close();
out(`\nResultado: ${failures === 0 ? 'todos los pasos coinciden con lo esperado' : `${failures} paso(s) no coinciden`}`);

mkdirSync('demo-results', { recursive: true });
const file = `demo-results/demo-${new Date().toISOString().replace(/[:.]/g, '-')}.md`;
writeFileSync(file, `${lines.join('\n')}\n`);
console.log(`Salida registrada en ${file}`);
process.exit(failures === 0 ? 0 : 1);
