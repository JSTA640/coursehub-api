# Colección CourseHub API v1

Flujo de un cliente contra la API versionada `/v1`: registro, inicio de sesión, lectura pública,
errores de autorización (401 y 403) y escritura protegida.

| Archivo | Contenido |
| --- | --- |
| `coursehub-v1.postman_collection.json` | Solicitudes y pruebas (`pm.test`) de cada respuesta |
| `coursehub-local.postman_environment.json` | Entorno "CourseHub local": solo `baseUrl` tiene valor |

## Variables

| Variable | Dónde | Valor |
| --- | --- | --- |
| `baseUrl` | entorno | `http://localhost:3001` (cámbialo si tu `PORT` es otro) |
| `writerEmail`, `writerPassword` | entorno, **Current value** | cuenta docente o admin de práctica. Opcional: si faltan, se omite la carpeta 4 |
| `studentEmail`, `studentPassword` | colección | se generan en cada ejecución |
| `token`, `writerToken`, `courseId` | colección | los guardan los scripts durante la ejecución |

No guardes valores reales en los archivos. En Postman escribe las credenciales solo en
**Current value**: ese valor no se exporta ni se sube al repositorio. La prueba
`test/collection.e2e-spec.ts` falla si aparece un token o una contraseña en estos archivos.

## Ejecutar

1. Arranca la API: `npm run start:dev`.
2. En Postman: **Import** y elige los dos archivos `.json` de esta carpeta.
3. Arriba a la derecha, selecciona el entorno **CourseHub local**.
4. Clic derecho sobre la colección **CourseHub API v1** → **Run collection** → **Run CourseHub API v1**.

Todas las pruebas deben quedar en verde. La API permite 20 solicitudes por minuto y 5 inicios de
sesión por minuto. Si repites la ejecución enseguida y recibes 429, espera un minuto.

Las cuentas nuevas nacen con rol `student`. Para tener una cuenta docente o admin de práctica en
tu base local, regístrala y cambia su rol en PostgreSQL:

```sql
UPDATE users SET role = 'admin' WHERE email = 'tu-cuenta-de-practica@example.edu';
```
