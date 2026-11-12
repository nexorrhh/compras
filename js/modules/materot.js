// ============================================================
// Módulo Materiales OT — seguimiento por OT del export de Capataz
// "Gestión personalizada de Ventas y Compras" (archivo real de ejemplo
// del usuario: MatxPro.xlsx, NO va al repo — mismo criterio que
// Excels/ y Cotizar.xlsx). Pedido explícito del usuario (2026-10-02),
// ver CLAUDE.md sección 13 para el detalle completo de la semántica de
// cada columna.
//
// Es una fuente de datos PROPIA, sin relación con el módulo OT (sección
// 10, que lee compras_cotizaciones_*) ni con Cotizaciones: el archivo
// trae, por OT y por artículo, todo el ciclo de vida de un pedido de
// Ingeniería — Cotizado (Presupuestos) → Planificado (Ingeniería,
// puede variar) → Solicitado (lo que Compras tiene pendiente de
// comprar) → Comprado → Asignado de stock → Recibido → Entregado — más
// un flag Estado (OK/DIF) que YA viene calculado por Capataz: se
// muestra tal cual, no se recalcula (mismo criterio de "no inventar"
// que el resto del tablero) — la regla de fondo que explicó el usuario
// es que no se puede entregar más de lo que se compró+recibió / asignó
// de stock, y Capataz ya hace esa cuenta por su cuenta.
//
// El archivo es una FOTO COMPLETA (no trae fecha por fila, no hay forma
// de hacer un reemplazo parcial por rango como en Órdenes de Compra) —
// cada carga reemplaza toda compras_materot_items, igual criterio que
// Stock (ver stock.js).
//
// Conversión a KGS: la primera versión de este módulo tenía que derivar
// un factor kg-por-unidad por artículo a mano, porque el archivo solo
// traía el kg equivalente de "Comprado" (KgsComprados). El usuario
// ajustó el reporte en Capataz (2026-10-02) y ahora el archivo trae el
// kg equivalente de CADA etapa (kg_cotiz, kg_plan, kg_solic,
// KgsComprados, kg_asig, kg_recibido, kg_entregado) — ya no hace falta
// derivar ni cargar ningún factor a mano, se usa directo el valor que
// ya calcula Capataz (mismo criterio de "no inventar" de siempre).
//
// Agrupación de "OT adicionales": el usuario confirmó que no hay ningún
// patrón en el número de OT que permita inferirlo solo (son
// correlativas simples, sin sufijo/letra) — es una relación que solo
// él conoce. Se carga a mano en compras_materot_ot_grupos (OT hija →
// OT madre) desde la sub-vista "Agrupar OT"; el resto del módulo agrupa
// los ítems de toda OT hija bajo su madre antes de mostrarlos.
// ============================================================
import { SB } from '../supabase-client.js';
import { toast, norm, txt, num, fetchAll, escAttr, fmt, obtenerHistoricoDolarCompleto } from '../utils.js';
import { animateContent, isDisclosureOpen, revealElement, setDisclosure, transitionViews } from '../motion.js';

let ITEMS = [];      // compras_materot_items, todas las filas
let GRUPOS = [];      // compras_materot_ot_grupos — [{n_ot_hija, n_ot_madre}]
let ARCHIVADAS = new Set(); // n_ot (OT efectiva) ya archivadas
let OT_INFO = new Map(); // n_ot -> {nombre_proyecto, cliente} — compras_materot_ot_info
let PRESUP_PRECIOS = new Map(); // `${n_ot}|${cod_articulo}` -> precio_usd — compras_materot_presupuesto_precios, ver 13.13

let OT_ACTUAL = null; // OT madre que se está viendo en el detalle; null = vista de tarjetas
let OT_TAB = 'resumen';
let MOSTRAR_ARCHIVADAS = false; // checkbox de "Por OT" — oculta archivadas por defecto

// Costo realizado — cruza cada artículo de Materiales OT contra el
// último precio ganador cargado en Cotizaciones para ese cod_articulo
// (cualquier solicitud, no solo las de esta OT). Lazy: recién se trae
// la primera vez que se abre la sub-pestaña "💰 Costo" de alguna OT, no
// en cada visita al módulo (ver 2026-10-22, pedido explícito del
// usuario — "por ahora lo mismo local, lo que tenemos").
let PRECIO_POR_ARTICULO = null; // cod_articulo -> {precio_unitario, moneda, umc, proveedor_nombre, fecha}

// Precio ganador de Cotizaciones, pero restringido a la misma OT —
// pedido explícito del usuario, 2026-10-24: "a veces algunos precios
// varían según la OT" (distinta cantidad, distinto momento, distinta
// negociación), así que si ESTA OT tuvo su propia solicitud de
// Cotizaciones para el artículo, ese precio pesa más que el genérico
// "más reciente de cualquier OT" de PRECIO_POR_ARTICULO. Se arma en el
// mismo cargarPreciosCotizaciones() (misma data, no una query aparte) —
// ver precioParaItem().
let PRECIO_POR_ARTICULO_OT = null; // `${cod_articulo}|${n_ot formateado}` -> {precio_unitario, moneda, umc, proveedor_nombre, fecha}

// Horas por OT — pedido explícito del usuario, 2026-10-22: sumar las horas
// cargadas en Capataz (vía el Tablero RRHH, tabla horas_ot_detalle — mismo
// proyecto Supabase que éste, sin credenciales nuevas) junto al resto del
// resumen de Costo. Primera versión confirmada con el usuario: solo horas
// por categoría (operación), sin convertir a pesos ni comparar contra
// presupuesto todavía (no existe ninguna fuente de eso en ningún tablero)
// — se suma en una vuelta futura. Mismo filtro que ya aplica el propio
// Tablero RRHH antes de totalizar (excluye horas anómalas >16h/día y
// personal mensual, que carga Capataz de forma inconsistente — ver
// horas-ot.js de ese proyecto), para que los números coincidan entre los
// dos tableros; reusa rrhh_puestos_config/empleados, ya presentes en este
// mismo proyecto (ver js/modules/flota-personal.js). Las OT "adicionales"
// se suman bajo su OT madre, igual que los kilos — comparando por N° de
// OT sin ceros, que es el formato que ya trae esta tabla. Lazy, igual
// criterio que PRECIO_POR_ARTICULO: recién se trae al abrir por primera
// vez la pestaña "💰 Costo".
let HORAS_POR_OT = null; // ot (formateado, sin ceros) -> Map(operación -> horas)

// Histórico completo del dólar oficial — para convertir cada costo en
// ARS al dólar del DÍA REAL en que se confirmó esa compra (no al de
// hoy). Pedido explícito del usuario, 2026-10-24: "si se compró el 10 de
// octubre tiene que tomar a ese día el valor dólar... no convertirlo al
// día de hoy porque si hoy subió el dólar me va a de la nada incrementar
// algo que no pagué". `obtenerHistoricoDolarCompleto()` (js/utils.js,
// compartida con Cotizaciones) ya viene completándose sola con los días
// recientes que falten — acá solo se copia a una variable local para
// poder consultarla de forma sincrónica dentro de calcularCosto() (mismo
// motivo que PRECIO_POR_ARTICULO/HORAS_POR_OT: se cargan async una vez,
// se leen sync en cada render).
let DOLAR_HISTORICO = null; // Map fecha -> {compra, venta}
async function cargarDolarHistoricoCompleto() {
  DOLAR_HISTORICO = await obtenerHistoricoDolarCompleto();
  return DOLAR_HISTORICO;
}

// Cotización vigente en una fecha puntual, con la misma regla de
// "último valor disponible hacia atrás" para fines de semana/feriados
// que ya usa obtenerDolarEnFecha() en utils.js (acá se reimplementa
// sobre la copia local en vez de llamar a esa función async, para poder
// usarla de forma sincrónica).
function dolarEnFecha(fechaISO) {
  if (!DOLAR_HISTORICO || !fechaISO) return null;
  if (DOLAR_HISTORICO.has(fechaISO)) return { fecha: fechaISO, ...DOLAR_HISTORICO.get(fechaISO) };
  let mejor = null;
  for (const f of DOLAR_HISTORICO.keys()) if (f <= fechaISO && (!mejor || f > mejor)) mejor = f;
  return mejor ? { fecha: mejor, ...DOLAR_HISTORICO.get(mejor) } : null;
}

const numFmt = (n, dec = 2) => Number(n || 0).toLocaleString('es-AR', { maximumFractionDigits: dec });
const SIMBOLO = m => m === 'USD' ? 'U$S' : '$';
const fmtMonto = (n, moneda) => SIMBOLO(moneda) + (moneda === 'USD' ? ' ' : '') + numFmt(n, 2);
const MESES_CORTO = { '01': 'Ene', '02': 'Feb', '03': 'Mar', '04': 'Abr', '05': 'May', '06': 'Jun', '07': 'Jul', '08': 'Ago', '09': 'Sep', '10': 'Oct', '11': 'Nov', '12': 'Dic' };
function setTxt(id, v) { const el = document.getElementById(id); if (el) el.textContent = v; }

// Veredicto en texto plano de "¿compramos caro o barato?" — pedido
// explícito del usuario (2026-11-06), viendo que el Desvío vs.
// presupuesto ya existía como número en dólares pero no decía con
// todas las letras si eso era bueno o malo ("tenés el precio cotizado
// y el comprado... pero no te dice si lo compraste barato o caro").
// Reusado por el Resumen y el Costo de cada OT puntual y por el
// panorama agregado del Dashboard, para que el mismo número siempre se
// lea con las mismas palabras/colores en todo el módulo.
//
// La tolerancia de ±5% es una excepción a propósito al criterio de
// "sin umbral de negocio" que ya usa el resto del tablero para el
// Desvío (%) crudo de la tabla línea por línea (ver CLAUDE.md 13.13,
// Cotizaciones 9.7) — ahí el número se muestra tal cual, sin opinar.
// Acá el objetivo es distinto: resumir un % continuo en un veredicto de
// 3 palabras para un panorama ejecutivo, y decir "compramos más caro"
// por una diferencia de centavos sería alarmar por ruido de redondeo/
// negociación normal, no por un desvío real.
const TOLERANCIA_DESVIO_PCT = 5;
// Cobertura mínima para animarse a dar un veredicto — caso real
// detectado 2026-11-11 (OT 582): con ~22% de cobertura, "Costo
// realizado"/"Desvío vs. presupuesto" daban un veredicto "compramos
// barato" que en realidad solo reflejaba que casi nada de lo comprado
// tenía precio para comparar (la mayoría se compró sin pasar por
// Cotizaciones), no un ahorro real. Por debajo de este umbral no se
// opina — se avisa que falta dato, mismo criterio de "no inventar".
const COBERTURA_MINIMA_VEREDICTO = 40;
// La peor (más baja) de varias coberturas — el veredicto no debe confiar en
// un desvío si CUALQUIERA de los dos lados de la comparación tiene poca
// cobertura, no solo "Costo real". Caso real OT 582 (2026-11-12): además
// del 21% de cobertura en Costo real, "Presupuestado" solo tenía precio
// cargado para 66 de 184 artículos (36%) — un total parcial que el usuario
// podía confundir con "el presupuesto completo de la OT". Los `null` (sin
// ese lado de la comparación todavía) se ignoran, no cuentan como "0%".
function peorCobertura(...pcts) {
  const validos = pcts.filter(p => p != null);
  return validos.length ? Math.min(...validos) : null;
}

function veredictoDesvio(desvioUSD, desvioPct, coberturaPct = null) {
  if (desvioPct == null) return { texto: '–', sub: 'Sin presupuesto cargado para comparar', color: '' };
  if (coberturaPct != null && coberturaPct < COBERTURA_MINIMA_VEREDICTO) {
    return {
      texto: '⚪ Dato insuficiente',
      sub: `Solo ${numFmt(coberturaPct, 0)}% de lo comprado tiene precio de Cotizaciones — el desvío no es confiable todavía`,
      color: 'var(--muted)',
    };
  }
  if (Math.abs(desvioPct) <= TOLERANCIA_DESVIO_PCT) {
    return { texto: '🟡 En línea con el presupuesto', sub: `${fmtMonto(desvioUSD, 'USD')} de diferencia (${desvioPct > 0 ? '+' : ''}${numFmt(desvioPct, 1)}%)`, color: 'var(--yellow)' };
  }
  if (desvioPct > 0) {
    return { texto: '🔴 Compramos más caro', sub: `+${fmtMonto(desvioUSD, 'USD')} (+${numFmt(desvioPct, 1)}%) sobre lo presupuestado`, color: 'var(--red)' };
  }
  return { texto: '🟢 Compramos más barato', sub: `${fmtMonto(desvioUSD, 'USD')} (${numFmt(desvioPct, 1)}%) por debajo de lo presupuestado`, color: 'var(--green)' };
}

// Presupuesto en precio por OT, cargado POR ARTÍCULO (ver CLAUDE.md
// 13.13) — pedido explícito del usuario tras probar la primera versión
// (un monto único por OT): "lo que yo quiero es poner por artículo los
// precios en USD a los que se cotizó, ese dato lo tengo". El precio se
// guarda directo en dólares — no hay conversión de por medio, a
// diferencia del monto único que sí necesitaba resolver una fecha/dólar
// (esa primera versión se descartó).
//
// Clave `(n_ot, cod_articulo)`: el `n_ot` es siempre la OT EFECTIVA
// (madre, la que se está viendo en el detalle) — el presupuesto es un
// documento por obra, no por cada N° de OT hija individual, mismo
// criterio que el archivado (13.6).
function precioPresupArticulo(ot, codArticulo) {
  const p = PRESUP_PRECIOS.get(`${ot}|${codArticulo}`);
  return p != null ? Number(p) : null;
}

// Unidad de referencia del presupuesto por artículo — **no siempre KG**
// (corregido 2026-11-02, caso real reportado por el usuario: bulonería
// mostraba "0 kg" en un ítem que nunca se pesa, lo cargado en
// U$S/kg contra 0 kg siempre da U$S 0, "no es representativo"). Un
// artículo que SÍ tiene un kg equivalente real en alguna etapa (perfiles/
// chapas/ángulos, medidos nativamente en MTS/MT2 pero con una
// conversión física real a peso — ver 13.2) sigue presupuestándose por
// KG, mismo criterio que el cruce con Cotizaciones (13.9, "siempre KG").
// Un artículo sin ningún kg en ninguna etapa (bulonería/consumibles
// contados por unidad o litro — Capataz directamente no calcula un peso
// para ellos) usa en cambio su cantidad y unidad NATIVAS
// (`cant_cotiz`/`comprado`/`cant_asig` + `ume`), igual que ya hace
// `cantidadParaCosto()` del lado de "Costo realizado" cuando el precio
// ganador no está cotizado en KGS.
function tieneKgEquivalente(it) {
  const k = kgsItem(it);
  return k.cotiz > 0 || k.plan > 0 || k.solic > 0 || k.comprado > 0 || k.asig > 0 || k.recibido > 0 || k.entregado > 0;
}

function cantidadesPresup(it) {
  if (tieneKgEquivalente(it)) {
    const k = kgsItem(it);
    return { cotiz: k.cotiz, comprado: k.comprado, asig: k.asig, unidad: 'KGS' };
  }
  return { cotiz: Number(it.cant_cotiz || 0), comprado: Number(it.comprado || 0), asig: Number(it.cant_asig || 0), unidad: it.ume || '' };
}

