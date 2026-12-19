import { Body, Controller, Param, Patch, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { UserRole, type AdminCustomerStatusUpdateRequest } from '@astrodev/types';
import { resourceIdSchema, updateCustomerStatusSchema } from '@astrodev/validations';
import { CurrentUser, JwtUserPayload, Roles } from '../../common/decorators/auth.decorators';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { CustomerGovernanceService } from './customer-governance.service';

@ApiTags('Admin')
@ApiBearerAuth()
@Roles(UserRole.ADMIN)
@Controller('admin/customers')
export class AdminCustomersController {
  constructor(private readonly customers: CustomerGovernanceService) {}

  @Patch(':id/status')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  updateStatus(
    @CurrentUser() admin: JwtUserPayload,
    @Param('id', new ZodValidationPipe(resourceIdSchema)) id: string,
    @Body(new ZodValidationPipe(updateCustomerStatusSchema)) body: AdminCustomerStatusUpdateRequest,
    @Req() req: { ip?: string },
  ) {
    return this.customers.updateStatus(admin.sub, id, body, req.ip ?? null);
  }
}
