// ============================================================
// Módulo Órdenes de Compra — indicador de compras
// Se alimenta del export de OC de Tango Gestión (.xlsx). No tiene
// relación con Flota — es su propio módulo, independiente.
//
// Cada fila del Excel es una LÍNEA de una orden de compra (una OC
// puede tener varios artículos). Al subir un archivo:
//   1. Se parsea en el navegador con SheetJS (no hace falta backend).
//   2. Se detectan las órdenes de compra presentes en ese archivo.
//   3. Se borran las líneas que ya hubiera cargadas de esas órdenes
//      puntuales (no se toca ninguna otra) y se insertan las nuevas.
// Esto permite tanto subir un archivo por mes (como hoy) como, más
// adelante, un archivo con el año completo re-subido cada semana
// para refrescar cantidades recibidas/pendientes — en los dos casos
// el resultado es el mismo: cada orden queda con el estado que
// figura en el último archivo donde apareció.
// ============================================================
import { SB } from '../supabase-client.js';
import { toast, fmt, norm, fechaISO, txt, num, fetchAll, escAttr, escJsArg, obtenerDolarEnFecha, irAHistorialDeArticulo, om, cm } from '../utils.js';
import { isDisclosureOpen, setDisclosure } from '../motion.js';
import { getUsuarioActual } from '../login.js';

let LINEAS = [];
// Tango (el export de OC) no trae ninguna columna de unidad de medida —
// se resuelve cruzando por código de artículo contra compras_stock_saldos
// (el export de Capataz sí trae UNIDAD_MED, ver CLAUDE.md sección 6.1),
// mismo criterio de cruzar por código que ya usa Proveedores (sección 7.1)
// para derivar grupos. Un artículo puede no tener ninguna fila en Stock
// (nunca se cargó ahí, o el mínimo/saldo quedó en 0 sin partida) — en ese
// caso queda sin unidad, no se inventa ninguna.
let UNIDADES = new Map();
// Factor kg/unidad aprendido de los equivalentes que Capataz ya trae en
// Materiales OT. No se usan formulas por descripcion: si un articulo no
// tiene datos reales para obtener el factor, se deja sin equivalente.
let KG_POR_UNIDAD = new Map();
// Tango corta DESC_ART a un largo fijo (caso real, 2026-10-13: "PINT
// POLIURETANO RAL 5017 (AZU" sin la "L YPF)" final) — se confirmó con el
// archivo real que el export de OC NO trae ninguna columna con el resto
// del texto. Capataz sí lo tiene completo en desc_adicional (mismo código
// de artículo truncado igual a los 30 caracteres, pero con el resto del
// texto en una columna aparte — ver Stock sección 6.1 y Materiales OT
// sección 13.1), así que se completa cruzando por articulo_cod contra
// compras_stock_saldos primero y compras_materot_items como respaldo. Es
// solo para mostrar (igual criterio que UNIDADES) — no se guarda en
// compras_oc_lineas ni se inventa nada para un artículo sin esa fila.
let DESC_ADIC = new Map();

// ------------------------------------------------------------
// Posible origen en Cotizaciones — pedido explícito del usuario
// (2026-10-26): "cuando cotizo tengo un número de solicitud, luego
// descargo el Excel y hago la OC... esto debería matchear la
// cotización confirmada con la OC que se le parezca por fecha y
// precio". Se calcula en vivo, sin tabla propia ni vínculo manual que
// guardar: cada vez que se carga el módulo, se cruza por artículo +
// proveedor (mismo `cod_tango` de siempre, ver CLAUDE.md 7.1) contra
// los ítems ya CONFIRMADOS de Cotizaciones, comparando precio
// (convertido a USD con el dólar oficial de la fecha real de cada uno,
// mismo criterio que 9.6/13.12) y cercanía de fecha — la cotización se
// confirma y DESPUÉS nace la OC real en Tango, nunca al revés.
//
// Por qué no se guarda un vínculo: `compras_oc_lineas` se reemplaza
// ENTERA para las órdenes de un rango de fechas cada vez que se vuelve
// a subir el Excel de Tango (ver cargarArchivo() más abajo) — cualquier
// vínculo guardado contra esas filas se perdería solo en la próxima
// carga. Cruzar en vivo por artículo/proveedor/precio evita ese
// problema de raíz: no hay nada que se pueda desincronizar.
// ------------------------------------------------------------
let MATCH_INDEX = new Map(); // `${proveedor_id}|${cod_articulo}` -> [{precioUSD, fecha, nro_solicitud}]
let PROV_COD_TANGO = new Map(); // cod_tango -> proveedor_id (compras_proveedores)
let MATCH_POR_LINEA = new WeakMap(); // línea de compras_oc_lineas (objeto) -> {nro_solicitud, fecha, diffPct} | ausente

// ------------------------------------------------------------
// Evaluación de Proveedores (PG-7.03, ver CLAUDE.md sección 16) — un
// botón "⚠️ Evaluar esta OC" por orden, para marcar las que tuvieron un
// problema real (rechazo o aprobado con desvío). Una OC sin marcar
// cuenta como "salió bien" por default — mismo criterio con el que
// históricamente se usó el F-92 (solo se registraban los reclamos,
// nunca las entregas que salieron bien). El % de cumplimiento por
// proveedor (Proveedores → Evaluación) sale solo de contar sus OC ya
// completadas/recibidas contra cuántas de esas quedaron marcadas acá —
// no hace falta cargar nada a mano para las que salieron bien.
// ------------------------------------------------------------
let EVALUACIONES = new Map(); // orden_compra -> fila de compras_proveedores_evaluaciones
let OC_A_EVALUAR = null;

// Mismo criterio que formatOTExport() en cotizaciones.js (duplicada a
// propósito entre módulos, ver CLAUDE.md) — le saca los ceros a la
// izquierda que trae Capataz a un N° puramente numérico.
function formatNroSolicitud(nro) {
  const t = (nro || '').trim();
  if (!t) return '';
  return /^\d+$/.test(t) ? String(parseInt(t, 10)) : t;
}

async function construirIndiceCotizaciones() {
  MATCH_INDEX = new Map();
  PROV_COD_TANGO = new Map();
  const [{ data: items, error: e1 }, { data: provs, error: e2 }] = await Promise.all([
    fetchAll(() => SB.from('compras_cotizaciones_items')
      .select('id,cod_articulo,umc,ganador_proveedor_id,confirmado_en,nro_solicitud,compras_cotizaciones(created_at)')
      .eq('confirmado', true)),
    fetchAll(() => SB.from('compras_proveedores').select('id,cod_tango')),
  ]);
  if (e2) return;
  PROV_COD_TANGO = new Map((provs || []).filter(p => p.cod_tango).map(p => [p.cod_tango, p.id]));
  if (e1 || !items?.length) return;

  const itemIds = items.map(i => i.id);
  const { data: precios, error: e3 } = await fetchAll(() => SB.from('compras_cotizaciones_precios').select('item_id,proveedor_id,precio_unitario,moneda').in('item_id', itemIds));
  if (e3) return;
  // Solo interesa el precio del GANADOR de cada ítem — el resto de lo
  // cotizado no es lo que terminó comprándose.
  const precioGanador = new Map(); // `${item_id}|${proveedor_id}` -> precio
  for (const p of (precios || [])) precioGanador.set(`${p.item_id}|${p.proveedor_id}`, p);

  for (const item of items) {
    if (!item.ganador_proveedor_id || !item.nro_solicitud) continue; // sin N° de solicitud no hay nada útil que mostrar
    const precio = precioGanador.get(`${item.id}|${item.ganador_proveedor_id}`);
    if (!precio || precio.precio_unitario == null) continue;
    const fecha = (item.confirmado_en || item.compras_cotizaciones?.created_at || '').slice(0, 10);
    if (!fecha) continue;
    let precioUSD;
    if (precio.moneda === 'USD') precioUSD = Number(precio.precio_unitario);
    else {
      const tc = await obtenerDolarEnFecha(fecha); // secuencial a propósito: la primera llamada cachea todo el histórico, las siguientes resuelven solas
      precioUSD = tc ? Number(precio.precio_unitario) / tc.venta : null;
    }
    if (precioUSD == null) continue;
    const key = `${item.ganador_proveedor_id}|${item.cod_articulo}`;
    if (!MATCH_INDEX.has(key)) MATCH_INDEX.set(key, []);
    MATCH_INDEX.get(key).push({ precioUSD, fecha, nro_solicitud: item.nro_solicitud, umc: (item.umc || '').toUpperCase() });
  }
}

