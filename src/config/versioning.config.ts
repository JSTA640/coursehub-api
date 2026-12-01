import { type INestApplication, VersioningType } from '@nestjs/common';

// Sesión 28: versionado por URI para que la versión se vea en la ruta (/v1/courses).
// Los controladores públicos declaran `version: API_VERSION`; las rutas sin versión
// (/, /welcome, /diagnostics) no forman parte del contrato versionado.
export const API_VERSION = '1';

// Debe llamarse antes de buildOpenApiDocument: así la documentación refleja las rutas reales.
export function configureVersioning(app: INestApplication): void {
  app.enableVersioning({ type: VersioningType.URI });
}
