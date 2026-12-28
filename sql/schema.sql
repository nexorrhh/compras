-- ============================================================
-- Tablero de Compras — CIMOMET / CO.MO.ING
-- Módulo: FLOTA
-- Esquema Supabase — ver CLAUDE.md sección 4.4
-- ============================================================
-- Este proyecto Supabase es compartido con el sistema de legajos (Nexo
-- RRHH). Todas las tablas de este tablero llevan el prefijo `compras_`
-- para no chocar con las tablas de RRHH (empleados, recibos, etc.).
-- ============================================================

create extension if not exists pgcrypto;

-- ------------------------------------------------------------
-- VEHÍCULOS
-- ------------------------------------------------------------
create table compras_vehiculos (
  id uuid primary key default gen_random_uuid(),
  patente text unique not null,
  marca text,
  modelo text,
  anio int,
  tipo text,                          -- Auto, Camioneta, Furgón, Camión, Moto, Otro
  empresa text,                       -- Cimomet S.A. / Co.mo.ing S.R.L.
  area_uso text,
  responsable text,
  estado text not null default 'LIBRE', -- LIBRE, EN USO, MANTENIMIENTO, FUERA DE SERVICIO
  km_actual int default 0,
  activo boolean not null default true,
  observaciones text,
  created_at timestamptz not null default now()
);

comment on column compras_vehiculos.modelo is 'Nombre/modelo visible, ej: Ranger, Sprinter';

-- ------------------------------------------------------------
-- MANTENIMIENTOS (historial)
-- ------------------------------------------------------------
create table compras_mantenimientos (
  id uuid primary key default gen_random_uuid(),
  vehiculo_id uuid not null references compras_vehiculos(id) on delete cascade,
  tipo text,                          -- preventivo / correctivo (o categoría: Service, Frenos, etc.)
  fecha date not null,
  km int,
  taller text,
  costo numeric,
  proximo_fecha date,
  proximo_km int,
  detalle text,
  created_at timestamptz not null default now()
);

-- ------------------------------------------------------------
-- VTV (historial de trámites)
-- ------------------------------------------------------------
create table compras_vtv (
  id uuid primary key default gen_random_uuid(),
  vehiculo_id uuid not null references compras_vehiculos(id) on delete cascade,
  fecha_tramite date,
  resultado text,                     -- apto / condicional / rechazado
  vencimiento date,
  created_at timestamptz not null default now()
);

-- ------------------------------------------------------------
-- DOCUMENTOS (historial de pólizas de seguro + permisos/habilitaciones)
-- Unificados en una sola tabla: comparten la misma forma (vehículo +
-- vencimiento + archivo adjunto). categoria distingue SEGURO de
-- PERMISO; tipo/organismo solo tienen sentido para PERMISO. En vez de
-- tipear compañía/póliza/cobertura a mano, se sube el frente del
-- documento (PDF o foto) y solo se indica el vencimiento — con eso
-- alcanza para saber si el vehículo puede circular.
-- ------------------------------------------------------------
create table compras_documentos (
  id uuid primary key default gen_random_uuid(),
  vehiculo_id uuid not null references compras_vehiculos(id) on delete cascade,
  categoria text not null check (categoria in ('SEGURO','PERMISO')),
  tipo text,          -- solo PERMISO (ej. "Certificado de Matriculación")
  organismo text,     -- solo PERMISO (ej. "Santa Fe Provincia")
  vencimiento date,
  archivo_url text,   -- URL pública del archivo subido (bucket compras-documentos)
  created_at timestamptz not null default now()
);

-- ------------------------------------------------------------
-- SOLICITUDES — circuito de pedido/aprobación de vehículo
-- (no estaba en el borrador original del CLAUDE.md; viene del
-- prototipo solicitud.html + admin.html)
-- ------------------------------------------------------------
create table compras_solicitudes (
  id uuid primary key default gen_random_uuid(),
  solicitante text not null,
  email text,
  sector text not null,
  vehiculo_id uuid references compras_vehiculos(id),
  vehiculo_desc text,
  vehiculo_sugerido text,
  fecha_uso date not null,
  fecha_devolucion date,
  ot text,
  destino text,
  observacion text,
  estado text not null default 'PENDIENTE', -- PENDIENTE, APROBADO, RECHAZADO
  vehiculo_asignado_id uuid references compras_vehiculos(id),
  vehiculo_asignado_desc text,
  motivo_rechazo text,
  aprobado_por text,
  created_at timestamptz not null default now()
);

