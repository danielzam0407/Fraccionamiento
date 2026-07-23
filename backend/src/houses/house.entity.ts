import { Entity, PrimaryGeneratedColumn, Column, OneToMany } from 'typeorm';
import { User } from '../users/user.entity';

@Entity('houses')
export class House {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  /** Ej. "Calle Roble 123" */
  @Column({ unique: true })
  address: string;

  @Column({ nullable: true })
  section: string;

  @OneToMany(() => User, (user) => user.house)
  residents: User[];
}
