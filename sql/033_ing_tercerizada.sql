-- ============================================================
-- Ingeniería Tercerizada — pedidos de modelado/estructuras encargados
-- a ingeniería tercerizada (ej. Ricardo, jubilado, trabaja desde su
-- casa cuando hay demasiado para Ingeniería propia). Ver CLAUDE.md
-- sección 15.
--
-- Un "pedido" es el encargo que se le manda (lo que hoy se manda por
-- mail) y puede agrupar una o varias estructuras — mismo patrón que
-- compras_notas_pedido: un array `items` (jsonb), no una tabla hija.
-- `monto_pagado` es el monto final de la OC real (sin desglose por
-- hora, el contratista cobra un monto fijo) — sirve para calcular
-- costo/kg y costo/hora estimada del lado del tablero. Sin RLS, mismo
-- criterio que el resto de compras_*.
--
-- `nota_pedido_id` — vínculo manual opcional con una Nota de Pedido
-- real (igual criterio que Notas de Pedido ↔ Orden de Compra, sección
-- 8.2): un pedido de ingeniería tercerizada es un servicio, y Notas de
-- Pedido ya es el mecanismo del tablero para formalizar/mandar ese tipo
-- de encargo a un proveedor. Es un link a mano, no un matching
-- automático (no hay una clave de negocio en común confiable entre los
-- dos, a diferencia de OC↔Cotizaciones) — o se genera automáticamente
-- desde acá (ver "Generar Nota de Pedido", sección 15.5).
--
-- `valor_hora` — tarifa $/hora de ingeniería (ej. $15.000), opcional,
-- para calcular `monto_pagado` a partir de las horas estimadas ya
-- cargadas en vez de tener que copiarlo a mano de la OC real.
-- ============================================================
create table if not exists compras_ing_terceriza_pedidos (
  id uuid primary key default gen_random_uuid(),
  contratista text not null,
  fecha date not null,
  items jsonb not null default '[]'::jsonb,
  moneda text not null default 'ARS',
  monto_pagado numeric,
  valor_hora numeric,
  oc_ref text,
  notas text,
  nota_pedido_id uuid references compras_notas_pedido(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists idx_ing_terceriza_pedidos_fecha on compras_ing_terceriza_pedidos (fecha);
