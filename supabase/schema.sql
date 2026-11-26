-- Bastidores: estrutura do banco (Supabase / Postgres 15+).
-- Cole no SQL Editor do Supabase e execute. Pode ser executado mais de uma vez.
--
-- Modelo de segurança:
--   * visitante (anon): não lê nem escreve em tabela alguma; só pode chamar submit_diagnostic();
--   * usuário autenticado: não vê nada, a menos que esteja na tabela admins;
--   * equipe (admins): lê diagnósticos, marca como analisado, exclui, organiza dores e escopo.
--     As respostas enviadas não podem ser alteradas por ninguém pela API.

-- ---------------------------------------------------------------- tabelas
create table if not exists public.admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.diagnostics (
  id uuid primary key default gen_random_uuid(),
  client_ref uuid not null unique,
  protocol text not null unique,
  business_name text not null check (char_length(business_name) between 2 and 120),
  responsible_name text not null check (char_length(responsible_name) between 2 and 120),
  role text not null default '' check (char_length(role) <= 40),
  city text not null default '' check (char_length(city) <= 80),
  contact text not null default '' check (char_length(contact) <= 60),
  daily_volume text not null default '' check (char_length(daily_volume) <= 40),
  answers jsonb not null,
  started_at timestamptz not null,
  submitted_at timestamptz not null default now(),
  consent_at timestamptz not null default now(),
  reviewed boolean not null default false,
  team_notes text not null default '' check (char_length(team_notes) <= 4000)
);
create index if not exists diagnostics_submitted_idx on public.diagnostics (submitted_at desc);

create table if not exists public.themes (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 2 and 80),
  bucket text not null default 'a_definir'
    check (bucket in ('a_definir', 'essencial', 'importante', 'depois', 'fora')),
  note text not null default '' check (char_length(note) <= 2000),
  created_at timestamptz not null default now()
);
create unique index if not exists themes_name_idx on public.themes (lower(btrim(name)));

create table if not exists public.pains (
  id uuid primary key default gen_random_uuid(),
  diagnostic_id uuid not null references public.diagnostics (id) on delete cascade,
  question smallint not null check (question between 1 and 10),
  excerpt text not null check (char_length(btrim(excerpt)) between 1 and 4000),
  theme_id uuid references public.themes (id) on delete set null,
  important boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists pains_diagnostic_idx on public.pains (diagnostic_id);
create index if not exists pains_theme_idx on public.pains (theme_id);

-- ---------------------------------------------------------------- quem é da equipe
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.admins a where a.user_id = auth.uid());
$$;

-- ---------------------------------------------------------------- permissões
alter table public.admins enable row level security;
alter table public.diagnostics enable row level security;
alter table public.themes enable row level security;
alter table public.pains enable row level security;

-- o Supabase concede tudo por padrão; aqui retiramos e damos só o necessário
revoke all on public.admins, public.diagnostics, public.themes, public.pains from public, anon, authenticated;
grant select, delete on public.diagnostics to authenticated;
grant update (reviewed, team_notes) on public.diagnostics to authenticated;
grant select, insert, update, delete on public.themes, public.pains to authenticated;

drop policy if exists diagnostics_admin on public.diagnostics;
create policy diagnostics_admin on public.diagnostics for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

drop policy if exists themes_admin on public.themes;
create policy themes_admin on public.themes for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

drop policy if exists pains_admin on public.pains;
create policy pains_admin on public.pains for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

revoke all on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;

