# Análisis y Diseño Técnico: Punto Café (Arquitectura Multi-Tenant Lista para Producción)

**Versión:** 2.0 (Corregida y alineada a PostgreSQL/Supabase + Angular)  
**Alcance:** Evolución del MVP de catálogo, cesta, reserva con código `#A-XXXX` y comprobante por WhatsApp hacia un sistema con integridad transaccional, RLS real, auditoría idempotente, panel `/admin`, importación `.xlsx` en dos pasos y reportes.

---

## 1. Principios de Diseño (Qué cambia respecto al borrador anterior)

* **Multi-tenant desde el día 0 (`tenant_id`):** Evita reescribir FKs, índices y políticas RLS cuando se sume otro comercio o rubro.
* **Escrituras críticas solo vía RPC / Edge Functions (`SECURITY DEFINER`):** El cliente Angular nunca ejecuta `SELECT ... FOR UPDATE`, ni calcula el total final, ni inserta directamente en `reservas` / `reserva_items` / `movimientos_stock`.
* **Snapshots calculados en SQL:** `nombre_snapshot` y `precio_unitario_snapshot` se leen de `productos` dentro de la misma transacción.
* **Idempotencia en reversas y vencimientos:** Evita duplicar reintegros de stock ante reintentos de red o ejecuciones solapadas del cron.
* **Autorización en base de datos:** Los roles de administración se validan contra `profiles` / `user_roles` (`auth.uid()`), nunca confiando solo en `user_metadata` editable desde el cliente.

---

## 2. Modelo de Datos (PostgreSQL / Supabase)

### `tenants`
| Campo | Tipo | Restricciones / Notas |
| :--- | :--- | :--- |
| `id` | `UUID` | PK, default `gen_random_uuid()` |
| `slug` | `TEXT` | Unique, ej. `punto-cafe` |
| `nombre` | `TEXT` | Not Null |
| `direccion` | `TEXT` | Nullable |
| `horario_retiro` | `TEXT` | Nullable, ej. `hoy de 17:00 a 20:30` |
| `activo` | `BOOLEAN` | Default `true` |
| `created_at` | `TIMESTAMPTZ` | Default `now()` |

### `profiles` y `user_roles`
* **`profiles`:** `id` (`UUID`, PK -> `auth.users.id`), `nombre`, `created_at`.
* **`user_roles`:** `tenant_id` (`UUID`, FK -> `tenants.id`), `user_id` (`UUID`, FK -> `auth.users.id`), `rol` (`TEXT`, ej. `ADMIN`, `OPERADOR`), PK compuesta `(tenant_id, user_id)`.

### `categorias`
* `id` (`UUID`, PK), `tenant_id` (`UUID`, FK -> `tenants.id`), `nombre` (`TEXT`), `orden` (`INTEGER`, default `0`), `activa` (`BOOLEAN`, default `true`).
* **Restricción sugerida:** `UNIQUE (tenant_id, nombre)`.

### `productos`
| Campo | Tipo | Restricciones / Notas |
| :--- | :--- | :--- |
| `id` | `UUID` | PK, default `gen_random_uuid()` |
| `tenant_id` | `UUID` | FK -> `tenants.id`, Not Null |
| `sku` | `TEXT` | Not Null; `UNIQUE (tenant_id, sku)` |
| `nombre` | `TEXT` | Not Null |
| `descripcion` | `TEXT` | Nullable |
| `categoria_id` | `UUID` | FK -> `categorias.id` |
| `precio_actual` | `NUMERIC(12,2)` | Not Null, `>= 0` |
| `stock_disponible` | `INTEGER` | Not Null, `>= 0` |
| `stock_minimo` | `INTEGER` | Not Null, default `0` |
| `activo` | `BOOLEAN` | Not Null, default `true` (baja lógica) |
| `imagen_url` | `TEXT` | Nullable |
| `updated_at` | `TIMESTAMPTZ` | Default `now()` |

### `producto_alternativas`
* `tenant_id` (`UUID`, FK -> `tenants.id`)
* `producto_id` (`UUID`, FK -> `productos.id`)
* `alternativa_id` (`UUID`, FK -> `productos.id`)
* `prioridad` (`INTEGER`, default `1`)
* **Restricciones:** PK `(tenant_id, producto_id, alternativa_id)`, `CHECK (producto_id <> alternativa_id)`.