-- ------------------------------------------------------------
-- MOVIMIENTOS — registro de portería (salidas / retornos)
-- (viene del prototipo porteria.html + admin.html)
-- ------------------------------------------------------------
create table compras_movimientos (
  id uuid primary key default gen_random_uuid(),
  vehiculo_id uuid references compras_vehiculos(id),
  vehiculo_desc text,
  tipo text not null,                 -- SALIDA / RETORNO
  fecha_hora timestamptz not null,
  conductor text,
  registrado_por text,
  km int,
  observacion text,
  created_at timestamptz not null default now()
);

-- ------------------------------------------------------------
-- OC LÍNEAS — importadas del export de OC de Tango Gestión (ver
-- sql/004_ordenes_compra.sql para el detalle del criterio de carga).
-- No tiene relación con las tablas de Flota — es el módulo
-- "Órdenes de Compra" (indicador de compras), independiente.
-- ------------------------------------------------------------
create table compras_oc_lineas (
  id uuid primary key default gen_random_uuid(),
  orden_compra text not null,
  fecha date not null,
  comprador_cod text,
  comprador_nombre text,
  proveedor_cod text,
  proveedor_nombre text,
  articulo_cod text not null,
  articulo_desc text,
  deposito text,
  cant_pedida numeric not null default 0,
  cant_recibida numeric not null default 0,
  cant_pendiente numeric not null default 0,
  precio_unitario numeric,
  importe numeric,
  archivo_origen text,
  actualizado_en timestamptz not null default now(),
  created_at timestamptz not null default now()
);

