import { Controller, Get, Module } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Public } from '../../common/decorators/auth.decorators';
import { PrismaService } from '../../database/prisma.service';
import { RedisService } from '../../database/redis.service';

@ApiTags('Health')
@Controller('health')
export class HealthController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  @Public()
  @Get()
  async check() {
    const [database, redis] = await Promise.all([
      this.prisma.checkHealth(),
      this.redis.checkHealth(),
    ]);

    const status = database.status === 'up' && redis.status === 'up' ? 'ok' : 'degraded';
    return {
      status,
      service: 'astrodev-api',
      uptimeSeconds: Math.floor(process.uptime()),
      dependencies: {
        database,
        redis,
      },
    };
  }
}

@Module({
  controllers: [HealthController],
})
export class HealthModule {}
