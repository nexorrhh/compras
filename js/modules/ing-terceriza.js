// ============================================================
// Módulo Ingeniería Tercerizada — seguimiento de los encargos de
// modelado/estructuras que se tercerizan (ej. Ricardo, un ingeniero
// jubilado que trabaja desde su casa cuando Ingeniería propia no da
// abasto). Se le paga un monto final por el trabajo (no por hora), así
// que este módulo registra kilos/rendimiento ESTIMADO (lo que ya se
// calcula a mano antes de encargarle algo), la fecha de entrega
// comprometida y la real (único dato "real" disponible — no hay horas
// reales reportadas), y el monto pagado, para poder calcular costo por
// kg y por hora estimada — el dato que le sirve al directorio para
// decidir si vale la pena seguir tercerizando. Ver CLAUDE.md sección 15.
//
// Un "pedido" (el encargo que se manda, hoy por mail) puede agrupar
// varias estructuras — mismo patrón que compras_notas_pedido: un array
// `items` (jsonb), sin tabla hija.
// ============================================================
import { SB } from '../supabase-client.js';
import { toast, om, cm, fmt, today, fetchAll, escAttr, estadoVencimiento, irANotaPedidoGenerada } from '../utils.js';
import { getUsuarioActual } from '../login.js';

let PEDIDOS = [];
let PEDIDO_EDITANDO_ID = null; // null = alta, id = edición
let NOTAS_PEDIDO = []; // id/numero/proveedor_nombre/fecha/estado — solo para el vínculo manual, ver abrirVincularNP()
let PEDIDO_A_VINCULAR = null;
// id/nombre/cuit — para que "Contratista" sugiera proveedores ya dados de
// alta en Tango (ej. "Mostafa Ricardo", pedido explícito del usuario,
// 2026-12-01: "mostafa es un proveedor por ende tiene alta en tango") y
// para copiar su CUIT a la Nota de Pedido generada, ver 15.11.
let PROVEEDORES = [];
const CHARTS = {};

function simboloMoneda(m) { return m === 'USD' ? 'U$S' : '$'; }
const numFmt = (n, dec = 2) => Number(n || 0).toLocaleString('es-AR', { maximumFractionDigits: dec });
function fmtMonto(n, m) { return simboloMoneda(m) + (m === 'USD' ? ' ' : '') + numFmt(n, 2); }
function setTxt(id, v) { const el = document.getElementById(id); if (el) el.textContent = v; }

function horasEstimadas(kg, rend) {
  const k = Number(kg) || 0, r = Number(rend) || 0;
  return r > 0 ? k / r : 0;
}
// Kg "efectivo" de una estructura: el real si ya se cargó (se entregó
// con un peso distinto al estimado), si no el estimado — mismo criterio
// de "usar el dato real si está, si no el estimado" de siempre.
function kgEfectivo(it) {
  return (it.kg_real != null && it.kg_real !== '') ? Number(it.kg_real) : (Number(it.kg_estimado) || 0);
}
function totalesPedido(p) {
  const items = Array.isArray(p.items) ? p.items : [];
  return {
    kg: items.reduce((s, it) => s + kgEfectivo(it), 0),
    horas: items.reduce((s, it) => s + (Number(it.horas_estimadas) || 0), 0),
    nItems: items.length,
  };
}
// Un pedido es PENDIENTE si ninguna estructura tiene fecha real todavía,
// ENTREGADO si todas la tienen, PARCIAL en el medio.
function estadoPedido(p) {
  const items = Array.isArray(p.items) ? p.items : [];
  if (!items.length) return 'PENDIENTE';
  const entregadas = items.filter(it => it.fecha_entrega_real).length;
  if (entregadas === 0) return 'PENDIENTE';
  if (entregadas === items.length) return 'ENTREGADO';
  return 'PARCIAL';
}
// Cumplimiento de UNA estructura ya entregada: compara la fecha real
// contra la comprometida. null si todavía no se entregó (ver
// estadoVencimiento() para el semáforo de lo pendiente, en cambio).
function cumplimiento(it) {
  if (!it.fecha_entrega_real) return null;
  if (!it.fecha_entrega_comprometida) return { cls: 'comp', label: 'Entregada' };
  const real = new Date(it.fecha_entrega_real + 'T12:00:00');
  const comp = new Date(it.fecha_entrega_comprometida + 'T12:00:00');
  const dias = Math.round((real - comp) / 86400000);
  if (dias <= 0) return { cls: 'aprobado', label: dias === 0 ? 'A tiempo' : `Adelantado ${-dias}d` };
  return { cls: 'vencido', label: `Atrasado ${dias}d` };
}
// "Ritmo aprox." — kg (real o estimado) ÷ días corridos entre la fecha
// del pedido (cuándo se le asignó) y la entrega real. Es una referencia
// aproximada, no una medición real: no hay horas reales reportadas (el
// contratista cobra un monto fijo, no por hora) y si tenía más de una
// estructura asignada a la vez, el tiempo no fue exclusivo de esta —
// por eso se muestra como kg/día, nunca como "kg/hora real".
function ritmoAprox(p, it) {
  if (!it.fecha_entrega_real) return null;
  const dPedido = new Date(p.fecha + 'T12:00:00');
  const dReal = new Date(it.fecha_entrega_real + 'T12:00:00');
  const dias = Math.round((dReal - dPedido) / 86400000);
  if (dias <= 0) return null;
  return kgEfectivo(it) / dias;
}