// Para cada línea de OC con un posible origen, elige el candidato más
// parecido (menor diferencia de precio, entre los que caen en una
// ventana de fechas causalmente razonable: la cotización se confirma
// un poco antes o el mismo día que nace la OC — nunca mucho después).
// Candidatos con más de 50% de diferencia de precio no se muestran —
// prefiere no decir nada antes que sugerir un origen poco creíble.
//
// Tango factura perfiles/chapas en su unidad nativa (MTS/MT2, ver
// UNIDADES más arriba) pero Cotizaciones los cotiza por KG (ver CLAUDE.md
// 9.1) — comparar el precio tal cual, sin esto, comparaba "$/metro"
// contra "$/kg" y descartaba el match por una diferencia de precio falsa
// (caso real detectado: PERUPN300, $87.964,81/metro en la OC vs.
// $1.900,04/kg cotizado — al dividir por el factor kg/metro de ese
// artículo quedan $1.903,6/kg, a menos de 0,2% del precio cotizado). Si
// la unidad de la OC coincide con la del candidato (`umc`), se compara
// directo como siempre; si el candidato está en KGS y la OC en otra
// unidad con factor conocido (`KG_POR_UNIDAD`, ver 5.4), se pasa el
// precio de la OC a $/kg antes de comparar. Sin esa conversión posible,
// no se compara a ciegas — mismo criterio de "mejor no decir nada".
async function calcularMatchesPorLinea(lineas) {
  MATCH_POR_LINEA = new WeakMap();
  for (const l of lineas) {
    const proveedorId = PROV_COD_TANGO.get(l.proveedor_cod);
    if (!proveedorId || !l.articulo_cod || !l.fecha || l.precio_unitario == null) continue;
    const candidatos = MATCH_INDEX.get(`${proveedorId}|${l.articulo_cod}`);
    if (!candidatos?.length) continue;
    const tc = await obtenerDolarEnFecha(l.fecha);
    if (!tc) continue;
    const unidadOc = (UNIDADES.get(l.articulo_cod) || '').toUpperCase();
    const factorKg = KG_POR_UNIDAD.get(l.articulo_cod);
    const precioOcUSDNativo = Number(l.precio_unitario) / tc.venta; // USD por unidad nativa de Tango
    let mejor = null;
    for (const c of candidatos) {
      const diasGap = Math.round((new Date(l.fecha) - new Date(c.fecha)) / 86400000);
      if (diasGap < -10 || diasGap > 120) continue;
      if (!(c.precioUSD > 0)) continue;
      let precioOcUSD;
      if (c.umc === unidadOc || (!c.umc && !unidadOc)) precioOcUSD = precioOcUSDNativo;
      else if (c.umc === 'KGS' && unidadOc !== 'KGS' && factorKg > 0) precioOcUSD = precioOcUSDNativo / factorKg;
      else continue; // unidades distintas sin conversión conocida
      const diffPct = ((precioOcUSD - c.precioUSD) / c.precioUSD) * 100;
      if (Math.abs(diffPct) > 50) continue;
      if (!mejor || Math.abs(diffPct) < Math.abs(mejor.diffPct)) mejor = { ...c, diffPct, diasGap };
    }
    if (mejor) MATCH_POR_LINEA.set(l, mejor);
  }
}

// Si TODAS las líneas de la orden que tienen match apuntan al MISMO N°
// de solicitud, y esa cobertura no es anecdótica (al menos la mitad de
// las líneas), se muestra un único aviso a nivel de la OC completa en
// vez de repetirlo línea por línea — "esta OC entera parece venir de ahí".
function matchUnificadoDeOrden(g) {
  const matches = g.lineas.map(l => MATCH_POR_LINEA.get(l)).filter(Boolean);
  if (!matches.length) return null;
  if (new Set(matches.map(m => m.nro_solicitud)).size !== 1) return null;
  if (matches.length < g.lineas.length / 2) return null;
  return matches[0];
}

function construirFactoresKg(items) {
  const acumulados = new Map();
  const pares = [
    ['cant_cotiz', 'kg_cotiz'], ['cant_plan', 'kg_plan'],
    ['cant_solic', 'kg_solic'], ['comprado', 'kgs_comprados'],
    ['cant_asig', 'kg_asig'], ['recibido', 'kg_recibido'],
    ['entregado', 'kg_entregado'],
  ];
  for (const item of items || []) {
    const codigo = item.cod_articulo;
    if (!codigo) continue;
    if (!acumulados.has(codigo)) acumulados.set(codigo, { cantidad: 0, kg: 0 });
    const total = acumulados.get(codigo);
    for (const [campoCantidad, campoKg] of pares) {
      const cantidad = Number(item[campoCantidad] || 0);
      const kg = Number(item[campoKg] || 0);
      if (cantidad > 0 && kg > 0) {
        total.cantidad += cantidad;
        total.kg += kg;
      }
    }
  }
  return new Map([...acumulados.entries()]
    .filter(([, v]) => v.cantidad > 0 && v.kg > 0)
    .map(([codigo, v]) => [codigo, v.kg / v.cantidad]));
}

function cantidadConKg(cantidad, unidad, codigoArticulo) {
  const valor = Number(cantidad || 0);
  const texto = `${formatearCantidad(valor)} ${unidad}`;
  if ((unidad || '').trim().toUpperCase() === 'KGS') return texto;
  const factor = KG_POR_UNIDAD.get(codigoArticulo);
  if (!(factor > 0)) return texto;
  const kg = valor * factor;
  return `${texto} <span style="color:var(--muted);font-weight:600;white-space:nowrap">· ≈ ${formatearCantidad(kg)} KGS</span>`;
}

// Completa la descripción cortada de Tango con el resto del texto que
// Capataz sí trae completo (ver DESC_ADIC más arriba) — sin separador,
// porque el corte cae a mitad de palabra (ej. "...(AZU" + "L YPF)").
function descripcionCompleta(desc, codigoArticulo) {
  const resto = DESC_ADIC.get(codigoArticulo);
  return resto ? `${desc || ''}${resto}` : desc;
}

function formatearCantidad(valor) {
  const n = Number(valor || 0);
  const opciones = Math.abs(n) > 0 && Math.abs(n) < 0.01
    ? { minimumFractionDigits: 4, maximumFractionDigits: 6 }
    : { maximumFractionDigits: 4 };
  return n.toLocaleString('es-AR', opciones);
}

// Montos: en las tarjetas de KPI se abrevia (K/M) para que entre cómodo y se
// lea de un vistazo; en la tabla se muestra completo pero sin decimales (no
// tiene sentido trackear centavos en un indicador de compras). El valor
// completo siempre queda en el atributo title (tooltip al pasar el mouse).
function fmtPesos(n) {
  return '$' + Math.round(Number(n) || 0).toLocaleString('es-AR');
}
function fmtCompacto(n) {
  const v = Number(n) || 0;
  const abs = Math.abs(v);
  const sign = v < 0 ? '-' : '';
  if (abs >= 1_000_000) return sign + '$' + (abs / 1_000_000).toLocaleString('es-AR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + 'M';
  if (abs >= 1_000) return sign + '$' + (abs / 1_000).toLocaleString('es-AR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + 'K';
  return fmtPesos(v);
}

// ------------------------------------------------------------
// Parseo del Excel (norm/fechaISO/txt/num viven en utils.js, compartidos con Stock)
// ------------------------------------------------------------
function parseWorkbook(arrayBuffer, filename) {
  const wb = XLSX.read(arrayBuffer, { type: 'array', cellDates: true });
  const sheet = wb.Sheets[wb.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, cellDates: true, defval: null });
  if (!rows.length) return [];

  const header = rows[0].map(norm);
  const idx = name => header.indexOf(name);
  const col = {
    fecha: idx('FECHA'), orden: idx('N_ORDEN_C'), compCod: idx('COMPRADOR'), compNom: idx('N_COMPRAD'),
    provCod: idx('COD_PROV'), provNom: idx('NOM_PROV'), artCod: idx('COD_ARTICU'), artDesc: idx('DESC_ART'),
    deposito: idx('DEPOSITO'), pedida: idx('CANT_PED'), recibida: idx('CANT_REC'), pendiente: idx('CANT_PEN'),
    precio: idx('PRECIO_UNI'), importe: idx('IMPORTE'),
  };
  for (const req of ['fecha', 'orden', 'artCod']) {
    if (col[req] === -1) throw new Error(`No se encontró la columna esperada en el archivo (falta "${req}").`);
  }

  const out = [];
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    if (!r || r.every(c => c === null || c === '')) continue;
    const orden = txt(r[col.orden]);
    const articulo = txt(r[col.artCod]);
    if (!orden || !articulo) continue;
    out.push({
      orden_compra: orden,
      fecha: fechaISO(r[col.fecha]),
      comprador_cod: col.compCod >= 0 ? txt(r[col.compCod]) : null,
      comprador_nombre: col.compNom >= 0 ? txt(r[col.compNom]) : null,
      proveedor_cod: col.provCod >= 0 ? txt(r[col.provCod]) : null,
      proveedor_nombre: col.provNom >= 0 ? txt(r[col.provNom]) : null,
      articulo_cod: articulo,
      articulo_desc: col.artDesc >= 0 ? txt(r[col.artDesc]) : null,
      deposito: col.deposito >= 0 ? txt(r[col.deposito]) : null,
      cant_pedida: col.pedida >= 0 ? num(r[col.pedida]) : 0,
      cant_recibida: col.recibida >= 0 ? num(r[col.recibida]) : 0,
      cant_pendiente: col.pendiente >= 0 ? num(r[col.pendiente]) : 0,
      precio_unitario: col.precio >= 0 ? num(r[col.precio]) : null,
      importe: col.importe >= 0 ? num(r[col.importe]) : null,
      archivo_origen: filename,
    });
  }
  return out;
}

