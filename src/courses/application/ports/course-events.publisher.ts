// Sesión 30 · Puerto de eventos de cursos. CoursesService solo conoce este contrato;
// el adaptador WebSocket (src/notifications) lo cumple. Cambiar de transporte
// (colas, otro servicio) no toca la regla de negocio.
export const COURSE_EVENTS = Symbol('COURSE_EVENTS');

// Contrato público del evento `course.created`: solo datos que ya son públicos en GET /v1/courses.
export type CourseCreatedEvent = {
  id: number;
  title: string;
  level: string;
  createdByUserId: number | null;
  occurredAt: string;
};

export interface CourseEventsPublisher {
  courseCreated(event: CourseCreatedEvent): void;
}
