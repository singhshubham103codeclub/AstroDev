import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { UserRole } from '@astrodev/types';
import { adminServicesQuerySchema, type AdminServicesQueryInput } from '@astrodev/validations';
import { Roles } from '../../common/decorators/auth.decorators';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { ServiceCatalogService } from './service-catalog.service';

@ApiTags('Admin')
@ApiBearerAuth()
@Roles(UserRole.ADMIN)
@Controller('admin/services')
export class AdminServicesController {
  constructor(private readonly serviceCatalog: ServiceCatalogService) {}

  @Get()
  @Throttle({ default: { limit: 120, ttl: 60_000 } })
  listServices(
    @Query(new ZodValidationPipe(adminServicesQuerySchema)) query: AdminServicesQueryInput,
  ) {
    return this.serviceCatalog.listServices(query);
  }
}