// ------------------------------------------------------------
// Carga (reemplaza solo las órdenes presentes en el archivo)
// ------------------------------------------------------------
async function cargarArchivo(file) {
  let lineas;
  try {
    const buf = await file.arrayBuffer();
    lineas = parseWorkbook(buf, file.name);
  } catch (e) {
    toast('No se pudo leer el archivo: ' + e.message, 'er');
    return;
  }
  if (!lineas.length) { toast('No se encontraron filas válidas en el archivo', 'er'); return; }

  const ordenesArchivo = new Set(lineas.map(l => l.orden_compra));
  const fechas = lineas.map(l => l.fecha).filter(Boolean).sort();
  const fechaMin = fechas[0];
  const fechaMax = fechas[fechas.length - 1];

  // El archivo es "autoridad" sobre su propio rango de fechas: cualquier OC
  // ya cargada con fecha dentro de ese rango que NO aparezca en el archivo
  // nuevo probablemente fue anulada/reemplazada en Tango — se detecta acá
  // (comparando contra lo que ya hay en la base) y se avisa antes de
  // borrarla, en vez de dejarla pisada para siempre (ver CLAUDE.md 5.2).
  let desaparecidas = [];
  if (fechaMin && fechaMax) {
    const { data: existentes, error: errExist } = await fetchAll(() => SB.from('compras_oc_lineas')
      .select('orden_compra, proveedor_nombre, importe')
      .gte('fecha', fechaMin).lte('fecha', fechaMax));
    if (errExist) { toast(errExist.message, 'er'); return; }
    const mapa = new Map();
    for (const l of (existentes || [])) {
      if (ordenesArchivo.has(l.orden_compra)) continue;
      if (!mapa.has(l.orden_compra)) mapa.set(l.orden_compra, { proveedor: l.proveedor_nombre, importe: 0 });
      mapa.get(l.orden_compra).importe += l.importe || 0;
    }
    desaparecidas = [...mapa.entries()];
  }

  let mensaje = `Se leyeron ${lineas.length} líneas de ${ordenesArchivo.size} órdenes de compra.\n\n` +
    `Esto reemplaza los datos que ya hubiera cargados de esas órdenes puntuales (el resto del historial no se toca).`;
  if (desaparecidas.length) {
    mensaje += `\n\n⚠️ Estas ${desaparecidas.length} OC ya estaban cargadas (con fecha dentro del rango de este archivo) pero ya NO aparecen en el archivo nuevo — probablemente anuladas en Tango. Se van a ELIMINAR del tablero:\n` +
      desaparecidas.map(([orden, info]) => `  • ${(orden || '').trim()} — ${info.proveedor || 'Sin proveedor'} — ${fmtPesos(info.importe)}`).join('\n');
  }
  mensaje += `\n\n¿Continuar?`;

  const ok = confirm(mensaje);
  if (!ok) return;

  // Se borra por rango de fechas (no por lista de números de OC): con un
  // archivo histórico grande, la lista de órdenes puede tener miles de
  // valores distintos y un filtro `in.(...)` con todos ellos genera una
  // URL demasiado larga (Supabase responde 400 Bad Request). Borrar por
  // fecha es equivalente acá — el set de OC a borrar (las del archivo +
  // las desaparecidas) es exactamente "todo lo que ya había en ese rango
  // de fechas" — y la URL queda chica sin importar cuántas órdenes sean.
  let delQuery = SB.from('compras_oc_lineas').delete();
  delQuery = (fechaMin && fechaMax) ? delQuery.gte('fecha', fechaMin).lte('fecha', fechaMax) : delQuery.in('orden_compra', [...ordenesArchivo]);
  const { error: delErr } = await delQuery;
  if (delErr) { toast(delErr.message, 'er'); return; }

  const chunkSize = 500;
  for (let i = 0; i < lineas.length; i += chunkSize) {
    const chunk = lineas.slice(i, i + chunkSize);
    const { error } = await SB.from('compras_oc_lineas').insert(chunk);
    if (error) { toast('Error insertando: ' + error.message, 'er'); return; }
  }
  toast(`✓ ${lineas.length} líneas cargadas (${ordenesArchivo.size} órdenes)` + (desaparecidas.length ? `, ${desaparecidas.length} anulada(s) eliminada(s)` : ''));
  render('oc-todas');
}

// ------------------------------------------------------------
// Agrupado por orden — la tabla muestra una fila resumen por OC
// (desplegable) en vez de una fila por línea/artículo, porque así es
// como se piensa el problema ("esta orden ¿llegó o no llegó?"). El
// detalle de artículos con sus cantidades queda adentro, al
// desplegar cada fila.
//
// Estado de una OC (en base a cantidades, no a $ — el estado de una
// orden no depende de cuánto vale, depende de si llegó o no):
//   - PENDIENTE:  ninguna línea tiene nada recibido todavía.
//   - COMPLETADA: ninguna línea tiene nada pendiente (llegó todo).
//   - REVISAR_CIERRE: solo quedan diferencias decimales de hasta 0,01.
//   - PARCIAL:    cualquier otra combinación (llegó parte).
// ------------------------------------------------------------
// Una línea con pendiente=0 no siempre significa que llegó — Tango a
// veces cierra una línea sola sin que se haya recibido nada (o solo una
// parte), típicamente porque ese artículo se terminó comprando a otro
// proveedor por fuera de esta OC (sin pasar por una OC formal para eso).
// Caso real del usuario (2026-09-16): una línea con Pedida 2 / Recibida 0
// / Pendiente 0 se mostraba como "Recibido" (verde), como si hubiera
// llegado, cuando en realidad nunca llegó nada por esta orden.
const TOLERANCIA_CIERRE = 0.01;

function esSaldoResidual(l) {
  const pedida = Number(l.cant_pedida || 0);
  const recibida = Number(l.cant_recibida || 0);
  const pendiente = Number(l.cant_pendiente || 0);
  return pendiente > 0 && pendiente <= TOLERANCIA_CIERRE
    && Math.abs(pedida - recibida) <= TOLERANCIA_CIERRE;
}

function estadoLinea(l) {
  if (esSaldoResidual(l)) return 'REVISAR_CIERRE';
  if ((l.cant_pendiente || 0) > 0) return 'PENDIENTE';
  if ((l.cant_pedida || 0) > 0.01 && (l.cant_recibida || 0) < (l.cant_pedida || 0) - 0.01) return 'CERRADA_SIN_RECIBIR';
  return 'RECIBIDO';
}

