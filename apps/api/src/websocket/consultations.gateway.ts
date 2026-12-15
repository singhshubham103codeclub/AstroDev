import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { Logger } from '@nestjs/common';
import type { Server, Socket } from 'socket.io';
import type { JwtUserPayload } from '../common/decorators/auth.decorators';
import { getAllowedCorsOrigins } from '../config/env';
import { AuthSessionValidatorService } from '../modules/auth/session-security.service';
import { ConsultationsService } from '../modules/consultations/consultations.service';

function extractAccessTokenFromCookieHeader(cookieHeader?: string): string | undefined {
  if (!cookieHeader) return undefined;
  for (const part of cookieHeader.split(';')) {
    const [rawName, ...rest] = part.trim().split('=');
    if (rawName === 'astrodev_access_token' && rest.length > 0) {
      try {
        return decodeURIComponent(rest.join('='));
      } catch {
        return rest.join('=');
      }
    }
  }
  return undefined;
}

@WebSocketGateway({
  namespace: '/consultations',
  cors: {
    origin: (origin, callback) => {
      if (!origin) {
        callback(null, true);
        return;
      }
      const allowed = getAllowedCorsOrigins();
      if (allowed.includes(origin)) {
        callback(null, true);
        return;
      }
      callback(new Error(`Origin "${origin}" is not allowed by CORS`));
    },
    credentials: true,
  },
})
export class ConsultationsGateway implements OnGatewayConnection {
  private readonly logger = new Logger(ConsultationsGateway.name);

  @WebSocketServer()
  server!: Server;

  constructor(
    private readonly sessionValidator: AuthSessionValidatorService,
    private readonly consultationsService: ConsultationsService,
  ) {}

  private extractSocketToken(client: Socket): string {
    const authToken = typeof client.handshake.auth?.token === 'string'
      ? client.handshake.auth.token.trim()
      : '';
    if (authToken) return authToken;

    const rawAuthHeader = client.handshake.headers.authorization;
    if (typeof rawAuthHeader === 'string' && rawAuthHeader.startsWith('Bearer ')) {
      return rawAuthHeader.slice(7).trim();
    }

    const cookieHeader = typeof client.handshake.headers.cookie === 'string'
      ? client.handshake.headers.cookie
      : undefined;
    return extractAccessTokenFromCookieHeader(cookieHeader) ?? '';
  }

  private async ensureLiveSocketUser(client: Socket): Promise<JwtUserPayload | null> {
    const token =
      (typeof client.data.accessToken === 'string' && client.data.accessToken) ||
      this.extractSocketToken(client);
    if (!token) {
      client.disconnect(true);
      return null;
    }
    try {
      const user = await this.sessionValidator.validateAccessToken(token);
      client.data.user = user;
      return user;
    } catch {
      client.disconnect(true);
      return null;
    }
  }

  async handleConnection(client: Socket) {
    try {
      const token = this.extractSocketToken(client);
      if (!token) {
        client.disconnect(true);
        return;
      }
      const payload = await this.sessionValidator.validateAccessToken(token);
      client.data.accessToken = token;
      client.data.user = payload;
    } catch {
      this.logger.warn(`Rejected unauthenticated WS connection ${client.id}`);
      client.disconnect(true);
    }
  }

  @SubscribeMessage('session:join')
  async handleJoin(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: { sessionId: string },
  ) {
    const user = await this.ensureLiveSocketUser(client);
    if (!user || !payload?.sessionId) return;
    try {
      await this.consultationsService.getSession(payload.sessionId, user.sub, user.role);
      await client.join(payload.sessionId);
      await this.consultationsService.heartbeat(payload.sessionId).catch(() => undefined);
      this.server.to(payload.sessionId).emit('session:presence', {
        userId: user.sub,
        role: user.role,
        status: 'CONNECTED',
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      client.emit('session:error', {
        code: 'SESSION_ACCESS_DENIED',
        message: (error as Error).message || 'Unable to join consultation session',
      });
    }
  }

  @SubscribeMessage('session:message')
  async handleMessage(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: { sessionId: string; content: string; messageType?: string },
  ) {
    const user = await this.ensureLiveSocketUser(client);
    if (!user || !payload?.sessionId || !payload?.content?.trim()) return;
    try {
      const saved = await this.consultationsService.saveMessage(
        payload.sessionId,
        user.sub,
        user.role,
        payload.content.trim(),
        payload.messageType ?? 'TEXT',
      );
      this.server.to(payload.sessionId).emit('session:message', saved);
    } catch (error) {
      client.emit('session:error', {
        code: 'MESSAGE_REJECTED',
        message: (error as Error).message || 'Unable to send message',
      });
    }
  }

  @SubscribeMessage('session:typing')
  handleTyping(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: { sessionId: string; isTyping: boolean },
  ) {
    const user = client.data.user as JwtUserPayload | undefined;
    if (!user || !payload?.sessionId || !client.rooms.has(payload.sessionId)) return;
    client.to(payload.sessionId).emit('session:typing', {
      userId: user.sub,
      isTyping: Boolean(payload.isTyping),
    });
  }

  @SubscribeMessage('session:reconnect')
  async handleReconnect(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: { sessionId: string },
  ) {
    const user = await this.ensureLiveSocketUser(client);
    if (!user || !payload?.sessionId) return;
    try {
      const snapshot = await this.consultationsService.getSession(
        payload.sessionId,
        user.sub,
        user.role,
      );
      await client.join(payload.sessionId);
      client.emit('session:state', snapshot);
    } catch (error) {
      client.emit('session:error', {
        code: 'SESSION_RECONNECT_DENIED',
        message: (error as Error).message || 'Unable to reconnect to session',
      });
    }
  }
}
