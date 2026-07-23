import { Role } from '../enums/role.enum';

/** Forma del objeto que JwtStrategy.validate() adjunta a request.user. */
export interface AuthenticatedUser {
  userId: string;
  role: Role;
  email: string;
}
