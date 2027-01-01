## 2. `ARCHITECTURE.md`

```markdown
# Análisis y Diseño Técnico — Punto Café

- **Versión:** 2.1 (alineada al esquema real de PostgreSQL/Supabase + Angular)
- **Alcance:** catálogo multi-tenant, reserva con código `#A-XXXX`, comprobante por WhatsApp y panel `/admin` con control atómico de stock.

## 1. Principios de diseño

- **Multi-tenant desde el día 0 (`tenant_id`):** evita reescribir FKs, índices y políticas RLS al sumar locales.
- **Mutaciones críticas por RPC (`SECURITY DEFINER`):** reservas, cancelaciones con reintegro y ajustes de stock pasan por funciones en Postgres; el cliente no ejecuta `SELECT ... FOR UPDATE` ni calcula totales finales.
- **Snapshots en SQL:** nombres y precios unitarios de los ítems se fijan en la transacción de compra.
- **Idempotencia:** reintentos de red o cancelaciones repetidas no deben duplicar devoluciones de stock.
- **Autorización en BD:** los permisos de administración se validan contra `tenant_members` usando `auth.uid()`.

## 2. Modelo de datos (esquema vigente)

- **`tenants`:** `id`, `slug` (unique), `nombre`, `direccion`, `horario_retiro`, `activo`, `created_at`.
- **`tenant_members`:** `(tenant_id, user_id)` PK, `role` (`owner`, `admin`, `staff`), `created_at`.
- **`categories`:** `id`, `tenant_id`, `name`, `sort_order`, `is_active`.
- **`products`:** `id`, `tenant_id`, `sku`, `category_id`, `name`, `description`, `price`, `stock`, `min_stock`, `image_url`, `is_active`.
- **`product_alternatives`:** `(tenant_id, product_id, alternativa_id)` / `priority`, con `product_id <> alternative_id`.
- **`orders` y `order_items`:** cabecera de reserva/ticket (`ticket_code`, `status`, `total`, `created_at`) y detalle con snapshot de precio/nombre.
- **`stock_movements`:** auditoría con `tenant_id`, `product_id`, `movement_type` (`RESERVA`, `VENTA_CAJA`, `AJUSTE`, `DEVOLUCION`), `delta` (`<> 0`), `resulting_stock` (`>= 0`), `reference_id`, `origin` (`CLIENTE`, `ADMIN`, `SISTEMA`).

## 3. Reglas de negocio: baja lógica vs. sin stock

| Estado en BD | Catálogo cliente | Interacción / alternativas |
| --- | --- | --- |
| `is_active = false` | Oculto en el catálogo público; visible en `/admin` si se consulta con `includeInactive: true` | No se vende; conserva historial. Pausar/reactivar **no** debe modificar `stock`. |
| `is_active = true` y `stock > 0` | Visible con stock disponible (o alerta si `stock <= min_stock`) | Permite agregar al carrito hasta `stock`. |
| `is_active = true` y `stock = 0` | Visible como agotado | Botón de compra deshabilitado; en Fase 4 muestra reemplazos activos con `stock > 0`. |

## 4. Seguridad (RLS) y RPCs clave

- **Lectura pública:** restringida a `tenants` activos, `categories` activas, `products` activos (y excepciones de lectura para admins del tenant en `/admin`).
- **Escritura directa restringida:** tablas de pedidos y movimientos protegidas por RLS y mutaciones vía RPC.
- **RPCs principales:**
  - `create_order`: valida tenant, bloquea productos en orden, descuenta `stock`, crea `orders`/`order_items` y registra `RESERVA`.
  - `cancel_order_and_restore_stock`: idempotente sobre pedidos no retirados; devuelve `stock` y registra `DEVOLUCION` con `origin = 'ADMIN'`.
  - `adjust_product_stock`: ajuste manual (`+`/`-`) validando `delta <> 0`, `resulting_stock >= 0` y registrando `AJUSTE` con `origin = 'ADMIN'`.

## 5. Frontend Angular (alineación de contrato)

- **Filtro de catálogo vs. admin:** `CatalogService.getProducts()` filtra `is_active = true` por defecto; `AdminComponent` solicita `includeInactive: true` para poder reactivar productos pausados.
- **Imágenes:** URL directa o storage con fallback visual (`brokenImages` / iniciales); sin sumar Cloudinary hasta que lo justifique el producto.
- **Alternativas:** consumir `getAvailableAlternatives()` solo para ítems agotados (`stock === 0`) y, si no hay vínculos explícitos, caer en productos activos de la misma categoría con stock.

## 6. Plan por fases (realista)

1. **Fase 1 — Base MVP:** catálogo, carrito, checkout con código de retiro y `create_order`.
2. **Fase 2 / 2b — Multi-tenant y alternativas:** `tenant_id`, `product_alternatives`, RLS base y consulta de reemplazos.
3. **Fase 3 — Operación `/admin`:** auth + `tenant_members`, estados de pedidos, `cancel_order_and_restore_stock`, `adjust_product_stock` y pausa/reactivación sin perder stock.
4. **Fase 4 — Demo comercial (alcance acotado):** bloque de alternativas en cards sin stock, edición básica de producto (datos + URL de imagen) y vista simple de historial de `stock_movements`.

## 7. Extras pagos / escala futura (fuera de fases)

- Checkout online con webhooks y conciliación (Mercado Pago / transferencias verificadas).
- Notificaciones automáticas (WhatsApp Business API, email, push) con colas y reintentos.
- Multi-sucursal real (stock por sede, horarios independientes, reportes separados).
- Vencimiento automático en doble capa (`pg_cron` / Edge Function + respaldo en lectura).
- Importador masivo `.xlsx` en dos pasos (dry-run + upsert transaccional) y reportes PDF auditables con hash/checksum.