-- Copa Argentina: habilitar la competición en la base.
--
-- La tabla partidos tenía un CHECK con cuatro competiciones fijas; sin esta ampliación
-- el importador falla con "violates check constraint partidos_competicion_check".
-- equipos.competiciones es un array de texto sin CHECK, así que no necesita cambios.

alter table public.partidos drop constraint if exists partidos_competicion_check;

alter table public.partidos add constraint partidos_competicion_check
  check (competicion = any (array[
    'liga'::text,
    'mundial'::text,
    'libertadores'::text,
    'sudamericana'::text,
    'copa_argentina'::text
  ]));

-- Verificación
select pg_get_constraintdef(oid) as def
  from pg_constraint
 where conrelid = 'public.partidos'::regclass
   and conname = 'partidos_competicion_check';
