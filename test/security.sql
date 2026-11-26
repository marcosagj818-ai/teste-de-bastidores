-- Testes de segurança e validação do banco. Qualquer falha interrompe com erro.
\set ON_ERROR_STOP on
\set QUIET on
create schema if not exists t;

create or replace function t.payload(ref uuid default gen_random_uuid()) returns jsonb language sql as $$
  select jsonb_build_object(
    'client_ref', ref, 'started_at', now() - interval '8 minutes', 'consent', true, 'website', '',
    'identity', jsonb_build_object('business_name', '  Lava Teste  ', 'responsible_name', 'Ana', 'role', 'Gerente',
                                   'city', 'Campinas', 'contact', '', 'daily_volume', 'Até 10'),
    'answers', jsonb_build_object(
      'q1', '{"text":"Chega e anota"}'::jsonb, 'q2', '{"text":"Fila"}'::jsonb, 'q3', '{"text":"Cobrar"}'::jsonb,
      'q4', '{"choice":"sim","text":"Perdi cliente"}'::jsonb, 'q5', '{"text":"Caderno"}'::jsonb,
      'q6', '{"choice":"nao","text":"Gaveta"}'::jsonb, 'q7', '{"text":"Celular"}'::jsonb,
      'q8', '{"text":"Memória"}'::jsonb, 'q9', '{"items":["Fila","Fiado"]}'::jsonb,
      'q10', '{"text":"Ordem dos carros","extra":"ignorado"}'::jsonb, 'q99', '{"text":"intruso"}'::jsonb
    ));
$$;

create or replace function t.must_fail(stmt text, label text) returns void language plpgsql as $$
begin
  begin
    execute stmt;
  exception when others then
    raise notice 'ok   %  (%)', label, sqlerrm;
    return;
  end;
  raise exception 'FALHOU: % deveria ter sido recusado', label;
end $$;

create or replace function t.check(cond boolean, label text) returns void language plpgsql as $$
begin
  if cond is not true then raise exception 'FALHOU: %', label; end if;
  raise notice 'ok   %', label;
end $$;
grant usage on schema t to anon, authenticated;

insert into auth.users (id, email, encrypted_password) values
  ('11111111-1111-1111-1111-111111111111', 'equipe@teste.local', crypt('senha-de-teste-123', gen_salt('bf'))),
  ('22222222-2222-2222-2222-222222222222', 'intruso@teste.local', crypt('senha-de-teste-123', gen_salt('bf')))
on conflict do nothing;
insert into public.admins values ('11111111-1111-1111-1111-111111111111') on conflict do nothing;

-- ---------- visitante
set role anon;
select t.check((public.submit_diagnostic(t.payload('aaaaaaaa-0000-0000-0000-000000000001')) ->> 'protocol') like 'LJ-%', 'visitante envia e recebe protocolo');
select t.check(
  public.submit_diagnostic(t.payload('aaaaaaaa-0000-0000-0000-000000000001'))
  = public.submit_diagnostic(t.payload('aaaaaaaa-0000-0000-0000-000000000001')), 'reenvio devolve o mesmo protocolo');
select t.must_fail('select * from public.diagnostics', 'visitante não lê diagnósticos');
select t.must_fail($q$insert into public.diagnostics (client_ref, protocol, business_name, responsible_name, answers, started_at) values (gen_random_uuid(),'x','xx','yy','{}',now())$q$, 'visitante não insere direto na tabela');
select t.must_fail('delete from public.diagnostics', 'visitante não exclui');
select t.must_fail('select * from public.admins', 'visitante não lê a lista da equipe');
select t.must_fail('select * from public.themes', 'visitante não lê temas');
select t.must_fail('select * from public.pains', 'visitante não lê dores');
select t.must_fail('select public.is_admin()', 'visitante não chama is_admin');

select t.must_fail($q$select public.submit_diagnostic(t.payload() || '{"consent":false}')$q$, 'sem consentimento');
select t.must_fail($q$select public.submit_diagnostic(t.payload() #- '{consent}')$q$, 'consentimento ausente');
select t.must_fail($q$select public.submit_diagnostic(t.payload() || '{"website":"spam"}')$q$, 'armadilha de robô');
select t.must_fail($q$select public.submit_diagnostic(jsonb_set(t.payload(), '{identity,business_name}', '" "'))$q$, 'nome vazio');
select t.must_fail($q$select public.submit_diagnostic(t.payload() #- '{answers,q3}')$q$, 'pergunta faltando');
select t.must_fail($q$select public.submit_diagnostic(jsonb_set(t.payload(), '{answers,q4,choice}', '"talvez"'))$q$, 'opção inválida');
select t.must_fail($q$select public.submit_diagnostic(jsonb_set(t.payload(), '{answers,q9,items}', '[]'))$q$, 'três problemas vazio');
select t.must_fail($q$select public.submit_diagnostic(jsonb_set(t.payload(), '{answers,q9,items}', '["abc",{"a":1}]'))$q$, 'item que não é texto');
select t.must_fail($q$select public.submit_diagnostic(jsonb_set(t.payload(), '{answers,q1,text}', to_jsonb(repeat('a', 4001))))$q$, 'texto longo demais');
select t.must_fail($q$select public.submit_diagnostic('[]'::jsonb)$q$, 'formato errado');
reset role;

-- ---------- conta autenticada que NÃO é da equipe (cadastro aberto não pode vazar nada)
set role authenticated;
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
select t.check(public.is_admin() = false, 'intruso não é admin');
select t.check((select count(*) from public.diagnostics) = 0, 'intruso não vê diagnósticos');
select t.must_fail($q$insert into public.themes (name) values ('invasor')$q$, 'intruso não cria tema');
select t.must_fail($q$insert into public.admins values ('22222222-2222-2222-2222-222222222222')$q$, 'intruso não se promove');
with d as (delete from public.diagnostics returning 1) select t.check((select count(*) from d) = 0, 'intruso não exclui nada');

-- ---------- equipe
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select t.check(public.is_admin(), 'equipe reconhecida');
select t.check((select count(*) from public.diagnostics) = 1, 'equipe vê o diagnóstico (sem duplicata)');
select t.check((select business_name from public.diagnostics) = 'Lava Teste', 'texto aparado antes de gravar');
select t.check((select not (answers ? 'q99') and not (answers -> 'q10' ? 'extra') from public.diagnostics), 'chaves desconhecidas descartadas');
update public.diagnostics set reviewed = true;
select t.check((select reviewed from public.diagnostics), 'equipe marca como analisado');
select t.must_fail($q$update public.diagnostics set answers = '{}'$q$, 'nem a equipe altera respostas enviadas');
insert into public.themes (name) values ('Fila e espera');
select t.must_fail($q$insert into public.themes (name) values ('  fila e ESPERA ')$q$, 'tema duplicado');
insert into public.pains (diagnostic_id, question, excerpt, theme_id, important)
  select d.id, 2, 'Fila', t.id, true from public.diagnostics d, public.themes t;
select t.check((select count(*) from public.pains) = 1, 'equipe marca um problema');
delete from public.diagnostics;
select t.check((select count(*) from public.pains) = 0, 'excluir diagnóstico apaga os trechos ligados a ele');
reset role;
reset request.jwt.claim.sub;

-- ---------- limite de volume
select t.check((select bool_and(public.submit_diagnostic(t.payload()) ? 'protocol') from generate_series(1, 60)), '60 envios na hora passam');
select t.must_fail('select public.submit_diagnostic(t.payload())', '61º envio na mesma hora é freado');
delete from public.diagnostics;
delete from public.themes;
