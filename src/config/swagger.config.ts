import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, type OpenAPIObject, SwaggerModule } from '@nestjs/swagger';

// Nombre del esquema de seguridad: las rutas protegidas lo referencian con @ApiBearerAuth(BEARER_AUTH).
export const BEARER_AUTH = 'bearer';
export const DOCS_PATH = 'docs';

// La interfaz de documentación solo se publica en desarrollo y pruebas:
// en producción no se expone el mapa completo de rutas.
export function isSwaggerEnabled(nodeEnv: string | undefined): boolean {
  return nodeEnv !== 'production';
}

export function buildOpenApiDocument(app: INestApplication): OpenAPIObject {
  const config = new DocumentBuilder()
    .setTitle('CourseHub API')
    .setDescription(
      'API de cursos, estudiantes y matrículas. ' +
        'Rutas versionadas por URI (/v1/...). ' +
        'Para las rutas con candado: 1) POST /v1/auth/login, 2) copiar accessToken, ' +
        '3) botón Authorize y pegar solo el token (sin la palabra Bearer). ' +
        'Todos los errores usan la forma ErrorResponseDto.',
    )
    .setVersion('1.0')
    .addBearerAuth(
      { type: 'http', scheme: 'bearer', bearerFormat: 'JWT', description: 'accessToken de POST /v1/auth/login' },
      BEARER_AUTH,
    )
    .build();

  return SwaggerModule.createDocument(app, config);
}

export function setupSwagger(app: INestApplication): void {
  SwaggerModule.setup(DOCS_PATH, app, buildOpenApiDocument(app), {
    // Conserva el token al recargar la página de documentación (solo en el navegador local).
    swaggerOptions: { persistAuthorization: true },
  });
}
