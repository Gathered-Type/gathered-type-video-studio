// One event stream for the whole editor: job progress, file changes and assistant output all reach the page
// through GET /api/events (Server-Sent Events).
import { EventEmitter } from 'node:events';

export const bus = new EventEmitter();
bus.setMaxListeners(100);

export function emit(type, data) { bus.emit('event', { ...data, type }); }   // the event type wins over a payload's own `type`

export function sse(req, res) {
  res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive' });
  res.write('retry: 1500\n\n');
  const send = e => res.write(`data: ${JSON.stringify(e)}\n\n`);
  const ping = setInterval(() => res.write(': ping\n\n'), 20000);
  bus.on('event', send);
  req.on('close', () => { clearInterval(ping); bus.off('event', send); });
}
