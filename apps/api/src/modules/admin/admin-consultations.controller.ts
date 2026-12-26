import { Body, Controller, Get, Param, Patch, Post, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { UserRole } from '@astrodev/types';
import {
  adminConsultationsQuerySchema,
  forceEndConsultationSchema,
  moderateConsultationSchema,
  resourceIdSchema,
  type AdminConsultationsQueryInput,
  type ForceEndConsultationInput,
  type ModerateConsultationInput,
} from '@astrodev/validations';
import { CurrentUser, JwtUserPayload, Roles } from '../../common/decorators/auth.decorators';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { ConsultationGovernanceService } from './consultation-governance.service';

@ApiTags('Admin')
@ApiBearerAuth()
@Roles(UserRole.ADMIN)
@Controller('admin/consultations')
export class AdminConsultationsController {
  constructor(private readonly consultations: ConsultationGovernanceService) {}

  @Get()
  @Throttle({ default: { limit: 120, ttl: 60_000 } })
  listConsultations(
    @Query(new ZodValidationPipe(adminConsultationsQuerySchema))
    query: AdminConsultationsQueryInput,
  ) {
    return this.consultations.listConsultations(query);
  }

  @Patch(':id/moderation')
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  moderateConsultation(
    @CurrentUser() admin: JwtUserPayload,
    @Param('id', new ZodValidationPipe(resourceIdSchema)) id: string,
    @Body(new ZodValidationPipe(moderateConsultationSchema)) body: ModerateConsultationInput,
    @Req() req: { ip?: string },
  ) {
    return this.consultations.moderateConsultation(admin.sub, id, body, req?.ip ?? null);
  }

  @Post(':id/force-end')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  forceEndConsultation(
    @CurrentUser() admin: JwtUserPayload,
    @Param('id', new ZodValidationPipe(resourceIdSchema)) id: string,
    @Body(new ZodValidationPipe(forceEndConsultationSchema)) body: ForceEndConsultationInput,
    @Req() req: { ip?: string },
  ) {
    return this.consultations.forceEndConsultation(admin.sub, id, body, req?.ip ?? null);
  }
}
