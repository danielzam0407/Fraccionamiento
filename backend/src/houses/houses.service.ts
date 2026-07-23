import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { House } from './house.entity';
import { CreateHouseDto } from './dto/create-house.dto';

@Injectable()
export class HousesService {
  constructor(
    @InjectRepository(House) private readonly housesRepo: Repository<House>,
  ) {}

  create(dto: CreateHouseDto): Promise<House> {
    const house = this.housesRepo.create(dto);
    return this.housesRepo.save(house);
  }

  findAll(): Promise<House[]> {
    return this.housesRepo.find({ relations: ['residents'] });
  }

  async findOne(id: string): Promise<House> {
    const house = await this.housesRepo.findOne({
      where: { id },
      relations: ['residents'],
    });
    if (!house) {
      throw new NotFoundException('Casa no encontrada');
    }
    return house;
  }
}
