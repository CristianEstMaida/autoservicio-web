-- 1. Activar RLS en todas las tablas
alter table store_settings enable row level security;
alter table categories enable row level security;
alter table products enable row level security;
alter table orders enable row level security;
alter table order_items enable row level security;

-- 2. Lectura pública del catálogo y configuración del local
create policy "public_read_store_settings"
  on store_settings for select
  to anon, authenticated
  using (true);

create policy "public_read_active_categories"
  on categories for select
  to anon, authenticated
  using (is_active = true);

create policy "public_read_active_products"
  on products for select
  to anon, authenticated
  using (is_active = true);

-- 3. Acceso total para usuarios autenticados (Admin)
create policy "admin_all_store_settings"
  on store_settings for all
  to authenticated
  using (true)
  with check (true);

create policy "admin_all_categories"
  on categories for all
  to authenticated
  using (true)
  with check (true);

create policy "admin_all_products"
  on products for all
  to authenticated
  using (true)
  with check (true);

create policy "admin_all_orders"
  on orders for all
  to authenticated
  using (true)
  with check (true);

create policy "admin_all_order_items"
  on order_items for all
  to authenticated
  using (true)
  with check (true);

-- 4. Permiso público para ejecutar el RPC create_order
grant execute on function create_order(text, text, text, jsonb) to anon, authenticated;