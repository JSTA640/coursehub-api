import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { buildCorsOptions, parseCorsOrigins } from './config/cors.config.js';
import type { AppLogLevel } from './config/env.validation.js';
import { resolveLogLevels } from './config/logger.config.js';
import { isSwaggerEnabled, setupSwagger } from './config/swagger.config.js';
import { configureVersioning } from './config/versioning.config.js';
import { CorsIoAdapter } from './notifications/cors-io.adapter.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { bufferLogs: true });
  const config = app.get(ConfigService);
  app.useLogger(resolveLogLevels(config.getOrThrow<AppLogLevel>('LOG_LEVEL')));
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
  const corsOrigins = parseCorsOrigins(config.getOrThrow<string>('CORS_ORIGINS'));
  app.enableCors(buildCorsOptions(corsOrigins));
  // Sesión 30: WebSocket (/notifications) con los mismos orígenes permitidos que REST.
  app.useWebSocketAdapter(new CorsIoAdapter(app, corsOrigins));
  // Sesión 28: /v1/... antes de generar OpenAPI, para que /docs muestre las rutas reales.
  configureVersioning(app);
  // Sesión 27: documentación OpenAPI en /docs (JSON en /docs-json), nunca en producción.
  if (isSwaggerEnabled(config.get<string>('NODE_ENV'))) {
    setupSwagger(app);
  }
  // Sesión 29: `docker stop` envía SIGTERM; Nest cierra conexiones (TypeORM) antes de salir.
  app.enableShutdownHooks();
  const port = config.getOrThrow<number>('PORT');
  await app.listen(port);
}
bootstrap();
