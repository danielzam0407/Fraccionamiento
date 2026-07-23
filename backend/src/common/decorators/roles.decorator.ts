import { SetMetadata } from '@nestjs/common';
import { Role } from '../enums/role.enum';

export const ROLES_KEY = 'roles';

/** Uso: @Roles(Role.ADMIN, Role.GUARD) sobre un controlador o método. */
export const Roles = (...roles: Role[]) => SetMetadata(ROLES_KEY, roles);
