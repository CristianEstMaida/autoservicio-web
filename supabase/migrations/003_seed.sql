-- 1. Configuración inicial del local (demo base: pago al retirar)
insert into store_settings (
  store_name,
  whatsapp,
  address,
  currency,
  module_online_payment,
  module_notifications,
  module_multi_branch
)
select
  'Punto Café — Retiro en Local',
  '5491100000000',
  'Av. Principal 1234, CABA',
  'ARS',
  false,
  false,
  false
where not exists (select 1 from store_settings);

-- 2. Categorías (3 pestañas claras para el catálogo)
insert into categories (name, sort_order, is_active)
select v.name, v.sort_order, true
from (
  values
    ('Café en Grano', 1),
    ('Cafeteras', 2),
    ('Accesorios / Combos', 3)
) as v(name, sort_order)
where not exists (
  select 1 from categories c where c.name = v.name
);

-- 3. Productos iniciales (8 ítems realistas)
insert into products (category_id, name, description, price, stock, image_url, is_active)
select c.id, v.name, v.description, v.price, v.stock, null, true
from (
  values
    ('Café en Grano', 'Café Colombia Huila 250g', 'Notas a caramelo, panela y frutos rojos. Tostado medio.', 18500.00, 12),
    ('Café en Grano', 'Café Brasil Santos 250g', 'Cuerpo cremoso, notas a chocolate con leche y avellanas.', 16200.00, 15),
    ('Café en Grano', 'Café Etiopía Natural 250g', 'Perfil floral y cítrico, ideal para métodos filtrados.', 21000.00, 6),
    ('Café en Grano', 'Blend de la Casa 500g', 'Mezcla equilibrada para espresso o cafetera italiana.', 29800.00, 8),
    ('Cafeteras', 'Prensa Francesa Vidrio 600ml', 'Émbolo de acero inoxidable, ideal para 3 a 4 tazas.', 34500.00, 4),
    ('Cafeteras', 'Cafetera Italiana Moka 6 Tazas', 'Aluminio fundido, apta para cocina a gas y eléctrica.', 42000.00, 3),
    ('Accesorios / Combos', 'Vaso Térmico Reutilizable 350ml', 'Doble pared aislante con tapa antiderrame.', 19900.00, 10),
    ('Accesorios / Combos', 'Box Degustación (3 x 100g)', 'Tres orígenes distintos para probar en casa o regalar.', 24500.00, 5)
) as v(category_name, name, description, price, stock)
join categories c on c.name = v.category_name
where not exists (
  select 1 from products p where p.name = v.name
);