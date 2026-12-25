create or replace function create_order(
  p_customer_name text,
  p_customer_phone text,
  p_payment_method text,
  p_items jsonb -- formato: [{"product_id": "uuid", "quantity": 2}]
)
returns jsonb
language plpgsql
security definer
as $$
declare
  v_order_id uuid;
  v_ticket_code text;
  v_total numeric(12, 2) := 0;
  v_item jsonb;
  v_product record;
  v_qty int;
  v_subtotal numeric(12, 2);
begin
  -- Validación básica
  if p_items is null or jsonb_array_length(p_items) = 0 then
    raise exception 'El carrito está vacío';
  end if;

  -- Genera un código de retiro corto (ej: #A-4821)
  v_ticket_code := '#A-' || lpad(floor(random() * 9000 + 1000)::text, 4, '0');

  -- Crea el pedido en estado inicial
  insert into orders (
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
    v_ticket_code,
    p_customer_name,
    p_customer_phone,
    'pendiente',
    coalesce(p_payment_method, 'en_local'),
    case when p_payment_method = 'en_local' then 'no_requerido' else 'pendiente' end,
    0,
    now() + interval '24 hours'
  )
  returning id into v_order_id;

  -- Recorre cada ítem del carrito
  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_qty := (v_item->>'quantity')::int;

    if v_qty is null or v_qty <= 0 then
      raise exception 'Cantidad inválida para el producto %', v_item->>'product_id';
    end if;

    -- Bloquea la fila del producto (FOR UPDATE) para evitar sobreventa
    select id, name, price, stock, is_active
    into v_product
    from products
    where id = (v_item->>'product_id')::uuid
    for update;

    if not found or not v_product.is_active then
      raise exception 'Producto no disponible: %', v_item->>'product_id';
    end if;

    if v_product.stock < v_qty then
      raise exception 'Stock insuficiente para % (disponible: %)', v_product.name, v_product.stock;
    end if;

    -- Descuenta stock
    update products
    set stock = stock - v_qty
    where id = v_product.id;

    -- Calcula con el precio real de la DB (no confía en el frontend)
    v_subtotal := v_product.price * v_qty;
    v_total := v_total + v_subtotal;

    -- Guarda el ítem con snapshot histórico
    insert into order_items (
      order_id,
      product_id,
      product_name,
      unit_price,
      quantity,
      subtotal
    )
    values (
      v_order_id,
      v_product.id,
      v_product.name,
      v_product.price,
      v_qty,
      v_subtotal
    );
  end loop;

  -- Actualiza el total real en la orden
  update orders
  set total = v_total
  where id = v_order_id;

  return jsonb_build_object(
    'order_id', v_order_id,
    'ticket_code', v_ticket_code,
    'total', v_total
  );
end;
$$;