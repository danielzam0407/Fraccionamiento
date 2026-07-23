import { Body, Controller, Get, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { VisitsService } from './visits.service';
import { CreateVisitDto } from './dto/create-visit.dto';
import { ScanVisitDto } from './dto/scan-visit.dto';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { Role } from '../common/enums/role.enum';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { UsersService } from '../users/users.service';
import { AuthenticatedUser } from '../common/types/authenticated-user';

@Controller('visits')
@UseGuards(JwtAuthGuard, RolesGuard)
export class VisitsController {
  constructor(
    private readonly visitsService: VisitsService,
    private readonly usersService: UsersService,
  ) {}

  /** El residente crea una invitación de visitante (genera el QR). */
  @Post()
  @Roles(Role.RESIDENT)
  async create(
    @Body() dto: CreateVisitDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    const resident = await this.usersService.findOne(currentUser.userId);
    return this.visitsService.create(dto, resident);
  }

  @Get('house/:houseId')
  @Roles(Role.RESIDENT, Role.ADMIN)
  findByHouse(@Param('houseId') houseId: string) {
    return this.visitsService.findByHouse(houseId);
  }

  /** El guardia escanea el QR en la entrada. */
  @Post('check-in')
  @Roles(Role.GUARD)
  async checkIn(
    @Body() dto: ScanVisitDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    const guard = await this.usersService.findOne(currentUser.userId);
    return this.visitsService.checkIn(dto, guard);
  }

  /** El guardia escanea el QR en la salida. */
  @Post('check-out')
  @Roles(Role.GUARD)
  async checkOut(
    @Body() dto: ScanVisitDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    const guard = await this.usersService.findOne(currentUser.userId);
    return this.visitsService.checkOut(dto, guard);
  }

  @Patch(':id/cancel')
  @Roles(Role.RESIDENT)
  async cancel(
    @Param('id') id: string,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    const resident = await this.usersService.findOne(currentUser.userId);
    return this.visitsService.cancel(id, resident);
  }
}
