-- ============================================================
-- CUIT del proveedor en Notas de Pedido (pedido explícito del usuario,
-- 2026-12-01) — se imprime en el PDF junto a "Sres." Se precarga sola
-- cuando el nombre tipeado/elegido coincide con un proveedor que ya
-- tiene CUIT cargado en su ficha (compras_proveedores.cuit, sincronizado
-- desde Tango — ver sql/025_proveedores_tango_api.sql), pero queda como
-- campo de texto libre editable: sin esa coincidencia, o si la ficha
-- todavía no tiene el CUIT sincronizado, se puede tipear a mano. Ver
-- CLAUDE.md sección 8.3.
-- ============================================================
alter table compras_notas_pedido
  add column if not exists cuit text;