// ------------------------------------------------------------
// Carga
// ------------------------------------------------------------
// El CUIT (sql/025_proveedores_tango_api.sql) es opcional — si esa
// migración todavía no se corrió en la base real, no tiene sentido que
// tire abajo todo el módulo por un campo que solo sirve para copiarlo a
// la Nota de Pedido generada (ver sección 15.7). Se cae a pedir sin esa
// columna; "Contratista" sigue sugiriendo proveedores igual, solo sin
// CUIT hasta que se corra esa migración.
async function cargarProveedoresConCuit() {
  const conCuit = await fetchAll(() => SB.from('compras_proveedores').select('id,nombre,cuit').order('nombre'));
  if (!conCuit.error) return conCuit;
  return fetchAll(() => SB.from('compras_proveedores').select('id,nombre').order('nombre'));
}
async function cargarTodo() {
  const [{ data, error }, { data: notas, error: errorNotas }, { data: provs, error: errorProvs }] = await Promise.all([
    fetchAll(() => SB.from('compras_ing_terceriza_pedidos').select('*').order('fecha', { ascending: false })),
    fetchAll(() => SB.from('compras_notas_pedido').select('id,numero,proveedor_nombre,fecha,estado').order('numero', { ascending: false })),
    cargarProveedoresConCuit(),
  ]);
  if (error) { toast(error.message, 'er'); return; }
  PEDIDOS = data || [];
  if (errorNotas) { toast(errorNotas.message, 'er'); return; }
  NOTAS_PEDIDO = notas || [];
  if (errorProvs) { toast(errorProvs.message, 'er'); return; }
  PROVEEDORES = provs || [];
}
function notaPorId(id) { return NOTAS_PEDIDO.find(n => n.id === id); }
// El contratista se resuelve contra el catálogo de proveedores por
// nombre exacto (mismo mecanismo que ya usa Notas de Pedido para
// `proveedor_id` — ver `guardarNota()` en notas-pedido.js), no al
// elegir una sugerencia — así sigue funcionando igual si se tipea el
// nombre completo sin usar el desplegable.
function proveedorPorNombre(nombre) { return PROVEEDORES.find(p => p.nombre === nombre); }

function todosLosItems() {
  return PEDIDOS.flatMap(p => (Array.isArray(p.items) ? p.items : []).map(it => ({ ...it, _pedido: p })));
}

