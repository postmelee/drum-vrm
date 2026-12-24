import type { IncomingMessage } from 'node:http';

export const loopback = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);
function localOrigin(req: IncomingMessage) {
  const { headers, socket } = req;
  const host = headers.host;
  return loopback.has(socket.remoteAddress ?? '') && loopback.has(socket.localAddress ?? '')
    && !!host && ['127.0.0.1', 'localhost', '[::1]'].some(name => host === `${name}:${socket.localPort}`)
    && headers['sec-fetch-site'] === 'same-origin';
}

export function allowLocalCharacterRequest(req: IncomingMessage) {
  return req.method === 'POST' && localOrigin(req) && req.headers.origin === `http://${req.headers.host}`
    && req.headers['x-drum-local'] === '1';
}

export function allowCatalogRead(req: IncomingMessage) {
  return req.method === 'GET' && localOrigin(req) && req.headers['x-drum-catalog'] === '1';
}
