// ============================================================
// Proveedores — agenda operativa por grupos/rubros.
//
// La pertenencia proveedor→grupo es explícita y muchos-a-muchos en
// compras_proveedores_grupos. Las OC enriquecen la ficha (historial,
// importe y última compra), pero ya no deciden a quién invitar.
// compras_articulos_grupo sigue existiendo para el filtro por rubro de
// Cotizaciones; es parametrización de artículos, no la agenda.
// ============================================================
import { SB } from '../supabase-client.js';
import { toast, om, cm, fmt, fetchAll, escAttr, escJsArg } from '../utils.js';
import { isDisclosureOpen, setDisclosure, revealElement } from '../motion.js';

let GRUPOS = [];
let PROVEEDORES = [];
let PROVEEDORES_GRUPOS = [];
let CONTACTOS = [];
let OC_LINEAS = [];
let GRUPO_ACTUAL_ID = null;
let PROVEEDOR_ACTUAL_CONTACTO = null;
let SELECTOR_GRUPO_ID = null;
// Evaluación de Proveedores (PG-7.03) — ver calcularEvaluaciones() más abajo.
let EVALUACIONES_LIST = [];
// Historial real 2014-2025, migrado del Excel que Compras llevaba a mano
// fuera del tablero (ver sql/038_proveedores_evaluacion_historico.sql y
// CLAUDE.md sección 16.10) — ver calcularEvaluaciones() más abajo.
let HISTORICO_TOTALES = [];
let HISTORICO_DETALLE = [];

const ORDEN_ESTADO = { PREFERIDO: 0, ACTIVO: 1, ALTERNATIVO: 2, SUSPENDIDO: 3 };

function fmtPesos(n) {
  return '$' + Math.round(Number(n) || 0).toLocaleString('es-AR');
}

async function cargarTodo() {
  const [g, pv, pg, ct, oc, ev, ht, hd] = await Promise.all([
    SB.from('compras_grupos').select('*').order('nombre'),
    fetchAll(() => SB.from('compras_proveedores').select('*').order('nombre')),
    fetchAll(() => SB.from('compras_proveedores_grupos').select('*')),
    fetchAll(() => SB.from('compras_proveedores_contactos').select('*')),
    fetchAll(() => SB.from('compras_oc_lineas').select('proveedor_cod,proveedor_nombre,articulo_cod,articulo_desc,importe,fecha,orden_compra,cant_recibida,cant_pedida,cant_pendiente')),
    fetchAll(() => SB.from('compras_proveedores_evaluaciones').select('*')),
    fetchAll(() => SB.from('compras_proveedores_evaluacion_historico_totales').select('*')),
    fetchAll(() => SB.from('compras_proveedores_evaluacion_historico_detalle').select('*')),
  ]);
  const error = g.error || pv.error || pg.error || ct.error || oc.error;
  if (error) throw error;
  GRUPOS = g.data || [];
  PROVEEDORES = pv.data || [];
  PROVEEDORES_GRUPOS = pg.data || [];
  CONTACTOS = ct.data || [];
  OC_LINEAS = oc.data || [];
  // sql/037_proveedores_evaluacion_oc.sql / sql/038_proveedores_evaluacion_historico.sql
  // todavía pueden no estar corridas — sin esas tablas, Evaluación
  // simplemente queda sin reclamos/historial cargados (mismo criterio de
  // tolerancia que ya usan Notas de Pedido/Ingeniería Tercerizada con sus
  // propias migraciones pendientes, ver CLAUDE.md 8.3/15.9).
  EVALUACIONES_LIST = ev.error ? [] : (ev.data || []);
  HISTORICO_TOTALES = ht.error ? [] : (ht.data || []);
  HISTORICO_DETALLE = hd.error ? [] : (hd.data || []);
  if (!GRUPO_ACTUAL_ID || !GRUPOS.some(x => x.id === GRUPO_ACTUAL_ID)) GRUPO_ACTUAL_ID = GRUPOS[0]?.id || null;
}

function proveedoresDetectados() {
  const codigosConFicha = new Set(PROVEEDORES.map(p => p.cod_tango).filter(Boolean));
  const vistos = new Set();
  const out = [];
  for (const l of OC_LINEAS) {
    if (!l.proveedor_cod || codigosConFicha.has(l.proveedor_cod) || vistos.has(l.proveedor_cod)) continue;
    vistos.add(l.proveedor_cod);
    out.push({ id: null, nombre: l.proveedor_nombre || l.proveedor_cod, cod_tango: l.proveedor_cod, virtual: true });
  }
  return out.sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
}

function estadisticasCompras() {
  const map = new Map();
  for (const l of OC_LINEAS) {
    if (!l.proveedor_cod) continue;
    const r = map.get(l.proveedor_cod) || { total: 0, ordenes: new Set(), ultima: null };
    r.total += Number(l.importe) || 0;
    if (l.orden_compra) r.ordenes.add(l.orden_compra);
    if (l.fecha && (!r.ultima || l.fecha > r.ultima)) r.ultima = l.fecha;
    map.set(l.proveedor_cod, r);
  }
  return map;
}

function relacionesDeProveedor(proveedorId) {
  return PROVEEDORES_GRUPOS.filter(r => r.proveedor_id === proveedorId);
}

function gruposDeProveedor(proveedorId) {
  const ids = new Set(relacionesDeProveedor(proveedorId).map(r => r.grupo_id));
  return GRUPOS.filter(g => ids.has(g.id));
}

function contactoPrincipal(proveedorId) {
  const manual = CONTACTOS.find(c => c.proveedor_id === proveedorId);
  if (manual) return manual;
  const p = PROVEEDORES.find(x => x.id === proveedorId);
  return p && (p.telefono_tango || p.email_tango)
    ? { nombre: 'Contacto Tango', telefono: p.telefono_tango, email: p.email_tango, desdeTango: true }
    : null;
}

function badgeEstado(estado) {
  const clase = estado === 'PREFERIDO' ? 'prov-preferido' : estado === 'ALTERNATIVO' ? 'prov-alternativo' : estado === 'SUSPENDIDO' ? 'prov-suspendido' : 'vigente';
  const texto = { PREFERIDO: 'Preferido', ACTIVO: 'Activo', ALTERNATIVO: 'Alternativo', SUSPENDIDO: 'Suspendido' }[estado] || estado;
  return `<span class="badge ${clase}">${texto}</span>`;
}

function renderContactosDetalle(proveedorId) {
  const contactos = CONTACTOS.filter(c => c.proveedor_id === proveedorId);
  const p = PROVEEDORES.find(x => x.id === proveedorId);
  const tieneTango = p && (p.telefono_tango || p.email_tango);
  const filas = contactos.map(c => `<div class="contacto-row">
    <div><strong>${escAttr(c.nombre || 'Sin nombre')}</strong>${c.telefono ? ' · 📞 ' + escAttr(c.telefono) : ''}${c.email ? ' · ✉️ ' + escAttr(c.email) : ''}${c.notas ? ' · ' + escAttr(c.notas) : ''}</div>
    <button class="bsm d" onclick="window.proveedores.eliminarContacto('${c.id}')">🗑️</button>
  </div>`).join('') || (tieneTango ? '' : '<div class="text-muted" style="font-size:13px">Sin contactos todavía.</div>');
  const tango = tieneTango ? `<div class="contacto-row"><div><strong>Contacto Tango</strong>${p.telefono_tango ? ' · 📞 ' + escAttr(p.telefono_tango) : ''}${p.email_tango ? ' · ✉️ ' + escAttr(p.email_tango) : ''}</div><span class="badge vigente">Tango</span></div>` : '';
  return `${tango}${filas}<button class="bsm" style="margin-top:8px" onclick="window.proveedores.abrirContacto('${proveedorId}')">👤+ Agregar contacto</button>`;
}

