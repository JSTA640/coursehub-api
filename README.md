# CourseHub API

API educativa desarrollada con NestJS, TypeORM y PostgreSQL para gestionar cursos, estudiantes y matrículas persistentes.

## Requisitos e instalación

- Node.js 20 o superior.
- npm.
- PostgreSQL 14 o superior.
- Docker Desktop (opcional, para la imagen de la Sesión 29).

```powershell
npm install
Copy-Item .env.example .env
```

Configura en `.env` los valores de conexión de tu PostgreSQL local (crea antes
la base indicada en `DB_NAME`).

> **Advertencia:** `.env` contiene credenciales reales, está en `.gitignore` y
> **no se comparte ni se entrega**. Solo `.env.example` (con valores ficticios)
> forma parte del repositorio.

## Variables de entorno

Todas se validan con Joi al iniciar ([env.validation.ts](src/config/env.validation.ts)).
Si falta una obligatoria o tiene un valor inválido, la API se detiene con un
mensaje que nombra la variable.

| Variable | Obligatoria | Valor por defecto | Descripción |
| --- | --- | --- | --- |
| `NODE_ENV` | No | `development` | `development`, `test` o `production`. |
| `PORT` | No | `3000` | Puerto HTTP de la API. |
| `DB_HOST` | Sí | — | Host de PostgreSQL. |
| `DB_PORT` | No | `5432` | Puerto de PostgreSQL. |
| `DB_NAME` | Sí | — | Nombre de la base de datos. |
| `DB_USER` | Sí | — | Usuario de PostgreSQL. |
| `DB_PASSWORD` | Sí | — | Contraseña (vacía solo fuera de producción). |
| `LOG_LEVEL` | No | `log` | `debug`, `log`, `warn` o `error`. |
| `JWT_SECRET` | Sí | — | Secreto aleatorio de al menos 32 caracteres; solo en `.env` o el entorno seguro. |
| `JWT_EXPIRES_IN` | No | `15m` | Duración del token de acceso; unidades admitidas: `ms`, `s`, `m`, `h`, `d`, `w`, `y`. |
| `CORS_ORIGINS` | No | `http://localhost:5173` | Orígenes web permitidos, separados por comas (`esquema://host[:puerto]`). No admite `*`. |

## Ambientes

La conexión se construye en [typeorm.config.ts](src/config/typeorm.config.ts)
con `TypeOrmModule.forRootAsync` y `ConfigService`; no hay host, usuario ni
contraseña escritos en TypeScript.

| Decisión | Desarrollo | Producción |
| --- | --- | --- |
| Fuente de valores | `.env` local | Variables seguras del entorno de despliegue |
| `synchronize` | `true` (solo con `NODE_ENV=development`) | `false` |
| Cambios de esquema | Ajuste local desechable | Migraciones revisadas |

Al iniciar se registra una línea sin secretos, por ejemplo
`[TypeORM] env=production host=localhost port=5432 db=coursehub synchronize=false`.
Nunca se registran el usuario ni la contraseña.

## Ejecución

```bash
# Desarrollo
npm run start:dev

# Producción
npm run build
npm run start:prod
```

La API queda disponible en `http://localhost:<PORT>` (por defecto
`http://localhost:3000`; los ejemplos usan ese puerto). Los módulos de cursos,
estudiantes y matrículas usan la misma conexión PostgreSQL; estudiantes y
matrículas permanecen almacenados tras reiniciar la API.

## Endpoints

| Método | Ruta | Descripción | Parámetros / body | Acceso |
| --- | --- | --- | --- | --- |
| `POST` | `/courses` | Crea un curso; el propietario es el usuario autenticado. | `{ "title": "Bases de datos", "level": "beginner" }` | JWT · `admin`, `teacher` |
| `GET` | `/courses` | Lista cursos con paginación y orden estable. | `level`, `page`, `limit`, `sortBy`, `order` opcionales | Público |
| `GET` | `/courses/:id` | Consulta curso. | ID positivo | Público |
| `PATCH` | `/courses/:id` | Modifica curso. | Body parcial validado por `UpdateCourseDto` | JWT · `admin` o `teacher` propietario |
| `DELETE` | `/courses/:id` | Elimina curso sin matrículas. | ID positivo | JWT · `admin` |
| `POST` | `/students` | Crea estudiante. | `name`, `email`, `age`, `career`, `semester`; `isActive` opcional | Público |
| `GET` | `/students` | Lista estudiantes. | Filtros opcionales combinables: `career`, `semester`, `isActive` | Público |
| `GET` | `/students/:id` | Consulta estudiante. | ID de estudiante | Público |
| `PATCH` | `/students/:id` | Modifica estudiante. | Body parcial validado por `UpdateStudentDto` | Público |
| `PATCH` | `/students/:id/status` | Cambia el estado activo. | `{ "isActive": false }` | Público |
| `DELETE` | `/students/:id` | Elimina estudiante activo sin matrículas. | ID de estudiante | JWT · `admin` (Sesión 31) |
| `POST` | `/enrollments` | Crea matrícula. | `{ "studentId": 1, "courseId": 1 }` | Público |
| `GET` | `/enrollments` | Busca y pagina matrículas incluyendo estudiante y curso. | `search`, `studentId`, `courseId`, `activeOnly`, `page`, `limit` | Público |
| `GET` | `/students/:studentId/enrollments` | Lista matrículas del estudiante. | ID de estudiante | Público |
| `GET` | `/courses/:courseId/enrollments` | Lista matrículas del curso. | ID de curso | Público |
| `DELETE` | `/enrollments/:id` | Cancela matrícula. | ID de matrícula | JWT · `admin` (Sesión 31) |
| `POST` | `/auth/register` | Registra una cuenta de usuario. | `{ "email": "ana@example.com", "password": "…" }` | Público |
| `POST` | `/auth/login` | Comprueba las credenciales y emite un token de acceso. | `{ "email": "ana@example.com", "password": "…" }` | Público |
| `GET` | `/auth/me` | Devuelve la identidad del token autenticado. | — | JWT |
| `GET` | `/diagnostics/unexpected-error` | Provoca un error inesperado de práctica (500 genérico). En producción responde `404`. | — | Público (solo desarrollo) |
| `GET` | `/health` | Estado de la API y de la base (`{ status, database }`); `503` si PostgreSQL no responde. Sin versión, sin límite de tasa, fuera de OpenAPI. | — | Público |
| `WS` | `/notifications` (socket.io) | Aviso `course.created` en tiempo real al crear un curso. Solo servidor → cliente. | `auth: { token }` en el handshake | JWT · cualquier rol |

