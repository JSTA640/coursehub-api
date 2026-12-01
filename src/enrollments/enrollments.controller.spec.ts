import { GUARDS_METADATA } from '@nestjs/common/constants.js';
import { PassportModule } from '@nestjs/passport';
import { Test, TestingModule } from '@nestjs/testing';
import { ROLES_KEY } from '../auth/decorators/roles.decorator.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { JwtAuthGuard } from '../auth/jwt-auth.guard.js';
import { UserRole } from '../users/user-role.enum.js';
import { jest } from '@jest/globals';
import { EnrollmentsController } from './enrollments.controller.js';
import { EnrollmentsService } from './enrollments.service.js';
import { EnrollmentsQueryDto } from './dto/enrollments-query.dto.js';

describe('EnrollmentsController', () => {
  let controller: EnrollmentsController;
  let enrollmentsService: {
    create: jest.Mock;
    findAll: jest.Mock;
    findByCourse: jest.Mock;
    findByStudent: jest.Mock;
    remove: jest.Mock;
  };

  beforeEach(async () => {
    enrollmentsService = {
      create: jest.fn(),
      findAll: jest.fn(),
      findByCourse: jest.fn(),
      findByStudent: jest.fn(),
      remove: jest.fn(),
    };
    const module: TestingModule = await Test.createTestingModule({
      imports: [PassportModule.register({ defaultStrategy: 'jwt' })],
      controllers: [EnrollmentsController],
      providers: [{ provide: EnrollmentsService, useValue: enrollmentsService }],
    }).compile();

    controller = module.get<EnrollmentsController>(EnrollmentsController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  // Sesión 31: DELETE dejó de ser público. Primero identidad (JWT) y luego rol admin.
  it('protects remove with JwtAuthGuard + RolesGuard for admin only', () => {
    const remove = EnrollmentsController.prototype.remove;
    expect(Reflect.getMetadata(GUARDS_METADATA, remove)).toEqual([JwtAuthGuard, RolesGuard]);
    expect(Reflect.getMetadata(ROLES_KEY, remove)).toEqual([UserRole.ADMIN]);
  });

  it('passes enrollment list filters to the service', () => {
    const query = Object.assign(new EnrollmentsQueryDto(), {
      search: 'nestjs',
      activeOnly: 'true',
      page: 2,
      limit: 5,
    });

    controller.findAll(query);

    expect(enrollmentsService.findAll).toHaveBeenCalledWith(query);
  });
});
