-- 1. Configuración del local y módulos activos
create table store_settings (
  id uuid primary key default gen_random_uuid(),
  store_name text not null,
  whatsapp text,
  address text,
  currency text default 'ARS',
  -- Módulos opcionales (tu escalera de valor)
  module_online_payment boolean default false,
  module_notifications boolean default false,
  module_multi_branch boolean default false,
  updated_at timestamptz default now()
);

-- 2. Categorías (ej: Café en grano, Cafeteras, Accesorios)
create table categories (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  sort_order int default 0,
  is_active boolean default true
);

-- 3. Productos
create table products (
  id uuid primary key default gen_random_uuid(),
  category_id uuid references categories(id) on delete set null,
  name text not null,
  description text,
  price numeric(12, 2) not null check (price >= 0),
  stock int not null default 0 check (stock >= 0),
  image_url text,
  is_active boolean default true,
  created_at timestamptz default now()
);

-- 4. Pedidos / Reservas
create table orders (
  id uuid primary key default gen_random_uuid(),
  ticket_code text not null unique, -- ej: #A-104
  customer_name text not null,
  customer_phone text,
  status text not null default 'pendiente'
    check (status in ('pendiente', 'confirmado', 'listo', 'retirado', 'cancelado')),
  payment_method text not null default 'en_local'
    check (payment_method in ('en_local', 'transferencia', 'mercadopago')),
  payment_status text not null default 'no_requerido'
    check (payment_status in ('no_requerido', 'pendiente', 'aprobado', 'rechazado')),
  total numeric(12, 2) not null check (total >= 0),
  expires_at timestamptz, -- ej: now() + interval '24 hours'
  created_at timestamptz default now()
);

-- 5. Ítems de cada pedido (guarda el precio histórico)
create table order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references orders(id) on delete cascade,
  product_id uuid references products(id) on delete set null,
  product_name text not null,
  unit_price numeric(12, 2) not null,
  quantity int not null check (quantity > 0),
  subtotal numeric(12, 2) not null
);