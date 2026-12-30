import { ZodValidationPipe } from 'nestjs-zod';

import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';

import {
  AvalancheBulletinQuery,
  avalancheBulletinQuerySchema,
} from '@openathlete/shared';

import { AuthUser, JwtUser } from '../../auth/decorators/user.decorator';
import { UserTypeGuard } from '../../auth/guards/user-type.guard';
import { AvalancheBulletinService } from '../services/avalanche/avalanche-bulletin.service';

@ApiTags('Avalanche bulletins')
@ApiBearerAuth()
@UseGuards(AuthGuard('jwt'), UserTypeGuard)
@Controller('avalanche-bulletin')
export class AvalancheBulletinController {
  constructor(private readonly service: AvalancheBulletinService) {}

  @Get()
  @ApiOperation({
    summary: 'The avalanche bulletins for the map areas',
    description:
      'The latest bulletins of the warning services for each region the athlete has a map of, with the regions’ borders. Each says how long it is valid; one that is over is only to read up on.',
  })
  @ApiResponse({ status: 200, description: 'Regions and their bulletins' })
  @ApiResponse({ status: 403, description: 'The user is not an athlete' })
  list(
    @JwtUser() user: AuthUser,
    @Query(new ZodValidationPipe(avalancheBulletinQuerySchema))
    query: AvalancheBulletinQuery,
  ) {
    return this.service.list(user, query);
  }
}
