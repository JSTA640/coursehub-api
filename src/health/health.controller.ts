import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { DataSource } from 'typeorm';

export interface HealthStatus {
  status: 'ok';
  database: 'up';
}

// Sesión 29: ruta de salud para comprobar el contenedor (HEALTHCHECK de Docker, balanceadores).
// Sin versión (/health): es infraestructura, no parte del contrato /v1; se excluye de OpenAPI.
// Sin límite de tasa: el orquestador la consulta cada pocos segundos.
// No expone versiones, hosts ni detalles del error: solo si la API y la base responden.
@ApiExcludeController()
@SkipThrottle()
@Controller('health')
export class HealthController {
  constructor(private readonly dataSource: DataSource) {}

  @Get()
  async check(): Promise<HealthStatus> {
    try {
      await this.dataSource.query('SELECT 1');
    } catch {
      throw new ServiceUnavailableException('Database unavailable');
    }
    return { status: 'ok', database: 'up' };
  }
}