### `reservas` y `reserva_items`
* **`reservas`:** `id` (`UUID`, PK), `tenant_id` (`UUID`, FK), `codigo_retiro` (`TEXT`, `UNIQUE (tenant_id, codigo_retiro)`), `cliente_nombre` (`TEXT`), `cliente_whatsapp` (`TEXT`), `estado` (`PENDIENTE`, `ENTREGADA`, `CANCELADA`, `VENCIDA`), `total` (`NUMERIC(12,2)`), `created_at` (`TIMESTAMPTZ`), `expira_en` (`TIMESTAMPTZ`, default `now() + interval '24 hours'`).
* **`reserva_items`:** `id` (`UUID`, PK), `tenant_id` (`UUID`, FK), `reserva_id` (`UUID`, FK -> `reservas.id`), `producto_id` (`UUID`, FK -> `productos.id`, sin `ON DELETE CASCADE`), `nombre_snapshot` (`TEXT`), `precio_unitario_snapshot` (`NUMERIC(12,2)`), `cantidad` (`INTEGER`, `> 0`).

### `movimientos_stock` (Auditoría)
* `id` (`UUID`, PK), `tenant_id` (`UUID`, FK), `producto_id` (`UUID`, FK -> `productos.id`).
* `tipo`: `RESERVA`, `VENTA_CAJA`, `CANCELACION`, `VENCIMIENTO`, `AJUSTE_MANUAL`, `IMPORTACION_EXCEL`.
* `delta` (`INTEGER`, distinto de `0`), `stock_resultante` (`INTEGER`, `>= 0`), `referencia_id` (`UUID`, nullable), `usuario_id` (`UUID`, nullable) o identificador de sistema en columna `origen` (`'CLIENTE' | 'ADMIN' | 'SISTEMA'`).
* **Idempotencia:** Índice único parcial en `(tenant_id, referencia_id, tipo)` donde `referencia_id IS NOT NULL AND tipo IN ('CANCELACION', 'VENCIMIENTO')`.

---

## 3. Reglas de Negocio: Baja Lógica vs. Sin Stock

| Estado en BD | Catálogo cliente | Interacción y alternativas |
| :--- | :--- | :--- |
| `activo = false` | Oculto en listado y búsqueda; URL directa devuelve estado controlado de no disponible | Sin compra. Conservado para integridad histórica de `reserva_items` y auditoría |
| `activo = true` y `stock_disponible > 0` | Visible con badge *Disponible* (o *Quedan N* si `<= stock_minimo`) | Permite sumar hasta `stock_disponible` |
| `activo = true` y `stock_disponible = 0` | Visible con badge *Sin stock* | Botón `+` deshabilitado. Consulta `producto_alternativas` filtrando `activo = true AND stock_disponible > 0` |

---

## 4. Seguridad (RLS) y Flujo Atómico de Concurrencia

### Políticas RLS
* **Lectura pública (`anon` / `authenticated`):** `SELECT` restringido a `tenants` (`activo = true`), `categorias` (`activa = true`), `productos` (`activo = true`) y `producto_alternativas`.
* **Escritura pública directa:** Denegada en `reservas`, `reserva_items` y `movimientos_stock`.
* **Panel `/admin`:** Lectura y mutaciones restringidas a usuarios autenticados presentes en `user_roles` para el `tenant_id` correspondiente.

### RPC `crear_reserva(p_tenant_slug, p_cliente_nombre, p_cliente_whatsapp, p_items)`
1. Resuelve `tenant_id` activo y normaliza/agrupa `p_items` por `producto_id` (evita duplicados en el payload).
2. Bloquea filas de productos con `SELECT ... FOR UPDATE ORDER BY id` (previene deadlocks).
3. Valida `activo = true` y `stock_disponible >= cantidad`; si falla, lanza excepción controlada y hace `ROLLBACK`.
4. Genera `codigo_retiro` (`#A-XXXX` o correlativo formateado) con reintento ante colisión (`23505`).
5. Calcula subtotal y total desde `productos.precio_actual`, inserta `reservas` y `reserva_items`, descuenta `stock_disponible` y registra `movimientos_stock` (`RESERVA`).

