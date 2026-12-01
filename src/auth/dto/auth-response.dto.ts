import { ApiProperty } from '@nestjs/swagger';
import { UserRole } from '../../users/user-role.enum.js';

// Usuario público: nunca incluye password ni passwordHash.
export class UserResponseDto {
  @ApiProperty({ example: 1 })
  id: number;

  @ApiProperty({ example: 'teacher@example.edu' })
  email: string;

  @ApiProperty({ enum: UserRole, enumName: 'UserRole', example: UserRole.STUDENT })
  role: UserRole;

  @ApiProperty({ format: 'date-time', example: '2026-11-28T15:00:00.000Z' })
  createdAt: Date;
}

export class LoginResponseDto {
  @ApiProperty({
    description: 'JWT firmado. Se envía como "Authorization: Bearer <accessToken>". Expira según JWT_EXPIRES_IN (15 min por defecto).',
    example: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.…',
  })
  accessToken: string;

  @ApiProperty({ type: UserResponseDto })
  user: UserResponseDto;
}

// GET /auth/me devuelve la identidad que JwtStrategy extrae del token (sin createdAt).
export class AuthenticatedUserDto {
  @ApiProperty({ example: 1 })
  id: number;

  @ApiProperty({ example: 'teacher@example.edu' })
  email: string;

  @ApiProperty({ enum: UserRole, enumName: 'UserRole', example: UserRole.TEACHER })
  role: UserRole;
}
