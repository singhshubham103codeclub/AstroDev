import { BadRequestException, Controller, Get, Module, NotFoundException, Param, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ServiceCategory } from '@astrodev/types';
import { Public } from '../../common/decorators/auth.decorators';
import { PrismaService } from '../../database/prisma.service';
import { RedisService } from '../../database/redis.service';

@ApiTags('Services & Astrologer')
@Controller()
export class ServicesController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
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
    const cached = await this.redis.getJson(cacheKey);
    if (cached) return cached;

    const services = await this.prisma.service.findMany({
      where: {
        isActive: true,
        deletedAt: null,
        ...(parsedCategory ? { category: parsedCategory } : {}),
      },
      orderBy: { pricePaise: 'asc' },
    });

    await this.redis.setJson(cacheKey, services, 120);
    return services;
  }

  @Public()
  @Get('astrologers/primary')
  async getPrimaryAstrologer() {
    const astrologer = await this.prisma.astrologer.findFirst({
      where: { slug: 'acharya-dev-sharma' },
      include: { availability: { where: { isActive: true }, orderBy: { dayOfWeek: 'asc' } } },
    });
    if (!astrologer) {
      throw new NotFoundException({ code: 'ASTROLOGER_NOT_FOUND', message: 'Primary astrologer not found' });
    }
    return astrologer;
  }

  @Public()
  @Get('astrologers/:id/slots')
  async getAvailableSlots(
    @Param('id') astrologerId: string,
    @Query('date') dateStr?: string,
  ) {
    const targetDate = dateStr && /^\d{4}-\d{2}-\d{2}$/.test(dateStr)
      ? dateStr
      : new Date().toISOString().slice(0, 10);

    const astrologer = await this.prisma.astrologer.findFirst({
      where: { OR: [{ id: astrologerId }, { slug: astrologerId }] },
      include: { availability: { where: { isActive: true } } },
    });
    if (!astrologer) {
      throw new NotFoundException({ code: 'ASTROLOGER_NOT_FOUND', message: 'Astrologer not found' });
    }

    const dayStartUtc = new Date(`${targetDate}T00:00:00.000Z`);
    const dayOfWeek = dayStartUtc.getUTCDay();
    const rules = astrologer.availability.filter((a) => a.dayOfWeek === dayOfWeek);

    const reservedSlots = await this.prisma.bookingSlot.findMany({
      where: {
        astrologerId: astrologer.id,
        isReserved: true,
        slotStartUtc: {
          gte: new Date(dayStartUtc.getTime() - 6 * 3600000),
          lte: new Date(dayStartUtc.getTime() + 30 * 3600000),
        },
      },
      select: { slotStartUtc: true },
    });
    const reservedSet = new Set(reservedSlots.map((s) => s.slotStartUtc.toISOString()));

    const slots: Array<{ slotStartIso: string; labelIst: string; available: boolean }> = [];
    const activeRule = rules[0] ?? { startTimeIst: '09:00', endTimeIst: '21:00', slotMinutes: 30 };

    const [startH, startM] = activeRule.startTimeIst.split(':').map(Number);
    const [endH, endM] = activeRule.endTimeIst.split(':').map(Number);
    let cursorMins = (startH ?? 9) * 60 + (startM ?? 0);
    const endMins = (endH ?? 21) * 60 + (endM ?? 0);

    while (cursorMins + activeRule.slotMinutes <= endMins) {
      const hh = Math.floor(cursorMins / 60);
      const mm = cursorMins % 60;
      const istIso = `${targetDate}T${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:00+05:30`;
      const utcDate = new Date(istIso);
      const iso = utcDate.toISOString();
      const isFuture = utcDate.getTime() > Date.now() - 60000;
      slots.push({
        slotStartIso: iso,
        labelIst: new Intl.DateTimeFormat('en-IN', {
          hour: '2-digit',
          minute: '2-digit',
          hour12: true,
          timeZone: 'Asia/Kolkata',
        }).format(utcDate),
        available: isFuture && !reservedSet.has(iso),
      });
      cursorMins += activeRule.slotMinutes;
    }

    return {
      astrologerId: astrologer.id,
      date: targetDate,
      slots,
    };
  }
}

@Module({
  controllers: [ServicesController],
})
export class ServicesModule {}
