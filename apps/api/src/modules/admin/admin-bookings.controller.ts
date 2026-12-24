import { Body, Controller, Get, Param, Patch, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { UserRole } from '@astrodev/types';
import {
  adminBookingStatusSchema,
  adminBookingsQuerySchema,
  bookingIdentifierSchema,
  type AdminBookingStatusInput,
  type AdminBookingsQueryInput,
} from '@astrodev/validations';
import { CurrentUser, JwtUserPayload, Roles } from '../../common/decorators/auth.decorators';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { BookingGovernanceService } from './booking-governance.service';

@ApiTags('Admin')
@ApiBearerAuth()
@Roles(UserRole.ADMIN)
@Controller('admin/bookings')
export class AdminBookingsController {
  constructor(private readonly bookingGovernance: BookingGovernanceService) {}

  @Get()
  @Throttle({ default: { limit: 120, ttl: 60_000 } })
  listBookings(
    @Query(new ZodValidationPipe(adminBookingsQuerySchema)) query: AdminBookingsQueryInput,
  ) {
    return this.bookingGovernance.listBookings(query);
  }

  @Patch(':id/status')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  updateStatus(
    @CurrentUser() admin: JwtUserPayload,
    @Param('id', new ZodValidationPipe(bookingIdentifierSchema)) id: string,
    @Body(new ZodValidationPipe(adminBookingStatusSchema)) body: AdminBookingStatusInput,
    @Req() req: { ip?: string },
  ) {
    return this.bookingGovernance.updateStatus(admin.sub, id, body, req?.ip ?? null);
  }
}
