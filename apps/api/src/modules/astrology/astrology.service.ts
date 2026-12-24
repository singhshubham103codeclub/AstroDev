import { requireOpenPlatform } from '../platform/policy';
import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import PDFDocument from 'pdfkit';
import * as crypto from 'crypto';
import {
  ZODIAC_SIGNS,
  calculateDailyPanchang,
  calculateJanamKundli,
  calculateKundliMatching,
  calculateLoveCompatibility,
} from '@astrodev/utils';
import {
  birthDetailsSchema,
  kundliCalculationResultSchema,
  type BirthDetailsInput,
  type KundliMatchingInput,
  type LoveCalculatorInput,
  type PoojaOrderInput,
  type TarotOrderInput,
} from '@astrodev/validations';
import { WalletTransactionType } from '@astrodev/types';
import { PrismaService } from '../../database/prisma.service';
import { RedisService } from '../../database/redis.service';
import { WalletService } from '../wallet/wallet.service';

const TAROT_DECK = [
  { name: 'The Sun (Surya)', arcana: 'Major', upright: 'Vitality, radiant clarity, and leadership success.' },
  { name: 'The Star (Nakshatra)', arcana: 'Major', upright: 'Spiritual renewal, hope, and karmic protection.' },
  { name: 'The Empress (Shukra)', arcana: 'Major', upright: 'Abundance, creative harmony, and nurturing love.' },
  { name: 'The Hermit (Shani)', arcana: 'Major', upright: 'Inner wisdom, patient reflection, and steady truth.' },
  { name: 'Wheel of Fortune (Kala)', arcana: 'Major', upright: 'Favorable turning point in your Dasha cycle.' },
  { name: 'Ace of Wands', arcana: 'Minor', upright: 'New entrepreneurial spark and bold initiative.' },
  { name: 'Two of Cups', arcana: 'Minor', upright: 'Balanced emotional partnership and mutual respect.' },
  { name: 'Ten of Pentacles', arcana: 'Minor', upright: 'Family stability and long-term prosperity.' },
];