function detalleProveedor(p) {
  const stats = estadisticasCompras().get(p.cod_tango);
  return `<div style="display:grid;grid-template-columns:minmax(260px,1fr) minmax(240px,1fr);gap:18px">
    <div><div class="psub" style="margin:0 0 7px">Contactos</div>${renderContactosDetalle(p.id)}</div>
    <div><div class="psub" style="margin:0 0 7px">Ficha e historial</div>
      <div style="font-size:13px;line-height:1.8"><strong>Grupos:</strong> ${gruposDeProveedor(p.id).map(g => escAttr(g.nombre)).join(', ') || 'Sin grupo'}<br>
      <strong>Órdenes de compra:</strong> ${stats?.ordenes.size || 0}<br><strong>Notas:</strong> ${escAttr(p.notas || '–')}</div>
    </div>
  </div>`;
}

function abrirNuevoGrupo() {
  const input = document.getElementById('pvg_nuevo_nombre');
  if (input) input.value = '';
  om('mNUEVOGRUPO');
  setTimeout(() => input?.focus(), 50);
}

async function crearGrupo(e) {
  e?.preventDefault();
  const input = document.getElementById('pvg_nuevo_nombre');
  const nombre = input?.value.trim();
  if (!nombre) { toast('Ingresá un nombre para el grupo', 'er'); input?.focus(); return; }
  if (GRUPOS.some(g => g.nombre.trim().toUpperCase() === nombre.toUpperCase())) {
    toast(`El grupo "${nombre}" ya existe`, 'er'); input?.focus(); input?.select(); return;
  }
  const { data, error } = await SB.from('compras_grupos').insert({ nombre }).select().single();
  if (error) { toast(error.message, 'er'); return; }
  GRUPOS.push(data);
  GRUPOS.sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  GRUPO_ACTUAL_ID = data.id;
  toast(`✓ Grupo "${data.nombre}" creado`);
  cm('mNUEVOGRUPO');
  renderGrupos();
  abrirSelectorGrupo(data.id);
}

function candidatosParaGrupo(grupoId) {
  const asignados = new Set(PROVEEDORES_GRUPOS.filter(r => r.grupo_id === grupoId).map(r => r.proveedor_id));
  return [...PROVEEDORES.filter(p => !asignados.has(p.id) && p.estado !== 'SUSPENDIDO'), ...proveedoresDetectados()]
    .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
}

function renderSelectorGrupo() {
  const cont = document.getElementById('pvg_sel_lista');
  if (!cont || !SELECTOR_GRUPO_ID) return;
  const q = (document.getElementById('pvg_sel_buscar')?.value || '').trim().toUpperCase();
  const lista = candidatosParaGrupo(SELECTOR_GRUPO_ID).filter(p => !q || p.nombre.toUpperCase().includes(q) || (p.cod_tango || '').toUpperCase().includes(q));
  cont.innerHTML = lista.map(p => `<label class="prov-selector-item"><input type="checkbox" class="pvg-sel-check" data-id="${p.id || ''}" data-cod="${escAttr(p.cod_tango || '')}" data-nombre="${escAttr(p.nombre)}"><span><strong>${escAttr(p.nombre)}</strong>${p.virtual ? '<br><span class="text-muted">Detectado en OC · se incorporará automáticamente</span>' : p.sincronizado_tango_en ? '<br><span class="text-green">Actualizado desde Tango</span>' : ''}</span><span class="prov-selector-cod">${escAttr(p.cod_tango || 'Sin código')}</span></label>`).join('') || '<div class="empty">No hay proveedores disponibles para agregar</div>';
  const todos = document.getElementById('pvg_sel_todos'); if (todos) todos.checked = false;
}

function abrirSelectorGrupo(grupoId = GRUPO_ACTUAL_ID) {
  const grupo = GRUPOS.find(g => g.id === grupoId);
  if (!grupo) return;
  SELECTOR_GRUPO_ID = grupoId;
  document.getElementById('mPROVGRUPO_t').textContent = `Asignar proveedores a ${grupo.nombre}`;
  document.getElementById('pvg_sel_buscar').value = '';
  renderSelectorGrupo();
  om('mPROVGRUPO');
}

async function guardarSelectorGrupo() {
  const checks = [...document.querySelectorAll('.pvg-sel-check:checked')];
  if (!checks.length) { toast('Seleccioná al menos un proveedor', 'er'); return; }
  const proveedorIds = checks.filter(c => c.dataset.id).map(c => c.dataset.id);
  const virtuales = checks.filter(c => !c.dataset.id).map(c => ({ nombre: c.dataset.nombre, cod_tango: c.dataset.cod || null, estado: 'ACTIVO' }));
  if (virtuales.length) {
    const { data, error } = await SB.from('compras_proveedores').insert(virtuales).select();
    if (error) { toast(error.message, 'er'); return; }
    proveedorIds.push(...(data || []).map(p => p.id));
  }
  const rows = proveedorIds.map(proveedor_id => ({ proveedor_id, grupo_id: SELECTOR_GRUPO_ID, estado: 'ACTIVO', origen: 'MANUAL', actualizado_en: new Date().toISOString() }));
  const { error } = await SB.from('compras_proveedores_grupos').upsert(rows, { onConflict: 'proveedor_id,grupo_id', ignoreDuplicates: true });
  if (error) { toast(error.message, 'er'); return; }
  cm('mPROVGRUPO');
  toast(`✓ ${proveedorIds.length} proveedor${proveedorIds.length === 1 ? '' : 'es'} asignado${proveedorIds.length === 1 ? '' : 's'}`);
  await recargarSeccionActual();
}

async function eliminarGrupoActual() {
  const grupo = GRUPOS.find(g => g.id === GRUPO_ACTUAL_ID);
  if (!grupo || !confirm(`¿Eliminar el grupo "${grupo.nombre}"? Los proveedores no se borran; solo se quita esta clasificación.`)) return;
  const { error } = await SB.from('compras_grupos').delete().eq('id', grupo.id);
  if (error) { toast(error.message, 'er'); return; }
  PROVEEDORES_GRUPOS = PROVEEDORES_GRUPOS.filter(r => r.grupo_id !== grupo.id);
  GRUPOS = GRUPOS.filter(g => g.id !== grupo.id);
  GRUPO_ACTUAL_ID = GRUPOS[0]?.id || null;
  toast('Grupo eliminado');
  renderGrupos();
}

function renderListaGrupos() {
  const q = (document.getElementById('pvg_buscar_grupo')?.value || '').trim().toUpperCase();
  const cont = document.getElementById('pvg_lista_grupos');
  if (!cont) return;
  const lista = GRUPOS.filter(g => g.nombre.toUpperCase().includes(q));
  cont.innerHTML = lista.map(g => {
    const cant = PROVEEDORES_GRUPOS.filter(r => r.grupo_id === g.id && r.estado !== 'SUSPENDIDO').length;
    return `<button class="prov-grupo-item ${g.id === GRUPO_ACTUAL_ID ? 'active' : ''}" data-grupo="${g.id}"><span>${escAttr(g.nombre)}</span><span class="prov-grupo-count">${cant}</span></button>`;
  }).join('') || '<div class="empty">Sin grupos</div>';
}