// Consolida los ítems de una OT (posiblemente agrupada con adicionales,
// ver 13.3) a una fila por artículo — necesario porque "Cotizado" viene
// estampado igual en cada N° de OT del grupo (ver kgCotizDedupTotal()
// más arriba) y no se puede sumar tal cual. `cotiz` se toma UNA sola vez
// por código (el mayor valor visto); `comprado`/`asig` sí se suman entre
// todas las filas de ese código, porque esos son datos reales y
// distintos por cada N° de OT. Usado por calcularPresupuesto()/
// calcularProyectado() para no inflar el presupuesto de una OT agrupada.
function consolidarCantidadesPorArticulo(items) {
  const porCodigo = new Map();
  for (const it of items) {
    const c = cantidadesPresup(it);
    const prev = porCodigo.get(it.cod_articulo);
    if (!prev) {
      porCodigo.set(it.cod_articulo, { cod_articulo: it.cod_articulo, cotiz: c.cotiz, comprado: c.comprado, asig: c.asig });
    } else {
      if (c.cotiz > prev.cotiz) prev.cotiz = c.cotiz;
      prev.comprado += c.comprado;
      prev.asig += c.asig;
    }
  }
  return [...porCodigo.values()];
}

// Total presupuestado de una OT: suma, por cada artículo con precio
// cargado, `cantidad cotizada × precio` (la cantidad que Presupuestos
// dijo que iba a necesitar, en KG o en la unidad nativa del artículo
// según corresponda — ver `cantidadesPresup()` — al precio que
// Presupuestos cotizó, las dos cosas vienen de la misma fuente) —
// mismo criterio de "no inventar" de siempre: un artículo sin precio
// cargado no entra en la suma, se cuenta aparte en `nSinPrecio` para
// que la cobertura quede visible.
function calcularPresupuesto(ot, items) {
  let totalUSD = 0, nConPrecio = 0, nSinPrecio = 0;
  for (const c of consolidarCantidadesPorArticulo(items)) {
    const precio = precioPresupArticulo(ot, c.cod_articulo);
    if (precio == null) { nSinPrecio++; continue; }
    nConPrecio++;
    totalUSD += c.cotiz * precio;
  }
  return { totalUSD, nConPrecio, nSinPrecio };
}

// "Costo proyectado total" — versión simplificada de un Estimate at
// Completion (EAC = AC + ETC): lo ya gastado/cubierto en esta OT (costo
// comprado + ahorro por stock asignado, ambos ya reales) más una
// estimación de lo que todavía falta cubrir (Cotizado − Comprado −
// Asignado, en KG o en unidad nativa según corresponda — ver
// `cantidadesPresup()`) valorizado al precio presupuestado por artículo —
// el mismo precio que ya se carga a mano, no uno nuevo. Un artículo
// pendiente sin precio presupuestado cargado no se estima (no se
// inventa un precio) y queda contado aparte en `nPendienteSinPrecio`,
// para que la proyección avise que está incompleta en vez de mostrar
// un total que parece cerrado sin estarlo.
function calcularProyectado(ot, items, costoUSD, ahorroUSD) {
  let pendienteUSD = 0, nPendienteConPrecio = 0, nPendienteSinPrecio = 0;
  for (const c of consolidarCantidadesPorArticulo(items)) {
    const faltante = c.cotiz - c.comprado - c.asig;
    if (faltante <= 0) continue;
    const precio = precioPresupArticulo(ot, c.cod_articulo);
    if (precio == null) { nPendienteSinPrecio++; continue; }
    nPendienteConPrecio++;
    pendienteUSD += faltante * precio;
  }
  return { totalUSD: costoUSD + ahorroUSD + pendienteUSD, pendienteUSD, nPendienteConPrecio, nPendienteSinPrecio };
}

// Precio unitario (U$S/kg) — texto libre, acepta coma decimal (mismo
// criterio que `guardarPrecio()` en Cotizaciones: es un número chico,
// no hace falta sacar puntos de miles como sí hacía falta para el
// monto único de la primera versión de este feature).
function parsePrecioUSD(v) {
  const t = (v || '').trim();
  if (!t) return null;
  const n = Number(t.replace(',', '.'));
  return isFinite(n) ? n : null;
}

// Capataz trae el N° de OT con ceros a la izquierda ("000000000596") —
// se muestra sin esos ceros ("596"). Solo se recorta si es puramente
// numérico.
function formatOT(ot) {
  if (!ot) return ot;
  return /^\d+$/.test(ot) ? String(parseInt(ot, 10)) : ot;
}

// ------------------------------------------------------------
// Parseo del Excel (export de Capataz — Gestión personalizada de
// Ventas y Compras, variante "por OT" — columnas distintas a las que
// usa Cotizaciones del mismo menú)
// ------------------------------------------------------------
function parseWorkbookMaterot(arrayBuffer, filename) {
  const wb = XLSX.read(arrayBuffer, { type: 'array', cellDates: true });
  const sheet = wb.Sheets[wb.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, cellDates: true, defval: null });
  if (!rows.length) return [];

  const header = rows[0].map(norm);
  const idx = name => header.indexOf(name);
  const col = {
    id: idx('ID'), idVproy: idx('ID_VPROY'), numero: idx('NUMERO'), version: idx('VERSION'),
    estadoProy: idx('ESTADO_PROY'), tOt: idx('T_OT'), nOt: idx('N_OT'), articulo: idx('COD_ARTICU'),
    agrupacion: idx('AGRUPACION'), desc: idx('DESCRIPCIO'), descAdic: idx('DESC_ADIC'), ume: idx('UME'),
    cotiz: idx('CANT_COTIZ'), kgCotiz: idx('KG_COTIZ'), plan: idx('CANT_PLAN'), kgPlan: idx('KG_PLAN'),
    solic: idx('CANT_SOLIC'), kgSolic: idx('KG_SOLIC'), comprado: idx('COMPRADO'),
    kgsComprados: idx('KGSCOMPRADOS'), asig: idx('CANT_ASIG'), kgAsig: idx('KG_ASIG'),
    recibido: idx('RECIBIDO'), kgRecibido: idx('KG_RECIBIDO'), entregado: idx('ENTREGADO'),
    kgEntregado: idx('KG_ENTREGADO'), estado: idx('ESTADO'),
  };
  for (const req of ['nOt', 'articulo']) {
    if (col[req] === -1) throw new Error(`No se encontró la columna esperada en el archivo (falta "${req}").`);
  }

  const out = [];
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    if (!r || r.every(c => c === null || c === '')) continue;
    const articulo = txt(r[col.articulo]);
    if (!articulo) continue;
    out.push({
      capataz_id: col.id >= 0 ? num(r[col.id]) : null,
      id_vproy: col.idVproy >= 0 ? num(r[col.idVproy]) : null,
      numero: col.numero >= 0 ? txt(r[col.numero]) : null,
      version: col.version >= 0 ? num(r[col.version]) : null,
      estado_proy: col.estadoProy >= 0 ? txt(r[col.estadoProy]) : null,
      t_ot: col.tOt >= 0 ? txt(r[col.tOt]) : null,
      n_ot: txt(r[col.nOt]),
      cod_articulo: articulo,
      agrupacion: col.agrupacion >= 0 ? txt(r[col.agrupacion]) : null,
      descripcion: col.desc >= 0 ? txt(r[col.desc]) : null,
      desc_adicional: col.descAdic >= 0 ? txt(r[col.descAdic]) : null,
      ume: col.ume >= 0 ? txt(r[col.ume]) : null,
      cant_cotiz: num(r[col.cotiz]),
      kg_cotiz: col.kgCotiz >= 0 ? num(r[col.kgCotiz]) : null,
      cant_plan: num(r[col.plan]),
      kg_plan: col.kgPlan >= 0 ? num(r[col.kgPlan]) : null,
      cant_solic: num(r[col.solic]),
      kg_solic: col.kgSolic >= 0 ? num(r[col.kgSolic]) : null,
      comprado: num(r[col.comprado]),
      kgs_comprados: num(r[col.kgsComprados]),
      cant_asig: num(r[col.asig]),
      kg_asig: col.kgAsig >= 0 ? num(r[col.kgAsig]) : null,
      recibido: num(r[col.recibido]),
      kg_recibido: col.kgRecibido >= 0 ? num(r[col.kgRecibido]) : null,
      entregado: num(r[col.entregado]),
      kg_entregado: col.kgEntregado >= 0 ? num(r[col.kgEntregado]) : null,
      estado: col.estado >= 0 ? txt(r[col.estado]) : null,
      archivo_origen: filename,
    });
  }
  return out;
}

async function cargarArchivo(file) {
  let filas;
  try {
    const buf = await file.arrayBuffer();
    filas = parseWorkbookMaterot(buf, file.name);
  } catch (e) {
    toast('No se pudo leer el archivo: ' + e.message, 'er');
    return;
  }
  if (!filas.length) { toast('No se encontraron filas en el archivo', 'er'); return; }

  const ots = new Set(filas.map(f => f.n_ot)).size;
  const dif = filas.filter(f => (f.estado || '').toUpperCase() === 'DIF').length;
  const ok = confirm(
    `Se leyeron ${filas.length} filas de ${ots} OT (${dif} con diferencia "DIF").\n\n` +
    `Esto REEMPLAZA todo lo cargado anteriormente en este módulo (es una foto completa, no un incremental).\n\n¿Continuar?`
  );
  if (!ok) return;

  const { error: delErr } = await SB.from('compras_materot_items').delete().not('id', 'is', null);
  if (delErr) { toast(delErr.message, 'er'); return; }

  const chunkSize = 500;
  for (let i = 0; i < filas.length; i += chunkSize) {
    const chunk = filas.slice(i, i + chunkSize);
    const { error } = await SB.from('compras_materot_items').insert(chunk);
    if (error) { toast('Error insertando: ' + error.message, 'er'); return; }
  }
  toast(`✓ ${filas.length} filas cargadas (${ots} OT)`);
  render('materot-cards');
}

// ------------------------------------------------------------
// Nombre de proyecto / cliente por OT — export de REFERENCIA aparte
// (distinto del de ítems, ver nota de cabecera y CLAUDE.md 13).
// Solo sirve para mostrar, no se cruza con ninguna otra tabla.
// ------------------------------------------------------------
function parseWorkbookOtInfo(arrayBuffer, filename) {
  const wb = XLSX.read(arrayBuffer, { type: 'array', cellDates: true });
  const sheet = wb.Sheets[wb.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, cellDates: true, defval: null });
  if (!rows.length) return [];

  const header = rows[0].map(norm);
  const idx = name => header.indexOf(name);
  const col = { nOt: idx('N_OT'), nombre: idx('NOMBRE'), cliente: idx('RAZON_SOCI'), fecha: idx('FECHA') };
  if (col.nOt === -1) throw new Error('No se encontró la columna esperada en el archivo (falta "n_ot").');

  // El mismo n_ot puede aparecer más de una vez (distintos presupuestos/
  // versiones a lo largo del tiempo) — se usa la fila de fecha más
  // reciente para quedarse con el nombre/cliente vigente.
  const porOT = new Map();
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    if (!r || r.every(c => c === null || c === '')) continue;
    const nOt = txt(r[col.nOt]);
    if (!nOt) continue;
    const fecha = col.fecha >= 0 && r[col.fecha] instanceof Date ? r[col.fecha].getTime() : 0;
    const previa = porOT.get(nOt);
    if (previa && previa.fecha >= fecha) continue;
    porOT.set(nOt, {
      n_ot: nOt,
      nombre_proyecto: col.nombre >= 0 ? txt(r[col.nombre]) : null,
      cliente: col.cliente >= 0 ? txt(r[col.cliente]) : null,
      archivo_origen: filename,
      fecha,
    });
  }
  return [...porOT.values()].map(({ fecha, ...resto }) => resto);
}

async function cargarArchivoInfo(file) {
  let filas;
  try {
    const buf = await file.arrayBuffer();
    filas = parseWorkbookOtInfo(buf, file.name);
  } catch (e) {
    toast('No se pudo leer el archivo: ' + e.message, 'er');
    return;
  }
  if (!filas.length) { toast('No se encontraron filas en el archivo', 'er'); return; }

  const ok = confirm(
    `Se leyeron nombres de proyecto/cliente para ${filas.length} OT.\n\n` +
    `Esto REEMPLAZA todos los nombres cargados anteriormente.\n\n¿Continuar?`
  );
  if (!ok) return;

  const { error: delErr } = await SB.from('compras_materot_ot_info').delete().not('n_ot', 'is', null);
  if (delErr) { toast(delErr.message, 'er'); return; }

  const chunkSize = 500;
  for (let i = 0; i < filas.length; i += chunkSize) {
    const chunk = filas.slice(i, i + chunkSize);
    const { error } = await SB.from('compras_materot_ot_info').insert(chunk);
    if (error) { toast('Error insertando: ' + error.message, 'er'); return; }
  }
  toast(`✓ Nombres cargados para ${filas.length} OT`);
  await cargarTodo();
  if (OT_ACTUAL !== null) renderDetalle(); else renderCards();
}

// ------------------------------------------------------------
// Carga de datos
// ------------------------------------------------------------
async function cargarTodo() {
  // Las tablas base (ítems/grupos/archivadas) son las que el resto del
  // módulo necesita sí o sí para poder mostrar algo — un error ahí sí
  // corta todo. `compras_materot_ot_info` y `compras_materot_presupuesto_precios`
  // son referencias ADICIONALES (nombre de proyecto, presupuesto por
  // artículo): si a alguna de las dos le falta correr su migración
  // (`sql/023_materot_ot_info.sql`/`sql/031_materot_presupuesto.sql`) en
  // la base real, no tiene que tumbar el refresco de todo lo demás —
  // caso real (2026-11-02): una carga de Excel exitosa quedaba sin
  // reflejarse en pantalla porque la consulta a la tabla de presupuesto,
  // que todavía no existía, hacía abortar `cargarTodo()` entero antes de
  // llegar a actualizar ITEMS/GRUPOS/ARCHIVADAS.
  const [{ data: items, error: e1 }, { data: grupos, error: e2 }, { data: arch, error: e3 }, infoRes, presupRes] = await Promise.all([
    fetchAll(() => SB.from('compras_materot_items').select('*')),
    SB.from('compras_materot_ot_grupos').select('*').then(r => r),
    SB.from('compras_materot_ot_archivadas').select('n_ot').then(r => r),
    fetchAll(() => SB.from('compras_materot_ot_info').select('*')),
    fetchAll(() => SB.from('compras_materot_presupuesto_precios').select('*')),
  ]);
  const error = e1 || e2 || e3;
  if (error) { toast(error.message, 'er'); return; }
  ITEMS = items || [];
  GRUPOS = grupos || [];
  ARCHIVADAS = new Set((arch || []).map(a => a.n_ot));
  if (infoRes.error) toast('Nombre de proyecto/cliente por OT no disponible: ' + infoRes.error.message, 'er');
  OT_INFO = new Map((infoRes.data || []).map(i => [i.n_ot, i]));
  if (presupRes.error) toast('Presupuesto por artículo no disponible: ' + presupRes.error.message, 'er');
  PRESUP_PRECIOS = new Map((presupRes.data || []).map(p => [`${p.n_ot}|${p.cod_articulo}`, p.precio_usd]));
}