function agruparPorOrden(lineas) {
  const map = new Map();
  for (const l of lineas) {
    if (!map.has(l.orden_compra)) {
      map.set(l.orden_compra, {
        orden_compra: l.orden_compra, fecha: l.fecha, proveedor_nombre: l.proveedor_nombre, proveedor_cod: l.proveedor_cod, comprador_nombre: l.comprador_nombre,
        importe: 0, recibido: 0, pendiente: 0, algunaRecibida: false, algunaPendiente: false,
        algunaPendienteReal: false, algunSaldoResidual: false, algunaCerradaSinRecibir: false, lineas: [],
      });
    }
    const g = map.get(l.orden_compra);
    g.importe += l.importe || 0;
    g.recibido += (l.cant_recibida || 0) * (l.precio_unitario || 0);
    g.pendiente += (l.cant_pendiente || 0) * (l.precio_unitario || 0);
    if ((l.cant_recibida || 0) > 0) g.algunaRecibida = true;
    if ((l.cant_pendiente || 0) > 0) {
      g.algunaPendiente = true;
      if (esSaldoResidual(l)) g.algunSaldoResidual = true;
      else g.algunaPendienteReal = true;
    }
    // Indicador de cumplimiento (ver CLAUDE.md sección 16) — si alguna
    // línea quedó "Cerrada sin recibir" (ver estadoLinea() más abajo) se
    // marca a nivel de OC completa, para avisar en la fila sin tener que
    // desplegar el detalle línea por línea.
    if (estadoLinea(l) === 'CERRADA_SIN_RECIBIR') g.algunaCerradaSinRecibir = true;
    g.lineas.push(l);
    if (l.fecha && (!g.fecha || l.fecha < g.fecha)) g.fecha = l.fecha;
  }
  return [...map.values()];
}

function estadoOC(g) {
  // El cierre manda sobre la recepcion: Tango puede cerrar una OC (o todas
  // sus lineas) sin recibir material. Si CANT_PEN ya es cero no debe seguir
  // apareciendo en Abiertas, aunque CANT_REC tambien sea cero.
  if (!g.algunaPendiente) return 'COMPLETADA';
  if (g.algunSaldoResidual && !g.algunaPendienteReal) return 'REVISAR_CIERRE';
  if (!g.algunaRecibida) return 'PENDIENTE';
  return 'PARCIAL';
}
const ESTADO_LABEL = { PENDIENTE: 'Pendiente', PARCIAL: 'Parcial', REVISAR_CIERRE: 'Revisar cierre', COMPLETADA: 'Completada' };
const ESTADO_CLASE = { PENDIENTE: 'vencido', PARCIAL: 'porvencer', REVISAR_CIERRE: 'revisar-cierre', COMPLETADA: 'vigente' };

// Filtros de proveedor/comprador/mes se repiten en varias sub-vistas
// (Todas, Pendientes, Parciales, Completadas) — mismo comportamiento,
// solo cambia el prefijo de ids según la sección.
function poblarFiltrosPrefijo(prefix) {
  const provSel = document.getElementById(`${prefix}_f_prov`);
  if (provSel) {
    const cur = provSel.value;
    const provs = [...new Set(LINEAS.map(l => l.proveedor_nombre).filter(Boolean))].sort();
    provSel.innerHTML = '<option value="">Todos los proveedores</option>' + provs.map(p => `<option value="${p}">${p}</option>`).join('');
    if (provs.includes(cur)) provSel.value = cur;
  }
  const compSel = document.getElementById(`${prefix}_f_comp`);
  if (compSel) {
    const cur = compSel.value;
    const comps = [...new Set(LINEAS.map(l => l.comprador_nombre).filter(Boolean))].sort();
    compSel.innerHTML = '<option value="">Todos los compradores</option>' + comps.map(c => `<option value="${c}">${c}</option>`).join('');
    if (comps.includes(cur)) compSel.value = cur;
  }
  const mesSel = document.getElementById(`${prefix}_f_mes`);
  if (mesSel) {
    const cur = mesSel.value;
    const nombres = { '01': 'Enero', '02': 'Febrero', '03': 'Marzo', '04': 'Abril', '05': 'Mayo', '06': 'Junio', '07': 'Julio', '08': 'Agosto', '09': 'Septiembre', '10': 'Octubre', '11': 'Noviembre', '12': 'Diciembre' };
    const meses = [...new Set(LINEAS.map(l => l.fecha?.slice(0, 7)).filter(Boolean))].sort().reverse();
    mesSel.innerHTML = '<option value="">Todos los meses</option>' + meses.map(m => `<option value="${m}">${nombres[m.slice(5)] || m.slice(5)} ${m.slice(0, 4)}</option>`).join('');
    if (meses.includes(cur)) mesSel.value = cur;
  }
}

function poblarFiltroAnio(selectId) {
  const sel = document.getElementById(selectId);
  if (!sel) return;
  const yaElegido = sel.dataset.tocado === '1';
  const cur = sel.value;
  const anios = [...new Set(LINEAS.map(l => l.fecha?.slice(0, 4)).filter(Boolean))].sort().reverse();
  sel.innerHTML = '<option value="">Todos los años</option>' + anios.map(a => `<option value="${a}">${a}</option>`).join('');
  const anioVigente = String(new Date().getFullYear());
  if (yaElegido && anios.includes(cur)) {
    sel.value = cur;
  } else if (anios.includes(anioVigente)) {
    sel.value = anioVigente;
  }
}

function renderKPIs(prefix, grupos, lineas) {
  const totalComprado = lineas.reduce((s, l) => s + (l.importe || 0), 0);
  const totalRecibido = lineas.reduce((s, l) => s + (l.cant_recibida || 0) * (l.precio_unitario || 0), 0);
  const totalPendiente = lineas.reduce((s, l) => s + (l.cant_pendiente || 0) * (l.precio_unitario || 0), 0);
  const pct = totalComprado > 0 ? Math.round((totalRecibido / totalComprado) * 100) : 0;
  const porEstado = { PENDIENTE: 0, PARCIAL: 0, REVISAR_CIERRE: 0, COMPLETADA: 0 };
  grupos.forEach(g => porEstado[estadoOC(g)]++);
  const set = (id, val, full) => { const el = document.getElementById(id); if (!el) return; el.textContent = val; if (full !== undefined) el.title = full; };
  set(`${prefix}_k_comprado`, fmtCompacto(totalComprado), fmtPesos(totalComprado));
  set(`${prefix}_k_recibido`, fmtCompacto(totalRecibido), fmtPesos(totalRecibido));
  set(`${prefix}_k_pendiente`, fmtCompacto(totalPendiente), fmtPesos(totalPendiente));
  set(`${prefix}_k_pct`, pct + '%');
  set(`${prefix}_k_pendientes`, porEstado.PENDIENTE);
  set(`${prefix}_k_parciales`, porEstado.PARCIAL);
  set(`${prefix}_k_revisar`, porEstado.REVISAR_CIERRE);
  set(`${prefix}_k_completadas`, porEstado.COMPLETADA);
}