function renderGrupoDetalle() {
  const grupo = GRUPOS.find(g => g.id === GRUPO_ACTUAL_ID);
  const titulo = document.getElementById('pvg_titulo');
  const resumen = document.getElementById('pvg_resumen');
  const tb = document.getElementById('t-prov-grupos');
  const agregar = document.getElementById('pvg_agregar');
  const eliminar = document.getElementById('pvg_eliminar');
  if (!tb) return;
  if (agregar) agregar.disabled = !grupo;
  if (eliminar) eliminar.disabled = !grupo;
  if (!grupo) {
    if (titulo) titulo.textContent = 'Creá tu primer grupo';
    if (resumen) resumen.textContent = '';
    tb.innerHTML = '<tr><td colspan="6" class="empty">Todavía no hay grupos de proveedores</td></tr>';
    return;
  }
  if (titulo) titulo.textContent = grupo.nombre;
  const relaciones = PROVEEDORES_GRUPOS.filter(r => r.grupo_id === grupo.id)
    .map(r => ({ r, p: PROVEEDORES.find(p => p.id === r.proveedor_id) })).filter(x => x.p)
    .sort((a, b) => (ORDEN_ESTADO[a.r.estado] - ORDEN_ESTADO[b.r.estado]) || a.p.nombre.localeCompare(b.p.nombre, 'es'));
  if (resumen) resumen.textContent = `${relaciones.length} proveedor${relaciones.length === 1 ? '' : 'es'} · la clasificación es manual`;
  const stats = estadisticasCompras();
  tb.innerHTML = relaciones.map(({ r, p }) => {
    const c = contactoPrincipal(p.id);
    const s = stats.get(p.cod_tango);
    return `<tr class="oc-row" tabindex="0" aria-expanded="false">
      <td><span class="oc-chevron" aria-hidden="true">▸</span> ${escAttr(p.nombre)}${p.estado === 'SUSPENDIDO' ? ' ' + badgeEstado('SUSPENDIDO') : ''}</td>
      <td><select class="pvg-estado" data-prov="${p.id}" data-grupo="${grupo.id}"><option value="PREFERIDO" ${r.estado === 'PREFERIDO' ? 'selected' : ''}>Preferido</option><option value="ACTIVO" ${r.estado === 'ACTIVO' ? 'selected' : ''}>Activo</option><option value="ALTERNATIVO" ${r.estado === 'ALTERNATIVO' ? 'selected' : ''}>Alternativo</option><option value="SUSPENDIDO" ${r.estado === 'SUSPENDIDO' ? 'selected' : ''}>Suspendido</option></select></td>
      <td>${c ? `${escAttr(c.nombre || '')}${c.telefono ? '<br><span class="text-muted">' + escAttr(c.telefono) + '</span>' : ''}${c.email ? '<br><span class="text-muted">' + escAttr(c.email) + '</span>' : ''}` : '<span class="text-yellow">Falta contacto</span>'}</td>
      <td>${s?.ultima ? fmt(s.ultima) : '–'}</td><td>${s ? fmtPesos(s.total) : '–'}</td>
      <td><button class="bsm sto-accion" onclick="window.proveedores.abrirProveedor('${p.id}')">✏️</button> <button class="bsm d sto-accion" onclick="window.proveedores.quitarDeGrupo('${p.id}','${grupo.id}')">Quitar</button></td>
    </tr><tr class="oc-detail" style="display:none"><td colspan="6">${detalleProveedor(p)}</td></tr>`;
  }).join('') || '<tr><td colspan="6" class="empty">Este grupo todavía no tiene proveedores. Agregá uno nuevo o asigná uno existente desde el Directorio.</td></tr>';
}

function renderGrupos() {
  renderListaGrupos();
  renderGrupoDetalle();
}

async function cambiarEstadoRelacion(proveedorId, grupoId, estado) {
  const { error } = await SB.from('compras_proveedores_grupos').update({ estado, actualizado_en: new Date().toISOString() }).eq('proveedor_id', proveedorId).eq('grupo_id', grupoId);
  if (error) { toast(error.message, 'er'); return; }
  const rel = PROVEEDORES_GRUPOS.find(r => r.proveedor_id === proveedorId && r.grupo_id === grupoId);
  if (rel) rel.estado = estado;
  toast('✓ Estado actualizado');
  renderGrupos();
}

async function quitarDeGrupo(proveedorId, grupoId) {
  if (!confirm('¿Quitar este proveedor del grupo? Su ficha y su historial no se borran.')) return;
  const { error } = await SB.from('compras_proveedores_grupos').delete().eq('proveedor_id', proveedorId).eq('grupo_id', grupoId);
  if (error) { toast(error.message, 'er'); return; }
  PROVEEDORES_GRUPOS = PROVEEDORES_GRUPOS.filter(r => !(r.proveedor_id === proveedorId && r.grupo_id === grupoId));
  toast('Proveedor quitado del grupo');
  renderGrupos();
}

function filaAccionesProveedor(p) {
  return p.virtual
    ? `<button class="bsm y sto-accion" onclick="window.proveedores.incorporarDetectado('${escJsArg(p.cod_tango)}','${escJsArg(p.nombre)}')">Incorporar desde Tango</button>`
    : `<button class="bsm sto-accion" onclick="window.proveedores.abrirProveedor('${p.id}')">✏️</button> <button class="bsm d sto-accion" onclick="window.proveedores.eliminarProveedor('${p.id}')">🗑️</button>`;
}

async function incorporarDetectado(codTango, nombre) {
  if (!codTango || !nombre) return;
  const existente = PROVEEDORES.find(p => p.cod_tango === codTango);
  if (existente) { toast('Ese proveedor ya está incorporado'); return existente; }
  const { data, error } = await SB.from('compras_proveedores').insert({ nombre, cod_tango: codTango, estado: 'ACTIVO' }).select().single();
  if (error) { toast(error.message, 'er'); return null; }
  toast(`✓ ${nombre} incorporado desde Tango`);
  await recargarSeccionActual();
  return data;
}

function normalizarEncabezado(v) {
  return String(v ?? '').trim().toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Z0-9]+/g, '_').replace(/^_|_$/g, '');
}

