import { INestApplication } from '@nestjs/common';
import { webOrigin } from './config';

/** HTTP settings shared by the server and the tests. */
export function configureApp(app: INestApplication): void {
  // Express adds weak, body-hash ETags by default. They never match If-Match,
  // so they are turned off; record ETags come from the version column instead.
  app.getHttpAdapter().getInstance().set('etag', false);

  // The web app runs on another origin, so the browser asks first (preflight).
  // If-Match is not a "simple" header: it must be allowed explicitly.
  // ETag is not readable by browser code unless it is exposed.
  app.enableCors({
    origin: webOrigin,
    methods: ['GET', 'PUT', 'POST'],
    allowedHeaders: ['Content-Type', 'If-Match'],
    exposedHeaders: ['ETag'],
  });
}
