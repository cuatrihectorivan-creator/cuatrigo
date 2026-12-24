-- Tarifas de combo configurables (antes fijas dentro de las funciones de cobro).
-- Los valores iniciales son los mismos de 0017, por lo que el cobro no cambia.
-- La tarifa se lee al cerrar la sesion, igual que la tarifa de cada moto.

create table if not exists public.combo_settings (
  id boolean primary key default true check (id = true),
  moto_minutes integer not null default 15 check (moto_minutes > 0),
  moto_price_cop integer not null default 8000 check (moto_price_cop > 0),
  brinca_minutes integer not null default 15 check (brinca_minutes > 0),
  brinca_price_cop integer not null default 5000 check (brinca_price_cop > 0),
  updated_at timestamptz not null default timezone('utc', now())
);

insert into public.combo_settings (id) values (true) on conflict (id) do nothing;

alter table public.combo_settings enable row level security;

drop policy if exists "Combo settings select for authenticated" on public.combo_settings;
create policy "Combo settings select for authenticated"
  on public.combo_settings
  for select
  to authenticated
  using (true);

grant select on public.combo_settings to authenticated;

create or replace function public.update_combo_settings(
  p_moto_minutes integer,
  p_moto_price_cop integer,
  p_brinca_minutes integer,
  p_brinca_price_cop integer
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null or not public.is_admin() then
    raise exception 'Solo admin puede editar la tarifa de combos';
  end if;

  update public.combo_settings
  set
    moto_minutes = p_moto_minutes,
    moto_price_cop = p_moto_price_cop,
    brinca_minutes = p_brinca_minutes,
    brinca_price_cop = p_brinca_price_cop,
    updated_at = timezone('utc', clock_timestamp())
  where id;

  return true;
end;
$$;

revoke execute on function public.update_combo_settings(integer, integer, integer, integer) from public, anon;
grant execute on function public.update_combo_settings(integer, integer, integer, integer) to authenticated;

create or replace function public.stop_session(
  p_session_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_combo public.combo_settings%rowtype;
  v_session public.sessions%rowtype;
  v_atv public.atvs%rowtype;
  v_now timestamptz := timezone('utc', clock_timestamp());
  v_effective_end timestamptz;
  v_minutes_used integer;
  v_minutes_billed integer;
  v_amount integer;
  v_is_combo boolean := false;
  v_base_minutes integer;
  v_base_price_cop integer;
begin
  select * into strict v_combo from public.combo_settings where id;

  if auth.uid() is null then
    raise exception 'No autenticado';
  end if;

  select * into v_session
  from public.sessions
  where id = p_session_id;

  if not found then
    raise exception 'Sesion no encontrada';
  end if;

  if v_session.status in ('completed', 'cancelled') then
    return v_session.id;
  end if;

  select * into v_atv
  from public.atvs
  where id = v_session.atv_id;

  select exists (
    select 1
    from public.combos c
    where c.moto_session_id = v_session.id
      and c.status <> 'cancelled'
  )
  into v_is_combo;

  if v_is_combo then
    v_base_minutes := v_combo.moto_minutes;
    v_base_price_cop := v_combo.moto_price_cop;
  else
    v_base_minutes := v_atv.base_minutes;
    v_base_price_cop := v_atv.base_price_cop;
  end if;

  if v_session.status = 'paused' then
    v_effective_end := coalesce(v_session.paused_at, v_now);
  else
    v_effective_end := v_now;
  end if;

  -- Tope duro para nunca sobrepasar el tiempo contratado.
  v_effective_end := greatest(v_session.started_at, least(v_effective_end, v_session.target_end_at));

  v_minutes_used := ceil(extract(epoch from (v_effective_end - v_session.started_at)) / 60.0)::integer;
  v_minutes_billed := public.calculate_billed_minutes(v_base_minutes, v_minutes_used);
  v_amount := public.calculate_amount_cop(v_base_minutes, v_base_price_cop, v_minutes_used);

  update public.sessions
  set
    status = 'completed',
    ended_at = v_effective_end,
    paused_at = null,
    minutes_billed = v_minutes_billed,
    amount_cop = v_amount,
    updated_at = v_now
  where id = v_session.id;

  return v_session.id;
end;
$$;

create or replace function public.refresh_expired_sessions()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_combo public.combo_settings%rowtype;
  v_now timestamptz := timezone('utc', clock_timestamp());
  v_count integer := 0;
begin
  select * into strict v_combo from public.combo_settings where id;

  update public.sessions
  set
    status = 'completed',
    ended_at = greatest(target_end_at, started_at),
    paused_at = null,
    minutes_billed = public.calculate_billed_minutes(
      case
        when exists (
          select 1
          from public.combos c
          where c.moto_session_id = public.sessions.id
            and c.status <> 'cancelled'
        ) then v_combo.moto_minutes
        else atvs.base_minutes
      end,
      ceil(extract(epoch from (greatest(target_end_at, started_at) - started_at)) / 60.0)::integer
    ),
    amount_cop = public.calculate_amount_cop(
      case
        when exists (
          select 1
          from public.combos c
          where c.moto_session_id = public.sessions.id
            and c.status <> 'cancelled'
        ) then v_combo.moto_minutes
        else atvs.base_minutes
      end,
      case
        when exists (
          select 1
          from public.combos c
          where c.moto_session_id = public.sessions.id
            and c.status <> 'cancelled'
        ) then v_combo.moto_price_cop
        else atvs.base_price_cop
      end,
      ceil(extract(epoch from (greatest(target_end_at, started_at) - started_at)) / 60.0)::integer
    ),
    updated_at = v_now
  from public.atvs
  where
    public.sessions.atv_id = public.atvs.id
    and public.sessions.status = 'active'
    and public.sessions.target_end_at <= v_now;

  get diagnostics v_count = row_count;

  insert into public.notification_queue (session_id, kind, payload)
  select
    s.id,
    'session_expired',
    jsonb_build_object('session_id', s.id, 'atv_id', s.atv_id, 'target_end_at', s.target_end_at)
  from public.sessions s
  where s.status = 'completed'
    and s.ended_at = greatest(s.target_end_at, s.started_at)
    and s.target_end_at <= v_now
  on conflict (session_id) do nothing;

  return v_count;
end;
$$;

create or replace function public.stop_brinca_session(
  p_session_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_combo public.combo_settings%rowtype;
  v_session public.brinca_sessions%rowtype;
  v_now timestamptz := timezone('utc', clock_timestamp());
  v_effective_end timestamptz;
  v_minutes_used integer;
  v_minutes_billed integer;
  v_amount integer;
  v_is_combo boolean := false;
  v_base_minutes integer;
  v_base_price_cop integer;
begin
  select * into strict v_combo from public.combo_settings where id;

  if auth.uid() is null then
    raise exception 'No autenticado';
  end if;

  select * into v_session
  from public.brinca_sessions
  where id = p_session_id;

  if not found then
    raise exception 'Sesion de Brinca no encontrada';
  end if;

  if v_session.status in ('completed', 'cancelled') then
    return v_session.id;
  end if;

  select exists (
    select 1
    from public.combos c
    where c.brinca_session_id = v_session.id
      and c.status <> 'cancelled'
  )
  into v_is_combo;

  if v_is_combo then
    v_base_minutes := v_combo.brinca_minutes;
    v_base_price_cop := v_combo.brinca_price_cop;
  else
    v_base_minutes := v_session.base_minutes;
    v_base_price_cop := v_session.base_price_cop;
  end if;

  if v_session.status = 'paused' then
    v_effective_end := coalesce(v_session.paused_at, v_now);
  else
    v_effective_end := v_now;
  end if;

  -- Tope duro para nunca sobrepasar el tiempo contratado.
  v_effective_end := greatest(v_session.started_at, least(v_effective_end, v_session.target_end_at));

  v_minutes_used := ceil(extract(epoch from (v_effective_end - v_session.started_at)) / 60.0)::integer;
  v_minutes_billed := public.calculate_billed_minutes(v_base_minutes, v_minutes_used);
  v_amount := public.calculate_amount_cop(v_base_minutes, v_base_price_cop, v_minutes_used);

  update public.brinca_sessions
  set
    status = 'completed',
    ended_at = v_effective_end,
    paused_at = null,
    minutes_billed = v_minutes_billed,
    amount_cop = v_amount,
    updated_at = v_now
  where id = v_session.id;

  return v_session.id;
end;
$$;

create or replace function public.refresh_expired_brinca_sessions()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_combo public.combo_settings%rowtype;
  v_now timestamptz := timezone('utc', clock_timestamp());
  v_count integer := 0;
begin
  select * into strict v_combo from public.combo_settings where id;

  update public.brinca_sessions
  set
    status = 'completed',
    ended_at = greatest(target_end_at, started_at),
    paused_at = null,
    minutes_billed = public.calculate_billed_minutes(
      case
        when exists (
          select 1
          from public.combos c
          where c.brinca_session_id = public.brinca_sessions.id
            and c.status <> 'cancelled'
        ) then v_combo.brinca_minutes
        else base_minutes
      end,
      ceil(extract(epoch from (greatest(target_end_at, started_at) - started_at)) / 60.0)::integer
    ),
    amount_cop = public.calculate_amount_cop(
      case
        when exists (
          select 1
          from public.combos c
          where c.brinca_session_id = public.brinca_sessions.id
            and c.status <> 'cancelled'
        ) then v_combo.brinca_minutes
        else base_minutes
      end,
      case
        when exists (
          select 1
          from public.combos c
          where c.brinca_session_id = public.brinca_sessions.id
            and c.status <> 'cancelled'
        ) then v_combo.brinca_price_cop
        else base_price_cop
      end,
      ceil(extract(epoch from (greatest(target_end_at, started_at) - started_at)) / 60.0)::integer
    ),
    updated_at = v_now
  where
    status = 'active'
    and target_end_at <= v_now;

  get diagnostics v_count = row_count;
  return v_count;
end;
$$;