async function importarProveedoresTango(file) {
  try {
    const wb = XLSX.read(await file.arrayBuffer(), { type: 'array' });
    const sh = wb.Sheets[wb.SheetNames[0]];
    const rows = XLSX.utils.sheet_to_json(sh, { header: 1, defval: null });
    if (!rows.length) throw new Error('El archivo está vacío');
    const headers = rows[0].map(normalizarEncabezado);
    const buscarCol = nombres => nombres.map(n => headers.indexOf(n)).find(i => i >= 0) ?? -1;
    const iCod = buscarCol(['COD_PROV', 'CODIGO_PROVEEDOR', 'CODIGO', 'COD_PROVEEDOR']);
    const iNom = buscarCol(['NOM_PROV', 'NOMBRE_PROVEEDOR', 'RAZON_SOCIAL', 'NOMBRE']);
    if (iCod < 0 || iNom < 0) throw new Error('No encontré las columnas de código y nombre. Se esperan COD_PROV/NOM_PROV o equivalentes.');
    const existentes = new Set(PROVEEDORES.map(p => p.cod_tango).filter(Boolean));
    const vistos = new Set();
    const nuevos = [];
    for (const r of rows.slice(1)) {
      const cod = String(r[iCod] ?? '').trim();
      const nombre = String(r[iNom] ?? '').trim();
      if (!cod || !nombre || existentes.has(cod) || vistos.has(cod)) continue;
      vistos.add(cod); nuevos.push({ cod_tango: cod, nombre, estado: 'ACTIVO' });
    }
    if (!nuevos.length) { toast('No hay proveedores nuevos para importar'); return; }
    for (let i = 0; i < nuevos.length; i += 500) {
      const { error } = await SB.from('compras_proveedores').insert(nuevos.slice(i, i + 500));
      if (error) throw error;
    }
    toast(`✓ ${nuevos.length} proveedor${nuevos.length === 1 ? '' : 'es'} importado${nuevos.length === 1 ? '' : 's'} desde Tango`);
    await recargarSeccionActual();
  } catch (error) { toast(error.message, 'er'); }
}

function renderDirectorio() {
  const q = (document.getElementById('pvp_f_q')?.value || '').trim().toUpperCase();
  poblarSelectGrupos('pvp_f_grupo', 'Todos los grupos');
  const grupoId = document.getElementById('pvp_f_grupo')?.value || '';
  const stats = estadisticasCompras();
  let lista = [...PROVEEDORES, ...proveedoresDetectados()];
  if (q) lista = lista.filter(p => p.nombre.toUpperCase().includes(q) || (p.cod_tango || '').toUpperCase().includes(q));
  if (grupoId) lista = lista.filter(p => p.id && PROVEEDORES_GRUPOS.some(r => r.proveedor_id === p.id && r.grupo_id === grupoId));
  lista.sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  const resumen = document.getElementById('pvp_resumen');
  if (resumen) resumen.textContent = `${lista.length} proveedor${lista.length === 1 ? '' : 'es'} · ${proveedoresDetectados().length} detectados en OC todavía sin ficha`;
  const tb = document.getElementById('t-prov-directorio');
  if (!tb) return;
  tb.innerHTML = lista.map(p => {
    const gs = p.id ? gruposDeProveedor(p.id) : [];
    const s = stats.get(p.cod_tango);
    const contactosCount = p.virtual ? '–' : Math.max(CONTACTOS.filter(c => c.proveedor_id === p.id).length, (p.telefono_tango || p.email_tango) ? 1 : 0);
    return `<tr class="oc-row" tabindex="0" aria-expanded="false"><td><span class="oc-chevron" aria-hidden="true">▸</span> ${escAttr(p.nombre)}${p.virtual ? ' <span class="badge">detectado</span>' : ''}</td><td>${escAttr(p.cod_tango || '–')}</td><td>${gs.length ? gs.map(g => `<span class="badge cat-permiso">${escAttr(g.nombre)}</span>`).join(' ') : '<span class="text-muted">–</span>'}</td><td>${s ? fmtPesos(s.total) : '–'}</td><td>${contactosCount}</td><td>${filaAccionesProveedor(p)}</td></tr>
    <tr class="oc-detail" style="display:none"><td colspan="6">${p.virtual ? 'Detectado en Órdenes de Compra. Completá la ficha para asignarle grupos y contactos.' : detalleProveedor(p)}</td></tr>`;
  }).join('') || '<tr><td colspan="6" class="empty">Sin resultados</td></tr>';
}

function renderPendientes() {
  const detectados = proveedoresDetectados();
  const sinContacto = PROVEEDORES.filter(p => !CONTACTOS.some(c => c.proveedor_id === p.id) && !p.telefono_tango && !p.email_tango);
  const sinGrupo = PROVEEDORES.filter(p => !PROVEEDORES_GRUPOS.some(r => r.proveedor_id === p.id));
  const gruposVacios = GRUPOS.filter(g => !PROVEEDORES_GRUPOS.some(r => r.grupo_id === g.id));
  const set = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
  set('pve_k_detectados', detectados.length); set('pve_k_sincontacto', sinContacto.length); set('pve_k_singrupo', sinGrupo.length); set('pve_k_gruposvacios', gruposVacios.length);
  const tipo = document.getElementById('pve_f_tipo')?.value || 'DETECTADO';
  const q = (document.getElementById('pve_f_q')?.value || '').trim().toUpperCase();
  let lista = tipo === 'SIN_CONTACTO' ? sinContacto : tipo === 'SIN_GRUPO' ? sinGrupo : detectados;
  if (q) lista = lista.filter(p => p.nombre.toUpperCase().includes(q) || (p.cod_tango || '').toUpperCase().includes(q));
  const motivo = tipo === 'SIN_CONTACTO' ? 'Sin contacto cargado' : tipo === 'SIN_GRUPO' ? 'Sin grupo asignado' : 'Detectado en OC, sin ficha propia';
  const tb = document.getElementById('t-prov-pendientes');
  if (!tb) return;
  tb.innerHTML = lista.map(p => `<tr><td>${escAttr(p.nombre)}</td><td>${escAttr(p.cod_tango || '–')}</td><td>${motivo}</td><td>${p.virtual ? `<button class="bsm y" onclick="window.proveedores.incorporarDetectado('${escJsArg(p.cod_tango)}','${escJsArg(p.nombre)}')">Incorporar desde Tango</button>` : `<button class="bsm" onclick="window.proveedores.abrirProveedor('${p.id}')">Completar</button>`}</td></tr>`).join('') || '<tr><td colspan="4" class="empty">No hay pendientes de este tipo</td></tr>';
}

function poblarSelectGrupos(id, vacioLabel = 'Sin grupo') {
  const sel = document.getElementById(id);
  if (!sel) return;
  const actual = sel.value;
  sel.innerHTML = `<option value="">${vacioLabel}</option>` + GRUPOS.map(g => `<option value="${g.id}">${escAttr(g.nombre)}</option>`).join('');
  if ([...sel.options].some(o => o.value === actual)) sel.value = actual;
}

function renderChecksGrupos(seleccionados = new Set()) {
  const cont = document.getElementById('pv_grupos');
  if (!cont) return;
  cont.innerHTML = GRUPOS.map(g => `<label><input type="checkbox" class="pv-grupo-check" value="${g.id}" ${seleccionados.has(g.id) ? 'checked' : ''}> ${escAttr(g.nombre)}</label>`).join('') || '<span class="text-muted">Primero creá un grupo</span>';
}

function poblarDatalistProveedoresOC() {
  const dl = document.getElementById('pv_dl_oc');
  if (!dl) return;
  const vistos = new Map();
  for (const l of OC_LINEAS) if (l.proveedor_cod && !vistos.has(l.proveedor_cod)) vistos.set(l.proveedor_cod, l.proveedor_nombre);
  dl.innerHTML = [...vistos].map(([cod, nom]) => `<option value="${escAttr(cod)}">${escAttr(nom || '')}</option>`).join('');
}

