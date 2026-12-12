-- Salva os dados enviados pelo cadastro Google sem depender das policies de UPDATE
-- da tabela profiles. A função só pode alterar o perfil do usuário autenticado.
create or replace function public.complete_google_profile(
  p_full_name text,
  p_phone text,
  p_cep text,
  p_endereco text,
  p_numero text,
  p_complemento text,
  p_bairro text,
  p_cidade text,
  p_estado text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
begin
  if v_user_id is null then
    raise exception 'Sessão autenticada necessária para salvar o perfil.' using errcode = '42501';
  end if;

  insert into public.profiles (
    id, full_name, phone, role, is_active,
    cep, endereco, numero, complemento, bairro, cidade, estado
  ) values (
    v_user_id,
    nullif(btrim(p_full_name), ''),
    nullif(btrim(p_phone), ''),
    'employee',
    true,
    nullif(btrim(p_cep), ''),
    nullif(btrim(p_endereco), ''),
    nullif(btrim(p_numero), ''),
    nullif(btrim(p_complemento), ''),
    nullif(btrim(p_bairro), ''),
    nullif(btrim(p_cidade), ''),
    nullif(btrim(p_estado), '')
  )
  on conflict (id) do update set
    full_name = excluded.full_name,
    phone = excluded.phone,
    cep = excluded.cep,
    endereco = excluded.endereco,
    numero = excluded.numero,
    complemento = excluded.complemento,
    bairro = excluded.bairro,
    cidade = excluded.cidade,
    estado = excluded.estado,
    updated_at = now();
end;
$$;

revoke all on function public.complete_google_profile(text, text, text, text, text, text, text, text, text) from public;
grant execute on function public.complete_google_profile(text, text, text, text, text, text, text, text, text) to authenticated;

-- Recupera dados já enviados ao user_metadata em cadastros anteriores,
-- sem substituir valores que já estejam preenchidos no perfil.
update public.profiles as profile
set
  phone = coalesce(profile.phone, nullif(auth_user.raw_user_meta_data ->> 'phone', '')),
  cep = coalesce(profile.cep, nullif(auth_user.raw_user_meta_data ->> 'cep', '')),
  endereco = coalesce(profile.endereco, nullif(auth_user.raw_user_meta_data ->> 'endereco', '')),
  numero = coalesce(profile.numero, nullif(auth_user.raw_user_meta_data ->> 'numero', '')),
  complemento = coalesce(profile.complemento, nullif(auth_user.raw_user_meta_data ->> 'complemento', '')),
  bairro = coalesce(profile.bairro, nullif(auth_user.raw_user_meta_data ->> 'bairro', '')),
  cidade = coalesce(profile.cidade, nullif(auth_user.raw_user_meta_data ->> 'cidade', '')),
  estado = coalesce(profile.estado, nullif(auth_user.raw_user_meta_data ->> 'estado', '')),
  updated_at = now()
from auth.users as auth_user
where auth_user.id = profile.id
  and (
    profile.phone is null or profile.cep is null or profile.endereco is null
    or profile.numero is null or profile.complemento is null or profile.bairro is null
    or profile.cidade is null or profile.estado is null
  )
  and (
    nullif(auth_user.raw_user_meta_data ->> 'phone', '') is not null
    or nullif(auth_user.raw_user_meta_data ->> 'cep', '') is not null
    or nullif(auth_user.raw_user_meta_data ->> 'endereco', '') is not null
    or nullif(auth_user.raw_user_meta_data ->> 'numero', '') is not null
    or nullif(auth_user.raw_user_meta_data ->> 'complemento', '') is not null
    or nullif(auth_user.raw_user_meta_data ->> 'bairro', '') is not null
    or nullif(auth_user.raw_user_meta_data ->> 'cidade', '') is not null
    or nullif(auth_user.raw_user_meta_data ->> 'estado', '') is not null
  );
