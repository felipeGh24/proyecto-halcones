-- =====================================================================
-- 0031 · Resumen liviano de la Planilla central
--
-- El archivo guarda cada registro completo (~1 KB de JSON). Con 84 mil registros, cada consulta que recorría la
-- planilla entera leía ~170 MB y tardaba ~10 s en el servidor (más que el tiempo máximo de una consulta).
-- planilla_resumen tiene solo lo que usan los mapas, la tabla de servicios y las fichas (~150 bytes por registro),
-- se mantiene sola con un disparador sobre el archivo, y no guarda textos libres ni datos de vecinos.
-- Solo se lee por funciones (sin acceso directo).
-- =====================================================================

create table if not exists planilla_resumen (
  id text primary key,
  organizacion_id uuid not null,
  t timestamptz not null,
  lat double precision,
  lng double precision,
  aproximada boolean not null default false,
  uv int,
  barrio text,
  tipo_ingreso text,
  tipo_reporte text,
  tipo text,
  estado text,
  novedad boolean not null,
  direccion text,
  dir_norm text,
  patrullero text
);
create index if not exists planilla_resumen_org_t on planilla_resumen (organizacion_id, t);
create index if not exists planilla_resumen_org_dir on planilla_resumen (organizacion_id, dir_norm);
alter table planilla_resumen enable row level security;
revoke all on planilla_resumen from public, anon, authenticated;

