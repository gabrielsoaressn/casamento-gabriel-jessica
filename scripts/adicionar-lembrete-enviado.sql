-- Migration: marca, no admin, os convites que já receberam mensagem
-- cobrando a confirmação. NULL = ainda não mandaram mensagem.
-- Rode ANTES de subir a versão da API que usa a coluna:
--   psql -h HOST -U USER -d casamento -f scripts/adicionar-lembrete-enviado.sql

ALTER TABLE convites
  ADD COLUMN IF NOT EXISTS lembrete_enviado_em TIMESTAMPTZ NULL;
