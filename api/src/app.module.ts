import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { databaseOptions } from './config';
import { HealthController } from './health.controller';
import { RecordsModule } from './records/records.module';

@Module({
  imports: [TypeOrmModule.forRootAsync({ useFactory: databaseOptions }), RecordsModule],
  controllers: [HealthController],
})
export class AppModule {}
