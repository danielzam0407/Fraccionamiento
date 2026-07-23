import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { randomUUID } from 'crypto';
import { Visit, VisitStatus } from './visit.entity';
import { CreateVisitDto } from './dto/create-visit.dto';
import { ScanVisitDto } from './dto/scan-visit.dto';
import { AccessDirection } from '../access-logs/access-log.entity';
import { AccessLogsService } from '../access-logs/access-logs.service';
import { NotificationsService } from '../notifications/notifications.service';
import { User } from '../users/user.entity';

@Injectable()
export class VisitsService {
  constructor(
    @InjectRepository(Visit) private readonly visitsRepo: Repository<Visit>,
    private readonly accessLogsService: AccessLogsService,
    private readonly notificationsService: NotificationsService,
  ) {}

  /** El residente invita a un visitante: se genera un QR de un solo uso. */
  async create(dto: CreateVisitDto, resident: User): Promise<Visit> {
    if (!resident.house) {
      throw new BadRequestException(
        'El usuario no tiene una casa asignada; no puede invitar visitantes',
      );
    }

    const visit = this.visitsRepo.create({
      visitorName: dto.visitorName,
      visitorPhone: dto.visitorPhone,
      type: dto.type,
      status: VisitStatus.PENDING,
      validFrom: new Date(dto.validFrom),
      validUntil: new Date(dto.validUntil),
      qrToken: randomUUID(),
      house: resident.house,
      invitedBy: resident,
    });

    return this.visitsRepo.save(visit);
  }

  findByHouse(houseId: string): Promise<Visit[]> {
    return this.visitsRepo
      .createQueryBuilder('visit')
      .leftJoinAndSelect('visit.house', 'house')
      .leftJoinAndSelect('visit.invitedBy', 'invitedBy')
      .where('house.id = :houseId', { houseId })
      .orderBy('visit.createdAt', 'DESC')
      .getMany();
  }

  private async findByToken(qrToken: string): Promise<Visit> {
    const visit = await this.visitsRepo.findOne({ where: { qrToken } });
    if (!visit) {
      throw new NotFoundException('Código QR no reconocido');
    }
    return visit;
  }

  /** El guardia escanea el QR para registrar la entrada. */
  async checkIn(dto: ScanVisitDto, guard: User): Promise<Visit> {
    const visit = await this.findByToken(dto.qrToken);
    const now = new Date();

    if (visit.status === VisitStatus.CANCELLED) {
      throw new ForbiddenException('Esta invitación fue cancelada');
    }
    if (now < visit.validFrom || now > visit.validUntil) {
      visit.status = VisitStatus.EXPIRED;
      await this.visitsRepo.save(visit);
      throw new ForbiddenException('El código QR está fuera de su vigencia');
    }
    if (visit.status === VisitStatus.CHECKED_IN) {
      throw new ForbiddenException('Esta visita ya registró entrada');
    }

    visit.status = VisitStatus.CHECKED_IN;
    await this.visitsRepo.save(visit);

    await this.accessLogsService.register(
      visit,
      AccessDirection.IN,
      guard,
      dto.gateName,
      dto.photoUrl,
    );

    await this.notificationsService.notifyVisitorArrived(
      visit.invitedBy,
      visit.visitorName,
    );

    return visit;
  }

  /** El guardia escanea el QR (o marca manualmente) la salida. */
  async checkOut(dto: ScanVisitDto, guard: User): Promise<Visit> {
    const visit = await this.findByToken(dto.qrToken);

    if (visit.status !== VisitStatus.CHECKED_IN) {
      throw new ForbiddenException(
        'Esta visita no tiene una entrada registrada',
      );
    }

    visit.status = VisitStatus.CHECKED_OUT;
    await this.visitsRepo.save(visit);

    await this.accessLogsService.register(
      visit,
      AccessDirection.OUT,
      guard,
      dto.gateName,
      dto.photoUrl,
    );

    await this.notificationsService.notifyVisitorLeft(
      visit.invitedBy,
      visit.visitorName,
    );

    return visit;
  }

  async cancel(id: string, resident: User): Promise<Visit> {
    const visit = await this.visitsRepo.findOne({
      where: { id },
      relations: ['invitedBy'],
    });
    if (!visit) {
      throw new NotFoundException('Invitación no encontrada');
    }
    if (visit.invitedBy.id !== resident.id) {
      throw new ForbiddenException('No puedes cancelar invitaciones de otro residente');
    }
    visit.status = VisitStatus.CANCELLED;
    return this.visitsRepo.save(visit);
  }
}
