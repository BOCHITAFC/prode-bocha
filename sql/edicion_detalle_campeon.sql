-- Detalle del campeon y del ultimo en cada edicion.
-- Los pronosticos se borran al cerrar la edicion, asi que las estadisticas hay que
-- guardarlas en ese momento: despues ya no se pueden recalcular.

alter table public.ediciones add column if not exists exactos integer;
alter table public.ediciones add column if not exists aciertos integer;

comment on column public.ediciones.exactos is 'Aciertos exactos del campeon, al cerrar la edicion.';
comment on column public.ediciones.aciertos is 'Aciertos totales del campeon, al cerrar la edicion.';

-- finalizar_edicion: ahora guarda tambien los puntos del ultimo (antes quedaban en
-- NULL, aunque la columna ya existia) y el desglose del campeon.
create or replace function public.finalizar_edicion(p_nombre text)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
DECLARE
  v_campeon record;
  v_ultimo record;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND is_admin = true) THEN
    RAISE EXCEPTION 'Solo el admin puede finalizar la edición';
  END IF;

  SELECT id, alias, puntos_total, aciertos_exactos, aciertos_total INTO v_campeon
  FROM public.tabla_posiciones
  ORDER BY puntos_total DESC, aciertos_exactos DESC
  LIMIT 1;

  SELECT id, alias, puntos_total INTO v_ultimo
  FROM public.tabla_posiciones
  ORDER BY puntos_total ASC, aciertos_exactos ASC
  LIMIT 1;

  INSERT INTO public.ediciones (nombre, campeon_user_id, puntos, exactos, aciertos, ultimo_user_id, puntos_ultimo)
  VALUES (p_nombre, v_campeon.id, v_campeon.puntos_total, v_campeon.aciertos_exactos,
          v_campeon.aciertos_total, v_ultimo.id, v_ultimo.puntos_total);

  DELETE FROM public.pronosticos;
  DELETE FROM public.partidos;
  UPDATE public.profiles SET puntos_historicos = 0;

  RETURN jsonb_build_object('campeon', v_campeon.alias, 'puntos', v_campeon.puntos_total);
END;
$function$;

revoke execute on function public.finalizar_edicion(text) from anon;

-- Verificacion: asi quedaria la edicion si se cerrara ahora mismo
select (select alias from public.tabla_posiciones order by puntos_total desc, aciertos_exactos desc limit 1) as campeon,
       (select puntos_total from public.tabla_posiciones order by puntos_total desc, aciertos_exactos desc limit 1) as puntos,
       (select aciertos_exactos from public.tabla_posiciones order by puntos_total desc, aciertos_exactos desc limit 1) as exactos,
       (select aciertos_total from public.tabla_posiciones order by puntos_total desc, aciertos_exactos desc limit 1) as aciertos,
       (select alias from public.tabla_posiciones order by puntos_total asc, aciertos_exactos asc limit 1) as ultimo,
       (select puntos_total from public.tabla_posiciones order by puntos_total asc, aciertos_exactos asc limit 1) as puntos_ultimo;