## Registro de usuarios

`POST /auth/register` crea una cuenta (`User`, tabla `users`) y responde `201`
con `{ id, email, createdAt }`. El correo se limpia y pasa a minúsculas; la
contraseña debe tener entre 8 y 72 caracteres y se transforma con bcrypt
(12 rondas) antes de guardarse en `password_hash`. Ni la contraseña ni el hash
aparecen en respuestas o registros. Un correo repetido responde `409` y una
entrada inválida `400`. `User` es independiente de `Student`. Detalle y
evidencias en [docs/sesion-15-registro.md](docs/sesion-15-registro.md).

`POST /auth/login` compara la contraseña recibida con el hash persistido usando
`bcrypt.compare` y, si coincide, responde `200` con `{ accessToken, user }`.
El token es un JWT firmado cuya carga contiene únicamente `sub` (ID), `email` y `role`;
incluye también `iat` y `exp`. Su vencimiento predeterminado es de 15 minutos.
El payload de un JWT está firmado, no cifrado: no publiques ni compartas el
token y no incluyas secretos en él. Una cuenta inexistente o una contraseña
incorrecta responde `401` con el mismo mensaje genérico; una entrada inválida
responde `400`. Emitir un token no implementa por sí solo autorización: ver
[Roles, permisos y propiedad](#roles-permisos-y-propiedad-sesión-19).

## Protección de rutas con JWT

`JwtStrategy` de Passport extrae el token del encabezado
`Authorization: Bearer <token>`, verifica firma y expiración y prepara en
`request.user` únicamente `{ id, email, role }` (un token sin rol válido → `401`). `JwtAuthGuard` aplica esa estrategia
en las rutas marcadas explícitamente. `GET /auth/me` y las rutas de escritura de
cursos (`POST`, `PATCH`, `DELETE`) requieren un JWT; sin credencial, con una credencial alterada o expirada responden `401`
antes de ejecutar el controlador. El registro, el login y las demás rutas aún
no protegidas permanecen públicas en esta etapa. Autenticación válida no implica
autorización para todas las acciones: los roles y la propiedad se describen en la
sección siguiente.

## Roles, permisos y propiedad (Sesión 19)

Un JWT válido prueba **quién** hace la solicitud, no **qué** puede hacer. Por eso
las rutas de escritura de cursos aplican tres capas, en este orden:

1. `JwtAuthGuard` — identidad. Sin token, token alterado o expirado → `401`.
2. `RolesGuard` + `@Roles(...)` — permiso por rol. Rol no incluido → `403`.
3. `UpdateCourseUseCase` — propiedad. Un `teacher` solo modifica cursos cuyo
   `createdByUserId` coincide con su `id`; si no → `403`. `admin` gestiona cualquiera.

`User.role` es una enumeración cerrada (`admin`, `teacher`, `student`) con valor
por defecto `student` (menor privilegio). `POST /auth/register` no acepta `role`:
el `ValidationPipe` con `forbidNonWhitelisted` responde `400` si se envía.
`Course.createdByUserId` se toma siempre de `request.user.id`; el cliente no
puede enviarlo en `POST` ni en `PATCH` (`400`).

| Acción | Sin token | `student` | `teacher` ajeno | `teacher` propietario | `admin` |
| --- | --- | --- | --- | --- | --- |
| `POST /courses` | 401 | 403 | 201 | 201 | 201 |
| `PATCH /courses/:id` | 401 | 403 | 403 | 200 | 200 |
| `DELETE /courses/:id` | 401 | 403 | 403 | 403 | 200 |

**Identidad mínima autenticada:** el token y `request.user` contienen solo
`{ id, email, role }`. `id` permite evaluar la propiedad y `role` el permiso;
`email` se conserva para `/auth/me`. El rol viaja firmado en el JWT, así que un
cambio de rol se aplica cuando la persona vuelve a iniciar sesión (como máximo
`JWT_EXPIRES_IN`, 15 min por defecto).

Asignación controlada de roles en la base **local** (después de registrar las
cuentas de práctica con `POST /auth/register`; usa correos y contraseñas ficticios):

```sql
UPDATE users SET role = 'admin'   WHERE email = 'admin@example.com';
UPDATE users SET role = 'teacher' WHERE email = 'docente@example.com';
-- estudiante@example.com conserva el valor por defecto 'student'
```

Los cursos creados antes de esta sesión tienen `created_by_user_id = NULL` y solo
un `admin` puede modificarlos. Detalle y respuestas de cierre en
[docs/sesion-19-autorizacion.md](docs/sesion-19-autorizacion.md).

## Controles de seguridad para una API pública (Sesión 20)

La API aplica **defensa en profundidad**: ninguna capa sustituye a otra.

| Riesgo | Control principal | Control complementario |
| --- | --- | --- |
| Cuerpo malformado | DTO y `ValidationPipe` | Límite de tamaño de petición (100 kb por defecto en Express) |
| Token robado en tránsito | HTTPS/TLS | Vencimiento corto del JWT (`15m`) |
| Fuerza bruta de login | Rate limit (5/min) | Mensaje genérico `401` y hash bcrypt |
| Acción sin permiso | Roles y propiedad | Registro de auditoría |
| Sitio web no autorizado | CORS | JWT y autorización en el servidor |

**CORS.** Se habilita en `main.ts` solo para los orígenes de `CORS_ORIGINS`, con
métodos `GET, POST, PATCH, DELETE` y encabezados `Content-Type, Authorization`.
CORS solo indica a un **navegador** qué sitios pueden leer las respuestas; no
impide que Postman, un script o un servidor llamen a la API. Las rutas
protegidas siguen exigiendo JWT aunque el origen esté permitido.

**Rate limit.** `@nestjs/throttler` se aplica globalmente con 20 solicitudes por
minuto por IP; `POST /auth/login` está limitado a **5 intentos por minuto**. Al
superarlo la API responde `429 Too Many Requests` con un mensaje genérico y el
encabezado `Retry-After`, sin indicar si el correo o la contraseña eran
correctos. Los contadores viven en memoria: se reinician al reiniciar la API y no
se comparten entre varias instancias.

> **Reglas de despliegue**
> - **Producción requiere HTTPS.** Sin TLS, un token Bearer puede interceptarse y
>   reutilizarse aunque su firma sea válida. `http://localhost` solo se admite en
>   desarrollo; en producción la terminación TLS se realiza en el proxy,
>   balanceador o plataforma de despliegue.
> - **Los secretos viven solo en el entorno** (`.env` local o variables seguras
>   de la plataforma): `JWT_SECRET`, `DB_PASSWORD`, etc. Nunca en el código, el
>   repositorio, los logs ni las respuestas.
> - Detrás de un proxy, configura `trust proxy` para que el rate limit use la IP
>   real del cliente y no la del proxy.

Detalle y respuestas de cierre en
[docs/sesion-20-seguridad.md](docs/sesion-20-seguridad.md).

## Componentes transversales (Sesión 21)

Cada preocupación transversal vive en un único componente global, sin
`try/catch`, validaciones manuales ni logs repetidos en los controladores.

Orden real de ejecución en NestJS:

```text
Solicitud → middleware → guard → interceptor (antes) → pipe → controlador → interceptor (después) → respuesta
                                           ↘ filter si ocurre una excepción en cualquier etapa
```

| Componente | Archivo | Responsabilidad |
| --- | --- | --- |
| Middleware | `src/common/middleware/request-logger.middleware.ts` | Genera `X-Request-Id` y registra `method`, `path` (sin query), `status` y `durationMs` de cada solicitud. |
| Guards | `JwtAuthGuard`, `RolesGuard`, `ThrottlerGuard` | Deciden si la solicitud continúa (401, 403, 429). |
| Pipes | `ValidationPipe` global, `ParseIntPipe`, `ParseIdPipe` | Validan y transforman el cuerpo y los parámetros (400). |
| Interceptor | `src/common/interceptors/timing.interceptor.ts` | Mide la duración del método, añade `X-Response-Time` y lo registra; no oculta errores. |
| Filter | `src/common/filters/http-error.filter.ts` | Traduce cualquier excepción a la forma de error uniforme. |

Forma pública de todos los errores:

```json
{
  "statusCode": 404,
  "error": "Not Found",
  "message": "El curso con ID 99 no existe",
  "path": "/courses/99",
  "timestamp": "2026-11-16T15:04:05.000Z",
  "requestId": "6f1c…"
}
```

Un error inesperado responde siempre `500` con `"message": "Internal server error"`:
la traza, las consultas SQL y las variables de entorno solo aparecen en el
registro interno, enlazadas por el mismo `requestId`. Los registros **nunca**
incluyen `Authorization`, tokens, contraseñas, cuerpos de petición ni la query
string. Detalle y cierre en
[docs/sesion-21-componentes-transversales.md](docs/sesion-21-componentes-transversales.md).

## Casos de uso, repositorios y adaptadores (Sesión 22)

La edición de cursos (`PATCH /courses/:id`) separa HTTP, regla de negocio y
persistencia:

```text
CoursesController          ← conoce HTTP (guards, pipes, DTO)
      ↓
UpdateCourseUseCase        ← regla: solo el propietario o un admin puede editar
      ↓
CourseRepository (puerto)  ← contrato mínimo: findById, save
      ↓
TypeOrmCourseRepository    ← adaptador técnico (TypeORM)
      ↓
PostgreSQL
```

| Pieza | Archivo |
| --- | --- |
| Puerto + token `COURSE_REPOSITORY` | `src/courses/application/ports/course.repository.ts` |
| Caso de uso | `src/courses/application/use-cases/update-course.use-case.ts` |
| Adaptador TypeORM | `src/courses/infrastructure/typeorm-course.repository.ts` |
| Registro `provide` / `useClass` | `src/courses/course.module.ts` |

El contrato HTTP no cambió: mismos estados (`200`, `400`, `401`, `403`, `404`) y
mismos mensajes. La regla se prueba con un repositorio en memoria, sin HTTP ni
PostgreSQL. Detalle y cierre en
[docs/sesion-22-casos-de-uso.md](docs/sesion-22-casos-de-uso.md).

## Pruebas de reglas de negocio con Jest (Sesión 23)

`UpdateCourseUseCase` se prueba con un **repositorio simulado** (`jest.fn()`)
registrado con `Test.createTestingModule` en lugar del adaptador TypeORM, sin
HTTP ni PostgreSQL:

```bash
npm test -- update-course
```

| Archivo | Enfoque |
| --- | --- |
| `src/courses/application/use-cases/update-course.use-case.mock.spec.ts` | Mock: éxito (propietario/admin), 404 y 403, verificando que `save` no se llama al rechazar |
| `src/courses/application/use-cases/update-course.use-case.spec.ts` | Repositorio falso en memoria (Sesión 22) |

Detalle, fallo intencional y cierre en
[docs/sesion-23-pruebas-jest.md](docs/sesion-23-pruebas-jest.md).

## Controladores, cobertura y calidad de pruebas (Sesión 24)

`CoursesController` se prueba como puente HTTP con el caso de uso y el servicio
simulados: verifica que entrega el id, el body intacto y el usuario autenticado,
y que los errores (403/404) se propagan sin convertirse en un falso 200.

```bash
npm test -- courses.controller   # pruebas del controlador
npm run test:cov                 # cobertura (carpeta coverage/)
```

La cobertura reveló que `CoursesService.remove` (409 al borrar un curso con
matrículas) no estaba probada. Se añadieron esas pruebas: `courses.service.ts`
pasó de 40 % a 100 % de líneas y el proyecto de 106 a 119 pruebas. Análisis y
cierre en
[docs/sesion-24-controladores-cobertura.md](docs/sesion-24-controladores-cobertura.md).

## Pruebas de integración y end-to-end (Sesión 25)

Las pruebas e2e levantan `AppModule` completo y llaman a la API por HTTP con
Supertest, usando una base **aislada** (`coursehub_test`, configurada en
`.env.test`, sin credenciales reales). Antes de cada caso, el esquema se borra y se
vuelve a crear, así que los resultados se repiten y no dependen del orden.

```bash
createdb -h localhost -U postgres coursehub_test   # una sola vez por equipo
npm run test:e2e
```

`test/courses.e2e-spec.ts` cubre `GET /courses`, `POST /courses` autenticado
(admin/docente), 400 de validación, 401 sin token o con token alterado y 403 por
rol insuficiente. Detalle y capturas:
[docs/sesion-25-pruebas-e2e.md](docs/sesion-25-pruebas-e2e.md).

## Integración continua con GitHub Actions (Sesión 26)

El flujo [`.github/workflows/quality.yml`](.github/workflows/quality.yml) se ejecuta en
cada Pull Request y en cada push a `main`:

| Job | Controles |
| --- | --- |
| Lint, pruebas unitarias y build | `npm ci` → `npm run lint` → `npm test -- --runInBand` → `npm run build` |
| Pruebas e2e con PostgreSQL | servicio `postgres:17` + `npm run test:e2e` |
| Revisión de dependencias del PR | `dependency-review-action`, bloquea vulnerabilidades altas o críticas |

Detalle, capturas y auditoría de dependencias:
[docs/sesion-26-github-actions.md](docs/sesion-26-github-actions.md).

## Docker y preparación de producción (Sesión 29)

La imagen se construye con un [`Dockerfile`](Dockerfile) multietapa:

| Etapa | Base | Qué hace | Llega a la imagen final |
| --- | --- | --- | --- |
| `build` | `node:24-bookworm-slim` | `npm ci` (todas las dependencias) y `npm run build` | Solo `dist/` |
| `runtime` | `node:24-bookworm-slim` | `npm ci --omit=dev`, usuario `node`, `HEALTHCHECK` a `/health` | Es la imagen final |

Nest CLI, TypeScript, Jest y el código fuente no llegan a la imagen final.
[`.dockerignore`](.dockerignore) deja fuera del contexto de construcción
`node_modules`, `dist`, `*.tsbuildinfo`, todos los `.env*` (salvo `.env.example`),
`.git`, las pruebas y la documentación.

**Ningún valor de configuración vive en la imagen.** El Dockerfile solo fija
`NODE_ENV=production`; el resto llega al ejecutar el contenedor. Las variables
son las de [Variables de entorno](#variables-de-entorno). Las obligatorias son
`DB_HOST`, `DB_NAME`, `DB_USER`, `DB_PASSWORD` (no vacía en producción) y
`JWT_SECRET` (32 caracteres o más).

### Construir y ejecutar (práctica con PostgreSQL desechable)

Requisito: Docker Desktop (o Docker Engine con Compose v2).

```bash
cp .env.docker.example .env.docker      # valores de práctica; .env.docker está en .gitignore
docker compose --env-file .env.docker up --build -d
docker compose --env-file .env.docker ps    # api debe pasar a "healthy"
curl http://localhost:3000/health           # {"status":"ok","database":"up"}
docker compose --env-file .env.docker down  # añade -v para borrar también la base
```

`--env-file` es obligatorio: sin él, Compose tomaría `DB_*` del `.env` de
desarrollo.

### Construir y ejecutar solo la imagen

```bash
docker build -t coursehub-api:0.0.1 .
docker run --rm -p 3000:3000 --env-file .env.docker \
  -e DB_HOST=<host-de-postgres> coursehub-api:0.0.1
```

En un servidor real, las variables vienen del gestor de secretos o del panel
de la plataforma. No se escriben en el Dockerfile, en el repositorio ni en el
registro de imágenes.

### Limitaciones conocidas

- Con `NODE_ENV=production`, `synchronize` está desactivado. En una base nueva
  no se crean tablas, así que `/health` y `/` responden, pero las rutas `/v1/...`
  fallan hasta que existan migraciones. Las migraciones todavía no forman parte
  del proyecto.
- `/docs` no se publica en producción (Sesión 27).
- Una imagen multietapa no es segura por sí sola: hay que actualizar la etiqueta
  base `node:24-bookworm-slim` y revisar dependencias (`npm audit`,
  dependency-review del CI) de forma periódica.

## Carga básica y extensión WebSocket (Sesión 30)

### Carga básica: medición, no garantía

[`scripts/load-test.mjs`](scripts/load-test.mjs) usa autocannon y ejecuta tres
escenarios. Cada uno declara su hipótesis antes de medir. **Límites de
seguridad:** solo se ejecuta contra `localhost`, `127.0.0.1` o `::1`; como
máximo admite 20 conexiones y 30 s por escenario, y antes de empezar comprueba
`/health`.

```bash
npm run start:dev          # en otra terminal: la API local
npm run load:test          # usa PORT de .env; o API_URL=http://localhost:3000 npm run load:test
```

Resultado de referencia (30/11/2026, MacBook Apple M1 × 8, 8 GB, Node 24.22.1,
`NODE_ENV=development`, `LOG_LEVEL=log`, PostgreSQL local):

| Escenario | Ruta | Conexiones | Carga | Códigos | p50 | p99 | Hipótesis |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `health` | `/health` | 10 | 15 s | 136 912 × 200 | 0 ms | 4 ms | Se cumple (0 errores, p99 < 50 ms) |
| `courses-dentro-del-limite` | `/v1/courses?limit=10` | 1 | 15 solicitudes | 15 × 200 | 0 ms | 16 ms | Se cumple (todas 200, p99 < 100 ms) |
| `courses-sobre-el-limite` | `/v1/courses?limit=10` | 5 | 40 solicitudes | 5 × 200, 35 × 429 | 1 ms | 9 ms | Se cumple (429, ningún 5xx) |

Lectura de los resultados:

- **Los 429 no son una falla.** El `ThrottlerGuard` (Sesión 20) admite 20
  solicitudes por minuto, por cliente y por ruta: 15 + 5 = 20 respuestas 200 y
  después 429. Antes de subir la carga se investigó la causa: era el límite,
  no la base de datos. Para medir más volumen de `/v1/courses` habría que
  hacerlo en un entorno autorizado y con el límite configurado a propósito, no
  quitándolo.
- **No se compara una ruta pública con una protegida.** La única GET protegida
  (`/v1/auth/me`) no consulta la base y `/v1/courses` sí, así que las
  condiciones no son equivalentes.
- **Esto no certifica capacidad.** Es un portátil, con un solo cliente en la
  misma máquina, registros en consola y una tabla casi vacía. Los números
  sirven para comparar cambios en este mismo entorno, no para prometer
  rendimiento en producción.

Cada ejecución guarda el entorno y los resultados en `load-results/` (ignorado
por git).

### Extensión: notificación WebSocket `course.created`

**Caso de uso mínimo:** cuando un `admin` o `teacher` crea un curso con
`POST /v1/courses`, todas las personas conectadas con un JWT válido reciben el
aviso al instante, sin consultar la API cada cierto tiempo.

| Aspecto | Decisión |
| --- | --- |
| Transporte | socket.io, espacio de nombres `/notifications` (mismo puerto que la API) |
| Evento | `course.created` → `{ id, title, level, createdByUserId, occurredAt }` (datos ya públicos en `GET /v1/courses`) |
| Autenticación | JWT en `auth.token` del handshake, nunca en la URL. Firma, expiración y payload se verifican igual que en HTTP. Sin token válido, `connect_error: Unauthorized` |
| Expiración | Al vencer el token, el servidor envía `session.expired` y cierra la conexión |
| Dirección | Solo servidor → cliente: no hay `@SubscribeMessage` y el tamaño máximo de mensaje es 1 KB |
| CORS | Los mismos `CORS_ORIGINS` que la API REST |
| Arquitectura | `CoursesService` depende del puerto `COURSE_EVENTS` ([course-events.publisher.ts](src/courses/application/ports/course-events.publisher.ts)). El gateway ([course-events.gateway.ts](src/notifications/course-events.gateway.ts)) es su adaptador |
| Fallos | El aviso se envía después de guardar. Si falla, el curso ya existe y la respuesta REST no cambia |

Comprobar la extensión (dos terminales, con la API en marcha):

```bash
# 1) Obtener un token: POST /v1/auth/login (Postman, Swagger o curl) y copiar accessToken.
# 2) Escuchar notificaciones:
TOKEN=<accessToken> npm run ws:listen
# 3) En otra terminal o en Postman, crear un curso con un token de admin o teacher:
curl -X POST http://localhost:3000/v1/courses \
  -H "Authorization: Bearer <token-admin-o-teacher>" -H "Content-Type: application/json" \
  -d '{"title":"WebSocket en tiempo real","level":"intermediate"}'
```

La terminal del paso 2 muestra `course.created` con el curso. Con
`TOKEN=malo npm run ws:listen` aparece `Conexión rechazada: Unauthorized`.

**Pruebas:**

- [`socket-auth.spec.ts`](src/notifications/socket-auth.spec.ts): token
  ausente, malformado, firmado con otro secreto, expirado o con rol inválido.
- [`courses.service.spec.ts`](src/courses/courses.service.spec.ts): publica
  después de guardar, no publica si guardar falla y una falla del aviso no
  rompe la creación.
- [`notifications.e2e-spec.ts`](test/notifications.e2e-spec.ts): un cliente
  socket.io real se rechaza sin token, recibe el evento cuando un `teacher`
  crea un curso y no recibe nada si la creación se rechaza con 403.

**Límites:**

- Las conexiones WebSocket no pasan por el `ThrottlerGuard` HTTP.
- Con varias instancias de la API, cada una solo avisa a sus propios clientes;
  haría falta un adaptador compartido, como Redis.
- El aviso no se guarda: quien no esté conectado no lo recibe.
- La REST API sigue siendo la única forma de crear o modificar cursos.

## Revisión integral y refactorización final (Sesión 31)

### Lista de revisión con evidencia

Estado de partida (30/11/2026, rama `sesion-30-carga`): `npm run lint` sin
avisos, 140 pruebas unitarias y 42 e2e en verde, y `npm run build` correcto.

| Área | Pregunta verificable | Evidencia | Resultado |
| --- | --- | --- | --- |
| Arquitectura | ¿La regla de negocio depende de un contrato y no de HTTP o TypeORM? | `UpdateCourseUseCase` → puerto `COURSE_REPOSITORY`; `CoursesService` → puerto `COURSE_EVENTS` | Sí, en cursos. Estudiantes y matrículas usan TypeORM directamente en el servicio |
| Seguridad | ¿Las rutas protegidas verifican identidad, rol y propiedad? | Cursos: JWT + rol + propiedad. `DELETE /v1/students/:id` y `DELETE /v1/enrollments/:id` sin ningún guard | **No** (riesgo R1) |
| Calidad | ¿Pruebas unitarias y e2e cubren el flujo principal y un rechazo? | `courses.e2e-spec.ts`, `courses.controller.auth.spec.ts` | Sí en cursos; ningún rechazo 401/403 en estudiantes ni matrículas |
| Contrato | ¿OpenAPI coincide con rutas, DTO y errores? | `openapi.e2e-spec.ts` | Sí en cursos y auth. Estudiantes y matrículas aparecen sin errores documentados |
| Operación | ¿Se construye y configura sin secretos en el repositorio? | `git ls-files` solo trae `.env.example`, `.env.docker.example` y `.env.test` (secreto ficticio) | Sí. `tsconfig.build.tsbuildinfo` sigue versionado (ruido, no secreto) |

### Riesgos registrados

| ID | Riesgo | Impacto | Esfuerzo | Decisión |
| --- | --- | --- | --- | --- |
| R1 | `DELETE /v1/students/:id` y `DELETE /v1/enrollments/:id` son públicos: cualquiera, sin cuenta, borra datos de forma irreversible | Alto | Bajo | **Se corrige en esta sesión** |
| R2 | Escrituras de estudiantes y matrículas (`POST`/`PATCH`) también son públicas, y `Student` no está ligado a `User`, así que no se puede comprobar la propiedad | Alto | Alto (modelo y migración) | Fuera de alcance |
| R3 | El guion de demostración en PowerShell no usa `/v1` ni token, así que ya no funciona desde la Sesión 19 | Medio | Bajo | Se sustituye por el guion de abajo |

### Corrección aplicada (R1)

Las dos rutas siguen el mismo criterio que `DELETE /v1/courses/:id`:
`JwtAuthGuard` (identidad → `401`) y luego `RolesGuard` con `@Roles(admin)`
(rol → `403`). El servicio no se ejecuta si se rechaza la solicitud, y el
contrato de éxito no cambia (`204`).

| Acción | Sin token | `student` | `teacher` | `admin` |
| --- | --- | --- | --- | --- |
| `DELETE /v1/students/:id` | 401 | 403 | 403 | 204 |
| `DELETE /v1/enrollments/:id` | 401 | 403 | 403 | 204 |

| Archivo | Cambio |
| --- | --- |
| `src/students/students.controller.ts`, `src/enrollments/enrollments.controller.ts` | Guards, rol y decoradores OpenAPI (candado, 401, 403, 404) |
| `src/students/students.module.ts`, `src/enrollments/enrollments.module.ts` | Importan `AuthModule` |
| `test/destructive-routes.e2e-spec.ts` (nuevo) | 401 sin token, 403 a `student` y `teacher` (el recurso sigue existiendo) y 204 de `admin` |
| `test/openapi.e2e-spec.ts` | Las dos rutas figuran como protegidas y su 401 real coincide con el documentado |
| `src/*/…controller.spec.ts` | Fijan `[JwtAuthGuard, RolesGuard]` y el rol `admin` en `remove` |
| `test/app.e2e-spec.ts` | El flujo completo borra con el token `admin` |

Comprobación: lint limpio, **142** pruebas unitarias y **51** e2e en verde
(antes 140 y 42), y build correcto.

### Guion de demostración actualizado

Con la API en marcha (`npm run start:dev`; aquí, puerto 3001). Las cuentas
`admin@example.com` y `docente@example.com` existen y tienen su rol asignado,
como en la Sesión 19.

```bash
API=http://localhost:3001/v1
login() { curl -s -X POST $API/auth/login -H 'Content-Type: application/json' \
  -d "{\"email\":\"$1\",\"password\":\"$2\"}" | node -pe 'JSON.parse(require("fs").readFileSync(0)).accessToken'; }
ADMIN=$(login admin@example.com '<contraseña-admin>')
DOCENTE=$(login docente@example.com '<contraseña-docente>')

COURSE=$(curl -s -X POST $API/courses -H "Authorization: Bearer $DOCENTE" -H 'Content-Type: application/json' \
  -d '{"title":"Demo Sesión 31","level":"beginner"}' | node -pe 'JSON.parse(require("fs").readFileSync(0)).id')
STUDENT=$(curl -s -X POST $API/students -H 'Content-Type: application/json' \
  -d "{\"name\":\"Ana Demo\",\"email\":\"ana.demo.$RANDOM@example.edu\",\"age\":20,\"career\":\"Software\",\"semester\":4}" \
  | node -pe 'JSON.parse(require("fs").readFileSync(0)).id')
ENROLLMENT=$(curl -s -X POST $API/enrollments -H 'Content-Type: application/json' \
  -d "{\"studentId\":$STUDENT,\"courseId\":$COURSE}" | node -pe 'JSON.parse(require("fs").readFileSync(0)).id')

curl -i -X DELETE $API/enrollments/$ENROLLMENT                                # 401: sin token
curl -i -X DELETE $API/enrollments/$ENROLLMENT -H "Authorization: Bearer $DOCENTE"  # 403: no es admin
curl -i -X DELETE $API/enrollments/$ENROLLMENT -H "Authorization: Bearer $ADMIN"    # 204
curl -i -X DELETE $API/students/$STUDENT     -H "Authorization: Bearer $ADMIN"    # 204
```

### Fuera de alcance (explícito)

- **R2:** proteger `POST`/`PATCH` de estudiantes y matrículas y comprobar la
  propiedad. Requiere relacionar `Student` con `User` y una migración. No se
  rehace el modelo a pocos días de la defensa.
- Mover estudiantes y matrículas a casos de uso y puertos como en cursos.
- Migraciones de producción (ver Sesión 29) y sacar `tsconfig.build.tsbuildinfo`
  del control de versiones.
- El guion PowerShell de [Demostración reproducible](#demostración-reproducible)
  se conserva como histórico; el guion válido es el de esta sección.

## Demostración y defensa técnica (Sesión 32)

### Preparación (sin improvisar datos ni compartir secretos)

| Necesidad | Cómo se cubre |
| --- | --- |
| Cuentas de práctica | `npm run demo` registra `admin.demo`, `docente.demo`, `otro.docente.demo` y `estudiante.demo` (`@example.edu`) con una contraseña de práctica y les asigna su rol en la base **local** |
| Datos mínimos | El propio script crea un curso, un estudiante y una matrícula, y al terminar los borra |
| Sin secretos personales | Solo lee el `.env` local de quien ejecuta; no hay contraseñas reales en el repositorio ni en la salida (nunca imprime tokens) |
| Sin conexión externa | Solo se ejecuta contra `localhost`. Si `NODE_ENV=production`, se niega a correr |
| Plan alterno | Cada ejecución guarda la salida en `demo-results/demo-<fecha>.md` (ignorado por git) |

```bash
npm run start:dev                 # terminal 1
npm run demo                      # terminal 2 · ejecución completa
DEMO_PAUSE=1 npm run demo         # en vivo: avanza un bloque cada vez que pulsas Enter
```

> El login admite 5 intentos por minuto y el script inicia 4 sesiones: entre dos
> ejecuciones seguidas espera un minuto (si no, verás un `429`).

### Guion (≈ 10 minutos)

| # | Bloque | Qué se muestra en vivo | Evidencia |
| --- | --- | --- | --- |
| 1 | Problema, alcance y actores | Gestión de cursos, estudiantes y matrículas. Actores: `admin` (gestiona todo y borra), `teacher` (crea y edita sus cursos), `student` (consulta) y la persona anónima (rutas públicas de lectura) | Tabla de [Endpoints](#endpoints) |
| 2 | Arquitectura | `PATCH /v1/courses/:id` → `CoursesController` (solo HTTP) → `UpdateCourseUseCase` (regla de propiedad) → puerto `COURSE_REPOSITORY` → `TypeOrmCourseRepository` → PostgreSQL | `npm run demo`, bloque 2; [Sesión 22](#casos-de-uso-repositorios-y-adaptadores-sesión-22) |
| 3 | Seguridad | 401 sin token o con token alterado; 403 por rol (student crea curso) y por propiedad (otro docente edita); 400 de DTO y 404, todos con la forma de error uniforme | `npm run demo`, bloque 3 |
| 4 | Calidad | Una prueba unitaria (`npm test -- update-course`), una e2e (`npm run test:e2e -- destructive-routes`) y el flujo de GitHub Actions en verde | Pestaña *Actions* del repositorio |
| 5 | Contrato y operación | `/docs` (candado, errores documentados) y `openapi.e2e-spec.ts`; `.env.example` + validación Joi; `docker compose … up` y `/health` | `openapi.e2e-spec.ts`, [Sesión 29](#docker-y-preparación-de-producción-sesión-29) |
| 6 | Extensión, límite y mejora | Aviso `course.created` por WebSocket (el bloque 2 lo comprueba). Límite: estudiantes y matrículas no tienen propiedad (R2). Siguiente mejora: ligar `Student` a `User` con una migración | [Sesión 30](#carga-básica-y-extensión-websocket-sesión-30), [Sesión 31](#fuera-de-alcance-explícito) |

Salida de referencia (30/11/2026, API local en el puerto 3001): **17 de 17 pasos**
coinciden con lo esperado, incluido el aviso WebSocket.

### Plan alterno (contingencia)

| Falla | Respuesta |
| --- | --- |
| PostgreSQL no arranca | Mostrar el último `demo-results/demo-*.md` y explicar que `/health` respondería `503`. Después, intentar `docker compose --env-file .env.docker up -d` |
| `429` en el login | Esperar 60 s: es el límite de la Sesión 20 funcionando, no un error |
| Sin red | Nada depende de Internet: API, base y pruebas son locales. Solo la pestaña de GitHub Actions necesita conexión; en ese caso, usar la captura del flujo en verde |
| Token vencido durante la demo | Volver a ejecutar `npm run demo`, que inicia sesión de nuevo (los tokens duran 15 min) |

La salida registrada explica una contingencia; no reemplaza mostrar el sistema
funcionando.

### Preguntas de defensa

**¿Por qué esta regla vive en un caso de uso y no en el controlador?**
"Un `teacher` solo edita sus cursos" es una regla de negocio, no de HTTP. En
`UpdateCourseUseCase` depende solo del puerto `CourseRepository`, así que se
prueba sin servidor ni base (`update-course.use-case.mock.spec.ts`) y serviría
igual desde otra entrada (cola, CLI). El controlador solo traduce HTTP: guards,
pipes y DTO.

**¿Qué diferencia hay entre 401 y 403 en el flujo mostrado?**
`401` significa que no sabemos quién eres: falta el token, está alterado o
expiró (`JwtAuthGuard`). `403` significa que sabemos quién eres pero no puedes
hacerlo, por rol (`RolesGuard`, `"Forbidden resource"`) o por propiedad (caso de
uso, `"You cannot modify this course"`). El orden importa: primero identidad,
luego permiso.

**¿Qué prueba detectaría una regresión importante?**
Si alguien quita un guard, fallan `courses.controller.auth.spec.ts` (unitaria),
`courses.e2e-spec.ts` y `destructive-routes.e2e-spec.ts` (e2e). Si se rompe la
regla de propiedad, falla `update-course.use-case.mock.spec.ts`. Si cambia una
ruta sin cambiar la documentación, falla `openapi.e2e-spec.ts`. GitHub Actions
las ejecuta en cada Pull Request.

**¿Cómo inicia otra persona la aplicación sin recibir secretos?**
Copia `.env.example` en `.env` y pone sus propios valores, por ejemplo
`JWT_SECRET` (`openssl rand -base64 48`). Joi detiene la API si falta una
variable obligatoria o si un valor no es válido, y nombra la variable. Con Docker:
`.env.docker.example` → `.env.docker` y `docker compose --env-file .env.docker up --build`.
Ningún secreto real está en el repositorio, la imagen ni los logs.

**¿Cuál es el límite técnico conocido y cómo lo abordarías después?**
1) Estudiantes y matrículas no tienen propietario (R2): `POST`/`PATCH` siguen
públicos. Lo abordaría añadiendo `Student.userId` (relación con `User`), una
migración revisada, protección con guards y la regla de propiedad en un caso de
uso, como en cursos. 2) Producción no crea tablas porque `synchronize` está
desactivado y faltan migraciones. 3) El rate limit y el WebSocket viven en
memoria: con varias instancias harían falta Redis y un adaptador compartido.

## Persistencia, reglas y respuestas

El listado de cursos responde `{ items, meta }`. `page` inicia en `1`,
`limit` en `10` (máximo `50`), `sortBy` admite `id`, `title` o `level`, y
`order` admite `ASC` o `DESC`. El orden predeterminado es por `id` ascendente.
El filtro `level` es opcional y exacto. Por ejemplo:

```http
GET /courses?level=beginner&page=2&limit=5&sortBy=title&order=ASC
```

La respuesta contiene los cursos de la página en `items` y metadatos
`total`, `page`, `limit` y `totalPages` en `meta`. Valores como `page=0`,
`limit=200`, `sortBy=createdAt` u `order=sideways` producen `400 Bad Request`.

La entidad `Student` tiene correo único en PostgreSQL. El servicio también
comprueba duplicados y normaliza el correo sin distinguir mayúsculas; si la
restricción detecta una carrera entre solicitudes, la API responde igualmente
`409 Conflict`.

`Enrollment` almacena relaciones obligatorias con `Student` y `Course` mediante
claves foráneas. La base de datos impide repetir la pareja estudiante–curso y el
servicio verifica los duplicados antes de guardar. Los listados cargan las dos
entidades relacionadas. Para crear una matrícula, el estudiante y el curso
deben existir, y el estudiante debe estar activo.

`GET /enrollments` responde `{ items, meta }`. `page` inicia en `1` y `limit`
en `10` (máximo `50`). Los filtros opcionales `studentId` y `courseId` se
combinan; `activeOnly=true` limita a matrículas de estudiantes activos.
`search` busca sin distinguir mayúsculas en nombre del estudiante y título del
curso. La búsqueda se parametriza en la consulta y los resultados se ordenan
por ID de matrícula ascendente. Una colección sin coincidencias responde `200`
con `items: []` y `meta.total: 0`. Ejemplo:

```http
GET /enrollments?search=nest&activeOnly=true&page=1&limit=5
```

| Estado | Situación |
| --- | --- |
| `400 Bad Request` | Datos/filtros inválidos, ID no positivo o estudiante inactivo. |
| `404 Not Found` | Estudiante, curso o matrícula inexistente. |
| `409 Conflict` | Correo o matrícula duplicados; estudiante/curso con matrículas existentes no se elimina. |
| `204 No Content` | Cancelación exitosa de matrícula. |

La aplicación activa un `ValidationPipe` global con `whitelist`,
`forbidNonWhitelisted` y `transform`. El pipe personalizado
[parse-id.pipe.ts](src/common/pipes/parse-id.pipe.ts) valida los IDs de las
rutas de matrículas como enteros positivos.

## Demostración reproducible

> **Histórico (anterior a `/v1` y JWT).** El guion vigente está en
> [Guion de demostración actualizado](#guion-de-demostración-actualizado).

Con PostgreSQL y la API locales en ejecución, crea un curso y un estudiante
(cambia el correo si repites la demostración):

```powershell
$course = Invoke-RestMethod -Method Post http://localhost:3000/courses `
  -ContentType 'application/json' `
  -Body '{"title":"Bases de datos","level":"Inicial"}'
$student = Invoke-RestMethod -Method Post http://localhost:3000/students `
  -ContentType 'application/json' `
  -Body '{"name":"Ana Torres","email":"ana.torres@example.edu","age":20,"career":"Software","semester":4,"isActive":true}'
$enrollment = Invoke-RestMethod -Method Post http://localhost:3000/enrollments `
  -ContentType 'application/json' `
  -Body (@{ studentId = $student.id; courseId = $course.id } | ConvertTo-Json)
```

Reinicia la API y consulta los mismos recursos:

```powershell
Invoke-RestMethod "http://localhost:3000/students/$($student.id)"
Invoke-RestMethod "http://localhost:3000/enrollments?studentId=$($student.id)&courseId=$($course.id)"
Invoke-RestMethod "http://localhost:3000/students/$($student.id)/enrollments"
Invoke-RestMethod "http://localhost:3000/courses/$($course.id)/enrollments"
```

Repite `POST /enrollments` con los mismos IDs y `POST /students` con el correo
repetido: ambos deben responder `409`. Crea otro estudiante con
`"isActive": false` e intenta matricularlo: debe responder `400`. Finalmente,
elimina la matrícula con `DELETE /enrollments/:id` y comprueba que dejó de
aparecer en los listados.

```powershell
$inactive = Invoke-RestMethod -Method Post http://localhost:3000/students `
  -ContentType 'application/json' `
  -Body '{"name":"Leo Inactivo","email":"leo.inactivo@example.edu","age":21,"career":"Software","semester":3,"isActive":false}'
# Espera 409: el correo del primer estudiante ya existe.
try {
  Invoke-RestMethod -Method Post http://localhost:3000/students `
    -ContentType 'application/json' `
    -Body '{"name":"Otra Ana","email":"ana.torres@example.edu","age":20,"career":"Software","semester":4}'
} catch { $_.Exception.Response.StatusCode }
# Espera 409: la misma pareja estudiante–curso ya está matriculada.
try {
  Invoke-RestMethod -Method Post http://localhost:3000/enrollments `
    -ContentType 'application/json' `
    -Body (@{ studentId = $student.id; courseId = $course.id } | ConvertTo-Json)
} catch { $_.Exception.Response.StatusCode }
# Espera 400: el estudiante existe pero está inactivo.
try {
  Invoke-RestMethod -Method Post http://localhost:3000/enrollments `
    -ContentType 'application/json' `
    -Body (@{ studentId = $inactive.id; courseId = $course.id } | ConvertTo-Json)
} catch { $_.Exception.Response.StatusCode }
Invoke-RestMethod "http://localhost:3000/students?career=Software&semester=4&isActive=true"
Invoke-RestMethod -Method Delete "http://localhost:3000/enrollments/$($enrollment.id)"
Invoke-RestMethod "http://localhost:3000/enrollments?studentId=$($student.id)&courseId=$($course.id)"
```

## Pruebas

```bash
npm test                    # todas las pruebas unitarias
npm test -- update-course   # solo las suites cuyo nombre contiene "update-course"
npm run test:e2e
npm run test:cov
```

Las pruebas unitarias ejercitan las reglas de los servicios (incluidos los
conflictos concurrentes, el filtrado y la paginación). Las pruebas E2E verifican
los endpoints y sus validaciones contra PostgreSQL, incluida la persistencia
después de reiniciar y las búsquedas sin coincidencias.

## Estructura principal

```text
src/
  courses/
  students/
  enrollments/
  users/
  auth/
  common/pipes/parse-id.pipe.ts
  config/
    env.validation.ts
    logger.config.ts
    typeorm.config.ts
  app.module.ts
  main.ts
```
