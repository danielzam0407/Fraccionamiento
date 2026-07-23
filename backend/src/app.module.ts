import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import typeormConfig from './config/typeorm.config';
import { AuthModule } from './auth/auth.module';
import { UsersModule } from './users/users.module';
import { HousesModule } from './houses/houses.module';
import { VisitsModule } from './visits/visits.module';
import { AccessLogsModule } from './access-logs/access-logs.module';
import { NotificationsModule } from './notifications/notifications.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      load: [typeormConfig],
    }),
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) =>
        config.get('database') as import('@nestjs/typeorm').TypeOrmModuleOptions,
    }),
    AuthModule,
    UsersModule,
    HousesModule,
    VisitsModule,
    AccessLogsModule,
    NotificationsModule,
  ],
})
export class AppModule {}