-- ---------------------------------------------------------------- envio público
create or replace function public.submit_diagnostic(payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ref uuid;
  v_identity jsonb;
  v_answers jsonb := '{}'::jsonb;
  v_name text;
  v_person text;
  v_started timestamptz;
  v_row public.diagnostics%rowtype;
  v_key text;
  v_text text;
  v_choice text;
  v_items jsonb;
  i int;
begin
  if payload is null or jsonb_typeof(payload) <> 'object' or octet_length(payload::text) > 120000 then
    raise exception 'validacao: Envio inválido ou grande demais.';
  end if;
  if coalesce(payload ->> 'website', '') <> '' then
    raise exception 'validacao: Envio recusado.';
  end if;

  begin
    v_ref := (payload ->> 'client_ref')::uuid;
  exception when others then
    raise exception 'validacao: Identificador do envio inválido.';
  end;
  if v_ref is null then
    raise exception 'validacao: Identificador do envio ausente.';
  end if;

  -- reenvio do mesmo diagnóstico (clique duplo, rede instável): devolve o protocolo já gravado
  select * into v_row from public.diagnostics d where d.client_ref = v_ref;
  if found then
    return jsonb_build_object('protocol', v_row.protocol, 'submitted_at', v_row.submitted_at);
  end if;

  if payload -> 'consent' is distinct from 'true'::jsonb then
    raise exception 'validacao: É preciso autorizar o uso das respostas.';
  end if;

  -- freio contra abuso: ajuste se for aplicar muitas entrevistas de uma vez
  if (select count(*) from public.diagnostics d where d.submitted_at > now() - interval '1 hour') >= 60 then
    raise exception 'limite: Recebemos muitos envios agora. Tente novamente em uma hora.';
  end if;

  v_identity := payload -> 'identity';
  if v_identity is null or jsonb_typeof(v_identity) <> 'object' then
    raise exception 'validacao: Identificação ausente.';
  end if;
  v_name := btrim(coalesce(v_identity ->> 'business_name', ''));
  v_person := btrim(coalesce(v_identity ->> 'responsible_name', ''));
  if char_length(v_name) not between 2 and 120 then
    raise exception 'validacao: Informe o nome do lava-jato.';
  end if;
  if char_length(v_person) not between 2 and 120 then
    raise exception 'validacao: Informe o nome do responsável.';
  end if;

  if payload -> 'answers' is null or jsonb_typeof(payload -> 'answers') <> 'object' then
    raise exception 'validacao: Respostas ausentes.';
  end if;

  -- só entram no banco as chaves conhecidas, já aparadas
  for i in 1..10 loop
    v_key := 'q' || i;
    v_text := btrim(coalesce(payload -> 'answers' -> v_key ->> 'text', ''), E' \t\r\n');
    if char_length(v_text) > 4000 then
      raise exception 'validacao: A resposta % passou de 4000 caracteres.', i;
    end if;

    if i = 9 then
      v_items := payload -> 'answers' -> v_key -> 'items';
      if v_items is null or jsonb_typeof(v_items) <> 'array' or jsonb_array_length(v_items) not between 1 and 3
        or char_length(btrim(coalesce(v_items ->> 0, ''))) < 3
        or exists (
          select 1 from jsonb_array_elements(v_items) e
          where jsonb_typeof(e) <> 'string' or char_length(e #>> '{}') > 300
        )
      then
        raise exception 'validacao: Revise a resposta 9.';
      end if;
      v_answers := v_answers || jsonb_build_object(v_key, jsonb_build_object('items', v_items));

    elsif i in (4, 6) then
      v_choice := coalesce(payload -> 'answers' -> v_key ->> 'choice', '');
      if (i = 4 and v_choice not in ('sim', 'nao')) or (i = 6 and v_choice not in ('sim', 'parcial', 'nao')) then
        raise exception 'validacao: Escolha uma opção na pergunta %.', i;
      end if;
      if char_length(v_text) < 3 and not (i = 4 and v_choice = 'nao') then
        raise exception 'validacao: Complete a resposta %.', i;
      end if;
      v_answers := v_answers || jsonb_build_object(v_key, jsonb_build_object('choice', v_choice, 'text', v_text));

    else
      if char_length(v_text) < 3 then
        raise exception 'validacao: Complete a resposta %.', i;
      end if;
      v_answers := v_answers || jsonb_build_object(v_key, jsonb_build_object('text', v_text));
    end if;
  end loop;

  begin
    v_started := (payload ->> 'started_at')::timestamptz;
  exception when others then
    v_started := null;
  end;
  if v_started is null or v_started > now() + interval '5 minutes' or v_started < now() - interval '90 days' then
    v_started := now();
  end if;

  insert into public.diagnostics (
    client_ref, protocol, business_name, responsible_name, role, city, contact, daily_volume, answers, started_at
  ) values (
    v_ref,
    'LJ-' || to_char(now() at time zone 'America/Sao_Paulo', 'YYMMDD') || '-'
      || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6)),
    v_name,
    v_person,
    left(btrim(coalesce(v_identity ->> 'role', '')), 40),
    left(btrim(coalesce(v_identity ->> 'city', '')), 80),
    left(btrim(coalesce(v_identity ->> 'contact', '')), 60),
    left(btrim(coalesce(v_identity ->> 'daily_volume', '')), 40),
    v_answers,
    v_started
  )
  on conflict (client_ref) do nothing;

  select * into v_row from public.diagnostics d where d.client_ref = v_ref;
  return jsonb_build_object('protocol', v_row.protocol, 'submitted_at', v_row.submitted_at);
end;
$$;

revoke all on function public.submit_diagnostic(jsonb) from public;
grant execute on function public.submit_diagnostic(jsonb) to anon, authenticated;

-- ---------------------------------------------------------------- liberar a equipe
-- Depois de criar o usuário em Authentication > Users, execute (trocando o e-mail):
--
--   insert into public.admins (user_id)
--   select id from auth.users where email = 'voce@suaempresa.com.br'
--   on conflict do nothing;
