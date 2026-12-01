import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import type { HttpErrorBody } from '../filters/http-error.filter.js';

// Describe en OpenAPI la forma que produce HttpErrorFilter para cualquier error.
// Sin ejemplos propios en statusCode/error/message: cada respuesta los aporta con
// @ApiErrorResponse, para que un 401 no muestre el ejemplo de un 400.
// `implements` hace que TypeScript avise si el filtro y la documentación se separan.
export class ErrorResponseDto implements HttpErrorBody {
  @ApiProperty({ description: 'Código HTTP de la respuesta' })
  statusCode: number;

  @ApiProperty({ description: 'Nombre estándar del código HTTP' })
  error: string;

  @ApiProperty({
    oneOf: [{ type: 'string' }, { type: 'array', items: { type: 'string' } }],
    description: 'Texto o lista de mensajes de validación. Nunca incluye trazas ni SQL.',
  })
  message: string | string[];

  @ApiProperty({ example: '/v1/courses' })
  path: string;

  @ApiProperty({ example: '2026-11-28T15:00:00.000Z', format: 'date-time' })
  timestamp: string;

  @ApiPropertyOptional({ example: '7f1c2a4e-0d1b-4c55-9a0e-3b2f6d8e9a10' })
  requestId?: string;
}
