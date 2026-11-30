import { jest } from '@jest/globals';
import { ServiceUnavailableException } from '@nestjs/common';
import type { DataSource } from 'typeorm';
import { HealthController } from './health.controller.js';

describe('HealthController', () => {
  it('reports ok when the database answers', async () => {
    const dataSource = {
      query: jest
        .fn<() => Promise<unknown>>()
        .mockResolvedValue([{ '?column?': 1 }]),
    };
    const controller = new HealthController(
      dataSource as unknown as DataSource,
    );

    await expect(controller.check()).resolves.toEqual({
      status: 'ok',
      database: 'up',
    });
    expect(dataSource.query).toHaveBeenCalledWith('SELECT 1');
  });

  it('answers 503 without leaking the driver error when the database is down', async () => {
    const dataSource = {
      query: jest
        .fn<() => Promise<unknown>>()
        .mockRejectedValue(new Error('connect ECONNREFUSED 10.0.0.5:5432')),
    };
    const controller = new HealthController(
      dataSource as unknown as DataSource,
    );

    const error = await controller.check().catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(ServiceUnavailableException);
    expect(
      JSON.stringify((error as ServiceUnavailableException).getResponse()),
    ).not.toContain('ECONNREFUSED');
  });
});