function abrirProveedor(id) {
  poblarDatalistProveedoresOC();
  const p = id ? PROVEEDORES.find(x => x.id === id) : null;
  const seleccionados = new Set(p ? relacionesDeProveedor(p.id).map(r => r.grupo_id) : []);
  renderChecksGrupos(seleccionados);
  document.getElementById('mPROVEEDOR_t').textContent = p ? '✏️ Editar proveedor' : '+ Nuevo proveedor';
  document.getElementById('pv_id').value = p?.id || '';
  document.getElementById('pv_nombre').value = p?.nombre || '';
  document.getElementById('pv_codtango').value = p?.cod_tango || '';
  document.getElementById('pv_estado').value = p?.estado || 'ACTIVO';
  document.getElementById('pv_notas').value = p?.notas || '';
  document.getElementById('pv_ct_nombre').value = '';
  document.getElementById('pv_ct_telefono').value = '';
  document.getElementById('pv_ct_email').value = '';
  om('mPROVEEDOR');
}

async function sincronizarGruposProveedor(proveedorId) {
  const elegidos = new Set([...document.querySelectorAll('.pv-grupo-check:checked')].map(c => c.value));
  const actuales = new Set(relacionesDeProveedor(proveedorId).map(r => r.grupo_id));
  const agregar = [...elegidos].filter(id => !actuales.has(id));
  const quitar = [...actuales].filter(id => !elegidos.has(id));
  if (agregar.length) {
    const rows = agregar.map(grupo_id => ({ proveedor_id: proveedorId, grupo_id, estado: 'ACTIVO', origen: 'MANUAL', actualizado_en: new Date().toISOString() }));
    const { error } = await SB.from('compras_proveedores_grupos').insert(rows);
    if (error) throw error;
  }
  for (const grupoId of quitar) {
    const { error } = await SB.from('compras_proveedores_grupos').delete().eq('proveedor_id', proveedorId).eq('grupo_id', grupoId);
    if (error) throw error;
  }
}

async function guardarProveedor(e) {
  e.preventDefault();
  const id = document.getElementById('pv_id').value;
  const payload = { nombre: document.getElementById('pv_nombre').value.trim(), cod_tango: document.getElementById('pv_codtango').value.trim() || null, estado: document.getElementById('pv_estado').value, notas: document.getElementById('pv_notas').value.trim() || null, actualizado_en: new Date().toISOString() };
  let proveedorId = id;
  if (id) {
    const { error } = await SB.from('compras_proveedores').update(payload).eq('id', id);
    if (error) { toast(error.message, 'er'); return; }
  } else {
    const { data, error } = await SB.from('compras_proveedores').insert(payload).select().single();
    if (error) { toast(error.message, 'er'); return; }
    proveedorId = data.id;
  }
  try { await sincronizarGruposProveedor(proveedorId); } catch (error) { toast('Proveedor guardado, pero no se pudieron actualizar los grupos: ' + error.message, 'er'); return; }
  const nombre = document.getElementById('pv_ct_nombre').value.trim();
  const telefono = document.getElementById('pv_ct_telefono').value.trim();
  const email = document.getElementById('pv_ct_email').value.trim();
  if (nombre || telefono || email) {
    const { error } = await SB.from('compras_proveedores_contactos').insert({ proveedor_id: proveedorId, nombre: nombre || null, telefono: telefono || null, email: email || null });
    if (error) toast('Proveedor guardado, pero el contacto no se pudo guardar: ' + error.message, 'er');
  }
  toast(id ? '✓ Proveedor actualizado' : '✓ Proveedor agregado');
  cm('mPROVEEDOR');
  await recargarSeccionActual();
}

async function eliminarProveedor(id) {
  if (!confirm('¿Eliminar este proveedor? También se borran sus contactos y asignaciones a grupos.')) return;
  const { error } = await SB.from('compras_proveedores').delete().eq('id', id);
  if (error) { toast(error.message, 'er'); return; }
  toast('Proveedor eliminado');
  await recargarSeccionActual();
}

function abrirContacto(proveedorId) { PROVEEDOR_ACTUAL_CONTACTO = proveedorId; document.getElementById('fCONTACTO').reset(); om('mCONTACTO'); }

async function guardarContacto(e) {
  e.preventDefault();
  const nombre = document.getElementById('ct_nombre').value.trim();
  const telefono = document.getElementById('ct_telefono').value.trim();
  const email = document.getElementById('ct_email').value.trim();
  if (!nombre && !telefono && !email) { toast('Ingresá al menos un dato de contacto', 'er'); return; }
  const { error } = await SB.from('compras_proveedores_contactos').insert({ proveedor_id: PROVEEDOR_ACTUAL_CONTACTO, nombre: nombre || null, telefono: telefono || null, email: email || null, notas: document.getElementById('ct_notas').value.trim() || null });
  if (error) { toast(error.message, 'er'); return; }
  cm('mCONTACTO'); toast('✓ Contacto agregado'); await recargarSeccionActual();
}

async function eliminarContacto(id) {
  if (!confirm('¿Eliminar este contacto?')) return;
  const { error } = await SB.from('compras_proveedores_contactos').delete().eq('id', id);
  if (error) { toast(error.message, 'er'); return; }
  toast('Contacto eliminado'); await recargarSeccionActual();
}

function initExpandCollapse(tbodyId) {
  const tbody = document.getElementById(tbodyId);
  tbody?.addEventListener('click', e => {
    if (e.target.closest('button, a, input, select, textarea, label')) return;
    const row = e.target.closest('.oc-row');
    if (!row) return;
    const detail = row.nextElementSibling;
    if (!detail?.classList.contains('oc-detail')) return;
    const abierto = isDisclosureOpen(detail);
    setDisclosure(detail, !abierto, { trigger: row });
    const ch = row.querySelector('.oc-chevron');
    if (ch) ch.style.transform = abierto ? 'rotate(0deg)' : 'rotate(90deg)';
  });
  tbody?.addEventListener('keydown', e => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const row = e.target.closest('.oc-row');
    if (!row || e.target !== row) return;
    e.preventDefault();
    row.click();
  });
}

// ============================================================
// Evaluación de Proveedores (PG-7.03 "Selección y Evaluación de
// desempeño Proveedores") — reemplaza el F-43/F-58/F-92 manual, sin
// actualizarse desde 2022. Un solo eje, CALIDAD:
//
// % Aprobado/Rechazado/Aprobado con desvío sobre el total de OC con
// algo recibido (compras_oc_lineas) más las marcadas a mano desde
// Órdenes de Compra ("⚠️ Evaluar esta OC",
// compras_proveedores_evaluaciones) — una OC sin marcar cuenta como
// "salió bien" (ver CLAUDE.md sección 16). Dentro de "con desvío" hay
// dos niveles: DESVÍO MAYOR (una evaluación manual tipo
// APROBADO_CON_DESVIO — "devolución escrita", pedido explícito del
// usuario) pesa como un desvío completo; DESVÍO BÁSICO (automático —
// una OC con alguna línea "⚠️ Cerrada sin recibir" en Órdenes de
// Compra, sin que el usuario la haya marcado a mano) pesa la mitad —
// es un problema real pero más leve, no amerita el mismo peso que un
// reclamo explícito. Si la OC ya tiene una evaluación manual, esa
// manda y no se cuenta también como básico (no se duplica el castigo).
//
// SIN eje de cumplimiento de fecha de entrega (retirado 2026-12-22,
// pedido explícito del usuario): el procedimiento original medía
// también % de entregas a tiempo, pero el usuario señaló que es un
// criterio injusto en la práctica — a Compras le piden material "de la
// noche a la mañana" y el momento real de entrega depende de factores
// que ni Compras ni el proveedor controlan (cortes de ruta, urgencias
// mal planificadas, etc.) — "no hay un criterio justo". Clasificar a un
// proveedor por eso sería penalizar algo que no necesariamente es su
// culpa. El seguimiento de fecha comprometida vs. real SIGUE existiendo
// en Notas de Pedido (semáforo por NP) e Ingeniería Tercerizada (badge
// de cumplimiento por estructura) — eso no se tocó, son trackers de un
// documento puntual, no un veredicto de aptitud agregado del proveedor.
//
// Necesita mínimo 3 entregas para clasificar (mismo mínimo que pide
// PG-7.03); sin eso, queda "Insuficiente".
// ============================================================
const MIN_ENTREGAS_EVALUACION = 3;
const PESO_DESVIO_BASICO = 0.5;

