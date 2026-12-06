import { Body, Controller, Get, Module, Param, Post } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser, JwtUserPayload } from '../../common/decorators/auth.decorators';
import { ConsultationsGateway } from '../../websocket/consultations.gateway';
import { WalletModule } from '../wallet/wallet.module';
import { ConsultationsService } from './consultations.service';

@ApiTags('Consultations')
@ApiBearerAuth()
@Controller('consultations')
export class ConsultationsController {
  constructor(private readonly consultationsService: ConsultationsService) {}

  @Post(':bookingId/start')
  start(@CurrentUser() user: JwtUserPayload, @Param('bookingId') bookingId: string) {
    return this.consultationsService.startSession(bookingId, user.sub, user.role);
  }

  @Get(':id')
  get(@CurrentUser() user: JwtUserPayload, @Param('id') id: string) {
    return this.consultationsService.getSession(id, user.sub, user.role);
  }

  @Post(':id/messages')
  postMessage(
    @CurrentUser() user: JwtUserPayload,
    @Param('id') id: string,
    @Body() body: { content: string; messageType?: string },
  ) {
    return this.consultationsService.saveMessage(
      id,
      user.sub,
      user.role,
      body.content,
      body.messageType,
    );
  }

  @Post(':id/end')
  end(
    @CurrentUser() user: JwtUserPayload,
    @Param('id') id: string,
    @Body() body?: { summaryNote?: string },
  ) {
    return this.consultationsService.endSession(id, user.sub, user.role, body?.summaryNote);
  }

  @Post(':id/media-token')
  mediaToken(@CurrentUser() user: JwtUserPayload, @Param('id') id: string) {
    return this.consultationsService.issueMediaToken(id, user.sub, user.role);
  }
}

@Module({
  imports: [WalletModule, JwtModule.register({})],
  controllers: [ConsultationsController],
  providers: [ConsultationsService, ConsultationsGateway],
  exports: [ConsultationsService],
})
export class ConsultationsModule {}