// Tabla agrupada por OC: una fila resumen por orden (con totales) que
// al tocarla despliega el detalle de artículos con sus cantidades
// pedida/recibida/pendiente — ahí es donde tiene sentido ver
// cantidades, no en la fila resumen (una OC puede mezclar artículos
// de distinta unidad, no se pueden sumar cantidades entre sí).
function renderTabla(tbodyId, grupos) {
  const tb = document.getElementById(tbodyId);
  if (!tb) return;
  const ordenadas = [...grupos].sort((a, b) => (b.fecha || '').localeCompare(a.fecha || ''));
  if (!ordenadas.length) { tb.innerHTML = '<tr><td colspan="8" style="text-align:center;padding:18px;color:var(--muted)">Sin órdenes</td></tr>'; return; }
  tb.innerHTML = ordenadas.map(g => {
    const est = estadoOC(g);
    // Posible origen en Cotizaciones (ver construirIndiceCotizaciones()/
    // calcularMatchesPorLinea() más arriba) — si todas las líneas con
    // match coinciden en el mismo N° de solicitud, se muestra un único
    // aviso acá, a nivel de la OC completa, y se omite el chip por línea
    // (ver más abajo) para no repetirlo. Solo texto informativo (el N°
    // de solicitud), sin navegación a la cotización — no hace falta.
    const matchOrden = matchUnificadoDeOrden(g);
    const origenOrden = matchOrden
      ? `<div style="font-size:11px;margin-top:3px;color:var(--accent)" title="Mismo artículo, proveedor y precio (±${Math.abs(matchOrden.diffPct).toFixed(0)}%) que una cotización confirmada el ${fmt(matchOrden.fecha)}">📋 N° Sol. (Capataz): ${escAttr(formatNroSolicitud(matchOrden.nro_solicitud))}</div>`
      : '';
    const lineasOrdenadas = [...g.lineas].sort((a, b) => (a.articulo_desc || a.articulo_cod).localeCompare(b.articulo_desc || b.articulo_cod));
    const detalle = lineasOrdenadas.map(l => {
      const estL = estadoLinea(l);
      const matchLinea = !matchOrden ? MATCH_POR_LINEA.get(l) : null;
      const origenLinea = matchLinea
        ? ` <span style="font-size:11px;color:var(--accent)" title="Mismo artículo, proveedor y precio (±${Math.abs(matchLinea.diffPct).toFixed(0)}%) que una cotización confirmada el ${fmt(matchLinea.fecha)}">📋 N° Sol. ${escAttr(formatNroSolicitud(matchLinea.nro_solicitud))}</span>`
        : '';
      const unidad = UNIDADES.get(l.articulo_cod) || '';
      const descripcion = descripcionCompleta(l.articulo_desc, l.articulo_cod) || l.articulo_cod;
      // "Cerrada sin recibir" en rojo (no amarillo/verde) porque es el
      // caso que hay que revisar: Tango la cerró sin que llegara nada
      // (o solo una parte) por esta orden — normalmente porque ese
      // artículo se terminó comprando a otro proveedor por fuera de esta
      // OC. No es lo mismo que "Pendiente" (sigue abierta, se espera) ni
      // que "Recibido" (llegó lo pedido).
      const badge = estL === 'PENDIENTE' ? { cls: 'porvencer', txt: 'Pendiente' }
        : estL === 'REVISAR_CIERRE' ? { cls: 'revisar-cierre', txt: `Revisar cierre · saldo ${formatearCantidad(l.cant_pendiente)} ${unidad}` }
        : estL === 'CERRADA_SIN_RECIBIR' ? { cls: 'vencido', txt: '⚠️ Cerrada sin recibir' }
        : { cls: 'vigente', txt: 'Recibido' };
      const tituloBadge = estL === 'REVISAR_CIERRE'
        ? ' title="Pedido y recibido coinciden dentro de 0,01, pero Tango conserva un saldo mínimo. Revisá y cerrá la OC en Tango."'
        : estL === 'CERRADA_SIN_RECIBIR'
        ? ' title="Tango cerró esta línea sin recibir lo pedido (o recibió solo una parte) — probablemente se compró a otro proveedor por fuera de esta OC"'
        : '';
      // Línea todavía con saldo real (PENDIENTE o REVISAR_CIERRE, ver
      // estadoLinea()) — caso real del usuario: le llegó parte de la OC
      // pero un artículo puntual nunca lo recibió y quiere salir a
      // comprarlo aparte; este botón lo manda directo al Historial de
      // precios de Cotizaciones para ese artículo (quién más lo cotizó y
      // a cuánto), sin tener que buscarlo a mano. Deep-link entre módulos
      // sin import cruzado (ver irAHistorialDeArticulo() en utils.js).
      const linkHistorial = (l.cant_pendiente || 0) > 0
        ? ` <button type="button" class="bsm" title="Ver quién más cotizó este artículo (Historial de precios en Cotizaciones)" onclick="window.oc.irAHistorialArticulo('${escJsArg(l.articulo_cod)}','${escJsArg(descripcion)}')" style="padding:1px 6px;font-size:11px;margin-left:4px">📈 Buscar proveedor</button>`
        : '';
      return `<div class="oc-linea">
        <div class="oc-linea-desc">${descripcion}</div>
        <div>Pedida: <strong>${cantidadConKg(l.cant_pedida, unidad, l.articulo_cod)}</strong></div>
        <div>Recibida: <strong>${cantidadConKg(l.cant_recibida, unidad, l.articulo_cod)}</strong></div>
        <div>Pendiente: <strong>${cantidadConKg(l.cant_pendiente, unidad, l.articulo_cod)}</strong></div>
        <div>Precio unit.: <strong>${fmtPesos(l.precio_unitario)}</strong></div>
        <div>Importe: <strong>${fmtPesos(l.importe)}</strong></div>
        <div><span class="badge ${badge.cls}"${tituloBadge}>${badge.txt}</span>${origenLinea}${linkHistorial}</div>
      </div>`;
    }).join('');
    // Evaluación de Proveedores (PG-7.03, ver CLAUDE.md sección 16) — si
    // ya se marcó esta OC, un badge con el veredicto (que también abre el
    // modal para corregirla/quitarla); si no, un botón neutro para
    // marcarla recién cuando haga falta.
    const evaluacion = EVALUACIONES.get(g.orden_compra);
    const botonEval = evaluacion
      ? `<button class="bsm sto-accion" style="color:${evaluacion.resultado === 'RECHAZADO' ? 'var(--red)' : 'var(--orange)'}" title="${escAttr(evaluacion.observacion || 'Sin observación cargada')}" onclick="window.oc.abrirEvaluarOC('${escJsArg(g.orden_compra)}')">${evaluacion.resultado === 'RECHAZADO' ? '🔴 Rechazada' : '🟠 Con desvío'}</button>`
      : `<button class="bsm sto-accion" title="Marcar un problema real con esta OC (rechazo o aprobado con desvío)" onclick="window.oc.abrirEvaluarOC('${escJsArg(g.orden_compra)}')">⚠️ Evaluar</button>`;
    // Indicador automático de cumplimiento (ver CLAUDE.md sección 16): si
    // ya se evaluó a mano, ese badge (arriba) ya es la señal principal —
    // este aviso solo se muestra mientras no hay evaluación manual, para
    // no duplicar el mensaje (coincide con el criterio de
    // calcularEvaluaciones() en proveedores.js: cuenta como desvío básico
    // solo si no hay evaluación manual sobre la misma OC).
    const avisoCerradaSinRecibir = (g.algunaCerradaSinRecibir && !evaluacion)
      ? `<span class="badge revisar-cierre" style="margin-right:6px" title="Cuenta como un desvío básico (automático) en Proveedores → Evaluación">⚠️ Cerrada sin recibir</span>`
      : '';
    return `<tr class="oc-row" tabindex="0" aria-expanded="false">
      <td><span class="oc-chevron" aria-hidden="true">▸</span> ${g.orden_compra}${origenOrden}</td>
      <td>${fmt(g.fecha)}</td>
      <td>${g.proveedor_nombre || '–'}</td>
      <td>${g.comprador_nombre || '–'}</td>
      <td>${g.lineas.length}</td>
      <td><span class="badge ${ESTADO_CLASE[est]}">${ESTADO_LABEL[est]}</span></td>
      <td>${fmtPesos(g.importe)}</td>
      <td>${avisoCerradaSinRecibir}${botonEval} <button class="bsm d oc-del" title="Eliminar esta OC del tablero (no afecta a Tango)" onclick="window.oc.eliminarOrden('${g.orden_compra}')">🗑️</button></td>
    </tr>
    <tr class="oc-detail" style="display:none"><td colspan="8">${detalle}</td></tr>`;
  }).join('');
}

function initExpandCollapse(tbodyId) {
  const tbody = document.getElementById(tbodyId);
  tbody?.addEventListener('click', e => {
    if (e.target.closest('button, a, input, select, textarea, label')) return;
    const row = e.target.closest('.oc-row');
    if (!row) return;
    const detailRow = row.nextElementSibling;
    if (!detailRow || !detailRow.classList.contains('oc-detail')) return;
    const isOpen = isDisclosureOpen(detailRow);
    setDisclosure(detailRow, !isOpen, { trigger: row });
    const chevron = row.querySelector('.oc-chevron');
    if (chevron) chevron.style.transform = isOpen ? 'rotate(0deg)' : 'rotate(90deg)';
  });
  tbody?.addEventListener('keydown', e => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const row = e.target.closest('.oc-row');
    if (!row || e.target !== row) return;
    e.preventDefault();
    row.click();
  });
}

// Borrado manual de una OC completa (todas sus líneas) — para casos
// como una OC cargada por error o anulada/reemplazada en Tango: como
// la carga de archivo solo reemplaza las órdenes presentes en el
// Excel subido, una orden anulada que ya no aparece en los archivos
// nuevos NUNCA se borra sola (no hay nada que la reemplace), queda
// pisada en el tablero para siempre hasta que se borre a mano acá.
async function eliminarOrden(orden) {
  if (!confirm(`¿Eliminar la OC ${orden} de este tablero?\n\nEsto borra sus líneas de este indicador (no afecta nada en Tango). Usalo para OC cargadas por error o anuladas/reemplazadas que ya no deberían figurar.`)) return;
  const { error } = await SB.from('compras_oc_lineas').delete().eq('orden_compra', orden);
  if (error) { toast(error.message, 'er'); return; }
  toast(`✓ OC ${orden} eliminada del tablero`);
  const secId = document.querySelector('.sec.on')?.id?.replace(/^s-/, '');
  if (secId) render(secId);
}

