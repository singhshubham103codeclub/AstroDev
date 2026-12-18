import { Body, Controller, Get, Header, Module, Patch } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { UserRole, type PatchPlatformSettingsRequest } from '@astrodev/types';
import { patchPlatformSettingsSchema } from '@astrodev/validations';
import {
  CurrentUser,
  JwtUserPayload,
  Public,
  Roles,
} from '../../common/decorators/auth.decorators';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { PlatformService } from './platform.service';

@ApiTags('Platform')
@Controller('platform')
export class PlatformController {
  constructor(private readonly platform: PlatformService) {}

  @Public()
  @Get('config')
  @Header('Cache-Control', 'no-store')
  config() {
    return this.platform.publicConfig();
  }
}

@ApiTags('Admin')
@ApiBearerAuth()
@Roles(UserRole.ADMIN)
@Controller('admin/settings')
export class AdminSettingsController {
  constructor(private readonly platform: PlatformService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  settings() {
    return this.platform.getSettings();
  }

  @Patch()
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  update(
    @CurrentUser() actor: JwtUserPayload,
    @Body(new ZodValidationPipe(patchPlatformSettingsSchema)) body: PatchPlatformSettingsRequest,
  ) {
    return this.platform.update(actor.sub, body);
  }
}

@Module({
  controllers: [PlatformController, AdminSettingsController],
  providers: [PlatformService],
})
export class PlatformModule {}
