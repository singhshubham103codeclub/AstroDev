import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Headers,
  Module,
  Param,
  Post,
  Query,
  type RawBodyRequest,
  Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import {
  initiateRechargeSchema,
  verifyPaymentSchema,
  type InitiateRechargeInput,
  type VerifyPaymentInput,
} from '@astrodev/validations';
import { CurrentUser, JwtUserPayload, Public } from '../../common/decorators/auth.decorators';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { WalletService } from './wallet.service';

@ApiTags('Wallet & Payments')
@Controller()
export class WalletController {
  constructor(private readonly walletService: WalletService) {}

  @Get('wallet')
  @ApiBearerAuth()
  getSummary(@CurrentUser() user: JwtUserPayload) {
    return this.walletService.getWalletSummary(user.sub);
  }

  @Get('wallet/transactions')
  @ApiBearerAuth()
  listTransactions(
    @CurrentUser() user: JwtUserPayload,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.walletService.listTransactions(
      user.sub,
      page ? Number(page) : undefined,
      limit ? Number(limit) : undefined,
    );
  }

  @Post('payments/recharge/initiate')
  @ApiBearerAuth()
  initiateRecharge(
    @CurrentUser() user: JwtUserPayload,
    @Body(new ZodValidationPipe(initiateRechargeSchema)) body: InitiateRechargeInput,
  ) {
    return this.walletService.initiateRecharge(user.sub, body);
  }

  @Post('payments/recharge/verify')
  @ApiBearerAuth()
  verifyRecharge(
    @CurrentUser() user: JwtUserPayload,
    @Body(new ZodValidationPipe(verifyPaymentSchema)) body: VerifyPaymentInput,
  ) {
    return this.walletService.verifyAndCaptureRecharge(user.sub, body);
  }

  @Public()
  @Post('payments/webhooks/:provider')
  handleWebhook(
    @Param('provider') provider: string,
    @Headers('x-webhook-signature') webhookSignature: string | undefined,
    @Headers('x-razorpay-signature') razorpaySignature: string | undefined,
    @Req() req: RawBodyRequest<Request>,
    @Body() body: Record<string, unknown>,
  ) {
    if (!req.rawBody || req.rawBody.length === 0) {
      throw new BadRequestException({
        code: 'RAW_BODY_REQUIRED',
        message: 'Original raw request body is required for webhook signature verification.',
      });
    }
    const rawBody = req.rawBody.toString('utf8');
    const signature = webhookSignature || razorpaySignature || '';
    return this.walletService.processWebhook(provider, rawBody, signature, body as never);
  }
}

@Module({
  controllers: [WalletController],
  providers: [WalletService],
  exports: [WalletService],
})
export class WalletModule {}