// ------------------------------------------------------------
// Evaluación de Proveedores (PG-7.03) — abrir/guardar/quitar el
// veredicto de una OC puntual. El proveedor se resuelve solo por
// cod_tango (mismo cruce que ya usa el resto del módulo, ver
// construirIndiceCotizaciones()); si todavía no tiene ficha propia en
// compras_proveedores se le crea en el momento (mismo criterio que un
// proveedor "detectado" en Proveedores/Cotizaciones, ver CLAUDE.md 7.2).
// ------------------------------------------------------------
function abrirEvaluarOC(orden) {
  const g = agruparPorOrden(LINEAS).find(x => x.orden_compra === orden);
  if (!g) return;
  OC_A_EVALUAR = orden;
  const existente = EVALUACIONES.get(orden);
  document.getElementById('mEVALUAROC_t').textContent = `⚠️ Evaluar OC ${orden} — ${g.proveedor_nombre || 'sin proveedor'}`;
  document.querySelectorAll('input[name="eoc_resultado"]').forEach(r => { r.checked = r.value === existente?.resultado; });
  const obs = document.getElementById('eoc_observacion');
  if (obs) obs.value = existente?.observacion || '';
  const quitarBtn = document.getElementById('eoc_quitar');
  if (quitarBtn) quitarBtn.style.display = existente ? '' : 'none';
  om('mEVALUAROC');
}

async function confirmarEvaluarOC(e) {
  e.preventDefault();
  const orden = OC_A_EVALUAR;
  const g = agruparPorOrden(LINEAS).find(x => x.orden_compra === orden);
  if (!orden || !g) return;
  const resultado = document.querySelector('input[name="eoc_resultado"]:checked')?.value;
  if (!resultado) { toast('Elegí Rechazado o Aprobado con desvío', 'er'); return; }
  const observacion = document.getElementById('eoc_observacion')?.value.trim() || null;

  let proveedorId = g.proveedor_cod ? PROV_COD_TANGO.get(g.proveedor_cod) : null;
  if (!proveedorId && g.proveedor_cod) {
    const { data: nuevo, error: eNuevo } = await SB.from('compras_proveedores')
      .insert({ nombre: g.proveedor_nombre, cod_tango: g.proveedor_cod }).select().single();
    if (!eNuevo) { proveedorId = nuevo.id; PROV_COD_TANGO.set(g.proveedor_cod, proveedorId); }
  }

  const payload = {
    orden_compra: orden,
    proveedor_id: proveedorId,
    proveedor_nombre: g.proveedor_nombre || null,
    resultado,
    observacion,
    creado_por: getUsuarioActual()?.nombre || null,
  };
  const { data, error } = await SB.from('compras_proveedores_evaluaciones').upsert(payload, { onConflict: 'orden_compra' }).select().single();
  if (error) { toast(error.message, 'er'); return; }

  EVALUACIONES.set(orden, data);
  OC_A_EVALUAR = null;
  cm('mEVALUAROC');
  toast(`✓ Evaluación guardada para la OC ${orden}`);
  const secId = document.querySelector('.sec.on')?.id?.replace(/^s-/, '');
  if (secId) render(secId);
}

async function quitarEvaluacionOC() {
  const orden = OC_A_EVALUAR;
  if (!orden) return;
  if (!confirm(`¿Quitar la evaluación de la OC ${orden}? Vuelve a contar como "sin problemas" para el proveedor.`)) return;
  const { error } = await SB.from('compras_proveedores_evaluaciones').delete().eq('orden_compra', orden);
  if (error) { toast(error.message, 'er'); return; }
  EVALUACIONES.delete(orden);
  OC_A_EVALUAR = null;
  cm('mEVALUAROC');
  toast(`✓ Evaluación de la OC ${orden} eliminada`);
  const secId = document.querySelector('.sec.on')?.id?.replace(/^s-/, '');
  if (secId) render(secId);
}

// Buscador de artículo (código o descripción) — pedido explícito del
// usuario para poder saber a qué OC corresponde/se compró un artículo
// puntual, sin tener que consultarlo a mano. Acento/case-insensitive
// (mismo criterio que el resto del tablero, ver norm() en utils.js) y
// busca tanto en el código como en la descripción completa (incluido
// el agregado de desc_adicional, ver descripcionCompleta()).
function filtrarPorArticulo(lineas, q) {
  const n = norm(q || '').trim();
  if (!n) return lineas;
  return lineas.filter(l => norm(l.articulo_cod).includes(n) || norm(descripcionCompleta(l.articulo_desc, l.articulo_cod)).includes(n));
}

function aplicarFiltrosYRender() {
  const provSel = document.getElementById('oc_f_prov')?.value || '';
  const compSel = document.getElementById('oc_f_comp')?.value || '';
  const mesSel = document.getElementById('oc_f_mes')?.value || '';
  const estSel = document.getElementById('oc_f_est')?.value || '';
  const articuloSel = document.getElementById('oc_f_articulo')?.value || '';

  let lineas = LINEAS;
  if (provSel) lineas = lineas.filter(l => l.proveedor_nombre === provSel);
  if (compSel) lineas = lineas.filter(l => l.comprador_nombre === compSel);
  if (mesSel) lineas = lineas.filter(l => l.fecha?.slice(0, 7) === mesSel);
  lineas = filtrarPorArticulo(lineas, articuloSel);

  let grupos = agruparPorOrden(lineas);
  if (estSel) grupos = grupos.filter(g => estadoOC(g) === estSel);
  const ordenesVisibles = new Set(grupos.map(g => g.orden_compra));
  const lineasVisibles = lineas.filter(l => ordenesVisibles.has(l.orden_compra));

  renderKPIs('oc', grupos, lineasVisibles);

  // "Ocultar completadas" solo recorta lo que se ve en la tabla (para
  // no tener que scrollear entre decenas de OC ya cerradas) — no toca
  // los KPIs, que siguen reflejando el total real aunque estén ocultas.
  const ocultarCompletadas = document.getElementById('oc_f_ocultar_completadas')?.checked;
  const gruposTabla = (ocultarCompletadas && estSel !== 'COMPLETADA')
    ? grupos.filter(g => estadoOC(g) !== 'COMPLETADA')
    : grupos;
  renderTabla('t-oc', gruposTabla);
}

// ------------------------------------------------------------
// Gráficos del Dashboard (Chart.js, cargado por CDN en index.html)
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

const MESES_CORTO = { '01': 'Ene', '02': 'Feb', '03': 'Mar', '04': 'Abr', '05': 'May', '06': 'Jun', '07': 'Jul', '08': 'Ago', '09': 'Sep', '10': 'Oct', '11': 'Nov', '12': 'Dic' };

function datosEvolucionMensual(lineas) {
  const map = new Map();
  for (const l of lineas) {
    const mes = l.fecha?.slice(0, 7);
    if (!mes) continue;
    if (!map.has(mes)) map.set(mes, { comprado: 0, recibido: 0 });
    const m = map.get(mes);
    m.comprado += l.importe || 0;
    m.recibido += (l.cant_recibida || 0) * (l.precio_unitario || 0);
  }
  const meses = [...map.keys()].sort();
  return {
    labels: meses.map(m => `${MESES_CORTO[m.slice(5)] || m.slice(5)} ${m.slice(2, 4)}`),
    comprado: meses.map(m => map.get(m).comprado),
    recibido: meses.map(m => map.get(m).recibido),
  };
}

function datosTopProveedoresPendiente(grupos, n = 8) {
  const map = new Map();
  for (const g of grupos) {
    if (g.pendiente <= 0.01) continue;
    const key = g.proveedor_nombre || 'Sin proveedor';
    map.set(key, (map.get(key) || 0) + g.pendiente);
  }
  return [...map.entries()].sort((a, b) => b[1] - a[1]).slice(0, n);
}

function datosTopCompradoresVolumen(grupos, n = 8) {
  const map = new Map();
  for (const g of grupos) {
    const key = g.comprador_nombre || 'Sin comprador';
    map.set(key, (map.get(key) || 0) + g.importe);
  }
  return [...map.entries()].sort((a, b) => b[1] - a[1]).slice(0, n);
}

