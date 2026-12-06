import { Body, Controller, Delete, Get, Module, Param, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  birthDetailsSchema,
  updateProfileSchema,
  type BirthDetailsInput,
  type UpdateProfileInput,
} from '@astrodev/validations';
import { CurrentUser, JwtUserPayload } from '../../common/decorators/auth.decorators';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { PrismaService } from '../../database/prisma.service';

@ApiTags('Users')
@ApiBearerAuth()
@Controller('users/me')
export class UsersController {
  constructor(private readonly prisma: PrismaService) {}

  @Patch()
  async updateProfile(
    @CurrentUser() user: JwtUserPayload,
    @Body(new ZodValidationPipe(updateProfileSchema)) body: UpdateProfileInput,
  ) {
    return this.prisma.user.update({
      where: { id: user.sub },
      data: {
        ...(body.fullName ? { fullName: body.fullName.trim() } : {}),
        ...(body.preferredLanguage ? { preferredLanguage: body.preferredLanguage } : {}),
      },
      select: {
        id: true,
        fullName: true,
        email: true,
        phone: true,
        preferredLanguage: true,
      },
    });
  }

  @Get('birth-profiles')
  listBirthProfiles(@CurrentUser() user: JwtUserPayload) {
    return this.prisma.birthProfile.findMany({
      where: { userId: user.sub, deletedAt: null },
      orderBy: { createdAt: 'desc' },
    });
  }

  @Post('birth-profiles')
  createBirthProfile(
    @CurrentUser() user: JwtUserPayload,
    @Body(new ZodValidationPipe(birthDetailsSchema)) body: BirthDetailsInput,
  ) {
    return this.prisma.birthProfile.create({
      data: {
        userId: user.sub,
        ...body,
      },
    });
  }

  @Delete('birth-profiles/:id')
  async deleteBirthProfile(@CurrentUser() user: JwtUserPayload, @Param('id') id: string) {
    await this.prisma.birthProfile.updateMany({
      where: { id, userId: user.sub, deletedAt: null },
      data: { deletedAt: new Date() },
    });
    return { deleted: true, id };
  }

  @Get('notifications')
  listNotifications(@CurrentUser() user: JwtUserPayload) {
    return this.prisma.notification.findMany({
      where: { userId: user.sub },
      orderBy: { createdAt: 'desc' },
      take: 30,
    });
  }

  @Patch('notifications/:id/read')
  async markRead(@CurrentUser() user: JwtUserPayload, @Param('id') id: string) {
    await this.prisma.notification.updateMany({
      where: { id, userId: user.sub },
      data: { readAt: new Date() },
    });
    return { read: true, id };
  }

  @Get('kundli-reports')
  listKundliReports(@CurrentUser() user: JwtUserPayload) {
    return this.prisma.kundliReport.findMany({
      where: { userId: user.sub },
      orderBy: { createdAt: 'desc' },
      take: 20,
    });
  }
}

@Module({
  controllers: [UsersController],
})
export class UsersModule {}
