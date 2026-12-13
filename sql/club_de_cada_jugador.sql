-- Club de cada jugador (hincha de).
-- Se muestra en Mi Perfil y en la ventana emergente del jugador.
-- Cada uno elige el suyo desde su perfil; la politica de UPDATE ya existente
-- ("Usuario edita su propio perfil", auth.uid() = id) alcanza, no hace falta
-- tocar RLS: es por fila, no por columna.

alter table public.profiles
  add column if not exists club_id integer references public.equipos(id) on delete set null;

comment on column public.profiles.club_id is 'Club del que es hincha el jugador. Se elige entre los equipos de la Liga.';

-- Carga inicial pedida por el dueño (13/12/2026)
update public.profiles set club_id = 23 where alias = 'Romita';  -- River Plate
update public.profiles set club_id = 7  where alias = 'Gonza';   -- Boca Juniors
update public.profiles set club_id = 21 where alias = 'Nico';    -- Racing Club
update public.profiles set club_id = 15 where alias = 'Zamu';    -- Independiente (Andru)

-- Verificacion
select p.alias, e.nombre as club, (e.escudo_url is not null) as tiene_escudo
  from public.profiles p
  left join public.equipos e on e.id = p.club_id
 order by p.alias;
