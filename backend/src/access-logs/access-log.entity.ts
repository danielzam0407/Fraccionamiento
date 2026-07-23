import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  CreateDateColumn,
} from 'typeorm';
import { Visit } from '../visits/visit.entity';
import { User } from '../users/user.entity';

export enum AccessDirection {
  IN = 'in',
  OUT = 'out',
}

@Entity('access_logs')
export class AccessLog {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ManyToOne(() => Visit, { eager: true, onDelete: 'CASCADE' })
  visit: Visit;

  /** Guardia que registró el paso. */
  @ManyToOne(() => User, { eager: true, onDelete: 'SET NULL', nullable: true })
  registeredBy: User | null;

  @Column({ type: 'enum', enum: AccessDirection })
  direction: AccessDirection;

  @Column({ nullable: true })
  gateName: string;

  @Column({ nullable: true })
  photoUrl: string;

  @CreateDateColumn()
  timestamp: Date;
}
