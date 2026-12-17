import { Body, Controller, Get, Module, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { UserRole } from '@astrodev/types';
import {
  createReviewSchema,
  publicReviewsQuerySchema,
  type CreateReviewInput,
  type PublicReviewsQueryInput,
} from '@astrodev/validations';
import {
  CurrentUser,
  JwtUserPayload,
  Public,
  Roles,
} from '../../common/decorators/auth.decorators';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { ReviewsService } from './reviews.service';

@ApiTags('Reviews')
@Controller('reviews')
export class ReviewsController {
  constructor(private readonly reviews: ReviewsService) {}

  @Public()
  @Get()
  listReviews(
    @Query(new ZodValidationPipe(publicReviewsQuerySchema)) query: PublicReviewsQueryInput,
  ) {
    return this.reviews.listPublic(query);
  }

  @Post()
  @ApiBearerAuth()
  @Roles(UserRole.CUSTOMER)
  @Throttle({ default: { limit: 5, ttl: 600_000 } })
  createReview(
    @CurrentUser() user: JwtUserPayload,
    @Body(new ZodValidationPipe(createReviewSchema)) body: CreateReviewInput,
  ) {
    return this.reviews.create(user.sub, body);
  }
}

@Module({
  controllers: [ReviewsController],
  providers: [ReviewsService],
  exports: [ReviewsService],
})
export class ReviewsModule {}
