-- ============================================================================
-- 005_phase2_bridge_multitenant_and_rpc.sql
-- Puente sobre esquema 001 (inglés): multi-tenant + alternativas + auditoría + RPC
-- ============================================================================

create extension if not exists pgcrypto;

-- 1. Tenants
create table if not exists public.tenants (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  nombre text not null,
  direccion text,
  horario_retiro text,
  activo boolean not null default true,
  created_at timestamptz not null default now()
);

insert into public.tenants (slug, nombre, direccion, horario_retiro, activo)
values ('punto-cafe', 'Punto Café', 'Av. Principal 1234, CABA', 'hoy de 17:00 a 20:30', true)
on conflict (slug) do nothing;

-- 2. Extensión de tablas del 001 + backfill
alter table public.store_settings
  add column if not exists tenant_id uuid references public.tenants(id);

alter table public.categories
  add column if not exists tenant_id uuid references public.tenants(id);

alter table public.products
  add column if not exists tenant_id uuid references public.tenants(id),
  add column if not exists sku text,
  add column if not exists min_stock int not null default 0;

alter table public.orders
  add column if not exists tenant_id uuid references public.tenants(id);

alter table public.order_items
  add column if not exists tenant_id uuid references public.tenants(id);

do $$
declare
  v_default_tenant_id uuid;
begin
  select id into v_default_tenant_id
  from public.tenants
  where slug = 'punto-cafe';

  update public.store_settings
     set tenant_id = v_default_tenant_id
   where tenant_id is null;

  update public.categories
     set tenant_id = v_default_tenant_id
   where tenant_id is null;

  update public.products
     set tenant_id = v_default_tenant_id,
         sku = coalesce(nullif(trim(sku), ''), 'PC-' || upper(left(id::text, 8)))
   where tenant_id is null or sku is null or trim(sku) = '';

  update public.orders
     set tenant_id = v_default_tenant_id
   where tenant_id is null;

  update public.order_items
     set tenant_id = coalesce(
       (select o.tenant_id from public.orders o where o.id = order_items.order_id),
       v_default_tenant_id
     )
   where tenant_id is null;
end;
$$;

alter table public.store_settings alter column tenant_id set not null;
alter table public.categories alter column tenant_id set not null;
alter table public.products alter column tenant_id set not null;
alter table public.products alter column sku set not null;
alter table public.orders alter column tenant_id set not null;
alter table public.order_items alter column tenant_id set not null;

create unique index if not exists uq_products_tenant_sku
  on public.products (tenant_id, sku);

-- Quitar unique global viejo de ticket_code si existía y hacerlo por tenant
alter table public.orders drop constraint if exists orders_ticket_code_key;
create unique index if not exists uq_orders_tenant_ticket_code
  on public.orders (tenant_id, ticket_code);

-- 3. Alternativas para productos sin stock (is_active = true, stock = 0)
create table if not exists public.product_alternatives (
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  alternative_id uuid not null references public.products(id) on delete cascade,
  priority int not null default 1,
  primary key (tenant_id, product_id, alternative_id),
  check (product_id <> alternative_id)
);

-- 4. Auditoría de stock + idempotencia en reversas
create table if not exists public.stock_movements (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete restrict,
  movement_type text not null check (
    movement_type in (
      'RESERVA',
      'VENTA_CAJA',
      'CANCELACION',
      'VENCIMIENTO',
      'AJUSTE_MANUAL',
      'IMPORTACION_EXCEL'
    )
  ),
  delta int not null check (delta <> 0),
  resulting_stock int not null check (resulting_stock >= 0),
  reference_id uuid,
  origin text not null default 'SISTEMA' check (origin in ('CLIENTE', 'ADMIN', 'SISTEMA')),
  created_at timestamptz not null default now()
);

create unique index if not exists uq_stock_movements_reversal_idem
  on public.stock_movements (tenant_id, reference_id, movement_type)
  where reference_id is not null and movement_type in ('CANCELACION', 'VENCIMIENTO');

-- Lectura pública de tenants y alternativas (RLS ya habilitado en tablas base)
alter table public.tenants enable row level security;
alter table public.product_alternatives enable row level security;
alter table public.stock_movements enable row level security;

drop policy if exists "public_read_active_tenants" on public.tenants;
create policy "public_read_active_tenants"
  on public.tenants for select
  to anon, authenticated
  using (activo = true);

drop policy if exists "public_read_product_alternatives" on public.product_alternatives;
create policy "public_read_product_alternatives"
  on public.product_alternatives for select
  to anon, authenticated
  using (true);

drop policy if exists "authenticated_read_stock_movements" on public.stock_movements;
create policy "authenticated_read_stock_movements"
  on public.stock_movements for select
  to authenticated
  using (true);

