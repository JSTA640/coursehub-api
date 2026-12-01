import { Controller, Get, Post, Body, Patch, Param, Delete, Query, ParseIntPipe, ParseBoolPipe, HttpCode, HttpStatus, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiNoContentResponse, ApiOperation, ApiParam } from '@nestjs/swagger';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { JwtAuthGuard } from '../auth/jwt-auth.guard.js';
import { ApiErrorResponse } from '../common/openapi/api-error-response.decorator.js';
import { BEARER_AUTH } from '../config/swagger.config.js';
import { UserRole } from '../users/user-role.enum.js';
import { StudentsService } from './students.service.js';
import { CreateStudentDto } from './dto/create-student.dto.js';
import { UpdateStudentDto } from './dto/update-student.dto.js';
import { FilterStudentDto } from './dto/filter-student.dto.js';
import { API_VERSION } from '../config/versioning.config.js';

@Controller({ path: 'students', version: API_VERSION })
export class StudentsController {
  constructor(private readonly studentsService: StudentsService) {}

  @Post()
  create(@Body() createStudentDto: CreateStudentDto) {
    return this.studentsService.create(createStudentDto);
  }

  @Get()
  findAll(@Query() filters: FilterStudentDto) {
    return this.studentsService.findAll(filters);
  }

  @Get(':id')
  findOne(@Param('id', ParseIntPipe) id: number) {
    return this.studentsService.findOne(id);
  }
  
  @Patch(':id')
  update(@Param('id', ParseIntPipe) id: number, @Body() updateStudentDto: UpdateStudentDto) {
    return this.studentsService.update(id, updateStudentDto);
  }

  @Patch(':id/status')
  changeStatus(@Param('id', ParseIntPipe) id: number, @Body('isActive', ParseBoolPipe) isActive: boolean) {
    return this.studentsService.toggleActiveStatus(id, isActive);
  }

  // Sesión 31: borrar es irreversible y era público. Mismo criterio que DELETE /courses/:id:
  // JwtAuthGuard (identidad, 401) y luego RolesGuard (solo admin, 403).
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth(BEARER_AUTH)
  @ApiOperation({ summary: 'Eliminar un estudiante activo sin matrículas (solo admin)' })
  @ApiParam({ name: 'id', type: 'integer', example: 1, description: 'Identificador del estudiante' })
  @ApiNoContentResponse({ description: 'Estudiante eliminado' })
  @ApiErrorResponse(401, 'Falta el token Bearer, es inválido o expiró', 'Unauthorized', '/v1/students/1')
  @ApiErrorResponse(403, 'El rol no es admin', 'Forbidden resource', '/v1/students/1')
  @ApiErrorResponse(404, 'El estudiante no existe', 'Estudiante con ID 999 no encontrado.', '/v1/students/999')
  remove(@Param('id', ParseIntPipe) id: number) {
    return this.studentsService.remove(id);
  }
  
}