// Mismo criterio que esSaldoResidual()/estadoLinea() en oc.js (duplicado
// a propósito entre módulos, ver CLAUDE.md sección 11) — una línea
// "Cerrada sin recibir" es la que Tango cerró (cant_pendiente=0) sin que
// llegara lo pedido, típicamente porque se compró a otro proveedor por
// fuera de esta OC. Un saldo residual (diferencia decimal mínima,
// REVISAR_CIERRE en oc.js) no cuenta como esto.
const TOLERANCIA_CIERRE_EVAL = 0.01;
function esLineaCerradaSinRecibir(l) {
  const pedida = Number(l.cant_pedida || 0);
  const recibida = Number(l.cant_recibida || 0);
  const pendiente = Number(l.cant_pendiente || 0);
  const esSaldoResidual = pendiente > 0 && pendiente <= TOLERANCIA_CIERRE_EVAL && Math.abs(pedida - recibida) <= TOLERANCIA_CIERRE_EVAL;
  if (esSaldoResidual || pendiente > 0) return false;
  return pedida > 0.01 && recibida < pedida - 0.01;
}
const ORDEN_CLASE_EVAL_ORDENAR = { NO_APTO: 0, APTO_B: 1, APTO_A: 2, INSUFICIENTE: 3 };
const CLASE_EVAL_LABEL = { APTO_A: 'Apto A', APTO_B: 'Apto B', NO_APTO: 'No apto', INSUFICIENTE: 'Datos insuficientes' };
const CLASE_EVAL_BADGE = { APTO_A: 'vigente', APTO_B: 'porvencer', NO_APTO: 'vencido', INSUFICIENTE: 'pendiente' };

function claseCalidadDe(apPct, rPct) {
  if (apPct >= 70 && rPct <= 5) return 'APTO_A';
  if (apPct >= 50 && rPct <= 15) return 'APTO_B';
  return 'NO_APTO';
}

// anioFiltro: null/undefined = acumulado de todos los años (default, ver
// CLAUDE.md 16.10 — pedido explícito del usuario); un año puntual (número
// o string "2024") aísla ESE año solo, en vivo y en el histórico migrado,
// para poder comparar años o revisar uno en particular sin perder el
// acumulado de siempre.
function calcularEvaluaciones(anioFiltro) {
  const anio = anioFiltro ? String(anioFiltro) : null;
  // Denominador de calidad: toda OC con algo recibido, por proveedor —
  // mismo criterio que estadoOC()/agruparPorOrden() en oc.js (duplicado
  // a propósito entre módulos, ver CLAUDE.md sección 11). Una OC
  // evaluada a mano entra igual al denominador aunque Tango todavía no
  // la haya cerrado del todo, para que el numerador nunca supere el total.
  const ocPorOrden = new Map();
  for (const l of OC_LINEAS) {
    if (!l.orden_compra) continue;
    if (anio && l.fecha?.slice(0, 4) !== anio) continue;
    if (!ocPorOrden.has(l.orden_compra)) ocPorOrden.set(l.orden_compra, { proveedor_cod: l.proveedor_cod, fecha: l.fecha, algunaRecibida: false, algunaCerradaSinRecibir: false });
    const g = ocPorOrden.get(l.orden_compra);
    if ((l.cant_recibida || 0) > 0) g.algunaRecibida = true;
    if (esLineaCerradaSinRecibir(l)) g.algunaCerradaSinRecibir = true;
    if (l.fecha && (!g.fecha || l.fecha < g.fecha)) g.fecha = l.fecha;
  }
  const codATango = new Map(PROVEEDORES.filter(p => p.cod_tango).map(p => [p.cod_tango, p.id]));

  const porProveedor = new Map(); // proveedorId -> { nombre, entregas:Set, evaluaciones:[], ordenesEvaluadas:Set, ocsCerradasSinRecibir:Map }
  const get = (id, nombre) => {
    if (!porProveedor.has(id)) porProveedor.set(id, { nombre: nombre || '(sin nombre)', entregas: new Set(), evaluaciones: [], ordenesEvaluadas: new Set(), ocsCerradasSinRecibir: new Map() });
    const entry = porProveedor.get(id);
    if (nombre && entry.nombre === '(sin nombre)') entry.nombre = nombre;
    return entry;
  };

  for (const [orden, g] of ocPorOrden) {
    const proveedorId = g.proveedor_cod ? codATango.get(g.proveedor_cod) : null;
    if (!proveedorId || !g.algunaRecibida) continue;
    const entry = get(proveedorId, PROVEEDORES.find(p => p.id === proveedorId)?.nombre);
    entry.entregas.add(orden);
    if (g.algunaCerradaSinRecibir) entry.ocsCerradasSinRecibir.set(orden, g.fecha);
  }
  for (const ev of EVALUACIONES_LIST) {
    if (!ev.proveedor_id) continue;
    if (anio && ev.creado_en?.slice(0, 4) !== anio) continue;
    const entry = get(ev.proveedor_id, ev.proveedor_nombre);
    entry.entregas.add(ev.orden_compra);
    entry.evaluaciones.push(ev);
    entry.ordenesEvaluadas.add(ev.orden_compra);
  }

  // Historial real 2014-2025 (Excel migrado, ver CLAUDE.md 16.10) — un
  // resumen agregado por proveedor Y AÑO (no entrega por entrega, serían
  // miles de filas sin detalle útil) que extiende el denominador de
  // calidad. Con "Todos los años" (anio=null) se suman todos los años de
  // cada proveedor; con un año puntual, solo ESE año. Un proveedor que
  // solo tiene historial y ninguna OC/evaluación reciente igual tiene que
  // aparecer en la lista — por eso se asegura la entrada acá, no solo
  // donde ya hay datos en vivo.
  const historicoFiltrado = anio ? HISTORICO_TOTALES.filter(h => String(h.anio) === anio) : HISTORICO_TOTALES;
  const historicoPorProveedor = new Map();
  for (const h of historicoFiltrado) {
    if (!h.proveedor_id) continue;
    if (!historicoPorProveedor.has(h.proveedor_id)) {
      historicoPorProveedor.set(h.proveedor_id, { total_entregas: 0, aprobadas: 0, rechazadas: 0, aprobadas_con_desvio: 0 });
      get(h.proveedor_id, PROVEEDORES.find(p => p.id === h.proveedor_id)?.nombre);
    }
    const acc = historicoPorProveedor.get(h.proveedor_id);
    acc.total_entregas += h.total_entregas || 0;
    acc.aprobadas += h.aprobadas || 0;
    acc.rechazadas += h.rechazadas || 0;
    acc.aprobadas_con_desvio += h.aprobadas_con_desvio || 0;
  }
  const detalleHistoricoFiltrado = anio ? HISTORICO_DETALLE.filter(d => String(d.anio) === anio) : HISTORICO_DETALLE;
  const detalleHistoricoPorProveedor = new Map();
  for (const d of detalleHistoricoFiltrado) {
    if (!d.proveedor_id) continue;
    if (!detalleHistoricoPorProveedor.has(d.proveedor_id)) detalleHistoricoPorProveedor.set(d.proveedor_id, []);
    detalleHistoricoPorProveedor.get(d.proveedor_id).push(d);
  }

  const resultado = [];
  for (const [id, info] of porProveedor) {
    const hist = historicoPorProveedor.get(id);
    const totalCalidad = info.entregas.size + (hist?.total_entregas || 0);
    const rechazos = info.evaluaciones.filter(e => e.resultado === 'RECHAZADO').length + (hist?.rechazadas || 0);
    const conDesvioMayor = info.evaluaciones.filter(e => e.resultado === 'APROBADO_CON_DESVIO').length + (hist?.aprobadas_con_desvio || 0);
    // Desvío básico: OC con alguna línea "Cerrada sin recibir" que el
    // usuario todavía no evaluó a mano — si ya la evaluó, esa evaluación
    // manda y no se cuenta también acá (ver nota arriba de la función).
    // Sin equivalente histórico: el Excel viejo no distinguía este caso.
    const basicosSinEvaluar = [...info.ocsCerradasSinRecibir.entries()].filter(([orden]) => !info.ordenesEvaluadas.has(orden));
    const conDesvioBasico = basicosSinEvaluar.length;
    const desvioEfectivo = conDesvioMayor + conDesvioBasico * PESO_DESVIO_BASICO;
    const apPct = totalCalidad ? ((totalCalidad - rechazos - desvioEfectivo) / totalCalidad) * 100 : null;
    const rPct = totalCalidad ? (rechazos / totalCalidad) * 100 : null;
    const desvioPct = totalCalidad ? (desvioEfectivo / totalCalidad) * 100 : null;
    const tieneCalidad = totalCalidad >= MIN_ENTREGAS_EVALUACION;

    const clasificacion = tieneCalidad ? claseCalidadDe(apPct, rPct) : 'INSUFICIENTE';

    resultado.push({
      proveedorId: id, nombre: info.nombre,
      totalCalidad, rechazos, conDesvioMayor, conDesvioBasico, apPct, rPct, desvioPct, tieneCalidad,
      clasificacion,
      totalHistorico: hist?.total_entregas || 0,
      evaluaciones: [...info.evaluaciones].sort((a, b) => (b.creado_en || '').localeCompare(a.creado_en || '')),
      desviosBasicos: basicosSinEvaluar.map(([orden, fecha]) => ({ orden_compra: orden, fecha })).sort((a, b) => (b.fecha || '').localeCompare(a.fecha || '')),
      detalleHistorico: (detalleHistoricoPorProveedor.get(id) || []).slice().sort((a, b) => (b.fecha || String(b.anio || 0)).localeCompare(a.fecha || String(a.anio || 0))),
    });
  }
  resultado.sort((a, b) => ORDEN_CLASE_EVAL_ORDENAR[a.clasificacion] - ORDEN_CLASE_EVAL_ORDENAR[b.clasificacion] || a.nombre.localeCompare(b.nombre, 'es'));
  return resultado;
}