create or replace function resumen_planilla_fila(a archivo) returns planilla_resumen
language sql immutable set search_path = public as $$
  select row(
    a.id, a.organizacion_id, (a.datos->>'creadoEn')::timestamptz,
    case when jsonb_typeof(a.datos->'ubicacion') = 'object' then (a.datos#>>'{ubicacion,lat}')::double precision end,
    case when jsonb_typeof(a.datos->'ubicacion') = 'object' then (a.datos#>>'{ubicacion,lng}')::double precision end,
    coalesce((a.datos->>'ubicacionAproximada')::boolean, false),
    nullif(a.datos->>'unidadVecinal', '')::int,
    a.datos->>'barrio',
    upper(nullif(a.datos#>>'{clasificacion,tipoIngreso}', '')),
    upper(nullif(a.datos#>>'{clasificacion,tipoReporte}', '')),
    a.datos#>>'{clasificacion,tipoProcedimiento}',
    a.datos#>>'{clasificacion,estado}',
    coalesce(upper(a.datos#>>'{clasificacion,tipoProcedimiento}'), 'SIN NOVEDAD') <> 'SIN NOVEDAD',
    a.datos->>'direccion',
    direccion_comparable(a.datos->>'direccion'),
    nullif(a.datos->>'patrullero', '')
  )::planilla_resumen
$$;

create or replace function sincronizar_planilla_resumen() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op in ('UPDATE', 'DELETE') and old.coleccion = 'reportes' then
    delete from planilla_resumen where id = old.id and organizacion_id = old.organizacion_id;
  end if;
  if tg_op in ('INSERT', 'UPDATE') and new.coleccion = 'reportes' and new.datos->>'origen' = 'planilla' and new.datos ? 'creadoEn' then
    insert into planilla_resumen select (resumen_planilla_fila(new)).*
    on conflict (id) do update set
      organizacion_id = excluded.organizacion_id, t = excluded.t, lat = excluded.lat, lng = excluded.lng, aproximada = excluded.aproximada,
      uv = excluded.uv, barrio = excluded.barrio, tipo_ingreso = excluded.tipo_ingreso, tipo_reporte = excluded.tipo_reporte,
      tipo = excluded.tipo, estado = excluded.estado, novedad = excluded.novedad, direccion = excluded.direccion,
      dir_norm = excluded.dir_norm, patrullero = excluded.patrullero;
  end if;
  return null;
end $$;

drop trigger if exists archivo_planilla_resumen on archivo;
create trigger archivo_planilla_resumen after insert or update or delete on archivo
  for each row execute function sincronizar_planilla_resumen();

-- Carga inicial (en producción se hizo por meses: de una vez pasa el tiempo máximo del servidor).
insert into planilla_resumen
select (resumen_planilla_fila(a)).* from archivo a
 where a.coleccion = 'reportes' and a.datos->>'origen' = 'planilla' and a.datos ? 'creadoEn'
on conflict (id) do nothing;

-- ---------- Funciones sobre el resumen ----------

create or replace function puntos_planilla_lote(p_desde timestamptz default now() - interval '1 year') returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_array(r.id, r.t, round(r.lat::numeric, 5), round(r.lng::numeric, 5), r.uv, r.barrio, r.tipo, r.estado, r.tipo_reporte)), '[]'::jsonb)
    from planilla_resumen r
   where r.organizacion_id = mi_organizacion()
     and coalesce(mi_rol() in ('administrador', 'jefatura', 'supervisor', 'operador', 'analista'), false)
     and r.lat is not null
     and r.t >= p_desde
$$;

create or replace function puntos_planilla(p_desde timestamptz default now() - interval '1 year')
returns table (t timestamptz, lat double precision, lng double precision, uv int, barrio text, tipo text, estado text, novedad boolean)
language sql stable security definer set search_path = public as $$
  select r.t, round(r.lat::numeric, 4)::double precision, round(r.lng::numeric, 4)::double precision, r.uv, r.barrio, r.tipo, r.estado, r.novedad
    from planilla_resumen r
   where r.organizacion_id = mi_organizacion()
     and coalesce(mi_rol() in ('administrador', 'jefatura', 'supervisor', 'operador', 'analista'), false)
     and r.lat is not null
     and r.t >= p_desde
$$;

create or replace function antecedentes_planilla(p_lat double precision, p_lng double precision, p_direccion text default '', p_metros int default 60, p_limite int default 20)
returns table (en timestamptz, tipo text, estado text, direccion text, exacta boolean)
language sql stable security definer set search_path = public as $$
  select r.t, r.tipo, r.estado, r.direccion, not r.aproximada
    from planilla_resumen r
   where r.organizacion_id = mi_organizacion()
     and es_central()
     and r.novedad
     and r.lat is not null
     and (
       (not r.aproximada
        and sqrt(power((r.lat - p_lat) * 111000, 2) + power((r.lng - p_lng) * 93000, 2)) <= greatest(10, least(p_metros, 300)))
       or (length(direccion_comparable(p_direccion)) >= 6 and r.dir_norm = direccion_comparable(p_direccion))
     )
   order by r.t desc
   limit greatest(1, least(p_limite, 50))
$$;

create or replace function ficha_planilla(p_id text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_rol text := mi_rol();
  v_org uuid := mi_organizacion();
  d jsonb;
  r planilla_resumen;
  v_anteriores jsonb;
  v_textos boolean;
begin
  if not coalesce(v_rol in ('administrador', 'jefatura', 'supervisor', 'operador', 'analista'), false) then
    raise exception 'Sin permiso' using errcode = '42501';
  end if;
  v_textos := v_rol <> 'analista';
  select * into r from planilla_resumen where id = p_id and organizacion_id = v_org;
  if r.id is null then return null; end if;
  select a.datos into d from archivo a where a.organizacion_id = v_org and a.coleccion = 'reportes' and a.id = p_id;

  select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'en', x.t, 'tipo', x.tipo, 'tipoReporte', x.tipo_reporte, 'estado', x.estado, 'direccion', x.direccion) order by x.t desc), '[]'::jsonb)
    into v_anteriores
    from (
      select * from planilla_resumen a
       where a.organizacion_id = v_org and a.id <> p_id and a.t >= now() - interval '2 years'
         and ((coalesce(r.dir_norm, '') <> '' and a.dir_norm = r.dir_norm)
              or (r.lat is not null and not r.aproximada and not a.aproximada
                  and abs(a.lat - r.lat) < 0.00036 and abs(a.lng - r.lng) < 0.00043))
       order by a.t desc
       limit 15
    ) x;

  return jsonb_build_object(
    'id', p_id, 'en', r.t, 'direccion', r.direccion, 'lugar', d#>>'{clasificacion,lugar}', 'barrio', r.barrio, 'uv', r.uv,
    'tipoIngreso', r.tipo_ingreso, 'tipoReporte', r.tipo_reporte, 'tipo', r.tipo, 'estado', r.estado,
    'turno', d->>'turnoPlanilla', 'horaTermino', d->>'horaTerminoPlanilla', 'aproximada', r.aproximada,
    'ubicacion', case when r.lat is null then null else jsonb_build_object('lat', r.lat, 'lng', r.lng) end,
    'descripcion', case when v_textos then d->>'observaciones' end,
    'halcon', case when v_textos then r.patrullero end,
    'anteriores', v_anteriores);
end $$;

create or replace function tabla_servicios(p_desde timestamptz, p_hasta timestamptz)
returns table (tipo_ingreso text, tipo_reporte text, turno text, tipo_punto text, punto text, barrio text, uv int,
               novedad boolean, reportes int, servicios int)
language plpgsql stable security definer set search_path = public as $$
begin
  if not coalesce(mi_rol() in ('administrador', 'jefatura', 'supervisor', 'operador', 'analista'), false) then
    raise exception 'Sin permiso' using errcode = '42501';
  end if;
  if p_hasta <= p_desde or p_hasta - p_desde > interval '400 days' then
    raise exception 'Periodo no válido (máximo 400 días)';
  end if;
  return query
  with base as (
    select coalesce(r.tipo_ingreso, 'SIN TIPO DE INGRESO') as ti,
           coalesce(r.tipo_reporte, 'SIN TIPO DE REPORTE') as tr,
           r.novedad as nov,
           coalesce(r.patrullero, '?') as h,
           r.barrio as ba,
           r.uv as u,
           punto_fijo_normalizado(r.direccion) as dir,
           r.t at time zone 'America/Santiago' as t,
           r.id
      from planilla_resumen r
     where r.organizacion_id = mi_organizacion()
       and r.t >= p_desde and r.t < p_hasta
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

revoke all on function puntos_planilla_lote(timestamptz) from public, anon;
grant execute on function puntos_planilla_lote(timestamptz) to authenticated;
