-- La correspondance se fait par variante × selling plan : une même variante
-- est vendue sous plusieurs plans, avec des rythmes différents.
-- source = export : lignes de l'export de l'équipe (durée d'une cartouche
-- donnée par plan) ; source = catalog : lignes déduites du catalogue, sans plan
-- (selling_plan_id = ''), utilisées en secours quand la combinaison variante ×
-- plan du contrat n'est pas dans l'export.

alter table public.subscription_product_map
  add column if not exists selling_plan_id text not null default '',
  add column if not exists selling_plan_name text,
  add column if not exists plan_frequency_months integer,
  add column if not exists lifespan_months numeric(4,1) check (lifespan_months is null or lifespan_months > 0),
  add column if not exists active_subscribers integer,
  add column if not exists source text not null default 'catalog' check (source in ('export', 'catalog'));

alter table public.subscription_product_map drop constraint if exists subscription_product_map_pkey;
alter table public.subscription_product_map add primary key (variant_id, selling_plan_id, system);
