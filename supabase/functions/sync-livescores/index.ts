import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

const URLS: Record<string, string> = {
  liga: 'https://www.promiedos.com.ar/league/liga-profesional/hc',
  mundial: 'https://www.promiedos.com.ar/league/fifa-world-cup/fjda',
  libertadores: 'https://www.promiedos.com.ar/league/libertadores/bac',
  sudamericana: 'https://www.promiedos.com.ar/league/conmebol-sudamericana/dij',
  copa_argentina: 'https://www.promiedos.com.ar/league/copa-argentina/gea',
}

// Promiedos → nombre canónico en BD (mismo diccionario que importar-fixture)
const ALIASES: Record<string, string> = {
  'central cordoba sde': 'central cordoba',
  'central cordoba santiago del estero': 'central cordoba',
  'deportivo riestra': 'riestra',
  'estudiantes de la plata': 'estudiantes',
  'estudiantes la plata': 'estudiantes',
  'estudiantes lp': 'estudiantes',
  'estudiantes de rio cuarto': 'estudiantes rc',
  'estudiantes rio cuarto': 'estudiantes rc',
  'gimnasia la plata': 'gimnasia lp',
  'gimnasia y esgrima la plata': 'gimnasia lp',
  'gimnasia de la plata': 'gimnasia lp',
  'gimnasia de mendoza': 'gimnasia mendoza',
  'gimnasia y esgrima mendoza': 'gimnasia mendoza',
  'gimnasia y esgrima de mendoza': 'gimnasia mendoza',
  'sarmiento junin': 'sarmiento',
  'sarmiento de junin': 'sarmiento',
  'talleres de cordoba': 'talleres',
  'union de santa fe': 'union',
  'union santa fe': 'union',
  'velez sarsfield': 'velez sarsfield',
  'newells old boys': "newells old boys",
}

// Clubes cuyo nombre visible en Promiedos pisa al de OTRO club que ya está en la base.
// Para estos se resuelve únicamente por url_name: Estudiantes de Buenos Aires (Copa Argentina)
// figura como "Estudiantes" a secas y enganchaba con Estudiantes de La Plata.
const SOLO_POR_URL_NAME = new Set([
  'estudiantes buenos aires',
])

// Margen para aceptar que un partido de Promiedos es el mismo que uno de la base.
// Cubre reprogramaciones (días) sin llegar a confundir dos cruces de distintas fases (meses).
const TOLERANCIA_DIAS = 21

function norm(s: string): string {
  return s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9 ]/g, '').replace(/\s+/g, ' ').trim()
}

// "22-10-2026 21:30" (hora de Argentina) → milisegundos, o null si no viene
function fechaDePromiedos(startTime: any): number | null {
  if (!startTime) return null
  const [fecha, hora] = String(startTime).split(' ')
  const [dd, mm, yyyy] = (fecha || '').split('-')
  if (!dd || !mm || !yyyy) return null
  const t = new Date(`${yyyy}-${mm}-${dd}T${hora || '00:00'}:00-03:00`).getTime()
  return Number.isFinite(t) ? t : null
}

