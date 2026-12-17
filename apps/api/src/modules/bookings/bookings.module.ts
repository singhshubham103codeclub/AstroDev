import { Body, Controller, Get, Module, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  bookingFilterSchema,
  type BookingFilterInput,
  cancelBookingSchema,
  createBookingSchema,
  rescheduleBookingSchema,
  type CreateBookingInput,
} from '@astrodev/validations';
import { CurrentUser, JwtUserPayload } from '../../common/decorators/auth.decorators';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { ServicesModule } from '../services/services.module';
import { WalletModule } from '../wallet/wallet.module';
import { BookingsService } from './bookings.service';

@ApiTags('Bookings')
@ApiBearerAuth()
@Controller('bookings')
export class BookingsController {
  constructor(private readonly bookingsService: BookingsService) {}

  @Post()
  create(
    @CurrentUser() user: JwtUserPayload,
    @Body(new ZodValidationPipe(createBookingSchema)) body: CreateBookingInput,
  ) {
    return this.bookingsService.createBooking(user.sub, body);
  }

  @Get()
  list(
    @CurrentUser() user: JwtUserPayload,
    @Query(new ZodValidationPipe(bookingFilterSchema)) query: BookingFilterInput,
  ) {
    return this.bookingsService.listUserBookings(user.sub, query.page, query.limit, query.reviewEligible);
  }

  @Get(':id')
  get(@CurrentUser() user: JwtUserPayload, @Param('id') id: string) {
    return this.bookingsService.getBooking(user.sub, id);
  }

  @Patch(':id/reschedule')
  reschedule(
    @CurrentUser() user: JwtUserPayload,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(rescheduleBookingSchema))
    body: { newSlotStartIso: string; reason?: string },
  ) {
    return this.bookingsService.rescheduleBooking(user.sub, id, body.newSlotStartIso, body.reason);
  }

  @Patch(':id/cancel')
  cancel(
    @CurrentUser() user: JwtUserPayload,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(cancelBookingSchema)) body: { reason: string },
  ) {
    return this.bookingsService.cancelBooking(user.sub, id, body.reason);
  }
}

@Module({
  imports: [WalletModule, ServicesModule],
  controllers: [BookingsController],
  providers: [BookingsService],
  exports: [BookingsService],
})
export class BookingsModule {}
