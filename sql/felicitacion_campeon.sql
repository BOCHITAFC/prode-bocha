-- Felicitacion al campeon al cerrar una edicion.
-- Al entrar, cada jugador ve una sola vez un cartel con el campeon de la ultima
-- edicion cerrada, con confeti en los colores del club del campeon.

-- 1) Colores de los clubes, para el confeti.
alter table public.equipos add column if not exists color1 text;
alter table public.equipos add column if not exists color2 text;

comment on column public.equipos.color1 is 'Color principal del club, para el confeti de la felicitacion.';
comment on column public.equipos.color2 is 'Color secundario del club.';

update public.equipos set color1 = c.c1, color2 = c.c2
  from (values
    (1,   '#2e6f3e', '#ffffff'),  -- Aldosivi
    (5,   '#d0021b', '#ffffff'),  -- Barracas Central
    (7,   '#0b3c8c', '#f5c518'),  -- Boca Juniors
    (8,   '#000000', '#ffffff'),  -- Central Cordoba
    (9,   '#f5e01f', '#1f6a36'),  -- Defensa y Justicia
    (10,  '#d0021b', '#ffffff'),  -- Estudiantes
    (11,  '#d0021b', '#ffffff'),  -- Estudiantes (RC)
    (12,  '#1b4fa0', '#ffffff'),  -- Gimnasia LP
    (15,  '#d0021b', '#ffffff'),  -- Independiente
    (18,  '#7b1430', '#ffffff'),  -- Lanus
    (19,  '#c8102e', '#000000'),  -- Newell's Old Boys
    (20,  '#8b2332', '#ffffff'),  -- Platense
    (21,  '#6fa8dc', '#ffffff'),  -- Racing Club
    (22,  '#111111', '#f5c518'),  -- Riestra
    (23,  '#d0021b', '#ffffff'),  -- River Plate
    (24,  '#f5c518', '#1b4fa0'),  -- Rosario Central
    (25,  '#1b4fa0', '#d0021b'),  -- San Lorenzo
    (27,  '#1b4fa0', '#ffffff'),  -- Talleres
    (29,  '#d0021b', '#ffffff'),  -- Union
    (30,  '#1b4fa0', '#ffffff'),  -- Velez Sarsfield
    (147, '#1b4fa0', '#ffffff'),  -- Belgrano
    (148, '#c8102e', '#1b4fa0'),  -- Tigre
    (150, '#d0021b', '#ffffff'),  -- Argentinos Juniors
    (151, '#d0021b', '#ffffff'),  -- Huracan
    (152, '#1f6a36', '#ffffff'),  -- Banfield
    (153, '#6fa8dc', '#ffffff'),  -- Atletico Tucuman
    (157, '#d0021b', '#ffffff'),  -- Instituto
    (161, '#1b4fa0', '#ffffff'),  -- Independiente Rivadavia
    (164, '#111111', '#ffffff'),  -- Gimnasia Mendoza
    (165, '#1b7a3a', '#ffffff')   -- Sarmiento
  ) as c(id, c1, c2)
 where public.equipos.id = c.id;

-- 2) Marca de "ya vi la felicitacion de esta edicion", por jugador.
--    Guarda el id de la ultima edicion cuyo cartel cerro. Va en profiles y no en
--    localStorage para que valga en cualquier dispositivo y no reaparezca.
alter table public.profiles
  add column if not exists felicitacion_vista_id integer references public.ediciones(id) on delete set null;

comment on column public.profiles.felicitacion_vista_id is 'Ultima edicion cuya felicitacion al campeon cerro este jugador.';

-- 3) Las ediciones ya cerradas no tienen que volver a anunciarse: se marcan como vistas.
update public.profiles
   set felicitacion_vista_id = (select max(id) from public.ediciones);

-- Verificacion
select e.nombre as club, e.color1, e.color2
  from public.equipos e
 where e.competiciones @> array['liga'] and e.color1 is null;
