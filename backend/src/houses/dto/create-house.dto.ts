import { IsOptional, IsString } from 'class-validator';

export class CreateHouseDto {
  @IsString()
  address: string;

  @IsOptional()
  @IsString()
  section?: string;
}
