-- Arregla el cierre de edicion desde el panel.
--
-- El rol `authenticator`, que es el que usa la app, carga la libreria `safeupdate`
-- (session_preload_libraries = supautils, safeupdate). Esa libreria rechaza cualquier
-- DELETE o UPDATE sin WHERE con el error "DELETE requires a WHERE clause".
-- finalizar_edicion tenia tres sentencias sin WHERE, asi que desde el panel siempre
-- fallaba; las ediciones anteriores se cerraron ejecutando SQL como postgres, que no
-- carga esa libreria, y por eso nunca se habia notado.
--
-- La correccion es agregar `where true`: hace exactamente lo mismo, pero deja
-- explicito que el borrado total es intencional, que es justamente lo que la libreria
-- quiere obligar a declarar.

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

  IF v_campeon.id IS NULL THEN
    RAISE EXCEPTION 'No hay posiciones todavía: no se puede cerrar la edición';
  END IF;

  SELECT id, alias, puntos_total INTO v_ultimo
  FROM public.tabla_posiciones
  ORDER BY puntos_total ASC, aciertos_exactos ASC
  LIMIT 1;

  INSERT INTO public.ediciones (nombre, campeon_user_id, puntos, exactos, aciertos, ultimo_user_id, puntos_ultimo)
  VALUES (p_nombre, v_campeon.id, v_campeon.puntos_total, v_campeon.aciertos_exactos,
          v_campeon.aciertos_total, v_ultimo.id, v_ultimo.puntos_total);

  -- `where true` por safeupdate: el borrado total es a proposito.
  DELETE FROM public.pronosticos WHERE true;
  DELETE FROM public.partidos WHERE true;
  UPDATE public.profiles SET puntos_historicos = 0 WHERE true;

  RETURN jsonb_build_object('campeon', v_campeon.alias, 'puntos', v_campeon.puntos_total);
END;
$function$;

revoke execute on function public.finalizar_edicion(text) from anon;

-- Control: que no queden otras funciones con el mismo problema
select p.proname as funcion
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public'
   and p.prosrc ~* '(delete\s+from\s+[a-z_.]+\s*;|update\s+[a-z_.]+\s+set\s+[^;]*;)'
   and p.prosrc !~* 'where'
 order by 1;
