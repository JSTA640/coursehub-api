import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import type { Request } from 'express';
import { ApiErrorResponse } from '../common/openapi/api-error-response.decorator.js';
import { BEARER_AUTH } from '../config/swagger.config.js';
import { AuthService } from './auth.service.js';
import { AuthenticatedUserDto, LoginResponseDto, UserResponseDto } from './dto/auth-response.dto.js';
import { LoginDto } from './dto/login.dto.js';
import { RegisterDto } from './dto/register.dto.js';
import { JwtAuthGuard } from './jwt-auth.guard.js';
import type { AuthenticatedUser } from './types/jwt-payload.type.js';
import { API_VERSION } from '../config/versioning.config.js';

type AuthenticatedRequest = Request & { user: AuthenticatedUser };

@ApiTags('auth')
@Controller({ path: 'auth', version: API_VERSION })
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('register')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Registrar una cuenta', description: 'Toda cuenta nueva nace con rol student.' })
  @ApiCreatedResponse({ type: UserResponseDto })
  @ApiErrorResponse(
    400,
    'Correo inválido o contraseña fuera de 8–72 caracteres',
    ['email must be an email', 'password must be longer than or equal to 8 characters'],
    '/v1/auth/register',
  )
  @ApiErrorResponse(409, 'El correo ya está registrado', 'Email already registered', '/v1/auth/register')
  register(@Body() dto: RegisterDto) {
    return this.authService.register(dto);
  }

  // Más estricto que el global porque recibe credenciales: 5 intentos por minuto.
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ApiOperation({ summary: 'Iniciar sesión y obtener el token Bearer' })
  @ApiOkResponse({ type: LoginResponseDto })
  @ApiErrorResponse(400, 'El cuerpo no cumple LoginDto', ['email must be an email'], '/v1/auth/login')
  @ApiErrorResponse(
    401,
    'Credenciales inválidas (mismo mensaje si el correo no existe)',
    'Invalid credentials',
    '/v1/auth/login',
  )
  @ApiErrorResponse(429, 'Más de 5 intentos por minuto', 'Too many requests, please try again later', '/v1/auth/login')
  login(@Body() dto: LoginDto) {
    return this.authService.login(dto);
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth(BEARER_AUTH)
  @ApiOperation({ summary: 'Identidad del token actual' })
  @ApiOkResponse({ type: AuthenticatedUserDto })
  @ApiErrorResponse(401, 'Falta el token Bearer, es inválido o expiró', 'Unauthorized', '/v1/auth/me')
  me(@Req() request: AuthenticatedRequest) {
    return request.user;
  }
}
