import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import type {
  AstrologerAvailabilitySlotItem,
  AstrologerAvailabilitySlotsResponse,
} from '@astrodev/types';
import { isValidIsoCalendarDate } from '@astrodev/validations';
import { PrismaService } from '../../database/prisma.service';

export const ASTROLOGER_TIMEZONE = 'Asia/Kolkata';
export const IST_OFFSET_MINUTES = 330;
export const IST_OFFSET_MS = IST_OFFSET_MINUTES * 60_000;
export const MIN_SLOT_MINUTES = 15;
export const MAX_SLOT_MINUTES = 120;

export const DEFAULT_AVAILABILITY_SHIFT = {
  startTimeIst: '09:00',
  endTimeIst: '21:00',
  slotMinutes: 30,
  isActive: true,
} as const;

export interface AvailabilityRuleRecord {
  dayOfWeek: number;
  startTimeIst: string;
  endTimeIst: string;
  slotMinutes: number;
  isActive: boolean;
}

export interface ValidatedShift {
  startTimeIst: string;
  endTimeIst: string;
  startMins: number;
  endMins: number;
  slotMinutes: number;
}

export interface IstDateParts {
  dateStr: string;
  dayOfWeek: number;
  year: number;
  month: number;
  day: number;
  hours: number;
  minutes: number;
  seconds: number;
  ms: number;
  offsetFromMidnightMs: number;
}

type PrismaLike = PrismaService | Prisma.TransactionClient;

@Injectable()
export class AvailabilityService {
  constructor(private readonly prisma: PrismaService) {}

  getTodayIstDateString(now = new Date()): string {
    return this.getIstDateParts(now).dateStr;
  }

