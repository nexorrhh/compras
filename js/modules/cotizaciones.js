// ============================================================
// Módulo Cotizaciones — solicitudes de cotización armadas a partir
// del export de Capataz ("Venta y Compras → Movimientos → Gestión
// personalizada de ventas y compras"). Reemplaza el flujo manual de
// pintar de amarillo en el Excel lo que ya hay en stock: acá se
// marca con un dato (`a_comprar`), se invita a los proveedores que
// van a cotizar, se cargan sus precios por artículo y se arma una
// comparativa con el más barato resaltado por fila y un resumen por
// proveedor en las unidades reales del archivo (kg/lts/uni — no se
// inventa una conversión a una unidad común) para poder repartir la
// compra respetando mínimos por proveedor.
// ============================================================
import { SB } from '../supabase-client.js';
import { toast, om, cm, norm, txt, num, fetchAll, escAttr, fmt, obtenerDolarReferencia, obtenerDolarEnFecha, consumirDeepLinkPendiente } from '../utils.js';
import { animateContent, isDisclosureOpen, revealElement, setDisclosure, transitionViews } from '../motion.js';

let COTIZACIONES = [];
let ITEMS_RESUMEN = [];     // {cotizacion_id, a_comprar} de TODAS las solicitudes — solo para los contadores de la lista
let INVITADOS_RESUMEN = []; // {cotizacion_id} de TODAS las solicitudes — ídem
let PROVEEDORES = [];       // catálogo con ficha propia (compras_proveedores) {id, nombre, cod_tango}
let OC_LINEAS_MIN = [];     // {proveedor_cod, proveedor_nombre} de compras_oc_lineas — para sugerir también proveedores "detectados" sin ficha todavía (ver 9.4/7.2)
let GRUPOS = [];            // compras_grupos completo {id, nombre}
let PROVEEDORES_GRUPOS = []; // agenda manual proveedor↔grupo (para invitar un rubro completo)
let ARTICULOS_GRUPO_MAP = new Map(); // cod_articulo -> grupo_id (compras_articulos_grupo, misma clasificación que Proveedores)
let ARTICULOS_LARGO_BARRA = new Map(); // cod_articulo -> largo_barra (compras_articulos_largo_barra, ver ajustarABarraEntera())
let CATALOGO_ARTICULOS = null; // cod_articulo -> {cod_articulo, descripcion, unidad} — lazy, ver cargarCatalogoArticulos()
let CODIGOS_CON_PRECIO = null; // cod_articulo -> descripcion — lazy, solo artículos con al menos un precio cargado (ver cargarCodigosConPrecio())
let ITEM_EDITANDO_ID = null; // id del ítem manual que se está editando en mCOTITEM — null = modal en modo "agregar"
let ALT_PENDIENTE = null; // {itemId, proveedorId} del precio que se está por marcar alternativo en mALTERNATIVO
let DEVOLUCION_PROVEEDOR_ID = null; // proveedor_id para el que se va a generar la devolución desde mCOTDEVOLUCION

let COT_ACTUAL = null;      // la solicitud abierta en la vista detalle
let ITEMS = [];             // items de COT_ACTUAL
let INVITADOS = [];         // [{id, proveedor_id, nombre}] de COT_ACTUAL
let PRECIOS = [];           // [{id, item_id, proveedor_id, precio_unitario, moneda}] de COT_ACTUAL
let COL_MONEDA = {};        // proveedor_id -> 'ARS'|'USD' — moneda con la que se cargan los PRÓXIMOS precios de esa columna
let PROV_MODAL_ID = null;   // proveedor_id que se está cargando en el modal mCOTPROV
let BLOQUE_TAB = '';        // bloque actualmente seleccionado ('' = General) — reemplaza al viejo <select>, ver poblarTabsBloque()
let DUPLICADOS = new Map(); // cod_articulo -> [{id, nombre}] de OTRAS solicitudes abiertas que también lo tienen a comprar (ver buscarDuplicadosEntreSolicitudes)
let HISTORIAL_COMPARAR = new Map(); // cod_articulo -> [{fecha, proveedor_id, proveedor_nombre, precioUSD}] desc por fecha — ver cargarHistorialParaComparar()

// ------------------------------------------------------------
// Historial de precios por artículo (vista "📈 Historial de precios",
// prefijo HIST_/coth_). Ver sección "Historial de precios" más abajo.
// ------------------------------------------------------------
let HIST_COD = null;
let HIST_FILAS = [];
let HIST_MODAL_COD = null; // mismo tipo de guarda que HIST_COD, pero para el modal rápido (ver abrirHistorialModal())
const HIST_CHARTS = {}; // prefijo ('coth' página completa, 'mhist' modal rápido) -> instancia Chart.js activa, para poder destruir antes de recrear

// ------------------------------------------------------------
// Vista "Pendientes (todas las solicitudes)" — junta lo que todavía no
// está confirmado en NINGUNA solicitud ABIERTA, agrupado por artículo,
// para poder cotizarlo/repartirlo una sola vez en vez de solicitud por
// solicitud. Ver renderTablaPendientes() más abajo. Prefijo PEND_.
// ------------------------------------------------------------
let PEND_ITEMS = [];        // ítems a_comprar=true/confirmado=false de TODAS las solicitudes ABIERTAS (ya sin duplicados de Capataz, ver cargarPendientesGlobal())
let PEND_COTS = new Map();  // cotizacion_id -> {id, nombre, created_at} de las solicitudes ABIERTAS
let PEND_INVITADOS = [];    // [{proveedor_id, nombre}] invitados a esta sesión (derivados de compras_cotizaciones_proveedores)
let PEND_PRECIOS = [];      // [{item_id, proveedor_id, precio_unitario, moneda}] de todos los PEND_ITEMS
let PEND_COL_MONEDA = {};   // proveedor_id -> 'ARS'|'USD', default para el próximo precio (mismo criterio que COL_MONEDA)
let PEND_GRUPOS = [];       // computado por agruparPendientesPorArticulo(): [{cod_articulo, descripcion, desc_adicional, ums, umc, cant_ums, cant_umc, itemIds, origenes:[{cotizacion_id,nombre,bloque,cant_ums,cant_umc,itemId,ganador_proveedor_id}]}]

const SIMBOLO = m => m === 'USD' ? 'U$S' : '$';
const numFmt = (n, dec = 2) => Number(n || 0).toLocaleString('es-AR', { maximumFractionDigits: dec });
const fmtMonto = (n, moneda) => SIMBOLO(moneda) + (moneda === 'USD' ? ' ' : '') + numFmt(n, 2);

// ------------------------------------------------------------
// Parseo del Excel (export de Capataz — Gestión Personalizada de
// Ventas y Compras). Las filas en blanco que separan bloques
// (Pañol/Despacho) en el archivo real se saltean solas.
// ------------------------------------------------------------
function parseWorkbookCotizacion(arrayBuffer) {
  const wb = XLSX.read(arrayBuffer, { type: 'array', cellDates: true });
  const sheet = wb.Sheets[wb.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, cellDates: true, defval: null });
  if (!rows.length) return [];

  const header = rows[0].map(norm);
  const idx = name => header.indexOf(name);
  const col = {
    nroSolic: idx('NRO_SOLIC'), articulo: idx('COD_ARTICU'), desc: idx('DESCRIPCIO'), descAdic: idx('DESC_ADIC'),
    cantUms: idx('CANT_UMS'), ums: idx('UMS'), cantUmc: idx('CANT_UMC'), umc: idx('UMC'),
    tComp: idx('T_COMP'), nOt: idx('N_OT'),
  };
  if (col.articulo === -1) throw new Error('No se encontró la columna esperada en el archivo (falta "COD_ARTICU").');

  const out = [];
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    if (!r || r.every(c => c === null || c === '')) continue;
    const articulo = txt(r[col.articulo]);
    if (!articulo) continue;
    out.push({
      nro_solicitud: col.nroSolic >= 0 ? txt(r[col.nroSolic]) : null,
      cod_articulo: articulo,
      descripcion: col.desc >= 0 ? txt(r[col.desc]) : null,
      desc_adicional: col.descAdic >= 0 ? txt(r[col.descAdic]) : null,
      cant_ums: col.cantUms >= 0 ? num(r[col.cantUms]) : null,
      ums: col.ums >= 0 ? txt(r[col.ums]) : null,
      cant_umc: col.cantUmc >= 0 ? num(r[col.cantUmc]) : null,
      umc: col.umc >= 0 ? txt(r[col.umc]) : null,
      t_comp: col.tComp >= 0 ? txt(r[col.tComp]) : null,
      n_ot: col.nOt >= 0 ? txt(r[col.nOt]) : null,
    });
  }
  return out;
}

// ------------------------------------------------------------
// Carga
// ------------------------------------------------------------
async function cargarListado() {
  const [{ data: cots, error: e1 }, { data: itemsResumen, error: e2 }, { data: invResumen, error: e3 }] = await Promise.all([
    fetchAll(() => SB.from('compras_cotizaciones').select('*').order('fecha', { ascending: false })),
    fetchAll(() => SB.from('compras_cotizaciones_items').select('cotizacion_id,a_comprar')),
    fetchAll(() => SB.from('compras_cotizaciones_proveedores').select('cotizacion_id')),
  ]);
  if (e1) { toast(e1.message, 'er'); return; }
  if (e2) { toast(e2.message, 'er'); return; }
  if (e3) { toast(e3.message, 'er'); return; }
  COTIZACIONES = cots || [];
  ITEMS_RESUMEN = itemsResumen || [];
  INVITADOS_RESUMEN = invResumen || [];
}

async function cargarProveedores() {
  const [{ data: props, error: e1 }, { data: ocLineas, error: e2 }, { data: grupos, error: e3 }, { data: artGrupo, error: e4 }, { data: largoBarra, error: e5 }, { data: provGrupos, error: e6 }] = await Promise.all([
    fetchAll(() => SB.from('compras_proveedores').select('id,nombre,cod_tango,estado').order('nombre')),
    fetchAll(() => SB.from('compras_oc_lineas').select('proveedor_cod,proveedor_nombre')),
    SB.from('compras_grupos').select('*').order('nombre'),
    fetchAll(() => SB.from('compras_articulos_grupo').select('cod_articulo,grupo_id')),
    fetchAll(() => SB.from('compras_articulos_largo_barra').select('cod_articulo,largo_barra')),
    fetchAll(() => SB.from('compras_proveedores_grupos').select('proveedor_id,grupo_id,estado')),
  ]);
  if (e1) { toast(e1.message, 'er'); return; }
  if (e2) { toast(e2.message, 'er'); return; }
  if (e3) { toast(e3.message, 'er'); return; }
  if (e4) { toast(e4.message, 'er'); return; }
  if (e5) { toast(e5.message, 'er'); return; }
  if (e6) { toast(e6.message, 'er'); return; }
  PROVEEDORES = props || [];
  OC_LINEAS_MIN = ocLineas || [];
  GRUPOS = grupos || [];
  ARTICULOS_GRUPO_MAP = new Map((artGrupo || []).map(a => [a.cod_articulo, a.grupo_id]));
  ARTICULOS_LARGO_BARRA = new Map((largoBarra || []).map(a => [a.cod_articulo, a.largo_barra]));
  PROVEEDORES_GRUPOS = provGrupos || [];
  poblarGruposParaInvitar();
}

function poblarGruposParaInvitar() {
  const sel = document.getElementById('cot_grupo_invitar');
  if (!sel) return;
  const actual = sel.value;
  sel.innerHTML = '<option value="">Elegir grupo de proveedores...</option>' + GRUPOS.map(g => {
    const cant = PROVEEDORES_GRUPOS.filter(r => r.grupo_id === g.id && r.estado !== 'SUSPENDIDO').length;
    return `<option value="${g.id}">${escAttr(g.nombre)} (${cant})</option>`;
  }).join('');
  if ([...sel.options].some(o => o.value === actual)) sel.value = actual;
}

// Rubro/grupo de un ítem — reusa la misma clasificación por artículo que
// ya arma Proveedores (Clasificar artículos), así no hay que reclasificar
// nada para poder filtrar la comparativa por rubro (ver 9.2: los items de
// una misma solicitud suelen ir a proveedores distintos según el rubro —
// bulonería a un lado, perfiles/chapas a otro — y mezclarlos todos en la
// misma tabla la hacía ilegible).
function grupoNombreDeItem(item) {
  const grupoId = ARTICULOS_GRUPO_MAP.get(item.cod_articulo);
  if (!grupoId) return null;
  return GRUPOS.find(g => g.id === grupoId)?.nombre || null;
}

// La mayoría de los proveedores que aparecen en Órdenes de Compra
// todavía no tienen ficha propia en compras_proveedores (quedan
// "detectados", ver CLAUDE.md 7.2) — sin esto, invitar a cotizar
// quedaba limitado al puñado de proveedores que sí tienen ficha.
// Acá se ofrecen también los detectados; al elegir uno se le crea
// la ficha real en el momento (mismo criterio que "➕ Completar
// datos" en Proveedores → Catálogo), porque invitar necesita un
// proveedor_id real (FK).
function obtenerCandidatosParaInvitar() {
  const codTangoConFicha = new Set(PROVEEDORES.map(p => p.cod_tango).filter(Boolean));
  const vistos = new Set();
  const virtuales = [];
  for (const l of OC_LINEAS_MIN) {
    if (!l.proveedor_cod || codTangoConFicha.has(l.proveedor_cod) || vistos.has(l.proveedor_cod)) continue;
    vistos.add(l.proveedor_cod);
    virtuales.push({ id: null, nombre: l.proveedor_nombre || l.proveedor_cod, cod_tango: l.proveedor_cod, virtual: true });
  }
  return [...PROVEEDORES, ...virtuales];
}

// ------------------------------------------------------------
// Vista lista
// ------------------------------------------------------------
function renderLista() {
  const estadoF = document.getElementById('cot_f_estado')?.value ?? 'ABIERTA';
  const q = (document.getElementById('cot_f_q')?.value || '').trim().toUpperCase();
  let lista = COTIZACIONES.slice();
  if (estadoF) lista = lista.filter(c => c.estado === estadoF);
  if (q) lista = lista.filter(c => (c.nombre || '').toUpperCase().includes(q));

  const tb = document.getElementById('t-cot-lista');
  if (!tb) return;
  if (!lista.length) { tb.innerHTML = '<tr><td colspan="5" style="text-align:center;padding:18px;color:var(--muted)">Sin solicitudes</td></tr>'; return; }

  tb.innerHTML = lista.map(c => {
    const items = ITEMS_RESUMEN.filter(i => i.cotizacion_id === c.id);
    const aComprar = items.filter(i => i.a_comprar).length;
    const invitados = INVITADOS_RESUMEN.filter(i => i.cotizacion_id === c.id).length;
    return `<tr class="oc-row" onclick="window.cotizaciones.abrirDetalle('${c.id}')">
      <td>${escAttr(c.nombre)}</td>
      <td>${fmt(c.fecha)}</td>
      <td>${aComprar} de ${items.length}</td>
      <td>${invitados}</td>
      <td><span class="badge ${c.estado === 'ABIERTA' ? 'vigente' : 'comp'}">${c.estado === 'ABIERTA' ? 'Abierta' : 'Cerrada'}</span></td>
    </tr>`;
  }).join('');
}

// Un mismo artículo puede terminar cargado en más de una solicitud
// ABIERTA a la vez — normalmente porque el mismo archivo/solicitud de
// Capataz se terminó importando dos veces en la app, en dos solicitudes
// con nombre distinto ("URG" y "Varias OT"). Sin avisar esto, Compras
// puede terminar cotizando o comprando el mismo material dos veces por
// separado.
//
// El criterio es `nro_solicitud` — el número de solicitud QUE YA TRAE
// CAPATAZ (columna `nro_solic` del export, ver 9.1), no el nombre de la
// solicitud en esta app. Se descartó comparar por artículo+OT (primera
// versión): pedir el mismo perfil para la misma OT dos veces puede ser
// perfectamente legítimo (una necesidad real distinta, no un error de
// carga), mientras que un `nro_solicitud` repetido en otra solicitud
// ABIERTA **siempre** significa que esa misma solicitud de Capataz ya
// está cargada en otro lado — Capataz nunca reutiliza ese número para
// un pedido distinto (pedido explícito del usuario, 2026-09-16: "es lo
// más sencillo... si un número de solicitud se repite significa que esa
// cotización ya está cargada"). Un ítem sin `nro_solicitud` (dato viejo,
// o el archivo no lo traía) no se compara — no hay con qué, no se
// inventa una regla para ese caso.
//
// Se considera "en cotización" un ítem con `a_comprar = true` y
// `confirmado = false` en una solicitud con `estado = 'ABIERTA'` — si ya
// se confirmó esa compra o la solicitud se cerró, no es un duplicado
// activo, es historial, no hace falta avisar.
//
// **Siempre gana la solicitud más vieja**: se compara
// `compras_cotizaciones.created_at` — el apartado por duplicado solo
// aparece en la(s) solicitud(es) más NUEVA(s); la más vieja de todas las
// que tienen ese `nro_solicitud` nunca se marca a sí misma, sin importar
// desde cuál de las dos se la esté mirando. `cotizacionActual` es `null`
// al cargar un archivo nuevo (todavía no existe, así que por definición
// cualquier coincidencia ya existente es más vieja) o `{id, created_at}`
// de la solicitud ya creada que se está mirando en `abrirDetalle()`.
async function buscarDuplicadosEntreSolicitudes(items, cotizacionActual) {
  const resultado = new Map(); // clave nro_solicitud -> [{id, nombre}]
  const numeros = [...new Set(items.map(i => i.nro_solicitud).filter(Boolean))];
  if (!numeros.length) return resultado;
  let q = SB.from('compras_cotizaciones_items')
    .select('nro_solicitud,cotizacion_id,compras_cotizaciones(nombre,estado,created_at)')
    .in('nro_solicitud', numeros)
    .eq('a_comprar', true)
    .eq('confirmado', false);
  if (cotizacionActual?.id) q = q.neq('cotizacion_id', cotizacionActual.id);
  const { data, error } = await q;
  if (error || !data) return resultado;
  for (const row of data) {
    const cot = row.compras_cotizaciones;
    if (!cot || cot.estado !== 'ABIERTA') continue;
    // Si la solicitud que ya tiene este nro_solicitud es más NUEVA que
    // la actual, la actual es la vieja/legal — no se marca contra algo
    // más reciente que ella.
    if (cotizacionActual?.created_at && new Date(cot.created_at) >= new Date(cotizacionActual.created_at)) continue;
    if (!resultado.has(row.nro_solicitud)) resultado.set(row.nro_solicitud, []);
    const lista = resultado.get(row.nro_solicitud);
    if (!lista.some(x => x.id === row.cotizacion_id)) lista.push({ id: row.cotizacion_id, nombre: cot.nombre });
  }
  return resultado;
}

// Caso real reportado por el usuario (2026-10-25): confirmó una compra,
// nunca llegó a emitir la Orden de Compra real en Tango (Ingeniería pidió
// más material antes de eso) y al volver a cargar el Excel actualizado de
// la MISMA solicitud de Capataz, el sistema no avisó nada — porque
// buscarDuplicadosEntreSolicitudes() ignora a propósito los ítems ya
// `confirmado = true` (se tratan como "historial cerrado", no un
// duplicado activo). Esta función cubre ese agujero: busca el mismo
// `nro_solicitud` pero ya CONFIRMADO en otra parte — sin filtrar por
// `estado = 'ABIERTA'` de la solicitud vieja (a propósito: confirmar
// compra puede cerrar sola una solicitud — ver verificarCierreAutomatico
// — aunque nunca se haya emitido la OC real en Tango, así que el cierre
// acá no es garantía de nada). Pedido explícito del usuario: "solo
// avisar claro" (no un botón de resolución automática, ver renderAlerta
// ConfirmadosOtras()) — deshacer la confirmación vieja sigue siendo
// manual, con el ↩️ que ya existe en "Mostrar confirmados".
async function buscarConfirmadosEnOtrasSolicitudes(items, cotizacionActualId) {
  const resultado = new Map(); // nro_solicitud -> [{nombre, proveedor_nombre, confirmado_en}]
  const numeros = [...new Set(items.map(i => i.nro_solicitud).filter(Boolean))];
  if (!numeros.length) return resultado;
  let q = SB.from('compras_cotizaciones_items')
    .select('nro_solicitud,cotizacion_id,ganador_proveedor_id,confirmado_en,compras_cotizaciones(nombre)')
    .in('nro_solicitud', numeros)
    .eq('a_comprar', true)
    .eq('confirmado', true);
  if (cotizacionActualId) q = q.neq('cotizacion_id', cotizacionActualId);
  const { data, error } = await q;
  if (error || !data) return resultado;
  const provMap = new Map(PROVEEDORES.map(p => [p.id, p.nombre]));
  for (const row of data) {
    const cot = row.compras_cotizaciones;
    if (!cot) continue;
    if (!resultado.has(row.nro_solicitud)) resultado.set(row.nro_solicitud, []);
    resultado.get(row.nro_solicitud).push({
      nombre: cot.nombre,
      proveedor_nombre: provMap.get(row.ganador_proveedor_id) || '(?)',
      confirmado_en: row.confirmado_en,
    });
  }
  return resultado;
}

// Pinta (o esconde) el aviso persistente de la ficha — a diferencia del
// cartel de "ya cargada en otra solicitud" que solo aparece una vez al
// importar el archivo (confirm(), fácil de pasar por alto), este queda
// visible mientras la ficha esté abierta, para que no dependa de que
// alguien haya leído con atención ese cartel en su momento.
function renderAlertaConfirmadosOtras(mapa) {
  const el = document.getElementById('cot_confirmados_otras_alerta');
  if (!el) return;
  if (!mapa.size) { el.style.display = 'none'; el.innerHTML = ''; return; }
  const detalle = [...mapa.entries()].map(([nro, filas]) => {
    const porSolicitud = new Map();
    filas.forEach(f => {
      if (!porSolicitud.has(f.nombre)) porSolicitud.set(f.nombre, []);
      porSolicitud.get(f.nombre).push(f);
    });
    const detSolic = [...porSolicitud.entries()].map(([nombreSolic, fs]) => {
      const fechas = fs.map(f => f.confirmado_en).filter(Boolean).sort();
      const fechaTxt = fechas.length ? fmt(fechas[0].slice(0, 10)) : null;
      const provs = [...new Set(fs.map(f => f.proveedor_nombre))].join(', ');
      return `"${escAttr(nombreSolic)}"${fechaTxt ? ` (confirmada el ${fechaTxt}, a ${escAttr(provs)})` : ` (a ${escAttr(provs)})`}`;
    }).join('; ');
    return `N° ${escAttr(formatOTExport(nro))} (${filas.length} artículo${filas.length === 1 ? '' : 's'}) — ya confirmada en: ${detSolic}`;
  }).join('<br>');
  el.innerHTML = `🔁 <strong>Ojo:</strong> esta solicitud trae artículos cuyo N° de solicitud de Capataz ya había sido <strong>confirmado</strong> antes en otra parte, sin que conste necesariamente una Orden de Compra real en Tango. Si esa compra vieja no se llegó a hacer, convendría deshacerla ahí ("Mostrar confirmados" → ↩️) para que no quede duplicada.<br><br>${detalle}`;
  el.style.display = '';
}

// Junta, para cada nro_solicitud duplicado detectado, el/los ítem(s)
// VIEJO(s) que ya tienen precios cargados — son los candidatos a migrar
// al archivo que se está por importar (ver migrarPreciosDesdeSolicitudesViejas()).
// Filtra por a_comprar=true/confirmado=false (mismo criterio de "pendiente
// activo" que buscarDuplicadosEntreSolicitudes()) para no traer precios de
// algo que ya se compró o ya se descartó del todo.
async function buscarPreciosParaMigrar(duplicados) {
  const vacio = { porClave: new Map() };
  if (!duplicados.size) return vacio;
  const cotIds = [...new Set([...duplicados.values()].flatMap(cots => cots.map(c => c.id)))];
  const nros = [...duplicados.keys()];
  const { data: oldItems, error: e1 } = await fetchAll(() =>
    SB.from('compras_cotizaciones_items').select('id,cotizacion_id,cod_articulo,nro_solicitud')
      .in('cotizacion_id', cotIds).in('nro_solicitud', nros).eq('a_comprar', true).eq('confirmado', false)
  );
  if (e1 || !oldItems?.length) return vacio;

  const oldItemIds = oldItems.map(it => it.id);
  const { data: precios, error: e2 } = await fetchAll(() => SB.from('compras_cotizaciones_precios').select('*').in('item_id', oldItemIds));
  if (e2) return vacio;
  const preciosPorItem = new Map();
  (precios || []).forEach(p => {
    if (!preciosPorItem.has(p.item_id)) preciosPorItem.set(p.item_id, []);
    preciosPorItem.get(p.item_id).push(p);
  });

  // clave "nro_solicitud|cod_articulo" -> {oldItemId, cotizacionId, precios}
  // — si el mismo artículo apareciera en más de una solicitud vieja, se usa
  // la primera que se encuentre (caso raro, no vale la pena resolverlo mejor).
  const porClave = new Map();
  oldItems.forEach(it => {
    const lista = preciosPorItem.get(it.id);
    if (!lista?.length) return;
    const clave = `${it.nro_solicitud}|${it.cod_articulo}`;
    if (!porClave.has(clave)) porClave.set(clave, { oldItemId: it.id, cotizacionId: it.cotizacion_id, precios: lista });
  });
  return { porClave };
}

// Migra los precios ya cargados (pedido explícito del usuario, 2026-09-29:
// "no tengo la solicitud de compra hecha... podemos hacer que lo traslade a
// este nuevo pedido") — copia los precios por proveedor al ítem NUEVO
// equivalente (mismo nro_solicitud + cod_articulo), invita a esos mismos
// proveedores en el bloque General de la solicitud nueva (si no, no
// aparecerían como columna) y sugiere el ganador más barato solo (no se
// arrastra un `ganador_manual` viejo, se recalcula). El ítem VIEJO pasa a
// `a_comprar = false` — ya no hace falta seguir cotizándolo ahí, quedó
// reemplazado por este.
async function migrarPreciosDesdeSolicitudesViejas(cotId, nuevosItems, porClave) {
  const nuevoPorClave = new Map(nuevosItems.map(it => [`${it.nro_solicitud}|${it.cod_articulo}`, it.id]));
  const filasPrecio = [];
  const oldItemIds = [];
  const cotizacionesAfectadas = new Set();
  const ganadorPorItem = new Map();
  const proveedoresAInvitar = new Set();

  for (const [clave, { oldItemId, cotizacionId, precios }] of porClave) {
    const nuevoId = nuevoPorClave.get(clave);
    if (!nuevoId) continue;
    precios.forEach(p => {
      filasPrecio.push({ item_id: nuevoId, proveedor_id: p.proveedor_id, precio_unitario: p.precio_unitario, moneda: p.moneda });
      proveedoresAInvitar.add(p.proveedor_id);
    });
    oldItemIds.push(oldItemId);
    cotizacionesAfectadas.add(cotizacionId);
    if (new Set(precios.map(p => p.moneda)).size === 1) {
      let mejor = precios[0];
      for (const p of precios) if (Number(p.precio_unitario) < Number(mejor.precio_unitario)) mejor = p;
      ganadorPorItem.set(nuevoId, mejor.proveedor_id);
    }
  }
  if (!filasPrecio.length) return { migrados: 0, cotizacionesAfectadas: new Set() };

  for (let i = 0; i < filasPrecio.length; i += 500) {
    const { error } = await SB.from('compras_cotizaciones_precios').insert(filasPrecio.slice(i, i + 500));
    if (error) toast('Error migrando precios: ' + error.message, 'er');
  }

  const invitaciones = [...proveedoresAInvitar].map(proveedor_id => ({ cotizacion_id: cotId, proveedor_id, bloque: '' }));
  if (invitaciones.length) {
    const { error } = await SB.from('compras_cotizaciones_proveedores').upsert(invitaciones, { onConflict: 'cotizacion_id,proveedor_id,bloque', ignoreDuplicates: true });
    if (error) toast(error.message, 'er');
  }

  for (const [itemId, proveedorId] of ganadorPorItem) {
    await SB.from('compras_cotizaciones_items').update({ ganador_proveedor_id: proveedorId, ganador_manual: false }).eq('id', itemId);
  }

  for (let i = 0; i < oldItemIds.length; i += 100) {
    const { error } = await SB.from('compras_cotizaciones_items').update({ a_comprar: false }).in('id', oldItemIds.slice(i, i + 100));
    if (error) toast(error.message, 'er');
  }

  return { migrados: new Set(filasPrecio.map(f => f.item_id)).size, cotizacionesAfectadas };
}

