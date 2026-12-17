import {
  BadRequestException,
  Controller,
  Get,
  Module,
  NotFoundException,
  Param,
  Query,
} from '@nestjs/common';
import type { Service } from '@prisma/client';
import { ApiTags } from '@nestjs/swagger';
import { ServiceCategory } from '@astrodev/types';
import { astrologerSlotQuerySchema, type AstrologerSlotQueryInput } from '@astrodev/validations';
import { Public } from '../../common/decorators/auth.decorators';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { PrismaService } from '../../database/prisma.service';
import { RedisService } from '../../database/redis.service';
import { AvailabilityService } from './availability.service';

@ApiTags('Services & Astrologer')
@Controller()
export class ServicesController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly availabilityService: AvailabilityService,
  ) {}

  @Public()
  @Get('services')
  async listServices(@Query('category') category?: string) {
    let parsedCategory: ServiceCategory | undefined;
    if (category) {
      const upper = category.trim().toUpperCase();
      if (!Object.values(ServiceCategory).includes(upper as ServiceCategory)) {
        throw new BadRequestException({
          code: 'INVALID_CATEGORY',
          message: `Invalid service category: ${category}`,
        });
      }
      parsedCategory = upper as ServiceCategory;
    }

    const cacheKey = `services:list:${parsedCategory ?? 'all'}`;
    const cached = await this.redis.getJson<Service[]>(cacheKey);

    const services =
      cached ??
      (await this.prisma.service.findMany({
        where: {
          isActive: true,
          deletedAt: null,
          ...(parsedCategory ? { category: parsedCategory } : {}),
        },
        orderBy: { pricePaise: 'asc' },
      }));

    if (!cached) await this.redis.setJson(cacheKey, services, 120);
    // Catalog metadata may be cached. The primary astrologer always sets consultation prices.
    if (!services.some((row) => row.category === 'CONSULTATION')) return services;
    const primary = await this.prisma.astrologer.findFirst({
      where: { slug: 'acharya-dev-sharma' },
      select: { chatRatePaisePerMin: true, audioRatePaisePerMin: true, videoRatePaisePerMin: true },
    });
    if (!primary) return services;
    const rates: Record<string, number> = {
      'chat-consultation': primary.chatRatePaisePerMin,
      'audio-consultation': primary.audioRatePaisePerMin,
      'video-consultation': primary.videoRatePaisePerMin,
    };
    return services
      .map((row) => {
        const rate = rates[row.slug];
        return row.category === 'CONSULTATION' && typeof rate === 'number'
          ? { ...row, ratePerMinPaise: rate, pricePaise: rate * row.durationMinutes }
          : row;
      })
      .sort((a, b) => a.pricePaise - b.pricePaise);
  }

  @Public()
  @Get('astrologers/primary')
  async getPrimaryAstrologer() {
    const astrologer = await this.prisma.astrologer.findFirst({
      where: { slug: 'acharya-dev-sharma' },
      include: {
        availability: {
          orderBy: [{ dayOfWeek: 'asc' }, { startTimeIst: 'asc' }],
        },
      },
    });
    if (!astrologer) {
      throw new NotFoundException({
        code: 'ASTROLOGER_NOT_FOUND',
        message: 'Primary astrologer not found',
      });
    }
    return astrologer;
  }

  @Public()
  @Get('astrologers/:id/slots')
  async getAvailableSlots(
    @Param('id') astrologerId: string,
    @Query(new ZodValidationPipe(astrologerSlotQuerySchema)) query: AstrologerSlotQueryInput,
  ) {
    return this.availabilityService.listAvailableSlots(astrologerId, query.date);
  }
}

@Module({
  controllers: [ServicesController],
  providers: [AvailabilityService],
  exports: [AvailabilityService],
})
export class ServicesModule {}