function renderGraficosDashboard(grupos, lineas) {
  if (typeof Chart === 'undefined') return;
  const cssVars = getComputedStyle(document.documentElement);
  const colorMuted = cssVars.getPropertyValue('--muted').trim();
  const colorBorder = cssVars.getPropertyValue('--border').trim();
  const colorBg2 = cssVars.getPropertyValue('--bg2').trim();
  Chart.defaults.color = colorMuted;
  Chart.defaults.borderColor = colorBorder;
  Chart.defaults.font.family = cssVars.getPropertyValue('--font').trim() || "'Plus Jakarta Sans',system-ui,sans-serif";
  Chart.defaults.font.size = 14;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) Chart.defaults.animation = false;

  const evol = datosEvolucionMensual(lineas);
  renderChart('evol', 'ocd_chart_evol', {
    type: 'bar',
    data: {
      labels: evol.labels,
      datasets: [
        { label: 'Comprado', data: evol.comprado, backgroundColor: chartColor('--chart-1', '#3b82f6'), borderRadius: 4 },
        { label: 'Recibido', data: evol.recibido, backgroundColor: chartColor('--chart-2', '#22c55e'), borderRadius: 4 },
      ],
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      plugins: { legend: { position: 'bottom' }, tooltip: { callbacks: { label: ctx => `${ctx.dataset.label}: ${fmtPesos(ctx.raw)}` } } },
      scales: { y: { ticks: { callback: v => fmtCompacto(v) } } },
    },
  });

  const porEstado = { PENDIENTE: 0, PARCIAL: 0, REVISAR_CIERRE: 0, COMPLETADA: 0 };
  grupos.forEach(g => porEstado[estadoOC(g)]++);
  renderChart('estado', 'ocd_chart_estado', {
    type: 'doughnut',
    data: {
      labels: ['Pendientes', 'Parciales', 'Revisar cierre', 'Completadas'],
      datasets: [{ data: [porEstado.PENDIENTE, porEstado.PARCIAL, porEstado.REVISAR_CIERRE, porEstado.COMPLETADA], backgroundColor: [chartColor('--yellow', '#f59e0b'), chartColor('--orange', '#f97316'), chartColor('--purple', '#a855f7'), chartColor('--green', '#22c55e')], borderColor: colorBg2, borderWidth: 2 }],
    },
    options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: 'bottom' } } },
  });

  const topProv = datosTopProveedoresPendiente(grupos);
  renderChart('prov', 'ocd_chart_prov', {
    type: 'bar',
    data: { labels: topProv.map(p => p[0]), datasets: [{ label: 'Pendiente', data: topProv.map(p => p[1]), backgroundColor: chartColor('--chart-3', '#f59e0b'), borderRadius: 4 }] },
    options: {
      indexAxis: 'y', responsive: true, maintainAspectRatio: false,
      plugins: { legend: { display: false }, tooltip: { callbacks: { label: ctx => fmtPesos(ctx.raw) } } },
      scales: { x: { ticks: { callback: v => fmtCompacto(v) } } },
    },
  });

  const topComp = datosTopCompradoresVolumen(grupos);
  renderChart('comp', 'ocd_chart_comp', {
    type: 'bar',
    data: { labels: topComp.map(c => c[0]), datasets: [{ label: 'Comprado', data: topComp.map(c => c[1]), backgroundColor: chartColor('--chart-5', '#6366f1'), borderRadius: 4 }] },
    options: {
      indexAxis: 'y', responsive: true, maintainAspectRatio: false,
      plugins: { legend: { display: false }, tooltip: { callbacks: { label: ctx => fmtPesos(ctx.raw) } } },
      scales: { x: { ticks: { callback: v => fmtCompacto(v) } } },
    },
  });
}

// Dashboard: panorama general, con filtro opcional de año (útil una
// vez que hay varios años de historial cargados) + accesos rápidos a
// cada sub-vista.
function renderDashboard() {
  poblarFiltroAnio('ocd_f_anio');
  const anio = document.getElementById('ocd_f_anio')?.value || '';
  const lineas = anio ? LINEAS.filter(l => l.fecha?.slice(0, 4) === anio) : LINEAS;

  const grupos = agruparPorOrden(lineas);
  renderKPIs('ocd', grupos, lineas);
  const porEstado = { PENDIENTE: 0, PARCIAL: 0, REVISAR_CIERRE: 0, COMPLETADA: 0 };
  grupos.forEach(g => porEstado[estadoOC(g)]++);
  const setTxt = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
  setTxt('ocd-ir-abiertas', `🕐 Ver abiertas (${porEstado.PENDIENTE + porEstado.PARCIAL + porEstado.REVISAR_CIERRE})`);
  setTxt('ocd-ir-comp', `✅ Ver completadas (${porEstado.COMPLETADA})`);
  renderGraficosDashboard(grupos, lineas);
}

// Abiertas: pendientes + parciales + revisar cierre juntas (una orden
// con algo por recibir sigue abierta; los residuos mínimos se destacan
// para que no se confundan con una recepción verdaderamente incompleta).
function renderAbiertas() {
  poblarFiltrosPrefijo('oca');
  const prov = document.getElementById('oca_f_prov')?.value || '';
  const comp = document.getElementById('oca_f_comp')?.value || '';
  const mes = document.getElementById('oca_f_mes')?.value || '';
  const articulo = document.getElementById('oca_f_articulo')?.value || '';

  let lineas = LINEAS;
  if (prov) lineas = lineas.filter(l => l.proveedor_nombre === prov);
  if (comp) lineas = lineas.filter(l => l.comprador_nombre === comp);
  if (mes) lineas = lineas.filter(l => l.fecha?.slice(0, 7) === mes);
  lineas = filtrarPorArticulo(lineas, articulo);

  const grupos = agruparPorOrden(lineas).filter(g => estadoOC(g) !== 'COMPLETADA');
  const porEstado = { PENDIENTE: 0, PARCIAL: 0, REVISAR_CIERRE: 0 };
  grupos.forEach(g => porEstado[estadoOC(g)]++);
  const importeTotal = grupos.reduce((s, g) => s + g.importe, 0);
  const setTxt = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
  setTxt('oca_k_pendientes', porEstado.PENDIENTE);
  setTxt('oca_k_parciales', porEstado.PARCIAL);
  setTxt('oca_k_revisar', porEstado.REVISAR_CIERRE);
  const impEl = document.getElementById('oca_k_importe');
  if (impEl) { impEl.textContent = fmtCompacto(importeTotal); impEl.title = fmtPesos(importeTotal); }

  renderTabla('t-oc-abiertas', grupos);
}

// ------------------------------------------------------------
// Exportar pendientes (Abiertas) a Excel — pedido explícito del
// usuario (2026-10-27): poder reclamarle a un proveedor por mail lo
// que todavía no entregó, sin armar la lista a mano. Respeta los
// mismos filtros de proveedor/comprador/mes que se estén viendo en
// pantalla (mismo criterio que "📥 Exportar (.xlsx)" de Stock → A
// comprar, sección 6.3) y solo incluye líneas con saldo pendiente
// real (cant_pendiente > 0 — una línea "Cerrada sin recibir" ya tiene
// pendiente = 0, no hay nada que reclamar ahí, ver estadoLinea()).
// ------------------------------------------------------------
function exportarPendientesAbiertas() {
  const prov = document.getElementById('oca_f_prov')?.value || '';
  const comp = document.getElementById('oca_f_comp')?.value || '';
  const mes = document.getElementById('oca_f_mes')?.value || '';
  const articulo = document.getElementById('oca_f_articulo')?.value || '';

  let lineas = LINEAS;
  lineas = filtrarPorArticulo(lineas, articulo);
  if (prov) lineas = lineas.filter(l => l.proveedor_nombre === prov);
  if (comp) lineas = lineas.filter(l => l.comprador_nombre === comp);
  if (mes) lineas = lineas.filter(l => l.fecha?.slice(0, 7) === mes);

  const pendientes = lineas.filter(l => (l.cant_pendiente || 0) > 0);
  if (!pendientes.length) { toast('No hay artículos pendientes de recibir con estos filtros', 'er'); return; }

  pendientes.sort((a, b) => (a.proveedor_nombre || '').localeCompare(b.proveedor_nombre || '')
    || (a.orden_compra || '').localeCompare(b.orden_compra || '')
    || (a.articulo_desc || a.articulo_cod || '').localeCompare(b.articulo_desc || b.articulo_cod || ''));

  const datos = pendientes.map(l => ({
    'Proveedor': l.proveedor_nombre || '',
    'N° OC': (l.orden_compra || '').trim(),
    'Fecha OC': fmt(l.fecha),
    'Código': l.articulo_cod,
    'Descripción': descripcionCompleta(l.articulo_desc, l.articulo_cod) || l.articulo_cod,
    'Unidad': UNIDADES.get(l.articulo_cod) || '',
    'Cant. pedida': l.cant_pedida || 0,
    'Cant. recibida': l.cant_recibida || 0,
    'Cant. pendiente': l.cant_pendiente || 0,
    'Importe pendiente': Math.round((l.cant_pendiente || 0) * (l.precio_unitario || 0)),
  }));
  const ws = XLSX.utils.json_to_sheet(datos);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Pendientes');
  const fecha = new Date().toISOString().slice(0, 10);
  XLSX.writeFile(wb, `oc-pendientes_${fecha}.xlsx`);
}