const esArchivada = ot => ARCHIVADAS.has(ot);

// ------------------------------------------------------------
// Agrupación OT hija → madre
// ------------------------------------------------------------
function mapaMadres() {
  return new Map(GRUPOS.map(g => [g.n_ot_hija, g.n_ot_madre]));
}

// Mismo mapaMadres() pero con las claves/valores formateados (sin ceros a
// la izquierda) — es el formato en el que horas_ot_detalle.ot ya viene
// guardado (ver cargarHorasPorOT()), a diferencia de compras_materot_items
// .n_ot que conserva los ceros.
function mapaMadresFormateado() {
  const m = mapaMadres();
  const out = new Map();
  for (const [hija, madre] of m) out.set(formatOT(hija), formatOT(madre));
  return out;
}

function otEfectiva(nOt, madres) {
  const ot = (nOt || '').trim();
  return madres.get(ot) || ot;
}

function agruparPorOTMadre() {
  const madres = mapaMadres();
  const grupos = new Map();
  for (const it of ITEMS) {
    const ot = otEfectiva(it.n_ot, madres);
    if (!grupos.has(ot)) grupos.set(ot, []);
    grupos.get(ot).push(it);
  }
  return grupos;
}

// ------------------------------------------------------------
// Conversión a KGS — ver nota de cabecera. Capataz ya trae el kg
// equivalente de cada etapa, no hace falta derivar ni cargar nada.
// ------------------------------------------------------------
function kgsItem(item) {
  return {
    cotiz: Number(item.kg_cotiz || 0),
    plan: Number(item.kg_plan || 0),
    solic: Number(item.kg_solic || 0),
    comprado: Number(item.kgs_comprados || 0),
    asig: Number(item.kg_asig || 0),
    recibido: Number(item.kg_recibido || 0),
    entregado: Number(item.kg_entregado || 0),
  };
}

// Capataz exporta "Cotizado" (kg_cotiz/cant_cotiz) como un dato A NIVEL
// DE OBRA completa, no por cada N° de OT — confirmado contra datos
// reales (2026-11-11, OT 582): 66 de los 69 artículos que comparten la
// madre y sus 3 adicionales traen el MISMO kg_cotiz, estampado igual en
// las 4 filas, mientras que Comprado/Asignado sí difieren fila a fila
// (son transacciones reales por OT). Sumar Cotizado tal cual, una vez
// por cada N° de OT del grupo (como se hacía antes), infla el
// presupuesto en kg por un factor igual a la cantidad de OT agrupadas —
// y con él, todo lo que depende de "Cotizado": Desvío, Presupuestado,
// Proyectado, el gráfico por rubro y la tabla de desvíos. Por eso
// Cotizado se cuenta UNA sola vez por artículo (el mayor valor visto,
// por si alguna vez difiriera levemente) en vez de sumarse por fila.
function kgCotizDedupTotal(items) {
  const porCodigo = new Map();
  for (const it of items) {
    const v = Number(it.kg_cotiz || 0);
    if (v === 0) continue;
    if (v > (porCodigo.get(it.cod_articulo) || 0)) porCodigo.set(it.cod_articulo, v);
  }
  let total = 0;
  for (const v of porCodigo.values()) total += v;
  return total;
}

function sumarKg(items) {
  const tot = { cotiz: 0, plan: 0, solic: 0, comprado: 0, asig: 0, recibido: 0, entregado: 0 };
  for (const it of items) {
    const k = kgsItem(it);
    for (const campo of Object.keys(tot)) tot[campo] += k[campo];
  }
  tot.cotiz = kgCotizDedupTotal(items);
  return { tot };
}

// Un ítem "sin movimiento" tiene las 7 cantidades en KGS en cero — caso
// real (2026-10-22, archivo MP.xlsx): Capataz lista, para cada OT, todo
// un catálogo de variantes posibles del rubro (ej. decenas de arandelas)
// aunque esa obra puntual no haya necesitado la mayoría — ~50% de las
// filas de cualquier archivo real quedan así. No es un error de carga
// (se confirmó comparando el Excel crudo contra lo ya guardado, fila por
// fila, byte a byte) — es ruido de catálogo que convenía poder ocultar.
function tieneMovimiento(it) {
  const k = kgsItem(it);
  return Object.values(k).some(v => v !== 0);
}

// `agrupacion` (el rubro — CHAPAS/PERFIL/ANGULO/BULONE/etc., ver
// CLAUDE.md 13) ya se parseaba y guardaba desde el principio, pero
// ningún gráfico ni filtro lo usaba todavía — "qué más se puede armar
// con esta información" (pedido del usuario, 2026-10-22).
function kgPorRubro(items, campo = 'comprado') {
  const porRubro = new Map();
  for (const it of items) {
    const rubro = it.agrupacion || '(Sin rubro)';
    const kg = kgsItem(it)[campo];
    porRubro.set(rubro, (porRubro.get(rubro) || 0) + kg);
  }
  return porRubro;
}

// Cotizado vs. Cubierto (comprado+asignado) por rubro — el "presupuesto
// en kg" de Presupuestos contra lo que realmente se terminó usando, para
// ver de un vistazo en qué rubros la OT se desvió más. Ver CLAUDE.md
// sección 13.10 ("Resumen enriquecido").
function kgPorRubroMulti(items) {
  // Cotizado se consolida por artículo antes de sumar por rubro — igual
  // motivo que kgCotizDedupTotal()/consolidarCantidadesPorArticulo() más
  // arriba: en una OT con adicionales, el mismo artículo (y su rubro)
  // repite el mismo kg_cotiz en cada N° de OT del grupo.
  const porCodigo = new Map();
  for (const it of items) {
    const rubro = it.agrupacion || '(Sin rubro)';
    const k = kgsItem(it);
    const prev = porCodigo.get(it.cod_articulo);
    if (!prev) porCodigo.set(it.cod_articulo, { rubro, cotiz: k.cotiz, cubierto: k.comprado + k.asig });
    else {
      if (k.cotiz > prev.cotiz) prev.cotiz = k.cotiz;
      prev.cubierto += k.comprado + k.asig;
    }
  }
  const m = new Map();
  for (const { rubro, cotiz, cubierto } of porCodigo.values()) {
    const cur = m.get(rubro) || { cotiz: 0, cubierto: 0 };
    cur.cotiz += cotiz;
    cur.cubierto += cubierto;
    m.set(rubro, cur);
  }
  return m;
}

function renderBarrasCotizadoVsCubierto(canvasId, items, topN = 8) {
  const porRubro = kgPorRubroMulti(items);
  const datos = [...porRubro.entries()]
    .filter(([, v]) => v.cotiz > 0 || v.cubierto > 0)
    .sort((a, b) => (b[1].cotiz + b[1].cubierto) - (a[1].cotiz + a[1].cubierto))
    .slice(0, topN);
  renderChart(canvasId, canvasId, {
    type: 'bar',
    data: {
      labels: datos.map(d => d[0]),
      datasets: [
        { label: 'Cotizado', data: datos.map(d => d[1].cotiz), backgroundColor: chartColor('--chart-4', '#64748b'), borderRadius: 4 },
        { label: 'Cubierto', data: datos.map(d => d[1].cubierto), backgroundColor: chartColor('--chart-1', '#6366f1'), borderRadius: 4 },
      ],
    },
    options: {
      indexAxis: 'y', responsive: true, maintainAspectRatio: false,
      plugins: { legend: { position: 'bottom' }, tooltip: { callbacks: { label: ctx => `${ctx.dataset.label}: ${numFmt(ctx.raw)} KGS` } } },
      scales: { x: { ticks: { callback: v => numFmt(v) } } },
    },
  });
}

// Artículos donde Cubierto (comprado+asignado) más se aleja de lo que
// Presupuestos cotizó en kg — pensado para afinar la próxima cotización,
// no para "corregir" nada acá. `tieneMovimiento()` descarta el ruido de
// catálogo (ver sección 13.5) antes de comparar.
function topDesvios(items, topN = 8) {
  // Consolidado por artículo antes de calcular el desvío — en una OT con
  // adicionales, el mismo artículo aparecería 2-3 veces (una por N° de
  // OT del grupo) con el mismo Cotizado repetido, mismo motivo que
  // kgCotizDedupTotal()/kgPorRubroMulti() más arriba.
  const porCodigo = new Map();
  for (const it of items.filter(tieneMovimiento)) {
    const k = kgsItem(it);
    const prev = porCodigo.get(it.cod_articulo);
    if (!prev) porCodigo.set(it.cod_articulo, { it, cotiz: k.cotiz, cubierto: k.comprado + k.asig });
    else {
      if (k.cotiz > prev.cotiz) prev.cotiz = k.cotiz;
      prev.cubierto += k.comprado + k.asig;
    }
  }
  return [...porCodigo.values()]
    .map(f => {
      const desvioKg = f.cubierto - f.cotiz;
      const desvioPct = f.cotiz > 0 ? (desvioKg / f.cotiz * 100) : null;
      return { ...f, desvioKg, desvioPct };
    })
    .filter(f => f.cotiz > 0 || f.cubierto > 0)
    .sort((a, b) => Math.abs(b.desvioKg) - Math.abs(a.desvioKg))
    .slice(0, topN);
}

function renderTablaDesvios(tbodyId, items) {
  const tbody = document.getElementById(tbodyId);
  if (!tbody) return;
  const filas = topDesvios(items);
  tbody.innerHTML = filas.length ? filas.map(f => {
    const color = f.desvioKg > 0.01 ? 'var(--red)' : (f.desvioKg < -0.01 ? 'var(--green)' : 'var(--muted)');
    const signo = f.desvioKg > 0 ? '+' : '';
    const pctTxt = f.desvioPct == null ? '–' : `${f.desvioPct > 0 ? '+' : ''}${Math.round(f.desvioPct)}%`;
    return `<tr>
      <td>${escAttr(f.it.cod_articulo)}</td>
      <td>${escAttr(f.it.descripcion || '')}</td>
      <td>${escAttr(f.it.agrupacion || '–')}</td>
      <td style="text-align:right">${numFmt(f.cotiz)}</td>
      <td style="text-align:right">${numFmt(f.cubierto)}</td>
      <td style="text-align:right;color:${color};font-weight:600">${signo}${numFmt(f.desvioKg)}</td>
      <td style="text-align:right;color:${color}">${pctTxt}</td>
    </tr>`;
  }).join('') : `<tr><td colspan="7" style="text-align:center;padding:18px;color:var(--muted)">Sin datos suficientes para comparar (ningún artículo con Cotizado o Cubierto cargado)</td></tr>`;
}

// ------------------------------------------------------------
// Costo realizado — cruza por cod_articulo contra Cotizaciones. Ver
// nota de PRECIO_POR_ARTICULO más arriba y CLAUDE.md sección 13.9.
// ------------------------------------------------------------
async function cargarPreciosCotizaciones() {
  if (PRECIO_POR_ARTICULO) return PRECIO_POR_ARTICULO;
  const [{ data: items, error: e1 }, { data: precios, error: e2 }, { data: cots, error: e3 }, { data: provs, error: e4 }] = await Promise.all([
    fetchAll(() => SB.from('compras_cotizaciones_items').select('id,cotizacion_id,cod_articulo,umc,ganador_proveedor_id,n_ot,confirmado_en')),
    fetchAll(() => SB.from('compras_cotizaciones_precios').select('item_id,proveedor_id,precio_unitario,moneda')),
    fetchAll(() => SB.from('compras_cotizaciones').select('id,created_at')),
    fetchAll(() => SB.from('compras_proveedores').select('id,nombre')),
  ]);
  const error = e1 || e2 || e3 || e4;
  if (error) { toast(error.message, 'er'); PRECIO_POR_ARTICULO = new Map(); PRECIO_POR_ARTICULO_OT = new Map(); return PRECIO_POR_ARTICULO; }

  const precioPorClave = new Map((precios || []).map(p => [`${p.item_id}|${p.proveedor_id}`, p]));
  const fechaCot = new Map((cots || []).map(c => [c.id, c.created_at || '']));
  const nombreProv = new Map((provs || []).map(p => [p.id, p.nombre]));

  // Un mismo artículo puede haberse cotizado varias veces, en distintas
  // solicitudes — se toma el precio de la cotización más reciente (por
  // fecha de creación de la solicitud) que tenga un ganador con precio
  // cargado, no un promedio ni el más bajo histórico (mismo criterio de
  // "no inventar" de siempre: es el dato real más actual que hay). Esto
  // da el mapa GENÉRICO (cualquier OT); en paralelo se arma uno POR OT
  // (mismo criterio de "más reciente"), para artículos cuyo precio varía
  // según la OT (ver nota de PRECIO_POR_ARTICULO_OT).
  const mapa = new Map();
  const mapaPorOT = new Map();
  for (const it of (items || [])) {
    if (!it.ganador_proveedor_id) continue;
    const precio = precioPorClave.get(`${it.id}|${it.ganador_proveedor_id}`);
    if (!precio || precio.precio_unitario == null) continue;
    const fecha = fechaCot.get(it.cotizacion_id) || '';
    // Fecha a usar para convertir a dólares con el TC de ESE día (ver
    // dolarEnFecha()): la real de cuando se confirmó la compra si existe
    // (confirmado_en, sección 14.1), o si no — ítem todavía no
    // confirmado, o de antes de que existiera esa columna — la fecha de
    // creación de la solicitud como aproximación (mismo criterio de
    // backfill que ya usa Consolidado de Compras, ver 14.1).
    const fechaCompra = (it.confirmado_en || fecha || '').slice(0, 10) || null;
    const info = {
      precio_unitario: Number(precio.precio_unitario),
      moneda: precio.moneda,
      umc: it.umc,
      proveedor_nombre: nombreProv.get(it.ganador_proveedor_id) || '(?)',
      fecha,
      fechaCompra,
    };
    const actual = mapa.get(it.cod_articulo);
    if (!actual || fecha > actual.fecha) mapa.set(it.cod_articulo, info);

    const otF = formatOT((it.n_ot || '').trim());
    if (otF) {
      const clave = `${it.cod_articulo}|${otF}`;
      const actualOT = mapaPorOT.get(clave);
      if (!actualOT || fecha > actualOT.fecha) mapaPorOT.set(clave, info);
    }
  }
  PRECIO_POR_ARTICULO = mapa;
  PRECIO_POR_ARTICULO_OT = mapaPorOT;
  return mapa;
}

// Mismo artículo del mismo catálogo de Capataz, así que la unidad de
// compra debería coincidir entre los dos módulos — si no coincide, no
// se inventa una conversión, se marca aparte (ver renderCosto()).
function unidadesCompatibles(a, b) {
  return (a || '').trim().toUpperCase() === (b || '').trim().toUpperCase();
}

// Ver nota de HORAS_POR_OT más arriba y CLAUDE.md sección 13.9 (horas).
function normPuesto(s) { return (s || '').trim().toUpperCase(); }

