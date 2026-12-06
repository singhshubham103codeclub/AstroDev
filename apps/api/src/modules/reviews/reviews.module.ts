import { Body, Controller, Get, Module, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { normalizePagination } from '@astrodev/utils';
import { createReviewSchema, type CreateReviewInput } from '@astrodev/validations';
import { CurrentUser, JwtUserPayload, Public } from '../../common/decorators/auth.decorators';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { PrismaService } from '../../database/prisma.service';

@ApiTags('Reviews')
@Controller('reviews')
export class ReviewsController {
  constructor(private readonly prisma: PrismaService) {}

  @Public()
  @Get()
  async listReviews(@Query('page') page?: string, @Query('limit') limit?: string) {
    const pg = normalizePagination(page ? Number(page) : 1, limit ? Number(limit) : 12);
    const [items, total] = await Promise.all([
      this.prisma.review.findMany({
        where: { isPublished: true },
        include: { user: { select: { fullName: true } } },
        orderBy: { createdAt: 'desc' },
        skip: pg.skip,
        take: pg.limit,
      }),
      this.prisma.review.count({ where: { isPublished: true } }),
    ]);

    return {
      items,
      meta: {
        page: pg.page,
        limit: pg.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / pg.limit)),
      },
    };
  }

  @Post()
  @ApiBearerAuth()
  createReview(
    @CurrentUser() user: JwtUserPayload,
    @Body(new ZodValidationPipe(createReviewSchema)) body: CreateReviewInput,
  ) {
    return this.prisma.review.create({
      data: {
        userId: user.sub,
        bookingId: body.bookingId,
        rating: body.rating,
        topic: body.topic,
        comment: body.comment,
        isVerified: true,
        isPublished: true,
      },
    });
  }
}

@Module({
  controllers: [ReviewsController],
})
export class ReviewsModule {}
