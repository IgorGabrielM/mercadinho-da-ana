-- Permite que usuários autenticados criem somente o próprio perfil básico.
-- A policy não permite criar perfis de terceiros, administradores ou usuários inativos.
drop policy if exists "Users can create own employee profile" on public.profiles;

create policy "Users can create own employee profile"
on public.profiles
for insert
to authenticated
with check (
  (select auth.uid()) = id
  and role = 'employee'
  and is_active = true
);
