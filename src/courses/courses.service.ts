import { ConflictException, Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { createcourseDto } from './dto/create-courses.dto.js';
import { FindOptionsOrder, Repository } from 'typeorm';
import { Course } from './entities/course.entity.js';
import { CoursesQueryDto } from './dto/courses-query.dto.js';
import type { AuthenticatedUser } from '../auth/types/jwt-payload.type.js';
import {
  COURSE_EVENTS,
  type CourseEventsPublisher,
} from './application/ports/course-events.publisher.js';

@Injectable()
export class CoursesService {
  private readonly logger = new Logger(CoursesService.name);

  constructor(
    @InjectRepository(Course)
    private readonly coursesRepository: Repository<Course>,
    @Inject(COURSE_EVENTS)
    private readonly events: CourseEventsPublisher,
  ) {} // 1

  async findAll(query: CoursesQueryDto) {
    const { level, page, limit, sortBy, order } = query;
    const sort: FindOptionsOrder<Course> = {};
    sort[sortBy] = order;
    const [items, total] = await this.coursesRepository.findAndCount({
      where: level ? { level } : {},
      order: sort,
      skip: (page - 1) * limit,
      take: limit,
    });

    return {
      items,
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async findOne(id: number): Promise<Course> {
    const course = await this.coursesRepository.findOneBy({ id }); // 4
    if (!course) throw new NotFoundException(`El curso con ID ${id} no existe`); // 5
    return course;
  }

  async create(dto: createcourseDto, actor: AuthenticatedUser): Promise<Course> { // 6
    // El propietario sale de la identidad autenticada, nunca del cuerpo de la solicitud.
    const course = this.coursesRepository.create({ ...dto, createdByUserId: actor.id });
    const saved = await this.coursesRepository.save(course);
    this.publishCreated(saved);
    return saved;
  }

  // Sesión 30: el aviso sale solo después de guardar. Si la notificación falla, el curso
  // ya existe y la respuesta REST no cambia: el aviso es un extra, no parte de la transacción.
  private publishCreated(course: Course): void {
    try {
      this.events.courseCreated({
        id: course.id,
        title: course.title,
        level: course.level,
        createdByUserId: course.createdByUserId,
        occurredAt: new Date().toISOString(),
      });
    } catch (error: unknown) {
      this.logger.warn(`course.created not published for course ${course.id}: ${String(error)}`);
    }
  }

  async remove(id: number) {
    const course = await this.findOne(id); // 9
    try {
      await this.coursesRepository.remove(course); // 10
    } catch (error: unknown) {
      if (isForeignKeyViolation(error)) {
        throw new ConflictException('No se puede eliminar un curso con matrículas existentes.');
      }
      throw error;
    }
    // TypeORM borra el id del objeto tras remove(); se restaura para que la respuesta
    // coincida con CourseResponseDto (diferencia hallada al comparar con OpenAPI, Sesión 27).
    return { ...course, id };
  }
}

function isForeignKeyViolation(error: unknown): boolean {
  if (typeof error !== 'object' || error === null || !('driverError' in error)) {
    return false;
  }
  const driverError = error.driverError;
  return (
    typeof driverError === 'object' &&
    driverError !== null &&
    'code' in driverError &&
    driverError.code === '23503'
  );
}