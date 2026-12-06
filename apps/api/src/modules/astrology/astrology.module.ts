import { Body, Controller, Get, Module, Param, Post, Query, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import {
  birthDetailsSchema,
  kundliMatchingSchema,
  loveCalculatorSchema,
  poojaOrderSchema,
  tarotOrderSchema,
  type BirthDetailsInput,
  type KundliMatchingInput,
  type LoveCalculatorInput,
  type PoojaOrderInput,
  type TarotOrderInput,
} from '@astrodev/validations';
import { CurrentUser, JwtUserPayload, Public } from '../../common/decorators/auth.decorators';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { WalletModule } from '../wallet/wallet.module';
import { AstrologyService } from './astrology.service';

@ApiTags('Astrology')
@Controller('astrology')
export class AstrologyController {
  constructor(private readonly astrologyService: AstrologyService) {}

  @Public()
  @Post('kundli')
  generateKundli(
    @Body(new ZodValidationPipe(birthDetailsSchema)) body: BirthDetailsInput,
  ) {
    return this.astrologyService.generateKundli(body);
  }

  @Post('kundli/saved')
  @ApiBearerAuth()
  generateSavedKundli(
    @CurrentUser() user: JwtUserPayload,
    @Body(new ZodValidationPipe(birthDetailsSchema)) body: BirthDetailsInput,
  ) {
    return this.astrologyService.generateKundli(body, user.sub);
  }

  @Public()
  @Get('kundli/:id/pdf')
  async downloadPdf(@Param('id') id: string, @Res() res: Response) {
    const buffer = await this.astrologyService.buildKundliPdfBuffer(id);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="astrodev-kundli-${id}.pdf"`);
    res.send(buffer);
  }

  @Public()
  @Post('kundli-matching')
  matchKundli(@Body(new ZodValidationPipe(kundliMatchingSchema)) body: KundliMatchingInput) {
    return this.astrologyService.matchKundli(body);
  }

  @Public()
  @Get('panchang')
  getPanchang(@Query('date') date?: string, @Query('location') location?: string) {
    return this.astrologyService.getPanchang(date, location);
  }

  @Public()
  @Get('horoscope')
  getHoroscope(@Query('sign') sign?: string, @Query('period') period?: string) {
    return this.astrologyService.getHoroscope(sign, period);
  }

  @Public()
  @Post('love-compatibility')
  loveCompatibility(
    @Body(new ZodValidationPipe(loveCalculatorSchema)) body: LoveCalculatorInput,
  ) {
    return this.astrologyService.loveCompatibility(body);
  }

  @Public()
  @Post('calculators/:slug')
  calculator(
    @Param('slug') slug: string,
    @Body(new ZodValidationPipe(birthDetailsSchema)) body: BirthDetailsInput,
  ) {
    return this.astrologyService.runCalculator(slug, body);
  }

  @Post('tarot')
  @ApiBearerAuth()
  createTarot(
    @CurrentUser() user: JwtUserPayload,
    @Body(new ZodValidationPipe(tarotOrderSchema)) body: TarotOrderInput,
  ) {
    return this.astrologyService.createTarotReading(user.sub, body);
  }

  @Post('pooja')
  @ApiBearerAuth()
  createPooja(
    @CurrentUser() user: JwtUserPayload,
    @Body(new ZodValidationPipe(poojaOrderSchema)) body: PoojaOrderInput,
  ) {
    return this.astrologyService.createPoojaOrder(user.sub, body);
  }
}

@Module({
  imports: [WalletModule],
  controllers: [AstrologyController],
  providers: [AstrologyService],
  exports: [AstrologyService],
})
export class AstrologyModule {}