// Busca el equipo en la base. Prioriza url_name de Promiedos ("gimnasia-mendoza") sobre el nombre
// visible, porque el nombre puede ser AMBIGUO: desde noviembre 2026 Promiedos llama "Gimnasia y
// Esgrima" tanto al de La Plata como al de Mendoza. url_name es distinto para cada club.
function matchEquipo(team: any, equipos: any[]): any | null {
  const candidatos: string[] = []
  const urlName = typeof team === 'object' ? team?.url_name : null
  const urlNorm = urlName ? norm(String(urlName).replace(/-/g, ' ')) : null
  if (urlNorm) candidatos.push(urlNorm)
  const nombre = typeof team === 'object' ? team?.name : team
  // El nombre visible solo se usa como respaldo, y nunca para los clubes ambiguos.
  if (nombre && !(urlNorm && SOLO_POR_URL_NAME.has(urlNorm))) candidatos.push(norm(nombre))

  for (const c of candidatos) {
    const target = ALIASES[c] || c
    const eq = equipos.find(e => norm(e.nombre) === target)
    if (eq) return eq
  }
  return null
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })

  try {
    const supabase = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    )

    let liga = 'mundial'
    try {
      const body = await req.json()
      if (body?.liga && URLS[body.liga]) liga = body.liga
    } catch {}

    const pageUrl = URLS[liga]
    const res = await fetch(pageUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      }
    })
    if (!res.ok) throw new Error(`Promiedos no disponible: ${res.status}`)
    const html = await res.text()
    const match = html.match(/id="__NEXT_DATA__"[^>]+>(\{[\s\S]+?\})<\/script>/)
    if (!match) throw new Error('No se encontró fixture')

    const data = JSON.parse(match[1])
    const filters: any[] = data?.props?.pageProps?.data?.games?.filters || []
    const leagueCode = pageUrl.split('/').pop() || ''

    // Buscar la ronda "latest" (activa)
    const filtersWithKey = filters.filter((f: any) => f.key && f.key !== 'latest')
    const latestFilter = filters.find((f: any) => f.key === 'latest')
    if (!filtersWithKey.length && !latestFilter) throw new Error('Sin fechas disponibles')

    // Para Mundial/Cups: traer todas las rondas con partidos próximos
    // Para Liga: solo la ronda "latest" (fecha en curso), NO la última del array
    // (esa puede ser la fecha final del torneo por numeración de Promiedos)
    const roundsToFetch = liga === 'liga'
      ? (latestFilter ? [latestFilter] : filtersWithKey.slice(-1))
      : filtersWithKey

    // Orden por id: si hay dos equipos con el mismo nombre, matchEquipo toma el original
    // (el más viejo), que es el que usan los partidos. Sin orden, Postgres devolvía a veces
    // el duplicado primero y el partido nunca se encontraba (River 26/08, Boca 15/09).
    const { data: equipos } = await supabase.from('equipos').select('id, nombre').order('id')
    if (!equipos?.length) throw new Error('No se pudieron leer equipos')

    const resultados: { partido: string; actualizado: boolean; motivo?: string }[] = []
    let actualizados = 0

    for (const f of roundsToFetch) {
      const apiUrl = `https://api.promiedos.com.ar/league/games/${leagueCode}/${f.key}`
      const apiRes = await fetch(apiUrl, {
        headers: { 'Accept': 'application/json', 'Origin': 'https://www.promiedos.com.ar', 'Referer': pageUrl }
      })
      if (!apiRes.ok) continue
      const apiData = await apiRes.json()
      const games: any[] = apiData?.games || []

      for (const game of games) {
        const homeName = game.teams?.[0]?.name
        const awayName = game.teams?.[1]?.name
        if (!homeName || !awayName) continue
        const localEq = matchEquipo(game.teams[0], equipos)
        const visEq = matchEquipo(game.teams[1], equipos)
        if (!localEq || !visEq) continue

        // Solo procesar partidos que están en juego o recién finalizados (para no machacar BD con partidos viejos)
        const statusEnum = game.status?.enum
        let estado = 'pendiente'
        if (statusEnum === 2) estado = 'en_juego'
        else if (statusEnum === 3 || statusEnum === 4) estado = 'finalizado'
        if (estado === 'pendiente') continue

        const scores = game.scores
        const golesLocal = (scores && scores[0] != null) ? Number(scores[0]) : null
        const golesVis = (scores && scores[1] != null) ? Number(scores[1]) : null
        const rawMin = game.game_time
        const minuto = estado === 'en_juego' && rawMin != null && rawMin !== '' ? String(rawMin) : null

        const mapGoles = (goals: any[]) => (goals || []).map(g => ({
          nombre: g.player_sname || g.player_name,
          minuto: g.time_to_display,
        }))
        const goleadores = {
          local: mapGoles(game.teams?.[0]?.goals),
          visitante: mapGoles(game.teams?.[1]?.goals),
        }

        // Buscar partido existente. OJO: el mismo par de equipos puede jugar varias veces en una
        // misma competición (fase de grupos + semifinal, por ejemplo Estudiantes y Flamengo en la
        // Libertadores 2026). Sin desempatar por fecha, el resultado del partido de grupos se
        // escribía encima de la semifinal y repartía puntos de un partido que no se había jugado.
        const { data: partidos } = await supabase
          .from('partidos').select('id, es_eliminatorio, goleadores, fecha_hora')
          .eq('equipo_local_id', localEq.id)
          .eq('equipo_visitante_id', visEq.id)
          .eq('competicion', liga)

        if (!partidos || partidos.length === 0) {
          resultados.push({ partido: `${homeName} vs ${awayName}`, actualizado: false, motivo: 'partido no encontrado' })
          continue
        }

        // Elegir el que más se acerque a la fecha que informa Promiedos, y SOLO aceptarlo si cae
        // dentro de la tolerancia. En las copas se piden todas las rondas, incluida la fase de
        // grupos: el Estudiantes 1-1 Flamengo del 29/04 se escribía sobre la semifinal del 15/10
        // (el único partido de ese cruce en la base) y repartía puntos de un partido no jugado.
        // La tolerancia es amplia para no romper reprogramaciones, que son de días, no de meses.
        const fechaGame = fechaDePromiedos(game.start_time)
        let partido = partidos[0]
        if (partidos.length > 1) {
          if (fechaGame == null) {
            resultados.push({ partido: `${homeName} vs ${awayName}`, actualizado: false, motivo: 'varios partidos posibles y sin fecha para desempatar' })
            continue
          }
          const distancia = (p: any) => Math.abs(new Date(p.fecha_hora).getTime() - fechaGame)
          partido = partidos.reduce((mejor: any, p: any) => distancia(p) < distancia(mejor) ? p : mejor, partidos[0])
        }
        if (fechaGame != null) {
          const dias = Math.abs(new Date(partido.fecha_hora).getTime() - fechaGame) / 86400000
          if (dias > TOLERANCIA_DIAS) {
            resultados.push({ partido: `${homeName} vs ${awayName}`, actualizado: false, motivo: `otro cruce entre los mismos equipos (${Math.round(dias)} días de diferencia)` })
            continue
          }
        }

        // Detectar ganador por penales (solo si finalizado + eliminatorio + score en penales)
        let ganadorPenalesId: number | null = null
        if (estado === 'finalizado' && partido.es_eliminatorio) {
          const penScores = game.penalty_scores || game.penalties
          if (Array.isArray(penScores) && penScores[0] != null && penScores[1] != null) {
            const penLocal = Number(penScores[0])
            const penVis = Number(penScores[1])
            if (penLocal > penVis) ganadorPenalesId = localEq.id
            else if (penVis > penLocal) ganadorPenalesId = visEq.id
          }
        }

        // No pisar goleadores con datos vacíos si ya teníamos algo cargado (evita perder goles por respuestas
        // incompletas de Promiedos cuando el partido sale de la ronda "actual")
        const nuevoTieneGoles = (goleadores.local?.length || 0) > 0 || (goleadores.visitante?.length || 0) > 0
        const existenteTieneGoles = (partido.goleadores?.local?.length || 0) > 0 || (partido.goleadores?.visitante?.length || 0) > 0
        const goleadoresFinal = (!nuevoTieneGoles && existenteTieneGoles) ? partido.goleadores : goleadores

        const updatePayload: any = {
          goles_local: golesLocal,
          goles_visitante: golesVis,
          estado,
          minuto,
          goleadores: goleadoresFinal,
        }
        if (ganadorPenalesId != null) updatePayload.ganador_penales_id = ganadorPenalesId

        const { error } = await supabase.from('partidos').update(updatePayload).eq('id', partido.id)

        if (error) {
          resultados.push({ partido: `${homeName} vs ${awayName}`, actualizado: false, motivo: error.message })
        } else {
          actualizados++
          resultados.push({ partido: `${homeName} vs ${awayName}`, actualizado: true })
        }
      }
    }

    return new Response(JSON.stringify({ ok: true, actualizados }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  } catch (err) {
    return new Response(JSON.stringify({ ok: false, error: String(err) }), {
      status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  }
})
