-- ============================================================
-- `compras_ing_terceriza_pedidos` ya se había creado en la base real
-- (sql/033_ing_tercerizada.sql, "create table if not exists") antes de
-- sumarle `nota_pedido_id` (vínculo manual/generado con Notas de
-- Pedido, ver CLAUDE.md sección 15.5/15.7) y `valor_hora` (tarifa
-- $/hora de ingeniería, ver sección 15.6) — como esa migración usa
-- "if not exists", volver a correrla no agrega columnas a una tabla
-- que ya existe, así que hace falta este ALTER TABLE aparte. Ambas
-- columnas son "add column if not exists": seguro de repetir, no pisa
-- nada si alguna ya estuviera.
-- ============================================================
alter table compras_ing_terceriza_pedidos
  add column if not exists nota_pedido_id uuid references compras_notas_pedido(id) on delete set null;

alter table compras_ing_terceriza_pedidos
  add column if not exists valor_hora numeric;