async function onArchivoCotizacion(file) {
  const nombre = (document.getElementById('cot_nombre_nueva')?.value || '').trim();
  if (!nombre) { toast('Ponele un nombre a la solicitud antes de elegir el archivo', 'er'); return; }

  let filas;
  try {
    const buf = await file.arrayBuffer();
    filas = parseWorkbookCotizacion(buf);
  } catch (e) {
    toast('No se pudo leer el archivo: ' + e.message, 'er');
    return;
  }
  if (!filas.length) { toast('No se encontraron filas en el archivo', 'er'); return; }

  const articulos = new Set(filas.map(f => f.cod_articulo)).size;
  let msg = `Se leyeron ${filas.length} filas (${articulos} artículos).\n\nSe va a crear la solicitud "${nombre}" con estos ítems.`;

  // Todas las filas recién parseadas están implícitamente "a comprar"
  // (el default de la columna, todavía no se insertaron) — no hay que
  // filtrar por a_comprar acá como si ya existiera, a diferencia de
  // ITEMS ya cargados en otras partes del módulo.
  const itemsACotizar = filas.map(f => ({ nro_solicitud: f.nro_solicitud }));
  const duplicados = await buscarDuplicadosEntreSolicitudes(itemsACotizar, null);
  const confirmadosOtras = await buscarConfirmadosEnOtrasSolicitudes(itemsACotizar, null);
  const { porClave: migrarPorClave } = await buscarPreciosParaMigrar(duplicados);
  if (confirmadosOtras.size) {
    const porNumero = new Map();
    filas.forEach(f => { if (confirmadosOtras.has(f.nro_solicitud)) porNumero.set(f.nro_solicitud, (porNumero.get(f.nro_solicitud) || 0) + 1); });
    const detalle = [...confirmadosOtras.entries()].slice(0, 15)
      .map(([nro, filasConf]) => {
        const n = porNumero.get(nro) || 0;
        const solicitudes = [...new Set(filasConf.map(f => f.nombre))].join(', ');
        return `- Solicitud ${nro} (${n} artículo${n === 1 ? '' : 's'}) — ya CONFIRMADA en: ${solicitudes}`;
      }).join('\n');
    const extra = confirmadosOtras.size > 15 ? `\n...y ${confirmadosOtras.size - 15} solicitud${confirmadosOtras.size - 15 === 1 ? '' : 'es'} más` : '';
    msg += `\n\n🔁 ${confirmadosOtras.size} solicitud${confirmadosOtras.size === 1 ? '' : 'es'} de Capataz de este archivo ya está${confirmadosOtras.size === 1 ? '' : 'n'} CONFIRMADA${confirmadosOtras.size === 1 ? '' : 's'} en otra parte (sin que conste necesariamente una Orden de Compra real) — si esa compra vieja no se llegó a hacer, convendría deshacerla ahí antes de seguir:\n${detalle}${extra}`;
  }
  if (duplicados.size) {
    // Cuántas filas de ESTE archivo caen bajo cada nro_solicitud duplicado, para que el mensaje diga
    // "8 artículos" en vez de solo el número de solicitud pelado.
    const porNumero = new Map();
    filas.forEach(f => { if (duplicados.has(f.nro_solicitud)) porNumero.set(f.nro_solicitud, (porNumero.get(f.nro_solicitud) || 0) + 1); });
    const detalle = [...duplicados.entries()].slice(0, 15)
      .map(([nro, cots]) => {
        const n = porNumero.get(nro) || 0;
        return `- Solicitud ${nro} (${n} artículo${n === 1 ? '' : 's'}) — ya cargada en: ${cots.map(c => c.nombre).join(', ')}`;
      }).join('\n');
    const extra = duplicados.size > 15 ? `\n...y ${duplicados.size - 15} solicitud${duplicados.size - 15 === 1 ? '' : 'es'} más` : '';
    msg += `\n\n⚠️ ${duplicados.size} solicitud${duplicados.size === 1 ? '' : 'es'} de Capataz de este archivo ya está${duplicados.size === 1 ? '' : 'n'} cargada${duplicados.size === 1 ? '' : 's'} en otra solicitud abierta:\n${detalle}${extra}`;
  }
  if (migrarPorClave.size) {
    msg += `\n\n✅ ${migrarPorClave.size} de esos artículos ya tenían precios cargados en la solicitud vieja — se van a traer acá (el ganador se recalcula solo, al más barato) y esa solicitud vieja va a dejar de tenerlos pendientes (se cierra sola si no le queda nada más).`;
  }
  msg += '\n\n¿Continuar?';
  const ok = confirm(msg);
  if (!ok) return;

  const { data: cot, error: e1 } = await SB.from('compras_cotizaciones').insert({ nombre }).select().single();
  if (e1) { toast(e1.message, 'er'); return; }

  const filasConId = filas.map(f => ({ ...f, cotizacion_id: cot.id }));
  const chunkSize = 500;
  const nuevosItems = [];
  for (let i = 0; i < filasConId.length; i += chunkSize) {
    const { data, error } = await SB.from('compras_cotizaciones_items').insert(filasConId.slice(i, i + chunkSize)).select('id,nro_solicitud,cod_articulo');
    if (error) { toast('Error insertando ítems: ' + error.message, 'er'); return; }
    nuevosItems.push(...(data || []));
  }

  let migrados = 0;
  let cotizacionesAfectadas = new Set();
  if (migrarPorClave.size && nuevosItems.length) {
    const res = await migrarPreciosDesdeSolicitudesViejas(cot.id, nuevosItems, migrarPorClave);
    migrados = res.migrados;
    cotizacionesAfectadas = res.cotizacionesAfectadas;
  }

  COTIZACIONES.unshift(cot);
  ITEMS_RESUMEN = ITEMS_RESUMEN.concat(filasConId.map(() => ({ cotizacion_id: cot.id, a_comprar: true })));
  document.getElementById('cot_nombre_nueva').value = '';
  toast(`✓ Solicitud "${nombre}" creada con ${filas.length} ítems` + (migrados ? ` — ${migrados} con precios migrados` : ''));

  for (const cotIdAfectada of cotizacionesAfectadas) await verificarCierreRemoto(cotIdAfectada);

  await abrirDetalle(cot.id);
}

// ------------------------------------------------------------
// Vista detalle
// ------------------------------------------------------------
async function abrirDetalle(id) {
  const cot = COTIZACIONES.find(c => c.id === id);
  if (!cot) return;
  COT_ACTUAL = cot;
  COL_MONEDA = {};

  const [{ data: items, error: e1 }, { data: invitadosRaw, error: e2 }] = await Promise.all([
    SB.from('compras_cotizaciones_items').select('*').eq('cotizacion_id', id).order('cod_articulo'),
    SB.from('compras_cotizaciones_proveedores').select('id,proveedor_id,bloque,condicion_pago').eq('cotizacion_id', id),
  ]);
  if (e1) { toast(e1.message, 'er'); return; }
  if (e2) { toast(e2.message, 'er'); return; }
  ITEMS = items || [];
  const provMap = new Map(PROVEEDORES.map(p => [p.id, p.nombre]));
  INVITADOS = (invitadosRaw || []).map(i => ({ id: i.id, proveedor_id: i.proveedor_id, bloque: i.bloque || '', condicion_pago: i.condicion_pago || '', nombre: provMap.get(i.proveedor_id) || '(?)' }));

  const itemIds = ITEMS.map(i => i.id);
  if (itemIds.length) {
    const { data: precios, error: e3 } = await SB.from('compras_cotizaciones_precios').select('*').in('item_id', itemIds);
    if (e3) { toast(e3.message, 'er'); return; }
    PRECIOS = precios || [];
  } else {
    PRECIOS = [];
  }
  INVITADOS.forEach(inv => {
    const conMoneda = PRECIOS.find(p => p.proveedor_id === inv.proveedor_id);
    COL_MONEDA[inv.proveedor_id] = conMoneda?.moneda || 'ARS';
  });

  const itemsACotizar = ITEMS.filter(i => i.a_comprar).map(i => ({ nro_solicitud: i.nro_solicitud }));
  DUPLICADOS = await buscarDuplicadosEntreSolicitudes(itemsACotizar, { id, created_at: cot.created_at });
  renderAlertaConfirmadosOtras(await buscarConfirmadosEnOtrasSolicitudes(itemsACotizar, id));
  await cargarHistorialParaComparar(id, ITEMS.map(i => i.cod_articulo));

  transitionViews(document.getElementById('cot-vista-lista'), document.getElementById('cot-vista-detalle'));
  renderHeaderDetalle();
  poblarFiltroGrupo();
  poblarFiltroNroSolic();
  BLOQUE_TAB = '';
  poblarTabsBloque();
  renderInvitados();
  renderTablaComparativa();
  renderResumenProveedores();
  precargarTipoCambio('cot_tipo_cambio').then(cargo => {
    if (cargo && COT_ACTUAL?.id === id) { renderTablaComparativa(); renderResumenProveedores(); }
  });
}

function volverALista() {
  COT_ACTUAL = null;
  transitionViews(document.getElementById('cot-vista-detalle'), document.getElementById('cot-vista-lista'));
  renderLista();
}

function renderHeaderDetalle() {
  const nombreInput = document.getElementById('cot_det_nombre');
  if (nombreInput) nombreInput.value = COT_ACTUAL.nombre;
  const fechaEl = document.getElementById('cot_det_fecha');
  if (fechaEl) fechaEl.textContent = fmt(COT_ACTUAL.fecha);
  // N° de solicitud que ya trae el Excel de Capataz (nro_solic, ver 9.1) — una
  // solicitud nuestra puede agrupar varias (ej. "Varias OT"), así que se
  // listan todas las distintas que aparezcan entre los ítems. El Excel de
  // Capataz no trae ninguna fecha propia del pedido (confirmado con el
  // usuario, 2026-09-28) — la única fecha disponible sigue siendo
  // `cot_det_fecha` (cuándo se cargó esta solicitud a la app).
  const nrosEl = document.getElementById('cot_det_nrosolic');
  if (nrosEl) {
    const nros = [...new Set(ITEMS.map(it => it.nro_solicitud).filter(Boolean))].map(formatOTExport).sort();
    nrosEl.textContent = nros.length ? `N° solicitud (Capataz): ${nros.join(', ')}` : '';
  }
  const badge = document.getElementById('cot_det_estado_badge');
  if (badge) {
    badge.className = `badge ${COT_ACTUAL.estado === 'ABIERTA' ? 'vigente' : 'comp'}`;
    badge.textContent = COT_ACTUAL.estado === 'ABIERTA' ? 'Abierta' : 'Cerrada';
  }
  const btnEstado = document.getElementById('cot_det_toggle_estado');
  if (btnEstado) btnEstado.textContent = COT_ACTUAL.estado === 'ABIERTA' ? 'Cerrar solicitud' : 'Reabrir solicitud';
}

async function guardarNombreDetalle() {
  const nuevo = (document.getElementById('cot_det_nombre')?.value || '').trim();
  if (!nuevo || !COT_ACTUAL || nuevo === COT_ACTUAL.nombre) return;
  const { error } = await SB.from('compras_cotizaciones').update({ nombre: nuevo }).eq('id', COT_ACTUAL.id);
  if (error) { toast(error.message, 'er'); return; }
  COT_ACTUAL.nombre = nuevo;
  const c = COTIZACIONES.find(x => x.id === COT_ACTUAL.id);
  if (c) c.nombre = nuevo;
  toast('✓ Nombre actualizado');
}

async function toggleEstadoCotizacion() {
  if (!COT_ACTUAL) return;
  const nuevo = COT_ACTUAL.estado === 'ABIERTA' ? 'CERRADA' : 'ABIERTA';
  const { error } = await SB.from('compras_cotizaciones').update({ estado: nuevo }).eq('id', COT_ACTUAL.id);
  if (error) { toast(error.message, 'er'); return; }
  COT_ACTUAL.estado = nuevo;
  const c = COTIZACIONES.find(x => x.id === COT_ACTUAL.id);
  if (c) c.estado = nuevo;
  renderHeaderDetalle();
  toast(nuevo === 'CERRADA' ? '✓ Solicitud cerrada' : '✓ Solicitud reabierta');
}

// ------------------------------------------------------------
// Ítems — marcar a_comprar (individual + en bloque)
// ------------------------------------------------------------
const SIN_CLASIFICAR = '__SIN_CLASIFICAR__';

// Pseudo-bloque para el tab "⚠️ Duplicado" — a diferencia de General/
// Pañol/Despacho, no es un valor real de la columna `bloque` (nunca se
// guarda), es solo un modo de vista: mientras está activo, la tabla
// muestra los ítems apartados por duplicado_aceptado en vez de los de
// un bloque real (ver renderTablaComparativa()/renderTablaDuplicados()).
const BLOQUE_DUPLICADOS = '__DUPLICADOS__';

// Un ítem "duplicado activo" no cuenta en su bloque real (General/Pañol/
// Despacho) ni en la comparativa/resumen/informe de ese bloque — queda
// apartado en el tab "⚠️ Duplicado" hasta que se acepte a mano
// (aceptarDuplicado()) o deje de estar en DUPLICADOS (la otra solicitud
// se cerró/confirmó ese ítem). Pedido explícito del usuario (2026-09-16):
// "que no lo cuente" en el bloque normal, aparte en su propio apartado.
// La clave es `nro_solicitud` (ver buscarDuplicadosEntreSolicitudes) —
// un ítem sin ese dato no se compara.
function claveDuplicado(it) {
  return it.nro_solicitud;
}
function esDuplicadoActivo(it) {
  return !it.duplicado_aceptado && DUPLICADOS.has(claveDuplicado(it));
}

// El bloque (ej. "Pañol"/"Despacho") es la división principal de una
// solicitud: cada bloque tiene su propia lista de proveedores
// invitados (ver 9.2/9.4) — bloqueActual() es "con qué bloque estoy
// trabajando ahora", tanto para filtrar filas como para saber a qué
// bloque se invita un proveedor nuevo.
function bloqueActual() {
  return BLOQUE_TAB;
}

// Los "tabs" de bloque son siempre General/Pañol/Despacho (fijo, ver
// 9.4), pero solo se muestran los que efectivamente tienen algún ítem
// — así no aparece "Despacho" vacío en una solicitud que todavía no se
// dividió. Los botones "Marcar como Pañol/Despacho" siguen disponibles
// siempre, aunque el tab todavía no exista: en cuanto se etiqueta el
// primer ítem, el tab aparece solo.
function poblarTabsBloque() {
  const cont = document.getElementById('cot_f_bloque_tabs');
  if (!cont) return;
  const conteos = { '': 0, 'Pañol': 0, 'Despacho': 0 };
  // Un ítem "duplicado activo" no cuenta en su bloque real — queda
  // apartado en el tab "⚠️ Duplicado" (ver esDuplicadoActivo()), a
  // pedido explícito del usuario ("que no lo cuente").
  let duplicados = 0;
  ITEMS.forEach(it => {
    if (esDuplicadoActivo(it)) { duplicados++; return; }
    const b = it.bloque || '';
    if (b in conteos) conteos[b]++;
  });
  // Un bloque puede quedar sin ítems (se reetiquetaron todos a otro
  // bloque) pero seguir teniendo proveedores invitados ahí — si su tab
  // desapareciera igual, esos proveedores (y los precios que se les
  // hayan cargado) quedaban invisibles para siempre, sin forma de verlos
  // ni de desinvitarlos: bug real reportado por el usuario (2026-09-03,
  // "tengo proveedores pero no aparece ninguno") — el listado mostraba 5
  // invitados en total mientras el único bloque con ítems, "Despacho",
  // no tenía ninguno invitado. Por eso un bloque con proveedores
  // invitados sigue mostrando su tab aunque tenga 0 ítems.
  const bloquesConInvitados = new Set(INVITADOS.map(inv => inv.bloque || ''));
  const opciones = [
    { valor: '', label: 'General' },
    { valor: 'Pañol', label: 'Pañol' },
    { valor: 'Despacho', label: 'Despacho' },
  ].filter(o => conteos[o.valor] > 0 || bloquesConInvitados.has(o.valor));

  if (BLOQUE_TAB !== BLOQUE_DUPLICADOS && !opciones.some(o => o.valor === BLOQUE_TAB)) BLOQUE_TAB = opciones[0]?.valor ?? '';
  if (BLOQUE_TAB === BLOQUE_DUPLICADOS && !duplicados) BLOQUE_TAB = opciones[0]?.valor ?? '';

  let html = opciones.map(o => `<button type="button" class="cot-bloque-tab ${o.valor === BLOQUE_TAB ? 'active' : ''}" data-bloque="${escAttr(o.valor)}" aria-pressed="${o.valor === BLOQUE_TAB}">${escAttr(o.label)} (${conteos[o.valor]})</button>`).join('');
  // Solo aparece si hay algo apartado — nunca un tab "Duplicado (0)"
  // vacío, mismo criterio que los bloques reales de arriba.
  if (duplicados > 0) {
    html += `<button type="button" class="cot-bloque-tab cot-bloque-tab-dup ${BLOQUE_TAB === BLOQUE_DUPLICADOS ? 'active' : ''}" data-bloque="${BLOQUE_DUPLICADOS}" aria-pressed="${BLOQUE_TAB === BLOQUE_DUPLICADOS}" title="Artículos que ya se están cotizando en otra solicitud abierta — apartados acá para no pedirlos de nuevo">⚠️ Duplicado (${duplicados})</button>`;
  }
  cont.innerHTML = html;
}

function invitadosVisibles() {
  const b = bloqueActual();
  return INVITADOS.filter(inv => (inv.bloque || '') === b);
}

// Tipo de cambio de referencia — puramente client-side, no se guarda en
// ningún lado (se pierde al recargar la página). Sirve para mostrar a
// cuánto equivalen en pesos los precios cargados en dólares y, desde
// 2026-10-15 (pedido explícito del usuario), también para poder comparar/
// sugerir ganador automáticamente en una fila con monedas mezcladas —
// convirtiendo a pesos con este valor (ver cheapestForItem()). Sin cargar
// un tipo de cambio, esa fila se sigue sin comparar (no se inventa una
// cotización de cambio).
function tipoCambioActual() {
  const v = (document.getElementById('cot_tipo_cambio')?.value || '').trim().replace(',', '.');
  const n = Number(v);
  return v && isFinite(n) && n > 0 ? n : null;
}

// Precarga un input de "Tipo de cambio" con el último dólar oficial
// disponible (compartido con Materiales OT → Costo, ver
// obtenerDolarReferencia() en js/utils.js), sin pisar lo que el usuario
// ya haya tipeado a mano. Pedido explícito del usuario, 2026-10-24: "que
// a la hora de cotizar... me traiga el precio del dólar... para que se
// arme sola la comparativa". Devuelve `true` si efectivamente completó
// el campo (para que quien llama sepa si hace falta repintar).
async function precargarTipoCambio(inputId) {
  const input = document.getElementById(inputId);
  if (!input || input.value) return false;
  const ref = await obtenerDolarReferencia();
  if (!ref || input.value) return false; // el usuario puede haber tipeado algo mientras se consultaba
  input.value = String(ref.venta);
  input.title = `Precargado con el dólar oficial del ${fmt(ref.fecha)} — se puede editar`;
  return true;
}

// Ordenada por descripción (no por código) — pedido explícito del
// usuario, es más fácil de recorrer tanto en pantalla como en el
// Excel que se le manda al proveedor (ver exportarParaCotizar()).
function itemsVisibles() {
  const ocultarNo = document.getElementById('cot_f_ocultar_no_comprar')?.checked ?? true;
  const mostrarConfirmados = document.getElementById('cot_f_mostrar_confirmados')?.checked ?? false;
  const grupoF = document.getElementById('cot_f_grupo')?.value || '';
  const nroSolicF = document.getElementById('cot_f_nrosolic')?.value || '';
  const bloque = bloqueActual();
  // Los ítems con la compra ya confirmada (ver confirmarCompraProveedor) se
  // ocultan por defecto de la comparativa — ya están resueltos, no hace
  // falta seguir mirándolos ahí — pero "Mostrar confirmados" los trae de
  // vuelta para el caso real de tener que deshacer una confirmación (ej.
  // el proveedor ganador no tenía stock de eso después de todo) sin tener
  // que ir a buscar en el informe de reparto quién más lo había cotizado.
  let lista = ITEMS.filter(i => (i.bloque || '') === bloque && (mostrarConfirmados || !i.confirmado) && !esDuplicadoActivo(i));
  if (ocultarNo) lista = lista.filter(i => i.a_comprar);
  if (grupoF === SIN_CLASIFICAR) lista = lista.filter(i => !grupoNombreDeItem(i));
  else if (grupoF) lista = lista.filter(i => grupoNombreDeItem(i) === grupoF);
  if (nroSolicF) lista = lista.filter(i => i.nro_solicitud === nroSolicF);
  // Los ítems agregados a mano (ver guardarItemManual(), nro_solicitud=null
  // porque no vienen de Capataz) quedan siempre AL FINAL de la lista, en vez
  // de intercalarse alfabéticamente con el resto — pedido explícito del
  // usuario: lo que agrega quiere encontrarlo junto, al pie, no perdido en
  // medio de los ítems importados.
  return lista.slice().sort((a, b) => {
    const am = a.nro_solicitud ? 0 : 1;
    const bm = b.nro_solicitud ? 0 : 1;
    if (am !== bm) return am - bm;
    return (a.descripcion || '').localeCompare(b.descripcion || '', 'es');
  });
}

// Exporta exactamente lo que se está viendo (mismos filtros de bloque/
// rubro/ocultar-no-comprar que la tabla) — es la lista que el usuario le
// manda al proveedor a cotizar, ya desglosada de lo que bajó de Capataz.
function exportarParaCotizar() {
  const lista = itemsVisibles();
  if (!lista.length) { toast('No hay ítems para exportar con los filtros actuales', 'er'); return; }

  // Dos columnas repiten el encabezado "Unidad" (una para la cantidad
  // pedida y otra para su equivalencia en unidad de compra) — un objeto
  // JS no puede tener dos claves iguales, así que se arma con aoa_to_sheet
  // (array de filas) en vez de json_to_sheet.
  // La columna OT (`formatOTExport()`, misma lógica que el informe de
  // reparto, ver 9.2) se agregó a pedido del usuario para saber de un
  // vistazo a qué orden de trabajo corresponde cada línea de este Excel.
  // La columna "N° Sol." (mismo dato y formato que la primera columna de
  // la comparativa en pantalla — nro_solicitud de Capataz, ver 9.1) se
  // agregó a pedido del usuario (2026-10-15) para poder llevar un orden
  // de las solicitudes de Capataz también desde este Excel, no solo
  // mirando la pantalla. Un ítem manual (sin nro_solicitud, ver "+
  // Agregar ítem para cotizar") queda con esta columna vacía.
  const encabezado = ['N° Sol.', 'Código', 'OT', 'Descripción', 'Detalle', 'Cantidad', 'Unidad', 'Equivalencia', 'Unidad'];
  const filas = lista.map(it => [
    formatOTExport(it.nro_solicitud),
    it.cod_articulo,
    formatOTExport(it.n_ot),
    it.descripcion || '',
    it.desc_adicional || '',
    it.cant_ums,
    it.ums || '',
    it.cant_umc,
    it.umc || '',
  ]);
  const ws = XLSX.utils.aoa_to_sheet([encabezado, ...filas]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Para cotizar');

  const bloque = bloqueActual();
  const partes = [COT_ACTUAL?.nombre || 'cotizacion', bloque || null, new Date().toISOString().slice(0, 10)]
    .filter(Boolean)
    .map(s => s.replace(/[^a-zA-Z0-9]+/g, '-'));
  XLSX.writeFile(wb, `${partes.join('_')}.xlsx`);
}

// Capataz trae el N° de OT con ceros a la izquierda ("000000000596") —
// se muestra sin esos ceros ("596"), mismo criterio y misma lógica que
// formatOT() del módulo OT (duplicada a propósito acá, ver notas-pedido.js
// 8.2 para el mismo criterio de "duplicar en vez de importar entre
// módulos"). Solo se recorta si es puramente numérico, así que "OT1" (el
// cajón de compras de planta en general) u otro valor no numérico queda
// tal cual.
function formatOTExport(ot) {
  const t = (ot || '').trim();
  if (!t) return '';
  return /^\d+$/.test(t) ? String(parseInt(t, 10)) : t;
}

// Informe final del reparto de este bloque: una hoja por proveedor con lo
// que ganó (para poder emitirle la Nota de Pedido/OC) + una hoja "Sin
// ganador" con lo que todavía quedó sin asignar. Usa a_comprar + bloque
// como alcance (no los filtros de rubro/"ocultar no comprar" de la
// pantalla) porque el informe tiene que cubrir todo el bloque, no solo lo
// que se esté mirando en ese momento.
function emitirInformeReparto() {
  const bloque = bloqueActual();
  const itemsBloque = ITEMS.filter(i => (i.bloque || '') === bloque && i.a_comprar && !esDuplicadoActivo(i));
  if (!itemsBloque.length) { toast('No hay ítems a comprar en este bloque', 'er'); return; }

  const wb = XLSX.utils.book_new();
  const nombresHoja = new Set();
  const nombreHojaUnico = base => {
    let nombre = (base || 'Proveedor').replace(/[\[\]\*\/\\\?:]/g, ' ').trim().slice(0, 28) || 'Proveedor';
    let final = nombre;
    let i = 2;
    while (nombresHoja.has(final.toUpperCase())) { final = `${nombre} (${i})`; i++; }
    nombresHoja.add(final.toUpperCase());
    return final;
  };

  // El director financiero pidió un resumen aparte que no mezcle el
  // detalle artículo por artículo con lo que a él le importa: a quién, a
  // cuánto, con qué condición de pago y para qué OT — sin el "qué se
  // compra" (pedido explícito, 2026-09-10). Primera versión agrupaba por
  // proveedor+OT+moneda, una fila por combinación — el director pidió
  // consolidar por proveedor de una ("al pepe tener abierto por varios
  // renglones", 2026-09-11): ahora es **una sola fila por proveedor**
  // (+moneda solo si ese proveedor terminó con montos en más de una, algo
  // que no se puede sumar en un mismo total — mismo criterio del resto
  // del módulo, ver 9.2 punto 7), con todas las OT que cubre juntas en
  // una sola celda separadas por coma en vez de una fila por OT.
  const consolidadoMap = new Map();
  // `cantidades` suma por unidad real (KGS/LTS/UNI...), sin convertir —
  // mismo criterio de siempre (ver 9.2 punto 8) — para poder mostrar en
  // el Consolidado cuánto se le compró de verdad a cada proveedor, no
  // solo el monto (pedido explícito del usuario, 2026-09-30).
  const acumularConsolidado = (inv, ot, moneda, monto, cantUmc, umc) => {
    const clave = `${inv.proveedor_id}|${moneda}`;
    const unidad = umc || '?';
    const actual = consolidadoMap.get(clave);
    if (actual) {
      actual.monto += monto;
      actual.ots.add(ot);
      actual.cantidades.set(unidad, (actual.cantidades.get(unidad) || 0) + cantUmc);
    } else {
      consolidadoMap.set(clave, { proveedor: inv.nombre, ots: new Set([ot]), moneda, monto, condicionPago: inv.condicion_pago || '', cantidades: new Map([[unidad, cantUmc]]) });
    }
  };
  // KGS primero si está presente (es la unidad de referencia del rubro,
  // mismo criterio que chipsUnidades() del módulo OT), el resto alfabético.
  const chipsCantidadConsolidado = cantidades => [...cantidades.entries()]
    .sort(([ua], [ub]) => (ua === 'KGS' ? -1 : ub === 'KGS' ? 1 : ua.localeCompare(ub, 'es')))
    .map(([u, c]) => `${numFmt(c)} ${u}`).join(' · ') || '–';

  invitadosVisibles().forEach(inv => {
    const ganados = itemsBloque
      .filter(it => it.ganador_proveedor_id === inv.proveedor_id)
      .slice()
      .sort((a, b) => (a.descripcion || '').localeCompare(b.descripcion || '', 'es'));
    if (!ganados.length) return;

    const encabezado = ['Código', 'OT', 'Descripción', 'Detalle', 'Cantidad', 'Unidad', 'Metros', 'Cant. barras', 'Precio unitario', 'Moneda', 'Subtotal', 'Estado'];
    const totalesPorMoneda = {};
    const filas = ganados.map(it => {
      const p = PRECIOS.find(pr => pr.item_id === it.id && pr.proveedor_id === inv.proveedor_id);
      const precioExacto = p && p.precio_unitario != null ? Number(p.precio_unitario) : null;
      const subtotalExacto = precioExacto != null ? precioExacto * (Number(it.cant_umc) || 0) : null;
      const moneda = p ? p.moneda : '';
      // El total por moneda se acumula con el subtotal SIN redondear (para
      // no arrastrar el redondeo de cada fila al total) — recién se
      // redondea a 2 decimales al armar la fila de TOTAL, igual que cada
      // celda de Precio unitario/Subtotal (antes salían con la precisión
      // completa del cálculo interno, ilegible en el Excel real).
      if (subtotalExacto != null) {
        totalesPorMoneda[moneda || 'ARS'] = (totalesPorMoneda[moneda || 'ARS'] || 0) + subtotalExacto;
        acumularConsolidado(inv, formatOTExport(it.n_ot) || '(Sin OT)', moneda || 'ARS', subtotalExacto, Number(it.cant_umc) || 0, it.umc);
      }
      const precio = precioExacto != null ? Math.round(precioExacto * 100) / 100 : null;
      const subtotal = subtotalExacto != null ? Math.round(subtotalExacto * 100) / 100 : null;
      const [metros, cantBarras] = metrosYBarrasDeItem(it);
      return [it.cod_articulo, formatOTExport(it.n_ot), it.descripcion || '', it.desc_adicional || '', it.cant_umc, it.umc || '', metros, cantBarras, precio, moneda, subtotal, it.confirmado ? '✓ OC Generada' : ''];
    });
    // Una fila de total por moneda (casi siempre una sola, ver el aviso ⚠️
    // de moneda mixta en la comparativa) — en la columna Descripción para
    // que quede legible como fila de cierre de la hoja, no una fila más de
    // artículo.
    const monedas = Object.keys(totalesPorMoneda);
    const filasTotal = monedas.map(moneda => [
      '', '', monedas.length > 1 ? `TOTAL (${moneda})` : 'TOTAL', '', '', '', '', '', '', moneda, Math.round(totalesPorMoneda[moneda] * 100) / 100, ''
    ]);
    const ws = XLSX.utils.aoa_to_sheet([encabezado, ...filas, ...filasTotal]);
    XLSX.utils.book_append_sheet(wb, ws, nombreHojaUnico(inv.nombre));
  });

  const sinGanador = itemsBloque
    .filter(it => !it.ganador_proveedor_id)
    .slice()
    .sort((a, b) => (a.descripcion || '').localeCompare(b.descripcion || '', 'es'));
  const encabezadoSG = ['Código', 'OT', 'Descripción', 'Detalle', 'Cantidad', 'Unidad', 'Metros', 'Cant. barras'];
  const filasSG = sinGanador.map(it => [it.cod_articulo, formatOTExport(it.n_ot), it.descripcion || '', it.desc_adicional || '', it.cant_umc, it.umc || '', ...metrosYBarrasDeItem(it)]);
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([encabezadoSG, ...filasSG]), nombreHojaUnico('Sin ganador'));

  // Hoja "Consolidado" — se agrega al final y se pasa al frente
  // (wb.SheetNames.unshift) para que sea la que se ve al abrir el Excel,
  // que es la que le importa al director; las hojas por proveedor con el
  // detalle de artículos quedan igual, atrás, para armar la OC. Orden de
  // columnas y encabezados (Proveedor/$/Monto/OT/Cond.) copiados tal cual
  // de la maqueta que devolvió el director (2026-09-11) — "Monto" se
  // escribe como texto con el signo "$" genérico (no U$S/$ según moneda,
  // eso ya lo dice la columna de al lado) porque así lo pidió él.
  if (consolidadoMap.size) {
    const filasConsolidado = [...consolidadoMap.values()]
      .sort((a, b) => a.proveedor.localeCompare(b.proveedor, 'es'))
      .map(c => [c.proveedor, c.moneda, `$ ${numFmt(Math.round(c.monto * 100) / 100)}`, chipsCantidadConsolidado(c.cantidades), [...c.ots].sort((a, b) => a.localeCompare(b, 'es')).join(', '), c.condicionPago || 'Sin definir']);
    const encabezadoCons = ['Proveedor', '$', 'Monto', 'Cantidad', 'OT', 'Cond.'];
    const wsCons = XLSX.utils.aoa_to_sheet([encabezadoCons, ...filasConsolidado]);
    XLSX.utils.book_append_sheet(wb, wsCons, nombreHojaUnico('Consolidado'));
    wb.SheetNames.unshift(wb.SheetNames.pop());
  }

  const partesInforme = [COT_ACTUAL?.nombre || 'cotizacion', bloque || null, 'reparto', new Date().toISOString().slice(0, 10)]
    .filter(Boolean)
    .map(s => s.replace(/[^a-zA-Z0-9]+/g, '-'));
  XLSX.writeFile(wb, `${partesInforme.join('_')}.xlsx`);
}