// ------------------------------------------------------------
// Modal de alta/edición — un solo modal para las dos cosas: crear un
// pedido nuevo, corregir uno existente, y también "marcar entregada"
// una estructura (completar fecha real/kg real en la misma tabla de
// ítems) — no hace falta un modal aparte para cada acción.
// ------------------------------------------------------------
function filaItemInput(it = {}) {
  const horas = horasEstimadas(it.kg_estimado, it.rendimiento_estimado);
  return `<tr>
    <td><input class="ingit-ot" value="${escAttr(it.ot || '')}" placeholder="OT" style="width:65px"></td>
    <td><input class="ingit-cliente" value="${escAttr(it.cliente || '')}" placeholder="Cliente" style="width:110px"></td>
    <td><input class="ingit-tipologia" value="${escAttr(it.tipologia || '')}" placeholder="Tipología" style="width:90px"></td>
    <td><input class="ingit-desc" value="${escAttr(it.descripcion || '')}" placeholder="Descripción" style="width:160px"></td>
    <td><input class="ingit-kg" type="number" min="0" step="any" value="${it.kg_estimado ?? ''}" placeholder="Kg" style="width:70px;text-align:center"></td>
    <td><input class="ingit-rend" type="number" min="0" step="any" value="${it.rendimiento_estimado ?? ''}" placeholder="kg/h" style="width:65px;text-align:center"></td>
    <td class="ingit-horas" style="color:var(--muted);text-align:center;white-space:nowrap">${horas ? numFmt(horas) : '–'}</td>
    <td><input class="ingit-fentcomp" type="date" value="${it.fecha_entrega_comprometida || ''}" style="width:135px"></td>
    <td><input class="ingit-fentreal" type="date" value="${it.fecha_entrega_real || ''}" style="width:135px"></td>
    <td><input class="ingit-kgreal" type="number" min="0" step="any" value="${it.kg_real ?? ''}" placeholder="Kg real" style="width:70px;text-align:center"></td>
    <td><button type="button" class="bsm d ingit-del">🗑️</button></td>
  </tr>`;
}
function agregarFilaItem() {
  document.getElementById('ingp_items_body')?.insertAdjacentHTML('beforeend', filaItemInput());
}
function recalcularHorasFila(tr) {
  if (!tr) return;
  const horas = horasEstimadas(tr.querySelector('.ingit-kg')?.value, tr.querySelector('.ingit-rend')?.value);
  const celda = tr.querySelector('.ingit-horas');
  if (celda) celda.textContent = horas ? numFmt(horas) : '–';
}
// Horas totales de las estructuras cargadas en el modal en ESTE momento
// (no las ya guardadas) — para el preview de "valor hora" y para poder
// guardar/cancelar sin tener que salir del campo primero.
function horasTotalesDelForm() {
  return [...document.querySelectorAll('#ingp_items_body tr')]
    .reduce((s, tr) => s + horasEstimadas(tr.querySelector('.ingit-kg')?.value, tr.querySelector('.ingit-rend')?.value), 0);
}
// "Valor hora" (ej. $15.000/h) × horas estimadas = una referencia de
// cuánto pagar, en vez de tener que copiarlo a mano de la OC real
// (pedido explícito del usuario, 2026-12-01). Es solo una sugerencia —
// el botón la aplica a "Monto pagado", que sigue siendo editable por si
// el monto final terminó siendo otro.
function actualizarPreviewMonto() {
  const cont = document.getElementById('ingp_monto_calc_preview');
  if (!cont) return;
  const valorHora = Number(document.getElementById('ingp_valor_hora')?.value) || 0;
  const horas = horasTotalesDelForm();
  if (!valorHora || !horas) { cont.innerHTML = ''; return; }
  const moneda = document.getElementById('ingp_moneda')?.value || 'ARS';
  const monto = horas * valorHora;
  cont.innerHTML = `≈ ${fmtMonto(monto, moneda)} (${numFmt(horas)} h × ${fmtMonto(valorHora, moneda)}/h)
    <button type="button" class="bsm" id="ingp_usar_monto_calc" style="margin-left:6px;padding:1px 6px;font-size:11px">Usar este monto</button>`;
}
function leerItemsDelForm() {
  return [...document.querySelectorAll('#ingp_items_body tr')].map(tr => {
    const kg_estimado = Number(tr.querySelector('.ingit-kg').value) || 0;
    const rendimiento_estimado = Number(tr.querySelector('.ingit-rend').value) || 0;
    const kgRealVal = tr.querySelector('.ingit-kgreal').value;
    return {
      ot: tr.querySelector('.ingit-ot').value.trim(),
      cliente: tr.querySelector('.ingit-cliente').value.trim(),
      tipologia: tr.querySelector('.ingit-tipologia').value.trim(),
      descripcion: tr.querySelector('.ingit-desc').value.trim(),
      kg_estimado,
      rendimiento_estimado,
      horas_estimadas: horasEstimadas(kg_estimado, rendimiento_estimado),
      fecha_entrega_comprometida: tr.querySelector('.ingit-fentcomp').value || null,
      fecha_entrega_real: tr.querySelector('.ingit-fentreal').value || null,
      kg_real: kgRealVal ? Number(kgRealVal) : null,
    };
  }).filter(it => it.ot || it.cliente || it.descripcion || it.kg_estimado);
}
// Sugiere tanto los proveedores con ficha propia (compras_proveedores —
// ej. Mostafa Ricardo, ya dado de alta en Tango) como los contratistas
// usados antes en otros pedidos sin ficha — mismo criterio de
// "nombresProveedoresSugeridos()" en Notas de Pedido (sección 8.3),
// duplicado a propósito entre módulos.
function poblarDatalistContratistas() {
  const dl = document.getElementById('ingp_contratistas_dl');
  if (!dl) return;
  const nombres = [...new Set([...PROVEEDORES.map(p => p.nombre), ...PEDIDOS.map(p => p.contratista)].filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es'));
  dl.innerHTML = nombres.map(n => `<option value="${escAttr(n)}">`).join('');
}
function abrirNuevoPedido() {
  PEDIDO_EDITANDO_ID = null;
  const t = document.getElementById('ingp_titulo');
  if (t) t.textContent = '+ Nuevo pedido de ingeniería';
  document.getElementById('fINGPEDIDO')?.reset();
  document.getElementById('ingp_fecha').value = today();
  document.getElementById('ingp_moneda').value = 'ARS';
  // Precarga con el último valor hora cargado en cualquier pedido
  // anterior (PEDIDOS viene ordenado por fecha desc) — mismo criterio
  // que el tipo de cambio en Cotizaciones: no se inventa, se repite el
  // último real, y acá se puede corregir a mano antes de guardar.
  const ultimoValorHora = PEDIDOS.find(p => p.valor_hora != null)?.valor_hora;
  document.getElementById('ingp_valor_hora').value = ultimoValorHora ?? '';
  const tb = document.getElementById('ingp_items_body');
  if (tb) tb.innerHTML = '';
  agregarFilaItem();
  poblarDatalistContratistas();
  actualizarPreviewMonto();
  om('mINGPEDIDO');
}
function abrirEditarPedido(id) {
  const p = PEDIDOS.find(x => x.id === id);
  if (!p) return;
  PEDIDO_EDITANDO_ID = id;
  const t = document.getElementById('ingp_titulo');
  if (t) t.textContent = `✏️ Editar pedido — ${p.contratista}`;
  document.getElementById('ingp_contratista').value = p.contratista || '';
  document.getElementById('ingp_fecha').value = p.fecha || today();
  document.getElementById('ingp_valor_hora').value = p.valor_hora ?? '';
  document.getElementById('ingp_monto').value = p.monto_pagado ?? '';
  document.getElementById('ingp_moneda').value = p.moneda || 'ARS';
  document.getElementById('ingp_oc_ref').value = p.oc_ref || '';
  document.getElementById('ingp_notas').value = p.notas || '';
  const tb = document.getElementById('ingp_items_body');
  const items = Array.isArray(p.items) ? p.items : [];
  if (tb) tb.innerHTML = items.map(filaItemInput).join('');
  if (!items.length) agregarFilaItem();
  poblarDatalistContratistas();
  actualizarPreviewMonto();
  om('mINGPEDIDO');
}
// sql/036 (contratista_proveedor_id) todavía puede no estar corrida en
// la base real — si el insert/update falla puntualmente por esa
// columna, reintenta sin ella en vez de bloquear la carga/edición de
// todo el pedido (mismo criterio que cargarProveedoresConCuit()).
async function guardarPedidoEnBase(payload, id) {
  const primero = id
    ? await SB.from('compras_ing_terceriza_pedidos').update(payload).eq('id', id)
    : await SB.from('compras_ing_terceriza_pedidos').insert(payload);
  if (!primero.error || !/contratista_proveedor_id/.test(primero.error.message || '')) return primero;
  const { contratista_proveedor_id, ...sinProveedorId } = payload;
  return id
    ? await SB.from('compras_ing_terceriza_pedidos').update(sinProveedorId).eq('id', id)
    : await SB.from('compras_ing_terceriza_pedidos').insert(sinProveedorId);
}
async function guardarPedido(e) {
  e.preventDefault();
  const contratista = document.getElementById('ingp_contratista').value.trim();
  if (!contratista) { toast('Ingresá el contratista', 'er'); return; }
  const items = leerItemsDelForm();
  if (!items.length) { toast('Agregá al menos una estructura', 'er'); return; }
  const payload = {
    contratista,
    contratista_proveedor_id: proveedorPorNombre(contratista)?.id || null,
    fecha: document.getElementById('ingp_fecha').value || today(),
    items,
    moneda: document.getElementById('ingp_moneda').value || 'ARS',
    monto_pagado: document.getElementById('ingp_monto').value ? Number(document.getElementById('ingp_monto').value) : null,
    valor_hora: document.getElementById('ingp_valor_hora').value ? Number(document.getElementById('ingp_valor_hora').value) : null,
    oc_ref: document.getElementById('ingp_oc_ref').value.trim() || null,
    notas: document.getElementById('ingp_notas').value.trim() || null,
  };
  const { error } = await guardarPedidoEnBase(payload, PEDIDO_EDITANDO_ID);
  if (error) { toast(error.message, 'er'); return; }
  cm('mINGPEDIDO');
  toast(PEDIDO_EDITANDO_ID ? '✓ Pedido actualizado' : '✓ Pedido creado');
  await cargarTodo();
  renderLista();
}
async function eliminarPedido(id) {
  if (!confirm('¿Eliminar este pedido? No se puede deshacer.')) return;
  const { error } = await SB.from('compras_ing_terceriza_pedidos').delete().eq('id', id);
  if (error) { toast(error.message, 'er'); return; }
  toast('✓ Eliminado');
  await cargarTodo();
  renderLista();
}

// ------------------------------------------------------------
// Vínculo manual con una Nota de Pedido (mismo criterio que Notas de
// Pedido ↔ Orden de Compra, ver CLAUDE.md sección 8.2) — un pedido de
// ingeniería tercerizada es un servicio, y Notas de Pedido ya es el
// mecanismo del tablero para formalizar ese tipo de encargo a un
// proveedor. Es un link a mano, sin matching automático: no hay
// ninguna clave de negocio en común confiable entre los dos.
// ------------------------------------------------------------
const ESTADO_NP_LABEL = { PENDIENTE: 'Pendiente', VINCULADA: 'Vinculada', CERRADA: 'Cerrada' };
const ESTADO_NP_CLASE = { PENDIENTE: 'pendiente', VINCULADA: 'comp', CERRADA: 'aprobado' };
function abrirVincularNP(pedidoId) {
  PEDIDO_A_VINCULAR = pedidoId;
  const input = document.getElementById('ingvnp_f_q');
  if (input) input.value = '';
  renderListaVincularNP();
  om('mVINCULARNP');
}
function renderListaVincularNP() {
  const tb = document.getElementById('t-ingvnp-lista');
  if (!tb) return;
  const q = (document.getElementById('ingvnp_f_q')?.value || '').trim().toUpperCase();
  let lista = NOTAS_PEDIDO;
  if (q) lista = lista.filter(n => (n.proveedor_nombre || '').toUpperCase().includes(q) || String(n.numero).includes(q));
  if (!lista.length) { tb.innerHTML = '<tr><td colspan="5" style="text-align:center;padding:14px;color:var(--muted)">Sin Notas de Pedido que coincidan</td></tr>'; return; }
  tb.innerHTML = lista.map(n => `<tr>
    <td>${n.numero}</td>
    <td>${escAttr(n.proveedor_nombre)}</td>
    <td>${fmt(n.fecha)}</td>
    <td><span class="badge ${ESTADO_NP_CLASE[n.estado] || 'pendiente'}">${ESTADO_NP_LABEL[n.estado] || n.estado}</span></td>
    <td><button type="button" class="bsm p" onclick="window.ingTerceriza.confirmarVincularNP('${n.id}')">Vincular</button></td>
  </tr>`).join('');
}
async function confirmarVincularNP(notaId) {
  if (!PEDIDO_A_VINCULAR) return;
  const { error } = await SB.from('compras_ing_terceriza_pedidos').update({ nota_pedido_id: notaId }).eq('id', PEDIDO_A_VINCULAR);
  if (error) { toast(error.message, 'er'); return; }
  cm('mVINCULARNP');
  toast('✓ Vinculado con la Nota de Pedido');
  PEDIDO_A_VINCULAR = null;
  await cargarTodo();
  renderLista();
}
async function desvincularNP(pedidoId) {
  if (!confirm('¿Desvincular esta Nota de Pedido?')) return;
  const { error } = await SB.from('compras_ing_terceriza_pedidos').update({ nota_pedido_id: null }).eq('id', pedidoId);
  if (error) { toast(error.message, 'er'); return; }
  toast('✓ Desvinculado');
  await cargarTodo();
  renderLista();
}

// ------------------------------------------------------------
// "Generar Nota de Pedido" — arma y guarda la NP directo desde acá
// (pedido explícito del usuario, 2026-12-01: "que de acá mismo pueda
// armarlo"), para no tener que ir a Notas de Pedido a tipear todo de
// nuevo. Inserta directo en compras_notas_pedido (misma tabla que usa
// ese módulo — sin importar sus funciones, mismo criterio de
// independencia entre módulos de siempre, ver CLAUDE.md sección 11) y
// navega ahí para que descargue el PDF solo (irANotaPedidoGenerada()
// en utils.js) — el motor de PDF/logo no se duplica acá.
//
// Una sola línea con el monto total (monto_pagado si ya se cargó, si
// no horas_estimadas × valor_hora) — pedido explícito del usuario tras
// ver la primera versión, que facturaba por hora: "hace justo lo que
// no quiero que haga que le ponga las horas a las que se cotizó". El
// cálculo por hora sigue siendo interno (ver 15.6) — nunca se imprime
// "Hora" como unidad ni se muestra el kg/rendimiento de cada
// estructura en el documento que recibe el contratista.
// ------------------------------------------------------------
function descripcionEstructuraCorta(it) {
  return [it.ot ? `OT ${it.ot}` : null, it.cliente, it.tipologia, it.descripcion].filter(Boolean).join(' — ') || 'Estructura';
}
// Leyenda de cumplimiento de plazo — pedido explícito del usuario,
// 2026-12-02: "al tratarse de una ingeniería, automáticamente me ponga
// esta nota aclaratoria... por defecto venga escrita" (igual que ya la
// venía tipeando a mano en cada NP de ingeniería, ej. NP-8150 — texto
// verificado contra esa NP real antes de usarlo acá, idéntico). Es solo
// el valor por defecto del campo `nota_aclaratoria` (sección 8.3) — se
// puede corregir como cualquier otra NP con el botón "📝 Nota" en Notas
// de Pedido, no queda fijo.
const NOTA_ACLARATORIA_DEFAULT = `En caso de que la ingeniería y su documentación final sean entregadas dentro del plazo pactado, se abonará el 100% del monto convenido.

Por el contrario, si la entrega final se realiza fuera de término, se aplicará un descuento sobre el importe acordado, proporcional a la cantidad de días de atraso, computados desde la fecha de entrega comprometida hasta la presentación final de la ingeniería.`;
// Reparte el monto total entre las estructuras, en proporción a sus
// horas estimadas (kg ÷ rendimiento) — pedido explícito del usuario,
// 2026-12-01: "necesito que este ordenado que sean variass lineas... no
// todo en una sola linea se ve horrible" (la primera versión armaba una
// única línea con todas las estructuras amontonadas en la descripción).
// Sigue sin mostrar "Hora" como unidad ni el kg/rendimiento de cada una
// (eso fue lo que se corrigió en la vuelta anterior) — cada línea es
// cantidad 1, unidad "Unidad", con un precio ya prorrateado. Si ninguna
// estructura tiene horas estimadas (no se cargó kg/rendimiento), se
// reparte en partes iguales en vez de a prorrata.
function repartirMontoPorEstructura(items, montoTotal) {
  const totalHoras = items.reduce((s, it) => s + (Number(it.horas_estimadas) || 0), 0);
  const partes = totalHoras > 0
    ? items.map(it => montoTotal * (Number(it.horas_estimadas) || 0) / totalHoras)
    : items.map(() => montoTotal / items.length);
  // Redondea cada parte a 2 decimales salvo la última, que absorbe el
  // resto — así el subtotal de la NP coincide exacto con montoTotal
  // aunque el prorrateo no dé centavos redondos.
  let acumulado = 0;
  return items.map((it, i) => {
    const precio = i === items.length - 1
      ? Math.round((montoTotal - acumulado) * 100) / 100
      : Math.round(partes[i] * 100) / 100;
    acumulado += precio;
    return { cantidad: 1, unidad: 'Unidad', descripcion: descripcionEstructuraCorta(it), precio };
  });
}
async function generarNotaPedido(pedidoId) {
  const p = PEDIDOS.find(x => x.id === pedidoId);
  if (!p) return;
  if (p.nota_pedido_id) { toast('Este pedido ya tiene una Nota de Pedido vinculada', 'er'); return; }
  const items = Array.isArray(p.items) ? p.items : [];
  if (!items.length) { toast('El pedido no tiene estructuras cargadas', 'er'); return; }
  if (!confirm(`¿Generar una Nota de Pedido para "${p.contratista}" (${items.length} estructura${items.length === 1 ? '' : 's'})?`)) return;

  const montoFinal = p.monto_pagado != null ? Number(p.monto_pagado) : (p.valor_hora ? totalesPedido(p).horas * Number(p.valor_hora) : 0);
  const npItems = repartirMontoPorEstructura(items, montoFinal);

  const ots = [...new Set(items.map(it => it.ot).filter(Boolean))];
  const entregas = items.map(it => it.fecha_entrega_comprometida).filter(Boolean).sort();
  // El proveedor vinculado por nombre (ver guardarPedido()) también
  // provee el CUIT para la NP, si está cargado en su ficha de Tango
  // (sección 15.11) — pedido explícito del usuario.
  const prov = p.contratista_proveedor_id ? PROVEEDORES.find(x => x.id === p.contratista_proveedor_id) : proveedorPorNombre(p.contratista);

  const payload = {
    proveedor_id: prov?.id || null,
    proveedor_nombre: p.contratista,
    cuit: prov?.cuit || null,
    fecha: today(),
    ot: ots.join(', ') || null,
    items: npItems,
    moneda: p.moneda || 'ARS',
    mas_iva: true,
    fecha_entrega: entregas[0] || null,
    nota_aclaratoria: NOTA_ACLARATORIA_DEFAULT,
    revisado_por: getUsuarioActual()?.nombre || null,
  };
  const { data, error } = await SB.from('compras_notas_pedido').insert(payload).select().single();
  if (error) { toast(error.message, 'er'); return; }

  const { error: errorVinc } = await SB.from('compras_ing_terceriza_pedidos').update({ nota_pedido_id: data.id }).eq('id', pedidoId);
  if (errorVinc) { toast(errorVinc.message, 'er'); return; }

  toast(`✓ Nota de Pedido N° ${data.numero} generada`);
  irANotaPedidoGenerada(data.id);
}

// ------------------------------------------------------------
// Lista "Pedidos" — tabla expandible (mismo patrón .oc-row/.oc-detail
// que OC/Stock/Proveedores/Notas de Pedido/Consolidado).
// ------------------------------------------------------------
function badgeEstadoPedido(estado) {
  if (estado === 'PENDIENTE') return '<span class="badge pendiente">Pendiente</span>';
  if (estado === 'PARCIAL') return '<span class="badge porvencer">Parcial</span>';
  return '<span class="badge comp">Entregado</span>';
}
function badgeCumplimientoItem(it) {
  const c = cumplimiento(it);
  if (c) return `<span class="badge ${c.cls}">${c.label}</span>`;
  if (it.fecha_entrega_comprometida) {
    const v = estadoVencimiento(it.fecha_entrega_comprometida);
    return `<span class="badge ${v.cls || 'pendiente'}">Pendiente</span>`;
  }
  return '<span class="badge pendiente">Pendiente</span>';
}
function filaDetallePedido(p) {
  const items = Array.isArray(p.items) ? p.items : [];
  const filas = items.map(it => {
    const ritmo = ritmoAprox(p, it);
    return `<tr>
      <td>${it.ot ? escAttr(it.ot) : '–'}</td>
      <td>${escAttr(it.cliente || '–')}</td>
      <td>${escAttr(it.tipologia || '–')}</td>
      <td style="white-space:pre-wrap">${escAttr(it.descripcion || '–')}</td>
      <td style="text-align:right">${numFmt(it.kg_estimado)} kg${it.kg_real != null ? `<br><span style="color:var(--muted);font-size:11px">real: ${numFmt(it.kg_real)} kg</span>` : ''}</td>
      <td style="text-align:right">${numFmt(it.rendimiento_estimado)} kg/h</td>
      <td style="text-align:right">${numFmt(it.horas_estimadas)} h</td>
      <td>${it.fecha_entrega_comprometida ? fmt(it.fecha_entrega_comprometida) : '–'}</td>
      <td>${it.fecha_entrega_real ? fmt(it.fecha_entrega_real) : '–'}</td>
      <td>${badgeCumplimientoItem(it)}${ritmo != null ? `<div style="font-size:11px;color:var(--muted)" title="Kg (real o estimado) ÷ días corridos desde la fecha del pedido hasta la entrega real — aproximado: no hay horas reales reportadas y, si tenía otra estructura asignada a la vez, el tiempo no fue exclusivo de esta">≈ ${numFmt(ritmo)} kg/día</div>` : ''}</td>
    </tr>`;
  }).join('');
  const montoTxt = p.monto_pagado != null ? fmtMonto(p.monto_pagado, p.moneda) : 'Sin cargar todavía';
  const nota = p.nota_pedido_id ? notaPorId(p.nota_pedido_id) : null;
  const notaTxt = p.nota_pedido_id
    ? (nota ? `N° ${nota.numero} — ${escAttr(nota.proveedor_nombre)} (${ESTADO_NP_LABEL[nota.estado] || nota.estado})` : 'vinculada')
    : 'Sin vincular';
  return `
    <div class="tw" style="margin-bottom:10px"><table>
      <thead><tr><th>OT</th><th>Cliente</th><th>Tipología</th><th>Descripción</th><th style="text-align:right">Kg</th><th style="text-align:right">Rendimiento</th><th style="text-align:right">Horas est.</th><th>Entrega comp.</th><th>Entrega real</th><th>Cumplimiento</th></tr></thead>
      <tbody>${filas}</tbody>
    </table></div>
    <div style="font-size:13px;display:flex;flex-direction:column;gap:3px">
      ${p.valor_hora != null ? `<div><strong>Valor hora:</strong> ${fmtMonto(p.valor_hora, p.moneda)}/h</div>` : ''}
      <div><strong>Monto pagado (OC):</strong> ${montoTxt}${p.oc_ref ? ` — ${escAttr(p.oc_ref)}` : ''}</div>
      <div><strong>Nota de Pedido vinculada:</strong> ${notaTxt}</div>
      ${p.notas ? `<div><strong>Notas:</strong> ${escAttr(p.notas)}</div>` : ''}
    </div>`;
}
function renderLista() {
  const q = (document.getElementById('ingp_f_q')?.value || '').trim().toUpperCase();
  let lista = PEDIDOS;
  if (q) {
    lista = lista.filter(p => (p.contratista || '').toUpperCase().includes(q)
      || (Array.isArray(p.items) ? p.items : []).some(it => (it.ot || '').toUpperCase().includes(q) || (it.cliente || '').toUpperCase().includes(q) || (it.descripcion || '').toUpperCase().includes(q)));
  }

  const tb = document.getElementById('t-ingter-pedidos');
  if (!tb) return;
  if (!lista.length) { tb.innerHTML = '<tr><td colspan="7" style="text-align:center;padding:18px;color:var(--muted)">Sin pedidos cargados</td></tr>'; return; }

  tb.innerHTML = lista.map(p => {
    const { kg, nItems } = totalesPedido(p);
    const estado = estadoPedido(p);
    const nota = p.nota_pedido_id ? notaPorId(p.nota_pedido_id) : null;
    const accionVinculoNP = p.nota_pedido_id
      ? `<button class="bsm sto-accion" onclick="window.ingTerceriza.desvincularNP('${p.id}')">Desvincular NP ${nota ? nota.numero : ''}</button>`
      : `<button class="bsm sto-accion" onclick="window.ingTerceriza.abrirVincularNP('${p.id}')">🔗 Vincular NP</button>
         <button class="bsm sto-accion" onclick="window.ingTerceriza.generarNotaPedido('${p.id}')" title="Crea una Nota de Pedido para este contratista con estas estructuras, lista para enviarle y que facture">📝 Generar NP</button>`;
    return `<tr class="oc-row">
      <td><span class="oc-chevron">▸</span> ${fmt(p.fecha)}</td>
      <td>${escAttr(p.contratista)}</td>
      <td style="text-align:right">${nItems}</td>
      <td style="text-align:right">${numFmt(kg)} kg</td>
      <td style="text-align:right">${p.monto_pagado != null ? fmtMonto(p.monto_pagado, p.moneda) : '–'}</td>
      <td>${badgeEstadoPedido(estado)}</td>
      <td>
        <button class="bsm sto-accion" onclick="window.ingTerceriza.abrirEditarPedido('${p.id}')">✏️ Editar</button>
        ${accionVinculoNP}
        <button class="bsm d sto-accion" onclick="window.ingTerceriza.eliminarPedido('${p.id}')">🗑️</button>
      </td>
    </tr>
    <tr class="oc-detail" style="display:none"><td colspan="7">${filaDetallePedido(p)}</td></tr>`;
  }).join('');
}
function initExpandCollapse(tbodyId) {
  document.getElementById(tbodyId)?.addEventListener('click', e => {
    if (e.target.closest('button, a, input, select, textarea, label')) return;
    const row = e.target.closest('.oc-row');
    if (!row) return;
    const detailRow = row.nextElementSibling;
    if (!detailRow || !detailRow.classList.contains('oc-detail')) return;
    const isOpen = detailRow.style.display !== 'none';
    detailRow.style.display = isOpen ? 'none' : '';
    const chevron = row.querySelector('.oc-chevron');
    if (chevron) chevron.textContent = isOpen ? '▸' : '▾';
  });
}

// ------------------------------------------------------------
// Dashboard
// ------------------------------------------------------------
function aplicarTemaChart() {
  if (typeof Chart === 'undefined') return;
  const cssVars = getComputedStyle(document.documentElement);
  Chart.defaults.color = cssVars.getPropertyValue('--muted').trim();
  Chart.defaults.borderColor = cssVars.getPropertyValue('--border').trim();
}
function claveMes(fechaISO) { return (fechaISO || '').slice(0, 7); }
function labelMes(clave) {
  const [y, m] = clave.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString('es-AR', { month: 'short', year: '2-digit' });
}
function renderEvolucionMensual() {
  aplicarTemaChart();
  const kgPorMes = new Map();
  for (const p of PEDIDOS) {
    const clave = claveMes(p.fecha);
    if (!clave) continue;
    kgPorMes.set(clave, (kgPorMes.get(clave) || 0) + totalesPedido(p).kg);
  }
  const clavesKg = [...kgPorMes.keys()].sort();
  const canvasKg = document.getElementById('ingd_chart_kg');
  if (canvasKg && typeof Chart !== 'undefined') {
    if (CHARTS.kg) CHARTS.kg.destroy();
    CHARTS.kg = new Chart(canvasKg.getContext('2d'), {
      type: 'bar',
      data: { labels: clavesKg.map(labelMes), datasets: [{ label: 'Kg', data: clavesKg.map(c => kgPorMes.get(c)), backgroundColor: '#22c55e', borderRadius: 4 }] },
      options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } } },
    });
  }

  const cont = document.getElementById('ingd_evol_wrap');
  if (!cont) return;
  const montoPorMesMoneda = new Map(); // moneda -> Map(mes -> monto)
  for (const p of PEDIDOS) {
    if (p.monto_pagado == null) continue;
    const clave = claveMes(p.fecha);
    if (!clave) continue;
    if (!montoPorMesMoneda.has(p.moneda)) montoPorMesMoneda.set(p.moneda, new Map());
    const mm = montoPorMesMoneda.get(p.moneda);
    mm.set(clave, (mm.get(clave) || 0) + Number(p.monto_pagado));
  }
  const monedas = [...montoPorMesMoneda.keys()];
  if (!monedas.length) { cont.innerHTML = '<div class="chart-card"><div class="chart-empty">Sin montos cargados todavía</div></div>'; return; }
  cont.innerHTML = monedas.map((m, i) => `<div class="chart-card">
    <h3>Monto pagado por mes${monedas.length > 1 ? ` (${simboloMoneda(m)})` : ''}</h3>
    <div class="chart-wrap"><canvas id="ingd_evol_c${i}"></canvas></div>
  </div>`).join('');
  monedas.forEach((m, i) => {
    const mm = montoPorMesMoneda.get(m);
    const claves = [...mm.keys()].sort();
    const canvasId = `ingd_evol_c${i}`;
    const canvas = document.getElementById(canvasId);
    if (!canvas || typeof Chart === 'undefined') return;
    if (CHARTS[canvasId]) CHARTS[canvasId].destroy();
    CHARTS[canvasId] = new Chart(canvas.getContext('2d'), {
      type: 'bar',
      data: { labels: claves.map(labelMes), datasets: [{ label: 'Monto', data: claves.map(c => mm.get(c)), backgroundColor: '#3b82f6', borderRadius: 4 }] },
      options: {
        responsive: true, maintainAspectRatio: false,
        plugins: { legend: { display: false }, tooltip: { callbacks: { label: ctx => fmtMonto(ctx.raw, m) } } },
        scales: { y: { ticks: { callback: v => fmtMonto(v, m) } } },
      },
    });
  });
}
function renderProximasEntregas() {
  const tb = document.getElementById('t-ingter-proximas');
  if (!tb) return;
  const pendientes = todosLosItems()
    .filter(it => !it.fecha_entrega_real && it.fecha_entrega_comprometida)
    .sort((a, b) => a.fecha_entrega_comprometida.localeCompare(b.fecha_entrega_comprometida));
  if (!pendientes.length) { tb.innerHTML = '<tr><td colspan="6" style="text-align:center;padding:14px;color:var(--muted)">Sin estructuras pendientes con fecha de entrega cargada</td></tr>'; return; }
  tb.innerHTML = pendientes.map(it => {
    const v = estadoVencimiento(it.fecha_entrega_comprometida);
    return `<tr>
      <td>${escAttr(it._pedido.contratista)}</td>
      <td>${it.ot ? escAttr(it.ot) : '–'}</td>
      <td>${escAttr(it.cliente || '–')}</td>
      <td>${escAttr(it.descripcion || it.tipologia || '–')}</td>
      <td>${fmt(it.fecha_entrega_comprometida)}</td>
      <td><span class="badge ${v.cls || 'pendiente'}">${v.label}</span></td>
    </tr>`;
  }).join('');
}
function renderDashboard() {
  const items = todosLosItems();
  const pendientes = items.filter(it => !it.fecha_entrega_real);
  const entregadas = items.filter(it => it.fecha_entrega_real);
  const aTiempo = entregadas.filter(it => cumplimiento(it)?.cls !== 'vencido');
  const pct = entregadas.length ? Math.round(aTiempo.length / entregadas.length * 100) : null;

  setTxt('ingd_k_pendientes', pendientes.length);
  setTxt('ingd_k_entregadas', entregadas.length);
  setTxt('ingd_k_atiempo', pct != null ? `${pct}%` : '–');

  const montoPorMoneda = new Map();
  const kgPorMoneda = new Map();
  const horasPorMoneda = new Map();
  for (const p of PEDIDOS) {
    if (p.monto_pagado == null) continue;
    montoPorMoneda.set(p.moneda, (montoPorMoneda.get(p.moneda) || 0) + Number(p.monto_pagado));
    const tot = totalesPedido(p);
    kgPorMoneda.set(p.moneda, (kgPorMoneda.get(p.moneda) || 0) + tot.kg);
    horasPorMoneda.set(p.moneda, (horasPorMoneda.get(p.moneda) || 0) + tot.horas);
  }
  setTxt('ingd_k_monto', montoPorMoneda.size ? [...montoPorMoneda.entries()].map(([m, v]) => fmtMonto(v, m)).join(' + ') : '–');
  setTxt('ingd_k_costokg', [...montoPorMoneda.entries()].map(([m, v]) => {
    const kg = kgPorMoneda.get(m) || 0;
    return kg > 0 ? `${fmtMonto(v / kg, m)}/kg` : null;
  }).filter(Boolean).join(' + ') || '–');
  setTxt('ingd_k_costohs', [...montoPorMoneda.entries()].map(([m, v]) => {
    const h = horasPorMoneda.get(m) || 0;
    return h > 0 ? `${fmtMonto(v / h, m)}/h` : null;
  }).filter(Boolean).join(' + ') || '–');

  renderProximasEntregas();
  renderEvolucionMensual();
}

