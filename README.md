# Punto Café — Autoservicio Web (Reserva y Retiro en Local)

Demo comercial modular (Angular + Supabase/PostgreSQL) orientada a comercios de especialidad (ej. cafetería con reserva de stock y retiro en tienda).

- **Demo en vivo:** https://autoservicio-web.cristianmaida.workers.dev
- **Arquitectura y roadmap:** [ARCHITECTURE.md](./ARCHITECTURE.md)

## Estado actual

- **Catálogo y reserva (Base):** listado responsive con buscador, filtros por categoría, carrito, checkout con código de retiro (`#A-XXXX`) y comprobante por WhatsApp vía RPC (`create_order`).
- **Multi-tenant y alternativas (Fase 2 / 2b):** aislamiento por `tenant_id`, soporte de productos sin stock y consulta de reemplazos (`getAvailableAlternatives`).
- **Operación en `/admin` (Fase 3):** autenticación, membresías en `tenant_members`, gestión de pedidos, cancelación con reintegro (`cancel_order_and_restore_stock`), ajuste manual de stock (`adjust_product_stock`) y pausa/reactivación de productos (`is_active`).
- **Siguiente paso (Fase 4 — acotada):** sugerencias visibles de alternativas en cards sin stock, edición básica de productos (con URL de imagen) y vista simple de movimientos de stock.
- **Extras pagos (fuera del alcance base):** checkout online (Mercado Pago / webhooks), notificaciones automáticas, multi-sucursal real, importación `.xlsx` y reportes PDF formales.

## Estructura

- `supabase/migrations/` — Esquema, RLS y funciones RPC (`create_order`, `cancel_order_and_restore_stock`, `adjust_product_stock`).
- `frontend/` — Aplicación en Angular.
- `ARCHITECTURE.md` — Contrato de datos, reglas de negocio, concurrencia y fases.

## Setup rápido

1. Ejecutar los scripts de `supabase/migrations/` en el SQL Editor de Supabase (y registrar tu usuario en `tenant_members` para `/admin`).
2. Configurar las variables públicas de Supabase en `frontend/` (ver `.env.example`).
3. Instalar dependencias y levantar la app:

```bash
cd frontend
npm install
npm start