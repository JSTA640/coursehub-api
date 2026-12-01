// src/enrollments/enrollments.controller.ts
import { Controller, Get, Post, Delete, Body, Param, Query, HttpCode, HttpStatus, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiNoContentResponse, ApiOperation, ApiParam } from '@nestjs/swagger';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { JwtAuthGuard } from '../auth/jwt-auth.guard.js';
import { ApiErrorResponse } from '../common/openapi/api-error-response.decorator.js';
import { BEARER_AUTH } from '../config/swagger.config.js';
import { UserRole } from '../users/user-role.enum.js';
import { EnrollmentsService } from './enrollments.service.js';
import { CreateEnrollmentDto } from './dto/create-Enrollment.dto.js';
import { ParseIdPipe } from '../common/pipes/parse-id.pipe.js';
import { EnrollmentsQueryDto } from './dto/enrollments-query.dto.js';
import { API_VERSION } from '../config/versioning.config.js';

@Controller({ version: API_VERSION })
export class EnrollmentsController {
  constructor(private readonly enrollmentsService: EnrollmentsService) {}

  @Post('enrollments')
  create(@Body() createEnrollmentDto: CreateEnrollmentDto) {
    return this.enrollmentsService.create(createEnrollmentDto);
  }

  @Get('enrollments')
  findAll(@Query() query: EnrollmentsQueryDto) {
    return this.enrollmentsService.findAll(query);
  }

  @Get('courses/:courseId/enrollments')
  findByCourse(@Param('courseId', ParseIdPipe) courseId: number) {
    return this.enrollmentsService.findByCourse(courseId);
  }

  @Get('students/:studentId/enrollments')
  findByStudent(@Param('studentId', ParseIdPipe) studentId: number) {
    return this.enrollmentsService.findByStudent(studentId);
  }

  // Sesión 31: cancelar una matrícula era público (cualquiera podía borrar la de otra persona).
  @Delete('enrollments/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth(BEARER_AUTH)
  @ApiOperation({ summary: 'Cancelar una matrícula (solo admin)' })
  @ApiParam({ name: 'id', type: 'integer', example: 1, description: 'Identificador de la matrícula' })
  @ApiNoContentResponse({ description: 'Matrícula cancelada' })
  @ApiErrorResponse(401, 'Falta el token Bearer, es inválido o expiró', 'Unauthorized', '/v1/enrollments/1')
  @ApiErrorResponse(403, 'El rol no es admin', 'Forbidden resource', '/v1/enrollments/1')
  @ApiErrorResponse(404, 'La matrícula no existe', 'La matrícula con ID 999 no fue encontrada', '/v1/enrollments/999')
  remove(@Param('id', ParseIdPipe) id: number) {
    return this.enrollmentsService.remove(id);
  }
}