### Transiciones de estado (`marcar_reserva_entregada`, `cancelar_reserva`)
* **`CANCELADA`:** solo válida desde `PENDIENTE` (o `PENDIENTE` no expirada según regla de negocio); reintegra `stock_disponible` y registra `CANCELACION` de forma idempotente.

---

## 5. Vencimiento con Doble Capa (Sin Cron Frágil)

* **Job programado (`pg_cron` o Edge Function cada 15 min):** Ejecuta `expirar_reservas_vencidas()`, actualizando en lote `PENDIENTE` con `expira_en < now()` a `VENCIDA`, devolviendo stock y registrando `VENCIMIENTO`.
* **Respaldo en lectura/operación:** Si el panel abre o intenta operar una reserva `PENDIENTE` con `expira_en < now()`, la función de transición aplica el vencimiento antes de continuar (respaldado por el índice único parcial para no duplicar deltas).

---

## 6. Catálogo Angular Alineado al Contrato

* **Fuente única de tipos:** Centralizar `Product`, `Category`, `StoreSettings` y `CartItem` en un único módulo de modelos (sin propiedades huérfanas en templates como `unit_label` o `pickup_window` salvo que existan en el contrato).
* **Estados visuales:** Mantener `brokenImages` + `getInitials()` para fallbacks de imagen; renderizar bloque de alternativas únicamente cuando `product.activo && product.stock_disponible === 0` y existan reemplazos activos con stock.
* **Checkout:** Enviar `p_items` (`product_id`, `cantidad`) a `crear_reserva` y mostrar el `codigo_retiro` devuelto por la BD para armar el mensaje de WhatsApp.

---

## 7. Importación Masiva `.xlsx` en Dos Pasos y Reportes

### Importador `.xlsx`
* **Cliente (SheetJS `xlsx`):** Lee la plantilla (`sku`, `nombre`, `categoria`, `precio_actual`, `stock_disponible`, `activo`), normaliza separadores decimales y detecta SKUs duplicados dentro del mismo archivo.
* **Dry-run:** Muestra resumen de `CREATE`, `UPDATE`, `DUPLICADO_ARCHIVO` y `ERROR` antes de confirmar.
* **Confirmación:** Envía el lote validado a una RPC/Edge Function transaccional que resuelve `categoria_id`, hace upsert por `(tenant_id, sku)` y registra `IMPORTACION_EXCEL` en `movimientos_stock`.

### Reportes y PDF
* **Métricas históricas:** Calcular totales y unidades vendidas mediante vistas/RPC SQL sobre `reserva_items` (nunca sumando arrays parciales en el navegador).
* **Exportación:** `jsPDF` + `jspdf-autotable` para descargas operativas rápidas del admin; para auditoría formal, generar el reporte en servidor con marca de tiempo, rango de fechas y checksum/hash.

---

## 8. Escalabilidad Multi-Rubro

El núcleo (`tenants`, `categorias`, `productos`, `reservas`, `movimientos_stock`) se mantiene intacto; los rubros extienden configuración o tablas satélite:
* **Autoservicio / Cafetería:** Retiro en local + ticket WhatsApp.
* **Mesa (QR):** `mesa_numero` en `reservas` + estados de cocina.
* **Eventos / Boletería:** Cupos en `stock_disponible` + `codigo_retiro` como pase.
* **Candy Bar:** Combos con descuento atómico previo a función.

---

## 9. Plan de Implementación por Fases

* **Fase 2 (Base transaccional):** Migración SQL con `tenant_id`, `activo`, `stock_disponible`, `producto_alternativas`, RLS y RPC `crear_reserva`.
* **Fase 2b (Catálogo):** Vista de *Sin stock* + alternativas en Angular y checkout conectado a la RPC.
* **Fase 3 (Operación):** `/admin` con auth + `user_roles`, switches de baja lógica, `cancelar_reserva` con reintegro y `expirar_reservas_vencidas()`.
* **Fase 4 (Escala):** Importador `.xlsx` con dry-run + reportes respaldados por vistas SQL y export PDF.