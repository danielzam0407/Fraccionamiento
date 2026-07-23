import { Injectable, Logger } from '@nestjs/common';
import { User } from '../users/user.entity';

/**
 * Stub de notificaciones push. Reemplazar el cuerpo de `notifyUser` con
 * la llamada real a Firebase Cloud Messaging (enviar a user.fcmToken).
 * Se deja aislado en un servicio propio para que el resto del código
 * (visits, access-logs) no dependa del proveedor concreto.
 */
@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  async notifyUser(user: User, title: string, body: string): Promise<void> {
    // TODO: integrar Firebase Cloud Messaging aquí.
    this.logger.log(`[push -> ${user.email}] ${title}: ${body}`);
  }

  async notifyVisitorArrived(resident: User, visitorName: string): Promise<void> {
    await this.notifyUser(
      resident,
      'Tu visita llegó',
      `${visitorName} acaba de ingresar al fraccionamiento.`,
    );
  }

  async notifyVisitorLeft(resident: User, visitorName: string): Promise<void> {
    await this.notifyUser(
      resident,
      'Tu visita salió',
      `${visitorName} acaba de salir del fraccionamiento.`,
    );
  }
}
