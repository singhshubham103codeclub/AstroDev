import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import {
  createSupportTicketSchema,
  supportTicketQuerySchema,
  type CreateSupportTicketInput,
  type SupportTicketQueryInput,
} from '@astrodev/validations';
import { CurrentUser, JwtUserPayload } from '../../common/decorators/auth.decorators';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { SupportService } from './support.service';

@ApiTags('Support')
@ApiBearerAuth()
@Controller('support')
export class SupportController {
  constructor(private readonly supportService: SupportService) {}

  @Post('tickets')
  @Throttle({ default: { limit: 10, ttl: 600_000 } })
  createTicket(
    @CurrentUser() user: JwtUserPayload,
    @Body(new ZodValidationPipe(createSupportTicketSchema)) body: CreateSupportTicketInput,
  ) {
    return this.supportService.createTicket(user.sub, body);
  }

  @Get('tickets')
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  listTickets(
    @CurrentUser() user: JwtUserPayload,
    @Query(new ZodValidationPipe(supportTicketQuerySchema)) query: SupportTicketQueryInput,
  ) {
    return this.supportService.listCustomerTickets(user.sub, query);
  }
}
