import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { databaseOptions } from './config';
import { HealthController } from './health.controller';

@Module({
  imports: [TypeOrmModule.forRootAsync({ useFactory: databaseOptions })],
  controllers: [HealthController],
})
export class AppModule {}
