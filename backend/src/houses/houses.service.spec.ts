import { NotFoundException } from '@nestjs/common';
import { HousesService } from './houses.service';
import { createMockRepository, MockRepository } from '../common/testing/mock-repository';

describe('HousesService', () => {
  let housesRepo: MockRepository;
  let service: HousesService;

  beforeEach(() => {
    housesRepo = createMockRepository();
    service = new HousesService(housesRepo as any);
  });

  it('create guarda la casa creada por el repositorio', async () => {
    housesRepo.create.mockImplementation((dto) => dto);
    housesRepo.save.mockImplementation((dto) => Promise.resolve({ id: 'casa-1', ...dto }));

    const result = await service.create({ address: 'Roble 123', section: 'A' });

    expect(housesRepo.create).toHaveBeenCalledWith({ address: 'Roble 123', section: 'A' });
    expect(result).toEqual({ id: 'casa-1', address: 'Roble 123', section: 'A' });
  });

  it('findOne lanza NotFoundException si no existe', async () => {
    housesRepo.findOne.mockResolvedValue(null);

    await expect(service.findOne('no-existe')).rejects.toThrow(NotFoundException);
  });

  it('findOne devuelve la casa con sus residentes', async () => {
    housesRepo.findOne.mockResolvedValue({ id: '1', address: 'Roble 123', residents: [] });

    await expect(service.findOne('1')).resolves.toEqual({
      id: '1',
      address: 'Roble 123',
      residents: [],
    });
  });
});
