import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

/** Lo que el servidor falso de Meta recibió. */
export interface MetaCall {
  path: string;
  auth: string | undefined;
  body: Record<string, unknown>;
}

/** Servidor falso de la Graph API de Meta: responde como Meta y guarda los pedidos. */
export async function startFakeMeta(): Promise<{ server: Server; url: string; calls: MetaCall[] }> {
  const calls: MetaCall[] = [];
  const read = (req: IncomingMessage) =>
    new Promise<string>((resolve) => {
      let data = '';
      req.on('data', (chunk: Buffer) => (data += chunk.toString()));
      req.on('end', () => resolve(data));
    });
  const server = createServer((req, res) => {
    // Imagen de prueba (el QR de pago): la descarga el servidor antes de subirla a WhatsApp.
    if (req.method === 'GET' && req.url === '/qr-pago.png') {
      res.writeHead(200, { 'Content-Type': 'image/png' });
      res.end(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
      return;
    }
    void read(req).then((raw) => {
      const json = (req.headers['content-type'] ?? '').includes('application/json');
      calls.push({
        path: req.url ?? '',
        auth: req.headers.authorization,
        body: raw && json ? (JSON.parse(raw) as Record<string, unknown>) : {},
      });
      res.writeHead(200, { 'Content-Type': 'application/json' });
      // Subida de archivos (`/media`): Meta devuelve el id del archivo.
      res.end(
        JSON.stringify(
          req.url?.endsWith('/media')
            ? { id: `media.${calls.length}` }
            : { messages: [{ id: `wamid.${calls.length}` }], success: true },
        ),
      );
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  return { server, url: `http://127.0.0.1:${port}`, calls };
}