async function cargarHorasPorOT() {
  if (HORAS_POR_OT) return HORAS_POR_OT;
  const [{ data: filas, error: e1 }, { data: config, error: e2 }, { data: emps, error: e3 }] = await Promise.all([
    fetchAll(() => SB.from('horas_ot_detalle').select('ot,legajo,empresa,operacion,horas').eq('anomalo', false).not('ot', 'is', null)),
    fetchAll(() => SB.from('rrhh_puestos_config').select('desc_puesto,tipo')),
    fetchAll(() => SB.from('empleados').select('legajo,empresa,desc_puesto')),
  ]);
  const error = e1 || e2 || e3;
  if (error) { toast(error.message, 'er'); HORAS_POR_OT = new Map(); return HORAS_POR_OT; }

  // Mismo criterio que tipoPuesto()/obtenerClasificacionPuestos() del
  // Tablero RRHH (data/clasificacion-puestos.js): un puesto sin fila en
  // rrhh_puestos_config queda "sin_asignar" — solo se excluye 'mensual'.
  const tipoPorPuesto = new Map((config || []).map(c => [normPuesto(c.desc_puesto), c.tipo]));
  const puestoPorEmpleado = new Map((emps || []).map(e => [`${e.empresa}|${e.legajo}`, e.desc_puesto]));
  const esMensual = (empresa, legajo) => {
    const puesto = puestoPorEmpleado.get(`${empresa}|${legajo}`);
    return (tipoPorPuesto.get(normPuesto(puesto)) || 'sin_asignar') === 'mensual';
  };

  const madresF = mapaMadresFormateado();
  const mapa = new Map();
  for (const f of (filas || [])) {
    if (esMensual(f.empresa, f.legajo)) continue;
    const ot = madresF.get(f.ot) || f.ot;
    const categoria = f.operacion || '(Sin categoría)';
    if (!mapa.has(ot)) mapa.set(ot, new Map());
    const porCategoria = mapa.get(ot);
    porCategoria.set(categoria, (porCategoria.get(categoria) || 0) + Number(f.horas || 0));
  }
  HORAS_POR_OT = mapa;
  return mapa;
}

// Cotizaciones cotiza perfiles/chapas/ángulos por KG (ver CLAUDE.md 9.1)
// aunque Materiales OT los mida nativamente en MTS/MT2 — son el mismo
// peso físico, no dos unidades distintas, y Materiales OT ya trae ese
// kg equivalente para cada etapa (kgsItem(), ver 13.2). Por eso, cuando
// el precio ganador está cotizado en KGS, se usa siempre el equivalente
// en kg del ítem (sin importar en qué unidad lo mida esta OT) — recién
// si el precio está en otra unidad (UNI/LTS, ej. bulonería/pintura) se
// exige que coincida con la unidad nativa del ítem, como antes. Pedido
// explícito del usuario, 2026-10-22 ("siempre se tiene que tomar el KG
// como unidad de medida").
function cantidadParaCosto(it, precioInfo) {
  if ((precioInfo.umc || '').trim().toUpperCase() === 'KGS') {
    const k = kgsItem(it);
    return { comprado: k.comprado, asig: k.asig, unidad: 'KGS' };
  }
  if (!unidadesCompatibles(it.ume, precioInfo.umc)) return null;
  return { comprado: Number(it.comprado || 0), asig: Number(it.cant_asig || 0), unidad: it.ume || '' };
}

// Precio a usar para UN ítem puntual: primero el precio ganador que haya
// salido de una solicitud de Cotizaciones para la MISMA OT (más reciente
// si hubo más de una), y solo si no hay ninguno, el genérico más reciente
// de cualquier OT (PRECIO_POR_ARTICULO). Ver nota de PRECIO_POR_ARTICULO_OT
// más arriba — pedido explícito del usuario, 2026-10-24.
function precioParaItem(it) {
  const otF = formatOT((it.n_ot || '').trim());
  if (otF && PRECIO_POR_ARTICULO_OT) {
    const porOT = PRECIO_POR_ARTICULO_OT.get(`${it.cod_articulo}|${otF}`);
    if (porOT) return { info: porOT, especifico: true };
  }
  const global = PRECIO_POR_ARTICULO?.get(it.cod_articulo);
  return global ? { info: global, especifico: false } : null;
}

// Valoriza una lista de ítems contra Cotizaciones — "Costo realizado"
// (Comprado × precio) y "Ahorro por stock asignado" (Asignado × precio),
// convertido TODO a dólares (pedido explícito del usuario, 2026-10-24:
// "la idea es que me traiga todo en dólares porque me trae pesos más
// dólares") — un precio en USD se usa tal cual, uno en ARS se divide por
// el dólar oficial del DÍA en que se confirmó esa compra (`dolarEnFecha
// (precioInfo.fechaCompra)`, nunca el de hoy: "si se compró el 10 de
// octubre tiene que tomar a ese día el valor dólar... no convertirlo al
// día de hoy porque si hoy subió el dólar me va a de la nada incrementar
// algo que no pagué"). Si no hay cotización del dólar para esa fecha
// (DOLAR_HISTORICO no cargado tan atrás todavía), el ítem queda "sin
// tipo de cambio" en vez de inventar una conversión — mismo criterio de
// "no inventar" de siempre. Extraída de renderCosto() para que el
// Resumen la reuse sin duplicar la lógica (ver renderResumenOT()).
// Llamar solo si PRECIO_POR_ARTICULO ya está cargado.
function calcularCosto(items) {
  let costoUSD = 0, ahorroUSD = 0;
  let nValorizados = 0, nSinPrecio = 0, nSinTipoCambio = 0;
  const filas = items.map(it => {
    const encontrado = precioParaItem(it);
    const precioInfo = encontrado?.info || null;
    const cant = precioInfo ? cantidadParaCosto(it, precioInfo) : null;
    if (!precioInfo || !cant) {
      nSinPrecio++;
      return { it, precioInfo: null, motivo: precioInfo ? 'unidad distinta' : 'sin cotización' };
    }
    const precioEspecifico = encontrado.especifico;
    const costoComprado = cant.comprado * precioInfo.precio_unitario;
    const ahorroStock = cant.asig * precioInfo.precio_unitario;

    let costoCompradoUSD, ahorroStockUSD, tcUsado = null;
    if (precioInfo.moneda === 'USD') {
      costoCompradoUSD = costoComprado;
      ahorroStockUSD = ahorroStock;
    } else {
      tcUsado = dolarEnFecha(precioInfo.fechaCompra);
      if (tcUsado) {
        costoCompradoUSD = costoComprado / tcUsado.venta;
        ahorroStockUSD = ahorroStock / tcUsado.venta;
      }
    }
    if (costoCompradoUSD == null) {
      nSinTipoCambio++;
      return { it, precioInfo, cant, costoComprado, ahorroStock, precioEspecifico, sinTipoCambio: true };
    }
    nValorizados++;
    costoUSD += costoCompradoUSD;
    ahorroUSD += ahorroStockUSD;
    return { it, precioInfo, cant, costoComprado, ahorroStock, precioEspecifico, costoCompradoUSD, ahorroStockUSD, tcUsado };
  });
  return { filas, costoUSD, ahorroUSD, nValorizados, nSinPrecio, nSinTipoCambio };
}

// Agrupa el costo comprado en USD (de calcularCosto().filas) por una
// clave a elección (rubro, proveedor...). Devuelve un Map con una única
// clave 'USD' (en vez de una por moneda, como antes de convertir todo a
// un solo valor) para poder seguir reusando renderGrupoPorMoneda() tal
// cual sin tocarla. Solo considera filas efectivamente convertidas.
function agruparCostoPor(filas, keyFn) {
  const mapaUSD = new Map();
  for (const f of filas) {
    if (f.costoCompradoUSD == null) continue;
    const key = keyFn(f);
    mapaUSD.set(key, (mapaUSD.get(key) || 0) + f.costoCompradoUSD);
  }
  return mapaUSD.size ? new Map([['USD', mapaUSD]]) : new Map();
}

// Pinta un `.chart-card` por clave presente en `porMonedaMap` dentro de
// `containerId` (un <div class="charts-grid"> vacío) — con todo ya
// convertido a USD (ver agruparCostoPor()) siempre es un solo gráfico,
// pero se mantiene genérica (ya la usaban "Costo por rubro"/"Top
// proveedores" con una clave por moneda) para no tener que reescribirla.
function renderGrupoPorMoneda(containerId, titulo, porMonedaMap, color, topN = 8) {
  const cont = document.getElementById(containerId);
  if (!cont) return;
  const monedas = [...porMonedaMap.keys()];
  // Si la OT anterior tenía más monedas que esta (ej. ARS+USD -> solo ARS),
  // el canvas de la moneda que ya no aparece se va a borrar del DOM al
  // reemplazar innerHTML — hay que destruir su Chart.js acá, si no queda
  // una instancia huérfana en CHARTS apuntando a un canvas ya removido.
  for (const key of Object.keys(CHARTS)) {
    if (key.startsWith(`${containerId}_`) && !monedas.includes(key.slice(containerId.length + 1))) {
      CHARTS[key].destroy();
      delete CHARTS[key];
    }
  }
  if (!monedas.length) { cont.innerHTML = ''; return; }
  cont.innerHTML = monedas.map(m => `<div class="chart-card"><h3>${escAttr(titulo)} (${escAttr(m)})</h3><div class="chart-wrap"><canvas id="${containerId}_${m}"></canvas></div></div>`).join('');
  for (const m of monedas) {
    const datos = [...porMonedaMap.get(m).entries()].sort((a, b) => b[1] - a[1]).slice(0, topN);
    renderChart(`${containerId}_${m}`, `${containerId}_${m}`, {
      type: 'bar',
      data: { labels: datos.map(d => d[0]), datasets: [{ data: datos.map(d => d[1]), backgroundColor: color, borderRadius: 4 }] },
      options: {
        indexAxis: 'y', responsive: true, maintainAspectRatio: false,
        plugins: { legend: { display: false }, tooltip: { callbacks: { label: ctx => fmtMonto(ctx.raw, m) } } },
        scales: { x: { ticks: { callback: v => numFmt(v) } } },
      },
    });
  }
}

// Horas cargadas para una OT, por categoría — extraída de renderHorasOT()
// para que el Resumen la reuse. Llamar solo si HORAS_POR_OT ya está
// cargado.
function calcularHoras(ot) {
  const porCategoria = HORAS_POR_OT.get(formatOT(ot)) || new Map();
  const filas = [...porCategoria.entries()].sort((a, b) => b[1] - a[1]);
  const total = filas.reduce((s, [, h]) => s + h, 0);
  return { porCategoria, filas, total };
}

function renderBarrasHoras(canvasId, horasData, topN = 8) {
  const datos = horasData.filas.slice(0, topN);
  renderChart(canvasId, canvasId, {
    type: 'bar',
    data: { labels: datos.map(d => d[0]), datasets: [{ data: datos.map(d => d[1]), backgroundColor: chartColor('--chart-3', '#f59e0b'), borderRadius: 4 }] },
    options: {
      indexAxis: 'y', responsive: true, maintainAspectRatio: false,
      plugins: { legend: { display: false }, tooltip: { callbacks: { label: ctx => `${numFmt(ctx.raw, 1)}h` } } },
      scales: { x: { ticks: { callback: v => numFmt(v) } } },
    },
  });
}

function estadisticasOT(items) {
  const { tot } = sumarKg(items);
  const nOK = items.filter(it => (it.estado || '').toUpperCase() === 'OK').length;
  const nDIF = items.filter(it => (it.estado || '').toUpperCase() === 'DIF').length;
  return { tot, nOK, nDIF, nItems: items.length };
}

// ------------------------------------------------------------
// Gráficos (Chart.js — mismo criterio de tema que el resto del
// tablero, ver CLAUDE.md sección 11)
// ------------------------------------------------------------
const CHARTS = {};
function chartColor(token, fallback) {
  return getComputedStyle(document.documentElement).getPropertyValue(token).trim() || fallback;
}

function renderChart(key, canvasId, config) {
  const canvas = document.getElementById(canvasId);
  if (!canvas || typeof Chart === 'undefined') return;
  if (CHARTS[key]) CHARTS[key].destroy();
  CHARTS[key] = new Chart(canvas.getContext('2d'), config);
}

function aplicarTemaChart() {
  if (typeof Chart === 'undefined') return;
  const cssVars = getComputedStyle(document.documentElement);
  Chart.defaults.color = cssVars.getPropertyValue('--muted').trim();
  Chart.defaults.borderColor = cssVars.getPropertyValue('--border').trim();
  Chart.defaults.font.family = cssVars.getPropertyValue('--font').trim() || "'Plus Jakarta Sans',system-ui,sans-serif";
  Chart.defaults.font.size = 14;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) Chart.defaults.animation = false;
}

function renderDonutOKDIF(canvasId, nOK, nDIF) {
  const bg2 = getComputedStyle(document.documentElement).getPropertyValue('--bg2').trim();
  renderChart(canvasId, canvasId, {
    type: 'doughnut',
    data: { labels: ['OK', 'DIF'], datasets: [{ data: [nOK, nDIF], backgroundColor: [chartColor('--green', '#22c55e'), chartColor('--red', '#ef4444')], borderColor: bg2, borderWidth: 2 }] },
    options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: 'bottom' } } },
  });
}

function renderBarrasTopOT(canvasId, grupos) {
  const datos = [...grupos.entries()]
    .map(([ot, items]) => [ot, sumarKg(items).tot.comprado])
    .filter(([, kg]) => kg > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10);
  renderChart(canvasId, canvasId, {
    type: 'bar',
    data: { labels: datos.map(d => formatOT(d[0]) || '(Sin OT)'), datasets: [{ label: 'KGS comprados', data: datos.map(d => d[1]), backgroundColor: chartColor('--chart-1', '#6366f1'), borderRadius: 4 }] },
    options: {
      indexAxis: 'y', responsive: true, maintainAspectRatio: false,
      plugins: { legend: { display: false }, tooltip: { callbacks: { label: ctx => `${numFmt(ctx.raw)} KGS` } } },
      scales: { x: { ticks: { callback: v => numFmt(v) } } },
    },
  });
}

// Mismo patrón que renderBarrasTopOT, agrupando por rubro (`agrupacion`)
// en vez de por OT — ver kgPorRubro().
function renderBarrasRubro(canvasId, items, topN = 10) {
  const porRubro = kgPorRubro(items);
  const datos = [...porRubro.entries()].filter(([, kg]) => kg > 0).sort((a, b) => b[1] - a[1]).slice(0, topN);
  renderChart(canvasId, canvasId, {
    type: 'bar',
    data: { labels: datos.map(d => d[0]), datasets: [{ label: 'KGS comprados', data: datos.map(d => d[1]), backgroundColor: chartColor('--chart-5', '#14b8a6'), borderRadius: 4 }] },
    options: {
      indexAxis: 'y', responsive: true, maintainAspectRatio: false,
      plugins: { legend: { display: false }, tooltip: { callbacks: { label: ctx => `${numFmt(ctx.raw)} KGS` } } },
      scales: { x: { ticks: { callback: v => numFmt(v) } } },
    },
  });
}