// Solo se listan los rubros que efectivamente aparecen entre los ítems de
// ESTA solicitud (no los 28 grupos globales de Proveedores) — para que el
// filtro sea corto y relevante, no una réplica del catálogo completo.
function poblarFiltroGrupo() {
  const sel = document.getElementById('cot_f_grupo');
  if (!sel) return;
  const anterior = sel.value;
  const nombres = new Set();
  let haySinClasificar = false;
  for (const it of ITEMS) {
    const g = grupoNombreDeItem(it);
    if (g) nombres.add(g); else haySinClasificar = true;
  }
  const opciones = ['<option value="">Todos los rubros</option>', ...[...nombres].sort((a, b) => a.localeCompare(b, 'es')).map(n => `<option value="${escAttr(n)}">${escAttr(n)}</option>`)];
  if (haySinClasificar) opciones.push(`<option value="${SIN_CLASIFICAR}">Sin clasificar</option>`);
  sel.innerHTML = opciones.join('');
  if ([...nombres, haySinClasificar ? SIN_CLASIFICAR : null].includes(anterior)) sel.value = anterior;
}

// Filtro por N° de solicitud de Capataz (columna nro_solic, ver 9.1) — pedido
// del usuario, 2026-09-28, para poder enfocar la tabla en un solo pedido de
// Capataz dentro de una solicitud nuestra que agrupa varios (ej. "Varias
// OT"). El value de cada opción es el nro_solicitud CRUDO (con ceros, tal
// cual se guarda en el ítem) para que itemsVisibles() lo compare exacto —
// solo el texto que ve el usuario pasa por formatOTExport() para sacarle
// los ceros.
function poblarFiltroNroSolic() {
  const sel = document.getElementById('cot_f_nrosolic');
  if (!sel) return;
  const anterior = sel.value;
  const nros = [...new Set(ITEMS.map(it => it.nro_solicitud).filter(Boolean))].sort();
  const opciones = ['<option value="">Todas las solicitudes (Capataz)</option>',
    ...nros.map(n => `<option value="${escAttr(n)}">${escAttr(formatOTExport(n))}</option>`)];
  sel.innerHTML = opciones.join('');
  if (nros.includes(anterior)) sel.value = anterior;
}

function actualizarBarraBulk() {
  const n = document.querySelectorAll('.cot-check-row:checked').length;
  const el = document.getElementById('cot_bulk_count');
  if (el) el.textContent = `${n} seleccionado${n === 1 ? '' : 's'}`;
  const dis = n === 0;
  ['cot_bulk_si', 'cot_bulk_no', 'cot_bulk_bloque_panol', 'cot_bulk_bloque_despacho', 'cot_bulk_bloque_gral'].forEach(id => {
    const el2 = document.getElementById(id);
    if (el2) el2.disabled = dis;
  });
}

// Mover ítems a otro bloque los saca del bloque que se estaba viendo
// (dejan de matchear bloqueActual()) — a propósito, es justo la
// "división" que pidió el usuario (siempre Pañol o Despacho, "General"
// es solo el estado antes de clasificar). Se resetea el ganador de
// esos ítems porque el proveedor ganador anterior puede no estar
// invitado al bloque nuevo.
async function aplicarBloqueSeleccionados(nuevoBloque) {
  const ids = Array.from(document.querySelectorAll('.cot-check-row:checked')).map(c => c.dataset.id);
  if (!ids.length) { toast('Seleccioná al menos un ítem', 'er'); return; }
  for (let i = 0; i < ids.length; i += 100) {
    const { error } = await SB.from('compras_cotizaciones_items')
      .update({ bloque: nuevoBloque, ganador_proveedor_id: null, ganador_manual: false, confirmado: false, confirmado_en: null })
      .in('id', ids.slice(i, i + 100));
    if (error) { toast(error.message, 'er'); return; }
  }
  ITEMS.forEach(it => { if (ids.includes(it.id)) { it.bloque = nuevoBloque; it.ganador_proveedor_id = null; it.ganador_manual = false; it.confirmado = false; it.confirmado_en = null; } });
  toast(`✓ ${ids.length} ítem${ids.length === 1 ? '' : 's'} marcado${ids.length === 1 ? '' : 's'} como "${nuevoBloque || 'General'}"`);
  poblarTabsBloque();
  renderTablaComparativa();
  renderResumenProveedores();
}

// ITEMS_RESUMEN alimenta los contadores "X de Y" de la vista lista —
// se resincroniza con el estado real de ITEMS cada vez que cambia
// algún a_comprar, para que esos contadores no queden desactualizados
// al volver de la vista detalle.
function sincronizarResumenItems() {
  if (!COT_ACTUAL) return;
  ITEMS_RESUMEN = [
    ...ITEMS_RESUMEN.filter(i => i.cotizacion_id !== COT_ACTUAL.id),
    ...ITEMS.map(i => ({ cotizacion_id: COT_ACTUAL.id, a_comprar: i.a_comprar })),
  ];
}

// Caso real del usuario (2026-11-04): confirmó la compra de un ítem y
// después decidió no hacerla — lo marcó "No comprar" pero el tablero "no
// actualizaba": el toggle solo tocaba `a_comprar` y nunca repintaba el
// panel "Resumen por proveedor" (quedaba con los totales viejos hasta que
// alguna OTRA acción disparara un render), y si el ítem ya estaba
// `confirmado`, se quedaba mostrando "✅ Confirmada" para una compra que ya
// no se iba a hacer — podía filtrarse como compra real en Consolidado de
// Compras (sección 14, que solo filtra por `confirmado`, ver 14.4) o en
// Materiales OT. Marcar "No comprar" ahora deshace esa confirmación (mismo
// criterio que deshacerConfirmacion(), sin tocar el ganador elegido — si
// se vuelve a marcar "Sí" más adelante, no hace falta re-elegirlo) y
// repinta el resumen igual que el resto de las acciones del módulo.
async function toggleComprarFila(itemId) {
  const item = ITEMS.find(i => i.id === itemId);
  if (!item) return;
  const nuevo = !item.a_comprar;
  const patch = { a_comprar: nuevo };
  if (!nuevo && item.confirmado) { patch.confirmado = false; patch.confirmado_en = null; }
  const { error } = await SB.from('compras_cotizaciones_items').update(patch).eq('id', itemId);
  if (error) { toast(error.message, 'er'); return; }
  Object.assign(item, patch);
  if (patch.confirmado === false) toast('Se marcó "No comprar" — se deshizo la confirmación de compra de este ítem');
  sincronizarResumenItems();
  renderTablaComparativa();
  renderResumenProveedores();
}

async function marcarComprarSeleccionados(valor) {
  const ids = Array.from(document.querySelectorAll('.cot-check-row:checked')).map(c => c.dataset.id);
  if (!ids.length) { toast('Seleccioná al menos un ítem', 'er'); return; }
  // Mismo criterio que toggleComprarFila(): marcar "No comprar" en bloque
  // deshace la confirmación de los que ya estaban confirmados.
  const aDesconfirmar = !valor ? ITEMS.filter(it => ids.includes(it.id) && it.confirmado).map(it => it.id) : [];
  for (let i = 0; i < ids.length; i += 100) {
    const { error } = await SB.from('compras_cotizaciones_items').update({ a_comprar: valor }).in('id', ids.slice(i, i + 100));
    if (error) { toast(error.message, 'er'); return; }
  }
  for (let i = 0; i < aDesconfirmar.length; i += 100) {
    const { error } = await SB.from('compras_cotizaciones_items').update({ confirmado: false, confirmado_en: null }).in('id', aDesconfirmar.slice(i, i + 100));
    if (error) { toast(error.message, 'er'); return; }
  }
  ITEMS.forEach(it => {
    if (ids.includes(it.id)) it.a_comprar = valor;
    if (aDesconfirmar.includes(it.id)) { it.confirmado = false; it.confirmado_en = null; }
  });
  sincronizarResumenItems();
  toast(`✓ ${ids.length} ítem${ids.length === 1 ? '' : 's'} marcado${ids.length === 1 ? '' : 's'} como "${valor ? 'a comprar' : 'no comprar'}"${aDesconfirmar.length ? ` (${aDesconfirmar.length} confirmación${aDesconfirmar.length === 1 ? '' : 'es'} deshecha${aDesconfirmar.length === 1 ? '' : 's'})` : ''}`);
  renderTablaComparativa();
  renderResumenProveedores();
}

// ------------------------------------------------------------
// Proveedores invitados
// ------------------------------------------------------------
function sugerenciasProveedoresParaInvitar(q) {
  const yaInvitados = new Set(invitadosVisibles().map(i => i.proveedor_id));
  return obtenerCandidatosParaInvitar()
    .filter(p => !(p.id && yaInvitados.has(p.id)) && p.nombre.toUpperCase().includes(q))
    .slice(0, 8);
}

function filtrarSugerenciasInvitar() {
  const input = document.getElementById('cot_prov_buscar');
  const box = document.getElementById('cot_prov_sug');
  if (!input || !box) return;
  const q = input.value.trim().toUpperCase();
  if (!q) { box.style.display = 'none'; box.innerHTML = ''; return; }
  const coincidencias = sugerenciasProveedoresParaInvitar(q);
  if (!coincidencias.length) { box.style.display = 'none'; box.innerHTML = ''; return; }
  box.innerHTML = coincidencias.map(p => `<div class="ac-item" data-id="${p.id || ''}" data-nombre="${escAttr(p.nombre)}" data-cod="${escAttr(p.cod_tango || '')}">
    ${escAttr(p.nombre)}${p.virtual ? ' <span style="color:var(--muted);font-size:11px">(detectado, sin ficha — se le crea una al invitarlo)</span>' : ''}
  </div>`).join('');
  box.style.display = '';
}

function initAutocompleteInvitar() {
  const input = document.getElementById('cot_prov_buscar');
  const box = document.getElementById('cot_prov_sug');
  if (!input || !box) return;
  input.addEventListener('input', filtrarSugerenciasInvitar);
  input.addEventListener('focus', filtrarSugerenciasInvitar);
  box.addEventListener('mousedown', e => {
    const item = e.target.closest('.ac-item');
    if (!item) return;
    e.preventDefault();
    if (item.dataset.id) {
      agregarInvitado(item.dataset.id);
    } else {
      agregarInvitadoDetectado(item.dataset.nombre, item.dataset.cod);
    }
    input.value = '';
    box.style.display = 'none';
  });
  input.addEventListener('blur', () => setTimeout(() => { box.style.display = 'none'; }, 120));
}

async function agregarInvitado(proveedorId) {
  if (!COT_ACTUAL) return;
  const bloque = bloqueActual();
  const { data, error } = await SB.from('compras_cotizaciones_proveedores')
    .insert({ cotizacion_id: COT_ACTUAL.id, proveedor_id: proveedorId, bloque }).select().single();
  if (error) { toast(error.message, 'er'); return; }
  const prov = PROVEEDORES.find(p => p.id === proveedorId);
  INVITADOS.push({ id: data.id, proveedor_id: proveedorId, bloque, condicion_pago: '', nombre: prov?.nombre || '(?)' });
  COL_MONEDA[proveedorId] = COL_MONEDA[proveedorId] || 'ARS';
  INVITADOS_RESUMEN.push({ cotizacion_id: COT_ACTUAL.id });
  renderInvitados();
  renderTablaComparativa();
  renderResumenProveedores();
}

function proveedoresDisponiblesDelGrupo(grupoId) {
  const ya = new Set(invitadosVisibles().map(i => i.proveedor_id));
  const orden = { PREFERIDO: 0, ACTIVO: 1, ALTERNATIVO: 2 };
  return PROVEEDORES_GRUPOS
    .filter(r => r.grupo_id === grupoId && r.estado !== 'SUSPENDIDO' && !ya.has(r.proveedor_id))
    .map(r => ({ relacion: r, proveedor: PROVEEDORES.find(p => p.id === r.proveedor_id && p.estado !== 'SUSPENDIDO') }))
    .filter(x => x.proveedor)
    .sort((a, b) => (orden[a.relacion.estado] - orden[b.relacion.estado]) || a.proveedor.nombre.localeCompare(b.proveedor.nombre, 'es'));
}

async function invitarProveedoresDelGrupo(ids, grupoId) {
  if (!COT_ACTUAL || !ids.length) return false;
  const bloque = bloqueActual();
  const rows = ids.map(proveedor_id => ({ cotizacion_id: COT_ACTUAL.id, proveedor_id, bloque }));
  const { data, error } = await SB.from('compras_cotizaciones_proveedores')
    .upsert(rows, { onConflict: 'cotizacion_id,proveedor_id,bloque', ignoreDuplicates: true }).select();
  if (error) { toast(error.message, 'er'); return false; }
  for (const inv of (data || [])) {
    const p = PROVEEDORES.find(x => x.id === inv.proveedor_id);
    INVITADOS.push({ ...inv, condicion_pago: inv.condicion_pago || '', nombre: p?.nombre || '(?)' });
    COL_MONEDA[inv.proveedor_id] = COL_MONEDA[inv.proveedor_id] || 'ARS';
    INVITADOS_RESUMEN.push({ cotizacion_id: COT_ACTUAL.id });
  }
  const grupo = GRUPOS.find(g => g.id === grupoId);
  toast(`✓ ${ids.length} proveedor${ids.length === 1 ? '' : 'es'} de ${grupo?.nombre || 'grupo'} invitado${ids.length === 1 ? '' : 's'}`);
  renderInvitados(); renderTablaComparativa(); renderResumenProveedores();
  return true;
}

async function invitarPreferidosActual() {
  const grupoId = document.getElementById('cot_grupo_invitar')?.value;
  if (!grupoId) { toast('Elegí un grupo de proveedores', 'er'); return; }
  const ids = proveedoresDisponiblesDelGrupo(grupoId).filter(x => x.relacion.estado === 'PREFERIDO').map(x => x.proveedor.id);
  if (!ids.length) { toast('No quedan proveedores preferidos por invitar en este grupo', 'er'); return; }
  await invitarProveedoresDelGrupo(ids, grupoId);
}

function renderSelectorGrupoCotizacion() {
  const grupoId = document.getElementById('cot_grupo_invitar')?.value;
  const cont = document.getElementById('cotg_lista');
  if (!grupoId || !cont) return;
  const q = (document.getElementById('cotg_buscar')?.value || '').trim().toUpperCase();
  const disponibles = proveedoresDisponiblesDelGrupo(grupoId).filter(x => !q || x.proveedor.nombre.toUpperCase().includes(q) || (x.proveedor.cod_tango || '').toUpperCase().includes(q));
  const label = { PREFERIDO: 'Preferido', ACTIVO: 'Activo', ALTERNATIVO: 'Alternativo' };
  cont.innerHTML = disponibles.map(({ relacion, proveedor }) => `<label class="prov-selector-item"><input type="checkbox" class="cotg-check" value="${proveedor.id}"><span><strong>${escAttr(proveedor.nombre)}</strong><br><span class="text-muted">${escAttr(proveedor.cod_tango || 'Sin código Tango')}</span></span><span class="badge ${relacion.estado === 'PREFERIDO' ? 'prov-preferido' : relacion.estado === 'ALTERNATIVO' ? 'prov-alternativo' : 'vigente'}">${label[relacion.estado]}</span></label>`).join('') || '<div class="empty">No quedan proveedores disponibles en este grupo</div>';
}

function abrirSelectorGrupoCotizacion() {
  const grupoId = document.getElementById('cot_grupo_invitar')?.value;
  if (!grupoId) { toast('Elegí un grupo de proveedores', 'er'); return; }
  const grupo = GRUPOS.find(g => g.id === grupoId);
  document.getElementById('mCOTGRUPO_t').textContent = `Sumar proveedores de ${grupo?.nombre || 'grupo'}`;
  document.getElementById('cotg_buscar').value = '';
  renderSelectorGrupoCotizacion();
  om('mCOTGRUPO');
}

async function confirmarSelectorGrupoCotizacion() {
  const grupoId = document.getElementById('cot_grupo_invitar')?.value;
  const ids = [...document.querySelectorAll('.cotg-check:checked')].map(c => c.value);
  if (!ids.length) { toast('Seleccioná al menos un proveedor', 'er'); return; }
  if (await invitarProveedoresDelGrupo(ids, grupoId)) cm('mCOTGRUPO');
}

// Pedido del director financiero (2026-09-10): el informe de reparto no
// decía a qué condición de pago se le compra a cada proveedor. Se guarda
// por proveedor invitado (no por ítem/precio) — mismas opciones fijas que
// ya usa Notas de Pedido (ver CLAUDE.md 8.3), para no inventar una lista
// nueva.
async function guardarCondicionPago(invId, condicionPago) {
  const { error } = await SB.from('compras_cotizaciones_proveedores').update({ condicion_pago: condicionPago || null }).eq('id', invId);
  if (error) { toast(error.message, 'er'); return; }
  const inv = INVITADOS.find(i => i.id === invId);
  if (inv) inv.condicion_pago = condicionPago || '';
}

// Proveedor "detectado" (solo aparece en OC, sin ficha en compras_proveedores
// todavía) — se le crea la ficha real en el momento, mismo criterio que
// "➕ Completar datos" en Proveedores → Catálogo, porque invitar necesita
// un proveedor_id real.
async function agregarInvitadoDetectado(nombre, codTango) {
  const { data: nuevo, error } = await SB.from('compras_proveedores')
    .insert({ nombre, cod_tango: codTango || null }).select().single();
  if (error) { toast(error.message, 'er'); return; }
  PROVEEDORES.push(nuevo);
  toast(`✓ Ficha creada para "${nombre}"`);
  await agregarInvitado(nuevo.id);
}

async function quitarInvitado(invId, proveedorId) {
  if (!confirm('¿Quitar a este proveedor de la solicitud? Se van a borrar los precios que le cargaste.')) return;
  // Un mismo proveedor puede estar invitado a más de un bloque de la misma
  // solicitud (ver 9.2) — hay que borrar/limpiar solo lo de ESTE bloque, no
  // sus precios/ganador en los demás bloques donde también esté invitado.
  const bloqueInv = INVITADOS.find(i => i.id === invId)?.bloque || '';
  const itemIds = ITEMS.filter(i => (i.bloque || '') === bloqueInv).map(i => i.id);
  if (itemIds.length) {
    const { error: eDel } = await SB.from('compras_cotizaciones_precios').delete().eq('proveedor_id', proveedorId).in('item_id', itemIds);
    if (eDel) { toast(eDel.message, 'er'); return; }
  }
  const { error } = await SB.from('compras_cotizaciones_proveedores').delete().eq('id', invId);
  if (error) { toast(error.message, 'er'); return; }

  const afectados = ITEMS.filter(it => (it.bloque || '') === bloqueInv && it.ganador_proveedor_id === proveedorId).map(it => it.id);
  if (afectados.length) {
    await SB.from('compras_cotizaciones_items').update({ ganador_proveedor_id: null, ganador_manual: false, confirmado: false, confirmado_en: null }).in('id', afectados);
  }

  INVITADOS = INVITADOS.filter(i => i.id !== invId);
  PRECIOS = PRECIOS.filter(p => !(p.proveedor_id === proveedorId && itemIds.includes(p.item_id)));
  ITEMS.forEach(it => { if ((it.bloque || '') === bloqueInv && it.ganador_proveedor_id === proveedorId) { it.ganador_proveedor_id = null; it.ganador_manual = false; it.confirmado = false; it.confirmado_en = null; } });
  const idxResumen = INVITADOS_RESUMEN.findIndex(i => i.cotizacion_id === COT_ACTUAL.id);
  if (idxResumen >= 0) INVITADOS_RESUMEN.splice(idxResumen, 1);

  renderInvitados();
  renderTablaComparativa();
  renderResumenProveedores();
}

function renderInvitados() {
  const cont = document.getElementById('cot_invitados_chips');
  if (!cont) return;
  const lista = invitadosVisibles();
  if (!lista.length) { cont.innerHTML = '<span style="color:var(--muted);font-size:13px">Todavía no invitaste a ningún proveedor a este bloque</span>'; return; }
  cont.innerHTML = lista.map(inv => `
    <span class="cot-chip">${escAttr(inv.nombre)}
      <button type="button" class="cot-quitar-invitado" data-id="${inv.id}" data-prov="${inv.proveedor_id}" title="Quitar">×</button>
    </span>`).join('');
}

// ------------------------------------------------------------
// Precios y comparativa
// ------------------------------------------------------------
// El más barato solo se resalta/sugiere cuando todos los precios
// cargados en la fila comparten la misma moneda — comparar ARS
// contra USD a ojo, no se inventa una cotización de cambio.
// Sin `tc` (tipo de cambio), una fila con precios en monedas distintas no
// se compara — no se inventa una cotización de cambio para decidir (ver
// tipoCambioActual()). Si el usuario cargó un `tc`, pasa a usarse SOLO
// para esta comparación (convertir USD a ARS y ver cuál es más barato en
// pesos) — pedido explícito del usuario, 2026-10-15: "que si pongo el
// precio del dólar automáticamente calcule cuál es el más óptimo en
// pesos". El precio/moneda que se devuelve siguen siendo los realmente
// cargados (nunca se guarda ni se muestra un precio "convertido" como si
// fuera el real) — `convertido` solo avisa que la comparación usó el tc.
// ------------------------------------------------------------
// Aviso de variación de precio vs. historial — pedido explícito del
// usuario, mismo día que el Historial de precios por artículo (ver 9.6):
// "cuando cargue los precios quisiera que busque entre el historial y me
// diga cuando haya variaciones... antes valía esto y ahora vale esto,
// aumentó/bajó un tanto %". En vez de un toast (pedido explícito: "donde
// pongo el precio se pinte de naranja o algún color llamativo"), la
// celda misma se resalta — naranja si subió, verde si bajó — con una
// notita debajo mostrando la fecha y el precio anterior.
//
// Se precarga UNA sola vez al abrir la solicitud (no una consulta por
// cada precio tipeado): el precio histórico más reciente de cada
// artículo de ITEMS, de CUALQUIER OTRA solicitud (se excluye la propia).
// Al comparar un precio, se prefiere el más reciente del MISMO proveedor
// para ese artículo (la comparación más justa: "¿este proveedor
// subió?"); si ese proveedor nunca lo cotizó antes, se cae al más
// reciente de cualquier otro (marcado aparte en la notita). Todo se
// compara en USD (mismo criterio que 9.6/13.12) — un precio en ARS de
// hoy se convierte con el mismo "Tipo de cambio" ya cargado arriba de la
// tabla (`tipoCambioActual()`, precargado solo con el dólar de hoy, ver
// precargarTipoCambio()); sin ese campo cargado no hay con qué comparar
// una celda en pesos, no se inventa una conversión.
// ------------------------------------------------------------
async function cargarHistorialParaComparar(cotizacionId, codigos) {
  HISTORIAL_COMPARAR = new Map();
  const unicos = [...new Set(codigos)].filter(Boolean);
  if (!unicos.length) return;

  // Mismo criterio de trocear un .in() con muchos valores en tandas de
  // 100 que ya usa el resto del tablero (ver CLAUDE.md sección 11) — una
  // solicitud grande puede tener cientos de artículos distintos.
  let items = [];
  for (let i = 0; i < unicos.length; i += 100) {
    const { data, error } = await fetchAll(() =>
      SB.from('compras_cotizaciones_items')
        .select('id,cod_articulo,compras_cotizaciones(created_at)')
        .in('cod_articulo', unicos.slice(i, i + 100))
        .neq('cotizacion_id', cotizacionId)
    );
    if (error) { toast(error.message, 'er'); return; }
    items = items.concat(data || []);
  }
  if (!items.length) return;

  const itemIds = items.map(i => i.id);
  let precios = [];
  for (let i = 0; i < itemIds.length; i += 300) {
    const { data, error } = await fetchAll(() => SB.from('compras_cotizaciones_precios').select('item_id,proveedor_id,precio_unitario,moneda').in('item_id', itemIds.slice(i, i + 300)));
    if (error) { toast(error.message, 'er'); return; }
    precios = precios.concat(data || []);
  }
  if (!precios.length) return;

  const itemMap = new Map(items.map(i => [i.id, i]));
  const provMap = new Map(PROVEEDORES.map(p => [p.id, p.nombre]));
  const filas = [];
  for (const p of precios) {
    const item = itemMap.get(p.item_id);
    const fecha = (item?.compras_cotizaciones?.created_at || '').slice(0, 10);
    if (!item || !fecha || p.precio_unitario == null) continue;
    let precioUSD;
    if (p.moneda === 'USD') precioUSD = Number(p.precio_unitario);
    else {
      const tc = await obtenerDolarEnFecha(fecha); // secuencial a propósito: la primera llamada cachea todo el histórico, las siguientes resuelven solas
      precioUSD = tc ? Number(p.precio_unitario) / tc.venta : null;
    }
    if (precioUSD == null) continue;
    filas.push({ cod_articulo: item.cod_articulo, fecha, proveedor_id: p.proveedor_id, proveedor_nombre: provMap.get(p.proveedor_id) || '(?)', precioUSD });
  }
  filas.sort((a, b) => b.fecha.localeCompare(a.fecha)); // más reciente primero, para que find() en historialParaComparar() dé el último
  for (const f of filas) {
    if (!HISTORIAL_COMPARAR.has(f.cod_articulo)) HISTORIAL_COMPARAR.set(f.cod_articulo, []);
    HISTORIAL_COMPARAR.get(f.cod_articulo).push(f);
  }
}

// Precio histórico contra el que comparar uno nuevo — ver comentario de
// arriba (preferentemente del mismo proveedor, si no el más reciente de
// cualquier otro). `null` si nunca se cotizó este artículo antes en
// ninguna otra solicitud.
function historialParaComparar(codArticulo, proveedorId) {
  const lista = HISTORIAL_COMPARAR.get(codArticulo);
  if (!lista?.length) return null;
  const delMismo = lista.find(f => f.proveedor_id === proveedorId);
  return delMismo ? { ...delMismo, mismoProveedor: true } : { ...lista[0], mismoProveedor: false };
}

function cheapestForItem(itemId, tc = null) {
  const preciosItem = PRECIOS.filter(p => p.item_id === itemId && p.precio_unitario != null);
  if (!preciosItem.length) return null;
  const monedas = new Set(preciosItem.map(p => p.moneda));
  if (monedas.size > 1 && !tc) return null;
  // Con una sola moneda no hace falta convertir nada — comparar el precio
  // tal cual, sea cual sea esa moneda (ARS o USD), da exactamente lo
  // mismo que antes de este cambio.
  const convertir = monedas.size > 1;
  const valor = p => convertir ? Number(p.precio_unitario) * (p.moneda === 'USD' ? tc : 1) : Number(p.precio_unitario);
  let mejor = preciosItem[0];
  for (const p of preciosItem) if (valor(p) < valor(mejor)) mejor = p;
  return { proveedorId: mejor.proveedor_id, precio: Number(mejor.precio_unitario), moneda: mejor.moneda, convertido: convertir };
}

// ------------------------------------------------------------
// Aviso antes de guardar un precio sospechoso — caso real del usuario
// (2026-11-03): varios perfiles/chapas quedaron cargados en $ (ARS) en vez
// de U$S por dejar el selector de moneda sin cambiar (ver CLAUDE.md 9.2
// punto 6) — el precio convertido daba ≈U$S 0,0008/kg, y la fila mostraba
// un "+155.900%" de variación sin que nadie lo notara hasta mucho después.
// El aviso pasivo de 9.7 (celda naranja/verde) ya existía pero es fácil de
// pasar por alto con muchas filas — esto agrega una interrupción real
// (confirm()) en dos casos, sin umbral para la coloración de 9.7 (que
// sigue igual) pero SÍ con un umbral acá a propósito, para no interrumpir
// con cada variación real de precio, solo las que huelen a error de carga:
//   1) Moneda atípica para ESE proveedor — si el 80%+ de su historial
//      (con al menos 5 precios cargados) está en una moneda y este precio
//      se está por cargar en la otra, exactamente el pedido del usuario
//      ("aceros coco siempre me cotiza en dólares").
//   2) Variación extrema vs. el histórico de este artículo (misma fuente
//      que 9.7, `historialParaComparar()`) — más de 20 veces más caro o
//      más barato (equivalente a ±1900%), un patrón típico de error de
//      moneda o de coma/punto decimal, no de un movimiento real de precio.
// Solo vive acá (ficha + modal mCOTPROV, los dos únicos llamadores de
// guardarPrecio()) — mismo alcance que el aviso de 9.7, que a propósito
// tampoco se sumó a "Pendientes (todas)" (preguntado explícitamente en su
// momento, el usuario eligió que no).
// ------------------------------------------------------------
let PROVEEDOR_MONEDA_HABITUAL = null; // Map proveedor_id -> 'ARS'|'USD' (null = sin costumbre clara todavía), cacheado para toda la sesión

async function monedaHabitualProveedores() {
  if (PROVEEDOR_MONEDA_HABITUAL) return PROVEEDOR_MONEDA_HABITUAL;
  PROVEEDOR_MONEDA_HABITUAL = new Map();
  const { data, error } = await fetchAll(() => SB.from('compras_cotizaciones_precios').select('proveedor_id,moneda'));
  if (error || !data) return PROVEEDOR_MONEDA_HABITUAL;
  const conteo = new Map();
  for (const p of data) {
    if (!p.proveedor_id || !p.moneda) continue;
    const c = conteo.get(p.proveedor_id) || { ARS: 0, USD: 0 };
    c[p.moneda] = (c[p.moneda] || 0) + 1;
    conteo.set(p.proveedor_id, c);
  }
  for (const [id, c] of conteo) {
    const total = c.ARS + c.USD;
    if (total < 5) continue; // poca historia todavía — no alcanza para hablar de una "costumbre"
    if (c.USD / total >= 0.8) PROVEEDOR_MONEDA_HABITUAL.set(id, 'USD');
    else if (c.ARS / total >= 0.8) PROVEEDOR_MONEDA_HABITUAL.set(id, 'ARS');
  }
  return PROVEEDOR_MONEDA_HABITUAL;
}

async function precioEsPlausible(itemId, proveedorId, precio, moneda) {
  const nombre = (PROVEEDORES.find(p => p.id === proveedorId) || {}).nombre || 'Este proveedor';
  const habitual = (await monedaHabitualProveedores()).get(proveedorId);
  if (habitual && habitual !== moneda) {
    return confirm(`${nombre} casi siempre cotiza en ${habitual === 'USD' ? 'dólares (U$S)' : 'pesos ($)'}, y este precio se está cargando en ${moneda === 'USD' ? 'dólares (U$S)' : 'pesos ($)'}.\n\n¿Confirmás que la moneda es correcta?`);
  }
  const item = ITEMS.find(i => i.id === itemId);
  const comp = item ? historialParaComparar(item.cod_articulo, proveedorId) : null;
  if (comp && comp.precioUSD > 0) {
    const tc = tipoCambioActual();
    const precioUSD = moneda === 'USD' ? precio : (tc ? precio / tc : null);
    if (precioUSD != null) {
      const ratio = precioUSD / comp.precioUSD;
      if (ratio > 20 || ratio < 0.05) {
        const otroProv = comp.mismoProveedor ? '' : ` (${comp.proveedor_nombre})`;
        return confirm(`Este precio (${moneda === 'USD' ? 'U$S' : '$'} ${precio}) es ${ratio > 1 ? 'muchísimo más caro' : 'muchísimo más barato'} que la última cotización registrada para este artículo${otroProv}: ≈U$S ${numFmt(comp.precioUSD, 3)} el ${fmt(comp.fecha)}.\n\nEs el patrón típico de cargar mal la moneda ($/U$S) o el número.\n\n¿Confirmás que el valor y la moneda son correctos?`);
      }
    }
  }
  return true;
}

