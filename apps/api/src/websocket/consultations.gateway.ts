import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { UnauthorizedException } from '@nestjs/common';
import { ConsultationStatus } from '@astrodev/types';
import { postMessageSchema } from '@astrodev/validations';
import type { Namespace, Socket } from 'socket.io';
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
  @WebSocketServer()
  server!: Namespace;

  constructor(
    private readonly sessionValidator: AuthSessionValidatorService,
    private readonly consultationsService: ConsultationsService,
  ) {
    this.consultationsService.registerRoomEmitter((room, event, payload) =>
      this.emitToSession(room, event, payload),
    );
    this.sessionValidator.registerSuspensionHandler(async (id) => {
      // Recheck each token so delayed notifications cannot evict a new login.
      const sockets = [...this.server.sockets.values()].filter((s) => s.data.user?.sub === id);
      await Promise.all(sockets.map((s) => this.ensureLiveSocketUser(s)));
    });
  }

  // Broadcasts can reach idle sockets on an instance that missed Redis pub/sub.
  // Authorize each recipient, including for server-generated ticks and REST chat.
  async emitToSession(sessionId: string, event: string, payload: unknown, except?: Socket) {
    const members = this.server?.adapter.rooms.get(sessionId);
    if (!members) return;
    await Promise.all(
      [...members].map(async (id) => {
        const socket = this.server.sockets.get(id);
        if (!socket || socket === except) return;
        if ((await this.ensureLiveSocketUser(socket)) && socket.rooms.has(sessionId)) {
          socket.emit(event, payload);
        }
      }),
    );
  }

  private extractSocketToken(client: Socket): string {
    const authToken =
      typeof client.handshake.auth?.token === 'string' ? client.handshake.auth.token.trim() : '';
    if (authToken) return authToken;

    const rawAuthHeader = client.handshake.headers.authorization;
    if (typeof rawAuthHeader === 'string' && rawAuthHeader.startsWith('Bearer ')) {
      return rawAuthHeader.slice(7).trim();
    }

    const cookieHeader =
      typeof client.handshake.headers.cookie === 'string'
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
    } catch (error) {
      const response = error instanceof UnauthorizedException ? error.getResponse() : null;
      if (
        response &&
        typeof response === 'object' &&
        'code' in response &&
        response.code === 'ACCOUNT_DISABLED'
      ) {
        client.emit('session:error', {
          code: 'ACCOUNT_DISABLED',
          message: 'Account is inactive or has been disabled',
        });
      }
      client.disconnect(true);
      return null;
    }
  }

  async handleConnection(client: Socket) {
    client.data.accessToken = this.extractSocketToken(client);
    await this.ensureLiveSocketUser(client);
  }

  @SubscribeMessage('session:join')
  async handleJoin(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: { sessionId: string },
  ) {
    const user = await this.ensureLiveSocketUser(client);
    if (!user || !payload?.sessionId) return;
    try {
      const session = await this.consultationsService.getSession(
        payload.sessionId,
        user.sub,
        user.role,
      );
      const canonicalRoomId = session.id;
      await client.join(canonicalRoomId);
      await this.consultationsService.heartbeat(canonicalRoomId).catch(() => undefined);
      await this.emitToSession(canonicalRoomId, 'session:presence', {
        sessionId: canonicalRoomId,
        userId: user.sub,
        role: user.role,
        status: 'CONNECTED',
        timestamp: new Date().toISOString(),
      });
      if (!(await this.ensureLiveSocketUser(client))) return;
      client.emit('session:state', session);
      if (session.status === ConsultationStatus.COMPLETED) {
        client.emit('session:end', this.consultationsService.toEndEvent(session, user.role));
      } else if (session.startedAt) {
        client.emit(
          'session:tick',
          this.consultationsService.toTickEvent(
            canonicalRoomId,
            session.status as ConsultationStatus,
            session.billing,
          ),
        );
      }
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
    @MessageBody()
    payload: {
      sessionId: string;
      content: string;
      messageType?: string;
      clientMessageId?: string;
    },
  ) {
    const user = await this.ensureLiveSocketUser(client);
    if (!user || !payload?.sessionId) return;
    const parsed = postMessageSchema.safeParse({
      content: payload.content,
      messageType: payload.messageType ?? 'TEXT',
      ...(payload.clientMessageId ? { clientMessageId: payload.clientMessageId } : {}),
    });
    if (!parsed.success) {
      client.emit('session:error', {
        code: 'INVALID_MESSAGE',
        message: parsed.error.issues[0]?.message ?? 'Invalid consultation message payload',
      });
      return;
    }
    try {
      const saved = await this.consultationsService.saveMessage(
        payload.sessionId,
        user.sub,
        user.role,
        parsed.data.content,
        parsed.data.messageType,
        parsed.data.clientMessageId,
      );
      // Ensure sender is joined to canonical room if they submitted using bookingId
      if (!client.rooms.has(saved.sessionId)) {
        await client.join(saved.sessionId);
      }
    } catch (error) {
      client.emit('session:error', {
        code: 'MESSAGE_REJECTED',
        message: (error as Error).message || 'Unable to send message',
      });
    }
  }

  @SubscribeMessage('session:typing')
  async handleTyping(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: { sessionId: string; isTyping: boolean },
  ) {
    const user = await this.ensureLiveSocketUser(client);
    if (!user || !payload?.sessionId) return;
    let roomId = payload.sessionId;
    if (!client.rooms.has(roomId)) {
      try {
        const session = await this.consultationsService.getSession(
          payload.sessionId,
          user.sub,
          user.role,
        );
        roomId = session.id;
      } catch {
        return;
      }
      if (!client.rooms.has(roomId)) return;
    }
    await this.emitToSession(
      roomId,
      'session:typing',
      {
        sessionId: roomId,
        userId: user.sub,
        isTyping: Boolean(payload.isTyping),
      },
      client,
    );
  }

  @SubscribeMessage('session:authorize_paid')
  async handleAuthorizePaid(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: { sessionId: string },
  ) {
    const user = await this.ensureLiveSocketUser(client);
    if (!user || !payload?.sessionId) return;
    try {
      await this.consultationsService.authorizePaidContinuation(
        payload.sessionId,
        user.sub,
        user.role,
      );
    } catch (error) {
      client.emit('session:error', {
        code: 'PAID_CONTINUATION_REJECTED',
        message: (error as Error).message || 'Unable to authorize paid continuation',
      });
    }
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
      await client.join(snapshot.id);
      await this.consultationsService.heartbeat(snapshot.id).catch(() => undefined);
      if (!(await this.ensureLiveSocketUser(client))) return;
      client.emit('session:state', snapshot);
      if (snapshot.status === ConsultationStatus.COMPLETED) {
        client.emit('session:end', this.consultationsService.toEndEvent(snapshot, user.role));
      } else if (snapshot.startedAt) {
        client.emit(
          'session:tick',
          this.consultationsService.toTickEvent(
            snapshot.id,
            snapshot.status as ConsultationStatus,
            snapshot.billing,
          ),
        );
      }
    } catch (error) {
      client.emit('session:error', {
        code: 'SESSION_RECONNECT_DENIED',
        message: (error as Error).message || 'Unable to reconnect to session',
      });
    }
  }
}
