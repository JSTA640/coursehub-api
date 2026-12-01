import type { INestApplicationContext } from '@nestjs/common';
import { IoAdapter } from '@nestjs/platform-socket.io';
import type { Server, ServerOptions } from 'socket.io';

// Aplica a socket.io la misma lista CORS_ORIGINS que la API REST. Como en HTTP, CORS solo
// limita navegadores: la protección real es el JWT del handshake.
export class CorsIoAdapter extends IoAdapter {
  constructor(
    app: INestApplicationContext,
    private readonly origins: string[],
  ) {
    super(app);
  }

  override createIOServer(
    port: number,
    options?: Partial<ServerOptions>,
  ): Server {
    return super.createIOServer(port, {
      ...options,
      cors: { origin: this.origins, methods: ['GET', 'POST'] },
      // No se sirve el cliente JS desde la API y los mensajes del cliente se limitan a 1 KB:
      // el canal es solo de salida.
      serveClient: false,
      maxHttpBufferSize: 1_024,
    } as ServerOptions) as Server;
  }
}
