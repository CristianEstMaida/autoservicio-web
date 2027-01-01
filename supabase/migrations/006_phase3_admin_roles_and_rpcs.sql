-- 1. Tabla de membresía/roles por tenant (si aún no existe)
create table if not exists public.tenant_members (
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('owner', 'admin', 'staff')),
  created_at timestamptz not null default now(),
  primary key (tenant_id, user_id)
);

create or replace function public.is_tenant_admin(p_tenant_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.tenant_members tm
    where tm.tenant_id = p_tenant_id
      and tm.user_id = auth.uid()
      and tm.role in ('owner', 'admin', 'staff')
  );
$$;

-- Asegurar compatibilidad de movement_type con operaciones de Fase 3
alter table public.stock_movements
  drop constraint if exists stock_movements_movement_type_check;

alter table public.stock_movements
  add constraint stock_movements_movement_type_check
  check (
    movement_type = any (
      array[
        'RESERVA'::text,
        'VENTA_CAJA'::text,
        'AJUSTE'::text,
        'DEVOLUCION'::text
      ]
    )
  );

-- 2. RPC atómica para cancelar pedido y devolver stock una sola vez
create or replace function public.cancel_order_and_restore_stock(p_order_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order record;
  v_item record;
  v_new_stock integer;
begin
  select id, tenant_id, status
    into v_order
  from public.orders
  where id = p_order_id
  for update;

  if not found then
    raise exception 'Pedido no encontrado';
  end if;

  if not public.is_tenant_admin(v_order.tenant_id) then
    raise exception 'Sin permisos para este local';
  end if;

  if v_order.status = 'cancelado' then
    return; -- idempotente: no duplica devolución
  end if;

  if v_order.status = 'retirado' then
    raise exception 'No se puede cancelar un pedido ya retirado';
  end if;

  for v_item in
    select product_id, quantity
    from public.order_items
    where order_id = p_order_id
  loop
    update public.products
      set stock = stock + v_item.quantity
    where id = v_item.product_id
    returning stock into v_new_stock;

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
      v_order.tenant_id,
      v_item.product_id,
      'DEVOLUCION',
      v_item.quantity,
      v_new_stock,
      p_order_id,
      'ADMIN'
    );
  end loop;

  update public.orders
    set status = 'cancelado'
  where id = p_order_id;
end;
$$;

-- 3. RPC atómica para ajuste manual de stock (reposición o merma)
create or replace function public.adjust_product_stock(
  p_product_id uuid,
  p_delta integer,
  p_reason text default 'manual_adjustment'
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_prod record;
  v_new_stock integer;
begin
  if p_delta is null or p_delta = 0 then
    raise exception 'El ajuste no puede ser 0';
  end if;

  select id, tenant_id, stock
    into v_prod
  from public.products
  where id = p_product_id
  for update;

  if not found then
    raise exception 'Producto no encontrado';
  end if;

  if not public.is_tenant_admin(v_prod.tenant_id) then
    raise exception 'Sin permisos para este local';
  end if;

  v_new_stock := v_prod.stock + p_delta;
  if v_new_stock < 0 then
    raise exception 'El stock no puede quedar negativo';
  end if;

  update public.products
    set stock = v_new_stock
  where id = p_product_id;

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
    v_prod.tenant_id,
    p_product_id,
    'AJUSTE',
    p_delta,
    v_new_stock,
    null,
    'ADMIN'
  );

  return v_new_stock;
end;
$$;