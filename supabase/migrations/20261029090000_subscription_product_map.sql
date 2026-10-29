-- Table de correspondance « variante d'abonnement → filtre » utilisée par la
-- synchro des filtres depuis les abonnements Appstle.
-- Une variante peut donner plusieurs filtres (bundle robinet + douche) : une
-- ligne par système. Durée de vie d'une cartouche = fréquence de livraison du
-- contrat ÷ (cartridges_per_delivery × quantité de la ligne).

create table if not exists public.subscription_product_map (
  variant_id text not null,                 -- gid://shopify/ProductVariant/…
  system text not null check (system in ('robinet', 'douche', 'sous-evier')),
  cartridges_per_delivery numeric(5,2) not null check (cartridges_per_delivery > 0),
  sku text,
  product_title text,
  variant_title text,
  display_name text not null,               -- nom proposé pour le filtre dans l'app
  needs_review boolean not null default false,
  review_note text,
  updated_at timestamptz not null default now(),
  primary key (variant_id, system)
);

create index if not exists subscription_product_map_sku_idx on public.subscription_product_map (sku);

-- Lue uniquement côté serveur (service role) : RLS activée, aucune politique.
alter table public.subscription_product_map enable row level security;
