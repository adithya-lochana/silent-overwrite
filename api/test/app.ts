import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/setup';

/** Starts the full API against the test database (see global-setup.ts). */
export async function createTestApp(): Promise<INestApplication> {
  process.env.DB_NAME ??= 'silent_overwrite_test';
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = moduleRef.createNestApplication();
  configureApp(app);
  await app.init();
  return app;
}
