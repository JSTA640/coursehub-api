import { ApiProperty } from '@nestjs/swagger';
import { COURSE_LEVELS } from './create-courses.dto.js';

// Forma pública de un curso tal como la devuelve la API (columnas de la entidad Course).
export class CourseResponseDto {
  @ApiProperty({ example: 1 })
  id: number;

  @ApiProperty({ example: 'Pruebas e2e con Supertest' })
  title: string;

  @ApiProperty({ enum: COURSE_LEVELS, example: 'intermediate' })
  level: string;

  @ApiProperty({
    type: 'integer',
    nullable: true,
    example: 1,
    description: 'Propietario. Lo asigna el servidor con el usuario autenticado; null en cursos antiguos.',
  })
  createdByUserId: number | null;
}

export class PageMetaDto {
  @ApiProperty({ example: 3 })
  total: number;

  @ApiProperty({ example: 1 })
  page: number;

  @ApiProperty({ example: 10 })
  limit: number;

  @ApiProperty({ example: 1 })
  totalPages: number;
}

export class CoursePageDto {
  @ApiProperty({ type: [CourseResponseDto] })
  items: CourseResponseDto[];

  @ApiProperty({ type: PageMetaDto })
  meta: PageMetaDto;
}
