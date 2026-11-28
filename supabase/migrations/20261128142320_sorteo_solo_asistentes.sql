-- Sorteo: los tickets de participación son solo para Asistentes.
--
-- Comunidad aliada deja de entrar al sorteo (entraba desde 20261127015203) y queda igual que Mentor,
-- Expositor, Sponsor y Staff: puede dar tickets con networking, pero no gana.
--
-- No borra ni cambia datos: sus check-ins y tickets siguen en scan_logs, solo dejan de contar. Solo
-- cambia el filtro de rol de draw_raffle respecto de 20261127015203; el resto es idéntico.

create or replace function public.draw_raffle(p_event_id uuid, p_prize text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  -- Espacios, tabs, saltos e invisibles (NBSP, ancho cero, marcas de dirección, rellenos Hangul que
  -- Unicode cuenta como letras) se reducen a un espacio: no cuentan como premio.
  v_prize text := btrim(regexp_replace(
    coalesce(p_prize, ''),
    '[\s ­ᅟᅠ᠎​-‏‪-‮⁠-⁤⠀ㅤ﻿ﾠ]+',
    ' ', 'g'));
  v_pick  record;
  v_name  text;
begin
  if not public.is_superadmin() then
    raise exception 'Solo un superadministrador puede sortear.' using errcode = '42501';
  end if;
  -- Exigir una letra o número descarta de una vez cualquier carácter invisible.
  if v_prize !~ '[[:alnum:]]' then
    raise exception 'Escribe el premio.' using errcode = '22023';
  end if;
  if length(v_prize) > 200 then
    raise exception 'El premio es demasiado largo (máximo 200 caracteres).' using errcode = '22023';
  end if;

  -- Un sorteo a la vez por evento: dos clics o dos pestañas no eligen a la misma persona.
  perform pg_advisory_xact_lock(hashtext('draw_raffle:' || p_event_id));

  with pool as (
    select t.registration_id as id, count(*)::int as tickets
    from public.raffle_tickets(p_event_id) t
    join public.registrations r on r.id = t.registration_id
    where r.status = 'CONFIRMED'
      and r.event_role = 'ATTENDEE'
      and r.user_id is not null
      and not exists (
        select 1 from public.raffle_winners w
        where w.event_id = p_event_id and w.registration_id = r.id
      )
    group by t.registration_id
    having bool_or(t.kind = 'checkin')
  )
  select pool.id, pool.tickets, (select count(*) from pool)::int as participants
  into v_pick
  from pool
  -- Muestreo exponencial: la chance de salir es proporcional a los tickets de cada persona.
  order by -ln(1 - random()) / pool.tickets
  limit 1;

  if not found then
    return jsonb_build_object('status', 'empty');
  end if;

  insert into public.raffle_winners (event_id, registration_id, prize, tickets)
  values (p_event_id, v_pick.id, v_prize, v_pick.tickets);

  select trim(coalesce(u.first_name, '') || ' ' || coalesce(u.last_name, '')) into v_name
  from public.registrations r
  join public.users u on u.id = r.user_id
  where r.id = v_pick.id;

  return jsonb_build_object(
    'status', 'ok',
    'registration_id', v_pick.id,
    'name', v_name,
    'tickets', v_pick.tickets,
    'participants', v_pick.participants
  );
end;
$$;
