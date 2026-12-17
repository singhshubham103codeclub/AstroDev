import { Body, Controller, Get, Module, Param, Patch, Query } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@astrodev/types';
import {
  adminPayoutsQuerySchema,
  updatePayoutStatusSchema,
  type AdminPayoutsQueryInput,
  type UpdatePayoutStatusInput,
} from '@astrodev/validations';
import { CurrentUser, JwtUserPayload, Roles } from '../../common/decorators/auth.decorators';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { PayoutsService } from './payouts.service';

@ApiTags('Admin')
@ApiBearerAuth()
@Roles(UserRole.ADMIN)
@Controller('admin/payouts')
export class AdminPayoutsController {
  constructor(private readonly payouts: PayoutsService) {}
  @Get()
  @Throttle({ default: { limit: 120, ttl: 60_000 } })
  list(@Query(new ZodValidationPipe(adminPayoutsQuerySchema)) query: AdminPayoutsQueryInput) {
    return this.payouts.list(query);
  }
  @Patch(':id')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  decide(
    @CurrentUser() user: JwtUserPayload,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updatePayoutStatusSchema)) body: UpdatePayoutStatusInput,
  ) {
    return this.payouts.decide(user.sub, id, body);
  }
}
@Module({
  controllers: [AdminPayoutsController],
  providers: [PayoutsService],
  exports: [PayoutsService],
})
export class PayoutsModule {}
