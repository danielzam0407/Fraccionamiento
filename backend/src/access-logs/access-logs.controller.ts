import { Controller, Get, Param, Query, UseGuards } from '@nestjs/common';
import { AccessLogsService } from './access-logs.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { Role } from '../common/enums/role.enum';

@Controller('access-logs')
@UseGuards(JwtAuthGuard, RolesGuard)
export class AccessLogsController {
  constructor(private readonly accessLogsService: AccessLogsService) {}

  @Get('house/:houseId')
  @Roles(Role.ADMIN, Role.RESIDENT, Role.GUARD)
  findByHouse(@Param('houseId') houseId: string) {
    return this.accessLogsService.findByHouse(houseId);
  }

  @Get()
  @Roles(Role.ADMIN, Role.GUARD)
  findRecent(@Query('limit') limit?: string) {
    return this.accessLogsService.findRecent(limit ? Number(limit) : undefined);
  }
}
