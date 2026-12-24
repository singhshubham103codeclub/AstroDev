import { Body, Controller, Param, Patch, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { UserRole, type AdminAstrologerUpdateRequest } from '@astrodev/types';
import { adminUpdateAstrologerSchema, resourceIdSchema } from '@astrodev/validations';
import { CurrentUser, JwtUserPayload, Roles } from '../../common/decorators/auth.decorators';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { AstrologerGovernanceService } from './astrologer-governance.service';

@ApiTags('Admin')
@ApiBearerAuth()
@Roles(UserRole.ADMIN)
@Controller('admin/astrologers')
export class AdminAstrologersController {
  constructor(private readonly astrologers: AstrologerGovernanceService) {}

  @Patch(':id')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  updateAstrologer(
    @CurrentUser() admin: JwtUserPayload,
    @Param('id', new ZodValidationPipe(resourceIdSchema)) id: string,
    @Body(new ZodValidationPipe(adminUpdateAstrologerSchema)) body: AdminAstrologerUpdateRequest,
    @Req() req: { ip?: string },
  ) {
    return this.astrologers.updateAstrologer(admin.sub, id, body, req.ip ?? null);
  }
}
