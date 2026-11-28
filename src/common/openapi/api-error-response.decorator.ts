import { STATUS_CODES } from 'node:http';
import { ApiResponse } from '@nestjs/swagger';
import { ErrorResponseDto } from '../dto/error-response.dto.js';

// Cada código de error documenta su propio ejemplo. Sin esto, Swagger repetía en
// 401/403/404 el ejemplo fijo de ErrorResponseDto (statusCode 400), algo que
// contradecía a la API real (diferencia corregida en la Sesión 27).
// `message` es el texto exacto que devuelve la API para ese caso.
export function ApiErrorResponse(
  status: 400 | 401 | 403 | 404 | 409 | 429,
  description: string,
  message: string | string[],
  path: string,
) {
  return ApiResponse({
    status,
    description,
    type: ErrorResponseDto,
    example: {
      statusCode: status,
      error: STATUS_CODES[status] ?? String(status),
      message,
      path,
      timestamp: '2026-11-28T15:00:00.000Z',
      requestId: '7f1c2a4e-0d1b-4c55-9a0e-3b2f6d8e9a10',
    } satisfies ErrorResponseDto,
  });
}