// Completadas: mismo componente (filtros + resumen chico + tabla
// agrupada) que Abiertas, pero con el estado fijo en COMPLETADA.
function renderSeccionEstado(prefix, tbodyId, estadoFijo) {
  poblarFiltrosPrefijo(prefix);
  const prov = document.getElementById(`${prefix}_f_prov`)?.value || '';
  const comp = document.getElementById(`${prefix}_f_comp`)?.value || '';
  const mes = document.getElementById(`${prefix}_f_mes`)?.value || '';
  const articulo = document.getElementById(`${prefix}_f_articulo`)?.value || '';

  let lineas = LINEAS;
  if (prov) lineas = lineas.filter(l => l.proveedor_nombre === prov);
  if (comp) lineas = lineas.filter(l => l.comprador_nombre === comp);
  if (mes) lineas = lineas.filter(l => l.fecha?.slice(0, 7) === mes);
  lineas = filtrarPorArticulo(lineas, articulo);

  const grupos = agruparPorOrden(lineas).filter(g => estadoOC(g) === estadoFijo);
  const importeTotal = grupos.reduce((s, g) => s + g.importe, 0);
  const cantEl = document.getElementById(`${prefix}_k_cant`);
  if (cantEl) cantEl.textContent = grupos.length;
  const impEl = document.getElementById(`${prefix}_k_importe`);
  if (impEl) { impEl.textContent = fmtCompacto(importeTotal); impEl.title = fmtPesos(importeTotal); }

  renderTabla(tbodyId, grupos);
}

const SECCIONES_ESTADO = [
  { prefix: 'occ', tbodyId: 't-oc-comp', estado: 'COMPLETADA' },
];

const TBODY_POR_SECCION = { 'oc-abiertas': 't-oc-abiertas', 'oc-comp': 't-oc-comp', 'oc-todas': 't-oc' };

export async function render(secId) {
  const tbodyId = TBODY_POR_SECCION[secId];
  if (tbodyId) { const tb = document.getElementById(tbodyId); if (tb) tb.innerHTML = '<tr><td colspan="7" class="loading">Cargando...</td></tr>'; }

  const [{ data, error }, { data: saldos, error: eSaldos }, { data: materialesKg, error: eKg }, { data: evaluaciones, error: eEval }] = await Promise.all([
    fetchAll(() => SB.from('compras_oc_lineas').select('*')),
    fetchAll(() => SB.from('compras_stock_saldos').select('cod_articulo,unidad_medida,desc_adicional')),
    fetchAll(() => SB.from('compras_materot_items').select('cod_articulo,desc_adicional,cant_cotiz,kg_cotiz,cant_plan,kg_plan,cant_solic,kg_solic,comprado,kgs_comprados,cant_asig,kg_asig,recibido,kg_recibido,entregado,kg_entregado')),
    fetchAll(() => SB.from('compras_proveedores_evaluaciones').select('*')),
  ]);
  if (error) {
    if (tbodyId) { const tb = document.getElementById(tbodyId); if (tb) tb.innerHTML = `<tr><td colspan="7" style="color:var(--red);padding:12px">${error.message}</td></tr>`; }
    return;
  }
  LINEAS = data || [];
  if (!eSaldos) UNIDADES = new Map((saldos || []).filter(s => s.unidad_medida).map(s => [s.cod_articulo, s.unidad_medida]));
  KG_POR_UNIDAD = eKg ? new Map() : construirFactoresKg(materialesKg || []);
  // sql/037_proveedores_evaluacion_oc.sql todavía puede no estar corrida
  // en la base real — si la tabla no existe, el módulo sigue funcionando
  // igual, solo sin badges de evaluación (mismo criterio de tolerancia
  // que cargarProveedoresConCuit() en Notas de Pedido, ver CLAUDE.md 8.3).
  EVALUACIONES = eEval ? new Map() : new Map((evaluaciones || []).map(ev => [ev.orden_compra, ev]));
  // Materiales OT primero, Stock pisa después — no hay un criterio real
  // para preferir una fuente sobre la otra (las dos vienen de Capataz y
  // deberían traer el mismo texto), el orden es arbitrario.
  DESC_ADIC = new Map([
    ...(eKg ? [] : (materialesKg || []).filter(m => m.desc_adicional).map(m => [m.cod_articulo, m.desc_adicional])),
    ...(eSaldos ? [] : (saldos || []).filter(s => s.desc_adicional).map(s => [s.cod_articulo, s.desc_adicional])),
  ]);
  await construirIndiceCotizaciones();
  await calcularMatchesPorLinea(LINEAS);

  if (secId === 'oc-abiertas') { renderAbiertas(); return; }
  const seccion = SECCIONES_ESTADO.find(s => s.tbodyId === tbodyId);
  if (seccion) { renderSeccionEstado(seccion.prefix, seccion.tbodyId, seccion.estado); return; }
  if (secId === 'oc-todas') { poblarFiltrosPrefijo('oc'); aplicarFiltrosYRender(); return; }
  renderDashboard();
}

export function init() {
  document.getElementById('oc_file')?.addEventListener('change', e => {
    const file = e.target.files[0];
    e.target.value = '';
    if (file) cargarArchivo(file);
  });
  ['oc_f_prov', 'oc_f_comp', 'oc_f_mes', 'oc_f_est', 'oc_f_ocultar_completadas'].forEach(id => document.getElementById(id)?.addEventListener('change', aplicarFiltrosYRender));
  document.getElementById('oc_f_articulo')?.addEventListener('input', aplicarFiltrosYRender);
  initExpandCollapse('t-oc');

  ['prov', 'comp', 'mes'].forEach(k => document.getElementById(`oca_f_${k}`)?.addEventListener('change', renderAbiertas));
  document.getElementById('oca_f_articulo')?.addEventListener('input', renderAbiertas);
  initExpandCollapse('t-oc-abiertas');
  document.getElementById('oca_export')?.addEventListener('click', exportarPendientesAbiertas);

  SECCIONES_ESTADO.forEach(({ prefix, tbodyId, estado }) => {
    ['prov', 'comp', 'mes'].forEach(k => document.getElementById(`${prefix}_f_${k}`)?.addEventListener('change', () => renderSeccionEstado(prefix, tbodyId, estado)));
    document.getElementById(`${prefix}_f_articulo`)?.addEventListener('input', () => renderSeccionEstado(prefix, tbodyId, estado));
    initExpandCollapse(tbodyId);
  });

  document.getElementById('ocd_f_anio')?.addEventListener('change', (e) => { e.target.dataset.tocado = '1'; renderDashboard(); });
  document.getElementById('ocd-ir-abiertas')?.addEventListener('click', () => document.querySelector('.nav-item[data-sec="oc-abiertas"]')?.click());
  document.getElementById('ocd-ir-comp')?.addEventListener('click', () => document.querySelector('.nav-item[data-sec="oc-comp"]')?.click());
  document.getElementById('ocd-ir-todas')?.addEventListener('click', () => document.querySelector('.nav-item[data-sec="oc-todas"]')?.click());

  document.getElementById('fEVALUAROC')?.addEventListener('submit', confirmarEvaluarOC);

  window.oc = { eliminarOrden, irAHistorialArticulo: irAHistorialDeArticulo, abrirEvaluarOC, quitarEvaluacionOC };
}