// ------------------------------------------------------------
// Panorama de costos del Dashboard — pedido explícito del usuario
// (2026-11-06), preparando este módulo para presentárselo al directorio:
// el Dashboard original era 100% en kg/calidad de carga, sin un solo
// monto en dólares — para una mesa directiva eso no alcanza, necesitan
// ver plata. Reusa exactamente el mismo cálculo que ya tenía cada OT
// puntual (calcularCosto()/calcularPresupuesto(), ver 13.9/13.13), solo
// que acá se recorre TODA OT activa para sumar y rankear — no es un
// cálculo nuevo, es el mismo de siempre llevado al panorama general.
// ------------------------------------------------------------
function calcularPanoramaCostos(gruposActivos) {
  let montoUSD = 0, ahorroUSD = 0;
  let nConPresup = 0, nSinPresup = 0;
  const porOT = [];
  const porMes = new Map(); // 'YYYY-MM' -> monto USD

  for (const [ot, items] of gruposActivos) {
    const { filas, costoUSD: c, ahorroUSD: a, nValorizados, nSinPrecio, nSinTipoCambio } = calcularCosto(items);
    const presup = calcularPresupuesto(ot, items);
    montoUSD += c;
    ahorroUSD += a;
    if (presup.nConPrecio > 0) nConPresup++; else nSinPresup++;
    porOT.push({ ot, costoUSD: c, ahorroUSD: a, presup, nValorizados, nSinPrecio, nSinTipoCambio });
    for (const f of filas) {
      if (f.costoCompradoUSD == null || !f.precioInfo?.fechaCompra) continue;
      const mes = f.precioInfo.fechaCompra.slice(0, 7);
      porMes.set(mes, (porMes.get(mes) || 0) + f.costoCompradoUSD);
    }
  }

  // El veredicto agregado compara solo las OT que SÍ tienen presupuesto
  // cargado (comparación justa — mezclar OT sin presupuesto inflaría
  // "lo real" sin su contraparte presupuestada del otro lado). La
  // cobertura de precio se calcula sobre ese mismo subconjunto, para que
  // el veredicto se degrade a "dato insuficiente" si la mayoría de esas
  // OT nunca pasó por Cotizaciones (ver veredictoDesvio()).
  let montoConPresupUSD = 0, ahorroConPresupUSD = 0, presupUSD = 0;
  let nValorizadosConPresup = 0, nSinPrecioConPresup = 0, nSinTipoCambioConPresup = 0;
  let nArticulosPresupConPrecio = 0, nArticulosPresupSinPrecio = 0;
  for (const f of porOT) {
    if (f.presup.nConPrecio === 0) continue;
    montoConPresupUSD += f.costoUSD;
    ahorroConPresupUSD += f.ahorroUSD;
    presupUSD += f.presup.totalUSD;
    nValorizadosConPresup += f.nValorizados;
    nSinPrecioConPresup += f.nSinPrecio;
    nSinTipoCambioConPresup += f.nSinTipoCambio;
    nArticulosPresupConPrecio += f.presup.nConPrecio;
    nArticulosPresupSinPrecio += f.presup.nSinPrecio;
  }
  const desvioUSD = nConPresup > 0 ? (montoConPresupUSD + ahorroConPresupUSD) - presupUSD : null;
  const desvioPct = (desvioUSD != null && presupUSD > 0) ? (desvioUSD / presupUSD * 100) : null;
  const totalPreciablesConPresup = nValorizadosConPresup + nSinPrecioConPresup + nSinTipoCambioConPresup;
  const coberturaCostoPct = totalPreciablesConPresup > 0 ? (nValorizadosConPresup / totalPreciablesConPresup * 100) : null;
  // Cobertura del lado "Presupuestado" — el PDF/precio cargado puede cubrir
  // solo una parte de los artículos de la OT (ver 13.15, caso real OT 582:
  // 66 de 184). El veredicto agregado no debe confiar en el desvío si
  // CUALQUIERA de los dos lados de la comparación está incompleto.
  const totalArticulosPresup = nArticulosPresupConPrecio + nArticulosPresupSinPrecio;
  const coberturaPresupPct = totalArticulosPresup > 0 ? (nArticulosPresupConPrecio / totalArticulosPresup * 100) : null;
  const coberturaPct = peorCobertura(coberturaCostoPct, coberturaPresupPct);

  return { montoUSD, presupUSD, nConPresup, nSinPresup, desvioUSD, desvioPct, coberturaPct, porOT, porMes };
}

function renderEvolucionUSD(canvasId, porMes) {
  const meses = [...porMes.keys()].sort();
  renderChart(canvasId, canvasId, {
    type: 'bar',
    data: {
      labels: meses.map(mes => `${MESES_CORTO[mes.slice(5)] || mes.slice(5)} ${mes.slice(2, 4)}`),
      datasets: [{ label: 'Monto comprado', data: meses.map(mes => porMes.get(mes)), backgroundColor: chartColor('--chart-1', '#3b82f6'), borderRadius: 4 }],
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      plugins: { legend: { display: false }, tooltip: { callbacks: { label: ctx => fmtMonto(ctx.raw, 'USD') } } },
      scales: { y: { ticks: { callback: v => fmtMonto(v, 'USD') } } },
    },
  });
}

function renderBarrasTopOTUSD(canvasId, porOT, topN = 10) {
  const datos = porOT.filter(f => f.costoUSD > 0).sort((a, b) => b.costoUSD - a.costoUSD).slice(0, topN);
  renderChart(canvasId, canvasId, {
    type: 'bar',
    data: { labels: datos.map(d => formatOT(d.ot) || '(Sin OT)'), datasets: [{ label: 'Monto comprado', data: datos.map(d => d.costoUSD), backgroundColor: chartColor('--chart-2', '#22c55e'), borderRadius: 4 }] },
    options: {
      indexAxis: 'y', responsive: true, maintainAspectRatio: false,
      plugins: { legend: { display: false }, tooltip: { callbacks: { label: ctx => fmtMonto(ctx.raw, 'USD') } } },
      scales: { x: { ticks: { callback: v => fmtMonto(v, 'USD') } } },
    },
  });
}

// Las OT donde más se alejó lo realmente usado (comprado + asignado) de
// lo que Presupuestos había cotizado en plata — el punteo concreto para
// que el directorio sepa, sin entrar OT por OT, en cuáles conviene
// preguntar qué pasó. Solo entran las que tienen al menos un artículo
// presupuestado (ver "Sin presupuesto cargado" más arriba) — sin eso no
// hay con qué comparar, no se inventa un desvío.
function renderTablaDesviosOT(tbodyId, porOT, topN = 8) {
  const tbody = document.getElementById(tbodyId);
  if (!tbody) return;
  const filas = porOT
    .filter(f => f.presup.nConPrecio > 0)
    .map(f => {
      const valorUsado = f.costoUSD + f.ahorroUSD;
      const desvio = valorUsado - f.presup.totalUSD;
      const desvioPct = f.presup.totalUSD > 0 ? (desvio / f.presup.totalUSD * 100) : null;
      const totalPreciables = f.nValorizados + f.nSinPrecio + f.nSinTipoCambio;
      const coberturaCostoPct = totalPreciables > 0 ? (f.nValorizados / totalPreciables * 100) : null;
      const totalArticulosPresup = f.presup.nConPrecio + f.presup.nSinPrecio;
      const coberturaPresupPct = totalArticulosPresup > 0 ? (f.presup.nConPrecio / totalArticulosPresup * 100) : null;
      const coberturaPct = peorCobertura(coberturaCostoPct, coberturaPresupPct);
      return { ...f, valorUsado, desvio, desvioPct, coberturaPct };
    })
    .sort((a, b) => Math.abs(b.desvioPct ?? 0) - Math.abs(a.desvioPct ?? 0))
    .slice(0, topN);

  tbody.innerHTML = filas.length ? filas.map(f => {
    const info = OT_INFO.get(f.ot);
    const v = veredictoDesvio(f.desvio, f.desvioPct, f.coberturaPct);
    return `<tr>
      <td>${escAttr(formatOT(f.ot) || '(Sin OT)')}</td>
      <td style="color:var(--muted);font-size:12px">${escAttr([info?.nombre_proyecto, info?.cliente].filter(Boolean).join(' — ') || '–')}</td>
      <td style="text-align:right">${fmtMonto(f.presup.totalUSD, 'USD')}</td>
      <td style="text-align:right">${fmtMonto(f.valorUsado, 'USD')}</td>
      <td style="text-align:right;color:${v.color};font-weight:600">${f.desvio > 0 ? '+' : ''}${fmtMonto(f.desvio, 'USD')}</td>
      <td style="color:${v.color}">${v.texto}</td>
    </tr>`;
  }).join('') : `<tr><td colspan="6" style="text-align:center;padding:18px;color:var(--muted)">Ninguna OT activa tiene presupuesto cargado todavía — cargalo en "Por OT" → pestaña Detalle</td></tr>`;
}

function renderPanoramaCostosDashboard(gruposActivos) {
  const panorama = calcularPanoramaCostos(gruposActivos);
  setTxt('mrd_k_monto', fmtMonto(panorama.montoUSD, 'USD'));
  setTxt('mrd_k_presup', panorama.nConPresup > 0 ? fmtMonto(panorama.presupUSD, 'USD') : '–');
  setTxt('mrd_k_presup_sub', panorama.nConPresup > 0
    ? `${panorama.nConPresup} de ${panorama.nConPresup + panorama.nSinPresup} OT con presupuesto cargado`
    : 'Ninguna OT tiene precio presupuestado cargado todavía');

  const v = veredictoDesvio(panorama.desvioUSD, panorama.desvioPct, panorama.coberturaPct);
  const vEl = document.getElementById('mrd_k_veredicto');
  if (vEl) { vEl.textContent = v.texto; vEl.style.color = v.color; }
  setTxt('mrd_k_veredicto_sub', v.sub);

  renderEvolucionUSD('mrd_chart_evolusd', panorama.porMes);
  renderBarrasTopOTUSD('mrd_chart_topotusd', panorama.porOT);
  renderTablaDesviosOT('t-mrd-desvios', panorama.porOT);
}

// ------------------------------------------------------------
// Dashboard
// ------------------------------------------------------------
// El Dashboard (KPIs + gráficos) solo mira OT ACTIVAS (no archivadas) —
// pedido explícito del usuario (2026-10-02): una OT archivada es "ya
// cerrada", no tiene que pesar en el panorama general. El detalle de una
// OT puntual (renderDetalle) sigue mostrando sus propios indicadores
// esté o no archivada — el archivado solo afecta a este panorama y, por
// defecto, a la grilla de tarjetas (ver renderCards/MOSTRAR_ARCHIVADAS).
function renderDashboard() {
  aplicarTemaChart();
  const grupos = agruparPorOTMadre();
  const gruposActivos = new Map([...grupos].filter(([ot]) => !esArchivada(ot)));
  const itemsActivos = [...gruposActivos.values()].flat();

  const nOK = itemsActivos.filter(it => (it.estado || '').toUpperCase() === 'OK').length;
  const nDIF = itemsActivos.filter(it => (it.estado || '').toUpperCase() === 'DIF').length;
  const nSinOT = (gruposActivos.get('') || []).length;

  setTxt('mrd_k_ot', gruposActivos.size);
  setTxt('mrd_k_ok', nOK);
  setTxt('mrd_k_dif', nDIF);
  setTxt('mrd_k_sinot', nSinOT);

  renderDonutOKDIF('mrd_chart_okdif', nOK, nDIF);
  renderBarrasTopOT('mrd_chart_topot', gruposActivos);
  renderBarrasRubro('mrd_chart_toprubro', itemsActivos);

  // Panorama de costos (USD) — necesita el precio ganador de Cotizaciones
  // + el histórico del dólar, cargados lazy (mismo criterio que el
  // detalle de una OT puntual, ver renderDetalle()): el Dashboard pinta
  // primero lo que ya tiene (kg/calidad) y repinta la parte de costos en
  // cuanto termina de cargar, sin bloquear lo demás.
  if (PRECIO_POR_ARTICULO && DOLAR_HISTORICO) {
    renderPanoramaCostosDashboard(gruposActivos);
  } else {
    Promise.all([cargarPreciosCotizaciones(), cargarDolarHistoricoCompleto()])
      .then(() => renderPanoramaCostosDashboard(gruposActivos));
  }
}

// ------------------------------------------------------------
// Por OT — tarjetas + detalle
// ------------------------------------------------------------
function hijasDe(otMadre) {
  return GRUPOS.filter(g => g.n_ot_madre === otMadre).map(g => g.n_ot_hija);
}

// Mismo filtro (búsqueda + archivadas) que usan tanto la grilla de
// tarjetas como "Exportar diferencias" — exportar siempre tiene que
// coincidir con lo que se está viendo en pantalla en ese momento.
function gruposVisiblesCards() {
  const q = (document.getElementById('mro_f_q')?.value || '').trim().toUpperCase();
  const grupos = agruparPorOTMadre();

  let filas = [...grupos.entries()];
  // Las archivadas quedan ocultas por defecto (pedido del usuario: el
  // archivado es para OT viejas/cerradas que no hace falta seguir
  // viendo) — el checkbox las vuelve a mostrar, mezcladas con el resto
  // pero marcadas con el badge "📦 Archivada".
  if (!MOSTRAR_ARCHIVADAS) filas = filas.filter(([ot]) => !esArchivada(ot));
  if (q) {
    filas = filas.filter(([ot]) => {
      const info = OT_INFO.get(ot);
      return (ot || 'SIN OT').toUpperCase().includes(q)
        || (info?.nombre_proyecto || '').toUpperCase().includes(q)
        || (info?.cliente || '').toUpperCase().includes(q);
    });
  }
  filas.sort((a, b) => !a[0] ? 1 : !b[0] ? -1 : a[0].localeCompare(b[0], 'es'));
  return filas;
}

function renderCards() {
  const grid = document.getElementById('mro_cards_grid');
  if (!grid) return;
  const filas = gruposVisiblesCards();

  if (!filas.length) { grid.innerHTML = '<div style="color:var(--muted);padding:12px">Sin datos todavía — cargá un archivo desde "Por OT".</div>'; return; }

  grid.innerHTML = filas.map(([ot, items]) => {
    const st = estadisticasOT(items);
    const hijas = hijasDe(ot);
    const archivada = esArchivada(ot);
    const info = OT_INFO.get(ot);
    const tituloHijas = hijas.map(h => `${formatOT(h)}${OT_INFO.get(h)?.nombre_proyecto ? ' — ' + OT_INFO.get(h).nombre_proyecto : ''}`).join('\n');
    return `<div class="ot-card" data-ot="${escAttr(ot)}" style="${archivada ? 'opacity:.6' : ''}">
      <div style="font-weight:600;font-size:15px">${ot ? escAttr(formatOT(ot)) : '<span style="color:var(--muted)">(Sin OT)</span>'}
        ${hijas.length ? `<span class="badge" style="margin-left:6px;font-weight:400" title="${escAttr(tituloHijas)}">+${hijas.length} adicional${hijas.length === 1 ? '' : 'es'}</span>` : ''}
        ${archivada ? '<span class="badge" style="margin-left:6px;font-weight:400">📦 Archivada</span>' : ''}
      </div>
      ${info?.nombre_proyecto || info?.cliente ? `<div style="font-size:12px;color:var(--muted);margin-top:-2px" title="${escAttr([info?.nombre_proyecto, info?.cliente].filter(Boolean).join(' — '))}">${escAttr(info?.nombre_proyecto || '')}${info?.nombre_proyecto && info?.cliente ? ' · ' : ''}${escAttr(info?.cliente || '')}</div>` : ''}
      <div style="font-size:13px;margin-top:8px">📐 Cotizado: <strong>${numFmt(st.tot.cotiz)} KGS</strong></div>
      <div style="font-size:13px">🛒 Comprado: <strong>${numFmt(st.tot.comprado)} KGS</strong></div>
      <div style="font-size:13px">📋 Solicitado: <strong>${numFmt(st.tot.solic)} KGS</strong></div>
      <div style="font-size:13px">📦 Asignado de stock: <strong>${numFmt(st.tot.asig)} KGS</strong></div>
      <div style="font-size:12px;color:var(--muted);margin-top:4px">${st.nItems} ítem${st.nItems === 1 ? '' : 's'}</div>
      ${st.nDIF ? `<div style="font-size:12px;color:var(--red);margin-top:6px">⚠️ ${st.nDIF} con diferencia (DIF)</div>` : ''}
      <div style="margin-top:8px">
        <button type="button" class="bsm mro-toggle-archivo" data-ot="${escAttr(ot)}" data-archivada="${archivada ? '1' : '0'}">${archivada ? '♻️ Reactivar' : '📦 Archivar'}</button>
      </div>
    </div>`;
  }).join('');
}