@Injectable()
export class AstrologyService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly walletService: WalletService,
  ) {}

  async generateKundli(input: BirthDetailsInput, userId?: string) {
    const calc = calculateJanamKundli({
      birthDate: input.birthDate,
      birthTime: input.birthTime,
      latitude: input.latitude,
      longitude: input.longitude,
      timezoneOffsetMinutes: input.timezoneOffsetMinutes,
    });

    const report = await this.prisma.kundliReport.create({
      data: {
        userId: userId ?? null,
        subjectName: input.fullName,
        birthSnapshot: input as Prisma.InputJsonValue,
        calculationJson: calc as unknown as Prisma.InputJsonValue,
      },
    });

    return {
      reportId: report.id,
      subject: input,
      calculation: calc,
    };
  }

  async buildKundliPdfBuffer(reportId: string): Promise<Buffer> {
    const report = await this.prisma.kundliReport.findUnique({ where: { id: reportId } });
    if (!report) {
      throw new NotFoundException({ code: 'KUNDLI_NOT_FOUND', message: 'Kundli report not found' });
    }

    const calc = kundliCalculationResultSchema.parse(report.calculationJson);
    const birth = birthDetailsSchema.parse(report.birthSnapshot);

    return new Promise((resolve, reject) => {
      const doc = new PDFDocument({ margin: 48 });
      const chunks: Buffer[] = [];
      doc.on('data', (c: Buffer) => chunks.push(c));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      doc.fontSize(22).text('AstroDev Vedic Sanctuary — Janam Kundli Dossier', { align: 'center' });
      doc.moveDown(0.5);
      doc.fontSize(11).text(`Prepared for: ${report.subjectName}`);
      doc.text(`Birth Details: ${birth.birthDate} at ${birth.birthTime} • ${birth.birthPlace}`);
      doc.text(`Ayanamsa: ${calc.ayanamsaName} (${calc.ayanamsaDegrees}°)`);
      doc.moveDown();

      doc.fontSize(14).text('Key Natal Coordinates');
      doc.fontSize(11).text(`Ascendant (Lagna): ${calc.ascendant.sign} (${calc.ascendant.degreeInSign}°)`);
      doc.text(`Moon Sign (Rashi): ${calc.moonSign}`);
      doc.text(`Sun Sign: ${calc.sunSign}`);
      doc.text(`Birth Nakshatra: ${calc.nakshatra} (Pada ${calc.nakshatraPada})`);
      doc.moveDown();

      doc.fontSize(14).text('Planetary Positions (Sidereal Nirayana)');
      calc.planets.forEach((p) => {
        doc.fontSize(10).text(
          `${p.planet.padEnd(10)} | ${p.sign.padEnd(22)} | ${String(p.degreeInSign).padStart(5)}° | H${p.house} | ${p.nakshatra} P${p.pada}${p.isRetrograde ? ' (R)' : ''}`,
        );
      });
      doc.moveDown();

      doc.fontSize(14).text('Dosha Screening');
      doc.fontSize(10).text(`Manglik: ${calc.doshas.manglik.severity} — ${calc.doshas.manglik.reason}`);
      doc.text(`Kaal Sarp: ${calc.doshas.kaalSarp.present ? 'Present' : 'Not Present'} — ${calc.doshas.kaalSarp.reason}`);
      doc.text(`Sade Sati: ${calc.doshas.sadeSati.active ? calc.doshas.sadeSati.phase : 'Not Active'}`);
      doc.moveDown();
      doc.fontSize(9).text(calc.methodologyNote);
      doc.end();
    });
  }

  matchKundli(input: KundliMatchingInput) {
    return calculateKundliMatching(
      {
        birthDate: input.boy.birthDate,
        birthTime: input.boy.birthTime,
        latitude: input.boy.latitude,
        longitude: input.boy.longitude,
        timezoneOffsetMinutes: input.boy.timezoneOffsetMinutes,
      },
      {
        birthDate: input.girl.birthDate,
        birthTime: input.girl.birthTime,
        latitude: input.girl.latitude,
        longitude: input.girl.longitude,
        timezoneOffsetMinutes: input.girl.timezoneOffsetMinutes,
      },
    );
  }

  async getPanchang(dateStr?: string, location?: string) {
    const date = dateStr && /^\d{4}-\d{2}-\d{2}$/.test(dateStr)
      ? dateStr
      : new Date().toISOString().slice(0, 10);
    const cacheKey = `panchang:${date}:${location ?? 'varanasi'}`;
    const cached = await this.redis.getJson(cacheKey);
    if (cached) return cached;

    const result = calculateDailyPanchang(date, location || 'Varanasi, India');
    await this.redis.setJson(cacheKey, result, 3600);
    return result;
  }

  async getHoroscope(sign = 'Libra', period = 'DAILY') {
    const validDate = new Date().toISOString().slice(0, 10);
    const normalizedSign =
      ZODIAC_SIGNS.find((s) => s.toLowerCase().includes(sign.toLowerCase())) ?? 'Libra (Tula)';

    const existing = await this.prisma.horoscope.findUnique({
      where: {
        sign_periodType_validDate: {
          sign: normalizedSign,
          periodType: period.toUpperCase(),
          validDate,
        },
      },
    });
    if (existing) return existing;

    // Deterministic daily transit guidance anchored to current ephemeris date
    const panchang = calculateDailyPanchang(validDate);
    return {
      sign: normalizedSign,
      periodType: period.toUpperCase(),
      validDate,
      prediction: `With today's Moon transiting ${panchang.nakshatra.name} Nakshatra during ${panchang.tithi.paksha} ${panchang.tithi.name}, ${normalizedSign} natives benefit from calm communication, measured financial decisions before ${panchang.rahuKaal.start}, and focused evening reflection.`,
      loveScore: 84,
      careerScore: 88,
      healthScore: 86,
      luckyColor: 'Warm Saffron Gold',
      luckyNumber: 6,
      transitContext: panchang.nakshatra,
    };
  }

  loveCompatibility(input: LoveCalculatorInput) {
    return calculateLoveCompatibility(
      input.personOneName,
      input.personOneBirthDate,
      input.personTwoName,
      input.personTwoBirthDate,
    );
  }

  runCalculator(slug: string, input: BirthDetailsInput) {
    const kundli = calculateJanamKundli({
      birthDate: input.birthDate,
      birthTime: input.birthTime,
      latitude: input.latitude,
      longitude: input.longitude,
      timezoneOffsetMinutes: input.timezoneOffsetMinutes,
    });
    const digits = input.birthDate.replace(/\D/g, '').split('').map(Number);
    const lifePath = ((digits.reduce((a, b) => a + b, 0) - 1) % 9) + 1;

    return {
      calculator: slug,
      subjectName: input.fullName,
      rashi: kundli.moonSign,
      lagna: kundli.ascendant.sign,
      nakshatra: `${kundli.nakshatra} (Pada ${kundli.nakshatraPada})`,
      manglik: kundli.doshas.manglik,
      kaalSarp: kundli.doshas.kaalSarp,
      sadeSati: kundli.doshas.sadeSati,
      mulank: ((Number(input.birthDate.slice(8, 10)) - 1) % 9) + 1,
      bhagyank: lifePath,
      recommendedRudraksha: lifePath <= 3 ? '5 Mukhi Rudraksha' : lifePath <= 6 ? '6 Mukhi Rudraksha' : '7 Mukhi Rudraksha',
      methodologyNote: kundli.methodologyNote,
    };
  }

  async createTarotReading(userId: string, input: TarotOrderInput) {
    const count = input.spreadType === 'CELTIC_CROSS' ? 5 : 3;
    const picked = [...TAROT_DECK]
      .sort((a, b) => (a.name.length + input.question.length) % 7 - (b.name.length % 5))
      .slice(0, count)
      .map((card, idx) => ({
        position: idx === 0 ? 'Past / Root' : idx === 1 ? 'Present Energy' : `Guidance ${idx + 1}`,
        ...card,
      }));

    return this.prisma.tarotOrder.create({
      data: {
        userId,
        spreadType: input.spreadType,
        question: input.question,
        cardsJson: picked as Prisma.InputJsonValue,
        amountPaise: 0,
        status: 'COMPLETED',
      },
    });
  }

  async createPoojaOrder(userId: string, input: PoojaOrderInput) {
    const assertMatchesOrder = (
      existing: {
        userId: string;
        serviceId: string;
        sankalpName: string;
        preferredDate: string;
        amountPaise: number;
        gotra?: string | null;
        specialIntention?: string | null;
        deliveryAddress?: string | null;
      },
      expectedService?: { id: string; pricePaise: number },
    ) => {
      if (
        existing.userId !== userId ||
        existing.sankalpName !== input.sankalpName ||
        existing.preferredDate !== input.preferredDate ||
        (expectedService && existing.serviceId !== expectedService.id) ||
        (expectedService && existing.amountPaise !== expectedService.pricePaise) ||
        (existing.gotra ?? null) !== (input.gotra ?? null) ||
        (existing.specialIntention ?? null) !== (input.specialIntention ?? null) ||
        (existing.deliveryAddress ?? null) !== (input.deliveryAddress ?? null)
      ) {
        throw new ConflictException({
          code: 'IDEMPOTENCY_KEY_CONFLICT',
          message: 'Idempotency key already used for a different Pooja order.',
        });
      }
    };

    const existingPre = await this.prisma.poojaOrder.findUnique({
      where: { idempotencyKey: input.idempotencyKey },
      include: { service: true },
    });
    if (existingPre) {
      const matchRequestedService =
        existingPre.serviceId === input.serviceId ||
        existingPre.service?.slug === input.serviceId;
      if (!matchRequestedService) {
        throw new ConflictException({
          code: 'IDEMPOTENCY_KEY_CONFLICT',
          message: 'Idempotency key already used for a different Pooja order.',
        });
      }
      assertMatchesOrder(existingPre);
      return existingPre;
    }

    try {
      return await this.prisma.$transaction(async (tx) => {
        const existingInTx = await tx.poojaOrder.findUnique({
          where: { idempotencyKey: input.idempotencyKey },
          include: { service: true },
        });
        if (existingInTx) {
          const matchRequestedService =
            existingInTx.serviceId === input.serviceId ||
            existingInTx.service?.slug === input.serviceId;
          if (!matchRequestedService) {
            throw new ConflictException({
              code: 'IDEMPOTENCY_KEY_CONFLICT',
              message: 'Idempotency key already used for a different Pooja order.',
            });
          }
          assertMatchesOrder(existingInTx);
          return existingInTx;
        }

        // Lock the service row under FOR SHARE so concurrent admin disable/reprice cannot race the order.
        if (typeof tx.$executeRaw === 'function') {
          await tx.$executeRaw`SELECT id FROM services WHERE id = ${input.serviceId} OR slug = ${input.serviceId} FOR SHARE`;
        }
        const service = await tx.service.findFirst({
          where: {
            OR: [{ id: input.serviceId }, { slug: input.serviceId }],
            category: 'POOJA',
            isActive: true,
            deletedAt: null,
          },
        });
        if (!service) {
          throw new NotFoundException({
            code: 'POOJA_NOT_FOUND',
            message: 'Selected Vedic Pooja not found',
          });
        }

        await requireOpenPlatform(tx, true);
        const order = await tx.poojaOrder.create({
          data: {
            userId,
            serviceId: service.id,
            sankalpName: input.sankalpName,
            gotra: input.gotra,
            preferredDate: input.preferredDate,
            specialIntention: input.specialIntention,
            deliveryAddress: input.deliveryAddress,
            amountPaise: service.pricePaise,
            status: 'CONFIRMED',
            idempotencyKey: input.idempotencyKey,
          },
          include: { service: true },
        });

        await this.walletService.debitWalletInTx(
          tx,
          userId,
          service.pricePaise,
          WalletTransactionType.POOJA_DEBIT,
          'POOJA_ORDER',
          order.id,
          `Vedic Anushthan: ${service.name}`,
          `pooja_${order.id}`,
        );

        return order;
      });
    } catch (err) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? (err as { code?: unknown }).code
          : undefined;
      if (code === 'P2002') {
        const concurrent = await this.prisma.poojaOrder.findUnique({
          where: { idempotencyKey: input.idempotencyKey },
          include: { service: true },
        });
        if (concurrent) {
          const matchRequestedService =
            concurrent.serviceId === input.serviceId ||
            concurrent.service?.slug === input.serviceId;
          if (!matchRequestedService) {
            throw new ConflictException({
              code: 'IDEMPOTENCY_KEY_CONFLICT',
              message: 'Idempotency key already used for a different Pooja order.',
            });
          }
          assertMatchesOrder(concurrent);
          return concurrent;
        }
      }
      throw err;
    }
  }
}
