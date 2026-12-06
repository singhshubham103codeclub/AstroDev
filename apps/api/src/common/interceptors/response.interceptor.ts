import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';

@Injectable()
export class ResponseEnvelopeInterceptor<T> implements NestInterceptor<T, unknown> {
  intercept(_context: ExecutionContext, next: CallHandler): Observable<unknown> {
    return next.handle().pipe(
      map((payload) => {
        if (
          payload &&
          typeof payload === 'object' &&
          'success' in payload &&
          'timestamp' in payload
        ) {
          return payload;
        }
        if (
          payload &&
          typeof payload === 'object' &&
          'items' in payload &&
          'meta' in payload
        ) {
          const paged = payload as { items: unknown; meta: unknown };
          return {
            success: true,
            data: paged.items,
            meta: paged.meta,
            timestamp: new Date().toISOString(),
          };
        }
        return {
          success: true,
          data: payload,
          timestamp: new Date().toISOString(),
        };
      }),
    );
  }
}