  getIstDateParts(utcDate: Date): IstDateParts {
    const shifted = new Date(utcDate.getTime() + IST_OFFSET_MS);
    const year = shifted.getUTCFullYear();
    const month = shifted.getUTCMonth() + 1;
    const day = shifted.getUTCDate();
    const hours = shifted.getUTCHours();
    const minutes = shifted.getUTCMinutes();
    const seconds = shifted.getUTCSeconds();
    const ms = shifted.getUTCMilliseconds();
    const midnightUtcMs = Date.UTC(year, month - 1, day);

    return {
      dateStr: `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
      dayOfWeek: shifted.getUTCDay(),
      year,
      month,
      day,
      hours,
      minutes,
      seconds,
      ms,
      offsetFromMidnightMs: shifted.getTime() - midnightUtcMs,
    };
  }

  getIstDayOfWeek(dateStr: string): number {
    if (!isValidIsoCalendarDate(dateStr)) {
      throw new BadRequestException({
        code: 'INVALID_DATE',
        message: 'Enter a valid YYYY-MM-DD calendar date.',
      });
    }
    const [yearStr, monthStr, dayStr] = dateStr.split('-');
    return new Date(Date.UTC(Number(yearStr), Number(monthStr) - 1, Number(dayStr))).getUTCDay();
  }

  parseTimeMinutes(timeIst: string, allow24HourEnd = false): number {
    const trimmed = timeIst.trim();
    if (allow24HourEnd && trimmed === '24:00') {
      return 24 * 60;
    }
    if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(trimmed)) {
      throw new BadRequestException({
        code: 'INVALID_AVAILABILITY_RULE',
        message: `Invalid 24-hour IST time "${timeIst}". Expected HH:MM.`,
      });
    }
    const [hStr, mStr] = trimmed.split(':');
    return Number(hStr) * 60 + Number(mStr);
  }

  parseIstDateMinutesToUtc(dateStr: string, minutesFromMidnight: number): Date {
    if (!isValidIsoCalendarDate(dateStr)) {
      throw new BadRequestException({
        code: 'INVALID_DATE',
        message: 'Enter a valid YYYY-MM-DD calendar date.',
      });
    }
    const [yearStr, monthStr, dayStr] = dateStr.split('-');
    const istMidnightAsUtcMs = Date.UTC(Number(yearStr), Number(monthStr) - 1, Number(dayStr));
    return new Date(istMidnightAsUtcMs - IST_OFFSET_MS + minutesFromMidnight * 60_000);
  }

  formatIstLabel(utcDate: Date): string {
    return new Intl.DateTimeFormat('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
      timeZone: ASTROLOGER_TIMEZONE,
    }).format(utcDate);
  }

  validateRule(rule: AvailabilityRuleRecord): ValidatedShift {
    if (!Number.isInteger(rule.dayOfWeek) || rule.dayOfWeek < 0 || rule.dayOfWeek > 6) {
      throw new BadRequestException({
        code: 'INVALID_AVAILABILITY_RULE',
        message: 'dayOfWeek must be an integer between 0 and 6.',
      });
    }
    const startMins = this.parseTimeMinutes(rule.startTimeIst, false);
    const endMins = this.parseTimeMinutes(rule.endTimeIst, true);

    if (endMins <= startMins) {
      throw new BadRequestException({
        code: 'INVALID_AVAILABILITY_RULE',
        message: 'Availability endTimeIst must be strictly after startTimeIst.',
      });
    }
    if (
      !Number.isInteger(rule.slotMinutes) ||
      rule.slotMinutes < MIN_SLOT_MINUTES ||
      rule.slotMinutes > MAX_SLOT_MINUTES
    ) {
      throw new BadRequestException({
        code: 'INVALID_AVAILABILITY_RULE',
        message: `slotMinutes must be an integer between ${MIN_SLOT_MINUTES} and ${MAX_SLOT_MINUTES}.`,
      });
    }
    if (rule.isActive && endMins - startMins < rule.slotMinutes) {
      throw new BadRequestException({
        code: 'INVALID_AVAILABILITY_RULE',
        message: 'Active shift duration must be at least as long as slotMinutes.',
      });
    }

    return {
      startTimeIst: rule.startTimeIst,
      endTimeIst: rule.endTimeIst,
      startMins,
      endMins,
      slotMinutes: rule.slotMinutes,
    };
  }

  assertNoRuleOverlapForUpdate(
    existingRules: AvailabilityRuleRecord[],
    candidate: AvailabilityRuleRecord,
  ): void {
    const validatedCandidate = this.validateRule(candidate);
    if (!candidate.isActive) return;

    const sameDayActivePeers = existingRules.filter(
      (r) =>
        r.isActive &&
        r.dayOfWeek === candidate.dayOfWeek &&
        r.startTimeIst !== candidate.startTimeIst,
    );

    for (const peer of sameDayActivePeers) {
      const validatedPeer = this.validateRule(peer);
      if (
        validatedPeer.startMins < validatedCandidate.endMins &&
        validatedPeer.endMins > validatedCandidate.startMins
      ) {
        throw new BadRequestException({
          code: 'OVERLAPPING_AVAILABILITY_RULES',
          message: `Active shift ${candidate.startTimeIst}-${candidate.endTimeIst} IST overlaps existing shift ${peer.startTimeIst}-${peer.endTimeIst} IST.`,
        });
      }
    }
  }

  resolveDayAvailability(
    allRules: AvailabilityRuleRecord[],
    dayOfWeek: number,
  ): { isDayOff: boolean; shifts: ValidatedShift[] } {
    const dayRules = allRules.filter((r) => r.dayOfWeek === dayOfWeek);

    if (dayRules.length > 0) {
      const activeRules = dayRules.filter((r) => r.isActive);
      if (activeRules.length === 0) {
        // Configured day off: do NOT fall back to default working hours.
        return { isDayOff: true, shifts: [] };
      }

      const validated = activeRules
        .map((r) => this.validateRule(r))
        .sort((a, b) => a.startMins - b.startMins);

      for (let i = 1; i < validated.length; i++) {
        const prev = validated[i - 1]!;
        const curr = validated[i]!;
        if (prev.endMins > curr.startMins) {
          throw new BadRequestException({
            code: 'OVERLAPPING_AVAILABILITY_RULES',
            message: `Configured shifts overlap on weekday ${dayOfWeek}: ${prev.startTimeIst}-${prev.endTimeIst} and ${curr.startTimeIst}-${curr.endTimeIst}.`,
          });
        }
      }

      return { isDayOff: false, shifts: validated };
    }

    // Only use default 09:00-21:00 IST hours when no rule row at all exists for this weekday.
    return {
      isDayOff: false,
      shifts: [
        this.validateRule({
          dayOfWeek,
          ...DEFAULT_AVAILABILITY_SHIFT,
        }),
      ],
    };
  }

  async listAvailableSlots(
    astrologerIdOrSlug: string,
    dateStr?: string,
    serviceDurationMinutes?: number,
  ): Promise<AstrologerAvailabilitySlotsResponse> {
    const targetDate = dateStr?.trim() || this.getTodayIstDateString();
    const dayOfWeek = this.getIstDayOfWeek(targetDate);

    if (
      serviceDurationMinutes !== undefined &&
      (!Number.isInteger(serviceDurationMinutes) ||
        serviceDurationMinutes < MIN_SLOT_MINUTES ||
        serviceDurationMinutes > MAX_SLOT_MINUTES)
    ) {
      throw new BadRequestException({
        code: 'INVALID_DURATION',
        message: `Service duration must be between ${MIN_SLOT_MINUTES} and ${MAX_SLOT_MINUTES} minutes.`,
      });
    }

    const astrologer = await this.prisma.astrologer.findFirst({
      where: { OR: [{ id: astrologerIdOrSlug }, { slug: astrologerIdOrSlug }] },
      include: {
        availability: {
          orderBy: [{ dayOfWeek: 'asc' }, { startTimeIst: 'asc' }],
        },
      },
    });
    if (!astrologer) {
      throw new NotFoundException({
        code: 'ASTROLOGER_NOT_FOUND',
        message: 'Astrologer not found',
      });
    }

    const { isDayOff, shifts } = this.resolveDayAvailability(astrologer.availability, dayOfWeek);
    if (isDayOff) {
      return {
        astrologerId: astrologer.id,
        date: targetDate,
        slots: [],
      };
    }

    const istDayStartUtc = this.parseIstDateMinutesToUtc(targetDate, 0);
    const istDayEndUtc = this.parseIstDateMinutesToUtc(targetDate, 24 * 60);

    const reservedSlots = await this.prisma.bookingSlot.findMany({
      where: {
        astrologerId: astrologer.id,
        isReserved: true,
        slotStartUtc: { lt: istDayEndUtc },
        slotEndUtc: { gt: istDayStartUtc },
      },
      select: { slotStartUtc: true, slotEndUtc: true },
    });

    const nowMs = Date.now();
    const slots: AstrologerAvailabilitySlotItem[] = [];

    for (const shift of shifts) {
      const spanMinutes = serviceDurationMinutes ?? shift.slotMinutes;
      let cursorMins = shift.startMins;

      while (cursorMins + spanMinutes <= shift.endMins) {
        const slotStartUtc = this.parseIstDateMinutesToUtc(targetDate, cursorMins);
        const slotEndUtc = new Date(slotStartUtc.getTime() + spanMinutes * 60_000);

        const isFuture = slotStartUtc.getTime() > nowMs;
        const overlapsReserved = reservedSlots.some(
          (reserved) =>
            reserved.slotStartUtc.getTime() < slotEndUtc.getTime() &&
            reserved.slotEndUtc.getTime() > slotStartUtc.getTime(),
        );

        slots.push({
          slotStartIso: slotStartUtc.toISOString(),
          labelIst: this.formatIstLabel(slotStartUtc),
          available: isFuture && !overlapsReserved,
        });

        cursorMins += shift.slotMinutes;
      }
    }

    return {
      astrologerId: astrologer.id,
      date: targetDate,
      slots,
    };
  }

  async assertSlotWithinAvailability(
    db: PrismaLike,
    astrologerId: string,
    slotStart: Date,
    durationMinutes: number,
  ): Promise<void> {
    if (Number.isNaN(slotStart.getTime())) {
      throw new BadRequestException({
        code: 'INVALID_SLOT',
        message: 'Requested consultation timestamp is invalid.',
      });
    }
    if (slotStart.getTime() <= Date.now()) {
      throw new BadRequestException({
        code: 'SLOT_IN_PAST',
        message: 'Consultation slot must be in the future.',
      });
    }
    if (!Number.isInteger(durationMinutes) || durationMinutes < MIN_SLOT_MINUTES) {
      throw new BadRequestException({
        code: 'INVALID_DURATION',
        message: `Consultation duration must be an integer >= ${MIN_SLOT_MINUTES} minutes.`,
      });
    }

    const istParts = this.getIstDateParts(slotStart);
    const slotEndOffsetMs = istParts.offsetFromMidnightMs + durationMinutes * 60_000;
    if (slotEndOffsetMs > 24 * 60 * 60_000) {
      throw new BadRequestException({
        code: 'OUTSIDE_WORKING_HOURS',
        message: 'Consultation slot cannot span across midnight IST.',
      });
    }

    const availabilityDelegate = (db as PrismaService).astrologerAvailability;
    const allRules: AvailabilityRuleRecord[] =
      availabilityDelegate && typeof availabilityDelegate.findMany === 'function'
        ? await availabilityDelegate.findMany({ where: { astrologerId } })
        : [];

    const { isDayOff, shifts } = this.resolveDayAvailability(allRules, istParts.dayOfWeek);
    if (isDayOff) {
      throw new BadRequestException({
        code: 'ASTROLOGER_UNAVAILABLE',
        message: 'Astrologer is unavailable on the selected date.',
      });
    }

    const fitsInShift = shifts.some(
      (shift) =>
        istParts.offsetFromMidnightMs >= shift.startMins * 60_000 &&
        slotEndOffsetMs <= shift.endMins * 60_000,
    );
    if (!fitsInShift) {
      throw new BadRequestException({
        code: 'OUTSIDE_WORKING_HOURS',
        message: 'Selected slot falls outside the astrologer active working hours.',
      });
    }
  }
}
