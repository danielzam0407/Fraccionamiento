import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AccessLog, AccessDirection } from './access-log.entity';
import { Visit } from '../visits/visit.entity';
import { User } from '../users/user.entity';

@Injectable()
export class AccessLogsService {
  constructor(
    @InjectRepository(AccessLog)
    private readonly accessLogsRepo: Repository<AccessLog>,
  ) {}

  register(
    visit: Visit,
    direction: AccessDirection,
    registeredBy: User | null,
    gateName?: string,
    photoUrl?: string,
  ): Promise<AccessLog> {
    const log = this.accessLogsRepo.create({
      visit,
      direction,
      registeredBy,
      gateName,
      photoUrl,
    });
    return this.accessLogsRepo.save(log);
  }

  findByHouse(houseId: string): Promise<AccessLog[]> {
    return this.accessLogsRepo
      .createQueryBuilder('log')
      .leftJoinAndSelect('log.visit', 'visit')
      .leftJoinAndSelect('visit.house', 'house')
      .where('house.id = :houseId', { houseId })
      .orderBy('log.timestamp', 'DESC')
      .getMany();
  }

  findRecent(limit = 50): Promise<AccessLog[]> {
    return this.accessLogsRepo.find({
      order: { timestamp: 'DESC' },
      take: limit,
    });
  }
}
