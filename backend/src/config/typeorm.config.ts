import { registerAs } from '@nestjs/config';
import { TypeOrmModuleOptions } from '@nestjs/typeorm';
import { User } from '../users/user.entity';
import { House } from '../houses/house.entity';
import { Visit } from '../visits/visit.entity';
import { AccessLog } from '../access-logs/access-log.entity';

export default registerAs(
  'database',
  (): TypeOrmModuleOptions => ({
    type: 'postgres',
    host: process.env.DATABASE_HOST ?? 'localhost',
    port: parseInt(process.env.DATABASE_PORT ?? '5432', 10),
    username: process.env.DATABASE_USER ?? 'fraccionamiento',
    password: process.env.DATABASE_PASSWORD ?? 'fraccionamiento',
    database: process.env.DATABASE_NAME ?? 'fraccionamiento',
    entities: [User, House, Visit, AccessLog],
    // synchronize solo para desarrollo local; usar migraciones en producción
    synchronize: process.env.NODE_ENV !== 'production',
    logging: process.env.NODE_ENV === 'development',
  }),
);
