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
import { ConsultationsService } from './consultations.service';

interface SocketUser {
  sub: string;
  role: UserRole;
}

@WebSocketGateway({
  namespace: '/consultations',
  cors: { origin: true, credentials: true },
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
        secret: process.env.JWT_ACCESS_SECRET ?? 'dev-astrodev-access-secret-key-2026',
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
    await client.join(payload.sessionId);
    await this.consultationsService.heartbeat(payload.sessionId).catch(() => undefined);
    this.server.to(payload.sessionId).emit('session:presence', {
      userId: user.sub,
      role: user.role,
      status: 'CONNECTED',
      timestamp: new Date().toISOString(),
    });
  }

  @SubscribeMessage('session:message')
  async handleMessage(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: { sessionId: string; content: string; messageType?: string },
  ) {
    const user = client.data.user as SocketUser | undefined;
    if (!user || !payload?.sessionId || !payload?.content?.trim()) return;
    const saved = await this.consultationsService.saveMessage(
      payload.sessionId,
      user.sub,
      user.role,
      payload.content.trim(),
      payload.messageType ?? 'TEXT',
    );
    this.server.to(payload.sessionId).emit('session:message', saved);
  }

  @SubscribeMessage('session:typing')
  handleTyping(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: { sessionId: string; isTyping: boolean },
  ) {
    const user = client.data.user as SocketUser | undefined;
    if (!user || !payload?.sessionId) return;
    client.to(payload.sessionId).emit('session:typing', {
      userId: user.sub,
      isTyping: payload.isTyping,
    });
  }

  @SubscribeMessage('session:reconnect')
  async handleReconnect(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: { sessionId: string },
  ) {
    const user = client.data.user as SocketUser | undefined;
    if (!user || !payload?.sessionId) return;
    await client.join(payload.sessionId);
    const snapshot = await this.consultationsService.getSession(payload.sessionId, user.sub, user.role);
    client.emit('session:state', snapshot);
  }
}
