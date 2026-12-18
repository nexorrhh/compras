-- ============================================================
-- Evaluación de Proveedores (PG-7.03 "Selección y Evaluación de
-- desempeño Proveedores") — operacionaliza el procedimiento ISO que
-- hasta ahora se llevaba a mano en F-43/F-58/F-92 (reclamos), sin
-- actualizarse desde 2022. Ver CLAUDE.md sección 16.
--
-- Pedido explícito del usuario, 2026-12-18: el punto de entrada es
-- Órdenes de Compra, no un registro genérico de "toda entrega" — se
-- marca una OC solo cuando tuvo un problema real (igual criterio que
-- históricamente se usó el F-92: nunca se cargaron ahí las entregas que
-- salieron bien, solo los reclamos). Por eso una fila acá SIEMPRE es un
-- problema (RECHAZADO o APROBADO_CON_DESVIO) — no existe un valor
-- "APROBADO", porque una OC sin fila en esta tabla ya cuenta como
-- aprobada por default al calcular el % de cumplimiento por proveedor.
--
-- Una OC solo puede tener UNA evaluación vigente (orden_compra como PK)
-- — si aparece un problema nuevo en la misma orden, se corrige la
-- observación existente en vez de acumular filas.
-- ============================================================
create table if not exists compras_proveedores_evaluaciones (
  orden_compra text primary key,
  proveedor_id uuid references compras_proveedores(id) on delete set null,
  proveedor_nombre text,
  resultado text not null check (resultado in ('RECHAZADO', 'APROBADO_CON_DESVIO')),
  observacion text,
  creado_por text,
  creado_en timestamptz not null default now()
);

create index if not exists idx_compras_proveedores_evaluaciones_proveedor on compras_proveedores_evaluaciones(proveedor_id);