function fmtPctEval(n) { return n == null ? '–' : `${n.toFixed(0)}%`; }

function filaEvaluacion(f) {
  const reclamosManuales = f.evaluaciones.map(e => `<div class="oc-linea">
        <div class="oc-linea-desc">OC ${escAttr(e.orden_compra)}</div>
        <div>Resultado: <span class="badge ${e.resultado === 'RECHAZADO' ? 'vencido' : 'porvencer'}">${e.resultado === 'RECHAZADO' ? 'Rechazado' : 'Aprobado con desvío'}</span></div>
        <div>Fecha: <strong>${e.creado_en ? fmt(e.creado_en.slice(0, 10)) : '–'}</strong></div>
        <div>Observación: ${escAttr(e.observacion || '–')}</div>
      </div>`);
  // Desvío básico: detectado solo (OC con alguna línea "Cerrada sin
  // recibir" en Órdenes de Compra), sin que el usuario haya cargado una
  // evaluación manual — ver calcularEvaluaciones().
  const desviosBasicos = f.desviosBasicos.map(d => `<div class="oc-linea">
        <div class="oc-linea-desc">OC ${escAttr(d.orden_compra)}</div>
        <div>Resultado: <span class="badge revisar-cierre">⚠️ Desvío básico (auto)</span></div>
        <div>Fecha: <strong>${d.fecha ? fmt(d.fecha) : '–'}</strong></div>
        <div style="color:var(--muted)">Motivo: Cerrada en Tango sin recibir lo pedido — detectado solo, sin cargar nada. Si corresponde un reclamo formal, marcala a mano desde Órdenes de Compra ("⚠️ Evaluar")</div>
      </div>`);
  // Historial real 2014-2025, migrado del Excel que Compras llevaba a
  // mano fuera del tablero (ver CLAUDE.md 16.10) — mismo formato visual
  // que un reclamo manual, marcado aparte para que quede claro el origen.
  const reclamosHistoricos = f.detalleHistorico.map(d => `<div class="oc-linea">
        <div class="oc-linea-desc">${escAttr(d.oc_ref || 'Sin referencia')}${d.proveedor_nombre_excel ? ` — ${escAttr(d.proveedor_nombre_excel)}` : ''}</div>
        <div>Resultado: <span class="badge ${d.resultado === 'RECHAZADO' ? 'vencido' : 'porvencer'}">📋 Histórico — ${d.resultado === 'RECHAZADO' ? 'Rechazado' : 'Aprobado con desvío'}</span></div>
        <div>Fecha: <strong>${d.fecha ? fmt(d.fecha) : (d.anio ? `Año ${d.anio}` : '–')}</strong></div>
        <div>Observación: ${escAttr(d.observacion || '–')}</div>
      </div>`);
  const detalleReclamos = (reclamosManuales.length || desviosBasicos.length || reclamosHistoricos.length)
    ? reclamosManuales.join('') + desviosBasicos.join('') + reclamosHistoricos.join('')
    : '<div style="color:var(--muted);padding:8px">Sin reclamos cargados</div>';

  const detCalidad = f.tieneCalidad
    ? `${fmtPctEval(f.apPct)} aprobado · ${fmtPctEval(f.rPct)} rechazado${f.conDesvioMayor ? ` · ${f.conDesvioMayor} con desvío mayor` : ''}${f.conDesvioBasico ? ` · ${f.conDesvioBasico} con desvío básico (auto)` : ''} (${f.totalCalidad} entregas${f.totalHistorico ? `, incluye ${f.totalHistorico} del histórico migrado` : ''})`
    : f.totalCalidad ? `Insuficiente (${f.totalCalidad}/${MIN_ENTREGAS_EVALUACION})` : 'Sin datos';

  return `<tr class="oc-row" tabindex="0" aria-expanded="false">
    <td><span class="oc-chevron" aria-hidden="true">▸</span> ${escAttr(f.nombre)}</td>
    <td><span class="badge ${CLASE_EVAL_BADGE[f.clasificacion]}">${CLASE_EVAL_LABEL[f.clasificacion]}</span></td>
    <td>${detCalidad}</td>
    <td>${f.evaluaciones.length + f.desviosBasicos.length + f.detalleHistorico.length}</td>
  </tr>
  <tr class="oc-detail" style="display:none"><td colspan="4">${detalleReclamos}</td></tr>`;
}

