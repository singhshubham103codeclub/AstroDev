import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { Server, Socket } from 'socket.io';
import { UserRole } from '@astrodev/types';
import { getJwtAccessSecret } from '../config/env';
import { ConsultationsService } from '../modules/consultations/consultations.service';

interface SocketUser {
  sub: string;
  role: UserRole;
}

@WebSocketGateway({
  namespace: '/consultations',
  cors: {
    origin: (process.env.CORS_ORIGINS ?? 'http://localhost:3000,http://localhost:3001')
      .split(',')
      .map((origin) => origin.trim()),
    credentials: true,
  },
})
export class ConsultationsGateway implements OnGatewayConnection {
  private readonly logger = new Logger(ConsultationsGateway.name);

  @WebSocketServer()
  server!: Server;

  constructor(
    private readonly jwtService: JwtService,
    private readonly consultationsService: ConsultationsService,
  ) {}

  async handleConnection(client: Socket) {
    try {
      const token =
        (client.handshake.auth?.token as string | undefined) ||
        (client.handshake.headers.authorization?.replace('Bearer ', '') ?? '');
      if (!token) {
        client.disconnect(true);
        return;
      }
      const payload = await this.jwtService.verifyAsync<SocketUser>(token, {
        secret: getJwtAccessSecret(),
      });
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
    const user = client.data.user as SocketUser | undefined;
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
    const user = client.data.user as SocketUser | undefined;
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
    const user = client.data.user as SocketUser | undefined;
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
    const user = client.data.user as SocketUser | undefined;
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
