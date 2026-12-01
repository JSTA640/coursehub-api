import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { COURSE_EVENTS } from '../courses/application/ports/course-events.publisher.js';
import { CourseEventsGateway } from './course-events.gateway.js';

// El gateway es el adaptador del puerto COURSE_EVENTS; CourseModule solo importa el token.
@Module({
  imports: [AuthModule],
  providers: [
    CourseEventsGateway,
    { provide: COURSE_EVENTS, useExisting: CourseEventsGateway },
  ],
  exports: [COURSE_EVENTS],
})
export class NotificationsModule {}