// ------------------------------------------------------------
// Devolución de precios para un proveedor — pedido explícito del usuario
// (2026-10-29): un proveedor pidió feedback de por qué no ganó, y hace
// falta poder pasarle un PDF con SU precio contra el mejor conseguido.
// Dos decisiones tomadas con el usuario antes de construir esto:
//   - Se ANONIMIZA siempre: nunca se revela a qué otro proveedor
//     corresponde el mejor precio, solo el número — es un documento que
//     sale de la empresa, no tiene sentido exponer la cotización de un
//     tercero.
//   - Alcance: solo los ítems donde ESE proveedor cargó un precio (su
//     propia cotización), sin importar bloque/rubro/filtros activos en
//     pantalla en ese momento — recorre PRECIOS/ITEMS directo, no
//     itemsVisibles()/invitadosVisibles().
// Reusa cheapestForItem() (mismo criterio de "mejor precio" que ya
// resalta en la comparativa) y el mismo "Tipo de cambio" de referencia
// de arriba de la tabla para poder comparar precios en monedas distintas
// — sin ese campo cargado, una fila con monedas mezcladas queda sin
// "mejor precio" (no se inventa una conversión), mismo criterio que
// cheapestForItem.
// ------------------------------------------------------------
function itemsCotizadosPor(proveedorId) {
  const porItem = new Map(PRECIOS.filter(p => p.proveedor_id === proveedorId && p.precio_unitario != null).map(p => [p.item_id, p]));
  // Excluye los marcados "No comprar" (ya hay stock) — pedido explícito
  // del usuario, 2026-12-16: la devolución al proveedor no tiene que
  // incluir ítems que ya se decidió no comprarle a nadie.
  return ITEMS.filter(it => it.a_comprar && porItem.has(it.id)).map(it => ({ item: it, precio: porItem.get(it.id) }));
}

// Convierte un monto a USD con el mismo "Tipo de cambio" de referencia de
// arriba de la tabla — un monto ya en USD se usa tal cual, uno en ARS sin
// ese campo cargado no se puede convertir (no se inventa una cotización).
function aUSD(monto, moneda, tc) {
  if (monto == null) return null;
  return moneda === 'USD' ? Number(monto) : (tc ? Number(monto) / tc : null);
}

// Pedido explícito del usuario (2026-10-29), al ver la primera versión
// del PDF: "Mejor precio conseguido" salía en la moneda nativa de quien
// lo cotizó — si ese otro proveedor cotizó en pesos, al de acá (que
// cotiza en dólares) le quedaba un comparativo mezclado, inútil para
// comparar de un vistazo. Ahora las dos columnas de precio se dolarizan
// siempre con el mismo Tipo de cambio — si para algún ítem no hay ese
// campo cargado y el precio real está en pesos, esa celda queda con el
// monto en pesos tal cual + "(sin T.C.)" en vez de inventar una
// conversión.
function txtDolarizado(monto, moneda, tc) {
  const usd = aUSD(monto, moneda, tc);
  if (usd != null) return `U$S ${numFmt(usd, 2)}`;
  return monto == null ? '–' : `${fmtMonto(monto, moneda)} (sin T.C.)`;
}

// Abre el modal de confirmación (en vez de generar el PDF directo) para
// elegir si identificar o no al proveedor del mejor precio — pedido
// explícito del usuario, 2026-12-16: al principio esto era fijo
// ("siempre se anonimiza", ver nota en generarDevolucionProveedor), pero
// pidió poder elegirlo cada vez en vez de una regla única.
function abrirModalDevolucion(proveedorId) {
  DEVOLUCION_PROVEEDOR_ID = proveedorId;
  const chk = document.getElementById('devol_mostrar_proveedor');
  if (chk) chk.checked = false; // default seguro: anonimizado, igual que el comportamiento original
  om('mCOTDEVOLUCION');
}

function confirmarGenerarDevolucion(e) {
  e.preventDefault();
  if (!DEVOLUCION_PROVEEDOR_ID) return;
  const mostrarProveedor = !!document.getElementById('devol_mostrar_proveedor')?.checked;
  cm('mCOTDEVOLUCION');
  generarDevolucionProveedor(DEVOLUCION_PROVEEDOR_ID, mostrarProveedor);
  DEVOLUCION_PROVEEDOR_ID = null;
}

// mostrarProveedor: si es true, suma una columna con el nombre del
// proveedor dueño del "mejor precio conseguido" — por defecto (y durante
// mucho tiempo, fijo) este dato se anonimizaba a propósito, porque este
// PDF sale de la empresa hacia un proveedor externo y no tenía sentido
// exponerle la cotización de un tercero. El usuario pidió poder elegirlo
// (2026-12-16), así que ahora es una opción que se confirma cada vez en
// mCOTDEVOLUCION, no una regla fija — ver abrirModalDevolucion().
function generarDevolucionProveedor(proveedorId, mostrarProveedor = false) {
  const inv = INVITADOS.find(i => i.proveedor_id === proveedorId);
  if (!inv) return;
  const filas = itemsCotizadosPor(proveedorId);
  if (!filas.length) { toast('Este proveedor todavía no tiene ningún precio cargado', 'er'); return; }

  const tc = tipoCambioActual();
  if (!tc) toast('No hay Tipo de cambio cargado arriba de la tabla — los precios en pesos no se van a poder dolarizar en el PDF', 'er');
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const marginX = 15, pageW = 210;
  let y = 20;

  doc.setFont('helvetica', 'bold'); doc.setFontSize(14); doc.setTextColor(0);
  doc.text('Devolución de cotización', marginX, y);
  y += 8;
  doc.setFont('helvetica', 'normal'); doc.setFontSize(10); doc.setTextColor(80);
  doc.text(`Proveedor: ${inv.nombre}`, marginX, y); y += 6;
  if (COT_ACTUAL?.nombre) { doc.text(`Solicitud: ${COT_ACTUAL.nombre}`, marginX, y); y += 6; }
  doc.text(`Fecha: ${fmt(new Date().toISOString().slice(0, 10))}`, marginX, y); y += 10;

  const body = filas.map(({ item, precio }) => {
    const mejor = cheapestForItem(item.id, tc);
    const propioUSD = aUSD(precio.precio_unitario, precio.moneda, tc);
    const mejorUSD = mejor ? aUSD(mejor.precio, mejor.moneda, tc) : null;
    let difTxt = '–';
    if (propioUSD != null && mejorUSD != null && mejorUSD > 0) {
      const pct = ((propioUSD - mejorUSD) / mejorUSD) * 100;
      difTxt = (pct > 0 ? '+' : '') + numFmt(pct, 1) + '%';
    }
    const fila = [
      item.cod_articulo,
      item.descripcion || '',
      `${numFmt(item.cant_umc)} ${item.umc || ''}`,
      txtDolarizado(precio.precio_unitario, precio.moneda, tc),
      mejor ? txtDolarizado(mejor.precio, mejor.moneda, tc) : '–',
    ];
    if (mostrarProveedor) {
      fila.push(mejor ? ((PROVEEDORES.find(p => p.id === mejor.proveedorId) || {}).nombre || '–') : '–');
    }
    fila.push(difTxt);
    return fila;
  });

  const head = ['Código', 'Descripción', 'Cantidad', 'Tu precio (U$S)', 'Mejor precio conseguido (U$S)'];
  if (mostrarProveedor) head.push('Proveedor');
  head.push('Diferencia');
  const colStyles = { 2: { halign: 'right' }, 3: { halign: 'right' }, 4: { halign: 'right' } };
  if (mostrarProveedor) colStyles[6] = { halign: 'right' }; else colStyles[5] = { halign: 'right' };

  doc.autoTable({
    startY: y,
    margin: { left: marginX, right: marginX },
    head: [head],
    body,
    styles: { fontSize: 9, cellPadding: 2.5 },
    headStyles: { fillColor: [30, 41, 59] },
    columnStyles: colStyles,
  });

  y = doc.lastAutoTable.finalY + 10;
  doc.setFont('helvetica', 'italic'); doc.setFontSize(8); doc.setTextColor(120);
  const notaTC = tc ? ` Todos los precios se muestran en dólares, convertidos con el tipo de cambio de referencia ($${numFmt(tc, 2)}).` : '';
  const notaAnonimato = mostrarProveedor
    ? '"Mejor precio conseguido" corresponde al precio más conveniente recibido entre los proveedores invitados a cotizar.'
    : '"Mejor precio conseguido" corresponde al precio más conveniente recibido entre los proveedores invitados a cotizar, sin identificar a cuál corresponde.';
  doc.text(doc.splitTextToSize(`${notaAnonimato}${notaTC}`, pageW - marginX * 2), marginX, y);

  doc.save(`comparativa_${(inv.nombre || 'proveedor').replace(/[^a-z0-9]+/gi, '_')}.pdf`);
}

