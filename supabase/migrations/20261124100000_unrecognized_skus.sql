-- Produits d'abonnement que l'app ne sait pas relier à un filtre (variante
-- absente de subscription_product_map et SKU hors de la règle de nommage).
-- Détectés par le cron sync-subscriptions-daily (recompte complet, e-mail de
-- récap) et par subscription-api filters-check (au fil de l'eau). Traités dans
-- l'admin : « Associer » ajoute la variante à subscription_product_map
-- (source = admin), « Ignorer » pour les produits qui ne sont pas des filtres.

create table if not exists public.unrecognized_skus (
  variant_id text primary key,                 -- gid://shopify/ProductVariant/…
  sku text,
  product_title text,
  variant_title text,
  selling_plan_ids text[] not null default '{}',
  contracts integer not null default 0,        -- contrats actifs ou en pause concernés
  customers integer not null default 0,
  status text not null default 'open' check (status in ('open', 'ignored', 'resolved')),
  resolution text check (resolution in ('mapped', 'auto', 'ignored')),
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by uuid,
  notified_at timestamptz
);

create index if not exists unrecognized_skus_status_idx on public.unrecognized_skus (status);

alter table public.unrecognized_skus enable row level security;
drop policy if exists "admins all unrecognized_skus" on public.unrecognized_skus;
create policy "admins all unrecognized_skus" on public.unrecognized_skus
  for all using (public.is_admin()) with check (public.is_admin());

-- Correspondances ajoutées depuis l'admin.
alter table public.subscription_product_map drop constraint if exists subscription_product_map_source_check;
alter table public.subscription_product_map
  add constraint subscription_product_map_source_check check (source in ('export', 'catalog', 'admin'));

drop policy if exists "admins all subscription_product_map" on public.subscription_product_map;
create policy "admins all subscription_product_map" on public.subscription_product_map
  for all using (public.is_admin()) with check (public.is_admin());
