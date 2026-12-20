import { TypeOrmModuleOptions } from '@nestjs/typeorm';

/** Database settings from the environment, with defaults for the local compose stack. */
export function databaseOptions(): TypeOrmModuleOptions {
  return {
    type: 'postgres',
    host: process.env.DB_HOST ?? 'localhost',
    // 55432 is the host port compose publishes; inside compose the api uses db:5432.
    port: Number(process.env.DB_PORT ?? 55432),
    username: process.env.DB_USER ?? 'demo',
    password: process.env.DB_PASSWORD ?? 'demo',
    database: process.env.DB_NAME ?? 'silent_overwrite',
    autoLoadEntities: true,
    // The schema is small and owned by this demo, so TypeORM creates it on start.
    synchronize: true,
  };
}

export const port = Number(process.env.PORT ?? 3000);

/** The web app's origin, allowed by CORS. */
export const webOrigin = process.env.WEB_ORIGIN ?? 'http://localhost:5173';