// Exportar a Excel los ítems de ESTE bloque que el proveedor del modal
// "Cargar precios" todavía no cotizó — pedido explícito del usuario,
// 2026-12-15, viendo el modal de carga enfocada con varias filas sin
// precio: quiere poder pasarle al proveedor la lista de lo que le falta
// cotizar sin armarla a mano comparando contra la pantalla. Mismo
// alcance que el modal (itemsVisibles(), respeta bloque/filtros activos
// de la comparativa), no todo lo que esa solicitud tiene en total.
function exportarPendientesProveedor(proveedorId) {
  const inv = invitadosVisibles().find(i => i.proveedor_id === proveedorId);
  if (!inv) return;
  const pendientes = itemsVisibles().filter(it => {
    const p = PRECIOS.find(pr => pr.item_id === it.id && pr.proveedor_id === proveedorId);
    return !p || p.precio_unitario == null;
  });
  if (!pendientes.length) { toast('Este proveedor ya tiene precio cargado en todos los ítems de este bloque', 'er'); return; }

  const encabezado = ['N° Sol.', 'Código', 'OT', 'Descripción', 'Detalle', 'Cantidad', 'Unidad'];
  const filas = pendientes.map(it => [
    formatOTExport(it.nro_solicitud),
    it.cod_articulo,
    formatOTExport(it.n_ot),
    it.descripcion || '',
    it.desc_adicional || '',
    it.cant_umc,
    it.umc || '',
  ]);
  const ws = XLSX.utils.aoa_to_sheet([encabezado, ...filas]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Sin cotizar');

  const bloque = bloqueActual();
  const partes = [inv.nombre, COT_ACTUAL?.nombre || 'cotizacion', bloque || null, new Date().toISOString().slice(0, 10)]
    .filter(Boolean)
    .map(s => s.replace(/[^a-zA-Z0-9]+/g, '-'));
  XLSX.writeFile(wb, `Sin-cotizar_${partes.join('_')}.xlsx`);
}

// Mientras ganador_manual esté en false, el ganador sugerido sigue
// al más barato a medida que se cargan precios. En cuanto el
// usuario elige uno a mano (setGanador), esa fila se "traba" y deja
// de recalcularse sola — necesario para poder reasignar ítems entre
// proveedores y cumplir mínimos de compra sin que el sistema lo pise.
async function aplicarGanadorAutomatico(itemId) {
  const item = ITEMS.find(i => i.id === itemId);
  if (!item || item.ganador_manual) return;
  const mejor = cheapestForItem(itemId, tipoCambioActual());
  const nuevoGanador = mejor ? mejor.proveedorId : null;
  if (item.ganador_proveedor_id === nuevoGanador) return;
  const { error } = await SB.from('compras_cotizaciones_items').update({ ganador_proveedor_id: nuevoGanador }).eq('id', itemId);
  if (error) { toast(error.message, 'er'); return; }
  item.ganador_proveedor_id = nuevoGanador;
}

async function setGanador(itemId, proveedorId) {
  const item = ITEMS.find(i => i.id === itemId);
  if (!item) return;
  const valor = proveedorId || null;
  const { error } = await SB.from('compras_cotizaciones_items').update({ ganador_proveedor_id: valor, ganador_manual: true }).eq('id', itemId);
  if (error) { toast(error.message, 'er'); return; }
  item.ganador_proveedor_id = valor;
  item.ganador_manual = true;
  renderTablaComparativa();
  renderResumenProveedores();
}

async function resetGanadorAuto(itemId) {
  const item = ITEMS.find(i => i.id === itemId);
  if (!item) return;
  item.ganador_manual = false;
  await SB.from('compras_cotizaciones_items').update({ ganador_manual: false }).eq('id', itemId);
  await aplicarGanadorAutomatico(itemId);
  renderTablaComparativa();
  renderResumenProveedores();
}

async function guardarPrecio(itemId, proveedorId, valorStr) {
  const v = (valorStr || '').trim();
  if (v === '') {
    const { error } = await SB.from('compras_cotizaciones_precios').delete().eq('item_id', itemId).eq('proveedor_id', proveedorId);
    if (error) { toast(error.message, 'er'); return; }
    PRECIOS = PRECIOS.filter(p => !(p.item_id === itemId && p.proveedor_id === proveedorId));
  } else {
    // El input ahora es texto libre (ver más abajo por qué), así que
    // acepta coma decimal además de punto — el resto de la app siempre
    // MUESTRA los precios con coma (formato es-AR), tiene sentido
    // aceptarla también al tipear.
    const precio = Number(v.replace(',', '.'));
    if (!isFinite(precio)) { toast('Precio inválido', 'er'); return; }
    const moneda = COL_MONEDA[proveedorId] || 'ARS';
    if (!(await precioEsPlausible(itemId, proveedorId, precio, moneda))) { toast('Precio no guardado — revisá el valor/moneda', 'er'); return; }
    const { data, error } = await SB.from('compras_cotizaciones_precios')
      .upsert({ item_id: itemId, proveedor_id: proveedorId, precio_unitario: precio, moneda }, { onConflict: 'item_id,proveedor_id' })
      .select().single();
    if (error) { toast(error.message, 'er'); return; }
    PRECIOS = [...PRECIOS.filter(p => !(p.item_id === itemId && p.proveedor_id === proveedorId)), data];
  }
  await aplicarGanadorAutomatico(itemId);
  renderTablaComparativa();
  renderResumenProveedores();
}

// Caso real del usuario: un proveedor cotizó una medida/spec distinta a
// la pedida (ej. otro espesor de chapa) pero igual quiere comparar ese
// precio contra el resto — marcarlo "alternativo" es solo un aviso
// visual (celda resaltada + nota opcional de qué cambió), no saca nada
// del cálculo de ganador/resumen/informe de reparto: el precio se sigue
// comparando normalmente, por pedido explícito ("quiero comparar los
// precios contra otros proveedores"). Solo se puede marcar si ya hay un
// precio cargado (no hay nada que marcar sobre una celda vacía).
async function toggleAlternativoPrecio(itemId, proveedorId) {
  const p = PRECIOS.find(pr => pr.item_id === itemId && pr.proveedor_id === proveedorId);
  if (!p || p.precio_unitario == null) { toast('Cargá un precio primero', 'er'); return; }
  if (p.alternativo) {
    // Desmarcar es una acción directa (igual criterio que "🔄 Volver a
    // automático" en el ganador) — la nota solo se pide al ACTIVAR la
    // marca, no hace falta un modal para sacarla.
    await guardarAlternativo(itemId, proveedorId, false, null);
    return;
  }
  ALT_PENDIENTE = { itemId, proveedorId };
  const input = document.getElementById('alt_nota');
  if (input) input.value = p.nota_alternativo || '';
  om('mALTERNATIVO');
  input?.focus();
}

async function guardarAlternativo(itemId, proveedorId, alternativo, nota) {
  const { data, error } = await SB.from('compras_cotizaciones_precios')
    .update({ alternativo, nota_alternativo: nota })
    .eq('item_id', itemId).eq('proveedor_id', proveedorId)
    .select().single();
  if (error) { toast(error.message, 'er'); return; }
  PRECIOS = [...PRECIOS.filter(pr => !(pr.item_id === itemId && pr.proveedor_id === proveedorId)), data];
  renderTablaComparativa();
  renderModalProveedorItems();
  renderResumenProveedores();
}

async function confirmarAlternativo(e) {
  e.preventDefault();
  if (!ALT_PENDIENTE) return;
  const { itemId, proveedorId } = ALT_PENDIENTE;
  const nota = (document.getElementById('alt_nota')?.value || '').trim() || null;
  ALT_PENDIENTE = null;
  cm('mALTERNATIVO');
  await guardarAlternativo(itemId, proveedorId, true, nota);
}

// La cantidad (cant_umc) que trae el archivo de Capataz es un cálculo
// TEÓRICO (peso nominal según tabla, no lo que realmente se termina
// comprando) — un caso real del usuario: pidió 107,930549 KGS de una
// planchuela pero terminó comprando 112,62 KGS porque se vende en barras
// de largo fijo, no al corte exacto. Se necesitaba poder corregir esa
// cantidad a mano para que el resto de la comparativa (Resumen por
// proveedor, subtotales, informe de reparto) sume lo realmente comprado
// en vez del estimado de Capataz.
//
// `cant_ums`/`ums` (mts para perfiles, m2 para chapas — la cantidad tal
// como la pidió Ingeniería, ver 9.1) y `cant_umc`/`umc` (kg, la unidad de
// compra) salen del mismo renglón del archivo de Capataz, así que su
// cociente es un factor físico real (kg por metro lineal de ESE perfil,
// kg por m² de ESA chapa) — no una coincidencia de esta fila. Pedido
// explícito del usuario (2026-09-17): "si al valor que tiene le modifico
// los metros me haga el equivalente en KG y si modifico los KG me haga
// el equivalente en metros". El factor se recalcula cada vez a partir de
// los dos valores guardados ANTES de este cambio (no se persiste en
// ninguna columna aparte) — como cada edición actualiza los dos campos a
// la vez con ese mismo factor, se mantiene estable de una edición a la
// siguiente sin necesitar guardarlo por separado. Si no hay `cant_ums`
// (o es 0, no hay con qué sacar un factor), se guarda solo el campo
// editado, igual que la versión anterior de esta función.
//
// Igual que guardarPrecio(), acepta coma o punto decimal y no se puede
// dejar vacío (a diferencia del precio, la cantidad participa en todos
// los cálculos de esta fila, no tiene un estado "sin cargar" válido).
async function guardarCantidadEquivalente(itemId, campo, valorStr, silent = false) {
  const v = (valorStr || '').trim().replace(',', '.');
  const valor = Number(v);
  if (v === '' || !isFinite(valor) || valor < 0) {
    toast('Cantidad inválida', 'er');
    renderTablaComparativa();
    return;
  }
  const item = ITEMS.find(it => it.id === itemId);
  if (!item) return;
  const umsAnterior = Number(item.cant_ums) || 0;
  const umcAnterior = Number(item.cant_umc) || 0;
  const factor = umsAnterior > 0 ? umcAnterior / umsAnterior : null; // kg por unidad de cant_ums

  const cambios = campo === 'umc'
    ? { cant_umc: valor, ...(factor ? { cant_ums: Math.round((valor / factor) * 1e6) / 1e6 } : {}) }
    : { cant_ums: valor, ...(factor ? { cant_umc: Math.round((valor * factor) * 1e6) / 1e6 } : {}) };

  const { error } = await SB.from('compras_cotizaciones_items').update(cambios).eq('id', itemId);
  if (error) { toast(error.message, 'er'); return; }
  ITEMS = ITEMS.map(it => it.id === itemId ? { ...it, ...cambios } : it);
  if (!silent) toast('✓ Cantidad actualizada');
  renderTablaComparativa();
  renderResumenProveedores();
}

// Largo comercial de barra (mts) por artículo — para poder pedirle al
// proveedor un múltiplo entero de barra en vez de la cantidad neta que
// pidió Ingeniería (pedido explícito del usuario, 2026-09-21: "no me
// puede vender una barra y media, me tiene que vender dos"). Varía según
// el perfil/diámetro EXACTO, no solo por "tipo" de material — un mismo
// tipo de ángulo puede venir en 6m en una medida y en 12m en otra según
// el catálogo del proveedor — así que no hay una tabla universal confiable
// para autocompletarlo solo; se guarda por cod_articulo (mismo criterio
// que compras_articulos_grupo en Proveedores) para que Compras lo cargue
// una vez y se recuerde solo la próxima vez que aparezca ese artículo en
// cualquier otra solicitud.
async function guardarLargoBarra(codArticulo, valorStr) {
  const v = (valorStr || '').trim().replace(',', '.');
  const largo = Number(v);
  if (!codArticulo || !v || !isFinite(largo) || largo <= 0) return null;
  const { error } = await SB.from('compras_articulos_largo_barra')
    .upsert({ cod_articulo: codArticulo, largo_barra: largo }, { onConflict: 'cod_articulo' });
  if (error) { toast(error.message, 'er'); return null; }
  ARTICULOS_LARGO_BARRA.set(codArticulo, largo);
  return largo;
}

// Cuántas barras enteras hacen falta para cubrir una cantidad (mts) dado un
// largo de barra — no se puede comprar media barra, siempre se redondea
// hacia arriba. Reusada tanto por ajustarABarraEntera() (que además
// recalcula la Cantidad) como por textoBarras() (el texto "= N barras" que
// se muestra en vivo debajo del input, sin guardar nada — pedido explícito
// del usuario, 2026-11-24: "si son 48 metros y la barra es de 12, decime
// son 4 barras").
function barrasNecesarias(cantActual, largo) {
  if (!cantActual || !largo || !isFinite(largo) || largo <= 0) return null;
  const EPS = 1e-6;
  return Math.max(1, Math.ceil(cantActual / largo - EPS));
}

function textoBarras(cantActual, largoStr) {
  const largo = Number(String(largoStr ?? '').trim().replace(',', '.'));
  const barras = barrasNecesarias(Number(cantActual) || 0, largo);
  return barras ? `= ${barras} barra${barras === 1 ? '' : 's'}` : '';
}

// Para un ítem comprado en barra (ums === 'MTS'), separa cuántos metros se
// van a comprar y a cuántas barras enteras corresponde — mismo cálculo que
// "🔧 Ajustar a barra entera" (barrasNecesarias()), reusado tal cual —
// pedido explícito del usuario, 2026-12-16, para que el informe de reparto
// tenga el mayor detalle posible al armar la OC/Nota de Pedido con el
// proveedor. Sin un largo de barra cargado para ese artículo (ver sección
// 9.1), "Cant. barras" queda en blanco — no se inventa un largo que nunca
// se confirmó, mismo criterio de siempre. No aplica a chapas (ums 'MT2',
// se compran por hoja, no por barra) ni a nada que no se pida en metros.
function metrosYBarrasDeItem(it) {
  if (it.ums !== 'MTS') return ['', ''];
  const largo = ARTICULOS_LARGO_BARRA.get(it.cod_articulo);
  const barras = largo ? barrasNecesarias(Number(it.cant_ums) || 0, Number(largo)) : null;
  return [it.cant_ums ?? '', barras ?? ''];
}

// Redondea la Cantidad (cant_ums, mts) hacia arriba al múltiplo más
// cercano del largo de barra cargado en la fila, y recalcula el kg
// (cant_umc) con la misma equivalencia física de siempre (ver
// guardarCantidadEquivalente()) — no se inventa un cálculo aparte, así
// el resultado queda igual de consistente que si el usuario hubiera
// tipeado el mts corregido a mano.
async function ajustarABarraEntera(itemId, largoStr) {
  const v = (largoStr || '').trim().replace(',', '.');
  const largo = Number(v);
  if (!v || !isFinite(largo) || largo <= 0) {
    toast('Cargá el largo de barra (mts) antes de ajustar', 'er');
    return;
  }
  const item = ITEMS.find(it => it.id === itemId);
  if (!item) return;
  const cantActual = Number(item.cant_ums) || 0;
  const barras = barrasNecesarias(cantActual, largo);
  const nuevoMts = Math.round(barras * largo * 1e6) / 1e6;
  await guardarLargoBarra(item.cod_articulo, v);
  if (Math.abs(nuevoMts - cantActual) < EPS) {
    toast(`Ya pedís un múltiplo exacto de ${numFmt(largo)} mts (${barras} barra${barras === 1 ? '' : 's'}) — no hace falta ajustar`);
    return;
  }
  await guardarCantidadEquivalente(itemId, 'ums', String(nuevoMts), true);
  toast(`✓ Ajustado a ${barras} barra${barras === 1 ? '' : 's'} de ${numFmt(largo)} mts = ${numFmt(nuevoMts)} mts`);
}

// El selector de moneda del encabezado es solo el default para el PRÓXIMO
// precio (ver 9.2) — a propósito, para no pisar en silencio una celda que
// ya se cargó bien en otra moneda (ver el caso real de monedas mezcladas
// del 2026-08-28). Pero si TODAS las celdas de la columna quedaron mal
// cargadas porque no se cambió el selector antes de empezar a tipear (caso
// real reportado por el usuario), corregir precio por precio es tedioso —
// esta función ofrece, como paso explícito confirmado por el usuario (no
// automático), re-etiquetar de una sola vez los precios ya guardados de
// esa columna a la nueva moneda, sin tocar el número cargado. `forzado`
// (desde el botón "🔁 corregir", a diferencia del cambio de <select>) avisa
// si no había nada para corregir — si no, cambiar el selector sin que
// hubiera precios viejos quedaría en silencio, que es lo esperado ahí.
async function cambiarMonedaColumna(proveedorId, nuevaMoneda, forzado = false) {
  COL_MONEDA[proveedorId] = nuevaMoneda;
  const bloqueItemIds = new Set(ITEMS.filter(i => (i.bloque || '') === bloqueActual()).map(i => i.id));
  const aCorregir = PRECIOS.filter(p => p.proveedor_id === proveedorId && bloqueItemIds.has(p.item_id) && p.moneda !== nuevaMoneda);
  if (!aCorregir.length && forzado) toast(`Esta columna ya está toda en ${nuevaMoneda === 'USD' ? 'U$S' : '$'}`);
  if (aCorregir.length) {
    const cambiar = confirm(`Esta columna ya tiene ${aCorregir.length} precio${aCorregir.length === 1 ? '' : 's'} cargado${aCorregir.length === 1 ? '' : 's'} en la otra moneda.\n\n¿Corregirlos a ${nuevaMoneda === 'USD' ? 'U$S' : '$'} (sin tocar el número, solo la moneda)?`);
    if (cambiar) {
      const ids = aCorregir.map(p => p.id);
      for (let i = 0; i < ids.length; i += 100) {
        const { error } = await SB.from('compras_cotizaciones_precios').update({ moneda: nuevaMoneda }).in('id', ids.slice(i, i + 100));
        if (error) { toast(error.message, 'er'); return; }
      }
      const idsSet = new Set(ids);
      PRECIOS = PRECIOS.map(p => idsSet.has(p.id) ? { ...p, moneda: nuevaMoneda } : p);
      toast(`✓ ${ids.length} precio${ids.length === 1 ? '' : 's'} corregido${ids.length === 1 ? '' : 's'} a ${nuevaMoneda === 'USD' ? 'U$S' : '$'}`);
      const itemIdsAfectados = new Set(aCorregir.map(p => p.item_id));
      await Promise.all([...itemIdsAfectados].map(id => aplicarGanadorAutomatico(id)));
    }
  }
  renderTablaComparativa();
  renderResumenProveedores();
}

// Enter/Tab en una celda de precio (comparativa o modal por proveedor) pasan
// a la celda de abajo en la misma columna, en vez de perder el foco o saltar
// de columna — pedido explícito del usuario para cargar una lista larga sin
// tocar el mouse. Mover el foco con .focus() ya dispara el blur (y por lo
// tanto el 'change'/guardarPrecio()) de la celda anterior solo.
function enfocarPrecioAdyacente(input, delta) {
  const selector = input.classList.contains('cot-precio-input')
    ? `.cot-precio-input[data-prov="${CSS.escape(input.dataset.prov)}"]`
    : '.cotprov-precio-input';
  const columna = Array.from(input.closest('table').querySelectorAll(selector));
  const siguiente = columna[columna.indexOf(input) + delta];
  if (siguiente) siguiente.focus(); else input.blur();
}

// Listado simple (no la grilla de proveedores/precios) de los ítems
// apartados por duplicado_aceptado — para cada uno, en qué otra
// solicitud abierta ya está, y un botón para aceptarlo igual acá (caso
// excepcional, pedido explícito del usuario: "que me deje aceptarlo y
// que lo agregue" solo cuando haga falta).
function renderTablaDuplicados(wrap) {
  const lista = ITEMS.filter(esDuplicadoActivo).slice().sort((a, b) => (a.descripcion || '').localeCompare(b.descripcion || '', 'es'));
  const filas = lista.map(it => {
    const otras = (DUPLICADOS.get(claveDuplicado(it)) || []).map(o => escAttr(o.nombre)).join(', ');
    return `<tr>
      <td>${escAttr(it.cod_articulo)}</td>
      <td>${escAttr(it.descripcion || '')}${it.desc_adicional ? `<div style="font-size:11px;color:var(--muted)">${escAttr(it.desc_adicional)}</div>` : ''}</td>
      <td>${escAttr(it.nro_solicitud || '–')}</td>
      <td style="text-align:right;white-space:nowrap">${it.cant_umc != null ? numFmt(it.cant_umc) : '–'} ${escAttr(it.umc || '')}</td>
      <td style="color:var(--yellow)">${otras}</td>
      <td style="white-space:nowrap">
        <button type="button" class="bsm cot-aceptar-duplicado" data-item="${it.id}" title="Excepcional: cotizar/comprar este ítem también acá, a pesar del duplicado">✅ Aceptar de todas formas</button>
        <button type="button" class="bsm cot-quedarme-aca" data-item="${it.id}" title="Acepta este ítem acá Y lo marca 'No comprar' en la otra solicitud — para quedarte con una sola cotización final">🔁 Quedarme con este</button>
      </td>
    </tr>`;
  }).join('');
  wrap.innerHTML = `<table>
    <thead><tr><th>Código</th><th>Descripción</th><th>N° solicitud (Capataz)</th><th>Cantidad</th><th>También cargada en (más vieja)</th><th></th></tr></thead>
    <tbody>${filas || '<tr><td colspan="6" style="text-align:center;padding:18px;color:var(--muted)">Sin artículos apartados por duplicado</td></tr>'}</tbody>
  </table>`;
}

// Totales de referencia por unidad (pedido explícito del usuario,
// 2026-10-30: "quisiera que me agregues un total de metros y KG en
// algún lado para también tener de referencia") — suma, entre los
// ítems visibles en ese momento (mismos filtros de bloque/rubro/
// "ocultar los que no se compran" que la tabla), la cantidad "como la
// pidió Ingeniería" (`cant_ums`/`ums`, ej. metros de un perfil) y la
// cantidad de compra (`cant_umc`/`umc`, ej. kg de ese mismo perfil) por
// separado cuando son unidades distintas — mismo criterio de "no
// convertir a una unidad común" que ya usa el Resumen por proveedor
// (ver 9.2 punto 8), solo que acá es el total de TODO lo visible, no
// por proveedor ganador.
function totalesPorUnidad(lista) {
  const porUnidad = new Map();
  for (const it of lista) {
    if (it.ums && it.umc && it.ums !== it.umc && Number(it.cant_ums) > 0) {
      porUnidad.set(it.ums, (porUnidad.get(it.ums) || 0) + Number(it.cant_ums));
    }
    if (it.cant_umc != null) {
      const u = it.umc || '?';
      porUnidad.set(u, (porUnidad.get(u) || 0) + Number(it.cant_umc));
    }
  }
  return porUnidad;
}

function renderTotalesVisibles(lista) {
  const cont = document.getElementById('cot_totales_visibles');
  if (!cont) return;
  const porUnidad = totalesPorUnidad(lista);
  if (!porUnidad.size) { cont.textContent = ''; return; }
  const chips = [...porUnidad.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([u, c]) => `${numFmt(c)} ${u}`).join(' · ');
  cont.textContent = `Total visible: ${chips}`;
}

// ------------------------------------------------------------
// "💡 Estimar gasto" — pedido explícito del usuario (2026-10-30), tras
// ver el botón de Historial de precios por artículo (ver 9.6/9.7):
// "yo me lo imaginaba como un botón donde automáticamente te traiga
// posibles precios o los mejores precios y quién te lo cotizó, para
// rápidamente tener un panorama general de qué voy a gastar" — no
// quiere ir artículo por artículo, quiere un total de un vistazo para
// TODO el bloque.
//
// Para cada ítem visible (`a_comprar = true`, mismos filtros de bloque/
// rubro de la pantalla) se usa, en este orden:
//   1. El precio YA CARGADO acá para su ganador (el dato más confiable:
//      es la cotización real de esta solicitud).
//   2. Si no tiene, el histórico más reciente de CUALQUIER proveedor que
//      lo haya cotizado antes en otra solicitud (`HISTORIAL_COMPARAR`,
//      ya cargado por `cargarHistorialParaComparar()` al abrir la ficha
//      — mismo dato que ya usa el aviso de variación de 9.7, no una
//      consulta nueva). Se usa el más RECIENTE, no el más barato
//      histórico — con la inflación local, un precio viejo por más bajo
//      que haya sido no sirve de referencia para "qué voy a gastar hoy".
//   3. Si no hay ninguno de los dos, el ítem queda "sin dato" y no suma
//      al total — mismo criterio de "no inventar" de todo el tablero.
// Todo en USD (precio real convertido con el mismo "Tipo de cambio" de
// referencia de arriba de la tabla; el histórico ya viene en USD desde
// `cargarHistorialParaComparar()`, convertido con el dólar oficial del
// día de CADA cotización vieja) — para poder sumar todo en un solo total
// sin mezclar monedas.
// ------------------------------------------------------------
function precioRealUSD(item, tc) {
  if (!item.ganador_proveedor_id) return null;
  const p = PRECIOS.find(pr => pr.item_id === item.id && pr.proveedor_id === item.ganador_proveedor_id);
  if (!p || p.precio_unitario == null) return null;
  if (p.moneda === 'USD') return Number(p.precio_unitario);
  return tc ? Number(p.precio_unitario) / tc : null;
}

function calcularEstimado(lista) {
  const tc = tipoCambioActual();
  const filas = lista.filter(it => it.a_comprar).map(item => {
    const cantidad = Number(item.cant_umc) || 0;
    const real = precioRealUSD(item, tc);
    if (real != null) {
      const provNombre = INVITADOS.find(i => i.proveedor_id === item.ganador_proveedor_id)?.nombre || '(?)';
      return { item, origen: 'real', precioUSD: real, proveedor: provNombre, fecha: null, cantidad };
    }
    const hist = historialParaComparar(item.cod_articulo, null);
    if (hist) return { item, origen: 'historico', precioUSD: hist.precioUSD, proveedor: hist.proveedor_nombre, fecha: hist.fecha, cantidad };
    return { item, origen: 'sin_dato', precioUSD: null, proveedor: null, fecha: null, cantidad };
  });
  const totalUSD = filas.reduce((s, f) => s + (f.precioUSD != null ? f.precioUSD * f.cantidad : 0), 0);
  return {
    filas,
    totalUSD,
    nReal: filas.filter(f => f.origen === 'real').length,
    nHistorico: filas.filter(f => f.origen === 'historico').length,
    nSinDato: filas.filter(f => f.origen === 'sin_dato').length,
  };
}

function abrirModalEstimado() {
  const { filas, totalUSD, nReal, nHistorico, nSinDato } = calcularEstimado(itemsVisibles());
  const set = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
  set('coest_k_total', `U$S ${numFmt(totalUSD, 2)}`);
  set('coest_k_real', String(nReal));
  set('coest_k_hist', String(nHistorico));
  set('coest_k_sin', String(nSinDato));

  const ORIGEN_BADGE = {
    real: '<span class="badge aprobado">✅ Real</span>',
    historico: f => `<span class="badge revisar-cierre" title="Más reciente cotizado por ${escAttr(f.proveedor)} el ${fmt(f.fecha)}, en cualquier otra solicitud">📈 Histórico</span>`,
    sin_dato: '<span class="badge vencido">❌ Sin dato</span>',
  };
  const tb = document.getElementById('coest_items');
  if (tb) {
    tb.innerHTML = filas.length ? filas.map(f => {
      const badge = typeof ORIGEN_BADGE[f.origen] === 'function' ? ORIGEN_BADGE[f.origen](f) : ORIGEN_BADGE[f.origen];
      const subFecha = f.origen === 'historico' ? `<div style="font-size:11px;color:var(--muted)">${escAttr(f.proveedor)} · ${fmt(f.fecha)}</div>` : '';
      return `<tr>
        <td>${escAttr(f.item.cod_articulo)}</td>
        <td>${escAttr(f.item.descripcion || '')}</td>
        <td style="text-align:right;white-space:nowrap">${numFmt(f.cantidad)} ${escAttr(f.item.umc || '')}</td>
        <td>${badge}${subFecha}</td>
        <td style="text-align:right">${f.precioUSD != null ? numFmt(f.precioUSD, 3) : '–'}</td>
        <td style="text-align:right">${f.precioUSD != null ? numFmt(f.precioUSD * f.cantidad, 2) : '–'}</td>
      </tr>`;
    }).join('') : '<tr><td colspan="6" style="text-align:center;padding:18px;color:var(--muted)">Sin ítems para estimar en este bloque</td></tr>';
  }
  om('mCOTESTIMAR');
}

function renderTablaComparativa() {
  const wrap = document.getElementById('cot-tabla-wrap');
  if (!wrap) return;

  // El tab "⚠️ Duplicado" reemplaza toda la vista de bloque normal por
  // el listado de apartados (ver renderTablaDuplicados()) — no aplica
  // invitar proveedores, cargar precios ni resumen/informe para algo que
  // todavía no se decidió comprar acá, así que esas secciones se ocultan
  // mientras este tab esté activo.
  const enDuplicados = bloqueActual() === BLOQUE_DUPLICADOS;
  const seccionInvitados = document.getElementById('cot_seccion_invitados_bulk');
  const seccionResumen = document.getElementById('cot_seccion_resumen');
  const btnAgregarItem = document.getElementById('cot_agregar_item');
  if (seccionInvitados) seccionInvitados.style.display = enDuplicados ? 'none' : '';
  if (seccionResumen) seccionResumen.style.display = enDuplicados ? 'none' : '';
  if (btnAgregarItem) btnAgregarItem.style.display = enDuplicados ? 'none' : '';
  if (enDuplicados) { renderTablaDuplicados(wrap); return; }

  // Reconstruir la tabla entera en cada render pisa el input en el que
  // el usuario esté escribiendo — pasa seguido: tipea un precio, hace
  // click en la celda de abajo para cargar la siguiente, el blur de la
  // primera dispara guardarPrecio() (async) y cuando termina y
  // re-renderiza, el click en la segunda celda ya le había dado foco —
  // sin esto, el usuario tenía que volver a clickear para poder escribir.
  // selectionStart/setSelectionRange no están soportados en type=number,
  // así que solo se preserva foco + valor, no la posición del cursor.
  const activo = document.activeElement;
  let foco = null;
  if (activo && wrap.contains(activo)) {
    if (activo.classList.contains('cot-precio-input')) {
      foco = { clase: 'cot-precio-input', item: activo.dataset.item, prov: activo.dataset.prov, valor: activo.value };
    } else {
      // Cantidad y su equivalencia (ver renderTablaComparativa más abajo)
      // comparten el mismo patrón de "solo necesita item.id" — cualquiera
      // de las dos clases restaura el foco igual.
      const clase = ['cot-cant-input', 'cot-cant-ums-input'].find(c => activo.classList.contains(c));
      if (clase) foco = { clase, item: activo.dataset.item, valor: activo.value };
    }
  }

  const lista = itemsVisibles();
  const invitados = invitadosVisibles();
  const tc = tipoCambioActual();

  renderTotalesVisibles(lista);

  // El selector de moneda del encabezado es solo el default para el
  // PRÓXIMO precio que se cargue en esa columna (ver 9.2) — un mismo
  // proveedor puede terminar con precios en más de una moneda si se
  // cambió el selector a mitad de carga. Se avisa con ⚠️ en vez de
  // ocultarlo, porque la comparativa/resumen ya manejan bien monedas
  // mixtas (no comparan entre sí), pero el usuario necesita verlo para
  // poder corregir la celda que cargó con la moneda equivocada.
  const bloqueItemIds = new Set(ITEMS.filter(i => (i.bloque || '') === bloqueActual()).map(i => i.id));
  const headProv = invitados.map(inv => {
    const monedasProv = new Set(PRECIOS.filter(p => p.proveedor_id === inv.proveedor_id && bloqueItemIds.has(p.item_id) && p.precio_unitario != null).map(p => p.moneda));
    const aviso = monedasProv.size > 1
      ? ` <span title="Esta columna tiene precios cargados en más de una moneda — no se comparan entre sí, revisá las celdas" style="cursor:help">⚠️</span>`
      : '';
    return `<th style="min-width:78px;max-width:92px">
      <div class="cot-prov-header-nombre" data-prov="${inv.proveedor_id}" title="${escAttr(inv.nombre)} — click para cargar todos los precios de este proveedor" style="cursor:pointer;text-decoration:underline;text-decoration-style:dotted;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:92px">${escAttr(inv.nombre)}</div>${aviso}
      <select class="cot-moneda-col" data-prov="${inv.proveedor_id}" style="font-size:11px;margin-top:3px;width:auto">
        <option value="ARS" ${(COL_MONEDA[inv.proveedor_id] || 'ARS') === 'ARS' ? 'selected' : ''}>$</option>
        <option value="USD" ${COL_MONEDA[inv.proveedor_id] === 'USD' ? 'selected' : ''}>U$S</option>
      </select>
      <button type="button" class="bsm cot-moneda-aplicar" data-prov="${inv.proveedor_id}" title="Corregir a esta moneda los precios ya cargados en esta columna que están en la otra" style="padding:1px 5px;font-size:10px;margin-top:2px">🔁 corregir</button>
      <button type="button" class="bsm cot-devolucion-proveedor" data-prov="${inv.proveedor_id}" title="Generar PDF con el precio de este proveedor vs. el mejor conseguido, para pasarle una devolución" style="padding:1px 5px;font-size:10px;margin-top:2px">📄</button>
    </th>`;
  }).join('');

  const filas = lista.map(item => {
    const precioPorProv = new Map(PRECIOS.filter(p => p.item_id === item.id).map(p => [p.proveedor_id, p]));
    const mejor = cheapestForItem(item.id, tc);
    const celdasPrecio = invitados.map(inv => {
      const p = precioPorProv.get(inv.proveedor_id);
      const esMejor = mejor && mejor.proveedorId === inv.proveedor_id;
      // El símbolo de la celda muestra la moneda REALMENTE guardada en
      // ese precio (no el selector de la columna, que puede haber
      // cambiado después) — así una celda cargada en la moneda
      // equivocada se nota a simple vista.
      const simbolo = p && p.precio_unitario != null ? `<span style="font-size:10px;color:var(--muted);margin-right:1px">${SIMBOLO(p.moneda)}</span>` : '';
      // Equivalencia en pesos de una celda en dólares, solo de referencia
      // (ver tipoCambioActual()) — no reemplaza el precio real, es una
      // línea chica abajo para poder comparar de un vistazo.
      const equivalencia = (tc && p && p.precio_unitario != null && p.moneda === 'USD')
        ? `<div style="font-size:10px;color:var(--muted)">≈ ${fmtMonto(Number(p.precio_unitario) * tc, 'ARS')}</div>`
        : '';
      // "Alternativo" — caso real del usuario: un proveedor cotizó una
      // medida/spec distinta a la pedida (ej. otro espesor), pero quiere
      // seguir comparando ese precio contra el resto igual. Marcar no
      // excluye nada de ganador/resumen/informe, solo resalta la celda
      // (ver toggleAlternativoPrecio()) para no perder de vista la
      // diferencia al decidir. Solo tiene sentido si ya hay un precio
      // cargado — no hay nada que marcar todavía si la celda está vacía.
      const esAlternativo = !!(p && p.alternativo);
      const btnAlternativo = (p && p.precio_unitario != null)
        ? `<button type="button" class="bsm cot-toggle-alternativo${esAlternativo ? ' y' : ''}" data-item="${item.id}" data-prov="${inv.proveedor_id}"
            title="${esAlternativo ? `Cotización alternativa${p.nota_alternativo ? ': ' + escAttr(p.nota_alternativo) : ''} — click para quitar la marca` : 'Marcar como cotización alternativa (otra medida/spec) — igual sirve para comparar'}"
            style="padding:1px 4px;font-size:10px;margin-left:3px;vertical-align:middle">🔀</button>`
        : '';
      const notaAlternativo = (esAlternativo && p.nota_alternativo)
        ? `<div style="font-size:10px;color:var(--yellow)">🔀 ${escAttr(p.nota_alternativo)}</div>` : '';
      // Variación vs. historial (ver cargarHistorialParaComparar() más
      // arriba) — en USD, convirtiendo una celda en ARS con el mismo
      // "Tipo de cambio" de hoy que ya usa el resto de la tabla (`tc`,
      // tipoCambioActual()); sin ese campo cargado, una celda en ARS no
      // se puede comparar (no se inventa una conversión). ±0,05% es solo
      // para no resaltar ruido de redondeo del tipo de cambio, no un
      // umbral de "variación relevante" — cualquier variación real se
      // muestra, suba o baje.
      let claseVariacion = '', notaVariacion = '';
      if (p && p.precio_unitario != null) {
        const precioUSD = p.moneda === 'USD' ? Number(p.precio_unitario) : (tc ? Number(p.precio_unitario) / tc : null);
        const comp = historialParaComparar(item.cod_articulo, inv.proveedor_id);
        if (precioUSD != null && comp && comp.precioUSD > 0) {
          const pct = ((precioUSD - comp.precioUSD) / comp.precioUSD) * 100;
          if (Math.abs(pct) > 0.05) {
            claseVariacion = pct > 0 ? 'cot-precio-subio' : 'cot-precio-bajo';
            const otroProv = comp.mismoProveedor ? '' : ', otro proveedor';
            notaVariacion = `<div style="font-size:10px;color:${pct > 0 ? 'var(--orange)' : 'var(--green)'}" title="Antes U$S ${numFmt(comp.precioUSD, 3)} el ${fmt(comp.fecha)}${otroProv}">${pct > 0 ? '▲' : '▼'} ${pct > 0 ? '+' : ''}${numFmt(pct, 1)}% vs ${fmt(comp.fecha)}</div>`;
          }
        }
      }
      return `<td class="${esMejor ? 'cot-precio-min' : ''}" style="white-space:nowrap${esAlternativo ? ';border-left:3px solid var(--yellow)' : ''}">
        ${simbolo}<input type="text" inputmode="decimal" class="cot-precio-input ${claseVariacion}" data-item="${item.id}" data-prov="${inv.proveedor_id}"
          value="${p && p.precio_unitario != null ? p.precio_unitario : ''}" placeholder="—">${btnAlternativo}${equivalencia}${notaAlternativo}${notaVariacion}
      </td>`;
    }).join('');

    const conPrecio = invitados.filter(inv => precioPorProv.has(inv.proveedor_id));
    const opcionesGanador = ['<option value="">–</option>', ...conPrecio.map(inv =>
      `<option value="${inv.proveedor_id}" ${item.ganador_proveedor_id === inv.proveedor_id ? 'selected' : ''}>${escAttr(inv.nombre)}</option>`
    )].join('');
    // Si hay 2+ precios cargados pero no se resaltó ninguno como más
    // barato, es porque están en monedas distintas y todavía no hay un
    // tipo de cambio cargado arriba de la tabla (ver cheapestForItem) —
    // sin este aviso no se nota por qué esta fila en particular no
    // sugirió ganador solo, a diferencia de una columna con monedas
    // mezcladas (que sí tiene su propio ⚠️ en el encabezado). Si SÍ hay
    // tipo de cambio, el ganador se calculó convirtiendo a pesos — se
    // avisa igual (distinto ícono) para que quede claro que es una
    // comparación aproximada, no los precios reales uno contra el otro.
    const avisoFilaMixta = (!mejor && conPrecio.length > 1)
      ? `<div style="font-size:10px;color:var(--muted)" title="Los precios cargados en esta fila están en monedas distintas — cargá un Tipo de cambio arriba de la tabla para poder compararlos">⚠️ monedas mezcladas</div>`
      : (mejor && mejor.convertido
        ? `<div style="font-size:10px;color:var(--muted)" title="Esta fila tiene precios en distintas monedas — se comparó convirtiendo a pesos con el Tipo de cambio cargado arriba, es una referencia, no un precio real">≈ convertido con T.C.</div>`
        : '');

    // Cuando la unidad "como lo pidió Ingeniería" (cant_ums/ums — mts para
    // perfiles, m2 para chapas) es distinta de la unidad de compra
    // (cant_umc/umc — kg) y hay con qué sacar un factor real (cant_ums>0),
    // se muestran las dos cantidades editables — corregir cualquiera de
    // las dos recalcula la otra sola (ver guardarCantidadEquivalente()).
    // Si son la misma unidad (ej. bulonería, las dos en UNI) o no hay
    // cant_ums, se muestra solo la cantidad de compra de siempre.
    const tieneEquivalencia = item.ums && item.umc && item.ums !== item.umc && Number(item.cant_ums) > 0 && item.cant_umc != null;
    // "Ajustar a barra entera" solo tiene sentido para material que se
    // compra en barra por metro lineal (ums === 'MTS' — perfiles, caños,
    // planchuelas, hierro redondo), no para chapas (MT2, se compran por
    // chapa/hoja, otra lógica de redondeo que no se pidió acá).
    const largoGuardado = ARTICULOS_LARGO_BARRA.has(item.cod_articulo) ? ARTICULOS_LARGO_BARRA.get(item.cod_articulo) : '';
    const filaBarra = (tieneEquivalencia && item.ums === 'MTS')
      ? `<div style="margin-top:2px">
          <div style="display:flex;align-items:center;gap:3px;justify-content:flex-end">
            <input type="text" inputmode="decimal" class="cot-largo-barra-input" data-item="${item.id}"
              value="${largoGuardado}"
              placeholder="barra mts" title="Largo comercial de la barra de este artículo" style="width:56px;text-align:right;font-size:11px">
            <button type="button" class="bsm cot-ajustar-barra" data-item="${item.id}"
              title="Redondear la Cantidad hacia arriba al múltiplo de este largo de barra — no se puede comprar media barra" style="padding:1px 5px;font-size:10px">🔧</button>
          </div>
          <div class="cot-barras-preview" data-item="${item.id}" style="font-size:10px;color:var(--muted);text-align:right">${textoBarras(item.cant_ums, largoGuardado)}</div>
        </div>`
      : '';
    const celdaCantidad = tieneEquivalencia
      ? `<div style="display:flex;flex-direction:column;gap:3px;align-items:flex-end">
          <div><input type="text" inputmode="decimal" class="cot-cant-ums-input" data-item="${item.id}"
            value="${item.cant_ums}" style="width:70px;text-align:right;display:inline-block;margin-right:4px">${escAttr(item.ums)}</div>
          <div><input type="text" inputmode="decimal" class="cot-cant-input" data-item="${item.id}"
            value="${item.cant_umc}" style="width:70px;text-align:right;display:inline-block;margin-right:4px">${escAttr(item.umc)}</div>
          ${filaBarra}
        </div>`
      : `<input type="text" inputmode="decimal" class="cot-cant-input" data-item="${item.id}"
          value="${item.cant_umc != null ? item.cant_umc : ''}" style="width:80px;text-align:right;display:inline-block;margin-right:4px">${escAttr(item.umc || '')}`;

    const accionesManual = item.nro_solicitud ? '' : `
      <button type="button" class="bsm cot-editar-manual" data-item="${item.id}" title="Editar este ítem agregado a mano" style="padding:1px 5px;margin-left:2px">✏️</button>
      <button type="button" class="bsm cot-borrar-manual" data-item="${item.id}" title="Quitar este ítem agregado a mano" style="padding:1px 5px;margin-left:2px">🗑️</button>`;
    return `<tr${item.confirmado ? ' style="background:var(--row-hover)"' : ''}>
      <td><input type="checkbox" class="cot-check-row" data-id="${item.id}" style="width:auto"></td>
      <td style="white-space:nowrap;color:var(--muted);font-size:12px">${item.nro_solicitud ? escAttr(formatOTExport(item.nro_solicitud)) : '–'}${accionesManual}</td>
      <td>${escAttr(item.cod_articulo)} <button type="button" class="bsm cot-ver-historial" data-cod="${escAttr(item.cod_articulo)}" data-desc="${escAttr(item.descripcion || '')}" title="Ver historial de precios — todas las veces que se cotizó este artículo antes" style="padding:0 3px;font-size:10px;vertical-align:middle">📈</button></td>
      <td style="white-space:nowrap;color:var(--muted);font-size:12px">${escAttr(formatOTExport(item.n_ot)) || '–'}</td>
      <td>${escAttr(item.descripcion || '')}${item.desc_adicional ? `<div style="font-size:11px;color:var(--muted)">${escAttr(item.desc_adicional)}</div>` : ''}</td>
      <td style="text-align:right;white-space:nowrap">${celdaCantidad}</td>
      <td style="text-align:center"><span class="badge ${item.a_comprar ? 'aprobado' : 'rechazado'} cot-toggle-comprar" data-id="${item.id}" style="cursor:pointer">${item.a_comprar ? 'Sí' : 'No'}</span></td>
      ${celdasPrecio}
      <td>
        <select class="cot-ganador-sel" data-item="${item.id}" ${conPrecio.length ? '' : 'disabled'}>${opcionesGanador}</select>
        ${item.ganador_manual ? `<button type="button" class="bsm cot-reset-ganador" data-item="${item.id}" title="Volver a automático" style="padding:2px 6px;margin-left:4px">🔄</button>` : ''}
        ${avisoFilaMixta}
        ${item.confirmado ? `<div style="font-size:11px;color:var(--green);margin-top:4px">✅ Confirmada <button type="button" class="bsm cot-deshacer-confirmacion" data-item="${item.id}" title="Deshacer esta confirmación — vuelve a la comparativa" style="padding:1px 5px;margin-left:2px">↩️</button></div>` : ''}
      </td>
    </tr>`;
  }).join('');

  wrap.innerHTML = `<table>
    <thead><tr>
      <th><input type="checkbox" id="cot_check_all" style="width:auto"></th>
      <th>N° Sol.</th><th>Código</th><th>OT</th><th>Descripción</th><th>Cantidad</th><th>Comprar</th>
      ${headProv}
      <th>Ganador</th>
    </tr></thead>
    <tbody>${filas || `<tr><td colspan="${7 + invitados.length + 1}" style="text-align:center;padding:18px;color:var(--muted)">Sin ítems para mostrar en este bloque</td></tr>`}</tbody>
  </table>`;

  actualizarBarraBulk();

  if (foco) {
    const selector = foco.clase === 'cot-precio-input'
      ? `.cot-precio-input[data-item="${CSS.escape(foco.item)}"][data-prov="${CSS.escape(foco.prov)}"]`
      : `.${foco.clase}[data-item="${CSS.escape(foco.item)}"]`;
    const nuevo = wrap.querySelector(selector);
    if (nuevo) {
      nuevo.value = foco.valor;
      nuevo.focus();
    }
  }
}

function renderResumenProveedores() {
  const cont = document.getElementById('cot_resumen_proveedores');
  if (!cont) return;
  const invitados = invitadosVisibles();
  if (!invitados.length) { cont.innerHTML = ''; return; }

  const bloque = bloqueActual();
  const tc = tipoCambioActual();
  cont.innerHTML = invitados.map(inv => {
    // Un ítem marcado "No" (ya hay stock, no se compra) puede tener un
    // ganador sugerido/elegido igual — no tiene sentido borrarlo a mano
    // solo para que no ensucie el resumen (queda el ganador guardado por
    // si se vuelve a marcar "Sí" más adelante), así que el resumen suma
    // solo lo que realmente se va a comprar.
    const ganados = ITEMS.filter(it => (it.bloque || '') === bloque && it.a_comprar && it.ganador_proveedor_id === inv.proveedor_id && !esDuplicadoActivo(it));
    const porUnidad = new Map();
    const porMoneda = new Map();
    for (const it of ganados) {
      const umc = it.umc || '?';
      porUnidad.set(umc, (porUnidad.get(umc) || 0) + (Number(it.cant_umc) || 0));
      const precio = PRECIOS.find(p => p.item_id === it.id && p.proveedor_id === inv.proveedor_id);
      if (precio && precio.precio_unitario != null) {
        const monto = Number(precio.precio_unitario) * (Number(it.cant_umc) || 0);
        porMoneda.set(precio.moneda, (porMoneda.get(precio.moneda) || 0) + monto);
      }
    }
    const chipsUnidad = [...porUnidad.entries()].map(([u, c]) => `${numFmt(c)} ${escAttr(u)}`).join(' · ') || '–';
    const chipsMonto = [...porMoneda.entries()].map(([m, v]) => fmtMonto(v, m)).join(' + ') || '–';
    // Si el proveedor terminó con monto en más de una moneda (ver 9.2),
    // el tipo de cambio de referencia permite sumarlas en una sola línea
    // — sin esto, "$X + U$S Y" no dice de un vistazo cuál es el total real.
    const combinado = (tc && porMoneda.size > 1)
      ? `<div style="font-size:13px;margin-top:2px;color:var(--muted)">≈ Total combinado: ${fmtMonto([...porMoneda.entries()].reduce((acc, [m, v]) => acc + (m === 'USD' ? v * tc : v), 0), 'ARS')}</div>`
      : '';
    // "Confirmar compra": cierra la decisión para este proveedor aunque
    // no haya sido el más barato en algún ítem ("a pesar de los
    // precios ya le compré", caso real del usuario) — los ítems
    // confirmados se ocultan de la comparativa (ver itemsVisibles()).
    // Cantidad/Monto arriba siguen sumando TODOS los ganados de este
    // proveedor (confirmados o no), es el total real de lo que se le
    // compra; el botón solo cuenta los que todavía faltan confirmar.
    const sinConfirmar = ganados.filter(it => !it.confirmado).length;
    const accionConfirmar = !ganados.length ? '' : sinConfirmar > 0
      ? `<button type="button" class="bsm g cot-confirmar-compra" data-prov="${inv.proveedor_id}" style="margin-top:8px">✅ Confirmar compra (${sinConfirmar})</button>`
      : `<div style="margin-top:8px;font-size:12px;color:var(--green)">✅ OC Generada</div>`;
    return `<div class="cot-resumen-card">
      <div style="font-weight:600">${escAttr(inv.nombre)}</div>
      <div style="font-size:13px;color:var(--muted);margin-top:4px">${ganados.length} ítem${ganados.length === 1 ? '' : 's'} ganado${ganados.length === 1 ? '' : 's'}</div>
      <div style="font-size:13px;margin-top:6px"><strong>Cantidad:</strong> ${chipsUnidad}</div>
      <div style="font-size:13px;margin-top:2px"><strong>Monto:</strong> ${chipsMonto}</div>${combinado}
      <div style="margin-top:8px">
        <label style="font-size:11px;color:var(--muted);margin-bottom:2px">Condición de pago</label>
        <select class="cot-condicion-pago" data-inv="${inv.id}" style="font-size:12px">
          <option value="">Sin definir</option>
          <option value="Contado F/Factura" ${inv.condicion_pago === 'Contado F/Factura' ? 'selected' : ''}>Contado F/Factura</option>
          <option value="7 días F/F" ${inv.condicion_pago === '7 días F/F' ? 'selected' : ''}>7 días F/F</option>
          <option value="15 días" ${inv.condicion_pago === '15 días' ? 'selected' : ''}>15 días</option>
          <option value="30 días" ${inv.condicion_pago === '30 días' ? 'selected' : ''}>30 días</option>
          <option value="45 días" ${inv.condicion_pago === '45 días' ? 'selected' : ''}>45 días</option>
          <option value="60 días" ${inv.condicion_pago === '60 días' ? 'selected' : ''}>60 días</option>
          <option value="90 días" ${inv.condicion_pago === '90 días' ? 'selected' : ''}>90 días</option>
        </select>
      </div>${accionConfirmar}
    </div>`;
  }).join('');
}

// Caso excepcional: el usuario decide cotizar/comprar este ítem también
// en ESTA solicitud a pesar de que ya se está cotizando en otra abierta
// (ver DUPLICADOS/esDuplicadoActivo) — por ejemplo porque acá hace más
// falta y no puede esperar a que se resuelva la otra. Pedido explícito:
// que sea la excepción, no el default — por eso pide confirmación antes
// de aceptarlo, y queda marcado a mano por artículo, no se resetea solo
// si la otra solicitud se cierra después.
async function aceptarDuplicado(itemId) {
  const item = ITEMS.find(i => i.id === itemId);
  if (!item) return;
  const otras = (DUPLICADOS.get(claveDuplicado(item)) || []).map(o => o.nombre).join(', ') || 'otra solicitud';
  const ok = confirm(`Este artículo ya se está cotizando en: ${otras}.\n\n¿Confirmás que igual querés cotizarlo/comprarlo también en esta solicitud?`);
  if (!ok) return;
  const { error } = await SB.from('compras_cotizaciones_items').update({ duplicado_aceptado: true }).eq('id', itemId);
  if (error) { toast(error.message, 'er'); return; }
  item.duplicado_aceptado = true;
  toast(`✓ "${item.cod_articulo}" agregado a la solicitud`);
  poblarTabsBloque();
  renderInvitados();
  renderTablaComparativa();
  renderResumenProveedores();
}

// Caso real del usuario (2026-09-29): tiene el mismo artículo repartido
// entre esta solicitud y otra(s) más vieja(s), y quiere quedarse con UNA
// sola cotización final — hasta ahora eso significaba aceptar acá
// (aceptarDuplicado()) y DESPUÉS ir a mano a cada otra solicitud a
// buscar ese mismo ítem y marcarlo "No comprar", solicitud por
// solicitud. Este botón hace las dos partes de una: acepta acá (mismo
// efecto que el botón de siempre) y le pone `a_comprar = false` al
// ítem equivalente (mismo cod_articulo + nro_solicitud) en cada una de
// las otras solicitudes donde aparece — no hace falta abrirlas.
async function aceptarYDescartarEnOtras(itemId) {
  const item = ITEMS.find(i => i.id === itemId);
  if (!item) return;
  const otras = DUPLICADOS.get(claveDuplicado(item)) || [];
  const nombres = otras.map(o => o.nombre).join(', ') || 'la otra solicitud';
  const ok = confirm(`Vas a quedarte con este ítem ACÁ y marcarlo "No comprar" en: ${nombres}.\n\n¿Confirmás?`);
  if (!ok) return;

  const { error: e1 } = await SB.from('compras_cotizaciones_items').update({ duplicado_aceptado: true }).eq('id', itemId);
  if (e1) { toast(e1.message, 'er'); return; }
  item.duplicado_aceptado = true;

  let totalDescartados = 0;
  for (const otra of otras) {
    const { data, error } = await SB.from('compras_cotizaciones_items')
      .update({ a_comprar: false })
      .eq('cotizacion_id', otra.id)
      .eq('cod_articulo', item.cod_articulo)
      .eq('nro_solicitud', item.nro_solicitud)
      .select('id');
    if (error) { toast(error.message, 'er'); continue; }
    totalDescartados += (data || []).length;
  }

  toast(`✓ "${item.cod_articulo}" queda acá — marcado "No comprar" en ${totalDescartados} ítem${totalDescartados === 1 ? '' : 's'} de ${nombres}`);
  poblarTabsBloque();
  renderInvitados();
  renderTablaComparativa();
  renderResumenProveedores();
}

// Cierra la decisión de compra a este proveedor: los ítems que ganó en
// este bloque (los que todavía no estaban confirmados) pasan a
// `confirmado = true` y se ocultan de la comparativa. No depende de que
// haya sido el más barato — el usuario puede confirmar a mano aunque el
// resaltado automático hubiera sugerido a otro.
async function confirmarCompraProveedor(proveedorId) {
  const bloque = bloqueActual();
  const pendientes = ITEMS.filter(it => (it.bloque || '') === bloque && it.a_comprar && it.ganador_proveedor_id === proveedorId && !it.confirmado);
  if (!pendientes.length) return;
  const ids = pendientes.map(it => it.id);
  const ahora = new Date().toISOString();
  for (let i = 0; i < ids.length; i += 100) {
    const { error } = await SB.from('compras_cotizaciones_items').update({ confirmado: true, confirmado_en: ahora }).in('id', ids.slice(i, i + 100));
    if (error) { toast(error.message, 'er'); return; }
  }
  ITEMS.forEach(it => { if (ids.includes(it.id)) { it.confirmado = true; it.confirmado_en = ahora; } });
  toast(`✓ OC Generada (${ids.length} ítem${ids.length === 1 ? '' : 's'})`);
  renderTablaComparativa();
  renderResumenProveedores();
  await verificarCierreAutomatico();
}

// Deshacer una confirmación puntual — caso real: el proveedor ganador
// resultó no tener stock de ese ítem después de todo, y hace falta volver
// a la comparativa para ver quién más lo había cotizado. El ganador y los
// precios cargados quedan tal cual estaban (no se borra nada, solo vuelve
// a quedar "pendiente"), así que si el mismo proveedor sigue siendo la
// mejor opción no hay que volver a elegirlo. Si la solicitud ya se había
// cerrado sola (ver verificarCierreAutomatico), se reabre para que no
// quede un ítem pendiente en una solicitud marcada CERRADA.
async function deshacerConfirmacion(itemId) {
  const item = ITEMS.find(i => i.id === itemId);
  if (!item) return;
  const { error } = await SB.from('compras_cotizaciones_items').update({ confirmado: false, confirmado_en: null }).eq('id', itemId);
  if (error) { toast(error.message, 'er'); return; }
  item.confirmado = false;
  item.confirmado_en = null;
  toast('✓ Confirmación deshecha — el ítem volvió a la comparativa');
  renderTablaComparativa();
  renderResumenProveedores();
  if (COT_ACTUAL && COT_ACTUAL.estado === 'CERRADA') {
    const { error: e2 } = await SB.from('compras_cotizaciones').update({ estado: 'ABIERTA' }).eq('id', COT_ACTUAL.id);
    if (!e2) {
      COT_ACTUAL.estado = 'ABIERTA';
      const c = COTIZACIONES.find(x => x.id === COT_ACTUAL.id);
      if (c) c.estado = 'ABIERTA';
      renderHeaderDetalle();
      toast('La solicitud se reabrió — quedó un ítem sin confirmar');
    }
  }
}

// Cuando no queda ningún ítem "a comprar" sin confirmar (en NINGÚN
// bloque de la solicitud), se cierra sola — sigue pudiéndose reabrir a
// mano con el botón de siempre si hace falta corregir algo. Los ítems
// apartados en el tab "⚠️ Duplicado" (ver esDuplicadoActivo) no cuentan
// acá — no forman parte de ningún bloque real, así que no tiene sentido
// que una solicitud quede colgada eternamente esperando que se resuelvan
// duplicados que ni siquiera se están cotizando en esta solicitud (bug
// real reportado por el usuario, 2026-09-24: una solicitud con todo
// confirmado en "General" no cerraba sola porque tenía 26 ítems
// apartados por duplicado, sin relación con lo que ya se compró acá).
async function verificarCierreAutomatico() {
  if (!COT_ACTUAL || COT_ACTUAL.estado === 'CERRADA') return;
  const aComprar = ITEMS.filter(it => it.a_comprar && !esDuplicadoActivo(it));
  if (!aComprar.length || aComprar.some(it => !it.confirmado)) return;

  const { error } = await SB.from('compras_cotizaciones').update({ estado: 'CERRADA' }).eq('id', COT_ACTUAL.id);
  if (error) { toast(error.message, 'er'); return; }
  COT_ACTUAL.estado = 'CERRADA';
  const c = COTIZACIONES.find(x => x.id === COT_ACTUAL.id);
  if (c) c.estado = 'CERRADA';
  renderHeaderDetalle();
  toast('✓ Todos los ítems quedaron confirmados — la solicitud se cerró sola');
}

// ------------------------------------------------------------
// Modal "cargar precios de un proveedor" — carga enfocada, un
// proveedor a la vez con todos sus ítems en una lista fija (sin el
// vaivén de columnas de la comparativa) y un total en vivo, para poder
// chequear que se está transcribiendo bien la cotización que mandó
// ese proveedor contra el total que figura en su presupuesto. Al
// cerrar, se vuelve a la comparativa de siempre para comparar entre
// todos.
// ------------------------------------------------------------
function abrirModalProveedor(proveedorId) {
  const inv = invitadosVisibles().find(i => i.proveedor_id === proveedorId);
  if (!inv) return;
  PROV_MODAL_ID = proveedorId;
  const titulo = document.getElementById('mCOTPROV_t');
  if (titulo) titulo.textContent = `Cargar precios — ${inv.nombre}`;
  const sel = document.getElementById('cotprov_moneda');
  if (sel) sel.value = COL_MONEDA[proveedorId] || 'ARS';
  renderModalProveedorItems();
  om('mCOTPROV');
}

function renderModalProveedorItems() {
  const tbody = document.getElementById('cotprov_items');
  if (!tbody || !PROV_MODAL_ID) return;
  const lista = itemsVisibles();
  tbody.innerHTML = lista.length ? lista.map(item => {
    const p = PRECIOS.find(pr => pr.item_id === item.id && pr.proveedor_id === PROV_MODAL_ID);
    // Mismo botón "alternativo" que la comparativa (ver
    // toggleAlternativoPrecio()) — se agregó acá primero porque este
    // modal (carga enfocada por proveedor) es donde el usuario detectó
    // el caso real: una cotización en otra medida/spec que igual quiere
    // comparar contra el resto.
    const esAlternativo = !!(p && p.alternativo);
    const btnAlternativo = (p && p.precio_unitario != null)
      ? `<button type="button" class="bsm cotprov-toggle-alternativo${esAlternativo ? ' y' : ''}" data-item="${item.id}"
          title="${esAlternativo ? `Cotización alternativa${p.nota_alternativo ? ': ' + escAttr(p.nota_alternativo) : ''} — click para quitar la marca` : 'Marcar como cotización alternativa (otra medida/spec) — igual sirve para comparar'}"
          style="padding:1px 4px;font-size:10px;margin-left:3px;vertical-align:middle">🔀</button>`
      : '';
    // Mismo aviso de variación vs. historial que la comparativa (ver
    // cargarHistorialParaComparar() más arriba) — acá el proveedor es
    // siempre PROV_MODAL_ID (una sola columna), así que la comparación es
    // directamente contra la última vez que ESE proveedor cotizó este
    // artículo (o, si nunca lo hizo, contra cualquier otro).
    let claseVariacion = '', notaVariacion = '';
    if (p && p.precio_unitario != null) {
      const tc = tipoCambioActual();
      const precioUSD = p.moneda === 'USD' ? Number(p.precio_unitario) : (tc ? Number(p.precio_unitario) / tc : null);
      const comp = historialParaComparar(item.cod_articulo, PROV_MODAL_ID);
      if (precioUSD != null && comp && comp.precioUSD > 0) {
        const pct = ((precioUSD - comp.precioUSD) / comp.precioUSD) * 100;
        if (Math.abs(pct) > 0.05) {
          claseVariacion = pct > 0 ? 'cot-precio-subio' : 'cot-precio-bajo';
          const otroProv = comp.mismoProveedor ? '' : ', otro proveedor';
          notaVariacion = `<div style="font-size:10px;color:${pct > 0 ? 'var(--orange)' : 'var(--green)'}" title="Antes U$S ${numFmt(comp.precioUSD, 3)} el ${fmt(comp.fecha)}${otroProv}">${pct > 0 ? '▲' : '▼'} ${pct > 0 ? '+' : ''}${numFmt(pct, 1)}% vs ${fmt(comp.fecha)}</div>`;
        }
      }
    }
    return `<tr${esAlternativo ? ' style="background:rgba(245,158,11,.06)"' : ''}>
      <td>${escAttr(item.cod_articulo)} <button type="button" class="bsm cot-ver-historial" data-cod="${escAttr(item.cod_articulo)}" data-desc="${escAttr(item.descripcion || '')}" title="Ver historial de precios — todas las veces que se cotizó este artículo antes" style="padding:0 3px;font-size:10px;vertical-align:middle">📈</button></td>
      <td>${escAttr(item.descripcion || '')}${item.desc_adicional ? `<div style="font-size:11px;color:var(--muted)">${escAttr(item.desc_adicional)}</div>` : ''}</td>
      <td style="text-align:right;white-space:nowrap">${item.cant_umc != null ? numFmt(item.cant_umc) : '–'} ${escAttr(item.umc || '')}</td>
      <td style="white-space:nowrap">
        <input type="text" inputmode="decimal" class="cotprov-precio-input ${claseVariacion}" data-item="${item.id}"
          value="${p && p.precio_unitario != null ? p.precio_unitario : ''}" placeholder="—" style="width:90px;text-align:right">${btnAlternativo}
        ${esAlternativo && p.nota_alternativo ? `<div style="font-size:10px;color:var(--yellow)">🔀 ${escAttr(p.nota_alternativo)}</div>` : ''}${notaVariacion}
      </td>
      <td class="cotprov-subtotal" data-item="${item.id}" style="text-align:right">–</td>
    </tr>`;
  }).join('') : '<tr><td colspan="5" style="text-align:center;padding:18px;color:var(--muted)">Sin ítems para mostrar en este bloque</td></tr>';
  recalcularTotalModalProveedor();
}

// Se recalcula al tipear (evento 'input', sin esperar el guardado) para
// que el total sirva de chequeo en vivo contra el presupuesto del
// proveedor mientras se va cargando — el guardado real en Supabase pasa
// aparte, en el evento 'change' (blur), igual que en la comparativa.
function recalcularTotalModalProveedor() {
  const moneda = document.getElementById('cotprov_moneda')?.value || 'ARS';
  let total = 0;
  document.querySelectorAll('#cotprov_items .cotprov-precio-input').forEach(input => {
    const item = ITEMS.find(i => i.id === input.dataset.item);
    const precio = parseFloat(input.value.replace(',', '.'));
    const celda = document.querySelector(`#cotprov_items .cotprov-subtotal[data-item="${CSS.escape(input.dataset.item)}"]`);
    if (item && isFinite(precio)) {
      const subtotal = precio * (Number(item.cant_umc) || 0);
      total += subtotal;
      if (celda) celda.textContent = fmtMonto(subtotal, moneda);
    } else if (celda) {
      celda.textContent = '–';
    }
  });
  const totalEl = document.getElementById('cotprov_total_val');
  if (totalEl) totalEl.textContent = fmtMonto(total, moneda);
}

// ------------------------------------------------------------
// Delegación de eventos de la vista detalle — la tabla comparativa
// se reconstruye entera en cada render (cambia la cantidad de
// columnas según los proveedores invitados), así que los listeners
// se enganchan una sola vez sobre el contenedor estable, no sobre
// filas/celdas que se van a reemplazar.
// ------------------------------------------------------------
function initDelegacionDetalle() {
  const cont = document.getElementById('cot-vista-detalle');
  if (!cont) return;
  let modoArrastre = null; // null | 'tildar' | 'destildar' — tocar y arrastrar para tildar varias filas seguidas

  cont.addEventListener('mousedown', e => {
    const check = e.target.closest('.cot-check-row');
    if (!check) return;
    modoArrastre = check.checked ? 'destildar' : 'tildar';
    check.checked = modoArrastre === 'tildar';
    actualizarBarraBulk();
    document.body.style.userSelect = 'none';
  });
  cont.addEventListener('mouseover', e => {
    if (!modoArrastre) return;
    const check = e.target.closest('tr')?.querySelector('.cot-check-row');
    if (!check) return;
    check.checked = modoArrastre === 'tildar';
    actualizarBarraBulk();
  });
  document.addEventListener('mouseup', () => { modoArrastre = null; document.body.style.userSelect = ''; });

  cont.addEventListener('click', e => {
    if (e.target.closest('.cot-check-row')) { e.preventDefault(); return; }

    const toggle = e.target.closest('.cot-toggle-comprar');
    if (toggle) { toggleComprarFila(toggle.dataset.id); return; }

    const resetBtn = e.target.closest('.cot-reset-ganador');
    if (resetBtn) { resetGanadorAuto(resetBtn.dataset.item); return; }

    const deshacerBtn = e.target.closest('.cot-deshacer-confirmacion');
    if (deshacerBtn) { deshacerConfirmacion(deshacerBtn.dataset.item); return; }

    const quitar = e.target.closest('.cot-quitar-invitado');
    if (quitar) { quitarInvitado(quitar.dataset.id, quitar.dataset.prov); return; }

    const headerProv = e.target.closest('.cot-prov-header-nombre');
    if (headerProv) { abrirModalProveedor(headerProv.dataset.prov); return; }

    const monedaAplicar = e.target.closest('.cot-moneda-aplicar');
    if (monedaAplicar) {
      const sel = monedaAplicar.closest('th')?.querySelector('.cot-moneda-col');
      if (sel) cambiarMonedaColumna(monedaAplicar.dataset.prov, sel.value, true);
      return;
    }

    const devolucionBtn = e.target.closest('.cot-devolucion-proveedor');
    if (devolucionBtn) { abrirModalDevolucion(devolucionBtn.dataset.prov); return; }

    const historialBtn = e.target.closest('.cot-ver-historial');
    if (historialBtn) { abrirHistorialModal(historialBtn.dataset.cod, historialBtn.dataset.desc); return; }

    const confirmarBtn = e.target.closest('.cot-confirmar-compra');
    if (confirmarBtn) { confirmarCompraProveedor(confirmarBtn.dataset.prov); return; }

    const aceptarDupBtn = e.target.closest('.cot-aceptar-duplicado');
    if (aceptarDupBtn) { aceptarDuplicado(aceptarDupBtn.dataset.item); return; }

    const quedarmeBtn = e.target.closest('.cot-quedarme-aca');
    if (quedarmeBtn) { aceptarYDescartarEnOtras(quedarmeBtn.dataset.item); return; }

    const ajustarBarraBtn = e.target.closest('.cot-ajustar-barra');
    if (ajustarBarraBtn) {
      const input = ajustarBarraBtn.parentElement?.querySelector('.cot-largo-barra-input');
      ajustarABarraEntera(ajustarBarraBtn.dataset.item, input?.value);
      return;
    }

    const editarManualBtn = e.target.closest('.cot-editar-manual');
    if (editarManualBtn) { abrirModalEditarItem(editarManualBtn.dataset.item); return; }

    const borrarManualBtn = e.target.closest('.cot-borrar-manual');
    if (borrarManualBtn) { borrarItemManual(borrarManualBtn.dataset.item); return; }

    const altBtn = e.target.closest('.cot-toggle-alternativo');
    if (altBtn) { toggleAlternativoPrecio(altBtn.dataset.item, altBtn.dataset.prov); return; }

    const tabBloque = e.target.closest('.cot-bloque-tab');
    if (tabBloque) {
      BLOQUE_TAB = tabBloque.dataset.bloque;
      poblarTabsBloque();
      renderInvitados();
      renderTablaComparativa();
      renderResumenProveedores();
      ['cot_invitados_chips', 'cot-tabla-wrap', 'cot_resumen_proveedores'].forEach(id => {
        animateContent(document.getElementById(id), { distance: 6, duration: 210 });
      });
      [...cont.querySelectorAll('.cot-bloque-tab')].find(tab => tab.dataset.bloque === BLOQUE_TAB)?.focus({ preventScroll: true });
      return;
    }
  });

  cont.addEventListener('keydown', e => {
    if (!e.target.classList.contains('cot-precio-input')) return;
    if (e.key !== 'Enter' && e.key !== 'Tab') return;
    e.preventDefault();
    enfocarPrecioAdyacente(e.target, e.shiftKey ? -1 : 1);
  });

  cont.addEventListener('input', e => {
    if (!e.target.classList.contains('cot-largo-barra-input')) return;
    const it = ITEMS.find(i => i.id === e.target.dataset.item);
    if (!it) return;
    const preview = cont.querySelector(`.cot-barras-preview[data-item="${CSS.escape(e.target.dataset.item)}"]`);
    if (preview) preview.textContent = textoBarras(it.cant_ums, e.target.value);
  });

  cont.addEventListener('change', e => {
    if (e.target.classList.contains('cot-precio-input')) {
      guardarPrecio(e.target.dataset.item, e.target.dataset.prov, e.target.value);
    } else if (e.target.classList.contains('cot-cant-input')) {
      guardarCantidadEquivalente(e.target.dataset.item, 'umc', e.target.value);
    } else if (e.target.classList.contains('cot-cant-ums-input')) {
      guardarCantidadEquivalente(e.target.dataset.item, 'ums', e.target.value);
    } else if (e.target.classList.contains('cot-largo-barra-input')) {
      const it = ITEMS.find(i => i.id === e.target.dataset.item);
      if (it) guardarLargoBarra(it.cod_articulo, e.target.value);
    } else if (e.target.classList.contains('cot-ganador-sel')) {
      setGanador(e.target.dataset.item, e.target.value);
    } else if (e.target.classList.contains('cot-moneda-col')) {
      cambiarMonedaColumna(e.target.dataset.prov, e.target.value);
    } else if (e.target.classList.contains('cot-condicion-pago')) {
      guardarCondicionPago(e.target.dataset.inv, e.target.value);
    } else if (e.target.id === 'cot_check_all') {
      document.querySelectorAll('.cot-check-row').forEach(c => { c.checked = e.target.checked; });
      actualizarBarraBulk();
    }
  });
}

function initModalProveedor() {
  document.getElementById('cotprov_items')?.addEventListener('input', e => {
    if (e.target.classList.contains('cotprov-precio-input')) recalcularTotalModalProveedor();
  });
  document.getElementById('cotprov_items')?.addEventListener('change', e => {
    if (e.target.classList.contains('cotprov-precio-input')) guardarPrecio(e.target.dataset.item, PROV_MODAL_ID, e.target.value);
  });
  document.getElementById('cotprov_items')?.addEventListener('keydown', e => {
    if (!e.target.classList.contains('cotprov-precio-input')) return;
    if (e.key !== 'Enter' && e.key !== 'Tab') return;
    e.preventDefault();
    enfocarPrecioAdyacente(e.target, e.shiftKey ? -1 : 1);
  });
  document.getElementById('cotprov_items')?.addEventListener('click', e => {
    const historialBtn = e.target.closest('.cot-ver-historial');
    if (historialBtn) { abrirHistorialModal(historialBtn.dataset.cod, historialBtn.dataset.desc); return; }
    const altBtn = e.target.closest('.cotprov-toggle-alternativo');
    if (altBtn && PROV_MODAL_ID) toggleAlternativoPrecio(altBtn.dataset.item, PROV_MODAL_ID);
  });
  document.getElementById('cotprov_moneda')?.addEventListener('change', async e => {
    if (PROV_MODAL_ID) await cambiarMonedaColumna(PROV_MODAL_ID, e.target.value);
    renderModalProveedorItems();
  });
  document.getElementById('cotprov_moneda_aplicar')?.addEventListener('click', async () => {
    const sel = document.getElementById('cotprov_moneda');
    if (PROV_MODAL_ID && sel) await cambiarMonedaColumna(PROV_MODAL_ID, sel.value, true);
    renderModalProveedorItems();
  });
  document.getElementById('cotprov_devolucion')?.addEventListener('click', () => {
    if (PROV_MODAL_ID) abrirModalDevolucion(PROV_MODAL_ID);
  });
  document.getElementById('cotprov_exportar_pendientes')?.addEventListener('click', () => {
    if (PROV_MODAL_ID) exportarPendientesProveedor(PROV_MODAL_ID);
  });
}

// ============================================================
// Vista "Pendientes (todas las solicitudes)" — pedido explícito del
// usuario, 2026-09-28: "tengo varias solicitudes donde me piden metal
// desplegado" y a nadie se lo terminaban cotizando por estar repartido
// en varias fichas separadas. Junta TODOS los ítems a_comprar=true/
// confirmado=false de TODAS las solicitudes ABIERTAS, agrupados por
// cod_articulo, para invitar proveedores/cargar precios/elegir ganador
// UNA sola vez por artículo — cada acción acá escribe directo sobre las
// mismas filas de compras_cotizaciones_items/_proveedores/_precios que
// usa la ficha individual, así que se refleja sola en cada solicitud
// (pedido explícito: "que si modifico algo... me modifique las
// solicitudes individuales" — no hay tabla ni estado paralelo, es la
// misma data mirada agrupada).
// ============================================================

// Carga (o recarga) todo lo pendiente. Se llama cada vez que se entra a
// la vista — a diferencia de la lista de solicitudes, acá conviene
// siempre traer datos frescos (mismo criterio que el módulo OT).
async function cargarPendientesGlobal() {
  const { data: cots, error: e1 } = await SB.from('compras_cotizaciones').select('id,nombre,created_at').eq('estado', 'ABIERTA');
  if (e1) { toast(e1.message, 'er'); return; }
  PEND_COTS = new Map((cots || []).map(c => [c.id, c]));
  const ids = [...PEND_COTS.keys()];
  if (!ids.length) { PEND_ITEMS = []; PEND_PRECIOS = []; PEND_INVITADOS = []; PEND_GRUPOS = []; return; }

  const { data: itemsRaw, error: e2 } = await fetchAll(() =>
    SB.from('compras_cotizaciones_items').select('*').in('cotizacion_id', ids).eq('a_comprar', true).eq('confirmado', false)
  );
  if (e2) { toast(e2.message, 'er'); return; }

  // Mismo criterio que buscarDuplicadosEntreSolicitudes() (ver 9.2): si el
  // mismo nro_solicitud de Capataz aparece en más de una solicitud
  // abierta, cuenta una sola vez — la de la solicitud más vieja — salvo
  // que ya se haya aceptado explícitamente (duplicado_aceptado).
  const masVieja = new Map(); // nro_solicitud -> cotizacion_id de la más vieja
  for (const it of itemsRaw || []) {
    if (!it.nro_solicitud) continue;
    const cot = PEND_COTS.get(it.cotizacion_id);
    if (!cot) continue;
    const actual = masVieja.get(it.nro_solicitud);
    if (!actual || new Date(cot.created_at) < new Date(PEND_COTS.get(actual).created_at)) masVieja.set(it.nro_solicitud, it.cotizacion_id);
  }
  PEND_ITEMS = (itemsRaw || []).filter(it => it.duplicado_aceptado || !it.nro_solicitud || masVieja.get(it.nro_solicitud) === it.cotizacion_id);

  // El pool de ítems pendientes junta TODAS las solicitudes abiertas, así
  // que puede ser bastante más grande que el de una sola ficha — se
  // trae en tandas de 150 ids para no repetir el problema de URL
  // demasiado larga ya conocido con `.in()` (ver sección 11, mismo
  // criterio que la eliminación por lotes de OC/Proveedores).
  const itemIds = PEND_ITEMS.map(i => i.id);
  PEND_PRECIOS = [];
  for (let i = 0; i < itemIds.length; i += 150) {
    const { data, error } = await fetchAll(() => SB.from('compras_cotizaciones_precios').select('*').in('item_id', itemIds.slice(i, i + 150)));
    if (error) { toast(error.message, 'er'); return; }
    PEND_PRECIOS.push(...(data || []));
  }
  const { data: invRaw, error: e4 } = await fetchAll(() => SB.from('compras_cotizaciones_proveedores').select('id,cotizacion_id,proveedor_id,bloque').in('cotizacion_id', ids));
  if (e4) { toast(e4.message, 'er'); return; }

  // Un proveedor cuenta como "invitado a esta sesión" si ya está invitado
  // a AL MENOS uno de los pares (solicitud, bloque) que tienen algo
  // pendiente — invitarlo desde acá escribe esos mismos pares (ver
  // invitarProveedorGlobal()), así que abrir después esa solicitud
  // puntual ya lo va a mostrar como columna ahí también.
  const paresConPendiente = new Set(PEND_ITEMS.map(it => `${it.cotizacion_id}|${it.bloque || ''}`));
  const provMap = new Map(PROVEEDORES.map(p => [p.id, p.nombre]));
  const vistos = new Set();
  PEND_INVITADOS = [];
  for (const inv of invRaw || []) {
    if (!paresConPendiente.has(`${inv.cotizacion_id}|${inv.bloque || ''}`)) continue;
    if (vistos.has(inv.proveedor_id)) continue;
    vistos.add(inv.proveedor_id);
    PEND_INVITADOS.push({ proveedor_id: inv.proveedor_id, nombre: provMap.get(inv.proveedor_id) || '(?)' });
  }
  PEND_INVITADOS.forEach(inv => {
    if (!(inv.proveedor_id in PEND_COL_MONEDA)) {
      const conMoneda = PEND_PRECIOS.find(p => p.proveedor_id === inv.proveedor_id);
      PEND_COL_MONEDA[inv.proveedor_id] = conMoneda?.moneda || 'ARS';
    }
  });

  agruparPendientesPorArticulo();
}

function agruparPendientesPorArticulo() {
  const grupos = new Map();
  for (const it of PEND_ITEMS) {
    let g = grupos.get(it.cod_articulo);
    if (!g) {
      g = { cod_articulo: it.cod_articulo, descripcion: it.descripcion, desc_adicional: it.desc_adicional,
            ums: it.ums, umc: it.umc, cant_ums: 0, cant_umc: 0, itemIds: [], origenes: [] };
      grupos.set(it.cod_articulo, g);
    }
    g.cant_ums += Number(it.cant_ums) || 0;
    g.cant_umc += Number(it.cant_umc) || 0;
    g.itemIds.push(it.id);
    const cot = PEND_COTS.get(it.cotizacion_id);
    g.origenes.push({
      cotizacion_id: it.cotizacion_id, nombre: cot?.nombre || '(?)', bloque: it.bloque || '',
      cant_ums: it.cant_ums, cant_umc: it.cant_umc, itemId: it.id,
      ganador_proveedor_id: it.ganador_proveedor_id, nro_solicitud: it.nro_solicitud, n_ot: it.n_ot,
    });
  }
  PEND_GRUPOS = [...grupos.values()].sort((a, b) => (a.descripcion || '').localeCompare(b.descripcion || '', 'es'));
}

// El ganador de un grupo solo tiene sentido si TODOS los orígenes están
// de acuerdo — si algunos ítems ya tenían un ganador elegido a mano desde
// antes de existir esta vista (en su propia solicitud) y otros no (o
// distinto), se marca "mixto" en vez de inventar cuál vale.
function grupoGanadorInfo(g) {
  const valores = new Set(g.origenes.map(o => o.ganador_proveedor_id || null));
  return valores.size === 1 ? { valor: [...valores][0], mixto: false } : { valor: null, mixto: true };
}

function cheapestForGrupo(g) {
  const porProveedor = new Map();
  for (const p of PEND_PRECIOS) if (g.itemIds.includes(p.item_id) && p.precio_unitario != null) porProveedor.set(p.proveedor_id, p);
  const lista = [...porProveedor.values()];
  if (!lista.length) return null;
  if (new Set(lista.map(p => p.moneda)).size > 1) return null;
  let mejor = lista[0];
  for (const p of lista) if (Number(p.precio_unitario) < Number(mejor.precio_unitario)) mejor = p;
  return { proveedorId: mejor.proveedor_id, precio: Number(mejor.precio_unitario), moneda: mejor.moneda };
}

// Solo sugiere mientras NINGÚN origen del grupo tenga ganador
// todavía (ni elegido acá, ni de antes en su propia solicitud) — una vez
// que hay uno, no se pisa solo; hay que cambiarlo a mano desde el
// <select> del grupo.
async function aplicarGanadorAutomaticoGrupo(g) {
  if (g.origenes.some(o => o.ganador_proveedor_id)) return;
  const mejor = cheapestForGrupo(g);
  if (!mejor) return;
  await setGanadorGrupo(g, mejor.proveedorId);
}

async function setGanadorGrupo(g, proveedorId) {
  const valor = proveedorId || null;
  for (let i = 0; i < g.itemIds.length; i += 100) {
    const { error } = await SB.from('compras_cotizaciones_items').update({ ganador_proveedor_id: valor, ganador_manual: true }).in('id', g.itemIds.slice(i, i + 100));
    if (error) { toast(error.message, 'er'); return; }
  }
  g.origenes.forEach(o => { o.ganador_proveedor_id = valor; });
  renderTablaPendientes();
  renderResumenPendientes();
}

async function guardarPrecioPendiente(codArticulo, proveedorId, valorStr) {
  const g = PEND_GRUPOS.find(x => x.cod_articulo === codArticulo);
  if (!g) return;
  const v = (valorStr || '').trim();
  if (v === '') {
    for (let i = 0; i < g.itemIds.length; i += 100) {
      const { error } = await SB.from('compras_cotizaciones_precios').delete().eq('proveedor_id', proveedorId).in('item_id', g.itemIds.slice(i, i + 100));
      if (error) { toast(error.message, 'er'); return; }
    }
    PEND_PRECIOS = PEND_PRECIOS.filter(p => !(p.proveedor_id === proveedorId && g.itemIds.includes(p.item_id)));
  } else {
    const precio = Number(v.replace(',', '.'));
    if (!isFinite(precio)) { toast('Precio inválido', 'er'); renderTablaPendientes(); return; }
    const moneda = PEND_COL_MONEDA[proveedorId] || 'ARS';
    const rows = g.itemIds.map(id => ({ item_id: id, proveedor_id: proveedorId, precio_unitario: precio, moneda }));
    const { data, error } = await SB.from('compras_cotizaciones_precios').upsert(rows, { onConflict: 'item_id,proveedor_id' }).select();
    if (error) { toast(error.message, 'er'); return; }
    PEND_PRECIOS = [...PEND_PRECIOS.filter(p => !(p.proveedor_id === proveedorId && g.itemIds.includes(p.item_id))), ...(data || [])];
  }
  await aplicarGanadorAutomaticoGrupo(g);
  renderTablaPendientes();
  renderResumenPendientes();
}

async function cambiarMonedaColumnaPendiente(proveedorId, nuevaMoneda, forzado = false) {
  PEND_COL_MONEDA[proveedorId] = nuevaMoneda;
  const itemIdsPendientes = new Set(PEND_ITEMS.map(i => i.id));
  const aCorregir = PEND_PRECIOS.filter(p => p.proveedor_id === proveedorId && itemIdsPendientes.has(p.item_id) && p.moneda !== nuevaMoneda);
  if (!aCorregir.length && forzado) toast(`Esta columna ya está toda en ${nuevaMoneda === 'USD' ? 'U$S' : '$'}`);
  if (aCorregir.length) {
    const cambiar = confirm(`Esta columna ya tiene ${aCorregir.length} precio${aCorregir.length === 1 ? '' : 's'} cargado${aCorregir.length === 1 ? '' : 's'} en la otra moneda.\n\n¿Corregirlos a ${nuevaMoneda === 'USD' ? 'U$S' : '$'} (sin tocar el número, solo la moneda)?`);
    if (cambiar) {
      const ids = aCorregir.map(p => p.id);
      for (let i = 0; i < ids.length; i += 100) {
        const { error } = await SB.from('compras_cotizaciones_precios').update({ moneda: nuevaMoneda }).in('id', ids.slice(i, i + 100));
        if (error) { toast(error.message, 'er'); return; }
      }
      const idsSet = new Set(ids);
      PEND_PRECIOS = PEND_PRECIOS.map(p => idsSet.has(p.id) ? { ...p, moneda: nuevaMoneda } : p);
      toast(`✓ ${ids.length} precio${ids.length === 1 ? '' : 's'} corregido${ids.length === 1 ? '' : 's'} a ${nuevaMoneda === 'USD' ? 'U$S' : '$'}`);
      const codsAfectados = new Set(PEND_GRUPOS.filter(g => g.itemIds.some(id => aCorregir.some(p => p.item_id === id))).map(g => g.cod_articulo));
      for (const cod of codsAfectados) await aplicarGanadorAutomaticoGrupo(PEND_GRUPOS.find(g => g.cod_articulo === cod));
    }
  }
  renderTablaPendientes();
  renderResumenPendientes();
}

function sugerenciasProveedoresParaInvitarGlobal(q) {
  const yaInvitados = new Set(PEND_INVITADOS.map(i => i.proveedor_id));
  return obtenerCandidatosParaInvitar()
    .filter(p => !(p.id && yaInvitados.has(p.id)) && p.nombre.toUpperCase().includes(q))
    .slice(0, 12);
}

function filtrarSugerenciasInvitarGlobal() {
  const input = document.getElementById('cotp_prov_buscar');
  const box = document.getElementById('cotp_prov_sug');
  if (!input || !box) return;
  const q = input.value.trim().toUpperCase();
  if (!q) { box.style.display = 'none'; box.innerHTML = ''; return; }
  const coincidencias = sugerenciasProveedoresParaInvitarGlobal(q);
  if (!coincidencias.length) { box.style.display = 'none'; box.innerHTML = ''; return; }
  box.innerHTML = coincidencias.map(p => `<div class="ac-item" data-id="${p.id || ''}" data-nombre="${escAttr(p.nombre)}" data-cod="${escAttr(p.cod_tango || '')}">
    ${escAttr(p.nombre)}${p.virtual ? ' <span style="color:var(--muted);font-size:11px">(detectado, sin ficha — se le crea una al invitarlo)</span>' : ''}
  </div>`).join('');
  box.style.display = '';
}

// Invitar acá escribe una fila de invitación en CADA par (solicitud,
// bloque) que tenga algo pendiente en este momento — necesario para que
// el proveedor aparezca como columna al abrir cualquiera de esas
// solicitudes puntuales (ver 9.2), no solo para poder cargarle un precio
// acá. `ignoreDuplicates` porque puede que ya estuviera invitado a
// alguno de esos pares desde antes.
async function invitarProveedorGlobal(proveedorId) {
  const pares = new Set(PEND_ITEMS.map(it => `${it.cotizacion_id}|${it.bloque || ''}`));
  const rows = [...pares].map(par => {
    const i = par.indexOf('|');
    return { cotizacion_id: par.slice(0, i), proveedor_id: proveedorId, bloque: par.slice(i + 1) };
  });
  if (rows.length) {
    const { error } = await SB.from('compras_cotizaciones_proveedores').upsert(rows, { onConflict: 'cotizacion_id,proveedor_id,bloque', ignoreDuplicates: true });
    if (error) { toast(error.message, 'er'); return; }
  }
  const prov = obtenerCandidatosParaInvitar().find(p => p.id === proveedorId) || PROVEEDORES.find(p => p.id === proveedorId);
  if (!PEND_INVITADOS.some(i => i.proveedor_id === proveedorId)) {
    PEND_INVITADOS.push({ proveedor_id: proveedorId, nombre: prov?.nombre || '(?)' });
    PEND_COL_MONEDA[proveedorId] = PEND_COL_MONEDA[proveedorId] || 'ARS';
  }
  renderInvitadosPendientes();
  renderTablaPendientes();
  renderResumenPendientes();
}

async function invitarDetectadoGlobal(nombre, codTango) {
  const { data: nuevo, error } = await SB.from('compras_proveedores').insert({ nombre, cod_tango: codTango || null }).select().single();
  if (error) { toast(error.message, 'er'); return; }
  PROVEEDORES.push(nuevo);
  toast(`✓ Ficha creada para "${nombre}"`);
  await invitarProveedorGlobal(nuevo.id);
}

async function quitarInvitadoGlobal(proveedorId) {
  if (!confirm('¿Quitar a este proveedor de la vista de Pendientes? Se van a borrar los precios que le cargaste acá, en todas las solicitudes donde aparecía.')) return;
  const itemIds = PEND_ITEMS.map(i => i.id);
  for (let i = 0; i < itemIds.length; i += 100) {
    const { error } = await SB.from('compras_cotizaciones_precios').delete().eq('proveedor_id', proveedorId).in('item_id', itemIds.slice(i, i + 100));
    if (error) { toast(error.message, 'er'); return; }
  }
  const pares = new Set(PEND_ITEMS.map(it => `${it.cotizacion_id}|${it.bloque || ''}`));
  for (const par of pares) {
    const i = par.indexOf('|');
    await SB.from('compras_cotizaciones_proveedores').delete().eq('cotizacion_id', par.slice(0, i)).eq('proveedor_id', proveedorId).eq('bloque', par.slice(i + 1));
  }
  const afectados = PEND_ITEMS.filter(it => it.ganador_proveedor_id === proveedorId).map(it => it.id);
  for (let i = 0; i < afectados.length; i += 100) {
    await SB.from('compras_cotizaciones_items').update({ ganador_proveedor_id: null, ganador_manual: false }).in('id', afectados.slice(i, i + 100));
  }
  PEND_PRECIOS = PEND_PRECIOS.filter(p => !(p.proveedor_id === proveedorId && itemIds.includes(p.item_id)));
  PEND_ITEMS.forEach(it => { if (it.ganador_proveedor_id === proveedorId) it.ganador_proveedor_id = null; });
  PEND_INVITADOS = PEND_INVITADOS.filter(i => i.proveedor_id !== proveedorId);
  agruparPendientesPorArticulo();
  renderInvitadosPendientes();
  renderTablaPendientes();
  renderResumenPendientes();
}

function renderInvitadosPendientes() {
  const cont = document.getElementById('cotp_invitados_chips');
  if (!cont) return;
  if (!PEND_INVITADOS.length) { cont.innerHTML = '<span style="color:var(--muted);font-size:13px">Todavía no invitaste a ningún proveedor acá</span>'; return; }
  cont.innerHTML = PEND_INVITADOS.map(inv => `
    <span class="cot-chip">${escAttr(inv.nombre)}
      <button type="button" class="cotp-quitar-invitado" data-prov="${inv.proveedor_id}" title="Quitar">×</button>
    </span>`).join('');
}

function tipoCambioActualPend() {
  const v = (document.getElementById('cotp_tipo_cambio')?.value || '').trim().replace(',', '.');
  const n = Number(v);
  return isFinite(n) && n > 0 ? n : null;
}

function renderTablaPendientes() {
  const wrap = document.getElementById('cotp-tabla-wrap');
  if (!wrap) return;

  const activo = document.activeElement;
  let foco = null;
  if (activo && wrap.contains(activo) && activo.classList.contains('cotp-precio-input')) {
    foco = { cod: activo.dataset.cod, prov: activo.dataset.prov, valor: activo.value };
  }

  const q = (document.getElementById('cotp_f_q')?.value || '').trim().toUpperCase();
  const lista = q ? PEND_GRUPOS.filter(g => g.cod_articulo.toUpperCase().includes(q) || (g.descripcion || '').toUpperCase().includes(q)) : PEND_GRUPOS;
  const tc = tipoCambioActualPend();

  const headProv = PEND_INVITADOS.map(inv => {
    const monedasProv = new Set(PEND_PRECIOS.filter(p => p.proveedor_id === inv.proveedor_id && p.precio_unitario != null).map(p => p.moneda));
    const aviso = monedasProv.size > 1 ? ` <span title="Esta columna tiene precios cargados en más de una moneda" style="cursor:help">⚠️</span>` : '';
    return `<th style="min-width:78px;max-width:92px">
      <div title="${escAttr(inv.nombre)}" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:92px">${escAttr(inv.nombre)}</div>${aviso}
      <select class="cotp-moneda-col" data-prov="${inv.proveedor_id}" style="font-size:11px;margin-top:3px;width:auto">
        <option value="ARS" ${(PEND_COL_MONEDA[inv.proveedor_id] || 'ARS') === 'ARS' ? 'selected' : ''}>$</option>
        <option value="USD" ${PEND_COL_MONEDA[inv.proveedor_id] === 'USD' ? 'selected' : ''}>U$S</option>
      </select>
      <button type="button" class="bsm cotp-moneda-aplicar" data-prov="${inv.proveedor_id}" title="Corregir a esta moneda los precios ya cargados en esta columna" style="padding:1px 5px;font-size:10px;margin-top:2px">🔁 corregir</button>
    </th>`;
  }).join('');

  const filas = lista.map(g => {
    const precioPorProv = new Map();
    for (const p of PEND_PRECIOS) if (g.itemIds.includes(p.item_id) && p.precio_unitario != null) precioPorProv.set(p.proveedor_id, p);
    const mejor = cheapestForGrupo(g);
    const celdasPrecio = PEND_INVITADOS.map(inv => {
      const p = precioPorProv.get(inv.proveedor_id);
      const esMejor = mejor && mejor.proveedorId === inv.proveedor_id;
      const simbolo = p ? `<span style="font-size:10px;color:var(--muted);margin-right:1px">${SIMBOLO(p.moneda)}</span>` : '';
      const equivalencia = (tc && p && p.moneda === 'USD') ? `<div style="font-size:10px;color:var(--muted)">≈ ${fmtMonto(Number(p.precio_unitario) * tc, 'ARS')}</div>` : '';
      return `<td class="${esMejor ? 'cot-precio-min' : ''}" style="white-space:nowrap">
        ${simbolo}<input type="text" inputmode="decimal" class="cotp-precio-input" data-cod="${escAttr(g.cod_articulo)}" data-prov="${inv.proveedor_id}"
          value="${p ? p.precio_unitario : ''}" placeholder="—">${equivalencia}
      </td>`;
    }).join('');

    const conPrecio = PEND_INVITADOS.filter(inv => precioPorProv.has(inv.proveedor_id));
    const ganInfo = grupoGanadorInfo(g);
    const opcionesGanador = ['<option value="">–</option>', ...conPrecio.map(inv =>
      `<option value="${inv.proveedor_id}" ${ganInfo.valor === inv.proveedor_id ? 'selected' : ''}>${escAttr(inv.nombre)}</option>`
    )].join('');
    const avisoMixta = ganInfo.mixto ? `<div style="font-size:10px;color:var(--yellow)" title="Las solicitudes de este artículo ya tenían ganadores distintos elegidos antes — elegí uno acá para unificarlas">⚠️ ya tenía ganadores distintos</div>` : '';
    const avisoFilaMixta = (!mejor && conPrecio.length > 1) ? `<div style="font-size:10px;color:var(--muted)">⚠️ monedas mezcladas</div>` : '';

    const origenesHtml = g.origenes.slice().sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')).map(o =>
      `<div>${escAttr(o.nombre)} (${escAttr(o.bloque || 'General')})${o.nro_solicitud ? ` — N° ${escAttr(formatOTExport(o.nro_solicitud))}` : ''}: ${numFmt(o.cant_ums)} ${escAttr(g.ums || '')}${g.ums !== g.umc ? ` / ${numFmt(o.cant_umc)} ${escAttr(g.umc || '')}` : ''}</div>`
    ).join('');

    return `<tr class="oc-row">
      <td><span class="oc-chevron">▸</span> ${escAttr(g.cod_articulo)} <button type="button" class="bsm cot-ver-historial" data-cod="${escAttr(g.cod_articulo)}" data-desc="${escAttr(g.descripcion || '')}" title="Ver historial de precios — todas las veces que se cotizó este artículo antes" style="padding:0 3px;font-size:10px;vertical-align:middle">📈</button></td>
      <td>${escAttr(g.descripcion || '')}${g.desc_adicional ? `<div style="font-size:11px;color:var(--muted)">${escAttr(g.desc_adicional)}</div>` : ''}</td>
      <td style="text-align:right;white-space:nowrap">${numFmt(g.cant_ums)} ${escAttr(g.ums || '')}${g.ums !== g.umc ? `<div style="font-size:11px;color:var(--muted)">${numFmt(g.cant_umc)} ${escAttr(g.umc || '')}</div>` : ''}</td>
      ${celdasPrecio}
      <td>
        <select class="cotp-ganador-sel" data-cod="${escAttr(g.cod_articulo)}" ${conPrecio.length ? '' : 'disabled'}>${opcionesGanador}</select>
        ${avisoMixta}${avisoFilaMixta}
      </td>
    </tr>
    <tr class="oc-detail" style="display:none"><td colspan="${4 + PEND_INVITADOS.length}">
      <strong style="font-size:12px">De dónde viene (${g.origenes.length}):</strong>
      <div style="font-size:12px;color:var(--muted);margin-top:4px">${origenesHtml}</div>
    </td></tr>`;
  }).join('');

  wrap.innerHTML = `<table>
    <thead><tr>
      <th>Código</th><th>Descripción</th><th>Cantidad total</th>
      ${headProv}
      <th>Ganador</th>
    </tr></thead>
    <tbody>${filas || `<tr><td colspan="${4 + PEND_INVITADOS.length}" style="text-align:center;padding:18px;color:var(--muted)">No hay nada pendiente sin confirmar en ninguna solicitud abierta 🎉</td></tr>`}</tbody>
  </table>`;

  if (foco) {
    const input = wrap.querySelector(`.cotp-precio-input[data-cod="${CSS.escape(foco.cod)}"][data-prov="${CSS.escape(foco.prov)}"]`);
    if (input) { input.focus(); input.value = foco.valor; input.setSelectionRange(input.value.length, input.value.length); }
  }
}

