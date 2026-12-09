begin;

create table if not exists public.site_feedback (
  sim_id uuid primary key references public.simulations(id) on delete cascade,
  understanding text not null check (understanding in ('Ya', 'Sedikit', 'Tidak')),
  clarity smallint not null check (clarity between 1 and 4),
  interest smallint not null check (interest between 1 and 4),
  created_at timestamptz not null default now()
);

alter table public.site_feedback enable row level security;
revoke all on public.site_feedback from anon;
grant select, insert, update on public.site_feedback to authenticated;

drop policy if exists "Users manage their own site feedback" on public.site_feedback;
create policy "Users manage their own site feedback"
on public.site_feedback for all to authenticated
using (
  exists (
    select 1 from public.simulations where id = site_feedback.sim_id and user_id = (select auth.uid())
  )
)
with check (
  exists (
    select 1 from public.simulations where id = site_feedback.sim_id and user_id = (select auth.uid())
  )
);

commit;
