# Punto Café — Autoservicio Web (Reserva y Retiro en Local)

Demo comercial modular (**Angular + Supabase/PostgreSQL**) orientada a comercios de especialidad (ej. cafetería con reserva de stock y retiro en tienda).

🔗 **Demo en vivo:** https://autoservicio-web.cristianmaida.workers.dev  
📘 **Arquitectura y Roadmap (v2.0):** Ver [ARCHITECTURE.md](./ARCHITECTURE.md)

## Estado actual (MVP — Fase 1)
- ✅ **UI comercial:** catálogo responsive con buscador y filtros por categoría.
- ✅ **Cesta y checkout:** gestión de cantidades, datos del cliente y modalidad de pago al retirar.
- ✅ **Comprobante de retiro:** generación de código único (`#A-XXXX`) con vigencia de 24 hs y envío directo por **WhatsApp**.
- ✅ **Base de datos:** esquema y función RPC atómica (`create_order`) con control de stock y snapshot de precios (`orders.service.ts`).
- ⏳ **En progreso / Próximas fases:** panel `/admin`, baja lógica vs. sin stock con alternativas, auditoría idempotente, importación `.xlsx` y reportes PDF (ver [ARCHITECTURE.md](./ARCHITECTURE.md)).

## Estructura
- `supabase/migrations/` — Esquema de tablas y función RPC `create_order`.
- `frontend/` — Aplicación en Angular.
- `ARCHITECTURE.md` — Diseño técnico multi-tenant, RLS, concurrencia y roadmap por fases.

## Módulos previstos (flags en `store_settings`)
- **Base:** catálogo, carrito, reserva con código de retiro y panel admin.
- **Extras:** checkout online (Mercado Pago / transferencia), notificaciones y multi-sucursal.

## Setup rápido
1. Ejecutar los scripts de `supabase/migrations/` en el SQL Editor de Supabase.
2. Configurar las variables públicas de Supabase en `frontend/` (ver `.env.example`).
3. Instalar dependencias y levantar la app:
   ```bash
   cd frontend
   npm install
   npm start