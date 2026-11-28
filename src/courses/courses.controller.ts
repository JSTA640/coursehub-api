import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import type { Request } from 'express';
import { ApiErrorResponse } from '../common/openapi/api-error-response.decorator.js';
import { BEARER_AUTH } from '../config/swagger.config.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { JwtAuthGuard } from '../auth/jwt-auth.guard.js';
import type { AuthenticatedUser } from '../auth/types/jwt-payload.type.js';
import { UserRole } from '../users/user-role.enum.js';
import { UpdateCourseUseCase } from './application/use-cases/update-course.use-case.js';
import { CoursesService } from './courses.service.js';
import { createcourseDto } from './dto/create-courses.dto.js';
import { CoursesQueryDto } from './dto/courses-query.dto.js';
import { UpdateCourseDto } from './dto/update-course.dto.js';
import { CoursePageDto, CourseResponseDto } from './dto/course-response.dto.js';
import { API_VERSION } from '../config/versioning.config.js';

type AuthenticatedRequest = Request & { user: AuthenticatedUser };

const ID_PARAM = { name: 'id', type: 'integer', example: 1, description: 'Identificador del curso' } as const;
const NO_TOKEN = 'Falta el token Bearer, es inválido o expiró';
const NOT_FOUND = 'El curso no existe';
const BAD_ID = 'id no es un número entero';
const BAD_BODY = 'El cuerpo no cumple el DTO (campos vacíos, nivel inválido o campos no permitidos)';
const VALIDATION_MESSAGES = [
  'property createdByUserId should not exist',
  'title should not be empty',
  'level must be one of the following values: beginner, intermediate, advanced',
];

@ApiTags('courses')
@Controller({ path: 'courses', version: API_VERSION })
export class CoursesController {
  constructor(
    private readonly coursesService: CoursesService,
    private readonly updateCourse: UpdateCourseUseCase,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Listar cursos (público, paginado)' })
  @ApiOkResponse({ type: CoursePageDto })
  @ApiErrorResponse(400, 'La consulta no cumple CoursesQueryDto', ['limit must not be greater than 50'], '/v1/courses')
  findAll(@Query() query: CoursesQueryDto) {
    return this.coursesService.findAll(query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Obtener un curso (público)' })
  @ApiParam(ID_PARAM)
  @ApiOkResponse({ type: CourseResponseDto })
  @ApiErrorResponse(400, BAD_ID, 'Validation failed (numeric string is expected)', '/v1/courses/abc')
  @ApiErrorResponse(404, NOT_FOUND, 'El curso con ID 999 no existe', '/v1/courses/999')
  findOne(@Param('id', ParseIntPipe) id: number) {
    return this.coursesService.findOne(id);
  }

  // Orden de guards: JwtAuthGuard (identidad, 401) y luego RolesGuard (permiso, 403).
  @Post()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN, UserRole.TEACHER)
  @ApiBearerAuth(BEARER_AUTH)
  @ApiOperation({
    summary: 'Crear un curso (admin o teacher)',
    description: 'El propietario (createdByUserId) se toma del token; enviarlo en el cuerpo responde 400.',
  })
  @ApiCreatedResponse({ type: CourseResponseDto })
  @ApiErrorResponse(400, BAD_BODY, VALIDATION_MESSAGES, '/v1/courses')
  @ApiErrorResponse(401, NO_TOKEN, 'Unauthorized', '/v1/courses')
  @ApiErrorResponse(403, 'El rol es student', 'Forbidden resource', '/v1/courses')
  create(@Body() createCourseDto: createcourseDto, @Req() request: AuthenticatedRequest) {
    return this.coursesService.create(createCourseDto, request.user);
  }

  // El controlador solo conoce HTTP: el rol filtra a admin/teacher y la regla de
  // propiedad vive en UpdateCourseUseCase.
  @Patch(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN, UserRole.TEACHER)
  @ApiBearerAuth(BEARER_AUTH)
  @ApiOperation({
    summary: 'Actualizar un curso (admin, o teacher propietario)',
    description: 'Actualización parcial: solo se envían los campos que cambian.',
  })
  @ApiParam(ID_PARAM)
  @ApiOkResponse({ type: CourseResponseDto })
  @ApiErrorResponse(400, 'id no es un número entero, o el cuerpo no cumple UpdateCourseDto', ['title should not be empty'], '/v1/courses/1')
  @ApiErrorResponse(401, NO_TOKEN, 'Unauthorized', '/v1/courses/1')
  @ApiErrorResponse(
    403,
    'El rol es student ("Forbidden resource"), o el teacher no es el propietario del curso',
    'You cannot modify this course',
    '/v1/courses/1',
  )
  @ApiErrorResponse(404, NOT_FOUND, 'El curso con ID 999 no existe', '/v1/courses/999')
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateCourseDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.updateCourse.execute(id, dto, request.user);
  }

  @Delete(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth(BEARER_AUTH)
  @ApiOperation({ summary: 'Eliminar un curso (solo admin)' })
  @ApiParam(ID_PARAM)
  @ApiOkResponse({ description: 'Devuelve el curso eliminado', type: CourseResponseDto })
  @ApiErrorResponse(400, BAD_ID, 'Validation failed (numeric string is expected)', '/v1/courses/abc')
  @ApiErrorResponse(401, NO_TOKEN, 'Unauthorized', '/v1/courses/1')
  @ApiErrorResponse(403, 'El rol no es admin', 'Forbidden resource', '/v1/courses/1')
  @ApiErrorResponse(404, NOT_FOUND, 'El curso con ID 999 no existe', '/v1/courses/999')
  @ApiErrorResponse(409, 'El curso tiene matrículas', 'No se puede eliminar un curso con matrículas existentes.', '/v1/courses/1')
  remove(@Param('id', ParseIntPipe) id: number) {
    return this.coursesService.remove(id);
  }
}
