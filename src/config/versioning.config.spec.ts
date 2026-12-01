import { Controller, Get, INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { API_VERSION, configureVersioning } from './versioning.config.js';

@Controller({ path: 'things', version: API_VERSION })
class VersionedController {
  @Get()
  list() {
    return ['v1'];
  }
}

@Controller('health')
class UnversionedController {
  @Get()
  check() {
    return 'ok';
  }
}

describe('configureVersioning', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [VersionedController, UnversionedController],
    }).compile();
    app = moduleRef.createNestApplication();
    configureVersioning(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('exposes versioned controllers under /v1', async () => {
    await request(app.getHttpServer()).get('/v1/things').expect(200, ['v1']);
  });

  // Sin defaultVersion: la ruta antigua no se sirve en silencio, el cambio es visible.
  it('does not answer a versioned route without its version prefix', async () => {
    await request(app.getHttpServer()).get('/things').expect(404);
  });

  it('keeps unversioned controllers at their plain path', async () => {
    await request(app.getHttpServer()).get('/health').expect(200, 'ok');
    await request(app.getHttpServer()).get('/v1/health').expect(404);
  });
});
