-- Filtres proposés depuis les achats ponctuels (subscription-api/orderFilters.ts) :
-- origine « order », commande dans filters.shopify_order_id (gid Shopify).
-- Les refus réutilisent filter_sync_dismissals (contract_id = 'order:<gid>', variant_id = '').

alter table public.filters drop constraint if exists filters_source_check;
alter table public.filters add constraint filters_source_check
  check (source = any (array['manual', 'subscription', 'order']));

create index if not exists filters_user_order_idx on public.filters (user_id, shopify_order_id) where shopify_order_id is not null;
