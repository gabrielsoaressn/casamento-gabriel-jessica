import {
  Controller,
  Post,
  Get,
  Put,
  Delete,
  Patch,
  Body,
  Param,
  ParseUUIDPipe,
  Headers,
  Ip,
  HttpCode,
  HttpStatus,
  HttpException,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { RsvpService } from './rsvp.service';
import { RateLimiterService } from './rate-limiter.service';
import { VerificarDto } from './dto/verificar.dto';
import { ConfirmarDto } from './dto/confirmar.dto';
import { SalvarConviteDto } from './dto/salvar-convite.dto';
import { MarcarLembreteDto } from './dto/marcar-lembrete.dto';
import { autorizarAdmin } from '../config/admin-auth';

@Controller('api/rsvp')
export class RsvpController {
  private readonly logger = new Logger(RsvpController.name);

  constructor(
    private readonly rsvpService: RsvpService,
    private readonly rateLimiter: RateLimiterService,
    private readonly config: ConfigService,
  ) {}

  /**
   * Busca o convite pelo código secreto.
   * Sujeito a rate limiting por IP: 5 erros → bloqueio de 15 min.
   * Retorna erro genérico para código inválido (não revela se existe ou não).
   */
  @Post('verificar')
  @HttpCode(HttpStatus.OK)
  async verificar(@Body() dto: VerificarDto, @Ip() ip: string) {
    const check = this.rateLimiter.verificar(ip);
    if (check.bloqueado) {
      const min = Math.ceil((check.restanteMs ?? 0) / 60000);
      throw new HttpException(
        `Muitas tentativas. Tente novamente em ${min} minuto(s).`,
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const convite = await this.rsvpService.buscarPorCodigo(dto.codigo);

    if (!convite) {
      this.rateLimiter.registrarFalha(ip);
      // Erro genérico — não revela se o código existe
      throw new HttpException(
        'Convite não encontrado. Verifique o código e tente novamente.',
        HttpStatus.NOT_FOUND,
      );
    }

    this.rateLimiter.registrarSucesso(ip);
    return convite;
  }

  /**
   * Grava a confirmação de presença.
   * O código é re-validado no service; IDs de outros convites são ignorados silenciosamente.
   */
  @Post('confirmar')
  @HttpCode(HttpStatus.OK)
  async confirmar(@Body() dto: ConfirmarDto, @Ip() ip: string) {
    const check = this.rateLimiter.verificar(ip);
    if (check.bloqueado) {
      const min = Math.ceil((check.restanteMs ?? 0) / 60000);
      throw new HttpException(
        `Muitas tentativas. Tente novamente em ${min} minuto(s).`,
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    try {
      await this.rsvpService.confirmarPresenca(dto.codigo, dto.respostas);
      return { success: true };
    } catch (e) {
      // Código inválido na confirmação: registra falha e retorna genérico
      this.rateLimiter.registrarFalha(ip);
      throw new HttpException(
        'Convite não encontrado. Verifique o código e tente novamente.',
        HttpStatus.NOT_FOUND,
      );
    }
  }
}

@Controller('api/admin')
export class AdminRsvpController {
  private readonly logger = new Logger(AdminRsvpController.name);

  constructor(
    private readonly rsvpService: RsvpService,
    private readonly config: ConfigService,
  ) {}

  /** Lista todos os convites. Requer header Authorization: Bearer ADMIN_TOKEN. */
  @Get('convites')
  async listarConvites(@Headers('authorization') authHeader?: string) {
    this.autorizar(authHeader);
    return this.rsvpService.listarTodosAdmin();
  }

  @Post('convites')
  @HttpCode(HttpStatus.CREATED)
  async criarConvite(
    @Body() dto: SalvarConviteDto,
    @Headers('authorization') authHeader?: string,
  ) {
    this.autorizar(authHeader);
    await this.rsvpService.criarConvite(dto);
    return { success: true };
  }

  @Put('convites/:id')
  async atualizarConvite(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SalvarConviteDto,
    @Headers('authorization') authHeader?: string,
  ) {
    this.autorizar(authHeader);
    await this.rsvpService.atualizarConvite(id, dto);
    return { success: true };
  }

  /** Marca/desmarca que já mandaram mensagem para o convite. */
  @Patch('convites/:id/lembrete')
  async marcarLembrete(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: MarcarLembreteDto,
    @Headers('authorization') authHeader?: string,
  ) {
    this.autorizar(authHeader);
    const lembreteEnviadoEm = await this.rsvpService.marcarLembrete(id, dto.enviado);
    return { lembreteEnviadoEm };
  }

  @Delete('convites/:id')
  async excluirConvite(
    @Param('id', ParseUUIDPipe) id: string,
    @Headers('authorization') authHeader?: string,
  ) {
    this.autorizar(authHeader);
    await this.rsvpService.excluirConvite(id);
    return { success: true };
  }

  private autorizar(authHeader?: string) {
    autorizarAdmin(this.config, authHeader);
  }
}
