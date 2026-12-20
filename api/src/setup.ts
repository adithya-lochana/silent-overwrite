import { INestApplication } from '@nestjs/common';

/** HTTP settings shared by the server and the tests. */
export function configureApp(app: INestApplication): void {
  // Express adds weak, body-hash ETags by default. They never match If-Match,
  // so they are turned off; record ETags come from the version column instead.
  app.getHttpAdapter().getInstance().set('etag', false);
}
