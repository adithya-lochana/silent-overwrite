import net from 'node:net';

/**
 * Inside the Playwright container, localhost is the container itself. To test
 * with the same origins a user has (web on localhost:5173, API on
 * localhost:3000, so CORS applies exactly as in the real setup), forward those
 * two ports to the compose services. Only used when E2E_FORWARD=1.
 */
const routes: Array<{ port: number; host: string; targetPort: number }> = [
  { port: 5173, host: process.env.E2E_WEB_HOST ?? 'web', targetPort: 80 },
  { port: 3000, host: process.env.E2E_API_HOST ?? 'api', targetPort: 3000 },
];

export default async function globalSetup(): Promise<() => Promise<void>> {
  if (process.env.E2E_FORWARD !== '1') return async () => {};

  const servers = await Promise.all(
    routes.map(
      ({ port, host, targetPort }) =>
        new Promise<net.Server>((resolve, reject) => {
          const server = net.createServer((client) => {
            const upstream = net.connect(targetPort, host);
            client.pipe(upstream).pipe(client);
            const close = () => {
              client.destroy();
              upstream.destroy();
            };
            client.on('error', close);
            upstream.on('error', close);
          });
          server.once('error', reject);
          server.listen(port, '127.0.0.1', () => resolve(server));
        }),
    ),
  );

  return async () => {
    await Promise.all(servers.map((s) => new Promise((r) => s.close(r))));
  };
}
