import * as bcrypt from 'bcrypt';
import { UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { AuthService } from './auth.service';
import { UsersService } from '../users/users.service';
import { Role } from '../common/enums/role.enum';

describe('AuthService', () => {
  let usersService: { findByEmail: jest.Mock };
  let jwtService: { signAsync: jest.Mock };
  let authService: AuthService;
  let passwordHash: string;

  beforeAll(async () => {
    passwordHash = await bcrypt.hash('correcta123', 10);
  });

  beforeEach(() => {
    usersService = { findByEmail: jest.fn() };
    jwtService = { signAsync: jest.fn().mockResolvedValue('token-firmado') };
    authService = new AuthService(
      usersService as unknown as UsersService,
      jwtService as unknown as JwtService,
    );
  });

  it('lanza UnauthorizedException si el correo no existe', async () => {
    usersService.findByEmail.mockResolvedValue(null);

    await expect(
      authService.login({ email: 'nadie@x.com', password: 'correcta123' }),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('lanza UnauthorizedException si el usuario está inactivo', async () => {
    usersService.findByEmail.mockResolvedValue({
      id: '1',
      email: 'a@x.com',
      passwordHash,
      isActive: false,
      role: Role.RESIDENT,
    });

    await expect(
      authService.login({ email: 'a@x.com', password: 'correcta123' }),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('lanza UnauthorizedException si la contraseña no coincide', async () => {
    usersService.findByEmail.mockResolvedValue({
      id: '1',
      email: 'a@x.com',
      passwordHash,
      isActive: true,
      role: Role.RESIDENT,
    });

    await expect(
      authService.login({ email: 'a@x.com', password: 'incorrecta' }),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('devuelve accessToken y datos del usuario con credenciales válidas', async () => {
    usersService.findByEmail.mockResolvedValue({
      id: 'user-1',
      email: 'a@x.com',
      fullName: 'Ana',
      passwordHash,
      isActive: true,
      role: Role.ADMIN,
      house: null,
    });

    const result = await authService.login({
      email: 'a@x.com',
      password: 'correcta123',
    });

    expect(result.accessToken).toBe('token-firmado');
    expect(result.user).toEqual({
      id: 'user-1',
      email: 'a@x.com',
      fullName: 'Ana',
      role: Role.ADMIN,
      house: null,
    });
    expect(jwtService.signAsync).toHaveBeenCalledWith({
      sub: 'user-1',
      role: Role.ADMIN,
      email: 'a@x.com',
    });
  });
});
