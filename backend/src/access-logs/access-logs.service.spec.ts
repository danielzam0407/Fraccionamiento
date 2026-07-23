import { AccessLogsService } from './access-logs.service';
import { AccessDirection } from './access-log.entity';
import { createMockRepository, MockRepository } from '../common/testing/mock-repository';

describe('AccessLogsService', () => {
  let accessLogsRepo: MockRepository;
  let service: AccessLogsService;

  beforeEach(() => {
    accessLogsRepo = createMockRepository();
    service = new AccessLogsService(accessLogsRepo as any);
  });

  it('register crea y guarda el log con los datos recibidos', async () => {
    const visit = { id: 'visit-1' } as any;
    const guard = { id: 'guard-1' } as any;
    accessLogsRepo.create.mockImplementation((data: Record<string, unknown>) => data);
    accessLogsRepo.save.mockImplementation((data: Record<string, unknown>) =>
      Promise.resolve({ id: 'log-1', ...data }),
    );

    const result = await service.register(visit, AccessDirection.IN, guard, 'Caseta 1', 'foto.jpg');

    expect(accessLogsRepo.create).toHaveBeenCalledWith({
      visit,
      direction: AccessDirection.IN,
      registeredBy: guard,
      gateName: 'Caseta 1',
      photoUrl: 'foto.jpg',
    });
    expect(result).toEqual({
      id: 'log-1',
      visit,
      direction: AccessDirection.IN,
      registeredBy: guard,
      gateName: 'Caseta 1',
      photoUrl: 'foto.jpg',
    });
  });

  it('findRecent usa un límite de 50 por defecto', async () => {
    accessLogsRepo.find.mockResolvedValue([]);

    await service.findRecent();

    expect(accessLogsRepo.find).toHaveBeenCalledWith({
      order: { timestamp: 'DESC' },
      take: 50,
    });
  });

  it('findRecent respeta el límite recibido', async () => {
    accessLogsRepo.find.mockResolvedValue([]);

    await service.findRecent(5);

    expect(accessLogsRepo.find).toHaveBeenCalledWith({
      order: { timestamp: 'DESC' },
      take: 5,
    });
  });
});
