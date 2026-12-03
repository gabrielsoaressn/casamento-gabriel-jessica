import { IsBoolean } from 'class-validator';

export class MarcarLembreteDto {
  @IsBoolean()
  enviado: boolean;
}
