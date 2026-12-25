# Autoservicio Web — Reserva y Retiro en Local

Demo comercial modular (Angular + Supabase/PostgreSQL) orientada a comercios de especialidad (ej. cafetería con reserva de stock y retiro en tienda).

## Estado actual
- Base de datos y función RPC atómica (`create_order`) con control de stock y snapshot de precios.
- Servicio de pedidos en Angular (`orders.service.ts`) conectado al RPC.
- En progreso: UI comercial, ticket de retiro y panel admin.

## Estructura
- `supabase/migrations/`: esquema de tablas y función `create_order`.
- `frontend/`: aplicación en Angular.

## Módulos previstos (flags en `store_settings`)
- Base: catálogo, carrito, reserva con código de retiro y panel admin.
- Extras pagos: checkout online (Mercado Pago/transferencia), notificaciones y multi-sucursal.

## Setup rápido
1. Ejecutar los scripts de `supabase/migrations/` en el SQL Editor de Supabase.
2. Configurar variables públicas de Supabase en `frontend/` (ver `.env.example`).
3. Instalar dependencias y levantar Angular.