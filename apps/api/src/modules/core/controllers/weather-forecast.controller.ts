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
  WeatherForecastQuery,
  weatherForecastQuerySchema,
} from '@openathlete/shared';

import { UserTypeGuard } from '../../auth/guards/user-type.guard';
import { WeatherForecastService } from '../services/weather/weather-forecast.service';

@ApiTags('Weather forecast')
@ApiBearerAuth()
@UseGuards(AuthGuard('jwt'), UserTypeGuard)
@Controller('weather-forecast')
export class WeatherForecastController {
  constructor(private readonly service: WeatherForecastService) {}

  @Get()
  @ApiOperation({
    summary: 'The weather of the next hours, for the watch',
    description:
      'Hour by hour for the athlete’s place and those ahead on their route, each at its altitude, with precipitation in steps of 15 minutes and the official warnings at the first place.',
  })
  @ApiResponse({ status: 200, description: 'The forecast and the warnings' })
  @ApiResponse({ status: 503, description: 'Open-Meteo does not answer' })
  forecast(
    @Query(new ZodValidationPipe(weatherForecastQuerySchema))
    { places }: WeatherForecastQuery,
  ) {
    return this.service.forecast(places);
  }
}