function renderResumenPendientes() {
  const cont = document.getElementById('cotp_resumen_proveedores');
  if (!cont) return;
  if (!PEND_INVITADOS.length) { cont.innerHTML = ''; return; }
  const tc = tipoCambioActualPend();
  cont.innerHTML = PEND_INVITADOS.map(inv => {
    const ganados = PEND_GRUPOS.filter(g => grupoGanadorInfo(g).valor === inv.proveedor_id);
    const porUnidad = new Map();
    const porMoneda = new Map();
    for (const g of ganados) {
      porUnidad.set(g.umc || '?', (porUnidad.get(g.umc || '?') || 0) + g.cant_umc);
      const precio = PEND_PRECIOS.find(p => g.itemIds.includes(p.item_id) && p.proveedor_id === inv.proveedor_id);
      if (precio && precio.precio_unitario != null) porMoneda.set(precio.moneda, (porMoneda.get(precio.moneda) || 0) + Number(precio.precio_unitario) * g.cant_umc);
    }
    const chipsUnidad = [...porUnidad.entries()].map(([u, c]) => `${numFmt(c)} ${escAttr(u)}`).join(' · ') || '–';
    const chipsMonto = [...porMoneda.entries()].map(([m, v]) => fmtMonto(v, m)).join(' + ') || '–';
    const combinado = (tc && porMoneda.size > 1)
      ? `<div style="font-size:11px;color:var(--muted)">≈ Total combinado: ${fmtMonto([...porMoneda.entries()].reduce((acc, [m, v]) => acc + (m === 'USD' ? v * tc : v), 0), 'ARS')}</div>` : '';
    const pendientes = ganados.length;
    return `<div class="cot-resumen-card">
      <div style="font-weight:600">${escAttr(inv.nombre)}</div>
      <div style="font-size:13px;color:var(--muted);margin-top:4px">${ganados.length} artículo${ganados.length === 1 ? '' : 's'} ganado${ganados.length === 1 ? '' : 's'} (todas las solicitudes)</div>
      <div style="font-size:13px;margin-top:6px"><strong>Cantidad:</strong> ${chipsUnidad}</div>
      <div style="font-size:13px;margin-top:2px"><strong>Monto:</strong> ${chipsMonto}</div>
      ${combinado}
      <button type="button" class="bsm g cotp-confirmar-compra" data-prov="${inv.proveedor_id}" ${pendientes ? '' : 'disabled'} style="margin-top:8px">✅ Confirmar compra (${pendientes})</button>
    </div>`;
  }).join('');
}

