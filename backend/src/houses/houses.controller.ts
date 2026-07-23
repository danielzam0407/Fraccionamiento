import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { HousesService } from './houses.service';
import { CreateHouseDto } from './dto/create-house.dto';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { Role } from '../common/enums/role.enum';

@Controller('houses')
@UseGuards(JwtAuthGuard, RolesGuard)
export class HousesController {
  constructor(private readonly housesService: HousesService) {}

  @Post()
  @Roles(Role.ADMIN)
  create(@Body() dto: CreateHouseDto) {
    return this.housesService.create(dto);
  }

  @Get()
  @Roles(Role.ADMIN, Role.GUARD)
  findAll() {
    return this.housesService.findAll();
  }

  @Get(':id')
  @Roles(Role.ADMIN, Role.GUARD)
  findOne(@Param('id') id: string) {
    return this.housesService.findOne(id);
  }
}
