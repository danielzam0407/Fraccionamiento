import { IsDateString, IsEnum, IsOptional, IsString } from 'class-validator';
import { VisitType } from '../visit.entity';

export class CreateVisitDto {
  @IsString()
  visitorName: string;

  @IsOptional()
  @IsString()
  visitorPhone?: string;

  @IsEnum(VisitType)
  type: VisitType;

  @IsDateString()
  validFrom: string;

  @IsDateString()
  validUntil: string;
}
