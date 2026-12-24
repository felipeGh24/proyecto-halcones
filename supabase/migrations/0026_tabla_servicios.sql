-- =====================================================================
-- 0026 · Tabla de servicios (como la «Tabla dinámica noviembre» de la Planilla central)
--
-- tabla_servicios(desde, hasta) agrupa los registros de la planilla por tipo de ingreso, tipo de reporte, turno,
-- punto fijo, barrio y UV, y entrega cuántos REPORTES y cuántos SERVICIOS hay en cada grupo.
--
-- Turno por la hora (igual que la planilla de tipificación): PRIMER 07–14, SEGUNDO 14–22, TERCER 22–07. Lo de
-- 00:00–06:59 cuenta para el día anterior (la «fecha del turno»).
--
-- Un SERVICIO:
--   · PUNTO ESTÁTICO en METRO o DOMICILIO EN CUSTODIA: mismo punto, misma fecha del turno y mismo turno
--     (aunque se releven varios halcones).
--   · Otro PUNTO ESTÁTICO: mismo punto, fecha, turno y halcón.
--   · Patrullas mixtas, fiscalización, servicios estivales/tránsito/infantería y copamiento: mismo tipo, fecha,
--     turno y halcón.
--   · Todo lo demás (patrullajes, requerimientos 1425, SOSAFE, otros servicios, retiro de asentamientos…): cada
--     reporte es un servicio.
-- Cada servicio se cuenta una sola vez, en el grupo de su primer reporte, para que los totales sumen bien.
-- Sin nombres ni textos libres: solo categorías y conteos.
-- =====================================================================

create or replace function punto_fijo_normalizado(t text) returns text
language sql immutable set search_path = public as $$
  select nullif(trim(regexp_replace(regexp_replace(upper(coalesce(t, '')), '^\s*(AVENIDA|AV\.?)\s+', ''), '\s+', ' ', 'g')), '')
$$;

create or replace function tipo_punto_fijo(p text) returns text
language sql immutable set search_path = public as $$
  select case
    when p is null then null
    when p ~ '^METRO\M|ESTACI[OÓ]N METRO' then 'METRO'
    when p ~ 'COLEGIO|ESCUELA|LICEO|JARD[IÍ]N|INSTITUTO|SALA CUNA|COMPLEJO EDUCACIONAL' then 'COLEGIO'
    when p ~ 'PASARELA' then 'PASARELA'
    when p ~ 'BAJO NIVEL' then 'PASO BAJO NIVEL'
    when p in ('LOGROÑO 3980', 'LOGRONO 3980') then 'DOMICILIO EN CUSTODIA'
    else 'OTRO PUNTO FIJO'
  end
$$;

create or replace function tabla_servicios(p_desde timestamptz, p_hasta timestamptz)
returns table (tipo_ingreso text, tipo_reporte text, turno text, tipo_punto text, punto text, barrio text, uv int,
               novedad boolean, reportes int, servicios int)
language plpgsql stable security definer set search_path = public as $$
declare
  v_desde text := to_char(p_desde at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
  v_hasta text := to_char(p_hasta at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
begin
  if not coalesce(mi_rol() in ('administrador', 'jefatura', 'supervisor', 'operador', 'analista'), false) then
    raise exception 'Sin permiso' using errcode = '42501';
  end if;
  if p_hasta <= p_desde or p_hasta - p_desde > interval '400 days' then
    raise exception 'Periodo no válido (máximo 400 días)';
  end if;
  return query
  with base as (
    select upper(coalesce(nullif(a.datos#>>'{clasificacion,tipoIngreso}', ''), 'SIN TIPO DE INGRESO')) as ti,
           upper(coalesce(nullif(a.datos#>>'{clasificacion,tipoReporte}', ''), 'SIN TIPO DE REPORTE')) as tr,
           coalesce(upper(a.datos#>>'{clasificacion,tipoProcedimiento}'), 'SIN NOVEDAD') <> 'SIN NOVEDAD' as nov,
           coalesce(nullif(a.datos->>'patrullero', ''), '?') as h,
           a.datos->>'barrio' as ba,
           nullif(a.datos->>'unidadVecinal', '')::int as u,
           punto_fijo_normalizado(a.datos->>'direccion') as dir,
           (a.datos->>'creadoEn')::timestamptz at time zone 'America/Santiago' as t,
           a.id
      from archivo a
     where a.organizacion_id = mi_organizacion()
       and a.coleccion = 'reportes'
       and a.datos->>'origen' = 'planilla'
       and a.datos->>'creadoEn' >= v_desde and a.datos->>'creadoEn' < v_hasta
  ), con_turno as (
    select b.*,
           case when extract(hour from b.t) >= 7 and extract(hour from b.t) < 14 then 'PRIMER TURNO'
                when extract(hour from b.t) >= 14 and extract(hour from b.t) < 22 then 'SEGUNDO TURNO'
                else 'TERCER TURNO' end as tu,
           (case when extract(hour from b.t) < 7 then b.t - interval '1 day' else b.t end)::date as fd,
           case when b.tr = 'PUNTO ESTÁTICO' then coalesce(b.dir, 'SIN DIRECCIÓN') end as pf
      from base b
  ), con_clave as (
    select c.*, tipo_punto_fijo(c.pf) as tp,
           case
             when c.tr = 'PUNTO ESTÁTICO' and tipo_punto_fijo(c.pf) in ('METRO', 'DOMICILIO EN CUSTODIA')
               then concat_ws('|', 'P', c.pf, c.fd, c.tu)
             when c.tr = 'PUNTO ESTÁTICO' then concat_ws('|', 'P', c.pf, c.fd, c.tu, c.h)
             when c.tr ~ '^PATRULLA MIXTA|^PATRULLAJE MIXTO|FISCALIZACI|^SERVICIO |COPAMIENTO'
               then concat_ws('|', 'S', c.tr, c.fd, c.tu, c.h)
             else c.id
           end as clave
      from con_turno c
  ), marcados as (
    select k.*, row_number() over (partition by k.clave order by k.t, k.id) = 1 as primero
      from con_clave k
  )
  select m.ti, m.tr, m.tu, m.tp, m.pf, m.ba, m.u, m.nov,
         count(*)::int, count(*) filter (where m.primero)::int
    from marcados m
   group by m.ti, m.tr, m.tu, m.tp, m.pf, m.ba, m.u, m.nov;
end $$;

revoke all on function tabla_servicios(timestamptz, timestamptz) from public, anon;
grant execute on function tabla_servicios(timestamptz, timestamptz) to authenticated;
