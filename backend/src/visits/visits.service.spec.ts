import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { VisitsService } from './visits.service';
import { AccessLogsService } from '../access-logs/access-logs.service';
import { NotificationsService } from '../notifications/notifications.service';
import { AccessDirection } from '../access-logs/access-log.entity';
import { VisitStatus, VisitType } from './visit.entity';
import { createMockRepository, MockRepository } from '../common/testing/mock-repository';
import { User } from '../users/user.entity';

function hoursFromNow(hours: number): Date {
  return new Date(Date.now() + hours * 60 * 60 * 1000);
}

describe('VisitsService', () => {
  let visitsRepo: MockRepository;
  let accessLogsService: { register: jest.Mock };
  let notificationsService: { notifyVisitorArrived: jest.Mock; notifyVisitorLeft: jest.Mock };
  let service: VisitsService;

  const guard = { id: 'guard-1' } as User;

  beforeEach(() => {
    visitsRepo = createMockRepository();
    accessLogsService = { register: jest.fn().mockResolvedValue(undefined) };
    notificationsService = {
      notifyVisitorArrived: jest.fn().mockResolvedValue(undefined),
      notifyVisitorLeft: jest.fn().mockResolvedValue(undefined),
    };
    service = new VisitsService(
      visitsRepo as any,
      accessLogsService as unknown as AccessLogsService,
      notificationsService as unknown as NotificationsService,
    );
  });

  describe('create', () => {
    it('lanza BadRequestException si el residente no tiene casa asignada', async () => {
      const resident = { id: 'res-1', house: null } as User;

      await expect(
        service.create(
          {
            visitorName: 'Visitante',
            type: VisitType.SINGLE,
            validFrom: hoursFromNow(0).toISOString(),
            validUntil: hoursFromNow(1).toISOString(),
          },
          resident,
        ),
      ).rejects.toThrow(BadRequestException);

      expect(visitsRepo.save).not.toHaveBeenCalled();
    });

    it('genera un qrToken y guarda la visita en estado pending', async () => {
      const resident = { id: 'res-1', house: { id: 'casa-1' } } as User;
      visitsRepo.create.mockImplementation((data: unknown) => data);
      visitsRepo.save.mockImplementation((data: unknown) => Promise.resolve(data));

      const result = await service.create(
        {
          visitorName: 'Visitante',
          type: VisitType.SINGLE,
          validFrom: hoursFromNow(0).toISOString(),
          validUntil: hoursFromNow(1).toISOString(),
        },
        resident,
      );

      expect(result.status).toBe(VisitStatus.PENDING);
      expect(typeof result.qrToken).toBe('string');
      expect(result.qrToken.length).toBeGreaterThan(0);
      expect(result.house).toEqual({ id: 'casa-1' });
    });
  });

  describe('checkIn', () => {
    it('lanza NotFoundException si el qrToken no existe', async () => {
      visitsRepo.findOne.mockResolvedValue(null);

      await expect(
        service.checkIn({ qrToken: 'no-existe' }, guard),
      ).rejects.toThrow(NotFoundException);
    });

    it('lanza ForbiddenException si la invitación fue cancelada', async () => {
      visitsRepo.findOne.mockResolvedValue({
        status: VisitStatus.CANCELLED,
        validFrom: hoursFromNow(-1),
        validUntil: hoursFromNow(1),
      });

      await expect(service.checkIn({ qrToken: 'tok' }, guard)).rejects.toThrow(
        ForbiddenException,
      );
      expect(visitsRepo.save).not.toHaveBeenCalled();
    });

    it('marca la visita como expirada y lanza ForbiddenException si está fuera de vigencia', async () => {
      const visit = {
        status: VisitStatus.PENDING,
        validFrom: hoursFromNow(-3),
        validUntil: hoursFromNow(-1),
      };
      visitsRepo.findOne.mockResolvedValue(visit);
      visitsRepo.save.mockResolvedValue(visit);

      await expect(service.checkIn({ qrToken: 'tok' }, guard)).rejects.toThrow(
        ForbiddenException,
      );
      expect(visit.status).toBe(VisitStatus.EXPIRED);
      expect(visitsRepo.save).toHaveBeenCalledWith(visit);
      expect(accessLogsService.register).not.toHaveBeenCalled();
    });

    it('lanza ForbiddenException si ya registró entrada antes', async () => {
      visitsRepo.findOne.mockResolvedValue({
        status: VisitStatus.CHECKED_IN,
        validFrom: hoursFromNow(-1),
        validUntil: hoursFromNow(1),
      });

      await expect(service.checkIn({ qrToken: 'tok' }, guard)).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('registra la entrada, guarda el access-log y notifica al residente', async () => {
      const visit = {
        status: VisitStatus.PENDING,
        validFrom: hoursFromNow(-1),
        validUntil: hoursFromNow(1),
        visitorName: 'Visitante X',
        invitedBy: { id: 'res-1' },
      };
      visitsRepo.findOne.mockResolvedValue(visit);
      visitsRepo.save.mockImplementation((v) => Promise.resolve(v));

      const result = await service.checkIn(
        { qrToken: 'tok', gateName: 'Caseta 1' },
        guard,
      );

      expect(result.status).toBe(VisitStatus.CHECKED_IN);
      expect(accessLogsService.register).toHaveBeenCalledWith(
        visit,
        AccessDirection.IN,
        guard,
        'Caseta 1',
        undefined,
      );
      expect(notificationsService.notifyVisitorArrived).toHaveBeenCalledWith(
        visit.invitedBy,
        'Visitante X',
      );
    });
  });

  describe('checkOut', () => {
    it('lanza ForbiddenException si la visita no tiene entrada registrada', async () => {
      visitsRepo.findOne.mockResolvedValue({ status: VisitStatus.PENDING });

      await expect(service.checkOut({ qrToken: 'tok' }, guard)).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('registra la salida y notifica al residente', async () => {
      const visit = {
        status: VisitStatus.CHECKED_IN,
        visitorName: 'Visitante X',
        invitedBy: { id: 'res-1' },
      };
      visitsRepo.findOne.mockResolvedValue(visit);
      visitsRepo.save.mockImplementation((v) => Promise.resolve(v));

      const result = await service.checkOut({ qrToken: 'tok' }, guard);

      expect(result.status).toBe(VisitStatus.CHECKED_OUT);
      expect(accessLogsService.register).toHaveBeenCalledWith(
        visit,
        AccessDirection.OUT,
        guard,
        undefined,
        undefined,
      );
      expect(notificationsService.notifyVisitorLeft).toHaveBeenCalledWith(
        visit.invitedBy,
        'Visitante X',
      );
    });
  });

  describe('cancel', () => {
    it('lanza NotFoundException si la invitación no existe', async () => {
      visitsRepo.findOne.mockResolvedValue(null);

      await expect(service.cancel('no-existe', { id: 'res-1' } as User)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('lanza ForbiddenException si la cancela alguien que no la invitó', async () => {
      visitsRepo.findOne.mockResolvedValue({
        id: 'visit-1',
        invitedBy: { id: 'otro-residente' },
      });

      await expect(service.cancel('visit-1', { id: 'res-1' } as User)).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('cancela la invitación cuando el dueño coincide', async () => {
      const visit = { id: 'visit-1', invitedBy: { id: 'res-1' }, status: VisitStatus.PENDING };
      visitsRepo.findOne.mockResolvedValue(visit);
      visitsRepo.save.mockImplementation((v) => Promise.resolve(v));

      const result = await service.cancel('visit-1', { id: 'res-1' } as User);

      expect(result.status).toBe(VisitStatus.CANCELLED);
    });
  });
});
