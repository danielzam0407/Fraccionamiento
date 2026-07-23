import 'dotenv/config';
import { DataSource } from 'typeorm';
import { User } from '../users/user.entity';
import { House } from '../houses/house.entity';
import { Visit } from '../visits/visit.entity';
import { AccessLog } from '../access-logs/access-log.entity';

/** DataSource usado solo por el CLI de TypeORM (migration:generate/run/revert). */
export const AppDataSource = new DataSource({
  type: 'postgres',
  host: process.env.DATABASE_HOST ?? 'localhost',
  port: parseInt(process.env.DATABASE_PORT ?? '5432', 10),
  username: process.env.DATABASE_USER ?? 'fraccionamiento',
  password: process.env.DATABASE_PASSWORD ?? 'fraccionamiento',
  database: process.env.DATABASE_NAME ?? 'fraccionamiento',
  entities: [User, House, Visit, AccessLog],
  migrations: ['src/migrations/*.ts'],
  synchronize: false,
});
