import { Body, Controller, Get, Param, Patch, Query } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@astrodev/types';
import {
  adminReviewsQuerySchema,
  moderateReviewSchema,
  type AdminReviewsQueryInput,
  type ModerateReviewInput,
} from '@astrodev/validations';
import { CurrentUser, JwtUserPayload, Roles } from '../../common/decorators/auth.decorators';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { ReviewsService } from '../reviews/reviews.service';

@ApiTags('Admin')
@ApiBearerAuth()
@Roles(UserRole.ADMIN)
@Controller('admin/reviews')
export class AdminReviewsController {
  constructor(private readonly reviews: ReviewsService) {}

  @Get()
  list(@Query(new ZodValidationPipe(adminReviewsQuerySchema)) query: AdminReviewsQueryInput) {
    return this.reviews.listAdmin(query);
  }

  @Patch(':id/moderation')
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  moderate(
    @CurrentUser() admin: JwtUserPayload,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(moderateReviewSchema)) body: ModerateReviewInput,
  ) {
    return this.reviews.moderate(admin.sub, id, body);
  }
}
