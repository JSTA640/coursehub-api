import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEmail, IsString, MaxLength, MinLength } from 'class-validator';

export class RegisterDto {
  // Solo se normaliza el correo; un valor ausente sigue siendo inválido.
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() : value))
  @ApiProperty({ format: 'email', example: 'teacher@example.edu', description: 'Se normaliza a minúsculas y sin espacios' })
  @IsEmail()
  email: string;

  // La contraseña no se transforma: 72 es el límite de entrada de bcrypt.
  @ApiProperty({ minLength: 8, maxLength: 72, example: 'practice-password-2026', format: 'password' })
  @IsString()
  @MinLength(8)
  @MaxLength(72)
  password: string;
}
