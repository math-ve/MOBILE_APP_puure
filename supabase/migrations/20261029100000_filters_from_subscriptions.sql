-- Filtres créés depuis les abonnements (subscription-api : filters-check,
-- filters-setup, filters-dismiss).
-- Un filtre lié garde la ligne d'abonnement d'où il vient (contrat + variante
-- + système) : c'est ce qui affiche la pastille « ABO » et évite de proposer
-- deux fois le même filtre, même après sa suppression par le client.

alter table public.filters
  add column if not exists source text not null default 'manual' check (source in ('manual', 'subscription')),
  add column if not exists subscription_contract_id text,
  add column if not exists subscription_variant_id text;

create index if not exists filters_subscription_idx
  on public.filters (user_id, subscription_contract_id) where subscription_contract_id is not null;

-- « Je n'ai pas ce filtre » : la proposition de création n'est plus faite.
-- (Garder un filtre après la résiliation le délie simplement : source = manual.)
create table if not exists public.filter_sync_dismissals (
  user_id uuid not null references auth.users (id) on delete cascade,
  contract_id text not null,
  variant_id text not null,
  system text not null,
  created_at timestamptz not null default now(),
  primary key (user_id, contract_id, variant_id, system)
);

-- Écrite et lue uniquement par subscription-api (service role).
alter table public.filter_sync_dismissals enable row level security;