// Confirma de una el ítem en TODAS las solicitudes donde el proveedor
// ganó (pedido explícito del usuario, 2026-09-28) — a diferencia del
// "Confirmar compra" dentro de una solicitud puntual, esto puede tocar
// varias solicitudes a la vez, así que después de confirmar se revisa
// cada una para ver si le tocaba cerrarse sola (verificarCierreRemoto()).
async function confirmarCompraPendienteProveedor(proveedorId) {
  const grupos = PEND_GRUPOS.filter(g => grupoGanadorInfo(g).valor === proveedorId);
  const itemIds = grupos.flatMap(g => g.itemIds);
  if (!itemIds.length) return;
  const ahora = new Date().toISOString();
  for (let i = 0; i < itemIds.length; i += 100) {
    const { error } = await SB.from('compras_cotizaciones_items').update({ confirmado: true, confirmado_en: ahora }).in('id', itemIds.slice(i, i + 100));
    if (error) { toast(error.message, 'er'); return; }
  }
  const cotizacionesAfectadas = new Set(grupos.flatMap(g => g.origenes.map(o => o.cotizacion_id)));
  toast(`✓ OC Generada (${itemIds.length} ítem${itemIds.length === 1 ? '' : 's'})`);
  await cargarPendientesGlobal();
  renderInvitadosPendientes();
  renderTablaPendientes();
  renderResumenPendientes();
  for (const cotId of cotizacionesAfectadas) await verificarCierreRemoto(cotId);
}

// Igual que verificarCierreAutomatico() pero para una solicitud que NO
// es necesariamente la que está abierta en la otra vista — trae sus
// ítems frescos de la base (reusa buscarDuplicadosEntreSolicitudes() tal
// cual, para no reimplementar el criterio de duplicados).
async function verificarCierreRemoto(cotizacionId) {
  const { data: cot, error: e1 } = await SB.from('compras_cotizaciones').select('id,estado,created_at').eq('id', cotizacionId).single();
  if (e1 || !cot || cot.estado === 'CERRADA') return;
  const { data: items, error: e2 } = await SB.from('compras_cotizaciones_items').select('id,a_comprar,confirmado,nro_solicitud,duplicado_aceptado').eq('cotizacion_id', cotizacionId);
  if (e2 || !items) return;
  const dup = await buscarDuplicadosEntreSolicitudes(items.filter(i => i.a_comprar).map(i => ({ nro_solicitud: i.nro_solicitud })), { id: cotizacionId, created_at: cot.created_at });
  const aComprar = items.filter(it => it.a_comprar && (it.duplicado_aceptado || !dup.has(it.nro_solicitud)));
  if (!aComprar.length || aComprar.some(it => !it.confirmado)) return;
  const { error } = await SB.from('compras_cotizaciones').update({ estado: 'CERRADA' }).eq('id', cotizacionId);
  if (error) return;
  const c = COTIZACIONES.find(x => x.id === cotizacionId);
  if (c) c.estado = 'CERRADA';
  if (COT_ACTUAL && COT_ACTUAL.id === cotizacionId) { COT_ACTUAL.estado = 'CERRADA'; renderHeaderDetalle(); }
}