-- ------------------------------------------------------------
-- STOCK — módulo aparte, sin relación con Flota ni con Órdenes de
-- Compra. Alimentado por el export de saldos de Capataz: una foto del
-- stock a la fecha, con una fila por lote/partida (para el total de
-- un artículo hay que sumar `saldo` entre sus filas). Cada carga
-- reemplaza la tabla entera (no es incremental como compras_oc_lineas
-- — el archivo ya es la foto completa, no hace falta razonar qué
-- tocar). compras_stock_minimos es la lista curada a mano de qué
-- artículos trackear con un piso de stock.
-- ------------------------------------------------------------
create table compras_stock_saldos (
  id uuid primary key default gen_random_uuid(),
  cod_articulo text not null,
  descripcion text,
  desc_adicional text,
  n_partida text,
  n_despacho text,
  saldo numeric not null default 0,
  unidad_medida text,
  cod_deposito text,
  nombre_deposito text,
  fecha date,
  fecha_vto date,
  archivo_origen text,
  actualizado_en timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create table compras_stock_minimos (
  id uuid primary key default gen_random_uuid(),
  cod_articulo text not null unique,
  descripcion text,
  unidad_medida text,
  stock_minimo numeric not null default 0,
  notas text,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now()
);

-- ------------------------------------------------------------
-- PROVEEDORES — agenda manual por rubro. La pertenencia proveedor→grupo
-- se guarda en compras_proveedores_grupos (muchos-a-muchos). Las OC
-- aportan historial; compras_articulos_grupo queda para el filtro de
-- artículos de Cotizaciones. grupo_manual_id es una columna legada.
-- ------------------------------------------------------------
create table compras_grupos (
  id uuid primary key default gen_random_uuid(),
  nombre text not null unique,
  created_at timestamptz not null default now()
);

create table compras_articulos_grupo (
  cod_articulo text primary key,
  descripcion text,
  grupo_id uuid not null references compras_grupos(id) on delete cascade,
  actualizado_en timestamptz not null default now()
);

create table compras_proveedores (
  id uuid primary key default gen_random_uuid(),
  nombre text not null,
  cod_tango text,
  grupo_manual_id uuid references compras_grupos(id) on delete set null,
  estado text not null default 'ACTIVO' check (estado in ('ACTIVO', 'SUSPENDIDO')),
  tango_id bigint,
  cuit text,
  nombre_fantasia text,
  domicilio text,
  localidad text,
  codigo_postal text,
  telefono_tango text,
  email_tango text,
  condicion_pago_tango text,
  tango_habilitado boolean,
  sincronizado_tango_en timestamptz,
  notas text,
  created_at timestamptz not null default now(),
  actualizado_en timestamptz not null default now()
);

create table compras_proveedores_grupos (
  proveedor_id uuid not null references compras_proveedores(id) on delete cascade,
  grupo_id uuid not null references compras_grupos(id) on delete cascade,
  estado text not null default 'ACTIVO' check (estado in ('PREFERIDO', 'ACTIVO', 'ALTERNATIVO', 'SUSPENDIDO')),
  notas text,
  origen text not null default 'MANUAL' check (origen in ('MANUAL', 'MIGRADO')),
  created_at timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  primary key (proveedor_id, grupo_id)
);

create table compras_proveedores_contactos (
  id uuid primary key default gen_random_uuid(),
  proveedor_id uuid not null references compras_proveedores(id) on delete cascade,
  nombre text,
  telefono text,
  email text,
  notas text,
  created_at timestamptz not null default now()
);

-- Evaluación de Proveedores (PG-7.03, ver sql/037_proveedores_evaluacion_oc.sql
-- y CLAUDE.md sección 16) — un botón "⚠️ Evaluar esta OC" en Órdenes de
-- Compra marca la OC solo cuando tuvo un problema real; una OC sin fila
-- acá cuenta como "salió bien" por default. orden_compra como PK: una
-- sola evaluación vigente por orden.
create table compras_proveedores_evaluaciones (
  orden_compra text primary key,
  proveedor_id uuid references compras_proveedores(id) on delete set null,
  proveedor_nombre text,
  resultado text not null check (resultado in ('RECHAZADO', 'APROBADO_CON_DESVIO')),
  observacion text,
  creado_por text,
  creado_en timestamptz not null default now()
);

-- Historial real 2014-2025, migrado del Excel que Compras llevaba a mano
-- fuera del tablero (ver sql/038_proveedores_evaluacion_historico.sql y
-- CLAUDE.md sección 16.10). _totales alimenta el denominador del % de
-- calidad, por proveedor Y AÑO (para poder ver/comparar años puntuales,
-- no solo el acumulado); _detalle es el itemizado de las entregas con
-- problema, mostrado junto a los reclamos manuales.
create table compras_proveedores_evaluacion_historico_totales (
  proveedor_id uuid not null references compras_proveedores(id) on delete cascade,
  anio integer not null,
  total_entregas integer not null default 0,
  aprobadas integer not null default 0,
  rechazadas integer not null default 0,
  aprobadas_con_desvio integer not null default 0,
  fuente text not null default 'Excel F43/F58 2014-2025',
  cargado_en timestamptz not null default now(),
  primary key (proveedor_id, anio)
);

create table compras_proveedores_evaluacion_historico_detalle (
  id bigint generated by default as identity primary key,
  proveedor_id uuid references compras_proveedores(id) on delete cascade,
  proveedor_nombre_excel text,
  anio integer,
  fecha date,
  oc_ref text,
  resultado text not null check (resultado in ('RECHAZADO', 'APROBADO_CON_DESVIO')),
  observacion text,
  cargado_en timestamptz not null default now()
);

-- ------------------------------------------------------------
-- NOTAS DE PEDIDO — lo que se le manda al proveedor para confirmar
-- una cotización cuando hay urgencia o se contrata un servicio (ver
-- sql/007_notas_pedido.sql). numero sale de una secuencia real de
-- Postgres (arranca en 8123, siguiendo la numeración real que traían
-- del Word). Vínculo simple con Orden de Compra para el seguimiento:
-- PENDIENTE hasta que se la asocia a un N° de compras_oc_lineas.orden_compra.
-- ------------------------------------------------------------
create sequence compras_np_numero_seq start 8123;

create table compras_notas_pedido (
  id uuid primary key default gen_random_uuid(),
  numero integer not null unique default nextval('compras_np_numero_seq'),
  fecha date not null default current_date,
  proveedor_id uuid references compras_proveedores(id) on delete set null,
  proveedor_nombre text not null,
  ot text,
  cotizacion_ref text,
  items jsonb not null default '[]',
  moneda text not null default 'ARS' check (moneda in ('ARS', 'USD')),
  mas_iva boolean not null default true,
  bonificacion text,
  fecha_entrega text,
  entrega_parcial text,
  condiciones_pago text,
  lugar_entrega text,
  adjuntos text,
  revisado_por text,
  estado text not null default 'PENDIENTE' check (estado in ('PENDIENTE', 'VINCULADA', 'CERRADA')),
  orden_compra_vinculada text,
  vinculada_en timestamptz,
  -- Cerrar sin OC vinculada (ver sql/029_notas_pedido_cerrada.sql y
  -- CLAUDE.md sección 8.2) — caso real: la NP se cumplió igual pero el
  -- material entró directo a stock sin pasar por una OC formal, o se
  -- canceló/resolvió de otra forma. tipo_cierre distingue cuál de las
  -- dos fue, elegido obligatoriamente al cerrar.
  tipo_cierre text check (tipo_cierre is null or tipo_cierre in ('CUMPLIDA', 'CANCELADA')),
  motivo_cierre text,
  cerrada_en timestamptz,
  -- Leyenda/aclaración libre que se imprime en el PDF de la NP (ver
  -- sql/032_notas_pedido_nota_aclaratoria.sql y CLAUDE.md sección 8.3) —
  -- se puede cargar al crear la NP o agregar/editar después en cualquier
  -- momento (estado PENDIENTE, VINCULADA o CERRADA), a diferencia de
  -- "adjuntos" que es solo información interna y nunca se imprime.
  nota_aclaratoria text,
  -- CUIT del proveedor, impreso junto a "Sres." en el PDF (ver
  -- sql/035_notas_pedido_cuit.sql y CLAUDE.md sección 8.3) — precargado
  -- solo si el proveedor elegido ya tiene CUIT en su ficha, pero texto
  -- libre editable.
  cuit text,
  created_at timestamptz not null default now()
);

-- ------------------------------------------------------------
-- USUARIOS — login por PIN (no es autenticación real, ver
-- sql/008_usuarios.sql). Sirve para saber quién autorizó cada Nota
-- de Pedido (compras_notas_pedido.revisado_por).
-- ------------------------------------------------------------
create table compras_usuarios (
  id uuid primary key default gen_random_uuid(),
  nombre text not null unique,
  pin text,
  activo boolean not null default true,
  created_at timestamptz not null default now(),
  -- null = sin restricción (admin, ve todos los módulos, ver sql/019_usuarios_modulos.sql);
  -- un array (ej. ["flota","oc"]) restringe el nav a esos módulos — solo a nivel interfaz.
  modulos_habilitados jsonb
);

-- ------------------------------------------------------------
-- COTIZACIONES — solicitudes de cotización armadas desde el export
-- de Capataz ("Venta y Compras → Movimientos → Gestión personalizada
-- de ventas y compras"), ver sql/013_cotizaciones.sql,
-- sql/014_cotizaciones_bloques.sql y sql/015_cotizaciones_confirmado.sql.
-- `bloque` es una etiqueta libre (ej. "Pañol"/"Despacho") que divide una
-- misma solicitud en grupos con su propia lista de proveedores invitados
-- cada uno; `confirmado` marca un ítem como compra ya decidida (se
-- oculta de la comparativa) — ver CLAUDE.md sección 9.
-- ------------------------------------------------------------
create table compras_cotizaciones (
  id uuid primary key default gen_random_uuid(),
  nombre text not null,
  fecha date not null default current_date,
  estado text not null default 'ABIERTA' check (estado in ('ABIERTA', 'CERRADA')),
  created_at timestamptz not null default now()
);

create table compras_cotizaciones_items (
  id uuid primary key default gen_random_uuid(),
  cotizacion_id uuid not null references compras_cotizaciones(id) on delete cascade,
  nro_solicitud text,
  cod_articulo text not null,
  descripcion text,
  desc_adicional text,
  cant_ums numeric,
  ums text,
  cant_umc numeric,
  umc text,
  t_comp text,
  n_ot text,
  a_comprar boolean not null default true,
  bloque text not null default '',
  ganador_proveedor_id uuid references compras_proveedores(id) on delete set null,
  ganador_manual boolean not null default false,
  confirmado boolean not null default false,
  -- Fecha real en que se confirmó la compra (ver sql/028_cotizaciones_confirmado_en.sql
  -- y CLAUDE.md sección 14) — alimenta el consolidado de compras por semana.
  confirmado_en timestamptz,
  duplicado_aceptado boolean not null default false
);

create table compras_cotizaciones_proveedores (
  id uuid primary key default gen_random_uuid(),
  cotizacion_id uuid not null references compras_cotizaciones(id) on delete cascade,
  proveedor_id uuid not null references compras_proveedores(id) on delete cascade,
  bloque text not null default '',
  condicion_pago text,
  unique (cotizacion_id, proveedor_id, bloque)
);

create table compras_cotizaciones_precios (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references compras_cotizaciones_items(id) on delete cascade,
  proveedor_id uuid not null references compras_proveedores(id) on delete cascade,
  precio_unitario numeric,
  moneda text not null default 'ARS' check (moneda in ('ARS', 'USD')),
  -- El proveedor cotizó una medida/spec distinta a la pedida (ej. otro
  -- espesor) pero el precio igual se quiere comparar contra el resto —
  -- ver sql/027_cotizaciones_precio_alternativo.sql y CLAUDE.md 9.2.
  alternativo boolean not null default false,
  nota_alternativo text,
  unique (item_id, proveedor_id)
);

-- Largo comercial de barra (mts) por artículo, para poder ajustar la
-- Cantidad de Cotizaciones a un múltiplo entero de barra antes de
-- pedírselo al proveedor (no se puede comprar media barra) — ver
-- sql/018_articulos_largo_barra.sql y CLAUDE.md sección 9.
create table compras_articulos_largo_barra (
  cod_articulo text primary key,
  largo_barra numeric not null,
  updated_at timestamptz not null default now()
);

-- Módulo Materiales OT — seguimiento por OT del export de Capataz
-- "Gestión personalizada de Ventas y Compras" (ver sql/020_materiales_ot.sql
-- y sql/022_materot_kg_por_etapa.sql, CLAUDE.md sección 13). Foto
-- completa del estado (reemplaza toda la tabla en cada carga, igual
-- criterio que compras_stock_saldos). Capataz trae el kg equivalente de
-- CADA etapa (kg_cotiz/kg_plan/kg_solic/kgs_comprados/kg_asig/
-- kg_recibido/kg_entregado) — no hace falta derivar ningún factor.
create table compras_materot_items (
  id bigint generated always as identity primary key,
  capataz_id bigint,
  id_vproy bigint,
  numero text,
  version int,
  estado_proy text,
  t_ot text,
  n_ot text,
  cod_articulo text,
  agrupacion text,
  descripcion text,
  desc_adicional text,
  ume text,
  cant_cotiz numeric,
  kg_cotiz numeric,
  cant_plan numeric,
  kg_plan numeric,
  cant_solic numeric,
  kg_solic numeric,
  comprado numeric,
  kgs_comprados numeric,
  cant_asig numeric,
  kg_asig numeric,
  recibido numeric,
  kg_recibido numeric,
  entregado numeric,
  kg_entregado numeric,
  estado text,
  archivo_origen text,
  created_at timestamptz not null default now()
);

-- Agrupación manual de "OT adicionales" bajo su OT madre — sin patrón
-- numérico que lo infiera solo, lo carga el usuario a mano.
create table compras_materot_ot_grupos (
  n_ot_hija text primary key,
  n_ot_madre text not null,
  created_at timestamptz not null default now()
);

-- Nombre de proyecto y cliente por OT (ver sql/023_materot_ot_info.sql)
-- — export de referencia aparte, distinto del de ítems.
create table compras_materot_ot_info (
  n_ot text primary key,
  nombre_proyecto text,
  cliente text,
  archivo_origen text,
  created_at timestamptz not null default now()
);

-- Archivado de OT viejas/cerradas en Materiales OT (ver
-- sql/021_materot_archivado.sql y CLAUDE.md sección 13) — por OT
-- efectiva (madre + adicionales agrupadas juntas).
create table compras_materot_ot_archivadas (
  n_ot text primary key,
  archivado_en timestamptz not null default now()
);

-- Histórico diario del dólar oficial (Banco Nación) — ver
-- sql/030_dolar_historico.sql y CLAUDE.md sección 13.11. Se carga desde
-- la API pública de ArgentinaDatos, sin backend propio.
create table compras_dolar_historico (
  fecha date primary key,
  compra numeric,
  venta numeric,
  actualizado_en timestamptz not null default now()
);

-- Presupuesto en precio por OT, por ARTÍCULO (ver sql/031_materot_presupuesto.sql
-- y CLAUDE.md sección 13.13) — por ahora cargado a mano desde un PDF
-- aparte: un precio en U$S por KG por cada artículo, dentro de una OT
-- efectiva (madre + adicionales juntas).
create table compras_materot_presupuesto_precios (
  n_ot text not null,
  cod_articulo text not null,
  precio_usd numeric not null,
  actualizado_en timestamptz not null default now(),
  primary key (n_ot, cod_articulo)
);

-- Ingeniería Tercerizada (ver sql/033_ing_tercerizada.sql y CLAUDE.md
-- sección 15) — un pedido agrupa una o varias estructuras (items
-- jsonb, mismo patrón que compras_notas_pedido), con un monto final
-- pagado (sin desglose por hora) para calcular costo/kg y costo/hora.
-- `nota_pedido_id` es un vínculo manual opcional con una Nota de
-- Pedido real (mismo criterio que Notas de Pedido ↔ Orden de Compra) o
-- se genera automáticamente desde acá. `valor_hora` es la tarifa
-- $/hora de ingeniería, para calcular `monto_pagado` desde las horas
-- estimadas en vez de copiarlo a mano de la OC real.
create table compras_ing_terceriza_pedidos (
  id uuid primary key default gen_random_uuid(),
  contratista text not null,
  -- Resuelto por nombre exacto contra compras_proveedores al guardar
  -- (sql/036_ing_terceriza_contratista_proveedor.sql) — no ata la carga
  -- a que el contratista ya tenga ficha, sigue siendo texto libre.
  contratista_proveedor_id uuid references compras_proveedores(id) on delete set null,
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
create index idx_ing_terceriza_pedidos_fecha on compras_ing_terceriza_pedidos (fecha);

-- ------------------------------------------------------------
-- ÍNDICES
-- ------------------------------------------------------------
create index idx_compras_mantenimientos_vehiculo on compras_mantenimientos(vehiculo_id);
create index idx_compras_vtv_vehiculo on compras_vtv(vehiculo_id);
create index idx_compras_documentos_vehiculo on compras_documentos(vehiculo_id);
create index idx_compras_documentos_categoria on compras_documentos(categoria);
create index idx_compras_solicitudes_estado on compras_solicitudes(estado);
create index idx_compras_solicitudes_fecha_uso on compras_solicitudes(fecha_uso);
create index idx_compras_movimientos_vehiculo on compras_movimientos(vehiculo_id);
create index idx_compras_movimientos_fecha on compras_movimientos(fecha_hora);
create index idx_compras_oc_orden on compras_oc_lineas(orden_compra);
create index idx_compras_oc_fecha on compras_oc_lineas(fecha);
create index idx_compras_oc_proveedor on compras_oc_lineas(proveedor_cod);
create index idx_compras_stock_articulo on compras_stock_saldos(cod_articulo);
create index idx_materot_items_n_ot on compras_materot_items(n_ot);
create index idx_materot_items_cod_articulo on compras_materot_items(cod_articulo);
create index idx_compras_stock_deposito on compras_stock_saldos(cod_deposito);
create index idx_compras_articulos_grupo_grupo on compras_articulos_grupo(grupo_id);
create index idx_compras_proveedores_cod_tango on compras_proveedores(cod_tango);
create unique index idx_compras_proveedores_tango_id on compras_proveedores(tango_id);
create index idx_compras_proveedores_grupos_grupo on compras_proveedores_grupos(grupo_id);
create index idx_compras_proveedores_contactos_proveedor on compras_proveedores_contactos(proveedor_id);
create index idx_compras_proveedores_evaluaciones_proveedor on compras_proveedores_evaluaciones(proveedor_id);
create index idx_compras_proveedores_eval_hist_totales_proveedor on compras_proveedores_evaluacion_historico_totales(proveedor_id);
create index idx_compras_proveedores_eval_hist_detalle_proveedor on compras_proveedores_evaluacion_historico_detalle(proveedor_id);
create index idx_compras_np_estado on compras_notas_pedido(estado);
create index idx_compras_np_proveedor on compras_notas_pedido(proveedor_id);
create index idx_compras_cot_items_cotizacion on compras_cotizaciones_items(cotizacion_id);
create index idx_compras_cot_prov_cotizacion on compras_cotizaciones_proveedores(cotizacion_id);
create index idx_compras_cot_precios_item on compras_cotizaciones_precios(item_id);
create index idx_compras_cot_precios_proveedor on compras_cotizaciones_precios(proveedor_id);

-- ------------------------------------------------------------
-- VISTAS — "último vencimiento vigente" por vehículo
-- Los vencimientos viven en tablas de historial (compras_vtv,
-- compras_documentos), estas vistas resuelven el registro más
-- reciente de cada una para mostrar semáforos y alertas sin tener
-- que repetir la lógica en cada módulo JS.
-- ------------------------------------------------------------
create view compras_vw_vtv_actual as
select distinct on (vehiculo_id)
  vehiculo_id, fecha_tramite, resultado, vencimiento
from compras_vtv
order by vehiculo_id, fecha_tramite desc nulls last;

-- "Vigente" por vehículo + categoría (SEGURO / PERMISO por separado,
-- un vehículo puede tener uno de cada).
create view compras_vw_documento_actual as
select distinct on (vehiculo_id, categoria)
  vehiculo_id, categoria, tipo, organismo, vencimiento, archivo_url
from compras_documentos
order by vehiculo_id, categoria, vencimiento desc nulls last;

-- Vista combinada usada por el dashboard de Flota para el semáforo
-- de vencimientos (VTV / seguro) por vehículo.
create view compras_vw_vehiculos_vencimientos as
select
  v.id as vehiculo_id,
  v.patente,
  v.estado,
  vtv.vencimiento as vtv_vencimiento,
  seg.vencimiento as seguro_vencimiento
from compras_vehiculos v
left join compras_vw_vtv_actual vtv on vtv.vehiculo_id = v.id
left join compras_vw_documento_actual seg on seg.vehiculo_id = v.id and seg.categoria = 'SEGURO'
where v.activo = true;

-- ------------------------------------------------------------
-- STORAGE — bucket para el frente de los documentos (pólizas de
-- seguro y permisos/habilitaciones comparten el mismo bucket). Ver
-- módulo Flota/Documentación: se sube el archivo y solo se tipea el
-- vencimiento (+ tipo/organismo si es PERMISO).
-- ------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('compras-documentos', 'compras-documentos', true, 10485760, array['application/pdf','image/png','image/jpeg'])
on conflict (id) do nothing;

drop policy if exists "compras_documentos_select" on storage.objects;
create policy "compras_documentos_select" on storage.objects
  for select using (bucket_id = 'compras-documentos');

drop policy if exists "compras_documentos_insert" on storage.objects;
create policy "compras_documentos_insert" on storage.objects
  for insert with check (bucket_id = 'compras-documentos');

drop policy if exists "compras_documentos_update" on storage.objects;
create policy "compras_documentos_update" on storage.objects
  for update using (bucket_id = 'compras-documentos');

drop policy if exists "compras_documentos_delete" on storage.objects;
create policy "compras_documentos_delete" on storage.objects
  for delete using (bucket_id = 'compras-documentos');

-- ============================================================
-- SEGURIDAD: como este proyecto es compartido con RRHH y hoy no hay
-- RLS en las tablas compras_*, cualquiera con la anon key (que va
-- hardcodeada en index.html / porteria.html / solicitud.html) puede
-- leer/escribir estas tablas. Evaluar RLS antes de repartir los
-- links de porteria.html / solicitud.html fuera del área de Compras.
--
-- NOTA: no tengo certeza de que este sea el mejor diseño para tu
-- caso puntual (ej. si conviene guardar solo el vencimiento vigente
-- en compras_vehiculos en vez de resolverlo por vista). Es un punto
-- de partida razonable — revisar antes de considerarlo definitivo.
-- ============================================================
