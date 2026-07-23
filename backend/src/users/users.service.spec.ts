import { ConflictException, NotFoundException } from '@nestjs/common';
import { UsersService } from './users.service';
import { HousesService } from '../houses/houses.service';
import { Role } from '../common/enums/role.enum';
import { createMockRepository, MockRepository } from '../common/testing/mock-repository';
import { User } from './user.entity';

describe('UsersService', () => {
  let usersRepo: MockRepository;
  let housesService: { findOne: jest.Mock };
  let service: UsersService;

  beforeEach(() => {
    usersRepo = createMockRepository();
    housesService = { findOne: jest.fn() };
    service = new UsersService(
      usersRepo as any,
      housesService as unknown as HousesService,
    );
  });

  describe('create', () => {
    it('lanza ConflictException si ya existe un usuario con ese correo', async () => {
      usersRepo.findOne.mockResolvedValue({ id: 'existente' });

      await expect(
        service.create({
          email: 'dup@x.com',
          password: 'clave1234',
          fullName: 'Dup',
          role: Role.GUARD,
        }),
      ).rejects.toThrow(ConflictException);

      expect(usersRepo.save).not.toHaveBeenCalled();
    });

    it('crea un guardia sin buscar casa cuando no se pasa houseId', async () => {
      usersRepo.findOne.mockResolvedValue(null);
      usersRepo.create.mockImplementation((data: Partial<User>) => data);
      usersRepo.save.mockImplementation((data: Partial<User>) =>
        Promise.resolve({ id: 'nuevo-id', ...data }),
      );

      const result = await service.create({
        email: 'guardia@x.com',
        password: 'clave1234',
        fullName: 'Pedro',
        role: Role.GUARD,
      });

      expect(housesService.findOne).not.toHaveBeenCalled();
      expect(result.id).toBe('nuevo-id');
      expect(result.house).toBeNull();
      // la contraseña nunca se guarda en texto plano
      expect(result.passwordHash).not.toBe('clave1234');
    });

    it('busca la casa cuando se pasa houseId (alta de residente)', async () => {
      usersRepo.findOne.mockResolvedValue(null);
      housesService.findOne.mockResolvedValue({ id: 'casa-1', address: 'Roble 123' });
      usersRepo.create.mockImplementation((data: Partial<User>) => data);
      usersRepo.save.mockImplementation((data: Partial<User>) => Promise.resolve(data));

      const result = await service.create({
        email: 'res@x.com',
        password: 'clave1234',
        fullName: 'Juan',
        role: Role.RESIDENT,
        houseId: 'casa-1',
      });

      expect(housesService.findOne).toHaveBeenCalledWith('casa-1');
      expect(result.house).toEqual({ id: 'casa-1', address: 'Roble 123' });
    });
  });

  describe('findOne', () => {
    it('lanza NotFoundException si no existe', async () => {
      usersRepo.findOne.mockResolvedValue(null);

      await expect(service.findOne('no-existe')).rejects.toThrow(NotFoundException);
    });

    it('devuelve el usuario si existe', async () => {
      usersRepo.findOne.mockResolvedValue({ id: '1', email: 'a@x.com' });

      await expect(service.findOne('1')).resolves.toEqual({ id: '1', email: 'a@x.com' });
    });
  });
});
