import { Body, Controller, Get, Module, Param, Post } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  endConsultationSchema,
  pauseConsultationSchema,
  postMessageSchema,
  resumeConsultationSchema,
  type EndConsultationInput,
  type PauseConsultationInput,
  type PostMessageInput,
  type ResumeConsultationInput,
} from '@astrodev/validations';
import { CurrentUser, JwtUserPayload } from '../../common/decorators/auth.decorators';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { ConsultationsGateway } from '../../websocket/consultations.gateway';
import { AuthModule } from '../auth/auth.module';
import { WalletModule } from '../wallet/wallet.module';
import { ConsultationBillingTickerService } from './billing-ticker.service';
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

  @Post(':id/pause')
  pause(
    @CurrentUser() user: JwtUserPayload,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(pauseConsultationSchema)) body: PauseConsultationInput,
  ) {
    return this.consultationsService.pauseSession(id, user.sub, user.role, body.reason);
  }

  @Post(':id/resume')
  resume(
    @CurrentUser() user: JwtUserPayload,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(resumeConsultationSchema)) _body: ResumeConsultationInput,
  ) {
    return this.consultationsService.resumeSession(id, user.sub, user.role);
  }

  @Post(':id/messages')
  postMessage(
    @CurrentUser() user: JwtUserPayload,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(postMessageSchema)) body: PostMessageInput,
  ) {
    return this.consultationsService.saveMessage(
      id,
      user.sub,
      user.role,
      body.content,
      body.messageType,
      body.clientMessageId,
    );
  }

  @Post(':id/end')
  end(
    @CurrentUser() user: JwtUserPayload,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(endConsultationSchema)) body: EndConsultationInput,
  ) {
    return this.consultationsService.endSession(id, user.sub, user.role, body?.summaryNote);
  }

  @Post(':id/media-token')
  mediaToken(@CurrentUser() user: JwtUserPayload, @Param('id') id: string) {
    return this.consultationsService.issueMediaToken(id, user.sub, user.role);
  }
}

@Module({
  imports: [WalletModule, AuthModule, JwtModule.register({})],
  controllers: [ConsultationsController],
  providers: [ConsultationsService, ConsultationBillingTickerService, ConsultationsGateway],
  exports: [ConsultationsService, ConsultationBillingTickerService],
})
export class ConsultationsModule {}