// Baja exactamente lo que se está viendo (mismo buscador cotp_f_q) a un
// Excel para mandarle al proveedor — mismo layout que exportarParaCotizar()
// de una solicitud puntual (Código/OT/Descripción/Detalle/Cantidad/Unidad/
// Equivalencia/Unidad), salvo que acá cada fila es un artículo agrupado
// entre varias solicitudes: la columna OT junta las distintas OT de
// origen separadas por coma (puede haber más de una, a diferencia de la
// exportación de una sola solicitud) y Cantidad/Equivalencia son la suma
// total pendiente de ese artículo, no la de una ficha puntual.
function exportarParaCotizarPendientes() {
  const q = (document.getElementById('cotp_f_q')?.value || '').trim().toUpperCase();
  const lista = (q ? PEND_GRUPOS.filter(g => g.cod_articulo.toUpperCase().includes(q) || (g.descripcion || '').toUpperCase().includes(q)) : PEND_GRUPOS)
    .slice().sort((a, b) => (a.descripcion || '').localeCompare(b.descripcion || '', 'es'));
  if (!lista.length) { toast('No hay nada pendiente para exportar', 'er'); return; }

  // "N° Sol." (mismo pedido que en la ficha individual, ver
  // exportarParaCotizar()): acá cada fila es un artículo agrupado entre
  // varias solicitudes, así que junta las distintas nro_solicitud de
  // origen separadas por coma — mismo criterio que ya usa la columna OT.
  const encabezado = ['N° Sol.', 'Código', 'OT', 'Descripción', 'Detalle', 'Cantidad', 'Unidad', 'Equivalencia', 'Unidad'];
  const filas = lista.map(g => {
    const nrosSolic = [...new Set(g.origenes.map(o => formatOTExport(o.nro_solicitud)).filter(Boolean))];
    const ots = [...new Set(g.origenes.map(o => formatOTExport(o.n_ot)).filter(Boolean))];
    return [nrosSolic.join(', '), g.cod_articulo, ots.join(', '), g.descripcion || '', g.desc_adicional || '', g.cant_ums, g.ums || '', g.cant_umc, g.umc || ''];
  });
  const ws = XLSX.utils.aoa_to_sheet([encabezado, ...filas]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Pendientes');
  XLSX.writeFile(wb, `Pendientes_para_cotizar_${new Date().toISOString().slice(0, 10)}.xlsx`);
  toast(`✓ Exportado (${filas.length} artículo${filas.length === 1 ? '' : 's'})`);
}

function initAutocompleteInvitarGlobal() {
  const input = document.getElementById('cotp_prov_buscar');
  const box = document.getElementById('cotp_prov_sug');
  if (!input || !box) return;
  input.addEventListener('input', filtrarSugerenciasInvitarGlobal);
  input.addEventListener('focus', filtrarSugerenciasInvitarGlobal);
  box.addEventListener('mousedown', e => {
    const item = e.target.closest('.ac-item');
    if (!item) return;
    e.preventDefault();
    if (item.dataset.id) invitarProveedorGlobal(item.dataset.id);
    else invitarDetectadoGlobal(item.dataset.nombre, item.dataset.cod);
    input.value = '';
    box.style.display = 'none';
  });
  input.addEventListener('blur', () => setTimeout(() => { box.style.display = 'none'; }, 120));
}

function initDelegacionPendientes() {
  const cont = document.getElementById('s-cot-pendientes');
  if (!cont) return;

  cont.addEventListener('click', e => {
    const historialBtn = e.target.closest('.cot-ver-historial');
    if (historialBtn) { abrirHistorialModal(historialBtn.dataset.cod, historialBtn.dataset.desc); return; }

    const row = e.target.closest('.oc-row');
    if (row && row.closest('#cotp-tabla-wrap')) {
      const detailRow = row.nextElementSibling;
      if (detailRow && detailRow.classList.contains('oc-detail')) {
        const isOpen = isDisclosureOpen(detailRow);
        setDisclosure(detailRow, !isOpen, { trigger: row });
        const chevron = row.querySelector('.oc-chevron');
        if (chevron) chevron.textContent = isOpen ? '▸' : '▾';
      }
      return;
    }
    const quitar = e.target.closest('.cotp-quitar-invitado');
    if (quitar) { quitarInvitadoGlobal(quitar.dataset.prov); return; }
    const monedaAplicar = e.target.closest('.cotp-moneda-aplicar');
    if (monedaAplicar) {
      const sel = monedaAplicar.closest('th')?.querySelector('.cotp-moneda-col');
      if (sel) cambiarMonedaColumnaPendiente(monedaAplicar.dataset.prov, sel.value, true);
      return;
    }
    const confirmarBtn = e.target.closest('.cotp-confirmar-compra');
    if (confirmarBtn) { confirmarCompraPendienteProveedor(confirmarBtn.dataset.prov); return; }
  });

  cont.addEventListener('change', e => {
    if (e.target.classList.contains('cotp-precio-input')) {
      guardarPrecioPendiente(e.target.dataset.cod, e.target.dataset.prov, e.target.value);
    } else if (e.target.classList.contains('cotp-ganador-sel')) {
      const g = PEND_GRUPOS.find(x => x.cod_articulo === e.target.dataset.cod);
      if (g) setGanadorGrupo(g, e.target.value);
    } else if (e.target.classList.contains('cotp-moneda-col')) {
      cambiarMonedaColumnaPendiente(e.target.dataset.prov, e.target.value);
    }
  });

  document.getElementById('cotp_f_q')?.addEventListener('input', renderTablaPendientes);
  document.getElementById('cotp_tipo_cambio')?.addEventListener('input', () => {
    renderTablaPendientes();
    renderResumenPendientes();
  });
  document.getElementById('cotp_exportar')?.addEventListener('click', exportarParaCotizarPendientes);
}

// ------------------------------------------------------------
export async function render(secId) {
  if (!COTIZACIONES.length) await Promise.all([cargarListado(), cargarProveedores()]);
  else await cargarProveedores(); // refresca grupos/estados editados en Proveedores sin recargar la página
  if (secId === 'cot-pendientes') {
    await cargarPendientesGlobal();
    renderInvitadosPendientes();
    renderTablaPendientes();
    renderResumenPendientes();
    precargarTipoCambio('cotp_tipo_cambio').then(cargo => {
      if (cargo) { renderTablaPendientes(); renderResumenPendientes(); }
    });
    return;
  }
  if (secId === 'cot-historial') {
    await cargarCodigosConPrecio(); // habilita el autocomplete del buscador, ya filtrado a los que tienen precio cargado
    const pendiente = consumirDeepLinkPendiente('cot-historial'); // deep-link desde otro módulo (ej. Órdenes de Compra), ver js/utils.js
    if (pendiente) {
      const input = document.getElementById('coth_buscar');
      if (input) input.value = `${pendiente.cod} — ${pendiente.descripcion || ''}`;
      seleccionarArticuloHistorial(pendiente.cod, pendiente.descripcion);
      return;
    }
    return; // sin artículo elegido todavía no hay nada más que pintar — ver seleccionarArticuloHistorial()
  }
  if (secId !== 'cot-lista') return;
  if (COT_ACTUAL) return; // se navegó de vuelta con el detalle todavía abierto — se deja como estaba
  renderLista();
}

// Agregar un ítem a mano a la solicitud abierta (pedido explícito del
// usuario, 2026-10-15): material urgente que Ingeniería no pidió por
// Capataz, así que no tiene `nro_solicitud` — queda sin cruzar contra el
// chequeo de duplicados entre solicitudes (ver claveDuplicado(), que
// ignora los ítems sin nro_solicitud) y sin equivalencia mts/kg editable
// (eso depende de que el archivo de Capataz traiga cant_ums/ums, que acá
// no existen) — se carga una sola cantidad en la unidad de compra, igual
// que cualquier ítem sin esa equivalencia. Se agrega al bloque que se
// esté viendo en ese momento (`bloqueActual()`), igual criterio que
// invitar un proveedor o tildar "Marcar como Pañol/Despacho".
// Catálogo de artículos conocidos para el autocomplete de "Descripción"
// (pedido explícito del usuario, 2026-10-15: "que si escribo busque el
// nombre exacto") — se arma combinando Stock y Materiales OT (ambos
// vienen de Capataz, con código + descripción + unidad reales), no hace
// falta clasificar nada nuevo. Se carga una sola vez (lazy, recién al
// abrir el modal por primera vez) y se cachea en el módulo — es un
// catálogo de ~3000+ artículos, no tiene sentido traerlo en cada visita
// a la ficha si nunca se usa el buscador.
async function cargarCatalogoArticulos() {
  if (CATALOGO_ARTICULOS) return CATALOGO_ARTICULOS;
  const [{ data: saldos, error: e1 }, { data: materot, error: e2 }] = await Promise.all([
    fetchAll(() => SB.from('compras_stock_saldos').select('cod_articulo,descripcion,unidad_medida')),
    fetchAll(() => SB.from('compras_materot_items').select('cod_articulo,descripcion,ume')),
  ]);
  const map = new Map();
  for (const r of (materot || [])) {
    if (!r.cod_articulo) continue;
    map.set(r.cod_articulo, { cod_articulo: r.cod_articulo, descripcion: r.descripcion || '', unidad: r.ume || '' });
  }
  // Stock pisa encima de Materiales OT — unidad_medida de Capataz es la
  // fuente más directa para la unidad (sin derivar nada), pero ninguna
  // de las dos es "más correcta" que la otra para la descripción.
  for (const r of (saldos || [])) {
    if (!r.cod_articulo) continue;
    const previo = map.get(r.cod_articulo);
    map.set(r.cod_articulo, { cod_articulo: r.cod_articulo, descripcion: r.descripcion || previo?.descripcion || '', unidad: r.unidad_medida || previo?.unidad || '' });
  }
  if (e1 && e2) { CATALOGO_ARTICULOS = new Map(); return CATALOGO_ARTICULOS; } // ninguna fuente respondió — el form sigue funcionando sin autocomplete
  CATALOGO_ARTICULOS = map;
  return map;
}

function filtrarSugerenciasCatalogo() {
  const input = document.getElementById('coti_desc');
  const box = document.getElementById('coti_desc_sug');
  if (!input || !box || !CATALOGO_ARTICULOS) return;
  const q = norm(input.value.trim());
  if (!q) { box.style.display = 'none'; box.innerHTML = ''; return; }
  const coincidencias = [...CATALOGO_ARTICULOS.values()]
    .filter(a => norm(a.descripcion).includes(q) || norm(a.cod_articulo).includes(q))
    .slice(0, 20);
  if (!coincidencias.length) { box.style.display = 'none'; box.innerHTML = ''; return; }
  box.innerHTML = coincidencias.map(a => `<div class="ac-item" data-cod="${escAttr(a.cod_articulo)}" data-desc="${escAttr(a.descripcion)}" data-unidad="${escAttr(a.unidad)}">
    <strong>${escAttr(a.cod_articulo)}</strong> — ${escAttr(a.descripcion)}
  </div>`).join('');
  box.style.display = '';
}

const UNIDADES_COTI_ITEM = new Set(['KGS', 'MTS', 'MT2', 'LTS', 'UNI']);

function initAutocompleteCatalogo() {
  const input = document.getElementById('coti_desc');
  const box = document.getElementById('coti_desc_sug');
  if (!input || !box) return;
  input.addEventListener('input', filtrarSugerenciasCatalogo);
  input.addEventListener('focus', filtrarSugerenciasCatalogo);
  box.addEventListener('mousedown', e => {
    const item = e.target.closest('.ac-item');
    if (!item) return;
    e.preventDefault();
    input.value = item.dataset.desc || '';
    const codInput = document.getElementById('coti_cod');
    if (codInput) codInput.value = item.dataset.cod || '';
    const unidadSel = document.getElementById('coti_unidad');
    const unidad = (item.dataset.unidad || '').trim().toUpperCase();
    if (unidadSel && UNIDADES_COTI_ITEM.has(unidad)) unidadSel.value = unidad;
    box.style.display = 'none';
  });
  input.addEventListener('blur', () => setTimeout(() => { box.style.display = 'none'; }, 120));
}

// Las unidades que tienen una equivalencia real en kg (perfiles en metros,
// chapas en m²) son MTS/MT2 — igual criterio que "Ajustar a barra entera"
// (ver 9.1) y que tieneEquivalencia() en renderTablaComparativa(). Para
// LTS/UNI no hay ninguna conversión física que tenga sentido pedir.
const UNIDADES_CON_EQUIVALENCIA_KG = new Set(['MTS', 'MT2']);

function actualizarVisibilidadKgManual() {
  const unidad = document.getElementById('coti_unidad')?.value || '';
  const wrap = document.getElementById('coti_kg_wrap');
  if (wrap) wrap.style.display = UNIDADES_CON_EQUIVALENCIA_KG.has(unidad) ? '' : 'none';
}

function abrirModalAgregarItem() {
  if (!COT_ACTUAL) return;
  // El tab "⚠️ Duplicado" es un modo de vista, no un bloque real (ver
  // BLOQUE_DUPLICADOS) — no tiene sentido agregar un ítem nuevo ahí.
  if (bloqueActual() === BLOQUE_DUPLICADOS) { toast('Elegí el tab General, Pañol o Despacho antes de agregar un ítem', 'er'); return; }
  ITEM_EDITANDO_ID = null;
  const form = document.getElementById('fCOTITEM');
  form?.reset();
  const titulo = document.getElementById('coti_titulo');
  if (titulo) titulo.textContent = '+ Agregar ítem para cotizar';
  const submitBtn = document.getElementById('coti_submit_btn');
  if (submitBtn) submitBtn.textContent = 'Agregar';
  om('mCOTITEM');
  document.getElementById('coti_cod')?.focus();
  actualizarVisibilidadKgManual();
  cargarCatalogoArticulos(); // dispara la carga lazy, no bloquea la apertura del modal
}

// Pedido explícito del usuario (2026-10-15): se había olvidado de
// cargarle la OT a un ítem manual y no había forma de corregirlo sin
// borrar y volver a cargar todo de nuevo (código, descripción, cantidad,
// equivalencia en KG...). Reusa el mismo modal mCOTITEM en modo edición
// (ITEM_EDITANDO_ID) en vez de duplicar el formulario.
function abrirModalEditarItem(itemId) {
  const item = ITEMS.find(i => i.id === itemId);
  if (!item || item.nro_solicitud) return; // solo ítems agregados a mano, ver guardarItemManual()
  ITEM_EDITANDO_ID = itemId;
  const form = document.getElementById('fCOTITEM');
  form?.reset();
  const codInput = document.getElementById('coti_cod');
  if (codInput) codInput.value = item.cod_articulo || '';
  const descInput = document.getElementById('coti_desc');
  if (descInput) descInput.value = item.descripcion || '';
  const descAdicInput = document.getElementById('coti_desc_adic');
  if (descAdicInput) descAdicInput.value = item.desc_adicional || '';
  // Si el ítem ya tiene la equivalencia mts/m²↔kg (cant_ums/ums, ver
  // guardarItemManual()), la unidad "visible" es la pedida (ums) y el kg
  // va en el campo de equivalencia; si no, es la cantidad/unidad de
  // compra de siempre (cant_umc/umc).
  const tieneEquiv = item.ums && item.cant_ums != null;
  const cantInput = document.getElementById('coti_cant');
  if (cantInput) cantInput.value = tieneEquiv ? item.cant_ums : (item.cant_umc != null ? item.cant_umc : '');
  const unidadSel = document.getElementById('coti_unidad');
  if (unidadSel) unidadSel.value = tieneEquiv ? item.ums : (item.umc || 'KGS');
  const kgInput = document.getElementById('coti_cant_kg');
  if (kgInput) kgInput.value = tieneEquiv ? item.cant_umc : '';
  const otInput = document.getElementById('coti_ot');
  if (otInput) otInput.value = item.n_ot || '';
  const titulo = document.getElementById('coti_titulo');
  if (titulo) titulo.textContent = `✏️ Editar "${item.cod_articulo}"`;
  const submitBtn = document.getElementById('coti_submit_btn');
  if (submitBtn) submitBtn.textContent = 'Guardar cambios';
  om('mCOTITEM');
  actualizarVisibilidadKgManual();
  cargarCatalogoArticulos();
}

async function guardarItemManual(e) {
  e.preventDefault();
  if (!COT_ACTUAL) return;
  const cod_articulo = (document.getElementById('coti_cod')?.value || '').trim();
  const descripcion = (document.getElementById('coti_desc')?.value || '').trim();
  const desc_adicional = (document.getElementById('coti_desc_adic')?.value || '').trim() || null;
  const cantTxt = (document.getElementById('coti_cant')?.value || '').trim().replace(',', '.');
  const cant = Number(cantTxt);
  const unidad = document.getElementById('coti_unidad')?.value || null;
  const n_ot = (document.getElementById('coti_ot')?.value || '').trim() || null;
  if (!cod_articulo || !descripcion) { toast('Completá código y descripción', 'er'); return; }
  if (!isFinite(cant) || cant <= 0) { toast('Ingresá una cantidad mayor a 0', 'er'); return; }

  // Si se cargó la equivalencia en KG (solo posible para MTS/MT2, ver
  // UNIDADES_CON_EQUIVALENCIA_KG), el ítem queda con la misma forma
  // cant_ums/ums (lo pedido) + cant_umc/umc (lo que se compra, en KGS) que
  // trae cualquier ítem de Capataz — eso es lo único que necesita
  // tieneEquivalencia() en renderTablaComparativa() para mostrar las dos
  // cantidades editables y dejar corregir cualquiera de las dos más
  // adelante (ver guardarCantidadEquivalente()), igual que un ítem
  // importado. Sin esa equivalencia, se guarda como antes: una sola
  // cantidad en cant_umc/umc, cant_ums/ums en null.
  const kgTxt = UNIDADES_CON_EQUIVALENCIA_KG.has(unidad)
    ? (document.getElementById('coti_cant_kg')?.value || '').trim().replace(',', '.')
    : '';
  const cantKg = kgTxt === '' ? null : Number(kgTxt);
  if (kgTxt !== '' && (!isFinite(cantKg) || cantKg <= 0)) { toast('La equivalencia en KG tiene que ser mayor a 0', 'er'); return; }

  const camposCantidad = cantKg != null
    ? { cant_ums: cant, ums: unidad, cant_umc: cantKg, umc: 'KGS' }
    : { cant_ums: null, ums: null, cant_umc: cant, umc: unidad };

  if (ITEM_EDITANDO_ID) {
    const { data, error } = await SB.from('compras_cotizaciones_items')
      .update({ cod_articulo, descripcion, desc_adicional, n_ot, ...camposCantidad })
      .eq('id', ITEM_EDITANDO_ID).select().single();
    if (error) { toast(error.message, 'er'); return; }
    ITEMS = ITEMS.map(i => i.id === ITEM_EDITANDO_ID ? data : i);
    ITEM_EDITANDO_ID = null;
    cm('mCOTITEM');
    toast(`✓ "${cod_articulo}" actualizado`);
  } else {
    const row = { cotizacion_id: COT_ACTUAL.id, bloque: bloqueActual(), nro_solicitud: null, t_comp: null, cod_articulo, descripcion, desc_adicional, n_ot, ...camposCantidad };
    const { data, error } = await SB.from('compras_cotizaciones_items').insert(row).select().single();
    if (error) { toast(error.message, 'er'); return; }
    ITEMS.push(data);
    sincronizarResumenItems();
    cm('mCOTITEM');
    toast(`✓ "${cod_articulo}" agregado a ${bloqueActual() || 'General'}`);
  }
  poblarFiltroGrupo();
  poblarFiltroNroSolic();
  poblarTabsBloque();
  renderTablaComparativa();
  renderResumenProveedores();
}

// Solo se ofrece para ítems agregados a mano (nro_solicitud=null, ver
// guardarItemManual) — un ítem importado de Capataz no se borra desde acá,
// tiene su propio circuito (marcar "No comprar" si no hace falta, ver 9.2).
async function borrarItemManual(itemId) {
  const item = ITEMS.find(i => i.id === itemId);
  if (!item || item.nro_solicitud) return;
  if (!confirm(`¿Quitar "${item.cod_articulo}" de esta solicitud? No se puede deshacer.`)) return;
  const { error } = await SB.from('compras_cotizaciones_items').delete().eq('id', itemId);
  if (error) { toast(error.message, 'er'); return; }
  ITEMS = ITEMS.filter(i => i.id !== itemId);
  PRECIOS = PRECIOS.filter(p => p.item_id !== itemId);
  sincronizarResumenItems();
  toast(`✓ "${item.cod_articulo}" quitado`);
  poblarFiltroGrupo();
  poblarFiltroNroSolic();
  poblarTabsBloque();
  renderTablaComparativa();
  renderResumenProveedores();
}

// ------------------------------------------------------------
// Historial de precios por artículo — sub-vista "📈 Historial de
// precios" (pedido explícito del usuario, 2026-10-26): "un historial de
// precios de un artículo, cuántas veces me lo cotizaron, en qué fecha y
// cuánto valían, para comparar y ver cuándo varían". Sin tablas propias
// — mismo criterio que "Pendientes (todas)"/OT/Consolidado: se arma
// leyendo compras_cotizaciones_items + compras_cotizaciones_precios +
// compras_cotizaciones por cod_articulo. Muestra TODAS las cotizaciones
// cargadas para ese artículo (de cualquier proveedor invitado, haya
// ganado o no — pedido explícito del usuario, "todas las cargadas"),
// no solo las ganadoras/confirmadas: el objetivo es ver el panorama
// completo de qué ofreció cada uno, no solo lo que terminó comprándose.
//
// La fecha de cada precio es la de creación de la SOLICITUD
// (`compras_cotizaciones.created_at`) — es cuándo se cargó/tipeó esa
// cotización, no cuándo se terminó confirmando la compra (eso es un
// caso de uso distinto, ya resuelto en Materiales OT → Costo con
// `confirmado_en`, ver CLAUDE.md 13.12) — y está disponible para
// CUALQUIER precio cargado, no solo los confirmados.
//
// Cada precio en ARS se convierte a dólares con el oficial del DÍA de
// esa cotización (mismo mecanismo que Materiales OT, `obtenerDolarEnFecha`
// en utils.js) — pedido explícito del usuario, para poder comparar la
// variación real sin que la inflación en pesos la tape. Un precio en USD
// se usa tal cual. Sin tipo de cambio para esa fecha, el precio queda
// "sin T.C." en vez de inventar una conversión.
// ------------------------------------------------------------
// Pedido explícito del usuario (2026-12-07), viendo que el buscador
// sugería cualquier artículo del catálogo general (Stock/Materiales OT,
// ver cargarCatalogoArticulos()) sin importar si alguna vez se había
// cotizado: "pongo un perfil, me trae todos los perfiles, pero no todos
// los cotiza de una vez... quisiera que solamente me filtre y me traiga
// los que tienen precio". Este set es aparte del catálogo general —
// se arma directo desde compras_cotizaciones_items +
// compras_cotizaciones_precios (solo códigos con al menos una fila de
// precio cargada, de cualquier proveedor/solicitud), sin depender de
// Stock/Materiales OT. El catálogo general sigue usándose tal cual en
// "+ Agregar ítem para cotizar" (cargarCatalogoArticulos()), donde sí
// tiene sentido sugerir cualquier artículo conocido, se haya cotizado
// o no.
async function cargarCodigosConPrecio() {
  if (CODIGOS_CON_PRECIO) return CODIGOS_CON_PRECIO;
  const { data: items, error: e1 } = await fetchAll(() =>
    SB.from('compras_cotizaciones_items').select('id,cod_articulo,descripcion')
  );
  const map = new Map();
  if (e1 || !items?.length) { CODIGOS_CON_PRECIO = map; return map; }
  const itemMap = new Map(items.map(i => [i.id, i]));
  const itemIds = items.map(i => i.id);
  for (let i = 0; i < itemIds.length; i += 300) {
    const { data: precios, error: e2 } = await fetchAll(() =>
      SB.from('compras_cotizaciones_precios').select('item_id').in('item_id', itemIds.slice(i, i + 300))
    );
    if (e2) continue;
    for (const p of (precios || [])) {
      const it = itemMap.get(p.item_id);
      if (it?.cod_articulo && !map.has(it.cod_articulo)) map.set(it.cod_articulo, it.descripcion || '');
    }
  }
  CODIGOS_CON_PRECIO = map;
  return map;
}

async function buscarHistorialPrecios(codArticulo) {
  const { data: items, error: e1 } = await fetchAll(() =>
    SB.from('compras_cotizaciones_items')
      .select('id,cotizacion_id,ganador_proveedor_id,confirmado,compras_cotizaciones(nombre,created_at)')
      .eq('cod_articulo', codArticulo)
  );
  if (e1) { toast(e1.message, 'er'); return []; }
  if (!items?.length) return [];

  const itemIds = items.map(i => i.id);
  const { data: precios, error: e2 } = await fetchAll(() =>
    SB.from('compras_cotizaciones_precios').select('*').in('item_id', itemIds)
  );
  if (e2) { toast(e2.message, 'er'); return []; }

  const provMap = new Map(PROVEEDORES.map(p => [p.id, p.nombre]));
  const itemMap = new Map(items.map(i => [i.id, i]));
  const filas = (precios || []).map(p => {
    const item = itemMap.get(p.item_id);
    const cot = item?.compras_cotizaciones;
    return {
      fecha: (cot?.created_at || '').slice(0, 10),
      solicitud_nombre: cot?.nombre || '(?)',
      proveedor_nombre: provMap.get(p.proveedor_id) || '(?)',
      precio_unitario: Number(p.precio_unitario),
      moneda: p.moneda,
      es_ganador: !!item && item.ganador_proveedor_id === p.proveedor_id,
      confirmado: !!item?.confirmado && item.ganador_proveedor_id === p.proveedor_id,
      alternativo: !!p.alternativo,
      nota_alternativo: p.nota_alternativo || null,
    };
  }).filter(f => f.fecha); // sin fecha de creación de la solicitud no hay forma de ubicarlo en el tiempo (no debería pasar)

  // Secuencial a propósito: la primera llamada carga y cachea todo el
  // histórico del dólar (obtenerDolarEnFecha → obtenerHistoricoDolarCompleto,
  // ver utils.js), las siguientes resuelven solas desde ese caché.
  for (const f of filas) {
    if (f.moneda === 'USD') { f.precioUSD = f.precio_unitario; continue; }
    const tc = await obtenerDolarEnFecha(f.fecha);
    f.precioUSD = tc ? f.precio_unitario / tc.venta : null;
  }
  filas.sort((a, b) => a.fecha.localeCompare(b.fecha));
  return filas;
}

// Botón "📈" en cada fila de la comparativa, del modal mCOTPROV y de
// "Pendientes (todas)" (pedido explícito del usuario, 2026-10-30: "que
// yo pueda tocar un artículo y me traiga todos los que la cotizaron y a
// cuánto" — ya existía la vista Historial de precios, ver 9.6, pero
// había que buscar el artículo a mano; esto salta directo desde donde
// ya se está mirando/cargando ese artículo). Al principio navegaba a la
// sub-vista "📈 Historial de precios" completa — corregido 2026-12-07,
// pedido explícito del usuario viendo que eso lo sacaba de la
// cotización que estaba armando ("que me abra una ventana emergente y
// no me saque de la cotización"). Ahora abre el mismo contenido (KPIs +
// gráfico + tabla, reusando renderHistorialPrecios()) en el modal
// mHISTORIALART (prefijo de ids 'mhist'), apilado sobre lo que ya esté
// abierto (la comparativa o el modal mCOTPROV) — el stack de modales de
// `modal-motion.js` ya soporta modales superpuestos, no hace falta
// cerrar nada antes de abrir este.
async function abrirHistorialModal(cod, descripcion) {
  HIST_MODAL_COD = cod;
  const titulo = document.getElementById('mhist_titulo');
  if (titulo) titulo.textContent = `${cod} — ${descripcion || 'sin descripción'}`;
  const tb = document.getElementById('t-mhist-historial');
  if (tb) tb.innerHTML = '<tr><td colspan="6" style="text-align:center;padding:18px;color:var(--muted)">Cargando…</td></tr>';
  om('mHISTORIALART');
  const filas = await buscarHistorialPrecios(cod);
  if (HIST_MODAL_COD !== cod) return; // se abrió otro artículo mientras esto cargaba
  renderHistorialPrecios(filas, 'mhist');
}

async function seleccionarArticuloHistorial(cod, descripcion) {
  HIST_COD = cod;
  const vacio = document.getElementById('coth_vacio');
  if (vacio) vacio.style.display = 'none';
  const wrap = document.getElementById('coth_resultado');
  if (wrap) wrap.style.display = '';
  revealElement(wrap, { axis: 'y', distance: 8, duration: 220 });
  const titulo = document.getElementById('coth_titulo');
  if (titulo) titulo.textContent = `${cod} — ${descripcion || 'sin descripción'}`;
  const tb = document.getElementById('t-coth-historial');
  if (tb) tb.innerHTML = '<tr><td colspan="6" style="text-align:center;padding:18px;color:var(--muted)">Cargando…</td></tr>';

  HIST_FILAS = await buscarHistorialPrecios(cod);
  if (HIST_COD !== cod) return; // el usuario ya buscó otro artículo mientras esto cargaba
  renderHistorialPrecios(HIST_FILAS, 'coth');
  animateContent(document.getElementById('coth_resultado'), { distance: 4, duration: 180 });
}

// `prefix` distingue dónde pintar: 'coth' = la sub-vista de página
// completa, 'mhist' = el modal rápido que se abre desde el botón "📈"
// sin salir de la cotización (ver abrirHistorialModal()) — mismos ids
// de siempre con ese prefijo (coth_k_cant/mhist_k_cant, etc.).
function renderHistorialPrecios(filas, prefix) {
  const conUSD = filas.filter(f => f.precioUSD != null);

  const kCant = document.getElementById(`${prefix}_k_cant`);
  if (kCant) kCant.textContent = String(filas.length);

  const ultimo = conUSD[conUSD.length - 1];
  const kUlt = document.getElementById(`${prefix}_k_ultimo`);
  if (kUlt) kUlt.textContent = ultimo ? `U$S ${numFmt(ultimo.precioUSD, 3)}` : '–';
  const kUltSub = document.getElementById(`${prefix}_k_ultimo_sub`);
  if (kUltSub) kUltSub.textContent = ultimo ? `${fmt(ultimo.fecha)} · ${ultimo.proveedor_nombre}` : '';

  const previo = conUSD[conUSD.length - 2];
  const kVar = document.getElementById(`${prefix}_k_variacion`);
  if (kVar) {
    if (ultimo && previo && previo.precioUSD > 0) {
      const pct = ((ultimo.precioUSD - previo.precioUSD) / previo.precioUSD) * 100;
      kVar.textContent = `${pct >= 0 ? '+' : ''}${numFmt(pct, 1)}%`;
      kVar.className = 'kpi-val ' + (pct > 0 ? 'text-red' : pct < 0 ? 'text-green' : '');
    } else {
      kVar.textContent = '–';
      kVar.className = 'kpi-val';
    }
  }

  const kMinMax = document.getElementById(`${prefix}_k_minmax`);
  if (kMinMax) {
    if (conUSD.length) {
      const vals = conUSD.map(f => f.precioUSD);
      kMinMax.textContent = `U$S ${numFmt(Math.min(...vals), 3)} – U$S ${numFmt(Math.max(...vals), 3)}`;
    } else kMinMax.textContent = '–';
  }

  const kSinTc = document.getElementById(`${prefix}_k_sintc`);
  if (kSinTc) kSinTc.textContent = String(filas.filter(f => f.moneda !== 'USD' && f.precioUSD == null).length);

  renderChartHistorial(conUSD, prefix);
  renderTablaHistorial(filas, prefix);
}

const PALETA_HISTORIAL = ['#22c55e', '#6366f1', '#3b82f6', '#f59e0b', '#ef4444', '#a855f7', '#14b8a6', '#64748b', '#ec4899', '#84cc16'];

function renderChartHistorial(conUSD, prefix) {
  const canvas = document.getElementById(`${prefix}_chart`);
  const empty = document.getElementById(`${prefix}_chart_empty`);
  if (!canvas) return;
  if (HIST_CHARTS[prefix]) { HIST_CHARTS[prefix].destroy(); HIST_CHARTS[prefix] = null; }
  if (!conUSD.length || typeof Chart === 'undefined') {
    canvas.style.display = 'none';
    if (empty) empty.style.display = '';
    return;
  }
  canvas.style.display = '';
  if (empty) empty.style.display = 'none';

  const fechas = [...new Set(conUSD.map(f => f.fecha))].sort();
  const proveedores = [...new Set(conUSD.map(f => f.proveedor_nombre))];
  const cssVars = getComputedStyle(document.documentElement);
  Chart.defaults.color = cssVars.getPropertyValue('--muted').trim();
  Chart.defaults.borderColor = cssVars.getPropertyValue('--border').trim();

  const datasets = proveedores.map((prov, idx) => {
    const color = PALETA_HISTORIAL[idx % PALETA_HISTORIAL.length];
    const porFecha = new Map();
    conUSD.filter(f => f.proveedor_nombre === prov).forEach(f => porFecha.set(f.fecha, f.precioUSD));
    return {
      label: prov,
      data: fechas.map(fch => porFecha.has(fch) ? porFecha.get(fch) : null),
      borderColor: color, backgroundColor: color, spanGaps: true,
      pointRadius: 4, pointHoverRadius: 6, borderWidth: 2, tension: .15,
    };
  });

  HIST_CHARTS[prefix] = new Chart(canvas.getContext('2d'), {
    type: 'line',
    data: { labels: fechas.map(fmt), datasets },
    options: {
      responsive: true, maintainAspectRatio: false,
      plugins: {
        legend: { display: proveedores.length > 1, position: 'bottom' },
        tooltip: { callbacks: { label: ctx => `${ctx.dataset.label}: U$S ${numFmt(ctx.raw, 3)}` } },
      },
      scales: { y: { ticks: { callback: v => 'U$S ' + numFmt(v, 2) } } },
    },
  });
}

function renderTablaHistorial(filas, prefix) {
  const tb = document.getElementById(`t-${prefix}-historial`);
  if (!tb) return;
  if (!filas.length) { tb.innerHTML = '<tr><td colspan="6" style="text-align:center;padding:18px;color:var(--muted)">Sin cotizaciones registradas para este artículo</td></tr>'; return; }
  const ordenadas = filas.slice().sort((a, b) => b.fecha.localeCompare(a.fecha)); // más reciente primero
  tb.innerHTML = ordenadas.map(f => {
    const precioOriginal = fmtMonto(f.precio_unitario, f.moneda);
    const precioUSD = f.precioUSD != null ? `U$S ${numFmt(f.precioUSD, 3)}` : '<span class="text-yellow">⚠️ sin T.C.</span>';
    const badges = [
      f.es_ganador ? '<span class="badge vigente">Ganador</span>' : '',
      f.confirmado ? '<span class="badge comp">Confirmado</span>' : '',
      f.alternativo ? `<span class="badge prov-alternativo" title="${escAttr(f.nota_alternativo || 'Cotización en otra medida/spec')}">🔀 Alternativo</span>` : '',
    ].filter(Boolean).join(' ');
    return `<tr>
      <td>${fmt(f.fecha)}</td>
      <td>${escAttr(f.solicitud_nombre)}</td>
      <td>${escAttr(f.proveedor_nombre)}</td>
      <td style="text-align:right">${precioOriginal}</td>
      <td style="text-align:right">${precioUSD}</td>
      <td>${badges || '–'}</td>
    </tr>`;
  }).join('');
}

function filtrarSugerenciasHistorial() {
  const input = document.getElementById('coth_buscar');
  const box = document.getElementById('coth_sug');
  if (!input || !box || !CODIGOS_CON_PRECIO) return;
  const q = norm(input.value.trim());
  if (!q) { box.style.display = 'none'; box.innerHTML = ''; return; }
  const coincidencias = [...CODIGOS_CON_PRECIO.entries()]
    .map(([cod_articulo, descripcion]) => ({ cod_articulo, descripcion }))
    .filter(a => norm(a.descripcion).includes(q) || norm(a.cod_articulo).includes(q))
    .slice(0, 20);
  if (!coincidencias.length) { box.style.display = 'none'; box.innerHTML = ''; return; }
  box.innerHTML = coincidencias.map(a => `<div class="ac-item" data-cod="${escAttr(a.cod_articulo)}" data-desc="${escAttr(a.descripcion)}">
    <strong>${escAttr(a.cod_articulo)}</strong> — ${escAttr(a.descripcion)}
  </div>`).join('');
  box.style.display = '';
}

function initAutocompleteHistorial() {
  const input = document.getElementById('coth_buscar');
  const box = document.getElementById('coth_sug');
  if (!input || !box) return;
  input.addEventListener('input', filtrarSugerenciasHistorial);
  input.addEventListener('focus', filtrarSugerenciasHistorial);
  box.addEventListener('mousedown', e => {
    const item = e.target.closest('.ac-item');
    if (!item) return;
    e.preventDefault();
    input.value = `${item.dataset.cod} — ${item.dataset.desc}`;
    box.style.display = 'none';
    seleccionarArticuloHistorial(item.dataset.cod, item.dataset.desc);
  });
  input.addEventListener('blur', () => setTimeout(() => { box.style.display = 'none'; }, 120));
}

export function init() {
  document.getElementById('cot_invitar_preferidos')?.addEventListener('click', invitarPreferidosActual);
  document.getElementById('cot_sumar_grupo')?.addEventListener('click', abrirSelectorGrupoCotizacion);
  document.getElementById('cotg_buscar')?.addEventListener('input', renderSelectorGrupoCotizacion);
  document.getElementById('cotg_confirmar')?.addEventListener('click', confirmarSelectorGrupoCotizacion);
  document.getElementById('cot_file')?.addEventListener('change', e => {
    const file = e.target.files[0];
    e.target.value = '';
    if (file) onArchivoCotizacion(file);
  });
  document.getElementById('cot_f_estado')?.addEventListener('change', renderLista);
  document.getElementById('cot_f_q')?.addEventListener('input', renderLista);

  document.getElementById('cot_det_volver')?.addEventListener('click', volverALista);
  document.getElementById('cot_det_nombre')?.addEventListener('blur', guardarNombreDetalle);
  document.getElementById('cot_det_toggle_estado')?.addEventListener('click', toggleEstadoCotizacion);
  document.getElementById('cot_f_ocultar_no_comprar')?.addEventListener('change', renderTablaComparativa);
  document.getElementById('cot_f_mostrar_confirmados')?.addEventListener('change', renderTablaComparativa);
  document.getElementById('cot_exportar')?.addEventListener('click', exportarParaCotizar);
  document.getElementById('cot_estimar_gasto')?.addEventListener('click', abrirModalEstimado);
  document.getElementById('cot_informe_reparto')?.addEventListener('click', emitirInformeReparto);
  document.getElementById('cot_f_grupo')?.addEventListener('change', renderTablaComparativa);
  document.getElementById('cot_f_nrosolic')?.addEventListener('change', renderTablaComparativa);
  document.getElementById('cot_tipo_cambio')?.addEventListener('input', () => {
    renderTablaComparativa();
    renderResumenProveedores();
  });
  // Recién al salir del campo (no en cada tecla, para no escribir a cada
  // dígito tipeado) se persiste el ganador automático de las filas con
  // monedas mezcladas que ahora sí se pueden comparar con este tipo de
  // cambio — mismas reglas de siempre (ganador_manual no se toca). Si se
  // borra el tipo de cambio, esas filas vuelven a quedar sin ganador
  // automático, consistente con no inventar una conversión sin TC.
  document.getElementById('cot_tipo_cambio')?.addEventListener('change', async () => {
    await Promise.all(ITEMS.filter(it => !it.ganador_manual).map(it => aplicarGanadorAutomatico(it.id)));
    renderTablaComparativa();
    renderResumenProveedores();
  });
  document.getElementById('cot_bulk_si')?.addEventListener('click', () => marcarComprarSeleccionados(true));
  document.getElementById('cot_bulk_no')?.addEventListener('click', () => marcarComprarSeleccionados(false));
  document.getElementById('cot_bulk_bloque_panol')?.addEventListener('click', () => aplicarBloqueSeleccionados('Pañol'));
  document.getElementById('cot_bulk_bloque_despacho')?.addEventListener('click', () => aplicarBloqueSeleccionados('Despacho'));
  document.getElementById('cot_bulk_bloque_gral')?.addEventListener('click', () => aplicarBloqueSeleccionados(''));
  document.getElementById('cot_agregar_item')?.addEventListener('click', abrirModalAgregarItem);
  document.getElementById('fCOTITEM')?.addEventListener('submit', guardarItemManual);
  document.getElementById('fALTERNATIVO')?.addEventListener('submit', confirmarAlternativo);
  document.getElementById('fCOTDEVOLUCION')?.addEventListener('submit', confirmarGenerarDevolucion);
  document.getElementById('coti_unidad')?.addEventListener('change', actualizarVisibilidadKgManual);
  initAutocompleteCatalogo();

  initAutocompleteInvitar();
  initDelegacionDetalle();
  initModalProveedor();
  initAutocompleteInvitarGlobal();
  initDelegacionPendientes();
  initAutocompleteHistorial();

  window.cotizaciones = { abrirDetalle };
}
