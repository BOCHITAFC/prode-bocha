-- Import diario de la Copa Argentina.
--
-- IMPORTANTE: correr esto SOLO cuando Promiedos ya muestre la edición nueva (enero).
-- Mientras siga mostrando la edición 2026 (final: Boca 3-0 Platense, 02/12/2026), el import
-- traería los partidos ya jugados de esa edición al fixture del prode nuevo.
--
-- Va a las 06:15 para no pisarse con los otros tres imports (06:00 liga, 06:05 libertadores,
-- 06:10 sudamericana). Corrían los tres juntos y una lectura de equipos que falló mientras
-- competían creó 15 equipos duplicados el 11 y 12/09/2026.

select cron.schedule(
  'importar-copa-argentina-diario',
  '15 6 * * *',
  $$
  SELECT net.http_post(
    url := 'https://yxittbyjbdyyyicmtunm.supabase.co/functions/v1/importar-fixture',
    headers := '{"Content-Type":"application/json"}'::jsonb,
    body := '{"competicion":"copa_argentina"}'::jsonb,
    timeout_milliseconds := 25000
  );
  $$
);

-- Verificación
select jobid, jobname, schedule, active from cron.job order by jobid;