// Años disponibles para el selector: unión de los que aportan datos en
// vivo (OC recibidas, evaluaciones manuales) y los del historial migrado
// — así el selector siempre ofrece exactamente los años con algo para
// mostrar, nunca años vacíos ni le falta ninguno con datos reales.
function poblarFiltroAnioEvaluacion() {
  const sel = document.getElementById('pve2_f_anio');
  if (!sel) return;
  const yaElegido = sel.dataset.tocado === '1';
  const cur = sel.value;
  const anios = new Set();
  for (const l of OC_LINEAS) { const a = l.fecha?.slice(0, 4); if (a) anios.add(a); }
  for (const ev of EVALUACIONES_LIST) { const a = ev.creado_en?.slice(0, 4); if (a) anios.add(a); }
  for (const h of HISTORICO_TOTALES) { if (h.anio) anios.add(String(h.anio)); }
  const lista = [...anios].sort().reverse();
  sel.innerHTML = '<option value="">Todos los años (acumulado)</option>' + lista.map(a => `<option value="${a}">${a}</option>`).join('');
  if (yaElegido && (cur === '' || lista.includes(cur))) sel.value = cur;
  // sin "else": el default siempre es "Todos" (acumulado) — a diferencia
  // de Órdenes de Compra, acá no conviene arrancar en el año vigente.
}

function renderEvaluacion() {
  poblarFiltroAnioEvaluacion();
  const anioSel = document.getElementById('pve2_f_anio')?.value || null;
  const todas = calcularEvaluaciones(anioSel);
  const setTxt = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
  setTxt('pve2_k_aptoa', todas.filter(f => f.clasificacion === 'APTO_A').length);
  setTxt('pve2_k_aptob', todas.filter(f => f.clasificacion === 'APTO_B').length);
  setTxt('pve2_k_noapto', todas.filter(f => f.clasificacion === 'NO_APTO').length);
  setTxt('pve2_k_insuf', todas.filter(f => f.clasificacion === 'INSUFICIENTE').length);

  const q = (document.getElementById('pve2_f_q')?.value || '').trim().toUpperCase();
  const filas = q ? todas.filter(f => f.nombre.toUpperCase().includes(q)) : todas;

  const tb = document.getElementById('t-prov-evaluacion');
  if (!tb) return;
  tb.innerHTML = filas.length ? filas.map(filaEvaluacion).join('')
    : `<tr><td colspan="4" style="text-align:center;padding:18px;color:var(--muted)">Sin proveedores para evaluar ${anioSel ? `en ${anioSel}` : 'todavía'}</td></tr>`;
}

function renderSeccion(secId) {
  if (secId === 'prov-directorio') return renderDirectorio();
  if (secId === 'prov-pendientes') return renderPendientes();
  if (secId === 'prov-evaluacion') return renderEvaluacion();
  renderGrupos();
}

async function recargarSeccionActual() {
  const secId = document.querySelector('.sec.on')?.id?.replace(/^s-/, '') || 'prov-grupos';
  await renderSeccionConCarga(secId);
}

async function renderSeccionConCarga(secId) {
  try { await cargarTodo(); renderSeccion(secId); }
  catch (error) { toast('Proveedores: ' + error.message, 'er'); }
}

export async function render(secId) { await renderSeccionConCarga(secId); }

export function init() {
  document.getElementById('pvg_nuevo_grupo')?.addEventListener('click', abrirNuevoGrupo);
  document.getElementById('fNUEVOGRUPO')?.addEventListener('submit', crearGrupo);
  document.querySelectorAll('.prov-grupo-ejemplos [data-nombre]').forEach(btn => btn.addEventListener('click', () => {
    const input = document.getElementById('pvg_nuevo_nombre'); if (input) { input.value = btn.dataset.nombre; input.focus(); }
  }));
  document.getElementById('pvg_eliminar')?.addEventListener('click', eliminarGrupoActual);
  document.getElementById('pvg_buscar_grupo')?.addEventListener('input', renderListaGrupos);
  document.getElementById('pvg_lista_grupos')?.addEventListener('click', e => {
    const b = e.target.closest('[data-grupo]');
    if (!b || GRUPO_ACTUAL_ID === b.dataset.grupo) return;
    GRUPO_ACTUAL_ID = b.dataset.grupo;
    renderGrupos();
    revealElement(document.querySelector('#s-prov-grupos .prov-grupo-contenido'), { distance: 8, duration: 200 });
  });
  document.getElementById('pvg_agregar')?.addEventListener('click', () => abrirSelectorGrupo());
  document.getElementById('pvg_sel_buscar')?.addEventListener('input', renderSelectorGrupo);
  document.getElementById('pvg_sel_todos')?.addEventListener('change', e => { document.querySelectorAll('.pvg-sel-check').forEach(c => { c.checked = e.target.checked; }); });
  document.getElementById('pvg_sel_guardar')?.addEventListener('click', guardarSelectorGrupo);
  document.getElementById('t-prov-grupos')?.addEventListener('change', e => { const s = e.target.closest('.pvg-estado'); if (s) cambiarEstadoRelacion(s.dataset.prov, s.dataset.grupo, s.value); });
  document.getElementById('pvp_f_q')?.addEventListener('input', renderDirectorio);
  document.getElementById('pvp_f_grupo')?.addEventListener('change', renderDirectorio);
  document.getElementById('pvp_importar')?.addEventListener('click', () => document.getElementById('pvp_import_file')?.click());
  document.getElementById('pvp_import_file')?.addEventListener('change', e => { const file = e.target.files[0]; e.target.value = ''; if (file) importarProveedoresTango(file); });
  document.getElementById('pve_f_tipo')?.addEventListener('change', renderPendientes);
  document.getElementById('pve_f_q')?.addEventListener('input', renderPendientes);
  document.getElementById('fPROVEEDOR')?.addEventListener('submit', guardarProveedor);
  document.getElementById('fCONTACTO')?.addEventListener('submit', guardarContacto);
  document.getElementById('pve2_f_q')?.addEventListener('input', renderEvaluacion);
  document.getElementById('pve2_f_anio')?.addEventListener('change', e => { e.target.dataset.tocado = '1'; renderEvaluacion(); });
  initExpandCollapse('t-prov-grupos'); initExpandCollapse('t-prov-directorio'); initExpandCollapse('t-prov-evaluacion');
  window.proveedores = { abrirProveedor, eliminarProveedor, abrirContacto, eliminarContacto, incorporarDetectado, quitarDeGrupo };
}
