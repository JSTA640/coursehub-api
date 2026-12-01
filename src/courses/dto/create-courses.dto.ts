import { ApiProperty } from '@nestjs/swagger';
import { IsIn, IsNotEmpty, IsString } from 'class-validator';

export const COURSE_LEVELS = ['beginner', 'intermediate', 'advanced'] as const;

export class createcourseDto {
  @ApiProperty({ example: 'Pruebas e2e con Supertest' })
  @IsString()
  @IsNotEmpty()
  title: string;

  @ApiProperty({ enum: COURSE_LEVELS, example: 'intermediate' })
  @IsIn(COURSE_LEVELS)
  level: string;
}
