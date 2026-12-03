-- ============================================================
-- "Contratista" en Ingeniería Tercerizada pasa a sugerir también los
-- proveedores con ficha propia (compras_proveedores) — pedido explícito
-- del usuario, 2026-12-01: "quiero que el nombre se pueda seleccionar de
-- los proveedores ya q mostafa es un proveedor por ende tiene alta en
-- tango". `contratista_proveedor_id` se resuelve por nombre exacto al
-- guardar (mismo mecanismo que `proveedor_id` en compras_notas_pedido),
-- no ata la carga a que el contratista ya exista en el catálogo — sigue
-- siendo texto libre si no coincide con nada. Sirve también para copiar
-- el CUIT del proveedor a la Nota de Pedido generada (ver sección 15.7).
-- ============================================================
alter table compras_ing_terceriza_pedidos
  add column if not exists contratista_proveedor_id uuid references compras_proveedores(id) on delete set null;
