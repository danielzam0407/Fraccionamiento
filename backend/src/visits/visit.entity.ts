import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  CreateDateColumn,
} from 'typeorm';
import { House } from '../houses/house.entity';
import { User } from '../users/user.entity';

export enum VisitStatus {
  PENDING = 'pending',
  CHECKED_IN = 'checked_in',
  CHECKED_OUT = 'checked_out',
  EXPIRED = 'expired',
  CANCELLED = 'cancelled',
}

export enum VisitType {
  SINGLE = 'single',
  RECURRING = 'recurring',
}

@Entity('visits')
export class Visit {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  visitorName: string;

  @Column({ nullable: true })
  visitorPhone: string;

  @ManyToOne(() => House, { eager: true, onDelete: 'CASCADE' })
  house: House;

  @ManyToOne(() => User, { eager: true, onDelete: 'CASCADE' })
  invitedBy: User;

  /** Token único que va codificado en el QR. No confundir con el id. */
  @Column({ unique: true })
  qrToken: string;

  @Column({ type: 'enum', enum: VisitType, default: VisitType.SINGLE })
  type: VisitType;

  @Column({ type: 'enum', enum: VisitStatus, default: VisitStatus.PENDING })
  status: VisitStatus;

  @Column({ type: 'timestamptz' })
  validFrom: Date;

  @Column({ type: 'timestamptz' })
  validUntil: Date;

  @CreateDateColumn()
  createdAt: Date;
}