// ------------------------------------------------------------
export async function render(secId) {
  await cargarTodo();
  if (secId === 'ingter-dash') { renderDashboard(); return; }
  if (secId === 'ingter-pedidos') { renderLista(); return; }
}

export function init() {
  document.getElementById('ingp_nuevo')?.addEventListener('click', abrirNuevoPedido);
  document.getElementById('ingp_add_item')?.addEventListener('click', agregarFilaItem);
  document.getElementById('ingp_items_body')?.addEventListener('click', e => {
    if (!e.target.closest('.ingit-del')) return;
    e.target.closest('tr')?.remove();
    actualizarPreviewMonto();
  });
  document.getElementById('ingp_items_body')?.addEventListener('input', e => {
    if (e.target.classList.contains('ingit-kg') || e.target.classList.contains('ingit-rend')) {
      recalcularHorasFila(e.target.closest('tr'));
      actualizarPreviewMonto();
    }
  });
  document.getElementById('ingp_valor_hora')?.addEventListener('input', actualizarPreviewMonto);
  document.getElementById('ingp_monto_calc_preview')?.addEventListener('click', e => {
    if (!e.target.closest('#ingp_usar_monto_calc')) return;
    const montoInput = document.getElementById('ingp_monto');
    const valorHora = Number(document.getElementById('ingp_valor_hora')?.value) || 0;
    if (montoInput) montoInput.value = Math.round(horasTotalesDelForm() * valorHora * 100) / 100;
  });
  document.getElementById('fINGPEDIDO')?.addEventListener('submit', guardarPedido);
  // Enter en cualquier campo no manda el form a medio completar — mismo
  // criterio que Notas de Pedido (ver CLAUDE.md sección 8.3).
  document.getElementById('fINGPEDIDO')?.addEventListener('keydown', e => {
    if (e.key === 'Enter' && e.target.tagName !== 'TEXTAREA' && e.target.type !== 'submit') e.preventDefault();
  });
  document.getElementById('ingp_f_q')?.addEventListener('input', renderLista);
  document.getElementById('ingd-ir-pedidos')?.addEventListener('click', () => document.querySelector('.nav-item[data-sec="ingter-pedidos"]')?.click());
  document.getElementById('ingvnp_f_q')?.addEventListener('input', renderListaVincularNP);
  initExpandCollapse('t-ingter-pedidos');

  window.ingTerceriza = { abrirEditarPedido, eliminarPedido, abrirVincularNP, confirmarVincularNP, desvincularNP, generarNotaPedido };
}
