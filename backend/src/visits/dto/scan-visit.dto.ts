import { IsOptional, IsString } from 'class-validator';

export class ScanVisitDto {
  @IsString()
  qrToken: string;

  @IsOptional()
  @IsString()
  gateName?: string;

  @IsOptional()
  @IsString()
  photoUrl?: string;
}
