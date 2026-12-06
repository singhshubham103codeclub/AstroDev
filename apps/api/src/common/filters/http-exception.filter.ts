import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Response } from 'express';

@Catch()
export class GlobalExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(GlobalExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let code = 'INTERNAL_ERROR';
    let message = 'An unexpected error occurred';
    let details: unknown;

    const isProd = process.env.NODE_ENV === 'production';

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const res = exception.getResponse();
      if (typeof res === 'string') {
        message = status >= HttpStatus.INTERNAL_SERVER_ERROR && isProd ? 'An unexpected error occurred' : res;
      } else if (typeof res === 'object' && res !== null) {
        const obj = res as Record<string, unknown>;
        const rawMessage = (obj.message as string) ?? message;
        message = status >= HttpStatus.INTERNAL_SERVER_ERROR && isProd ? 'An unexpected error occurred' : rawMessage;
        code = (obj.code as string) ?? HttpStatus[status] ?? code;
        if (!(status >= HttpStatus.INTERNAL_SERVER_ERROR && isProd)) {
          details = obj.details ?? (Array.isArray(obj.message) ? obj.message : undefined);
        }
      }
    } else if (exception instanceof Error) {
      message = isProd ? 'An unexpected error occurred' : exception.message;
      this.logger.error(
        `Unhandled error (${exception.name}): ${exception.message}`,
        isProd ? undefined : exception.stack,
      );
    }

    response.status(status).json({
      success: false,
      error: {
        code,
        message,
        ...(details !== undefined ? { details } : {}),
      },
      timestamp: new Date().toISOString(),
    });
  }
}
