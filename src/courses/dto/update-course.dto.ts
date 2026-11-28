import { PartialType } from '@nestjs/swagger';
import { createcourseDto } from './create-courses.dto.js';

// PartialType de @nestjs/swagger: además de volver opcionales las validaciones,
// marca los campos como opcionales en el esquema OpenAPI.
// No incluye createdByUserId: con forbidNonWhitelisted, enviarlo responde 400.
export class UpdateCourseDto extends PartialType(createcourseDto) {}