-- 5. RPC atómica create_order (mantiene firma compatible + p_tenant_slug opcional)
create or replace function public.create_order(
  p_customer_name text,
  p_customer_phone text,
  p_payment_method text,
  p_items jsonb,
  p_tenant_slug text default 'punto-cafe'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tenant_id uuid;
  v_order_id uuid;
  v_ticket_code text;
  v_total numeric(12, 2) := 0;
  v_subtotal numeric(12, 2);
  v_intentos int := 0;
  v_inserted boolean := false;
  v_payment_method text := coalesce(nullif(trim(p_payment_method), ''), 'en_local');
  r_item record;
  r_product record;
begin
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'El carrito está vacío';
  end if;

  select t.id into v_tenant_id
  from public.tenants t
  where t.slug = coalesce(nullif(trim(p_tenant_slug), ''), 'punto-cafe')
    and t.activo = true;

  if v_tenant_id is null then
    raise exception 'Comercio no encontrado o inactivo';
  end if;

  -- Consolidar cantidades duplicadas por product_id
  create temp table tmp_order_items on commit drop as
  select
    (elem->>'product_id')::uuid as product_id,
    sum((elem->>'quantity')::int)::int as quantity
  from jsonb_array_elements(p_items) elem
  group by (elem->>'product_id')::uuid;

  if exists (select 1 from tmp_order_items where product_id is null or quantity <= 0) then
    raise exception 'Ítems inválidos en el carrito';
  end if;

  -- Validar stock con bloqueo ordenado (evita deadlocks) y calcular total en SQL
  for r_item in
    select toi.product_id, toi.quantity
    from tmp_order_items toi
    order by toi.product_id
  loop
    select p.id, p.name, p.price, p.stock, p.is_active
      into r_product
    from public.products p
    where p.id = r_item.product_id
      and p.tenant_id = v_tenant_id
    for update;

    if not found or not r_product.is_active then
      raise exception 'Producto no disponible: %', r_item.product_id;
    end if;

    if r_product.stock < r_item.quantity then
      raise exception 'Stock insuficiente para % (disponible: %)', r_product.name, r_product.stock;
    end if;

    v_total := v_total + (r_product.price * r_item.quantity);
  end loop;

  -- Insertar pedido con reintento ante colisión de ticket_code
  loop
    v_intentos := v_intentos + 1;
    v_ticket_code := '#A-' || lpad((floor(random() * 9000) + 1000)::int::text, 4, '0');

    begin
      insert into public.orders (
        tenant_id,
        ticket_code,
        customer_name,
        customer_phone,
        status,
        payment_method,
        payment_status,
        total,
        expires_at
      )
      values (
        v_tenant_id,
        v_ticket_code,
        trim(p_customer_name),
        nullif(trim(coalesce(p_customer_phone, '')), ''),
        'pendiente',
        v_payment_method,
        case when v_payment_method = 'en_local' then 'no_requerido' else 'pendiente' end,
        v_total,
        now() + interval '24 hours'
      )
      returning id into v_order_id;

      v_inserted := true;
      exit;
    exception when unique_violation then
      if v_intentos >= 10 then
        raise exception 'No se pudo generar un código de retiro único';
      end if;
    end;
  end loop;

  if not v_inserted then
    raise exception 'Error al crear el pedido';
  end if;

  -- Descontar stock, guardar snapshots y registrar auditoría
  for r_item in
    select toi.product_id, toi.quantity
    from tmp_order_items toi
    order by toi.product_id
  loop
    update public.products p
       set stock = p.stock - r_item.quantity
     where p.id = r_item.product_id
       and p.tenant_id = v_tenant_id
    returning p.id, p.name, p.price, p.stock
      into r_product;

    v_subtotal := r_product.price * r_item.quantity;

    insert into public.order_items (
      tenant_id,
      order_id,
      product_id,
      product_name,
      unit_price,
      quantity,
      subtotal
    )
    values (
      v_tenant_id,
      v_order_id,
      r_product.id,
      r_product.name,
      r_product.price,
      r_item.quantity,
      v_subtotal
    );

    insert into public.stock_movements (
      tenant_id,
      product_id,
      movement_type,
      delta,
      resulting_stock,
      reference_id,
      origin
    )
    values (
      v_tenant_id,
      r_product.id,
      'RESERVA',
      -r_item.quantity,
      r_product.stock,
      v_order_id,
      'CLIENTE'
    );
  end loop;

  return jsonb_build_object(
    'order_id', v_order_id,
    'ticket_code', v_ticket_code,
    'total', v_total
  );
end;
$$;

revoke all on function public.create_order(text, text, text, jsonb, text) from public;
grant execute on function public.create_order(text, text, text, jsonb, text) to anon, authenticated;