// Exporta a Excel el detalle artículo por artículo de los ítems con
// Estado "DIF" (ver nota de cabecera — el flag ya lo calcula Capataz,
// acá solo se filtra y se baja) entre TODAS las OT actualmente visibles
// en la grilla (mismo alcance que `renderCards()`: respeta el buscador
// y el checkbox "Mostrar archivadas") — pedido explícito del usuario
// (2026-10-08) para poder revisar/repartir las diferencias sin tener
// que abrir OT por OT.
function exportarDiferencias() {
  const filas = gruposVisiblesCards();
  const encabezado = ['OT', 'Código', 'Descripción', 'Unidad', 'Cotiz. (kg)', 'Plan. (kg)', 'Solic. (kg)', 'Comprado (kg)', 'Asig. (kg)', 'Recibido (kg)', 'Entregado (kg)', 'Diferencia (kg)'];
  const out = [];
  for (const [, items] of filas) {
    for (const it of items) {
      if ((it.estado || '').toUpperCase() !== 'DIF') continue;
      const k = kgsItem(it);
      // La regla de fondo (ver 13.1): no se puede entregar más de lo
      // recibido + asignado de stock. La diferencia muestra ese exceso
      // (positivo = se entregó sin cobertura, lo que suele disparar el
      // DIF) — es un cálculo de referencia para ubicar el desvío más
      // rápido, no reemplaza ni recalcula el Estado que ya trae Capataz.
      const diferencia = k.entregado - (k.recibido + k.asig);
      out.push([
        formatOT((it.n_ot || '').trim()),
        it.cod_articulo,
        it.descripcion || '',
        it.ume || '',
        k.cotiz, k.plan, k.solic, k.comprado, k.asig, k.recibido, k.entregado,
        diferencia,
      ]);
    }
  }
  if (!out.length) { toast('No hay ítems con diferencia (DIF) entre las OT visibles', 'er'); return; }

  const ws = XLSX.utils.aoa_to_sheet([encabezado, ...out]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Diferencias');
  XLSX.writeFile(wb, `materiales-ot-diferencias_${new Date().toISOString().slice(0, 10)}.xlsx`);
}

function abrirDetalle(ot) {
  OT_ACTUAL = ot;
  OT_TAB = 'resumen';
  const vc = document.getElementById('mro-vista-cards');
  const vd = document.getElementById('mro-vista-detalle');
  transitionViews(vc, vd);
  renderDetalle();
}

// Archiva/reactiva por OT EFECTIVA (la madre, si tiene adicionales — ver
// nota de cabecera de compras_materot_ot_archivadas): no tiene sentido
// archivar una hija sola, siempre se ven y cuentan como una sola unidad.
async function toggleArchivoOT(ot, archivadaActual) {
  if (archivadaActual) {
    const { error } = await SB.from('compras_materot_ot_archivadas').delete().eq('n_ot', ot);
    if (error) { toast(error.message, 'er'); return; }
    ARCHIVADAS.delete(ot);
    toast(`✓ OT ${formatOT(ot)} reactivada`);
  } else {
    const { error } = await SB.from('compras_materot_ot_archivadas').upsert({ n_ot: ot });
    if (error) { toast(error.message, 'er'); return; }
    ARCHIVADAS.add(ot);
    toast(`✓ OT ${formatOT(ot)} archivada`);
  }
  if (OT_ACTUAL !== null) renderDetalle(); else renderCards();
}

function volverACards() {
  OT_ACTUAL = null;
  const vc = document.getElementById('mro-vista-cards');
  const vd = document.getElementById('mro-vista-detalle');
  transitionViews(vd, vc);
}

function mostrarTabOT(tab, { animate = false } = {}) {
  OT_TAB = tab;
  document.querySelectorAll('#mro_det_tabs .subtab').forEach(b => {
    const selected = b.dataset.tab === tab;
    b.classList.toggle('active', selected);
    b.setAttribute('aria-pressed', String(selected));
  });
  const pr = document.getElementById('mro_det_panel_resumen');
  const pd = document.getElementById('mro_det_panel_detalle');
  const pc = document.getElementById('mro_det_panel_costo');
  if (pr) pr.style.display = tab === 'resumen' ? '' : 'none';
  if (pd) pd.style.display = tab === 'detalle' ? '' : 'none';
  if (pc) pc.style.display = tab === 'costo' ? '' : 'none';
  if (animate) revealElement(({ resumen: pr, detalle: pd, costo: pc })[tab], { axis: 'x', distance: 10, duration: 220 });
}

function renderDetalle() {
  if (OT_ACTUAL === null) return;
  const pr = document.getElementById('mro_det_panel_resumen');
  if (pr) pr.style.display = ''; // visible mientras se dibuja el gráfico, igual criterio que ot.js
  aplicarTemaChart();
  const grupos = agruparPorOTMadre();
  const items = grupos.get(OT_ACTUAL) || [];
  const st = estadisticasOT(items);
  const hijas = hijasDe(OT_ACTUAL);

  const archivada = esArchivada(OT_ACTUAL);
  const info = OT_INFO.get(OT_ACTUAL);
  const titulo = document.getElementById('mro_det_titulo');
  if (titulo) {
    titulo.innerHTML = `${escAttr(OT_ACTUAL ? `OT ${formatOT(OT_ACTUAL)}` : '(Sin OT)')}${hijas.length ? ` <span style="font-weight:400;font-size:14px;color:var(--muted)">(+ adicionales: ${escAttr(hijas.map(formatOT).join(', '))})</span>` : ''}`;
  }
  const subtitulo = document.getElementById('mro_det_subtitulo');
  if (subtitulo) {
    subtitulo.textContent = info?.nombre_proyecto || info?.cliente
      ? [info?.nombre_proyecto, info?.cliente].filter(Boolean).join(' — ')
      : '';
  }
  const btnToggle = document.getElementById('mro_det_toggle_archivo');
  if (btnToggle) btnToggle.textContent = archivada ? '♻️ Reactivar esta OT' : '📦 Archivar esta OT';

  renderResumenOT(items, st);

  poblarFiltroRubroDetalle(items);
  const rubroF = document.getElementById('mrod_f_rubro')?.value || '';
  const ocultarSinMov = document.getElementById('mrod_f_sinmov')?.checked ?? true;

  let itemsTabla = rubroF ? items.filter(it => it.agrupacion === rubroF) : items;
  const ocultos = ocultarSinMov ? itemsTabla.filter(it => !tieneMovimiento(it)).length : 0;
  if (ocultarSinMov) itemsTabla = itemsTabla.filter(tieneMovimiento);
  const spanOcultos = document.getElementById('mrod_f_sinmov_n');
  if (spanOcultos) spanOcultos.textContent = ocultos ? `(${ocultos} oculto${ocultos === 1 ? '' : 's'})` : '';

  const tbody = document.getElementById('t-mro-detalle');
  if (tbody) {
    const filas = itemsTabla
      .slice()
      .sort((a, b) => (a.descripcion || '').localeCompare(b.descripcion || '', 'es'))
      .map(it => {
        const k = kgsItem(it);
        const otItem = (it.n_ot || '').trim();
        const precioPresup = precioPresupArticulo(OT_ACTUAL, it.cod_articulo);
        const cPresup = cantidadesPresup(it);
        const unidadPresup = cPresup.unidad === 'KGS' ? 'kg' : (cPresup.unidad || 'uni').toLowerCase();
        const valorPresup = precioPresup != null
          ? `<div style="font-size:10px;color:var(--muted);white-space:nowrap">≈ ${fmtMonto(cPresup.cotiz * precioPresup, 'USD')}</div>`
          : '';
        return `<tr>
          <td>${otItem && otItem !== OT_ACTUAL ? `<span class="badge" title="Ítem de la OT adicional ${escAttr(formatOT(otItem))}, agrupada acá">${escAttr(formatOT(otItem))}</span>` : escAttr(formatOT(otItem) || '–')}</td>
          <td>${escAttr(it.cod_articulo)}</td>
          <td>${escAttr(it.descripcion || '')}</td>
          <td>${escAttr(it.agrupacion || '–')}</td>
          <td>${escAttr(it.ume || '–')}</td>
          <td style="text-align:right">${numFmt(k.cotiz)}</td>
          <td style="white-space:nowrap">
            <input type="text" inputmode="decimal" class="mrod-presup-input" data-cod="${escAttr(it.cod_articulo)}"
              value="${precioPresup != null ? precioPresup : ''}" placeholder="—" style="width:70px;text-align:right" title="U$S por ${unidadPresup}">
            <span style="font-size:10px;color:var(--muted)">/${unidadPresup}</span>${valorPresup}
          </td>
          <td style="text-align:right">${numFmt(k.plan)}</td>
          <td style="text-align:right">${numFmt(k.solic)}</td>
          <td style="text-align:right">${numFmt(k.comprado)}</td>
          <td style="text-align:right">${numFmt(k.asig)}</td>
          <td style="text-align:right">${numFmt(k.recibido)}</td>
          <td style="text-align:right">${numFmt(k.entregado)}</td>
          <td><span class="badge ${(it.estado || '').toUpperCase() === 'DIF' ? 'rechazado' : 'aprobado'}">${escAttr(it.estado || '–')}</span></td>
        </tr>`;
      }).join('');
    tbody.innerHTML = filas || `<tr><td colspan="14" style="text-align:center;padding:18px;color:var(--muted)">Sin ítems para los filtros actuales</td></tr>`;
  }

  mostrarTabOT(OT_TAB);
  // Si ya se había entrado a "Costo"/Resumen antes (en esta misma OT o en
  // otra) los precios/horas ya están en caché — alcanza con repintar. Si
  // todavía no se cargaron ni una vez, se dispara acá (el Resumen ahora
  // los necesita de entrada, no solo la pestaña Costo, ver 13.10) — con
  // guarda de carrera (`otAlAbrir`) por si el usuario cambia de OT
  // mientras la carga todavía está en vuelo, para no pisar la OT nueva
  // con datos de la vieja (mismo tipo de bug que ya se corrigió una vez
  // acá, ver CLAUDE.md 13.9).
  if (OT_TAB === 'costo') renderCosto();
  if (!PRECIO_POR_ARTICULO || !HORAS_POR_OT || !DOLAR_HISTORICO) {
    const otAlAbrir = OT_ACTUAL;
    Promise.all([cargarPreciosCotizaciones(), cargarHorasPorOT(), cargarDolarHistoricoCompleto()]).then(() => {
      if (OT_ACTUAL !== otAlAbrir) return;
      renderResumenOT(agruparPorOTMadre().get(OT_ACTUAL) || [], estadisticasOT(agruparPorOTMadre().get(OT_ACTUAL) || []));
      if (OT_TAB === 'costo') renderCosto();
    });
  }
}

// Pinta TODO el panel Resumen: avance físico en kg (Cotizado/Cubierto,
// con el "presupuesto en kg" de Presupuestos como referencia), costo real
// en pesos (si PRECIO_POR_ARTICULO ya cargó), horas de Capataz (si
// HORAS_POR_OT ya cargó), calidad de carga (OK/DIF) y los gráficos/tabla
// de desvío. Las partes de costo/horas se repintan solas cuando terminan
// de cargar (ver renderDetalle()) — mientras tanto quedan en "–", mismo
// criterio que el resto del tablero. Pedido explícito del usuario,
// 2026-10-23 ("mejoremos todo este sistema de resumen... que tenga el
// mayor lujo de detalle"), ver CLAUDE.md sección 13.10.
function renderResumenOT(items, st) {
  const tot = st.tot;
  const cubierto = tot.comprado + tot.asig;

  // -- Avance físico (kg) --
  setTxt('mrod_k_cotiz', `${numFmt(tot.cotiz)} kg`);
  setTxt('mrod_k_solic', `${numFmt(tot.solic)} kg`);
  setTxt('mrod_k_cubierto', `${numFmt(cubierto)} kg`);
  const avancePct = tot.solic > 0 ? Math.round(cubierto / tot.solic * 100) : null;
  setTxt('mrod_k_avance', avancePct == null ? '–' : `${avancePct}%`);
  const avanceBar = document.getElementById('mrod_k_avance_bar');
  if (avanceBar) avanceBar.style.width = `${Math.max(0, Math.min(100, avancePct || 0))}%`;
  const desvioPct = tot.cotiz > 0 ? Math.round((cubierto - tot.cotiz) / tot.cotiz * 100) : null;
  const desvioEl = document.getElementById('mrod_k_desvio');
  if (desvioEl) {
    desvioEl.textContent = desvioPct == null ? '–' : `${desvioPct > 0 ? '+' : ''}${desvioPct}%`;
    desvioEl.style.color = desvioPct == null ? '' : (desvioPct > 15 ? 'var(--red)' : (desvioPct < -15 ? 'var(--accent)' : 'var(--green)'));
  }
  // Aclara que es un desvío de CANTIDAD (kg), no de plata — y nombra el
  // margen de ±15% que decide el color, para que un +12% en verde no se
  // lea como "no hay desvío" (caso real reportado por el usuario,
  // 2026-11-11: "+12% ¿por qué en verde? en teoría debería ser rojo").
  setTxt('mrod_k_desvio_sub', desvioPct == null ? 'sin Cotizado cargado para esta OT'
    : Math.abs(desvioPct) <= 15 ? 'dentro del margen normal (±15%) — no es un desvío de plata, ver "Costo real" abajo'
    : desvioPct > 0 ? 'más de 15% por encima de lo cotizado (en kg)' : 'más de 15% por debajo de lo cotizado (en kg)');

  // -- Calidad de carga --
  setTxt('mrod_k_items', st.nItems);
  setTxt('mrod_k_ok', st.nOK);
  setTxt('mrod_k_dif', st.nDIF);
  renderDonutOKDIF('mrod_chart_okdif', st.nOK, st.nDIF);
  renderBarrasCotizadoVsCubierto('mrod_chart_rubro', items);
  renderTablaDesvios('t-mro-desvios', items);

  // -- Presupuestado (suma de kg_cotiz × precio por artículo, ver 13.13) —
  // no depende de Cotizaciones ni del dólar, el precio ya se carga en USD
  // directo por artículo (pestaña Detalle), así que se calcula siempre.
  const presup = calcularPresupuesto(OT_ACTUAL, items);
  const totalPresupItems = presup.nConPrecio + presup.nSinPrecio;
  const coberturaPresupPct = totalPresupItems > 0 ? (presup.nConPrecio / totalPresupItems * 100) : null;
  setTxt('mrod_k_presup', presup.nConPrecio > 0 ? fmtMonto(presup.totalUSD, 'USD') : '–');
  const presupSubEl = document.getElementById('mrod_k_presup_sub');
  // El monto en sí es correcto para lo que SÍ tiene precio cargado, pero
  // si faltan la mayoría de los artículos no es "el presupuesto de la OT"
  // — es un piso, el real probablemente sea mayor. Caso real OT 582: solo
  // 66 de 184 artículos tienen precio del PDF cargado (36%).
  if (presupSubEl) presupSubEl.style.color = (coberturaPresupPct != null && coberturaPresupPct < COBERTURA_MINIMA_VEREDICTO) ? 'var(--red)' : '';
  setTxt('mrod_k_presup_sub', presup.nConPrecio > 0
    ? `${presup.nConPrecio} de ${presup.nConPrecio + presup.nSinPrecio} ítems con precio cargado`
      + (coberturaPresupPct != null && coberturaPresupPct < COBERTURA_MINIMA_VEREDICTO ? ' — incompleto, el total real probablemente sea mayor' : '')
    : 'Cargá el precio U$S/kg de cada artículo en la pestaña Detalle');

  // -- Costo real, todo en USD (si ya cargaron precios + histórico del dólar) --
  if (PRECIO_POR_ARTICULO && DOLAR_HISTORICO) {
    const { filas, costoUSD, ahorroUSD, nValorizados, nSinPrecio, nSinTipoCambio } = calcularCosto(items);
    setTxt('mrod_k_costo', fmtMonto(costoUSD, 'USD'));
    setTxt('mrod_k_ahorro', fmtMonto(ahorroUSD, 'USD'));
    setTxt('mrod_k_costototal', fmtMonto(costoUSD + ahorroUSD, 'USD'));
    setTxt('mrod_k_costokg', tot.comprado > 0 ? `${fmtMonto(costoUSD / tot.comprado, 'USD')}/kg` : '–');
    const totalPreciables = nValorizados + nSinPrecio + nSinTipoCambio;
    const coberturaPct = totalPreciables > 0 ? (nValorizados / totalPreciables * 100) : null;
    setTxt('mrod_k_cobertura', coberturaPct == null ? '–' : `${Math.round(coberturaPct)}%`);
    const coberturaEl = document.getElementById('mrod_k_cobertura');
    // Cobertura baja no es un detalle menor — si la mayoría de lo
    // comprado nunca pasó por Cotizaciones, "Costo real"/"¿Compramos
    // caro o barato?" de abajo no tienen con qué comparar de verdad
    // (caso real OT 582, ~22% de cobertura). Se resalta en rojo/amarillo
    // para que no se lea como un detalle de archivo sin importancia.
    if (coberturaEl) coberturaEl.style.color = coberturaPct == null ? '' : (coberturaPct < COBERTURA_MINIMA_VEREDICTO ? 'var(--red)' : (coberturaPct < 70 ? 'var(--yellow)' : 'var(--green)'));
    setTxt('mrod_k_cobertura_sub', totalPreciables > 0
      ? `${nValorizados} de ${totalPreciables} ítems` + (nSinTipoCambio ? ` (${nSinTipoCambio} sin T.C. de su fecha)` : '')
        + (coberturaPct != null && coberturaPct < COBERTURA_MINIMA_VEREDICTO ? ' — muy baja, el costo de abajo es poco representativo' : '')
      : '');
    renderGrupoPorMoneda('mrod_wrap_costorubro', 'Costo comprado por rubro', agruparCostoPor(filas, f => f.it.agrupacion || '(Sin rubro)'), chartColor('--chart-2', '#22c55e'));
    renderGrupoPorMoneda('mrod_wrap_provs', 'Top proveedores (costo comprado)', agruparCostoPor(filas, f => f.precioInfo.proveedor_nombre || '(?)'), chartColor('--chart-1', '#3b82f6'));

    // -- Desvío vs. presupuesto (comprado + asignado, vs. lo presupuestado) --
    const valorUsado = costoUSD + ahorroUSD;
    const desviopresupEl = document.getElementById('mrod_k_desviopresup');
    if (presup.nConPrecio > 0) {
      const desvio = valorUsado - presup.totalUSD;
      const desvioPresupPct = presup.totalUSD > 0 ? (desvio / presup.totalUSD * 100) : null;
      const v = veredictoDesvio(desvio, desvioPresupPct, peorCobertura(coberturaPct, coberturaPresupPct));
      if (desviopresupEl) { desviopresupEl.textContent = v.texto; desviopresupEl.style.color = v.color; }
      setTxt('mrod_k_desviopresup_sub', v.sub);
    } else {
      if (desviopresupEl) { desviopresupEl.textContent = '–'; desviopresupEl.style.color = ''; }
      setTxt('mrod_k_desviopresup_sub', 'Sin presupuesto cargado para esta OT');
    }
  }

  // -- Mano de obra (si ya cargaron las horas de Capataz) --
  if (HORAS_POR_OT) {
    const horasData = calcularHoras(OT_ACTUAL);
    setTxt('mrod_k_horas', `${numFmt(horasData.total, 1)}h`);
    const toneladas = cubierto / 1000;
    setTxt('mrod_k_hhton', toneladas > 0 && horasData.total > 0 ? `${numFmt(horasData.total / toneladas, 1)} HH/t` : '–');
    setTxt('mrod_k_topcat', horasData.filas[0] ? `${horasData.filas[0][0]} (${numFmt(horasData.filas[0][1], 1)}h)` : '–');
    renderBarrasHoras('mrod_chart_horas', horasData);
  }
}

// Alta/edición del precio presupuestado (U$S/kg) de un artículo puntual,
// dentro de la OT que se está viendo — pedido explícito del usuario,
// 2026-10-30 (ver CLAUDE.md 13.13). Se guarda al salir del campo (sin
// botón "Guardar"), mismo patrón que cualquier precio editable del
// tablero (ver `guardarPrecio()` en Cotizaciones). Un valor vacío borra
// el precio cargado para ese artículo (vuelve a "sin precio").
async function guardarPrecioPresupuesto(codArticulo, valorStr) {
  if (OT_ACTUAL === null) return;
  const v = (valorStr || '').trim();
  if (v === '') {
    const { error } = await SB.from('compras_materot_presupuesto_precios').delete().eq('n_ot', OT_ACTUAL).eq('cod_articulo', codArticulo);
    if (error) { toast(error.message, 'er'); return; }
    PRESUP_PRECIOS.delete(`${OT_ACTUAL}|${codArticulo}`);
  } else {
    const precio = parsePrecioUSD(v);
    if (precio == null) { toast('Precio inválido', 'er'); return; }
    const { error } = await SB.from('compras_materot_presupuesto_precios')
      .upsert({ n_ot: OT_ACTUAL, cod_articulo: codArticulo, precio_usd: precio }, { onConflict: 'n_ot,cod_articulo' });
    if (error) { toast(error.message, 'er'); return; }
    PRESUP_PRECIOS.set(`${OT_ACTUAL}|${codArticulo}`, precio);
  }
  renderDetalle();
}

// Valoriza los ítems de la OT actual contra PRECIO_POR_ARTICULO —
// "Costo realizado" (Comprado × precio) y "Ahorro por stock asignado"
// (Asignado × precio: lo que hubiera costado comprar lo que en cambio
// se cubrió con stock existente — no es un gasto real, es la referencia
// de cuánto NO se gastó). Pedido explícito del usuario, 2026-10-22.
function renderCosto() {
  if (OT_ACTUAL === null || !PRECIO_POR_ARTICULO || !DOLAR_HISTORICO) return;
  const items = agruparPorOTMadre().get(OT_ACTUAL) || [];

  const { filas, costoUSD, ahorroUSD, nValorizados, nSinPrecio, nSinTipoCambio } = calcularCosto(items);
  const presup = calcularPresupuesto(OT_ACTUAL, items);
  const proyectado = calcularProyectado(OT_ACTUAL, items, costoUSD, ahorroUSD);

  const totalPresupItemsCosto = presup.nConPrecio + presup.nSinPrecio;
  const coberturaPresupPctCosto = totalPresupItemsCosto > 0 ? (presup.nConPrecio / totalPresupItemsCosto * 100) : null;
  setTxt('mroc_k_presup', presup.nConPrecio > 0 ? fmtMonto(presup.totalUSD, 'USD') : '–');
  const presupSubElCosto = document.getElementById('mroc_k_presup_sub');
  if (presupSubElCosto) presupSubElCosto.style.color = (coberturaPresupPctCosto != null && coberturaPresupPctCosto < COBERTURA_MINIMA_VEREDICTO) ? 'var(--red)' : '';
  setTxt('mroc_k_presup_sub', presup.nConPrecio > 0
    ? `${presup.nConPrecio} de ${presup.nConPrecio + presup.nSinPrecio} ítems con precio cargado`
      + (coberturaPresupPctCosto != null && coberturaPresupPctCosto < COBERTURA_MINIMA_VEREDICTO ? ' — incompleto, el total real probablemente sea mayor' : '')
    : 'Cargá el precio U$S/kg de cada artículo en la pestaña Detalle');
  setTxt('mroc_k_costo', fmtMonto(costoUSD, 'USD'));
  const totalPreciablesCosto = nValorizados + nSinPrecio + nSinTipoCambio;
  const coberturaPctCosto = totalPreciablesCosto > 0 ? (nValorizados / totalPreciablesCosto * 100) : null;
  const desviopresupEl = document.getElementById('mroc_k_desviopresup');
  if (presup.nConPrecio > 0) {
    const valorUsado = costoUSD + ahorroUSD;
    const desvioPresup = valorUsado - presup.totalUSD;
    const desvioPresupPct = presup.totalUSD > 0 ? (desvioPresup / presup.totalUSD * 100) : null;
    const v = veredictoDesvio(desvioPresup, desvioPresupPct, peorCobertura(coberturaPctCosto, coberturaPresupPctCosto));
    if (desviopresupEl) { desviopresupEl.textContent = v.texto; desviopresupEl.style.color = v.color; }
    setTxt('mroc_k_desviopresup_sub', v.sub);
  } else {
    if (desviopresupEl) { desviopresupEl.textContent = '–'; desviopresupEl.style.color = ''; }
    setTxt('mroc_k_desviopresup_sub', 'Sin presupuesto cargado para esta OT');
  }
  setTxt('mroc_k_ahorro', fmtMonto(ahorroUSD, 'USD'));
  setTxt('mroc_k_proyectado', fmtMonto(proyectado.totalUSD, 'USD'));
  setTxt('mroc_k_proyectado_sub', proyectado.nPendienteSinPrecio > 0
    ? `Ya gastado + ${proyectado.nPendienteConPrecio} ítem(s) pendiente(s) a precio presup. — ${proyectado.nPendienteSinPrecio} pendiente(s) sin ese precio, no incluido(s)`
    : 'Ya gastado/asignado + lo que falta cubrir, a precio presupuestado');
  setTxt('mroc_k_valorizados', nValorizados);
  setTxt('mroc_k_sinprecio', nSinPrecio);
  setTxt('mroc_k_sintc', nSinTipoCambio);

  const tbody = document.getElementById('t-mro-costo');
  if (tbody) {
    const filasHtml = filas
      .slice()
      .sort((a, b) => (a.it.descripcion || '').localeCompare(b.it.descripcion || '', 'es'))
      .map(f => {
        const it = f.it;
        // Comprado vs. Cotizado, también en esta tabla línea por línea
        // (pedido explícito del usuario, 2026-11-02): tanto en cantidad
        // (Cotizado, lo que Presupuestos dijo que iba a necesitar — ver
        // 13.1) como en plata (Precio/Valorizado presupuestado, el precio
        // que se carga por artículo en la pestaña Detalle, ver 13.13) —
        // contra el Comprado/Precio unit./Costo comprado reales de esta
        // misma fila. El presupuesto ya está en dólares, no necesita tipo
        // de cambio — por eso se muestra igual aunque la fila esté "sin
        // cotización"/"sin T.C." del lado de lo comprado. La unidad de
        // referencia no siempre es KG — un artículo sin kg equivalente
        // real (bulonería, consumibles contados por unidad/litro, ver
        // `cantidadesPresup()`) se presupuesta en su unidad nativa, para
        // no multiplicar un precio cargado contra una cantidad en kg que
        // nunca va a ser otra cosa que cero.
        const cPresup = cantidadesPresup(it);
        const unidadPresupLbl = cPresup.unidad === 'KGS' ? 'kg' : (cPresup.unidad || 'uni').toLowerCase();
        const precioPresup = precioPresupArticulo(OT_ACTUAL, it.cod_articulo);
        const valorPresupUSD = precioPresup != null ? cPresup.cotiz * precioPresup : null;
        const celdaCotiz = `<td style="text-align:right">${numFmt(cPresup.cotiz)} ${unidadPresupLbl}</td>`;
        const celdaPresup = precioPresup != null
          ? `<td style="text-align:right">${numFmt(precioPresup, 3)}<span style="color:var(--muted)">/${unidadPresupLbl}</span></td><td style="text-align:right">${fmtMonto(valorPresupUSD, 'USD')}</td>`
          : `<td colspan="2" style="text-align:center;color:var(--muted)">Sin presupuesto</td>`;

        if (!f.precioInfo) {
          return `<tr style="opacity:.6">
            <td>${escAttr(it.cod_articulo)}</td>
            <td>${escAttr(it.descripcion || '')}</td>
            <td>${escAttr(it.agrupacion || '–')}</td>
            ${celdaCotiz}
            ${celdaPresup}
            <td style="text-align:right">${numFmt(it.comprado)} ${escAttr(it.ume || '')}</td>
            <td colspan="2" style="text-align:center;color:var(--muted)" title="${it.ume ? `Esta OT lo mide en ${escAttr(it.ume)}` : ''}">${f.motivo === 'unidad distinta' ? '⚠️ unidad distinta' : 'Sin cotización'}</td>
            <td style="text-align:center;color:var(--muted)">–</td>
            <td style="text-align:center;color:var(--muted)">–</td>
            <td style="text-align:right">${numFmt(it.cant_asig)} ${escAttr(it.ume || '')}</td>
            <td style="text-align:center;color:var(--muted)">–</td>
          </tr>`;
        }
        if (f.sinTipoCambio) {
          return `<tr style="opacity:.6">
            <td>${escAttr(it.cod_articulo)}</td>
            <td>${escAttr(it.descripcion || '')}</td>
            <td>${escAttr(it.agrupacion || '–')}</td>
            ${celdaCotiz}
            ${celdaPresup}
            <td style="text-align:right">${numFmt(f.cant.comprado)} ${escAttr(f.cant.unidad)}</td>
            <td style="text-align:right">${fmtMonto(f.precioInfo.precio_unitario, f.precioInfo.moneda)}</td>
            <td style="text-align:center;color:var(--muted)" title="No hay cotización del dólar cargada para la fecha de esta compra todavía">⚠️ sin T.C. de su fecha</td>
            <td style="text-align:center;color:var(--muted)">–</td>
            <td style="text-align:center;color:var(--muted)">–</td>
            <td style="text-align:right">${numFmt(f.cant.asig)} ${escAttr(f.cant.unidad)}</td>
            <td style="text-align:center;color:var(--muted)">–</td>
          </tr>`;
        }
        const tcTitle = f.precioInfo.moneda === 'ARS' && f.tcUsado
          ? `Convertido con el dólar oficial del ${fmt(f.tcUsado.fecha)} ($${numFmt(f.tcUsado.venta)})`
          : 'Ya estaba cotizado en dólares';
        // Precio unit. siempre en dólares acá (pedido explícito del
        // usuario, 2026-11-02: "pasame todo a dólares es un quilombo
        // así" — antes mostraba la moneda REAL cargada en Cotizaciones
        // ($ o U$S según el caso), mezclando símbolos fila por fila en
        // esta columna. El precio original en su moneda nativa queda en
        // el tooltip, no se pierde, solo deja de imprimirse en pantalla.
        const precioUnitUSD = f.precioInfo.moneda === 'USD' ? Number(f.precioInfo.precio_unitario) : (f.tcUsado ? Number(f.precioInfo.precio_unitario) / f.tcUsado.venta : null);
        const precioTitle = `Proveedor ganador: ${escAttr(f.precioInfo.proveedor_nombre)}${f.precioEspecifico ? ' — precio cotizado específicamente para esta OT' : ' — precio más reciente (de otra OT/solicitud)'} — ${f.precioInfo.moneda === 'ARS' ? `original ${fmtMonto(f.precioInfo.precio_unitario, 'ARS')}, ${tcTitle.toLowerCase()}` : tcTitle}`;
        const desvio = valorPresupUSD != null ? f.costoCompradoUSD - valorPresupUSD : null;
        const desvioTxt = desvio == null ? '–' : `${desvio > 0 ? '+' : ''}${fmtMonto(desvio, 'USD')}`;
        const desvioColor = desvio == null ? '' : (desvio > 0.01 ? 'var(--red)' : (desvio < -0.01 ? 'var(--green)' : ''));
        const desvioPct = (desvio != null && valorPresupUSD > 0) ? (desvio / valorPresupUSD * 100) : null;
        const desvioPctTxt = desvioPct == null ? '–' : `${desvioPct > 0 ? '+' : ''}${numFmt(desvioPct, 1)}%`;
        return `<tr>
          <td>${escAttr(it.cod_articulo)}</td>
          <td>${escAttr(it.descripcion || '')}</td>
          <td>${escAttr(it.agrupacion || '–')}</td>
          ${celdaCotiz}
          ${celdaPresup}
          <td style="text-align:right">${numFmt(f.cant.comprado)} ${escAttr(f.cant.unidad)}</td>
          <td style="text-align:right" title="${precioTitle}">${precioUnitUSD != null ? fmtMonto(precioUnitUSD, 'USD') : '⚠️ sin T.C.'}${f.precioEspecifico ? ' <span style="color:var(--accent)">🎯</span>' : ''}</td>
          <td style="text-align:right" title="${tcTitle}">${fmtMonto(f.costoCompradoUSD, 'USD')}</td>
          <td style="text-align:right;color:${desvioColor}">${desvioTxt}</td>
          <td style="text-align:right;color:${desvioColor}">${desvioPctTxt}</td>
          <td style="text-align:right">${numFmt(f.cant.asig)} ${escAttr(f.cant.unidad)}</td>
          <td style="text-align:right" title="${tcTitle}">${fmtMonto(f.ahorroStockUSD, 'USD')}</td>
        </tr>`;
      }).join('');
    tbody.innerHTML = filasHtml || `<tr><td colspan="13" style="text-align:center;padding:18px;color:var(--muted)">Sin ítems</td></tr>`;
  }

  renderHorasOT();
}

// Horas cargadas en Capataz para la OT actual, por categoría — ver
// HORAS_POR_OT más arriba y CLAUDE.md sección 13.9. Independiente de
// PRECIO_POR_ARTICULO (puede faltar uno y estar el otro, cada uno se
// pinta con lo que tenga disponible).
function renderHorasOT() {
  if (OT_ACTUAL === null) return;
  const tbody = document.getElementById('t-mro-horas');
  if (!tbody) return;
  if (!HORAS_POR_OT) { setTxt('mroc_k_horas', '–'); return; }

  const { filas, total } = calcularHoras(OT_ACTUAL);

  setTxt('mroc_k_horas', `${numFmt(total, 1)}h`);
  tbody.innerHTML = filas.length
    ? filas.map(([categoria, horas]) => `<tr>
        <td>${escAttr(categoria)}</td>
        <td style="text-align:right">${numFmt(horas, 1)}h</td>
        <td style="text-align:right">${total > 0 ? Math.round(horas / total * 100) : 0}%</td>
      </tr>`).join('')
    : `<tr><td colspan="3" style="text-align:center;padding:18px;color:var(--muted)">Sin horas cargadas para esta OT</td></tr>`;
}

// Solo lista los rubros que efectivamente aparecen en ESTA OT (mismo
// criterio que poblarFiltroGrupo() en Cotizaciones) — conserva la
// elección actual si el rubro elegido sigue existiendo al repintar.
function poblarFiltroRubroDetalle(items) {
  const sel = document.getElementById('mrod_f_rubro');
  if (!sel) return;
  const actual = sel.value;
  const rubros = [...new Set(items.map(it => it.agrupacion).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es'));
  sel.innerHTML = '<option value="">Todos los rubros</option>' + rubros.map(r => `<option value="${escAttr(r)}">${escAttr(r)}</option>`).join('');
  if (rubros.includes(actual)) sel.value = actual;
}

// ------------------------------------------------------------
// Agrupar OT — administración de la relación hija → madre
// ------------------------------------------------------------
function otsDisponiblesSelect() {
  const madres = mapaMadres(); // hija -> madre
  const madresSet = new Set(GRUPOS.map(g => g.n_ot_madre)); // OT que ya son madre de alguna hija
  const todas = [...new Set(ITEMS.map(it => (it.n_ot || '').trim()).filter(Boolean))]
    .filter(ot => !esArchivada(ot)) // una OT archivada no se vuelve a tocar acá
    .sort((a, b) => a.localeCompare(b, 'es'));
  return { todas, madres, madresSet };
}

let MRG_MADRE_SEL = ''; // OT madre elegida en "Agrupar OT" — se mantiene entre renders

// Candidatas para "OT madre": cualquier OT no archivada que todavía no
// sea hija de otra (una OT que ya tiene madre no puede tener una
// segunda) — SÍ puede ya ser madre de otras hijas, elegirla de nuevo es
// cómo se le suman más adicionales.
function otsCandidatasMadre() {
  const { todas, madres } = otsDisponiblesSelect();
  return todas.filter(ot => !madres.has(ot));
}

// Candidatas para tildar como "adicional" de la madre elegida: además de
// no ser ya hija de otra, tampoco puede ser YA madre de sus propias
// hijas (evita cadenas hija→hija→madre — una OT no puede tener 2 madres
// ni ser a la vez madre y adicional de otra) ni ser la madre elegida.
function otsCandidatasHija(madreSeleccionada) {
  const { todas, madres, madresSet } = otsDisponiblesSelect();
  return todas.filter(ot => ot !== madreSeleccionada && !madres.has(ot) && !madresSet.has(ot));
}

function renderGrupos() {
  const candidatasMadre = otsCandidatasMadre();

  const selMadre = document.getElementById('mrog_madre');
  if (selMadre) {
    const opciones = candidatasMadre.map(ot => `<option value="${escAttr(ot)}">${escAttr(formatOT(ot))}</option>`).join('');
    selMadre.innerHTML = `<option value="">— Elegí una OT —</option>${opciones}`;
    selMadre.value = candidatasMadre.includes(MRG_MADRE_SEL) ? MRG_MADRE_SEL : '';
    MRG_MADRE_SEL = selMadre.value;
  }
  renderPanelHijas();

  const tbody = document.getElementById('t-mro-grupos');
  if (tbody) {
    tbody.innerHTML = GRUPOS.map(g => `
      <tr>
        <td>${escAttr(formatOT(g.n_ot_hija))}</td>
        <td>${escAttr(formatOT(g.n_ot_madre))}</td>
        <td><button type="button" class="bsm d mro-quitar-grupo" data-id="${escAttr(g.n_ot_hija)}">🗑️ Quitar</button></td>
      </tr>`).join('') || `<tr><td colspan="3" style="text-align:center;padding:18px;color:var(--muted)">Sin agrupaciones todavía</td></tr>`;
  }
}

// Lista de checkboxes con las OT disponibles para ser adicionales de la
// madre elegida — permite tildar varias de una y agruparlas todas
// juntas en un solo click, en vez de repetir el flujo OT por OT.
function renderPanelHijas() {
  const panel = document.getElementById('mrog_panel_hijas');
  const cont = document.getElementById('mrog_hijas_lista');
  if (!panel || !cont) return;
  if (!MRG_MADRE_SEL) {
    if (isDisclosureOpen(panel)) setDisclosure(panel, false);
    return;
  }
  if (!isDisclosureOpen(panel)) setDisclosure(panel, true);

  const q = (document.getElementById('mrog_f_q')?.value || '').trim().toUpperCase();
  let candidatas = otsCandidatasHija(MRG_MADRE_SEL);
  if (q) candidatas = candidatas.filter(ot => formatOT(ot).toUpperCase().includes(q));

  cont.innerHTML = candidatas.map(ot => `
    <label style="display:flex;align-items:center;gap:6px;font-size:13px;cursor:pointer">
      <input type="checkbox" class="mrog-check-hija" value="${escAttr(ot)}" style="width:auto">
      ${escAttr(formatOT(ot))}
    </label>`).join('') || '<div style="color:var(--muted);grid-column:1/-1">No hay otras OT disponibles para agrupar</div>';
  actualizarContadorHijas();
}

function actualizarContadorHijas() {
  const n = document.querySelectorAll('.mrog-check-hija:checked').length;
  const span = document.getElementById('mrog_contador');
  if (span) span.textContent = n;
}

async function agruparOT() {
  const madre = MRG_MADRE_SEL;
  const hijas = [...document.querySelectorAll('.mrog-check-hija:checked')].map(c => c.value);
  if (!madre) { toast('Elegí la OT madre', 'er'); return; }
  if (!hijas.length) { toast('Tildá al menos una OT adicional', 'er'); return; }

  const filas = hijas.map(hija => ({ n_ot_hija: hija, n_ot_madre: madre }));
  const { error } = await SB.from('compras_materot_ot_grupos').upsert(filas);
  if (error) { toast(error.message, 'er'); return; }
  toast(`✓ ${hijas.length} OT agrupada${hijas.length === 1 ? '' : 's'} bajo ${formatOT(madre)}`);
  await cargarTodo();
  renderGrupos();
}

async function quitarGrupo(nOtHija) {
  if (!confirm(`¿Quitar la agrupación de OT ${formatOT(nOtHija)}? Vuelve a verse como una OT independiente.`)) return;
  const { error } = await SB.from('compras_materot_ot_grupos').delete().eq('n_ot_hija', nOtHija);
  if (error) { toast(error.message, 'er'); return; }
  await cargarTodo();
  renderGrupos();
}

// ------------------------------------------------------------
export async function render(secId) {
  if (!['materot-dash', 'materot-cards', 'materot-grupos'].includes(secId)) return;
  await cargarTodo();
  if (secId === 'materot-dash') { renderDashboard(); return; }
  if (secId === 'materot-grupos') { renderGrupos(); return; }
  // materot-cards
  if (OT_ACTUAL !== null) { renderDetalle(); return; }
  renderCards();
}

export function init() {
  document.getElementById('mro_f_q')?.addEventListener('input', renderCards);
  document.getElementById('mro_f_archivadas')?.addEventListener('change', e => {
    MOSTRAR_ARCHIVADAS = e.target.checked;
    renderCards();
  });
  document.getElementById('mro_det_volver')?.addEventListener('click', volverACards);
  document.getElementById('mrd-ir-cards')?.addEventListener('click', () => document.querySelector('.nav-item[data-sec="materot-cards"]')?.click());
  document.getElementById('mro_det_toggle_archivo')?.addEventListener('click', () => {
    if (OT_ACTUAL !== null) toggleArchivoOT(OT_ACTUAL, esArchivada(OT_ACTUAL));
  });
  document.getElementById('t-mro-detalle')?.addEventListener('change', e => {
    if (e.target.classList.contains('mrod-presup-input')) guardarPrecioPresupuesto(e.target.dataset.cod, e.target.value);
  });
  document.getElementById('mro_cards_grid')?.addEventListener('click', e => {
    const btnArch = e.target.closest('.mro-toggle-archivo');
    if (btnArch) { toggleArchivoOT(btnArch.dataset.ot, btnArch.dataset.archivada === '1'); return; }
    const card = e.target.closest('.ot-card');
    if (card) abrirDetalle(card.dataset.ot);
  });
  document.getElementById('mro_det_tabs')?.addEventListener('click', async e => {
    const btn = e.target.closest('.subtab');
    if (!btn) return;
    mostrarTabOT(btn.dataset.tab, { animate: btn.dataset.tab !== 'costo' });
    if (btn.dataset.tab === 'costo') {
      if (!PRECIO_POR_ARTICULO || !HORAS_POR_OT || !DOLAR_HISTORICO) await Promise.all([cargarPreciosCotizaciones(), cargarHorasPorOT(), cargarDolarHistoricoCompleto()]);
      if (OT_TAB === 'costo') {
        renderCosto(); // repinta siempre contra la OT actual, cargue o no datos nuevos
        revealElement(document.getElementById('mro_det_panel_costo'), { axis: 'x', distance: 10, duration: 220 });
      }
    }
  });
  document.getElementById('mrod_f_rubro')?.addEventListener('change', renderDetalle);
  document.getElementById('mrod_f_sinmov')?.addEventListener('change', renderDetalle);

  document.getElementById('mro_file')?.addEventListener('change', e => {
    const file = e.target.files[0];
    if (file) cargarArchivo(file);
    e.target.value = '';
  });
  document.getElementById('mro_btn_cargar_info')?.addEventListener('click', () => document.getElementById('mro_file_info')?.click());
  document.getElementById('mro_btn_exportar_dif')?.addEventListener('click', exportarDiferencias);
  document.getElementById('mro_file_info')?.addEventListener('change', e => {
    const file = e.target.files[0];
    if (file) cargarArchivoInfo(file);
    e.target.value = '';
  });

  document.getElementById('mrog_madre')?.addEventListener('change', e => {
    const wasOpen = isDisclosureOpen(document.getElementById('mrog_panel_hijas'));
    MRG_MADRE_SEL = e.target.value;
    renderPanelHijas();
    if (MRG_MADRE_SEL && wasOpen) animateContent(document.getElementById('mrog_panel_hijas'), { distance: 8, duration: 220 });
  });
  document.getElementById('mrog_f_q')?.addEventListener('input', renderPanelHijas);
  document.getElementById('mrog_hijas_lista')?.addEventListener('change', e => {
    if (e.target.classList.contains('mrog-check-hija')) actualizarContadorHijas();
  });
  document.getElementById('mrog_agrupar')?.addEventListener('click', agruparOT);
  document.getElementById('t-mro-grupos')?.addEventListener('click', e => {
    const btn = e.target.closest('.mro-quitar-grupo');
    if (btn) quitarGrupo(btn.dataset.id);
  });
}
