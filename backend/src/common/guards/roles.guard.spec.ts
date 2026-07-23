import { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { RolesGuard } from './roles.guard';
import { Role } from '../enums/role.enum';

function createContext(user: { role: Role } | undefined): ExecutionContext {
  return {
    getHandler: () => ({}),
    getClass: () => ({}),
    switchToHttp: () => ({
      getRequest: () => ({ user }),
    }),
  } as unknown as ExecutionContext;
}

describe('RolesGuard', () => {
  let reflector: Reflector;
  let guard: RolesGuard;

  beforeEach(() => {
    reflector = new Reflector();
    guard = new RolesGuard(reflector);
  });

  it('permite el paso si el endpoint no requiere roles', () => {
    jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(undefined);
    const context = createContext({ role: Role.RESIDENT });

    expect(guard.canActivate(context)).toBe(true);
  });

  it('permite el paso si la lista de roles requeridos está vacía', () => {
    jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue([]);
    const context = createContext({ role: Role.RESIDENT });

    expect(guard.canActivate(context)).toBe(true);
  });

  it('bloquea si no hay usuario en el request', () => {
    jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue([Role.ADMIN]);
    const context = createContext(undefined);

    expect(guard.canActivate(context)).toBe(false);
  });

  it('bloquea si el rol del usuario no está en la lista requerida', () => {
    jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue([Role.ADMIN]);
    const context = createContext({ role: Role.GUARD });

    expect(guard.canActivate(context)).toBe(false);
  });

  it('permite el paso si el rol del usuario está en la lista requerida', () => {
    jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue([Role.ADMIN, Role.GUARD]);
    const context = createContext({ role: Role.GUARD });

    expect(guard.canActivate(context)).toBe(true);
  });
});
