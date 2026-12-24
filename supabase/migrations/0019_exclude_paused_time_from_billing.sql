-- Corrige cobro doble tras pausar: el tiempo en pausa se estaba cobrando.
-- Al reanudar solo se corria target_end_at, y el cobro se calcula desde started_at.
-- Ahora se corren los dos, asi la duracion cobrada excluye las pausas.
-- Efecto visible: la hora de "Inicio" avanza lo que duro la pausa.

create or replace function public.resume_session(
  p_session_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_session public.sessions%rowtype;
  v_now timestamptz := timezone('utc', clock_timestamp());
  v_pause_interval interval;
begin
  if auth.uid() is null then
    raise exception 'No autenticado';
  end if;

  select * into v_session
  from public.sessions
  where id = p_session_id;

  if not found then
    raise exception 'Sesion no encontrada';
  end if;

  if v_session.status = 'active' then
    return v_session.id;
  end if;

  if v_session.status <> 'paused' then
    raise exception 'Solo una sesion pausada se puede reanudar';
  end if;

  v_pause_interval := greatest(v_now - coalesce(v_session.paused_at, v_now), interval '0 seconds');

  update public.sessions
  set
    status = 'active',
    paused_at = null,
    started_at = started_at + v_pause_interval,
    target_end_at = target_end_at + v_pause_interval,
    updated_at = v_now
  where id = v_session.id;

  return v_session.id;
end;
$$;

create or replace function public.resume_brinca_session(
  p_session_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_session public.brinca_sessions%rowtype;
  v_now timestamptz := timezone('utc', clock_timestamp());
  v_pause_interval interval;
begin
  if auth.uid() is null then
    raise exception 'No autenticado';
  end if;

  select * into v_session
  from public.brinca_sessions
  where id = p_session_id;

  if not found then
    raise exception 'Sesion de Brinca no encontrada';
  end if;

  if v_session.status = 'active' then
    return v_session.id;
  end if;

  if v_session.status <> 'paused' then
    raise exception 'Solo una sesion pausada se puede reanudar';
  end if;

  v_pause_interval := greatest(v_now - coalesce(v_session.paused_at, v_now), interval '0 seconds');

  update public.brinca_sessions
  set
    status = 'active',
    paused_at = null,
    started_at = started_at + v_pause_interval,
    target_end_at = target_end_at + v_pause_interval,
    updated_at = v_now
  where id = v_session.id;

  return v_session.id;
end;
$$;
