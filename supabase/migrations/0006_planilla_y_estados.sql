-- Campos de la «Planilla de transcripción» de la Central y estados propios del patrullero.
-- clasificacion: { tipoIngreso, tipoReporte, tipoProcedimiento, lugar, estado, transferidoA, resolucion, reportante{nombre,run,telefono} }
-- Los datos del vecino (reportante) son reservados: las vistas para el rol analista no deben exponerlos.

alter table public.procedimientos add column if not exists clasificacion jsonb;
alter table public.reportes add column if not exists clasificacion jsonb;

-- Estado propio de la unidad (colación, servicio especial, combustible/taller, trámite) con su detalle.
alter table public.moviles add column if not exists actividad jsonb;

create index if not exists procedimientos_tipo_procedimiento_idx on public.procedimientos ((clasificacion->>'tipoProcedimiento'));
create index if not exists reportes_tipo_procedimiento_idx on public.reportes ((clasificacion->>'tipoProcedimiento'));
