# CLAUDE.md — Tablero de Compras (CIMOMET / CO.MO.ING)

> Documento de contexto para trabajar este proyecto con un asistente de IA (Claude Code, Antigravity, etc.).
> Es un documento **paraguas**: define la estructura general de todo el tablero, pero por ahora solo el
> módulo de **Flota** está desarrollado en detalle. El resto queda como esqueleto para ir completando.

## 0. Cómo usar y personalizar este documento

- Cada módulo de la sección 3 tiene un estado: `[DETALLADO]`, `[ESQUELETO]` o `[TBD]`.
- Cuando definas un módulo nuevo, copiá la estructura del módulo Flota (sección 4) como plantilla:
  entidades → campos → alertas/reglas → vistas → notas.
- No borres las secciones vacías: dejalas como recordatorio de lo que falta decidir.
- Este archivo no reemplaza al `HANDOFF.md` que ya usás en otros proyectos — la idea es mantener la
  misma convención: `CLAUDE.md` para contexto estable del proyecto, `HANDOFF.md` para el estado de la
  sesión actual (qué se hizo, qué falta, próximos pasos inmediatos).

## 1. Contexto del proyecto

- **Organización:** CIMOMET S.A. y CO.MO.ING S.R.L. (empresa metalúrgica industrial, Rosario, Argentina).
- **Responsable del proyecto:** Valentín Angulo, área de Compras y Tecnología.
- **Por qué existe este tablero:** necesidad de un panel de control propio del área de Compras, separado
  del [Tablero de Control Ejecutivo](#) (que muestra un resumen de Flota entre otras cosas, pero a nivel
  directorio). Este tablero es el operativo: donde se carga y gestiona el detalle día a día.
- **Relación con otros proyectos existentes:**
  - *Nexo RRHH* — mismo patrón de stack (HTML/JS + Supabase + GitHub Pages), útil como referencia de
    convenciones si hace falta.
  - *CIMOMET v3 (Producción y Calidad)* — mismo criterio de "construir de cero, no tocar sistemas legados".
  - *Tablero de Control Ejecutivo* — ya tiene planificada una sección "Flota" con datos resumidos. Cuando
    definamos el modelo de datos de Flota acá (sección 4.4), conviene diseñarlo pensando en que ese
    tablero ejecutivo pueda consumir los mismos datos (misma fuente Supabase) en vez de duplicar carga.

## 2. Objetivo general del tablero

Centralizar la visualización y gestión de la información del área de Compras que hoy vive dispersa en
Excel, mails y carpetas sueltas. Punto de partida: **gestión de flota completa** (mantenimiento, VTV,
seguros, permisos). El resto de los módulos se va a ir sumando a medida que se definan.

## 3. Mapa de módulos (alcance general)

| Módulo | Estado | Descripción breve |
|---|---|---|
| **Flota** | `[DETALLADO]` (sección 4) | Vehículos, mantenimiento, VTV, seguros, permisos, combustible |
| **Órdenes de compra** | `[DETALLADO]` (sección 5) | No es alta/gestión de pedidos — es un indicador de compras (pendientes/recibidas/total) alimentado importando el export de OC de Tango Gestión |
| **Stock / insumos críticos** | `[DETALLADO]` (sección 6) | Saldos por depósito importados de Capataz + lista de artículos en seguimiento con stock mínimo, para saber qué hay que reponer |
| **Proveedores** | `[DETALLADO]` (sección 7) | Agenda de compras por rubro (grupo) + ranking de compras — el proveedor se agrupa solo según qué artículos le compraste por OC |
| **Notas de Pedido** | `[DETALLADO]` (sección 8) | Lo que se le manda al proveedor para confirmar una cotización urgente o un servicio — numeración automática, PDF descargable, seguimiento por vínculo con la Orden de Compra que las cierra |
| **Cotizaciones** | `[DETALLADO]` (sección 9) | Solicitudes de cotización armadas desde el export de Capataz — marcar qué artículos no hace falta comprar (ya hay stock), invitar proveedores, cargar precios y comparar, con un resumen por proveedor en kg/lts/uni para repartir la compra respetando mínimos |
| **Parametrización** | `[DETALLADO]` (sección 12) | Alta de perfiles con PIN self-service y restricción de qué módulos puede ver cada uno (a nivel interfaz, no seguridad real) |
| **OT** | `[DETALLADO]` (sección 13) | Seguimiento por OT del export de Capataz "Gestión personalizada de Ventas y Compras" (variante por OT) — Cotizado/Planificado/Solicitado/Comprado/Asignado/Recibido/Entregado, Costo realizado vs. presupuesto en USD, agrupación manual de OT adicionales bajo su OT madre. Fusiona y reemplaza al viejo módulo "OT" (2026-11-06, ver 13.14), del que era superconjunto |
| **Consolidado de Compras** | `[DETALLADO]` (sección 14) | Cuánto se le compró ya confirmado a cada proveedor, agrupado por semana — sin tablas propias, lee las compras confirmadas en Cotizaciones |
| **Ingeniería Tercerizada** | `[DETALLADO]` (sección 15) | Encargos de modelado/estructuras tercerizados (ej. Ricardo) — kilos/rendimiento estimado, cumplimiento de fecha de entrega y costo por kg/hora, para medir si vale la pena seguir tercerizando |
| Presupuesto y gastos de compras | `[TBD]` | Presupuestado vs. real por categoría/área, alertas de desvío |
| Contratos y vencimientos | `[TBD]` | Contratos de servicios, alquileres, licencias — no solo de vehículos |
| Circuito de aprobaciones | `[TBD]` | Reglas de autorización de pagos/compras según monto |
| Indicadores de compras (KPIs) | `[TBD]` | Tiempo de respuesta a proveedores, ahorro negociado, % compras por proveedor, etc. |

> Nota: esta tabla es un punto de partida razonable dado lo que ya manejás hoy en Compras/Administración
> (circuito de pagos, ARCA, stock, flota con beneficio YPF Ruta). No es una decisión cerrada — sumá,
> sacá o reordená filas libremente.

---

## 4. Módulo: Flota `[DETALLADO]`

### 4.1 Entidades y campos propuestos

**Vehículos**
| Campo | Tipo | Notas |
|---|---|---|
| patente | texto | identificador único |
| marca / modelo | texto | |
| año | número | |
| tipo | enum | auto, camioneta, camión, utilitario, etc. — a definir según tu flota real |
| área / uso asignado | texto | qué sector o persona lo usa |
| responsable | texto | quién lo tiene a cargo |
| estado | enum | activo, en taller, baja, etc. |
| km actual | número | si lo querés trackear |

**Mantenimientos**
| Campo | Tipo | Notas |
|---|---|---|
| vehículo | FK | |
| tipo | enum | preventivo / correctivo |
| fecha | fecha | |
| km al momento | número | |
| taller | texto | |
| costo | número | |
| próximo mantenimiento (fecha o km) | fecha/número | dispara alertas |
| detalle | texto libre | qué se hizo |

**VTV**
| Campo | Tipo | Notas |
|---|---|---|
| vehículo | FK | |
| fecha de trámite | fecha | |
| resultado | enum | apto / condicional / rechazado |
| vencimiento | fecha | dispara alerta |

**Documentos** *(fusión de Seguros + Permisos — ver 4.4)*
| Campo | Tipo | Notas |
|---|---|---|
| vehículo | FK | |
| categoria | enum | SEGURO / PERMISO — un vehículo puede tener uno vigente de cada |
| vencimiento | fecha | dispara alerta; junto con el archivo, es lo único que se tipea a mano |
| archivo_url | texto | URL pública del frente del documento subido (bucket `compras-documentos`) |
| tipo | texto | solo PERMISO — ej. "Certificado de Matriculación", habilitación de carga, etc. |
| organismo emisor | texto | solo PERMISO — ej. "Santa Fe Provincia" |

> Seguros y Permisos empezaron como dos módulos separados; se fusionaron en uno solo
> ("Documentación") porque Permisos casi no tenía uso (un solo registro cargado) y comparte
> exactamente la misma forma que Seguros (vehículo + vencimiento + archivo). Al fusionarlos,
> Permisos ganó el mismo tratamiento que ya tenía Seguros: se sube el archivo y solo se tipea
> el vencimiento, con la misma edición in-place (ver 4.4).

**Combustible** *(a confirmar si se incluye en esta primera etapa)*
| Campo | Tipo | Notas |
|---|---|---|
| vehículo | FK | |
| fecha | fecha | |
| litros / monto | número | |
| km | número | para calcular rendimiento |
| relacionado a: beneficio YPF Ruta | — | ya es un beneficio que administrás; ver si conviene integrarlo o dejarlo aparte |

**Solicitudes** *(no estaba en el borrador original — se sumó al construir el módulo, ver 4.4)*
| Campo | Tipo | Notas |
|---|---|---|
| solicitante / sector / email | texto | quién pide el vehículo |
| vehículo sugerido / asignado | FK | el que pide el personal vs. el que termina asignando Compras |
| fecha de uso / devolución | fecha | |
| ot / destino / observación | texto | |
| estado | enum | PENDIENTE / APROBADO / RECHAZADO |
| motivo_rechazo / aprobado_por | texto | feedback de Compras al solicitante |

> Además de crearse desde `solicitud.html` (personal, queda PENDIENTE), Compras puede crear una
> solicitud directo desde `index.html` → Solicitudes → **+ Nueva solicitud**, a nombre de otra persona
> o de uno mismo. Esa vía asigna vehículo en el mismo paso y queda APROBADA de una (no pasa por
> pendiente, porque quien la crea es quien la aprobaría de todos modos). El campo `solicitante` en
> ambos casos sale del mismo listado de personal habilitado (ver "Personal habilitado" más abajo), no
> es texto libre.
>
> **Ver el detalle de una solicitud ya resuelta** (corregido 2026-12-02, caso real del usuario: cargó
> una solicitud con destino/observaciones, quedó Aprobada, y ya no encontraba dónde ver qué había
> cargado — confundió `Flota → Movimientos`, que es solo lectura de salidas/retornos de portería, con
> `Flota → Solicitudes`). El bug real: el botón "⚖ Gestionar" (`abrirApro()` en
> `js/modules/flota-solicitudes.js`, modal `mAPRO`) solo aparecía para solicitudes `PENDIENTE` — una
> vez Aprobada/Rechazada, la fila se quedaba sin ningún botón para volver a ver destino/observaciones/
> OT, solo quedaba "🗑️" (eliminar). Ahora ese mismo botón sigue presente siempre, como **"👁 Ver"** en
> vez de "⚖ Gestionar" cuando el estado ya no es Pendiente, y abre el mismo modal en modo solo lectura
> (`#apro_gestion` — el selector de vehículo a asignar + la nota — y los botones Aprobar/Rechazar se
> ocultan; el detalle suma vehículo asignado, motivo/nota y quién la resolvió) en vez de bloquear por
> completo la posibilidad de revisarla.

**Movimientos** *(circuito de portería — no estaba en el borrador original, ver 4.4)*
| Campo | Tipo | Notas |
|---|---|---|
| vehículo | FK | |
| tipo | enum | SALIDA / RETORNO |
| fecha_hora | timestamp | |
| conductor / registrado_por | texto | |
| km | número | actualiza `vehiculos.km_actual` |
| observación | texto | las salidas excepcionales (sin autorización previa) se marcan con prefijo `[EXCEPCIÓN]` |

### 4.2 Reglas de alertas y vencimientos

- Alertas por proximidad: sugerido 30 / 15 / 7 días antes de cada vencimiento (VTV, seguro, permisos).
- A definir: ¿las alertas se muestran solo en el tablero o también se envían por mail? (Nexo RRHH ya
  tiene integrado Resend para envío de mails — se podría reutilizar ese mismo servicio acá).
- A definir: ¿quién recibe las alertas? ¿vos únicamente o también el responsable de cada vehículo?

### 4.3 Vistas / pantallas propuestas

1. **Vista general de flota** — tabla o cards con todos los vehículos y semáforo de estado
   (verde = todo al día, amarillo = por vencer, rojo = vencido).
2. **Vista por vehículo** — ficha con historial completo (mantenimientos, VTV, seguro, permisos).
3. **Calendario de vencimientos** — todos los vencimientos próximos en una sola vista.
4. **Dashboard de costos** — gasto total de flota por vehículo, por período, por tipo de gasto.

### 4.4 Modelo de datos — Supabase

**El proyecto Supabase es el mismo que usa el sistema de legajos (Nexo RRHH)** — no uno dedicado a
Compras. Para no chocar con las tablas de RRHH (`empleados`, `recibos`, etc.), **todas las tablas y
vistas de este tablero llevan el prefijo `compras_`**. El esquema completo (con vistas para resolver
"último vencimiento vigente" por vehículo) vive en [`sql/schema.sql`](sql/schema.sql), que refleja el
**estado final** (para una instalación nueva desde cero). Las migraciones incrementales que se fueron
aplicando sobre la base real (en orden) quedan en archivos numerados aparte:
[`sql/002_seguros_archivo.sql`](sql/002_seguros_archivo.sql) →
[`sql/003_documentos_unificados.sql`](sql/003_documentos_unificados.sql). Resumen del esquema actual:

- `compras_vehiculos`, `compras_mantenimientos`, `compras_vtv` — tal como se bosquejaron en esta sección.
- `compras_solicitudes` y `compras_movimientos` — se sumaron al construir el módulo (ver 4.1); vienen
  del circuito pedido → aprobación → portería que ya existía prototipado en `solicitud.html` /
  `porteria.html` / el viejo `admin.html`.
- `compras_documentos` — fusión de lo que originalmente eran dos tablas separadas, `compras_seguros` y
  `compras_permisos` (ver 4.1: Permisos casi no tenía uso y comparte exactamente la misma forma que
  Seguros). Un campo `categoria` (`SEGURO` / `PERMISO`) distingue ambos tipos dentro de la misma tabla;
  `tipo`/`organismo` solo aplican a `PERMISO`. Las tablas viejas se **renombraron** a
  `compras_seguros_old` / `compras_permisos_old` en vez de borrarse (no se pierde nada, solo dejan de
  usarse) — se pueden eliminar del todo más adelante si se confirma que no hacen falta.
- `compras_vtv` y `compras_documentos` quedan como **historial** (una fila por trámite/póliza/permiso)
  en vez de un solo campo de vencimiento en `compras_vehiculos`. Las vistas `compras_vw_vtv_actual`,
  `compras_vw_documento_actual` (por vehículo + categoría) y `compras_vw_vehiculos_vencimientos`
  resuelven el vencimiento vigente de cada vehículo para el dashboard y el semáforo, sin repetir esa
  lógica en cada módulo JS.
- Este esquema **reemplaza** al prototipo original (tablas `fm_vehiculos`, `fm_movimientos`,
  `fm_solicitudes`, `fm_mantenimientos`, todo en un solo campo `descripcion` por vehículo). Como el
  prototipo no tenía datos reales cargados, se migró directo al esquema nuevo.
- El proyecto usado (`bmueojeeexheprteavay.supabase.co`) es el que el usuario indicó como "el de legajos
  Cimomet/Comoing" — **no** es el mismo proyecto multi-tenant de Nexo RRHH (ese tiene un proyecto
  Supabase separado por empresa; ver su propio `CLAUDE.md`). Las tablas `compras_*` de este tablero
  gestionan vehículos de **ambas empresas juntos**, distinguidos por el campo `empresa`, todo en este
  único proyecto.
- **Seguros y Permisos ya no se tipean a mano** (compañía/póliza/cobertura/costo/tipo/organismo, salvo
  tipo/organismo que siguen aplicando a Permiso) — se sube el frente del documento (PDF o foto) y solo
  se indica el vencimiento; `archivo_url` guarda el link público. Los archivos nuevos van al bucket
  `compras-documentos`; los que ya se habían subido con el viejo módulo Seguros quedaron en el bucket
  `compras-seguros` y sus links siguen funcionando igual (no se migraron, no hacía falta). Al cargar un
  documento nuevo para el mismo vehículo + categoría, esa fila pasa a ser la vigente según
  `compras_vw_documento_actual` — el archivo anterior **no se borra del Storage**, simplemente deja de
  mostrarse en el tablero (decisión a propósito, para no borrar archivos automáticamente sin
  confirmación). También se puede **editar** un registro existente para corregir el vencimiento y/o
  reemplazar el archivo sin crear una fila nueva — útil cuando está por vencer y ya se tiene la
  renovación a mano.
- **La tabla del módulo Documentación muestra una fila por vehículo** (no una fila por documento):
  Seguro y Permiso vigentes van uno al lado del otro en la misma fila, con un botón "✏️ Seguro" y
  "✏️ Permiso" cada uno — si el vehículo ya tiene un documento de esa categoría lo edita, si no,
  lo crea (categoría y vehículo quedan fijos en el modal, no se elige a mano). `js/modules/flota-documentos.js`
  arma esto agrupando todas las filas de `compras_documentos` por `vehiculo_id` + `categoria` en el
  cliente (no usa la vista `compras_vw_documento_actual` para esto porque esa vista no expone el `id`
  de la fila, necesario para poder editarla).

> No tengo certeza de que este sea el mejor diseño para tu caso puntual (ej. si conviene guardar el
> vencimiento vigente directo en `compras_vehiculos` en vez de resolverlo por vista) — es un punto de
> partida razonable, revisado antes de crear las tablas reales en Supabase.

**Personal habilitado (quién puede figurar como conductor/solicitante):** se lee de las tablas de
legajos que ya viven en este mismo proyecto — `rrhh_puestos_config` (desc_puesto → tipo mensual/
quincenal) y `v_empleados_activos` (legajo, empresa, apellido_y_nombre, desc_puesto). No hay FK entre
ambas (se relacionan por el texto de `desc_puesto`), así que se cruzan en el cliente. Lista = todo el
personal **mensual** activo + los **quincenales con puesto "Camion"** (choferes). Esta lógica está
duplicada en tres lugares porque cada uno es una página distinta: `js/modules/flota-personal.js`
(usado por `index.html`), y el bloque `cargarPersonal()` dentro de `porteria.html` y `solicitud.html`.
Si el criterio de quién puede manejar cambia, hay que tocar los tres lugares.

**Alta manual temporal (`PERSONAL_MANUAL`):** cuando Compras necesita asignarle un vehículo a alguien
que todavía no está cargado en Tango/legajos (`v_empleados_activos`), se agrega a mano a un array
`PERSONAL_MANUAL` (mismo objeto `{legajo, empresa, apellido_y_nombre, desc_puesto}`, `legajo: null`) que
se mezcla con la lista real en los tres lugares de arriba. `solicitante`/`conductor` se guardan como
**texto libre** en `compras_solicitudes`/`compras_movimientos` (no hay FK a la lista de personal), así
que no hay riesgo de duplicado en los datos ya cargados cuando la persona real aparezca en Tango — el
único lugar que hay que limpiar a mano es este array, sacando la entrada para que no quede
repetida en el desplegable. Caso real: `Leones, Juan Manuel` (Cimomet, puesto "Comercial"), agregado
2026-08-19 mientras se tramitaba su alta en Tango — sacar de los tres archivos una vez que aparezca en
`v_empleados_activos`.

---

## 5. Módulo: Órdenes de Compra `[DETALLADO]`

Sin relación con Flota — es su propio módulo, independiente (nav propio, tabla propia). Nació de una
necesidad puntual: tener un indicador de compras (total comprado / recibido / pendiente) sin tener que
cargar nada a mano, aprovechando que el dato ya existe en Tango Gestión.

### 5.1 De dónde viene el dato

Se alimenta del **export de OC de Tango Gestión** (botón de exportar a Excel desde el propio Tango).
Columnas del archivo (nombres tal cual los pone Tango): `FECHA`, `N_ORDEN_C`, `COMPRADOR`, `N_COMPRAD`,
`COD_PROV`, `NOM_PROV`, `COD_ARTICU`, `DESC_ART`, `DEPÓSITO`, `CANT_PED`, `CANT_REC`, `CANT_PEN`,
`PRECIO_UNI`, `IMPORTE`. Cada fila es una **línea** de una orden de compra — una OC puede tener varias
líneas/artículos (se identificó esto con los 3 archivos de ejemplo que pasó el usuario: `Julio OC.xlsx`,
`Agosto OC.xlsx` y `Julio Agosto OC.xlsx`, este último la unión exacta de los otros dos).

- No hay una columna de "línea" estable — el mismo artículo puede aparecer más de una vez dentro de la
  misma orden (ej. dos entregas distintas). Por eso NO se usa `(orden, artículo)` como clave única.
- `IMPORTE` y `CANT_PEN` vienen ya calculados por Tango (con algún redondeo interno) — no se recalculan,
  se guardan tal cual figuran en el archivo.
- El campo `DEPÓSITO` (valores vistos: `90`, `01`) es la referencia a **pañol / despacho** que el
  usuario quiere parametrizar más adelante — hoy se guarda tal cual pero no se usa todavía en la UI.

### 5.2 Cómo se carga (clave del diseño)

No hay backend: el `.xlsx` se parsea **en el navegador** con [SheetJS](https://sheetjs.com/) (CDN, ver
`index.html`) y se sube directo a Supabase desde el cliente (`js/modules/oc.js`).

Al subir un archivo:
1. Se parsea y se detectan las órdenes de compra (`N_ORDEN_C`) presentes en ese archivo.
2. Se calcula el **rango de fechas** que cubre el archivo (mínima y máxima `FECHA` entre sus líneas) y
   se consulta qué OC ya cargadas tienen fecha dentro de ese rango pero **no** están entre las órdenes
   del archivo nuevo — son "desaparecidas": probablemente anuladas/reemplazadas en Tango (ver más abajo).
3. El `confirm()` antes de cargar muestra el resumen de siempre ("se leyeron X líneas de Y órdenes...")
   y, si hay desaparecidas, una lista explícita de cuáles son (orden, proveedor, importe) avisando que
   se van a **eliminar** — para que el usuario las revise antes de aceptar, no es un borrado silencioso.
4. Al confirmar, se **borran** las líneas existentes en ese rango de fechas (`delete().gte('fecha',
   fechaMin).lte('fecha', fechaMax)`) y se insertan todas las líneas del archivo nuevo. El resto del
   historial (fuera del rango de fechas de este archivo) no se toca. El borrado es por **rango de
   fechas**, no por lista de números de OC (`delete().in('orden_compra', [...])`) — con un archivo
   histórico grande (con un usuario real: +5000 filas) la lista de órdenes distintas puede ser enorme y
   ese filtro genera una URL demasiado larga, que Supabase rechaza con 400 Bad Request. Borrar por fecha
   da exactamente el mismo resultado (el set a borrar es "todo lo que había en ese rango") pero con una
   URL que no crece con la cantidad de datos.

Esto permite las dos formas de trabajar que describió el usuario sin ningún caso especial:
- Un archivo por mes (`Julio OC.xlsx`, `Agosto OC.xlsx`) — subir el de agosto nunca toca julio, porque
  sus fechas no se superponen.
- Un archivo acumulado de varios meses re-subido periódicamente (`OC.xlsx`, el que efectivamente usa el
  usuario — cubre 01/07 al 14/08 en 221 filas) para refrescar cantidades recibidas/pendientes: cada vez
  que se sube, las órdenes que ya se recibieron quedan con `pendiente = 0` y se van "cerrando" solas, y
  las que se anularon en Tango (dejaron de aparecer en el export) se detectan y eliminan solas también.

**Por qué hace falta el paso 2 (detección de "desaparecidas"):** el reemplazo es por orden *presente en
el archivo*, así que antes de esto una orden anulada en Tango (se emitió mal, se anuló, se generó una
OC nueva) que dejaba de aparecer en los archivos siguientes nunca se borraba sola — no había nada en el
archivo nuevo que la reemplazara, quedaba pisada para siempre con sus cantidades viejas (caso real:
la OC `0000100008734` de ALAMO INDUSTRIAL SRL, $306,6M, mal cargada y anulada en Tango — comparando
`Julio Agosto OC.xlsx` contra `OC.xlsx` se confirmó que es la única orden que desapareció entre ambos
archivos). Comparar por **rango de fechas** (no asumir "todo lo que no está en el archivo se borra") es
lo que hace seguro este chequeo incluso subiendo archivos parciales: una orden de julio no figura en el
archivo de agosto porque no le corresponde estar, no porque se haya anulado — al estar fuera del rango
de fechas de ese archivo, no se toca.

Además del chequeo automático, cada fila de OC tiene un botón 🗑️ **"Eliminar esta OC del tablero"** (en
Abiertas/Completadas/Todas, `eliminarOrden()` en `js/modules/oc.js`) para borrar una orden a mano en
cualquier otro caso (cargada por error, duplicada, etc.) — no toca Tango, solo el indicador.

### 5.3 Qué muestra el tablero

Igual que Flota, el módulo es un **grupo de nav colapsable** ("🧾 Órdenes de Compra ▾") con un
Dashboard inicial (con gráficos) y sub-vistas de solo lectura, en vez de una sola pantalla:

- **Dashboard** (`oc-dash`) — panorama general con un único filtro de **año** (`ocd_f_anio` — se agregó
  cuando el historial pasó a cubrir varios años y mezclar todo dejaba de ser útil; por defecto trae el
  **año vigente** si hay datos de ese año, no "Todos los años" — `poblarFiltroAnio()` en `js/modules/oc.js`
  usa `new Date().getFullYear()` la primera vez que se puebla el select; si el usuario elige otro año a
  mano, `sel.dataset.tocado` marca esa elección para que no se pise sola al navegar a otra sección y
  volver — solo se resetea al año vigente con una recarga completa de la página): los 8 KPIs de siempre
  (total comprado, recibido, pendiente, % completado, cantidad de OC
  pendientes/parciales/completadas) + 4 gráficos (Chart.js, cargado por CDN en `index.html` junto a
  SheetJS) + 2 accesos rápidos ("Ver abiertas (N)", "Ver completadas (N)", con el conteo del año elegido)
  más un acceso a "Ver todas / cargar archivo". Al elegir un año, los 8 KPIs y los 4 gráficos se
  recalculan sobre las líneas de ese año únicamente — `renderDashboard()` filtra `LINEAS` por
  `fecha.slice(0,4)` antes de agrupar y se lo pasa tanto a `renderKPIs` como a `renderGraficosDashboard`.
  Los gráficos:
  1. **Evolución mensual comprado vs. recibido** (barras por mes) — para ver tendencia y si el área se
     está atrasando en recibir lo comprado.
  2. **Distribución de OC por estado** (dona) — pendientes/parciales/completadas de un vistazo.
  3. **Top proveedores por importe pendiente** (barras horizontales) — a quién hay que reclamarle/
     hacerle seguimiento primero.
  4. **Top compradores por volumen comprado** (barras horizontales) — quién del equipo genera más
     monto en OC.
  Se recalculan en cada `render()` (se destruye la instancia anterior de Chart.js antes de crear la
  nueva, si no los canvas quedan pisados). Los datos de "top proveedores/compradores" salen de sumar,
  por cada orden ya agrupada, `pendiente`/`importe` según corresponda — no hacen falta queries nuevas.
- **Abiertas** (`oc-abiertas`) — Pendientes y Parciales **juntas** en una sola vista (se probó
  separarlas en dos sub-vistas y no convenció al usuario: "no me convence... eso debe estar junto" —
  una orden con algo por recibir es "abierta", no importa si ya llegó una parte o nada). Filtros de
  proveedor/comprador/mes + resumen chico (cantidad de pendientes, parciales, saldos a revisar e importe
  total) + la tabla agrupada de siempre. La distinción entre los estados se sigue viendo en el badge de
  cada fila. Botón **"📥 Exportar pendientes (.xlsx)"** (`exportarPendientesAbiertas()` en
  `js/modules/oc.js`, pedido explícito del usuario, 2026-10-27: poder reclamarle a un proveedor por mail
  lo que todavía no entregó sin armar la lista a mano) — baja, respetando los mismos filtros de
  proveedor/comprador/mes que se estén viendo, una fila por **línea** (no por OC, a diferencia de la
  tabla en pantalla) con Proveedor/N° OC/Fecha OC/Código/Descripción/Unidad/Cant. pedida/recibida/
  pendiente/Importe pendiente, ordenada por proveedor → OC → descripción. Solo incluye líneas con saldo
  pendiente real (`cant_pendiente > 0`) — una línea "⚠️ Cerrada sin recibir" (ver más abajo) ya tiene
  `cant_pendiente = 0`, no hay nada que reclamarle ahí.
- **Completadas** (`oc-comp`) — misma tabla agrupada, pre-filtrada a estado COMPLETADA (no hay
  selector de estado acá, es implícito por la sección); filtros propios de proveedor/comprador/mes y
  un resumen chico (cantidad de OC + importe total).
- **Todas** (`oc-todas`) — la vista completa sin recortar por estado: los 4 filtros (proveedor,
  comprador, mes, estado) + el checkbox "Ocultar completadas" + los 8 KPIs + la tabla. Acá vive el
  botón **"Cargar archivo (.xlsx)"** — es el único lugar de todo el módulo donde se sube el Excel de
  Tango, justamente porque es la vista de "administrar todo", no una de las sub-vistas de solo lectura.
- La tabla es la misma en las 3 sub-vistas con tabla (Dashboard no tiene tabla): agrupada por **orden
  de compra** (no por línea), con la fila resumen desplegable mostrando el detalle de artículos
  (cantidad pedida/recibida/pendiente, precio unitario e importe por línea).
- **Buscador de artículo** (pedido explícito del usuario, 2026-12-22: "a qué orden de compra corresponde
  o a qué orden de compra se compró ese artículo" — antes había que revisarlo a mano, línea por línea, o
  consultarlo directo en Supabase): un input de texto en las 3 sub-vistas con tabla (`oc_f_articulo` en
  Todas, `oca_f_articulo` en Abiertas, `occ_f_articulo` en Completadas) filtra por código **o**
  descripción (acento/case-insensitive vía `norm()`, incluida la descripción completa con
  `desc_adicional`, ver 5.4) — `filtrarPorArticulo()` en `js/modules/oc.js`, compartida por las tres.
  Filtra las **líneas** antes de agrupar por OC (igual criterio que proveedor/comprador/mes): solo
  quedan visibles las órdenes que tengan al menos una línea con ese artículo, y los KPIs/gráficos se
  recalculan sobre ese subconjunto. Se aplica en vivo al tipear (evento `input`, mismo criterio que el
  resto de los buscadores de texto del tablero — Pendientes de Cotizaciones, Por OT de Materiales OT) en
  vez de esperar a perder el foco. "📥 Exportar pendientes (.xlsx)" de Abiertas también lo respeta, igual
  que ya respeta proveedor/comprador/mes.
- Estado de una OC — **PENDIENTE** (nada recibido todavía), **PARCIAL** (llegó parte),
  **REVISAR_CIERRE** (solo queda un residuo mínimo) o **COMPLETADA** (no queda saldo pendiente) — se
  calcula por cantidades, no por dinero (ver `estadoOC()` en `js/modules/oc.js`).
- **Prioridad del cierre** (2026-10-07): `cant_pendiente = 0` en todas las líneas clasifica la OC como
  COMPLETADA/CERRADA aunque `cant_recibida` también sea cero. Tango permite cerrar líneas y órdenes sin
  recibirlas; antes el chequeo de "nada recibido" se evaluaba primero y esas OC quedaban falsamente en
  Abiertas. En el detalle sus líneas conservan el aviso rojo "Cerrada sin recibir" para distinguirlas
  de una recepción completa. Notas de Pedido replica el mismo orden de evaluación.
- **Saldo pendiente sin tolerancia** (2026-10-07): para coincidir con Capataz, cualquier
  `cant_pendiente > 0` mantiene la línea y la OC abiertas, incluso remanentes de `0,0001`. Antes se
  ignoraban saldos de hasta `0,01`, lo que ocultaba como completadas OC que Capataz todavía permitía
  recibir. El mismo criterio se replica en la selección de OC de Notas de Pedido.
- **Revisar cierre** (2026-10-07): una línea se considera saldo residual cuando
  `0 < cant_pendiente <= 0,01` y además `abs(cant_pedida - cant_recibida) <= 0,01`. Si una OC solo tiene
  pendientes de ese tipo, permanece en Abiertas pero aparece en violeta como **REVISAR_CIERRE**, para
  advertir que Tango conserva una diferencia decimal mínima y que conviene cerrarla manualmente. Los
  valores menores a `0,01` se muestran con 4 a 6 decimales para que el saldo no se redondee visualmente
  a cero. Si existe cualquier saldo mayor o una diferencia real, la OC continúa como PARCIAL/PENDIENTE.
- **Estado de una línea, dentro del detalle desplegable** (`estadoLinea()`): no es un simple
  Pendiente/Recibido según `cant_pendiente`. Caso real del usuario (2026-09-16): a veces Tango cierra
  una línea sola con `cant_pendiente = 0` **sin que haya llegado nada** (o solo una parte) — típicamente
  porque ese artículo se terminó comprando a otro proveedor por fuera de esta OC, sin pasar por una OC
  formal para eso. Antes eso se mostraba igual que "Recibido" (verde), como si hubiera llegado. Ahora
  una línea con `cant_pendiente = 0` pero `cant_recibida < cant_pedida` se marca aparte como
  **"⚠️ Cerrada sin recibir"** (rojo, `.badge.vencido` — distinto del amarillo "Pendiente" porque ya no
  está abierta, y distinto del verde "Recibido" porque no llegó lo pedido), con un tooltip explicando el
  motivo probable. Es solo de presentación en el detalle de línea — no cambia el estado
  Pendiente/Parcial/Revisar cierre/Completada de la OC completa (`estadoOC()`), que sigue siendo por cantidades a nivel
  de toda la orden.
- `js/modules/oc.js` es un único módulo que expone `render(secId)`: internamente decide qué sub-vista
  pintar según el `secId` recibido (todas comparten las mismas funciones internas de parseo, agrupado
  y cálculo de estado — no hay lógica duplicada entre sub-vistas, solo IDs de DOM distintos por
  prefijo: `ocd_`, `oca_`, `occ_`, `oc_`).
- **Idea pendiente del usuario, no implementada todavía:** más adelante le gustaría poder clasificar
  proveedores por categoría (ej. materia prima, pintura, insumos) y adaptar el indicador del Dashboard
  según esa categoría — requeriría una tabla nueva (`compras_proveedores` o similar, con categoría) y
  cruzarla por `proveedor_cod`/`proveedor_nombre`. Ver también sección 7 (Proveedores), que termina
  implementando exactamente esta idea.

### 5.4 Modelo de datos

Tabla `compras_oc_lineas` (ver [`sql/004_ordenes_compra.sql`](sql/004_ordenes_compra.sql) para la
migración y `sql/schema.sql` para el estado final). Sin RLS, mismo criterio que el resto de `compras_*`.

**Unidad de medida en el detalle de línea** (pedido del usuario, 2026-09-15): el export de OC de Tango
**no trae ninguna columna de unidad** (ver 5.1 — CANT_PED/CANT_REC/CANT_PEN son números pelados, sin
decir si son kg, mts, uni...), así que Pedida/Recibida/Pendiente se mostraban sin ninguna referencia de
qué se estaba contando. `render()` en `js/modules/oc.js` ahora cruza cada línea por `articulo_cod`
contra `compras_stock_saldos.unidad_medida` (el export de Capataz sí trae `UNIDAD_MED`, ver sección 6.1)
para completar la unidad en pantalla — mismo criterio de "cruzar por código de artículo entre módulos"
que ya usa Proveedores (sección 7.1) para derivar grupos desde OC. Es solo para mostrar, no se guarda en
`compras_oc_lineas`; un artículo que nunca se cargó en Stock (o no tiene ninguna fila con
`unidad_medida`) queda sin unidad, no se inventa ninguna.

**Descripción cortada a mitad de palabra** (2026-10-13): Tango corta `DESC_ART` a un largo fijo — caso
real del usuario: "PINT POLIURETANO RAL 5017 (AZU" sin "L YPF)" al final. Primer intento (revertido):
suponer que el resto vivía en una segunda columna del mismo export de OC — **descartado al revisar el
archivo real** (`OC.xlsx`, inspeccionado con Python): esa columna no existe, el texto cortado es
sencillamente todo lo que Tango exporta para ese artículo en este informe. El texto completo sí vive en
Capataz: `compras_stock_saldos.desc_adicional` y `compras_materot_items.desc_adicional` (mismo artículo,
mismo `DESC_ART`/`descripcion` cortado a los mismos 30 caracteres, pero con el resto en una columna
propia — ver secciones 6.1 y 13.1) — **confirmado con datos reales**, `PINALIPO5017` trae
`desc_adicional = "L YPF)"` en ambas tablas. Mismo criterio de "cruzar por código de artículo entre
módulos" que ya usa la unidad de medida (párrafo anterior) y Proveedores (sección 7.1): `render()` arma
`DESC_ADIC` (Map `cod_articulo → desc_adicional`, Materiales OT primero y Stock encima sin un criterio
real para preferir uno — las dos fuentes son de Capataz y deberían traer el mismo texto) y
`descripcionCompleta()` la concatena sobre `articulo_desc` **sin separador** al armar el detalle de cada
línea (Tango corta a mitad de palabra: un espacio dejaría "AZU L YPF)" en vez de "AZUL YPF)"). Es solo
para mostrar — no se guarda en `compras_oc_lineas`, y un artículo que no aparece en ninguna de las dos
tablas de Capataz queda con la descripción cortada tal cual, no se inventa nada.

**Equivalente en KGS en el detalle** (2026-10-07): Pedida/Recibida/Pendiente conservan la unidad nativa
de la OC y muestran al lado `≈ X KGS` cuando el código de artículo tiene conversión comprobable. El
factor kg/unidad se obtiene agrupando los pares cantidad/kg que Capataz ya exporta en
`compras_materot_items` para todas sus etapas (`cant_cotiz/kg_cotiz`, `cant_plan/kg_plan`, etc.); no se
deduce desde el texto de la descripción ni se inventa para artículos sin cobertura. Si la unidad ya es
KGS, no se repite el equivalente.

> Pendiente de decidir con el usuario: si conviene sumar la columna `deposito` (pañol/despacho) como
> filtro real en la UI, y si en algún momento se quiere que el % de "recibido" pese por importe en vez
> de por unidades×precio (hoy son equivalentes matemáticamente, pero si el precio cambiara entre líneas
> de una misma orden dejarían de serlo).

### 5.5 Archivos Excel de ejemplo — no van al repo

Los 3 archivos que pasó el usuario (`Excels/Julio OC.xlsx`, `Excels/Agosto OC.xlsx`,
`Excels/Julio Agosto OC.xlsx`) tienen datos reales de compras (proveedores, precios, montos) y el repo
de este tablero es **público** en GitHub — por eso `Excels/` está en `.gitignore`, no se sube. Quedan
solo en la máquina local para poder probar el parseo.

### 5.6 Posible origen en Cotizaciones

Pedido explícito del usuario (2026-10-26): "agregar en las OC para matchear las OC con las Solicitudes
de compra en el caso que se haya cotizado por acá". Aclaró el mecanismo exacto al preguntarle cómo
imaginaba el vínculo: "cuando cotizo tengo un número de solicitud, luego descargo el Excel y hago la OC
— una vez tengo la OC, nace de esa cotización, por lo que esto debería matchear la cotización confirmada
con la OC que se le parezca por fecha y precio" — no es un vínculo manual tipo "elegí de una lista" (como
sí es Notas de Pedido ↔ OC, ver 8.2), es una coincidencia automática que el sistema tiene que encontrar
solo. Ajustado el mismo día: el primer diseño mostraba el nombre de la solicitud como un botón que
navegaba a su ficha en Cotizaciones — el usuario aclaró que eso no le interesa ("a mi no me interesa
ingresar a la cotizacion me interesa que me diga el numero de solicitud que tiene el articulo de la OC
nada mas"), así que se simplificó a solo texto informativo con el **N° de solicitud (Capataz)**, sin
click ni navegación.

**Sin tabla propia ni vínculo que se guarde** (`js/modules/oc.js`, `construirIndiceCotizaciones()`/
`calcularMatchesPorLinea()`) — se cruza en vivo cada vez que se abre el módulo, por **artículo +
proveedor** (mismo `cod_tango` que ya usa Proveedores, ver 7.1) contra los ítems ya **confirmados** de
Cotizaciones (`confirmado = true`, su ganador y precio real) que además tengan **N° de solicitud**
(`nro_solicitud`, el de Capataz — ver 9.1) — un ítem agregado a mano en Cotizaciones (sin `nro_solicitud`,
ver 9.2 "+ Agregar ítem para cotizar") no tiene ningún número que mostrar, así que directamente no entra
al índice de matching. Por qué no se persiste un vínculo: `compras_oc_lineas` se **reemplaza entera**
para las órdenes del rango de fechas de cada archivo que se vuelve a subir (ver 5.2) — cualquier vínculo
guardado contra esas filas se perdería solo en la próxima carga. Cruzar en vivo por clave de negocio
(artículo/proveedor) evita ese problema de raíz: no depende de ninguna fila que pueda desaparecer.

**Cómo se decide "se parece"**: para cada línea de OC, se buscan ítems confirmados con el mismo artículo
y el mismo proveedor (vía `cod_tango`), y entre esos candidatos se elige el más parecido en precio —
ambos convertidos a USD con el dólar oficial de su propia fecha real (mismo mecanismo que 9.6/13.12,
`obtenerDolarEnFecha()`), para poder comparar un precio en pesos (Tango, siempre ARS) contra uno
cotizado en dólares sin que la diferencia de moneda lo tape. Se descartan candidatos fuera de una
ventana de fechas causal (la cotización se confirma un poco antes o el mismo día que nace la OC real en
Tango — nunca mucho después: tolerancia de -10 a +120 días) y los que difieren en más de 50% en precio —
mejor no sugerir nada que sugerir un origen poco creíble. **Verificado con un caso real antes de darlo
por bueno**: la OC `0000100008872` (ORTIZ FISCHER SA, `GRILLEREC18tn`, 19/10/2026, $174.615,33) matcheó
exactamente contra una cotización confirmada el mismo día a U$S 115,41 — convertida con el dólar oficial
de esa fecha ($1.535 venta) da U$S 113,75, una diferencia de apenas ~1,4%.

**Dónde se ve**: si **todas** las líneas de una OC con match apuntan al **mismo** N° de solicitud (y esa
cobertura no es anecdótica — al menos la mitad de las líneas), se muestra un único aviso a nivel de la
OC completa, junto al número de orden: **"📋 N° Sol. (Capataz): {número}"** (sin los ceros a la
izquierda, `formatNroSolicitud()` en `oc.js` — mismo criterio que `formatOTExport()` en
`cotizaciones.js`, duplicada a propósito entre módulos), con el % de diferencia de precio y la fecha de
confirmación en el tooltip. Si las líneas matchean contra solicitudes distintas (o solo algunas), el
mismo aviso aparece **por línea**, en el detalle desplegable, al lado del badge de estado de esa línea —
para no inventar un origen único para toda la OC cuando en realidad vino de cotizaciones separadas. Es
solo texto informativo — **no navega a Cotizaciones**, pedido explícito del usuario (ver más arriba).

**Alcance de esta primera versión** (preguntado explícitamente antes de construir): el vínculo **solo se
muestra del lado de Órdenes de Compra** — no hay ningún aviso recíproco en la ficha de la solicitud de
Cotizaciones ("esto terminó en la OC X"). Se puede sumar más adelante si hace falta, pero no se pidió
para esta vuelta.

**"📈 Buscar proveedor" en una línea pendiente** (pedido explícito del usuario, 2026-11-26): caso real —
le llegó parte de una OC de ACEROS COCO S.A. pero un artículo puntual (un ángulo) nunca se lo trajeron, y
quiere salir a comprarlo aparte sin perder la referencia de quién más lo había cotizado. Distinto del
"📋 N° Sol." de más arriba (que es solo texto, sin navegación, por pedido explícito del usuario en su
momento): acá sí navega, a propósito, porque el caso de uso es "necesito actuar ya" (salir a comprar),
no solo "tener contexto". Cada línea del detalle con saldo real (`cant_pendiente > 0` — PENDIENTE o
REVISAR_CIERRE, ver `estadoLinea()`) suma un botón que lleva directo a **Cotizaciones → 📈 Historial de
precios** (sección 9.6) con ese artículo ya cargado — mismas cotizaciones/proveedores que ya se usan para
decidir a quién comprarle, sin tener que buscar el código a mano.

Sin import cruzado entre módulos (mismo criterio de independencia de siempre, ver sección 11 — "ningún
módulo importa funciones de `js/modules/dolar.js`", generalizado acá): `irAHistorialDeArticulo()`/
`consumirDeepLinkPendiente()` en `js/utils.js` son un buzón genérico — Órdenes de Compra deja el artículo
ahí y dispara el click del nav (mismo mecanismo que ya usa `irAHistorialArticulo()` dentro de
Cotizaciones para sus propias navegaciones cruzadas internas, ver 9.6); `render('cot-historial')` en
`cotizaciones.js` lo consume (y lo descarta) apenas entra a esa sección, sin que ningún módulo necesite
conocer funciones internas del otro.

**Comparar precio por KG cuando Tango factura en otra unidad** (corregido 2026-10-27, pedido del usuario
tras ver que el aviso aparecía en muy pocas OC): Tango factura perfiles/chapas en su unidad nativa
(MTS/MT2 — `UNIDADES`, ver 5.4) pero Cotizaciones los cotiza por **KG** (ver 9.1), así que comparar
`precio_unitario` tal cual comparaba "$/metro" contra "$/kg" — una diferencia de precio enorme y falsa
que el filtro de 50% descartaba siempre, aunque el precio real fuera casi idéntico. **Caso real
verificado**: la OC `0000100008867` (JUAN NAVARRO S.A., `PERUPN300`, 15/10/2026) a $87.964,81/metro no
matcheaba contra una cotización confirmada el mismo día al mismo proveedor a $1.900,04/kg — con el
factor kg/metro real de ese artículo (46,296 kg/m, aprendido de `compras_materot_items`, igual fuente que
ya usa `KG_POR_UNIDAD` en 5.4) el precio de la OC pasa a ≈$1.903,6/kg, a menos de 0,2% del precio
cotizado. Ahora `calcularMatchesPorLinea()` compara en la **misma unidad**: si la unidad de la OC
coincide con la del candidato (`umc` de Cotizaciones) se compara directo como siempre; si el candidato
está en KGS y la OC en otra unidad con factor conocido, se pasa el precio de la OC a $/kg antes de
comparar. Sin esa conversión posible (unidades distintas sin factor aprendido), no se compara a ciegas —
mismo criterio de "mejor no decir nada" que el resto del feature.

### 5.7 Evaluación de Proveedores (ver sección 16)

Cada fila de la tabla (en Abiertas/Completadas/Todas) suma un botón **"⚠️ Evaluar esta OC"** para marcar
un problema real (Rechazado / Aprobado con desvío) de cara a PG-7.03 — detalle completo, incluido el
criterio de "solo se marca lo que salió mal", en la sección 16. Además, si la OC tiene alguna línea
"⚠️ Cerrada sin recibir" (ver 5.3) y todavía no se evaluó a mano, la fila suma un badge con ese mismo
aviso — cuenta solo, sin cargar nada, como un "desvío básico" (más leve que una evaluación manual) en el
cálculo de cumplimiento de ese proveedor, ver 16.2.

---

## 6. Módulo: Stock `[DETALLADO]`

Sin relación con Flota ni con Órdenes de Compra — es su propio módulo. Nació de la necesidad de saber
qué insumos hay que reponer, sin tener que revisar Capataz a mano artículo por artículo.

### 6.1 De dónde viene el dato

Se alimenta del **export de saldos de Capataz** (botón de exportar desde el propio Capataz). Columnas
del archivo (nombres tal cual los pone Capataz): `id_xpress_sql`, `cod_articu`, `descripcio`,
`desc_adic`, `estad_ela`, `estad_vta`, `n_partida`, `n_despacho`, `saldo`, `unidad_med`, `cod_deposi`,
`nombre_suc`, `fecha`, `fecha_vto`, `coef_rendi`. A diferencia de Órdenes de Compra, cada fila acá es
un **lote/partida**, no un artículo — el mismo `cod_articu` puede tener varias filas en el mismo
depósito si hay más de un lote con saldo (identificado con el archivo real `Stock.xlsx` que pasó el
usuario: 5983 filas, 3188 artículos únicos — o sea, en promedio casi el doble de filas que artículos).
Para el stock total de un artículo hay que **sumar `saldo`** entre todas sus filas.

- El archivo trae **16 depósitos** (`cod_deposi`): `01` PRINCIPAL, `90` PAÑOL, `11` MANTENIMIENTO, `22`/
  `24`/`25` CONTENEDOR 3/5/6, `26` CALIDAD, `30` MONTAJE, `03` PINTURAS, `YP` YPF FILTRO, `ZZ` Depósito
  Capataz, y varios con muy poco uso (COMEDOR, FABRICACION, CONTENEDOR 1/2). El usuario aclaró que solo
  **Principal + Pañol** importan para decidir qué comprar — el resto incluye cosas como un contenedor
  armado para una obra específica (insumos de obra, microondas, etc.) que "no mueven la aguja". Primera
  versión: se importaban los 16 igual (no perder información) y el cálculo usaba por defecto solo
  Principal+Pañol. El usuario pidió simplificar más: **"tengamos en cuenta solo estos, los otros
  retiralos"** — ahora el parseo (`parseWorkbookStock()` en `js/modules/stock.js`) descarta directamente
  cualquier fila que no sea de depósito `01` o `90`, **no llegan a guardarse** en `compras_stock_saldos`.
  El `confirm()` antes de cargar avisa cuántas filas de otros depósitos se ignoraron. Se hizo una limpieza
  única de lo que ya había cargado de otros depósitos (1850 filas de un total de 5983, quedaron 4133).
- `estad_ela` trae dos valores (`LIB` / `LIR`) sin que quede claro que uno invalide el saldo — no se
  filtra por este campo, se suma todo tal cual figura.

### 6.2 Cómo se carga

Igual que Órdenes de Compra: el `.xlsx` se parsea **en el navegador** con SheetJS y se sube directo a
Supabase desde el cliente (`js/modules/stock.js`). La diferencia clave es que acá **no hay reemplazo
parcial** — el archivo de Capataz ya es una **foto completa** del stock a esa fecha (no un incremental
como el de Tango), así que cada carga borra toda la tabla `compras_stock_saldos` y la vuelve a llenar
con el archivo nuevo entero. Antes de hacerlo se muestra un `confirm()` con el resumen (filas, artículos,
depósitos) para que no sea una carga a ciegas. La idea es repetir esta carga cada tanto para mantener el
indicador al día.

### 6.3 Qué muestra el tablero

Mismo patrón de nav colapsable que Flota y Órdenes de Compra ("📦 Stock ▾") con Dashboard + sub-vistas:

- **Dashboard** (`stock-dash`) — 4 KPIs (artículos con stock, depósitos cargados, artículos en
  seguimiento, artículos bajo el mínimo) calculados con el alcance por defecto (Principal + Pañol) +
  accesos rápidos a las otras 3 sub-vistas.
- **A comprar** (`stock-comprar`) — de los artículos en seguimiento, solo los que están **por debajo**
  del mínimo configurado. Es el indicador de compra que pidió el usuario. Tiene un botón **"📥 Exportar
  (.xlsx)"** (`exportarAComprar()` en `js/modules/stock.js`, usa SheetJS igual que la carga) que baja
  exactamente lo que se está viendo (mismo filtro de depósito elegido) a un Excel con código, descripción,
  stock actual, mínimo y una columna calculada "A comprar (aprox.)" = mínimo − stock actual — para llevar
  la lista a un proveedor o al circuito de compras sin transcribirla a mano.
- **Seguimiento** (`stock-segui`) — todos los artículos marcados, estén o no bajo el mínimo, con acciones
  para editar el mínimo (✏️) o sacarlos de la lista (🗑️, no borra el stock, solo el seguimiento).
- **Todo el stock** (`stock-todo`) — listado completo agrupado por artículo (sumando saldo entre lotes),
  con búsqueda por código/descripción y filtro de depósito. Expandible por fila (mismo patrón que
  Órdenes de Compra) para ver el desglose de saldo por depósito de ese artículo. Acá vive el botón
  **"⭐ Agregar/✏️ Editar"** que abre el modal de seguimiento, y el botón **"Cargar archivo (.xlsx)"**.
- **Filtro de depósito** (presente en las 3 sub-vistas con tabla, `sto_f_dep`/`stoc_f_dep`/`stos_f_dep`):
  solo 3 opciones fijas (no se poblán dinámicamente, ya no hace falta) — `""` = Principal + Pañol
  combinados, `"01"` = solo Principal, `"90"` = solo Pañol. Filtra de verdad la lista, no solo el total:
  si elegís Pañol, solo aparecen artículos que tienen algo en Pañol, con el saldo de Pañol únicamente
  (`agruparPorArticulo(depFiltro)` en `js/modules/stock.js` filtra las filas de `compras_stock_saldos`
  *antes* de agrupar, no después).
- Un mínimo es **por artículo**, no por artículo+depósito (decisión tomada con el usuario: más simple de
  cargar/leer, se compara contra la suma del saldo en el alcance de depósito elegido).

### 6.4 Modelo de datos

Dos tablas (ver [`sql/005_stock.sql`](sql/005_stock.sql) para la migración y `sql/schema.sql` para el
estado final), sin RLS (mismo criterio que el resto de `compras_*`):

- `compras_stock_saldos` — se reemplaza entera en cada carga (ver 6.2). Una fila por lote/partida.
- `compras_stock_minimos` — la lista curada a mano por el usuario. `cod_articulo` es `unique` (un mínimo
  por artículo); se hace `upsert` desde el modal de seguimiento. Si un artículo en seguimiento deja de
  aparecer en el último archivo cargado (¿discontinuado? ¿typo en el código?), la UI lo marca como
  "no está en el último archivo" y lo trata como saldo 0 (bajo mínimo) en vez de ocultarlo.

### 6.5 Archivos Excel de ejemplo — no van al repo

El archivo que pasó el usuario (`Excels/Stock.xlsx`) tiene datos reales de stock/depósitos y el repo de
este tablero es **público** en GitHub — por eso, igual que los de Órdenes de Compra, `Excels/` está en
`.gitignore` y no se sube. Queda solo en la máquina local para poder probar el parseo.

---

## 7. Módulo: Proveedores `[DETALLADO]`

> **Reestructuración 2026-10-07 (vigente):** el módulo dejó de usar la compra histórica como autoridad
> para decidir la agenda. La necesidad real es responder "necesito cotizar Aceros, ¿a quién puedo
> invitar?". La pertenencia proveedor→grupo ahora se guarda explícitamente y admite varios grupos por
> proveedor en `compras_proveedores_grupos` (migración
> [`sql/024_proveedores_agenda_por_grupos.sql`](sql/024_proveedores_agenda_por_grupos.sql)). Las OC se
> conservan como contexto —total, cantidad y última compra— pero no agregan proveedores silenciosamente
> a grupos nuevos. `compras_articulos_grupo` también se conserva porque Cotizaciones lo usa para filtrar
> ítems por rubro; ya no gobierna la agenda. Los párrafos históricos de esta sección explican la versión
> anterior y deben leerse con esta decisión por encima.

### 7.0 Flujo vigente

- **Grupos** (`prov-grupos`, entrada predeterminada): lista lateral de rubros con cantidad de proveedores.
  Al elegir uno muestra sus proveedores, contacto principal, estado dentro del grupo (Preferido, Activo,
  Alternativo o Suspendido), última compra y monto histórico. Se puede crear/eliminar un grupo, agregar
  un proveedor, quitarlo del grupo o editar su ficha. Eliminar un grupo no elimina proveedores. Al crear
  un grupo se usa un modal propio (no `prompt()`), con ejemplos rápidos, validación de duplicados y una
  explicación del paso siguiente. Al confirmar se abre inmediatamente el selector de proveedores; el
  mismo cuadro se abre con "+ Agregar
  proveedor". La lista mezcla fichas existentes y proveedores detectados en OC. Elegir uno detectado
  crea su ficha automáticamente con el código/nombre exactos de Tango y lo asigna al grupo: no se pide
  escribir o inventar el nombre.
- **Directorio** (`prov-directorio`): ficha única de todos los proveedores, con búsqueda, filtro por grupo,
  contactos, notas, múltiples grupos e historial resumido de OC. Los detectados en OC sin ficha propia
  siguen apareciendo y se pueden incorporar desde Tango. También admite importar el padrón de proveedores
  por Excel (`COD_PROV` + `NOM_PROV`, con equivalentes comunes de encabezado) para incorporar proveedores
  que todavía nunca aparecieron en una OC; se omiten códigos ya existentes y duplicados del archivo.
- **Tango API como maestro de proveedores** (2026-10-07): no se llama desde el navegador (la prueba real
  confirmó que `vmtango` no devuelve CORS). Tiene un ejecutable WPF independiente en
  `nuevo formato/api proveedores/`: el usuario abre `Iniciar Proveedores.vbs`, que ejecuta solamente la
  sincronización del proceso Tango `3142` (Company 3) hacia `compras_proveedores`. Empleados continúa por
  separado con `nuevo formato/Iniciar Sincronizacion.vbs`. El importador pagina los 2.510 proveedores,
  cruza por `cod_tango`, actualiza únicamente nombres modificados y crea los códigos faltantes en lotes;
  no pisa estado, notas, contactos, grupos ni relaciones de fichas existentes. Es reiniciable y evita dos
  ejecuciones simultáneas. Como la base productiva todavía tiene el esquema básico de proveedores, hoy
  persiste `COD_CPA01`→`cod_tango`, `NOM_PROVEE`→`nombre` y estado inicial. Los campos ampliados de Tango
  quedan disponibles al aplicar las migraciones `025`/`026` y adaptar deliberadamente el importador.
  El selector de grupos busca sobre el maestro ya persistido en Supabase y marca visualmente las fichas
  actualizadas desde Tango. Teléfono/email de Tango funcionan como contacto de respaldo; un contacto
  cargado manualmente tiene prioridad.
- **Pendientes** (`prov-pendientes`): cola de mantenimiento separada del uso diario: detectados sin ficha,
  proveedores sin contacto, proveedores sin grupo y contador de grupos vacíos.
- **Evaluación** (`prov-evaluacion`): clasificación APTO A / APTO B / NO APTO según PG-7.03 (ISO 9001) —
  detalle completo en la sección 16.
- **Cotizaciones:** en cada bloque se elige un grupo y `Invitar preferidos` agrega primero solamente sus
  proveedores Preferidos. Si no responden o hace falta ampliar competencia, `Sumar proveedores...` abre
  los restantes Activos/Alternativos (y cualquier Preferido todavía no invitado) para seleccionarlos.
  Los ya invitados no se duplican y los Suspendidos nunca se ofrecen. Después se puede quitar cualquier
  invitado individualmente con el circuito existente.

La clasificación de artículos y el ranking dejaron de ser submódulos principales. Sus datos no se
borraron: la clasificación sigue alimentando el filtro de rubro de Cotizaciones y el ranking quedó
integrado como contexto dentro de Grupos/Directorio.

Sin relación con Flota como tabla, pero **se alimenta de Órdenes de Compra**: nació de la idea de armar
una agenda de compras por rubro (Pintura, Granalla, Ferretería, etc.) sin tener que clasificar cada
proveedor a mano — el proveedor se agrupa solo según qué artículos le compraste, ya que si le hiciste
una OC por algo, sabés que lo vende (se cotizó, si no no habría OC).

### 7.1 La idea central: clasificar artículos, no proveedores

En vez de asignarle un rubro a cada proveedor uno por uno, se clasifica el **artículo** (ej. "PINTURA
EPOXI" → grupo Pintura) en `compras_articulos_grupo`. La pertenencia proveedor→grupo se **deriva** en el
cliente (`js/modules/proveedores.js`, `derivarGruposPorProveedor()`), cruzando `compras_oc_lineas` (por
`proveedor_cod` + `articulo_cod`) contra esa clasificación — no se guarda en ninguna tabla. Ventajas de
este diseño:
- Clasificar un puñado de artículos frecuentes alcanza para que la mayoría de los proveedores caigan
  solos en su grupo — no hace falta clasificar los ~3000 artículos del catálogo.
- Funciona para atrás (OC ya cargadas) y para adelante (cualquier OC nueva con ese artículo agrupa
  automáticamente al proveedor que la emitió, sin volver a tocar nada).
- Un proveedor puede caer en **varios grupos** si vendió artículos de rubros distintos — no es una
  categoría única forzada.
- Para proveedores sin ninguna OC todavía (solo cotizaron, nunca les compraste) no hay artículos de
  donde derivar nada — por eso `compras_proveedores.grupo_manual_id` es el respaldo manual.

**Clasificación masiva inicial (2026-08-21):** se clasificaron a mano de a poco pero también, a pedido
del usuario, en varias rondas automatizadas (script puntual contra la API de Supabase, no forma parte
del código del repo) que armaron reglas por palabra clave sobre `articulo_desc`/`articulo_cod` para
llegar de ~1750 artículos sin clasificar a **0** — los 2965 artículos conocidos (de OC + Stock, excluyendo
códigos O/T) quedaron los 2965 clasificados en 28 grupos. La mayoría son rubros específicos del rubro de
CIMOMET/CO.MO.ING (fabricación de estructuras metálicas y tanques lavadores de gases): Acero - Perfiles,
Acero - Chapas, Soldadura, Consumibles de Corte por Plasma, Granalla, Pintura, Equipo de Pintura,
Cañeria/Bridas/Valvulas, Rejillas y Pisos Industriales, Izaje y Elementos de Elevación, EPP, Ensayos No
Destructivos, Rodamientos y Transmisiones, Herramientas Eléctricas (Repuestos), Herramientas Manuales,
Mechas/Fresas y Herramientas de Corte, Material Eléctrico, Revestimientos y Plásticos Técnicos,
Lubricantes y Aceites, Andamios y Accesos, Maquinaria y Equipos de Planta, Insumos de Embalaje y
Señalética, Gases Industriales, Combustible y Lubricantes, Buloneria, Ropa. El último ~13% (394 artículos)
que no encajó en ningún patrón específico —sin volumen ni consistencia como para justificar un rubro
propio sin inventar categorías de un solo artículo— quedó en **"Varios / Ferretería General"**, creado
recién en esa última ronda y a pedido explícito del usuario ("clasificalos a todos juntos") — es la
única excepción al criterio de "nada genérico" del resto del módulo, y a propósito: sirve de bolsón para
ir reclasificando de a uno a mano cuando aparezca un patrón claro, en vez de dejarlos eternamente "sin
clasificar". **Cuidado si se repite este proceso:** varios de los nombres de grupo "canónicos" no
coinciden exactamente con lo que un script nuevo podría generar por default (ej. la base tiene `"EPP"`,
`"Equipo de Pintura"` singular, `"Aceros - Chapa"`, `"Cañeria, Bridas y Valvulas"` sin tildes) — comparar
por nombre exacto antes de crear un grupo, si no se duplica.

### 7.2 Qué muestra el tablero

Mismo patrón de nav colapsable que Flota/OC/Stock ("🏭 Proveedores ▾") con Dashboard + sub-vistas:

- **Dashboard** (`prov-dash`) — 4 KPIs (proveedores — con OC o agendados —, grupos creados, artículos
  clasificados, top proveedor por monto comprado) + accesos rápidos a las otras 4 sub-vistas.
- **Agenda** (`prov-agenda`) — elegís un grupo (select) y ves los proveedores que lo cubren, con total
  comprado/última compra (si tienen OC) y sus contactos/vendedores (nombre, teléfono, email) para saber
  a quién escribirle a pedir cotización. El botón "+ Nuevo grupo" (`crearGrupo()`, usa `prompt()` — es
  solo un nombre, no justifica un modal) está acá porque es el punto de entrada natural: normalmente se
  te ocurre un rubro nuevo mientras estás buscando a quién cotizarle algo. Cada fila es expandible
  (mismo patrón `.oc-row`/`.oc-detail` que OC/Stock) y en el detalle muestra **"Por qué está acá"**
  (`articulosQueJustifican()` en `js/modules/proveedores.js`): los artículos concretos de
  `compras_oc_lineas` comprados a ese proveedor que están clasificados en el grupo que estás mirando,
  con código, descripción, cantidad de líneas de OC e importe. Si el proveedor está en el grupo solo por
  `grupo_manual_id` (lo agendaste a mano) y todavía no le compraste nada de esa categoría por OC, en vez
  de la lista se muestra un aviso de que va a aparecer solo en cuanto haya una OC — nunca se inventa un
  motivo. El Catálogo (`prov-catalogo`) reusa la misma función: sin filtro de grupo activo, desglosa el
  motivo por cada grupo al que pertenece el proveedor (puede estar en varios).
- **Ranking** (`prov-ranking`) — todos los proveedores que aparecen en OC (agendados o no) ordenados por
  total comprado, con cantidad de OC y última compra — el ranking de compras que pidió el usuario, sale
  directo de `compras_oc_lineas` sin necesitar que el proveedor esté en el catálogo.
- **Clasificar artículos** (`prov-clasificar`) — buscador de artículos (por código o descripción, fuente:
  distinct de `compras_oc_lineas.articulo_cod` + `compras_stock_saldos.cod_articulo`, **excluyendo los
  códigos "O/T ..." / "OTT ..."** — trabajo tercerizado atado a una orden de trabajo puntual, con un solo
  subcontratista ya asignado en Tango, no un artículo de catálogo real para agrupar por rubro; filtro
  `esCodigoOT()` en `js/modules/proveedores.js`, pedido explícito del usuario para no ensuciar
  `compras_articulos_grupo`) con un `<select>`
  de grupo por fila que hace `upsert`/`delete` inmediato al cambiar — sin buscar ni tildar el checkbox de
  abajo, muestra solo los ya clasificados (para no renderizar miles de filas de una; con ~3000 artículos
  en el catálogo, siempre hay un tope de 300 filas por vista, avisado en el resumen si se corta). El
  checkbox **"Solo sin clasificar"** (`pvc_f_sinclasificar`) invierte la vista por defecto: muestra los
  que **no** tienen grupo todavía, para poder ir clasificando de a uno ("ir descontando", pedido del
  usuario) — al asignarle un grupo a una fila, la lista se vuelve a pintar y esa fila desaparece sola
  (ya no es "sin clasificar"), así el contador del resumen baja en tiempo real. **Asignación masiva:**
  cada fila tiene un checkbox (+ "seleccionar todos los visibles" en el header) y una barra arriba de la
  tabla con un `<select>` de grupo + botón "Aplicar a los seleccionados" (`aplicarGrupoMasivo()`) — para
  no tener que tocar el `<select>` de a uno cuando son muchos del mismo rubro (ej. buscar "BUL" y mandar
  los 200 resultados a Bulones de una). El upsert masivo va en el body (sin límite práctico de filas);
  el "— Quitar grupo —" del mismo `<select>` borra en tandas de 100 códigos por request, porque un
  `in.(...)` con todos los códigos juntos puede generar una URL demasiado larga (mismo problema que se
  corrigió en Órdenes de Compra, ver sección 5.2). Los checkboxes también se pueden **tocar y arrastrar**
  para ir tildando varias filas seguidas sin hacer click una por una (`initArrastreSeleccion()`,
  mousedown+mouseover sobre la columna de checkboxes, al estilo "pintar" de una planilla de cálculo) —
  pedido explícito del usuario, tildar de a uno no le convencía con listas de 100+ artículos.
- **Catálogo** (`prov-catalogo`) — CRUD de proveedores: nombre, código Tango (opcional, con `<datalist>`
  de sugerencias sacadas de los proveedores vistos en OC, para no tipear mal el código), grupo manual,
  notas, y sus contactos (expandible por fila, mismo patrón que OC/Stock, con "👤+ Agregar contacto" en
  el detalle). Filtro de grupo (`pvp_f_grupo`, mismo `<select>` poblado por `poblarSelectGrupos()` que
  usa Agenda) además del buscador de texto — para poder ver de un vistazo, por ejemplo, todos los
  proveedores de Pintura sin tener que ir a la Agenda. El modal de alta/edición (`mPROVEEDOR`) también
  tiene un bloque opcional de "agregar un contacto" (nombre/teléfono/email) al final, para cargar el
  proveedor y su primer vendedor en un solo paso en vez de tener que abrir el modal de contacto aparte
  después — siempre agrega un contacto nuevo, no edita uno existente (todavía no hay edición de
  contactos puntuales, solo alta y borrado).

**Proveedores "detectados" (sin ficha propia todavía):** el Catálogo y la Agenda no muestran solo lo
que hay en `compras_proveedores` — `obtenerTodosLosProveedores()` en `js/modules/proveedores.js` le suma
cualquier `proveedor_cod` de `compras_oc_lineas` que todavía no tenga fila propia, marcado con
`virtual: true` y un badge "detectado". Esto es a propósito: "no tiene sentido que el Ranking me
muestre proveedores y el Catálogo no" (feedback del usuario) — si ya le compraste algo por OC, tiene que
aparecer solo, no requiere que lo agregues a mano primero. Un proveedor virtual muestra un botón
"➕ Completar datos" en vez de ✏️/🗑️ (no hay nada que editar/borrar todavía, no existe la fila) que abre
el mismo modal de alta con nombre y código Tango precompletados — al guardar, pasa a ser una fila real
con ficha propia (contactos, notas, grupo manual) y deja de tener el badge.

### 7.3 Modelo de datos

Cuatro tablas (ver [`sql/006_proveedores.sql`](sql/006_proveedores.sql) para la migración y
`sql/schema.sql` para el estado final), sin RLS (mismo criterio que el resto de `compras_*`):

- `compras_grupos` — solo `id` + `nombre` (único). Los crea el usuario a medida que los necesita.
- `compras_articulos_grupo` — `cod_articulo` como PK (un grupo por artículo, no varios) + `grupo_id`.
- `compras_proveedores` — el catálogo/agenda. `cod_tango` es opcional y sin `unique` (no hay garantía de
  que Tango nunca reutilice/varíe un código, mejor no reventar un insert por eso); es lo que permite
  cruzar con `compras_oc_lineas.proveedor_cod` para derivar grupos y ranking. `grupo_manual_id` referencia
  `compras_grupos` con `on delete set null` (si se borra el grupo, el proveedor no se borra, solo pierde
  esa clasificación manual).
- `compras_proveedores_contactos` — vendedores/contactos por proveedor, `on delete cascade` desde
  `compras_proveedores` (si se borra el proveedor, se borran sus contactos, tiene sentido acá porque no
  son una entidad útil sin el proveedor).
- `compras_proveedores_grupos` — relación muchos-a-muchos vigente de la agenda, PK compuesta
  `(proveedor_id, grupo_id)`, con estado contextual `PREFERIDO / ACTIVO / ALTERNATIVO / SUSPENDIDO`,
  notas y origen `MANUAL / MIGRADO`. La migración 024 copia tanto el viejo `grupo_manual_id` como las
  pertenencias que hasta entonces se derivaban de OC, para no perder la agenda existente. A partir de
  ahí las nuevas asignaciones son explícitas. `grupo_manual_id` queda como columna legada, sin borrarse.

### 7.4 Ideas pendientes, no implementadas todavía

- **Evaluación/calificación de proveedores** (mencionado en el mapa de módulos original, sección 3) — no
  hay ningún campo de rating/calificación hoy, solo `notas` libres.
- ~~**Circuito de cotizaciones**~~ — implementado como el módulo **Cotizaciones** propio, ver sección 9.
  No terminó siendo "enviar por mail a los proveedores de un grupo" como se planteó acá originalmente
  (eso quedó descartado, ver 9.4) sino invitar una lista fija a mano y cargar los precios directo en el
  sistema — el dato de email del contacto (ver 7.2) queda igual disponible para cuando se arme el envío
  real por mail, si hace falta más adelante.
- El cruce `cod_tango` es por texto exacto — si Tango tiene el mismo proveedor con dos códigos distintos
  (por una migración vieja, un alta duplicada, etc.) el ranking/derivación lo va a tratar como dos
  proveedores separados. No se detectó ningún caso real de esto todavía.

---

## 8. Módulo: Notas de Pedido `[DETALLADO]`

Sin relación con Flota/OC/Stock como tablas. Nació de una necesidad puntual: cuando hay urgencia (no da
tiempo el circuito normal de Orden de Compra) o se contrata un **servicio** (que internamente genera una
OTT y termina en su propia OC, con un código tipo `P240086T025` — ver el filtro `esCodigoOT()` en
sección 7.2), Compras le manda al proveedor una **Nota de Pedido** para confirmar la cotización. Antes
esto se armaba a mano en Word (numeración manual, sin seguimiento — si el proveedor se colgaba, nadie se
enteraba hasta que hacía falta el material). Este módulo numera las NP solas y arma el PDF para mandar,
y les da seguimiento por vínculo con la OC que las cierra.

### 8.1 Numeración

`compras_notas_pedido.numero` sale de una **secuencia real de Postgres** (`compras_np_numero_seq`, ver
[`sql/007_notas_pedido.sql`](sql/007_notas_pedido.sql)), arrancando en **8123** — el número siguiente al
de la última NP real que se había generado en Word (NP-8122, 2026-08-24). Se usa una secuencia de
Postgres y no un `max()+1` calculado en el cliente para que dos altas casi simultáneas nunca puedan
chocar en el mismo número.

### 8.2 Seguimiento — vínculo simple con Orden de Compra

Decisión tomada con el usuario: el cierre de una NP es un **vínculo simple**, no una réplica del cálculo
pendiente/parcial/completada que ya hace el módulo de Órdenes de Compra. Una NP nace en estado
`PENDIENTE`; cuando el proveedor cumple y esa compra queda cargada como Orden de Compra (importada de
Tango, ver sección 5), Compras la **vincula a mano** al N° de OC correspondiente. El flujo es un modal
propio (`mVINCULAROC`, `vincularOC()`/`renderListaVincularOC()`/`confirmarVincularOC()` en
`js/modules/notas-pedido.js`) — **no un `prompt()`** (versión anterior, cambiada a pedido explícito del
usuario): buscador con las OC agrupadas por N° (`agruparOCPorOrden()`, mismo criterio que
`agruparPorOrden()`/`estadoOC()` en `js/modules/oc.js`, duplicado a propósito) mostrando proveedor,
fecha, importe y el mismo badge Pendiente/Parcial/Revisar cierre/Completada que el módulo de OC — precargado con el
nombre del proveedor de la NP para que por defecto ya aparezcan sus OC, pero se puede buscar cualquier
otra. Cada fila es expandible (mismo patrón `.oc-row`/`.oc-detail` que OC/Stock/Proveedores) y muestra qué
artículos componen esa OC — para poder confirmar de un vistazo que es la orden correcta antes de
vincular, en vez de adivinar por el importe total. Un click en "Vincular" de la fila elegida cierra el
vínculo. Se puede desvincular si fue un error.
En la lista, cada
NP `PENDIENTE` muestra hace cuántos días se creó, con el mismo semáforo ámbar/rojo (5/10 días) que
`estadoVencimiento()` en `utils.js` — para que una NP "colgada" salte a la vista en vez de perderse, que
es justamente el problema que este módulo vino a resolver.

**Cerrar una NP sin OC vinculada** (pedido explícito del usuario, 2026-10-16: "quisiera poder cerrar
nota de pedido ya que a algunas no se le hizo oc" — la lista de Pendientes se le estaba llenando de NP de
hace 50+ días que nunca iban a tener una OC real). Iteró en dos vueltas antes de llegar al diseño actual:
- **No es un cierre por cancelación/abandono únicamente** — el primer intento de explicación lo entendió
  al revés, y el usuario corrigió explícitamente ("quiero cerrar una nota de pedido por haberse cumplido,
  eso no entendiste"): el caso principal es una NP que **se cumplió igual**, pero el material entró
  directo a stock sin pasar por una Orden de Compra formal (no todas las compras generan una OC en
  Tango).
- **El motivo no alcanza como texto libre suelto** — la primera versión solo tenía un campo de texto
  opcional; el usuario pidió explícitamente que el modal **pregunte** cumplida o cancelada ("quiero que
  si toco cerrar me pregunte cumplida o cancelada"), no que dependa de que alguien lo escriba bien a
  mano. Por eso `tipo_cierre` es una **elección obligatoria** (`CUMPLIDA` / `CANCELADA`, dos radio buttons
  en el modal) y el "Motivo/detalle" queda como campo libre aparte, ahora sí opcional, para una aclaración
  extra (ej. "se derivó a otro proveedor").

Tercer estado, **`CERRADA`** (ver [`sql/029_notas_pedido_cerrada.sql`](sql/029_notas_pedido_cerrada.sql)),
independiente de `VINCULADA` — son dos caminos de cierre distintos, no se pisan entre sí. El botón 🔒
**"Cerrar"** (solo en una NP `PENDIENTE`, al lado de "🔗 Vincular OC") abre el modal `mCERRARNP`
(`cerrarNota()`/`confirmarCerrarNota()` en `js/modules/notas-pedido.js`), que exige elegir "✅ Se cumplió"
o "🚫 Se canceló" antes de confirmar (`tipo_cierre`, validado tanto por `required` en los radios como en
`confirmarCerrarNota()` por las dudas) — guardado junto con el "Motivo/detalle" opcional
(`motivo_cierre`) y `cerrada_en` (timestamp real del cierre). La lista distingue las dos situaciones con
badges de colores (`aprobado`/verde para Cumplida, `rechazado`/rojo para Cancelada, mismos colores que ya
usa el resto del tablero para éxito/fracaso) en vez de un "Cerrada" genérico. Es **reversible**: una NP
`CERRADA` muestra "↩️ Reabrir" (`reabrirNota()`, mismo criterio que "Desvincular" para una `VINCULADA` —
confirmación directa con
`confirm()`, sin modal, porque reabrir no necesita capturar ningún dato nuevo) que la vuelve a
`PENDIENTE` y borra `tipo_cierre`/`motivo_cierre`/`cerrada_en`. El filtro de estado (`np_f_estado`) suma
la opción "Cerradas" (agrupa Cumplida y Cancelada), y el resumen de la lista ahora cuenta las tres
categorías (Pendiente/Vinculada/Cerrada).

### 8.3 Ítems y PDF

Cada NP tiene un array `items` (jsonb: `[{cantidad, unidad, descripcion, precio}]`) cargado con filas
dinámicas en el modal de alta (sin patrón previo en el resto del código para esto — tabla con "+ Agregar
línea" y 🗑️ por fila). `cantidad` y `precio` son **numéricos** (no texto libre como en el diseño
original — se cambió para poder calcular subtotales/total reales, ver más abajo); las NP viejas en
Word mezclaban `$`/`U$s`/"c/u"/"el kg" sin formato fijo, pero eso quedó afuera a cambio de que el
sistema haga la cuenta solo.

**Descripción como textarea** (corregido 2026-11-10, caso real del usuario viendo el modal de alta: "no
se llega a leer todo lo que escribi ahi" — el input de Descripción era de una sola línea y angosto, el
texto tipeado quedaba cortado visualmente sin poder verlo completo mientras se cargaba). Dos cambios
juntos: la tabla de ítems del modal pasó a `table-layout:fixed` con ancho fijo para
Cantidad/Unidad/Precio/Subtotal/🗑️, así el ancho restante (la mayoría) queda para Descripción; y el
`<input class="np-it-desc">` pasó a `<textarea>` (mismo campo `descripcion`, ningún cambio de modelo de
datos — `leerItemsDelForm()` sigue leyendo `.value`, que `<textarea>` también tiene), que ajusta el
texto en varias líneas en vez de cortarlo. El listener de `keydown` del formulario ya excluía
`TEXTAREA` del "Enter no manda la NP" (pensado para "Entrega parcial", ver más abajo), así que Enter en
Descripción inserta un salto de línea en vez de hacer nada — el detalle de la lista
(`filaDetalleNota()`) y el PDF (`jspdf-autotable`, que ya separa por `\n` en líneas propias dentro de la
celda) respetan esos saltos de línea si se cargan.

**Se agranda sola al escribir** (mismo día, pedido explícito del usuario: "no podes hacer que se vaya
agrandando solo a medida que voy escribiendo? porque asi lo tengo que estirar yo y no me gusta") —
`autoGrowTextarea()` en `js/modules/notas-pedido.js`, colgada del mismo listener `input` que ya
recalculaba los totales en vivo (ver más abajo), resetea la altura a `auto` y la vuelve a fijar en
`scrollHeight` en cada tecla — el reseteo a `auto` antes de medir es necesario para que la altura
también se achique si se borra texto, no solo crezca. El `resize:vertical` manual (sí sigue disponible
en el resto de los textareas del tablero) se sacó de este campo puntual (`resize:none`) porque hubiera
quedado peleando con el auto-resize.

**Scroll horizontal corregido** (mismo día, pedido del usuario viendo el resultado: "ajusta todo no se
ve nada... necesito que se vea toda la informacion de forma clara"): el primer ancho fijo por columna
(ver más arriba) le daba demasiado poco a Unidad (el `<select>` mostraba "U" solo, cortado) y nada al
botón 🗑️ (su propio padding de `.bsm` no entraba en los 40px de esa columna, quedaba cortado contra el
borde del modal, disparando el scroll horizontal de `.tw`). Tres ajustes juntos:
- El modal pasó de 820px a **920px** ("agranda mas el cartel si necesitas", pedido explícito).
- La tabla de ítems (`#np_items_table`, id nuevo para poder acotarla por CSS) reduce el padding general
  de `th`/`td` (9px/13px) a `6px 8px` — mismo criterio ya usado en la comparativa de Cotizaciones
  (`#cot-tabla-wrap`, ver sección 9.2 punto 5) — y la columna del botón 🗑️ baja aún más el padding
  horizontal (`4px`) para dejarle lugar real al botón, que ya trae el suyo propio.
- Anchos recalculados con ese padding más chico: Cantidad 65px, Unidad 95px (antes 80px — ahora entra
  la palabra completa en el `<select>`), Precio/Subtotal 95px c/u, 🗑️ 54px (antes 40px) — el resto
  (~460px) queda para Descripción.

**Seguía faltando espacio después de ese primer ajuste** (mismo día, reportado con captura: "mira como
se ve sigue faltando espacio" — el `<select>` de Unidad todavía se cortaba a "Unida" y el número de
Cantidad quedaba apretado contra la flechita nativa del input): el padding del `td` (6px/8px) ya estaba
reducido, pero el padding **del propio `<input>`/`<select>`** seguía siendo el global de toda la app
(`7px 11px`) — las dos reducciones se restan del mismo ancho fijo de columna, así que la del `td` sola
no alcanzaba. Se agregó un padding más chico (`5px 4px`) y fuente más chica (`12px`) específico para
`.np-it-cant`/`.np-it-uni`/`.np-it-precio` dentro de `#np_items_table` — mismo criterio que ya usa
`.cot-precio-input` en Cotizaciones para columnas angostas de tabla (ver sección 9.2 punto 6) — y se
escondieron las flechitas nativas del input numérico (`::-webkit-inner/outer-spin-button`,
`-moz-appearance:textfield`) — son puramente cosméticas, no afectan poder tipear o pegar un número, pero
en una columna angosta le ganaban espacio real al dígito. El botón 🗑️ bajó su propio padding (`.np-it-del`,
`4px 6px`) para terminar de calzar en su columna.

El PDF se genera 100% en el cliente con **jsPDF + jspdf-autotable** (CDN, cargados en `index.html` junto
a SheetJS/Chart.js — mismo criterio sin bundler) — `generarPdfNP()` en `js/modules/notas-pedido.js`. Es
un **diseño nuevo, no una réplica del Word viejo**: el usuario pidió explícitamente actualizar el
formato ("anticuado y feo... con información muy vieja e incierta"). Datos de membrete confirmados
2026-08-24: **Cimomet S.A.**, dirección "Juan XXIII (ex Biedma) 7473, Rosario, Santa Fe, Argentina",
emails `compras@cimomet.com.ar` / `vangulo@cimomet.com.ar` — **sin teléfono**, a pedido explícito. El
logo (`Logo Cimomet HD.png`, 666×310px) va embebido como base64 directo en el módulo (constante
`EMPRESA.logoBase64`, ~155.000 caracteres) — mismo criterio "todo client-side, sin pipeline de assets"
que el resto del proyecto; si el logo cambia, hay que volver a generar el base64 y pegarlo ahí. Se
mantiene el contenido legal del Word (cláusula de aceptación tácita a los 2 días corridos) — el usuario
se quejó del diseño/datos viejos, no de esa parte. Nombre de archivo: `NP-{numero}.pdf`.

**Ajustes de diseño pedidos tras la primera prueba real (2026-08-24):** más espacio entre el logo y la
dirección/mail (quedaba muy pegado); el mail es clickeable (`doc.link()`) y abre un mail con las dos
casillas como destinatarias a la vez (`mailto:compras@...,vangulo@...`); Fecha de entrega/Condiciones de
pago/Lugar de entrega/Autorizado por (antes "Revisado por" — es el mismo campo, ver 8.2) se movieron a
un bloque de dos columnas justo debajo de "Sres."/O.T., en vez de quedar sueltos al final — **orden
exacto pedido por el usuario**: columna izquierda Entrega parcial → Fecha de entrega → Lugar de entrega,
columna derecha Condiciones de pago → Autorizado por (`filaInfo()` en `generarPdfNP()`, soporta que
cualquiera de los dos lados envuelva a varias líneas sin desalinear al otro); "Adjuntos" ya no se
imprime en el PDF (sí sigue en el detalle de la lista, es información interna); la tabla de ítems suma
una columna **Subtotal** (cantidad×precio, columnas Cantidad/Unidad/Precio/Subtotal centradas — pedido
explícito, "ORDENADO TODO") y abajo un resumen de **Subtotal / Bonificación (si hay) / Total** con la
leyenda "(+ IVA)" si corresponde — `calcularTotales()` en `js/modules/notas-pedido.js` hace esta cuenta
y la reusan el PDF, el detalle de la lista y el modal de alta (que muestra los mismos tres números en
vivo mientras se completan los ítems, para que el modal se vea como el resultado final, pedido explícito
del usuario). Esto implicó que **`precio` (y `cantidad`) dejaron de ser texto libre** — ahora son
inputs numéricos, porque no se puede calcular un subtotal real sobre "U$s 1,20 el kg".

Para no perder la información de moneda que traía el texto libre viejo, se sumó un campo **`moneda`**
(`ARS`/`USD`, select en el modal — ver
[`sql/010_moneda.sql`](sql/010_moneda.sql)) que define el símbolo (`$` o `U$S`) usado en **todos** los
importes de esa NP (ítems, subtotal, bonificación, total) vía `fmtPesos(monto, moneda)` — así queda
claro en qué moneda está cotizado todo el documento sin tener que repetirlo en cada línea.

El modal también muestra, al lado del título, el **número que va a tener la NP** (`np_numero_preview`,
`— N° {numero} (estimado)`) — calculado como `max(numero)` de las NP ya cargadas + 1. Es una estimación,
no una garantía: el número real lo asigna la secuencia de Postgres recién al guardar (ver 8.1), así que
si otra persona crea una NP en el medio, el número real puede terminar siendo distinto al que se
mostraba en el modal.

**N°/código de cotización** (`cotizacion_ref`, ver [`sql/011_cotizacion_ref.sql`](sql/011_cotizacion_ref.sql))
— campo opcional para la referencia que a veces pide el proveedor (la de ELLOS, distinta de nuestro N°
de NP y del O.T. interno). En el PDF va debajo del bloque de Fecha de entrega/Condiciones de
pago/Lugar de entrega/Autorizado por y arriba de la tabla de ítems — pedido explícito del usuario. Si
está vacío, no se imprime ninguna línea.

**Enter no manda la NP a medio completar:** el form tiene un listener de `keydown` que hace
`preventDefault()` en Enter salvo que el foco esté en un `<textarea>` o en el botón de submit — sin esto,
Enter en cualquier input (ej. tipeando el proveedor) dispara el envío implícito del navegador. Se agregó
después de que una NP se creara así por accidente (NP-8125, borrada a mano).

**"✏️ Editar" — corregir cualquier campo de una NP ya creada** (pedido explícito del usuario, 2026-12-18:
caso real, una NP de TDL S.A. quedó sin O.T. cargado y no había forma de agregarlo después). Hasta acá
solo existía `editarNotaAclaratoria()` (un campo puntual, ver más abajo). El botón nuevo
(`editarNota()`/`NP_EDITANDO_ID` en `js/modules/notas-pedido.js`) reabre el mismo modal de alta
(`mNOTAPEDIDO`) precargado con **todos** los campos de la NP elegida (proveedor, fecha, O.T., CUIT,
ítems, moneda, bonificación, entrega parcial, condiciones de pago — incluida la variante "Otra
(especificar)…" si corresponde —, lugar de entrega, adjuntos, nota aclaratoria) — `guardarNota()` hace un
`update()` en vez de `insert()` mientras `NP_EDITANDO_ID` esté seteado, y vuelve a descargar el PDF
corregido al guardar (mismo flujo que al crear una NP nueva). La foto adjunta **no** se puede prefijar
(los `<input type="file">` no lo permiten por seguridad del navegador) — si no se elige una nueva, el PDF
sale sin foto, igual que al crear. Disponible sin importar el estado (Pendiente/Vinculada/Cerrada), mismo
criterio que "📝 Nota".

**Proveedor** — el input tiene un autocomplete propio (no `<datalist>` nativo: mezclaba con el
historial de autocompletado del navegador y no se podía estilar) que sugiere tanto los proveedores con
ficha propia (`compras_proveedores`) como los que solo aparecen en `compras_oc_lineas` — sigue siendo
texto libre, si no coincide con nada se guarda tal cual se escriba.

**Unidad** de cada ítem es un `<select>` fijo (`Unidad, KG, Mts, Lts, Mt2`, pedido del usuario) en vez de
texto libre.

**Bonificación** es un número (0-100, el `%` se agrega solo al mostrarlo/en el PDF, no se guarda en la
columna) y **Condiciones de pago** es un `<select>` fijo (`Contado F/Factura, 7 días F/F, 15 días,
30 días, 45 días, 60 días, 90 días` — los últimos dos agregados a pedido del usuario, 2026-09-10, mismo
`<select>` que reusa Cotizaciones, ver 9.2 punto 10) más una opción **"Otra (especificar)…"** (pedido
explícito del usuario, 2026-11-26: caso real con una condición negociada que no entra en ninguna de las
fijas) que revela un `<input>` de texto libre al lado (`np_condiciones_pago_otra`) — mismo patrón visual
que el checkbox "¿Entrega parcial?" con su textarea, un par de líneas más abajo. `leerCondicionesPago()`
en `js/modules/notas-pedido.js` decide qué guardar: si el `<select>` quedó en cualquier opción fija, ese
valor tal cual; si quedó en "Otra", el texto libre tipeado (`guardarNota()` no deja guardar con "Otra"
elegida y el texto vacío). La columna sigue siendo la misma `condiciones_pago` de siempre — no hay
ningún valor especial tipo "__otra__" guardado en la base, eso es solo el `value` interno del `<option>`
para detectar la elección en el cliente.

**Fecha de entrega** es un date picker real (antes texto libre) — se guarda como fecha ISO en la
columna `fecha_entrega` y se muestra formateada con `fmt()` de `utils.js`. Para "entrega parcial" hay un
checkbox que revela un textarea libre (`entrega_parcial`, columna nueva — ver
[`sql/009_entrega_parcial.sql`](sql/009_entrega_parcial.sql)) para describirla en texto (ej. "50% en 10
días, resto en 20 días") — sin fechas múltiples ni nada más estructurado, a propósito, por pedido
explícito de mantenerlo simple.

**Foto adjunta** (`np_adjunto_foto`, input de archivo) — **nunca se guarda en Supabase**, decisión
explícita del usuario tras comparar con integrar Google Drive (mucho más trabajo, requiere OAuth) y
elegir la alternativa simple: la foto se lee con `FileReader` en el momento de guardar la NP, se mete
como página aparte en el PDF que se descarga ahí mismo (`generarPdfNP(n, fotoDataUrl)`), y se descarta —
no queda en ningún lado. La columna `adjuntos` (texto) sí guarda una nota tipo "foto adjunta:
nombre.jpg" para que quede constancia de que existió, aunque volver a descargar el PDF de esa NP más
adelante ya no va a incluir la imagen.

**Nota aclaratoria / leyenda en el PDF** (`nota_aclaratoria`, ver
[`sql/032_notas_pedido_nota_aclaratoria.sql`](sql/032_notas_pedido_nota_aclaratoria.sql)) — pedido
explícito del usuario, 2026-11-06: "necesitaria agregar a las notas de pedido la posiblidad de poder
sumar una nota aclaratoria". Preguntado explícitamente antes de construir (tres alcances posibles —
campo fijo al crear / editable siempre pero solo interno / editable siempre e impreso en el PDF), eligió
la última: **"quiero que salga en el PDF la idea es agregarle una leyenda a una nota de pedido"** — a
diferencia de `adjuntos` (solo información interna, nunca se imprime, ver más arriba), esta columna sí
sale en el documento que recibe el proveedor. Dos puntos de entrada, ambos escriben la misma columna:
- Un textarea opcional (`np_nota_aclaratoria`) en el modal de alta, para cargarla de una junto con el
  resto de la NP.
- El botón **"📝 Nota"** en cada fila de la lista (`editarNotaAclaratoria()`/`confirmarNotaAclaratoria()`
  en `js/modules/notas-pedido.js`, modal `mNOTANP`) — disponible siempre, sin importar el estado
  (Pendiente/Vinculada/Cerrada), para poder agregarla o corregirla después de creada la NP ("sumar"
  implica que no tiene que depender de haberla cargado al momento exacto de la carga). Dejar el textarea
  vacío borra la nota.
En el PDF (`generarPdfNP()`) se imprime como un bloque "Nota:" entre el resumen de totales y la cláusula
legal de aceptación tácita, con un salto de página simple si no entra en la hoja — volver a descargar el
PDF desde la lista (📄) siempre usa el valor más reciente guardado, a diferencia de la foto adjunta (que
nunca se persiste, ver arriba).

**CUIT del proveedor** (`cuit`, ver [`sql/035_notas_pedido_cuit.sql`](sql/035_notas_pedido_cuit.sql)) —
pedido explícito del usuario, 2026-12-01. Un campo de texto libre (`np_cuit`, junto a Fecha/O.T.) que se
**precarga solo** (`precargarCuitDesdeProveedor()`) cuando el proveedor tipeado/elegido coincide con una
ficha de `compras_proveedores` que ya tiene CUIT cargado (sincronizado desde Tango, ver sección 7.0) —
sin pisar un valor que ya se haya tipeado a mano, mismo criterio que el tipo de cambio en Cotizaciones. Se
dispara tanto al elegir una sugerencia del autocomplete como al salir del campo Proveedor con el nombre
completo tipeado a mano, para cubrir los dos flujos de carga. En el PDF se imprime chico, debajo de
"Sres. {proveedor}". Es editable igual que cualquier otro campo del modal — una ficha de proveedor sin
CUIT sincronizado (o un contratista sin ficha, ver sección 15.8) no bloquea nada, simplemente no hay
nada para precargar.

**`compras_proveedores.cuit` puede no existir todavía** — es parte de
[`sql/025_proveedores_tango_api.sql`](sql/025_proveedores_tango_api.sql), una migración marcada
"todavía falta correr" (ver sección 18) que efectivamente **no se había corrido**: un error real lo
confirmó, 2026-12-01 ("column compras_proveedores.cuit does not exist"), con la lista entera de Notas de
Pedido rota por un campo que solo sirve para precargar el CUIT. `cargarProveedoresConCuit()` ahora
intenta pedir `id,nombre,cuit` y, si esa consulta falla, cae a pedir solo `id,nombre` — el resto del
módulo sigue funcionando igual, la precarga de CUIT simplemente no tiene nada que ofrecer hasta que se
corra esa migración. Mismo criterio aplicado en Ingeniería Tercerizada (sección 15.9).

### 8.4 Modelo de datos

Cinco migraciones (ver [`sql/007_notas_pedido.sql`](sql/007_notas_pedido.sql),
[`sql/009_entrega_parcial.sql`](sql/009_entrega_parcial.sql),
[`sql/029_notas_pedido_cerrada.sql`](sql/029_notas_pedido_cerrada.sql),
[`sql/032_notas_pedido_nota_aclaratoria.sql`](sql/032_notas_pedido_nota_aclaratoria.sql) y
[`sql/035_notas_pedido_cuit.sql`](sql/035_notas_pedido_cuit.sql) —
`sql/008_usuarios.sql` es el login, ver sección 11 — y `sql/schema.sql` para el estado final), sin RLS
(mismo criterio que el resto de `compras_*`):

- `compras_notas_pedido` — `proveedor_nombre` es texto libre (copiado al crear, igual que
  `compras_oc_lineas.proveedor_nombre`) con `proveedor_id` opcional si coincide con una ficha real de
  `compras_proveedores`; no ata la carga a que el proveedor ya exista en el catálogo. `estado` admite
  `PENDIENTE`/`VINCULADA`/`CERRADA` (ver 8.2); `tipo_cierre` (`CUMPLIDA`/`CANCELADA`)/`motivo_cierre`/
  `cerrada_en` solo se completan en el camino de cierre sin OC, independiente de
  `orden_compra_vinculada`/`vinculada_en`.

Es solo para **CIMOMET** (no Co.Mo.Ing) — membrete fijo, sin selector de empresa; decisión del usuario.

---

## 9. Módulo: Cotizaciones `[DETALLADO]`

Sin relación con Flota/OC/Stock/Notas de Pedido como tablas, pero resuelve una necesidad real del
circuito de compras que las Notas de Pedido no cubren: cuando Ingeniería pide materiales, Compras baja
de Capataz un Excel con todo lo solicitado y lo cotiza en paralelo en varios proveedores, comparando a
mano en el Excel (con las filas de lo que ya hay en stock pintadas de amarillo) para decidir a quién
comprarle cada cosa — un proceso que hasta ahora era 100% manual y sin registro.

### 9.1 De dónde viene el dato

Se alimenta del export de Capataz — **Venta y Compras → Movimientos → Gestión personalizada de ventas y
compras** — exportado a Excel. Columnas (nombres tal cual los pone Capataz): `nro_solic, cod_articu,
descripcio, desc_adic, cant_ums, UMS, cant_umc, UMC, t_comp, n_ot`. A diferencia de Órdenes de Compra o
Stock, el archivo real trae bloques separados por filas en blanco (uno por cada sector al que Compras le
pide que confirme stock — Pañol, Despacho); esas filas en blanco se saltean solas al parsear, no hace
falta que el usuario las saque a mano. `cant_umc`/`UMC` ya viene calculado por Capataz en la unidad real
de compra (kg para perfiles/chapas, litros para pintura, unidades para bulonería, etc. — no siempre
coincide con `cant_ums`/`UMS`, que es la cantidad tal como la pidió Ingeniería) — el módulo usa
`cant_umc`/`umc` como la cantidad de referencia en toda la comparativa y el resumen por proveedor,
_sin_ inventar ninguna conversión propia entre unidades. Ese `cant_umc` es un cálculo **teórico** de
Capataz (peso nominal según tabla, no lo que se termina comprando de verdad) — caso real del usuario
(2026-09-10): pidió 107,930549 KGS de una planchuela pero terminó comprando 112,62 KGS porque se vende
en barras de largo fijo, no al corte exacto. Por eso la celda "Cantidad" de la comparativa es
**editable** (`guardarCantidadEquivalente()` en `js/modules/cotizaciones.js`, mismo patrón que los
precios: acepta coma o punto, guarda al salir del campo) — corregir ahí el kg realmente comprado hace
que el Resumen por proveedor, los subtotales y el informe de reparto sumen ese número real de ahí en
más, en vez de quedarse con el estimado de Capataz. A diferencia del precio, la cantidad no se puede
dejar vacía (participa en todos los cálculos de la fila, no tiene un estado "sin cargar" válido).

**Equivalencia mts/m²↔kg editable en los dos sentidos** (pedido explícito del usuario, 2026-09-17):
`cant_ums`/`ums` (mts para perfiles, m² para chapas — la cantidad tal como la pidió Ingeniería) y
`cant_umc`/`umc` (kg, la unidad de compra) salen del mismo renglón del archivo de Capataz, así que su
cociente es un factor físico real — kg por metro lineal de ESE perfil, kg por m² de ESA chapa — no una
coincidencia de esa fila puntual. Cuando `ums` es distinto de `umc` y hay `cant_ums > 0` (con qué sacar
el factor), la celda "Cantidad" muestra **las dos cantidades editables apiladas** (mts arriba, kg abajo)
en vez de una sola: corregir cualquiera de las dos recalcula la otra sola con ese factor ("si al valor
que tiene le modifico los metros me haga el equivalente en KG y si modifico los KG me haga el
equivalente en metros", palabras del usuario). El factor se recalcula cada vez a partir de los dos
valores guardados ANTES de ese cambio — no se persiste en ninguna columna aparte, porque cada edición ya
actualiza los dos campos a la vez con ese mismo factor, así que se mantiene estable de una edición a la
siguiente sin necesitar guardarlo por separado. Si no hay `cant_ums` (o es 0) o `ums === umc` (ej.
bulonería, las dos en UNI — no hay una "equivalencia" real que mostrar), la celda vuelve a ser una sola
cantidad editable, igual que antes.

**Ajustar a barra entera** (pedido explícito del usuario, 2026-09-21): el mts que pide Ingeniería es el
neto que necesita, pero el proveedor no vende al corte exacto — vende barras de largo fijo, así que si
Ingeniería pide 68 mts y la barra es de 6 mts, hay que pedirle 72 mts (12 barras), no 68 ("no me puede
vender una barra y media, me tiene que vender dos"). Para los ítems en barra (`ums === 'MTS'` — no
aplica a chapas, `MT2`, que se compran por hoja, otra lógica que no se pidió acá), la celda Cantidad
suma un input chico **"barra mts"** + un botón **🔧** (`ajustarABarraEntera()` en
`js/modules/cotizaciones.js`): al tocarlo, redondea `cant_ums` hacia arriba al múltiplo más cercano del
largo cargado y recalcula `cant_umc` con la misma equivalencia física de siempre (reusa
`guardarCantidadEquivalente()`, no un cálculo aparte) — una regla de 3 sobre el factor kg/metro real de
ESE renglón, no una tabla de pesos externa.

**Cuántas barras son, antes de tocar 🔧** (pedido explícito del usuario, 2026-11-24: "si son 48 metros,
y yo te digo que viene en barra de 12, vos me tenés que decir son 4 barras las que estás comprando"):
debajo del input "barra mts" se muestra un texto chico **"= N barras"** (`textoBarras()`/
`barrasNecesarias()` en `js/modules/cotizaciones.js`), con el mismo redondeo hacia arriba que ya usa
`ajustarABarraEntera()` (reusado, no un cálculo aparte) — se actualiza en vivo con cada tecla mientras se
tipea el largo (evento `input`, sin guardar nada todavía) y también al abrir la ficha si el artículo ya
tiene un largo de barra guardado de antes. Es solo de lectura/vista previa — el número de barras real
quedando cargado en `cant_ums`/`cant_umc` sigue dependiendo de tocar 🔧 como siempre.

**Por qué el largo de barra se carga a mano por artículo y no se autocompleta solo:** se investigó si
había un largo estándar por "tipo" de perfil (ej. "todos los ángulos vienen de 6m") pero los catálogos
reales de proveedores (Acindar, etc.) muestran que varía por la medida EXACTA, no por familia — un
ángulo chico puede venir en barras de 6m y uno más grande en 12m. No hay una tabla universal confiable
para inventar esto sin arriesgar una compra mal armada, así que Compras lo carga una vez por artículo (lo
que realmente le confirma su proveedor) y el sistema lo recuerda solo de ahí en más: se guarda en
`compras_articulos_largo_barra` (`cod_articulo` como PK, ver
[`sql/018_articulos_largo_barra.sql`](sql/018_articulos_largo_barra.sql)) — mismo criterio que
`compras_articulos_grupo` en Proveedores (sección 7.1) — así que la próxima vez que el mismo artículo
aparezca en cualquier otra solicitud, el largo ya sale precargado en el input.

**N° de solicitud (Capataz) en el encabezado** (pedido del usuario, 2026-09-28): debajo del
nombre/estado de la ficha se muestra "N° solicitud (Capataz): ..." con los distintos `nro_solicitud`
(columna `nro_solic` del Excel, ver 9.1) que aparecen entre los ítems de esta solicitud nuestra —
una solicitud nuestra puede agrupar varias de Capataz (ej. "Varias OT"), así que se listan todas, sin
los ceros a la izquierda (`formatOTExport()`, reusada tal cual). El usuario también pidió mostrar la
fecha en que Ingeniería pidió el material "según el Excel", pero confirmó que no está seguro de que el
export de Capataz traiga esa fecha en ninguna columna (el parseo de 9.1 no lee ninguna) — por ahora la
única fecha disponible sigue siendo `cot_det_fecha` (cuándo se cargó la solicitud a la app, no
necesariamente el mismo día que se pidió en Capataz). Si en algún momento se confirma que el Excel sí
trae una columna de fecha, agregarla es sumarla a `col`/`out.push()` en `parseWorkbookCotizacion()`
(mismo patrón que el resto de las columnas) y mostrarla acá.

**N° de solicitud por fila + filtro** (mismo pedido, 2026-09-28, ampliado): no alcanzaba con verlo
agrupado en el encabezado — la comparativa suma una columna **"N° Sol."** (sin ceros a la izquierda,
`formatOTExport()`) como **primera columna, antes de Código** (pedido explícito del usuario), y un
segundo `<select>` **"Todas las solicitudes
(Capataz)"** (`cot_f_nrosolic`, `poblarFiltroNroSolic()`) al lado del filtro de rubro — mismo patrón
exacto que `cot_f_grupo`/`poblarFiltroGrupo()`, para poder aislar dentro de una solicitud nuestra
("Varias OT") los ítems de un solo pedido de Capataz. El `value` de cada opción es el `nro_solicitud`
crudo (con ceros) para que el filtro compare exacto contra lo guardado en el ítem — solo lo que ve el
usuario pasa por `formatOTExport()`.

**Columna "OT" en la comparativa** (pedido explícito del usuario, 2026-10-15: "quisiera que en esta vista
también se pueda ver el Nro de OT que tiene el ítem"): hasta acá el N° de OT (`n_ot`, ver más arriba) solo
se veía en los exports (Exportar para cotizar, informe de reparto) y en el módulo **OT** (sección 10), no
en pantalla. `renderTablaComparativa()` suma una columna **"OT"** justo después de Código (mismo orden
Código/OT/Descripción que ya usan los exports) con `formatOTExport(item.n_ot) || '–'` — de solo lectura,
el `n_ot` se sigue cargando únicamente desde el archivo de Capataz o, para un ítem manual, desde el campo
OT del modal "+ Agregar ítem para cotizar" (ver más abajo).

### 9.2 Cómo se usa

1. **Crear una solicitud**: se le pone un nombre (para poder encontrarla después — ej. "Estructura
   agosto") y se carga el Excel de Capataz (mismo botón + instructivo de siempre, `data-instructivo=
   "cotizaciones"` en `js/main.js`). Cada fila del archivo se guarda como una fila en
   `compras_cotizaciones_items`, todas con `a_comprar = true` por defecto.
2. **Marcar lo que ya hay en stock** (reemplaza el amarillo del Excel): en la ficha de la solicitud, se
   tildan filas (tocar y arrastrar, mismo patrón que Clasificar Artículos en Proveedores) y se aplica en
   bloque "✅ Marcar A comprar" / "🚫 Marcar NO comprar" — o se toca el badge Sí/No de una sola fila para
   cambiarla individualmente. El checkbox "Ocultar los que no se compran" (tildado por defecto) enfoca
   la tabla en lo que realmente hay que cotizar.
3. **Dividir en Pañol / Despacho**: el usuario confirmó que la división de una solicitud es siempre esa
   (no hace falta texto libre) — tildando filas y tocando "🏷️ Marcar como Pañol" / "🏷️ Marcar como
   Despacho" (o "↩️ Quitar bloque" para volver a "General") se les asigna el bloque. Arriba de la tabla,
   en vez de un `<select>`, hay **tabs** (`#cot_f_bloque_tabs`, `poblarTabsBloque()`) — uno por bloque,
   con la cantidad de ítems entre paréntesis — que pasan a filtrar tanto las filas como los proveedores
   invitados/columnas de precio de ahí en más. Solo se muestra el tab de un bloque si tiene al menos un
   ítem: al abrir una solicitud nueva (todo en `bloque = ''`) solo aparece "General", y en cuanto se
   etiqueta el primer ítem como Pañol o Despacho ese tab aparece solo (los botones "Marcar como..."
   siempre están disponibles, aunque el tab correspondiente todavía no exista). Antes de etiquetar nada,
   todo vive en el bloque implícito "General (sin dividir)" (`bloque = ''`), así que este paso es
   opcional — solo hace falta cuando la solicitud realmente mezcla cosas que van a proveedores
   distintos, que es el caso más común (ver 9.4).
4. **Filtrar por rubro** (dentro del bloque elegido): una misma solicitud/bloque puede seguir mezclando
   rubros (perfiles, bulonería, pintura...). El selector "Todos los rubros" (`poblarFiltroGrupo()`)
   filtra las filas visibles por el grupo/rubro ya asignado a cada artículo en Proveedores → Clasificar
   artículos (`compras_articulos_grupo`, mismo dato, no se reclasifica nada acá) — solo lista los rubros
   que efectivamente aparecen en ESTA solicitud, más "Sin clasificar" si corresponde. A diferencia del
   bloque, este filtro **no** separa proveedores/columnas, solo enfoca las filas.
5. **Invitar proveedores** (al bloque que se esté viendo): buscador con autocomplete que sugiere tanto
   los proveedores con ficha propia (`compras_proveedores`) como los "detectados" que solo aparecen en
   Órdenes de Compra pero todavía no tienen ficha (mismo concepto que en Proveedores → Catálogo/Agenda,
   ver 7.2) — no admite texto libre, porque invitar necesita un `id` real para guardar el vínculo. Al
   elegir uno detectado, se le crea la ficha en el momento (mismo criterio que "➕ Completar datos" en
   Proveedores → Catálogo) y recién ahí se invita. Esto importa en la práctica: la mayoría de los
   proveedores reales de CIMOMET/CO.MO.ING todavía no tienen ficha propia (solo un puñado la tiene), así
   que sin esto la lista de "para invitar" hubiera quedado casi vacía. Cada proveedor agregado suma una
   columna a la tabla, pero solo mientras se esté viendo el bloque al que fue invitado. El nombre en el
   encabezado se trunca con "…" (algunos son largos, ej. "VAZQUEZ HNOS SRL (FERRETERA SAN LUIS)" —
   pasarle el mouse por encima muestra el nombre completo). La tabla comparativa tiene su propio scroll
   vertical (`#cot-tabla-wrap`, `max-height:65vh`) con el encabezado fijo arriba (`position:sticky`) —
   necesario porque un `position:sticky` contra el scroll de toda la página no sostiene de forma
   confiable cuando el mismo contenedor también scrollea horizontalmente (la tabla puede tener muchas
   columnas de proveedores); por eso se le dio altura acotada y scroll propio en vez de dejar crecer la
   tabla con el resto de la página. También hizo falta `border-collapse:separate` en esa tabla puntual —
   con `collapse` (el default heredado de la regla `table` general) el sticky de las celdas del header no
   funciona en Chrome.
6. **Cargar precios**: un input **de texto** (no `type="number"`, ver más abajo por qué) por celda
   (artículo × proveedor), se guarda solo al salir del campo (sin botón "Guardar"), aceptando coma o
   punto decimal (`guardarPrecio()`/`recalcularTotalModalProveedor()` reemplazan `,` por `.` antes de
   `Number()` — el resto de la app siempre MUESTRA los precios con coma, así que tiene sentido aceptarla
   también al tipear). Es texto y no número a propósito: un `type="number"` deja que las flechas de
   incremento (visibles o no) y las teclas ↑/↓ del teclado le resten/sumen el `step` (0.01) al valor con
   un solo click o toque de tecla sin que se note — bug real reportado por el usuario ("pongo 4500 y
   después queda 4.499,99"), típico de mover el foco entre celdas al estilo planilla de cálculo (con el
   mouse cerca de la flechita, o con la tecla ↓ por costumbre) — con texto libre esa clase entera de bug
   deja de poder pasar. El selector $/U$S del encabezado de cada proveedor es el **default para
   el próximo precio que se cargue** en esa columna, no una propiedad fija de la columna — si se cambia
   a mitad de carga, un mismo proveedor puede terminar con precios en más de una moneda (caso real
   detectado 2026-08-28). Por eso cada celda con precio muestra su propio símbolo ($ / U$S) a la
   izquierda del número, **el de la moneda realmente guardada en esa celda**, no el del selector — así se
   nota a simple vista si una celda quedó cargada en la moneda equivocada. Si una columna termina con
   monedas mezcladas, su encabezado muestra un ⚠️ de aviso; si es una fila la que terminó con precios en
   monedas distintas entre sí (por eso no tiene ganador sugerido ni resaltado, ver `cheapestForItem()`),
   la celda de Ganador de esa fila muestra su propio aviso "⚠️ monedas mezcladas" — sin esto no se notaba
   por qué esa fila puntual no sugería ganador solo. **Corregir una columna entera**
   (`cambiarMonedaColumna()`): cambiar el selector del encabezado nunca pisa en silencio lo ya cargado
   (a propósito, ver el caso real de monedas mezcladas de más arriba) — pero si el selector quedó sin
   cambiar antes de arrancar a tipear y toda la columna terminó en la moneda equivocada (caso real
   reportado por el usuario, 2026-08-31), corregir precio por precio es tedioso. Al cambiar el selector,
   si hay precios ya guardados del bloque actual en la moneda vieja, un `confirm()` explícito ofrece
   re-etiquetarlos todos de una — solo cambia la columna `moneda`, nunca el número cargado — y recalcula
   el ganador automático de esas filas. Como el `change` del `<select>` no dispara si ya estaba en la
   moneda elegida (típico si se lo cambió antes pero se rechazó el `confirm()`, o si quedó así de una
   sesión anterior), cada columna tiene además un botón fijo **"🔁 corregir"** que dispara la misma
   revisión a mano sin depender de tocar el selector — mismo botón ("🔁 corregir cargados") en el
   selector de moneda del modal `mCOTPROV` (una sola columna). `renderTablaComparativa()` reconstruye toda
   la tabla en cada guardado (para recalcular resaltados/ganador), lo que le hacía perder el foco a la
   celda siguiente si el usuario ya había clickeado ahí para seguir cargando — la función guarda qué
   celda estaba enfocada (y lo que llevaba tipeado) antes de reconstruir el HTML y se lo restaura al
   input nuevo después, así se puede tipear precio tras precio sin tener que clickear dos veces cada
   celda. **Enter/Tab bajan a la celda de abajo** (`enfocarPrecioAdyacente()`): en vez del comportamiento
   nativo (Enter no hace nada en un input suelto, Tab salta a la columna siguiente), ambas teclas mueven
   el foco a la misma columna de la fila de abajo (Shift+Enter/Shift+Tab suben) — pedido explícito del
   usuario para cargar una lista larga de precios sin tocar el mouse, al estilo de completar una columna
   en una planilla de cálculo. Mover el foco con `.focus()` ya dispara el `blur`/`change` de la celda
   anterior solo, así el guardado (`guardarPrecio()`) sigue pasando igual que al clickear afuera; si no
   hay celda siguiente (última fila), hace `blur()` para guardar igual. Mismo helper reusado en el modal
   `mCOTPROV` (carga enfocada por proveedor, ver más abajo), donde "abajo" es simplemente el siguiente
   ítem de la lista (una sola columna). **Carga enfocada por proveedor**: tocando el nombre de un proveedor en el encabezado (subrayado
   punteado, cursor de mano) se abre el modal `mCOTPROV` — la misma lista de ítems pero en una sola
   columna fija (sin el resto de los proveedores al lado, que "corren" la vista) con un **Total en vivo**
   abajo, para poder chequear que se está transcribiendo bien la cotización que mandó ese proveedor
   contra el total que figura en su presupuesto. El total se recalcula al tipear (evento `input`, sin
   esperar el guardado) usando la moneda elegida en el modal para todas las filas por igual — el guardado
   real en Supabase sigue pasando en el evento `change` (blur), igual que en la comparativa, y ambas
   vistas comparten el mismo `PRECIOS`/`guardarPrecio()` así que lo que se carga en el modal ya aparece
   en la comparativa al cerrarlo (botón "Listo, comparar"). **Devolución de precios al proveedor**
   (pedido explícito del usuario, 2026-10-29: "tengo al de Aceros Comercial que me pide una devolución
   de la cotización que me armaron y quiero darle una devolución de los precios que conseguí"): un botón
   **"📄"** (`generarDevolucionProveedor()` en `js/modules/cotizaciones.js`) junto al selector de moneda
   de cada columna de la comparativa, repetido como **"📄 Devolución"** al pie del modal `mCOTPROV`
   (la primera versión solo lo tenía en la comparativa; el usuario pidió sumarlo acá también porque es
   donde ya está mirando los ítems de un proveedor puntual, sin tener que ubicar su columna) — arma un
   PDF (jsPDF + jspdf-autotable, mismo criterio que Notas de Pedido, ver 8.3) con, para cada ítem que ESE
   proveedor cotizó, su precio contra el **mejor precio conseguido** (mismo criterio de
   `cheapestForItem()` que ya resalta la celda más barata en la comparativa) y la diferencia %.
   Preguntado explícitamente al usuario antes de construirlo:
   - **Se anonimiza por defecto, pero es elegible** (ajustado 2026-12-16): la primera versión anonimizaba
     siempre, sin excepción ("es un documento que sale de la empresa, no tiene sentido exponer la
     cotización de un tercero"). El usuario pidió después poder elegirlo — un checkbox **"Mostrar a qué
     proveedor corresponde el mejor precio"** en el modal `mCOTDEVOLUCION` (que ahora se abre antes de
     generar el PDF, en vez de generarlo directo al tocar "📄") decide, cada vez, si el PDF suma una
     columna "Proveedor" con el nombre real (`PROVEEDORES.find()` sobre `mejor.proveedorId`, el mismo
     dato que ya devolvía `cheapestForItem()`) o se queda anónimo como antes — **destildado por
     defecto**, para no cambiar el comportamiento ya conocido sin que el usuario lo elija a propósito en
     esa carga puntual. La nota al pie del PDF cambia de texto según la elección.
   - **Alcance: solo lo que ESE proveedor cotizó** ("el precio que cotizó él y el mejor precio que
     conseguí", palabras del usuario) — recorre `PRECIOS`/`ITEMS` directo (`itemsCotizadosPor()`), sin
     pasar por `itemsVisibles()`/`invitadosVisibles()`, así que no depende del bloque/rubro/filtros que
     se estén viendo en pantalla en ese momento: es sobre su cotización puntual, no sobre la vista actual.
     **Excluye los marcados "No comprar"** (corregido 2026-12-16, pedido explícito del usuario viendo el
     PDF real: la devolución le mezclaba precios de ítems que ya se decidió no comprarle a nadie porque
     ya había stock — `itemsCotizadosPor()` ahora filtra también por `a_comprar`, mismo criterio que
     `itemsVisibles()` en el resto del módulo aunque esta función no pase por ella).
   **Siempre en dólares** (ajustado el mismo día, pedido explícito del usuario tras ver la primera
   versión: "me lo podés dolarizar porque me complica la vida si no toma el TC del día" — la columna
   "Mejor precio conseguido" salía en la moneda nativa de quien lo cotizó, mezclando pesos y dólares en
   el mismo PDF, inútil para comparar de un vistazo si el proveedor que recibe el documento cotiza en
   dólares). `txtDolarizado()`/`aUSD()` convierten **las dos columnas de precio** (no solo la de
   comparación) con el mismo campo **"Tipo de cambio"** de arriba de la tabla (ver punto 7, reusado tal
   cual) — un precio ya en USD se muestra tal cual, uno en ARS se divide por ese tipo de cambio. Sin ese
   campo cargado y el precio real en pesos, la celda queda con el monto en pesos tal cual +
   "(sin T.C.)" en vez de inventar una conversión (mismo criterio de "no inventar" de siempre) — al
   generar el PDF sin ese campo cargado, un `toast` de error avisa antes de igual generarlo. Una nota al
   pie aclara con qué tipo de cambio se convirtió todo.
   **"📥 Sin cotizar" — exportar lo que ESE proveedor todavía no cotizó** (pedido explícito del usuario,
   2026-12-15, mirando el modal `mCOTPROV` de ACEROS COCO S.A. con varias filas sin precio): un botón al
   pie del modal (`exportarPendientesProveedor()`) baja a Excel los ítems de ese **bloque** (mismo alcance
   que el propio modal — `itemsVisibles()`, respeta bloque/filtros de la comparativa, a diferencia de
   "📄 Devolución" que mira toda la cotización de ese proveedor sin importar el bloque activo) que **no**
   tienen un precio cargado para el proveedor del modal — mismas columnas que "Exportar para cotizar"
   (N° Sol./Código/OT/Descripción/Detalle/Cantidad/Unidad, esta última en unidad de compra, igual a como
   ya se ve en la tabla del modal) pero sin las dos columnas de equivalencia (acá no hace falta mostrar
   también la cantidad pedida en la unidad de Ingeniería, es solo para pasarle al proveedor qué le falta
   cotizar). Si ya tiene precio en todos los ítems visibles, avisa en vez de bajar un Excel vacío.
7. **Comparar y elegir**: la celda más barata de cada fila se resalta en verde, y una columna "Ganador"
   sugiere automáticamente al proveedor más barato apenas hay precios cargados. Arriba de la tabla hay un
   campo opcional **"Tipo de cambio"** (`tipoCambioActual()`) — puramente de referencia, no se guarda en
   ningún lado (se pierde al recargar la página), pero **se precarga solo** con la última cotización del
   dólar oficial disponible al abrir la ficha (`precargarTipoCambio()`, ver sección 12.6 — pedido
   explícito del usuario, 2026-10-24: "que a la hora de cotizar... me traiga el precio del dólar...
   para que se arme sola la comparativa") sin pisar un valor que ya se haya tipeado a mano; la misma
   precarga aplica en "🌐 Pendientes (todas)" (`cotp_tipo_cambio`, ver 9.5). Sirve para mostrar, en una
   línea chica abajo de cada
   celda en dólares, a cuánto equivale en pesos ("≈ $X"), y en el panel "Resumen por proveedor", si un
   proveedor terminó con monto en más de una moneda, una línea extra "≈ Total combinado" con la suma de
   todo convertido a pesos.
   **Sin tipo de cambio cargado, una fila con ARS y USD mezclados no se resalta ni se sugiere nada**
   (comparar eso a ojo, no se inventa una cotización de cambio) — mismo criterio original del módulo.
   **Con un tipo de cambio cargado** (pedido explícito del usuario, 2026-10-15: "que si pongo el precio
   del dólar automáticamente calcule cuál es el más óptimo en pesos"), `cheapestForItem()` pasa a convertir
   los precios en USD a pesos con ese valor para decidir cuál es más barato, y la fila sí se resalta y
   sugiere ganador — con una nota chica "≈ convertido con T.C." en vez de "⚠️ monedas mezcladas" para
   dejar claro que es una comparación aproximada (el precio/moneda mostrados siguen siendo los realmente
   cargados, nunca se inventa ni se guarda un "precio convertido" como si fuera el real). La sugerencia
   automática con tipo de cambio se persiste igual que cualquier otra (`aplicarGanadorAutomatico()`, sigue
   respetando `ganador_manual`): al tipear se recalcula solo la vista en vivo, y recién al salir del campo
   (evento `change`, no en cada tecla) se guarda el ganador resultante para las filas que todavía no se
   eligieron a mano — borrar el tipo de cambio después vuelve a dejar esas filas sin ganador automático,
   consistente con no decidir sin una base real para comparar.
8. **Repartir para cumplir mínimos de compra**: acá está el punto que motivó el módulo — muchas compras
   tienen mínimos por proveedor (no se puede comprar 100kg a uno, 10 a otro, 2000 a otro), así que la
   decisión final no siempre es "el más barato por artículo". Por eso el "Ganador" de cada fila se puede
   **elegir a mano** (no solo aceptar la sugerencia): en cuanto se cambia a mano, esa fila queda con
   `ganador_manual = true` y deja de recalcularse sola al cargar más precios (con un botón 🔄 para volver
   a automático si hace falta). El panel **"Resumen por proveedor"**, debajo de la tabla, se recalcula en
   vivo cada vez que cambia un ganador: por cada proveedor invitado muestra cuántos ítems ganó y la
   cantidad total en las unidades reales del archivo (ej. "1.245 KGS · 80 LTS · 26 UNI" — sin convertir a
   una unidad común) más el monto total agrupado por moneda. Es el número que hay que mirar para decidir
   "le saco este ítem a Fulano y se lo doy a Mengano para llegar al mínimo de kg que negocié con él". Solo
   suma ítems con `a_comprar = true` — cargar un precio en un ítem marcado "No" (ya hay stock) igual le
   puede quedar un ganador sugerido/elegido, pero no tiene sentido que ensucie el resumen ni el botón
   "Confirmar compra" de ese proveedor (bug real reportado por el usuario, 2026-09-02: antes tenía que
   borrar el ganador a mano en cada ítem "No" para que no sumara) — el ganador queda guardado igual, por
   si el ítem se vuelve a marcar "Sí" más adelante. **Total visible, arriba de la tabla** (pedido
   explícito del usuario, 2026-10-30: "un total de metros y KG en algún lado para también tener de
   referencia"): una línea chica (`renderTotalesVisibles()`/`totalesPorUnidad()` en
   `js/modules/cotizaciones.js`) suma, entre TODOS los ítems que se están viendo en ese momento (mismos
   filtros de bloque/rubro/"ocultar los que no se compran" que la tabla, sin importar si tienen ganador
   o a quién), la cantidad por unidad real — igual criterio de "no convertir a una unidad común" que el
   Resumen por proveedor, pero sin filtrar por proveedor ganador. Para un ítem con equivalencia
   mts/m²↔kg (ver 9.1) suma las dos cantidades por separado, bajo su propia unidad (ej. "120 MTS" y
   "890 KGS" en la misma línea) — no es una conversión, son dos sumas independientes que coinciden en
   valer lo mismo físicamente.

   **"💡 Estimar gasto"** (mismo pedido del usuario, ampliado el mismo día tras ver el botón de Historial
   de precios: "yo me lo imaginaba como un botón donde automáticamente te traiga posibles precios o los
   mejores precios y quién te lo cotizó, para rápidamente tener un panorama general de qué voy a
   gastar" — no quería ir artículo por artículo, quería un total de un vistazo para todo el bloque). El
   botón junto a "Exportar para cotizar" abre el modal `mCOTESTIMAR`
   (`abrirModalEstimado()`/`calcularEstimado()` en `js/modules/cotizaciones.js`) con un total estimado
   en USD de todos los ítems visibles (`a_comprar = true`) y el detalle artículo por artículo. Para cada
   ítem usa, en este orden: **1)** el precio YA cargado acá para su ganador (el dato más confiable,
   convertido con el mismo "Tipo de cambio" de referencia si está en pesos); **2)** si no tiene, el
   histórico más **reciente** de cualquier proveedor que lo haya cotizado antes en otra solicitud —
   reusa `HISTORIAL_COMPARAR` (ya cargado por `cargarHistorialParaComparar()` al abrir la ficha para el
   aviso de variación, ver 9.7 — no es una consulta nueva), marcado en la tabla con el badge
   "📈 Histórico" y quién/cuándo lo cotizó; **3)** si no hay ninguno de los dos, queda "❌ Sin dato" y no
   suma al total. Se usa el más **reciente**, no el más barato histórico — con la inflación local, un
   precio viejo por más bajo que haya sido no sirve de referencia de "qué voy a gastar hoy" (mismo
   criterio que ya eligió el usuario para el aviso de variación de 9.7).
9. **Confirmar la compra**: el botón "✅ Confirmar compra (N)" en cada tarjeta del resumen cierra la
   decisión para ese proveedor — pasa los ítems que ganó (los que todavía no estaban confirmados) a
   `confirmado = true` y los oculta de la comparativa (ya están resueltos, no hace falta seguir
   mirándolos ahí; `itemsVisibles()` los filtra siempre, sin checkbox para mostrarlos de nuevo). No
   depende de que haya sido el más barato — sirve para el caso real "a este proveedor, a pesar de los
   precios, ya le compré": confirmás igual aunque el resaltado automático sugiriera a otro. Cantidad/
   Monto de la tarjeta siguen sumando TODOS los ítems ganados (confirmados o no) — el número entre
   paréntesis del botón es solo cuántos faltan confirmar. Cuando no queda ningún ítem "a comprar" sin
   confirmar en NINGÚN bloque de la solicitud, esta se cierra sola (`verificarCierreAutomatico()`,
   mismo `estado = 'CERRADA'` que el botón manual — se puede reabrir igual si hace falta corregir algo).
   Retaguear un ítem a otro bloque o desinvitar a su proveedor ganador resetea `confirmado` a `false`
   además de limpiar el ganador (ver 9.3/9.4), para que un ítem sin ganador nunca quede marcado como
   confirmado. **Deshacer una confirmación puntual** (`deshacerConfirmacion()`): caso real del usuario —
   el proveedor ganador de un ítem resultó no tener stock de eso después de todo, y hace falta volver a
   ver quién más lo había cotizado. El checkbox **"Mostrar confirmados"** (`cot_f_mostrar_confirmados`,
   desmarcado por defecto — mismo criterio que "Ocultar los que no se compran") trae de vuelta a la
   comparativa los ítems ya confirmados, marcados con fondo gris y un "✅ Confirmada ↩️"; el botón ↩️
   deshace la confirmación de ESE ítem puntual (no del proveedor entero) sin borrar el ganador ni los
   precios ya cargados — si el mismo proveedor sigue siendo la mejor opción, no hay que volver a
   elegirlo, solo queda "pendiente" de nuevo. Si la solicitud ya se había cerrado sola, se reabre
   automáticamente (mismo criterio inverso a `verificarCierreAutomatico()`) para no dejarla marcada
   CERRADA con un ítem sin confirmar adentro.
10. **Condición de pago** (pedido del director financiero, 2026-09-10): cada tarjeta del resumen tiene un
    `<select>` de condición de pago (mismas opciones fijas que ya usa Notas de Pedido — Contado
    F/Factura, 7/15/30/45/60/90 días, estas últimas dos sumadas el mismo día a pedido del usuario — ver
    8.3, para no inventar una lista nueva) que se guarda por proveedor
    invitado (`guardarCondicionPago()`, columna `condicion_pago` en `compras_cotizaciones_proveedores`,
    ver `sql/016_cotizaciones_condicion_pago.sql`) — no por ítem ni por precio, porque es una condición
    que se negocia con el proveedor para todo el bloque, no artículo por artículo.

**Exportar para cotizar** (`📥 Exportar para cotizar (.xlsx)`, `exportarParaCotizar()`): baja exactamente
lo que se está viendo en la tabla (mismos filtros de bloque/rubro/"ocultar los que no se compran" que la
pantalla — mismo criterio que el export de Stock → A comprar) a un Excel con columnas **N° Sol.** /
Código / **OT** / Descripción / Detalle / **Cantidad** / **Unidad** (en la unidad original de la
solicitud, `cant_ums`/`ums` — ej. metros para perfiles, m2 para chapas) / **Equivalencia** / **Unidad**
(en unidad de compra, `cant_umc`/`umc` — ej. kg). La columna **OT** (`formatOTExport()`, misma lógica que
el informe de reparto — ver más abajo — sin los ceros a la izquierda que trae Capataz) se agregó a
pedido del usuario (2026-09-17) para saber de un vistazo a qué orden de trabajo corresponde cada línea de
este Excel. La columna **N° Sol.** (mismo dato/formato que la primera columna de la comparativa en
pantalla — `nro_solicitud` de Capataz, ver 9.1) se agregó a pedido del usuario (2026-10-15), como
**primera columna**, "para también poder llevar un orden" de las solicitudes de Capataz desde el Excel
— queda vacía en un ítem agregado a mano (sin `nro_solicitud`, ver "+ Agregar ítem para cotizar"). Dos
columnas repiten el encabezado "Unidad" a propósito (pedido explícito del usuario, layout exacto) — como
un objeto JS no puede tener dos claves iguales, se arma con `XLSX.utils.aoa_to_sheet()` (array de filas)
en vez de `json_to_sheet()`. Las filas salen en el mismo orden que la tabla en pantalla — alfabético por
**Descripción** (`itemsVisibles()` ordena así siempre, no solo al exportar; pedido explícito del usuario,
es más fácil de recorrer tanto en pantalla como en el Excel que en el orden de carga original de
Capataz). Es la lista ya desglosada (sin lo que hay en stock, ya separada por bloque/rubro) que se le
manda al proveedor para que cotice — reemplaza el paso manual de armar ese Excel a mano desde el
original de Capataz.

**Emitir informe de reparto** (botón al final de la ficha, `emitirInformeReparto()`): el cierre del
bloque una vez decididos los ganadores — un Excel con **una hoja por proveedor** (solo los que ganaron
al menos un ítem) con lo que le corresponde comprarle (Código/**OT**/Descripción/Detalle/Cantidad/Unidad/
Precio unitario/Moneda/Subtotal/**Estado** — la lista lista para armarle la Nota de Pedido u OC a ese
proveedor) más una hoja **"Sin ganador"** con lo que quedó sin asignar (mismas columnas que "Exportar
para cotizar" más la columna OT, sin precio — es lo que todavía hay que resolver antes de cerrar el
bloque). A diferencia de "Exportar para cotizar", el alcance acá es **todo** el bloque con
`a_comprar = true` — no los filtros de rubro/"ocultar los que no se compran" de la pantalla en ese
momento, porque el informe tiene que cubrir el bloque completo. Los nombres de hoja se sanitizan (Excel
no permite `[ ] * / \ ?` y los trunca a 31 caracteres) y se desambiguan si dos quedan iguales tras el
recorte. La columna **OT** (`formatOTExport()`, misma lógica que `formatOT()` del módulo OT —
duplicada a propósito entre módulos, mismo criterio que `agruparOCPorOrden()` en Notas de Pedido, ver
8.2 — sin los ceros a la izquierda que trae Capataz) se agregó a pedido del usuario para saber de un
vistazo a qué orden de trabajo corresponde cada línea sin tener que cruzar con Cotizaciones o el módulo
OT. La columna **Estado** marca "✓ OC Generada" (texto renombrado a pedido del usuario, 2026-09-10 —
antes decía "Compra confirmada") en las filas de un ítem ya cerrado con "✅ Confirmar compra" (ver 9.2
punto 9) — pedido explícito del usuario, para que quede claro en el Excel
qué ya se compró de verdad y qué todavía es solo el ganador de la comparativa. **Precio unitario y
Subtotal se redondean a 2 decimales** al armar cada fila (antes salían con la precisión completa del
cálculo interno — `precio × cant_umc` — ilegible en el Excel real, ej. "532,745247"); el total por
moneda se sigue acumulando con el subtotal SIN redondear fila por fila, para no arrastrar el redondeo de
cada línea al total, y recién se redondea a 2 decimales la fila de TOTAL. Al final de cada hoja de
proveedor se agrega esa fila **TOTAL** (en la columna Descripción) con la suma de la columna Subtotal —
una fila por moneda si ese proveedor terminó con precios en más de una (`TOTAL (ARS)` / `TOTAL (USD)`,
mismo criterio de no mezclar monedas que el resto del módulo, ver 9.2 punto 7).

**Columnas "Metros" y "Cant. barras"** (pedido explícito del usuario, 2026-12-16: "que también salgan
los metros que se van a comprar y la cantidad de barras... para tener todo el mayor margen de detalle"):
se agregan después de Unidad, tanto en las hojas por proveedor como en "Sin ganador". Solo aplican a un
ítem comprado por barra (`ums === 'MTS'` — perfiles/ángulos; no a chapas, `MT2`, que se compran por hoja,
no por barra) — `metrosYBarrasDeItem()` en `js/modules/cotizaciones.js`. "Metros" es `cant_ums` tal
cual (la cantidad real a comprar, ya corregida si se usó "🔧 Ajustar a barra entera", ver 9.1); "Cant.
barras" reusa `barrasNecesarias()` (la misma cuenta que ese botón) contra el largo de barra ya cargado
para ese artículo en `compras_articulos_largo_barra` — sin un largo cargado, queda en blanco, no se
inventa uno que nunca se confirmó, mismo criterio de siempre.

**Hoja "Consolidado"** (agregada a pedido del director financiero, 2026-09-10, que recibía este mismo
Excel de Compras para su circuito de pagos): a él no le interesa el detalle artículo por artículo (eso
es lo que necesita Compras para armar la OC) sino **a quién, cuánto, con qué condición de pago y para
qué OT** — así que es una hoja aparte, no un reemplazo de las hojas por proveedor. **Una sola fila por
proveedor**, con todas las OT que cubre ese proveedor juntas en una sola celda separadas por coma. La
primera versión agrupaba por proveedor+OT (una fila por combinación) pero el director la rechazó al
toque ("consolidame por proveedor, al pepe tener abierto por varios renglones", 2026-09-11) — factura
junto, no le sirve verlo desglosado por OT. Solo se abre en más de una fila por proveedor si terminó con
montos en **más de una moneda** (no se puede sumar ARS+USD en un mismo total, mismo criterio de siempre
— ver 9.2 punto 7), algo que no pasó todavía en ningún caso real. Orden de columnas y encabezados
(**Proveedor / $ / Monto / OT / Cond.**, ese orden y esos textos exactos) copiados tal cual de una
maqueta que devolvió el director el mismo día (2026-09-11) — "Monto" se escribe como texto con el signo
"$" genérico (no "U$S"/"$" según la moneda real, eso ya lo dice la columna "$" de al lado) porque así lo
pidió él, no como número plano. Se arma en el mismo recorrido que ya arma las hojas por proveedor,
sumando el subtotal exacto de cada ítem ganado bajo la clave proveedor+moneda. Se agrega **al final**
del workbook pero se mueve al frente (`wb.SheetNames.unshift(wb.SheetNames.pop())`) para que sea la
primera pestaña que se ve al abrir el archivo — es la que le importa a quien lo recibe desde afuera de
Compras, las hojas de detalle quedan atrás para quien arma la OC.

**Columna "Cantidad" en el Consolidado** (pedido explícito del usuario, 2026-09-30): además de cuánto se
le paga a cada proveedor, quería ver cuánto se le compró de verdad (en KGS sobre todo, el rubro de la
empresa es mayormente por peso) sin abrir las hojas de detalle. Se agregó entre "Monto" y "OT" —
`acumularConsolidado()` ahora también suma por unidad real (KGS/LTS/UNI..., sin convertir, mismo
criterio de siempre — ver 9.2 punto 8) y `chipsCantidadConsolidado()` la muestra igual que el "Resumen
por proveedor" en pantalla ("2.399,76 KGS" o "2.399,76 KGS · 80 LTS" si el proveedor vendió en más de
una unidad), con KGS siempre primero si está presente.

**Seguimiento por OT:** vive en su propio módulo (**OT**, ver sección 10) y no acá — nació como una
sub-vista de Cotizaciones (2026-09-02) pero el usuario pidió pasarlo a un módulo de nav propio con
tarjetas por OT y gráficos de detalle en vez de una tabla más. El dato de OT (`n_ot`, columna 9.1) sigue
viviendo en `compras_cotizaciones_items` — el módulo OT solo lo lee, no agrega tablas nuevas.

**Aviso de artículo duplicado entre solicitudes** (pedido del usuario, 2026-09-16): caso real — el mismo
artículo (`CAÑO3/8`, mismas cantidades) terminó cargado igual en dos solicitudes abiertas distintas
("URG" y "Varias OT"), normalmente porque la misma solicitud de Capataz se terminó importando dos veces
en la app, con nombre distinto cada vez — con riesgo de cotizar o comprar el mismo material dos veces
por separado sin que nadie se diera cuenta. `buscarDuplicadosEntreSolicitudes()` en
`js/modules/cotizaciones.js` busca, para un conjunto de ítems, si ya existen en OTRA solicitud con
`estado = 'ABIERTA'` como ítem `a_comprar = true` y `confirmado = false` (si ya se confirmó esa compra o
la solicitud se cerró, no es un duplicado activo, es historial — no avisa). Dos criterios ajustados tras
iterar sobre la primera versión:
- **El criterio es `nro_solicitud`** (`claveDuplicado()`) — el número de solicitud que ya trae Capataz
  en el export (columna `nro_solic`, ver 9.1), **no** el nombre de la solicitud en esta app. Se probó
  primero comparar por artículo+OT, pero el propio usuario señaló el problema: "a veces se vuelve a
  pedir el mismo perfil varias veces pero es para distintas OT o a veces es hasta para la misma OT" —
  pedir el mismo artículo dos veces (incluso para la misma OT) puede ser una necesidad real distinta, no
  un error de carga. Un `nro_solicitud` repetido en otra solicitud ABIERTA, en cambio, **siempre**
  significa que esa misma solicitud de Capataz ya está cargada en otro lado — Capataz nunca reutiliza ese
  número para un pedido distinto ("es lo más sencillo... si un número de solicitud se repite significa
  que esa cotización ya está cargada", palabras del usuario). Un ítem sin `nro_solicitud` no se compara,
  no hay con qué.
- **Siempre gana la solicitud más vieja** ("que se tome siempre la más vieja como la legal", pedido
  explícito): antes se avisaba por igual en las dos solicitudes, sin que ninguna quedara "limpia". Ahora
  se compara `compras_cotizaciones.created_at` — el apartado por duplicado solo aparece en la(s)
  solicitud(es) más NUEVA(s); la más vieja de todas las que tienen ese `nro_solicitud` nunca se marca a
  sí misma, sin importar desde cuál de las dos se la esté mirando. Al cargar un archivo nuevo no hace
  falta comparar fechas — por definición, cualquier coincidencia ya existente es más vieja que la
  solicitud que se está por crear.

Se usa en dos momentos, sin bloquear nunca la carga a propósito — bloquear de plano rechazaría un
archivo legítimo entero por una sola solicitud de Capataz repetida; mejor avisar y dejar decidir:
1. **Al cargar un archivo nuevo** (`onArchivoCotizacion()`): el `confirm()` de siempre suma un párrafo
   listando qué números de solicitud del archivo ya están cargados en qué otra solicitud, antes de crear
   la solicitud — mismo criterio que el aviso de "OC desaparecidas" en Órdenes de Compra (ver 5.2),
   avisar antes de un cambio en vez de un chequeo silencioso. **Bug real corregido (2026-09-29):** este
   chequeo estaba roto desde siempre — filtraba las filas recién parseadas por `f.a_comprar` antes de
   compararlas, pero una fila recién leída del Excel todavía no tiene ese campo seteado (es un default
   que solo existe después de insertarse), así que el filtro descartaba TODO y el aviso nunca disparaba.
   Se sacó ese filtro (todas las filas nuevas están implícitamente "a comprar").

   **Migrar precios ya cargados en la solicitud vieja** (pedido explícito del usuario, 2026-09-29: "no
   tengo la solicitud de compra hecha... podemos hacer que lo traslade a este nuevo pedido" — caso real:
   un tornillo en "Pañol" ya tenía precio cargado a cada proveedor pero todavía sin comprar, y quería que
   al re-cargar un Excel más actualizado ese trabajo no se perdiera). `buscarPreciosParaMigrar()` busca,
   entre los duplicados detectados, cuáles ya tienen precios cargados (mismo criterio de "pendiente
   activo" — `a_comprar=true`/`confirmado=false` — que el resto del sistema de duplicados) y el `confirm()`
   suma un aviso aparte listando cuántos se van a traer. Al confirmar, `migrarPreciosDesdeSolicitudesViejas()`:
   copia esos precios al ítem nuevo equivalente (mismo `nro_solicitud` + `cod_articulo`), invita a esos
   mismos proveedores en el bloque General de la solicitud nueva (si no, no aparecerían como columna) y
   sugiere el ganador más barato solo — **no** se migra un `ganador_manual` viejo, se recalcula siempre
   (decisión tomada con el usuario: más seguro que arrastrar una elección que puede ya no aplicar). El
   ítem viejo pasa a `a_comprar = false` en su solicitud original — ya no hace falta seguir cotizándolo
   ahí. Si esa solicitud vieja se queda sin nada más pendiente, se cierra sola
   (`verificarCierreRemoto()`, la misma función que ya usa la vista Pendientes — reusada tal cual, no
   duplicada).
2. **Dentro de una solicitud ya abierta** (`abrirDetalle()`, guardado en `DUPLICADOS`): un ítem
   duplicado activo (`esDuplicadoActivo()`) **no cuenta en su bloque real** (General/Pañol/Despacho) ni
   en su comparativa/resumen/informe — pedido explícito del usuario tras la primera versión (que solo
   ponía un ⚠️ al lado del código, sin sacarlo del bloque): "necesitaría que no lo cuente". En vez de eso
   queda apartado en un **pseudo-bloque propio**, el tab **"⚠️ Duplicado (N)"** (`BLOQUE_DUPLICADOS`,
   constante que nunca se guarda en la columna `bloque` real — solo existe como modo de vista), que
   aparece junto a General/Pañol/Despacho solo si hay algo apartado. Ese tab reemplaza toda la vista
   normal por un listado simple (`renderTablaDuplicados()`: Código/Descripción/N° de solicitud/Cantidad/
   "También cargada en") — no tiene sentido invitar proveedores ni cargar precios para algo que todavía
   no se decidió comprar acá, así que esas secciones (`#cot_seccion_invitados_bulk`,
   `#cot_seccion_resumen`) se ocultan mientras el tab esté activo. Repetir el mismo código dos veces
   **dentro de la misma solicitud** (dos partidas distintas del mismo artículo) es normal y no cuenta
   como duplicado — el apartado es solo entre solicitudes distintas.

**Aceptar un duplicado igual (caso excepcional)** — pedido explícito: "SOLO EN CASO EXCEPCIONAL que me
deje aceptarlo". El botón "✅ Aceptar de todas formas" de cada fila del tab Duplicado
(`aceptarDuplicado()`) pide confirmación explícita y, si se acepta, marca
`duplicado_aceptado = true` en `compras_cotizaciones_items` (columna nueva, ver
`sql/017_cotizaciones_duplicado_aceptado.sql`) — desde ese momento el ítem vuelve a contar en su bloque
real como cualquier otro, para siempre (no se resetea solo si la otra solicitud se cierra después).

**"🔁 Quedarme con este" — consolidar en una sola cotización final** (pedido explícito del usuario,
2026-09-29): el caso real es tener el mismo artículo repartido entre esta solicitud y otra(s) más
vieja(s) y querer terminar con **una sola** cotización viva para ese artículo — hasta acá eso eran dos
pasos manuales (aceptar acá + ir a la otra solicitud a buscar ese mismo ítem y marcarlo "No comprar" a
mano). El botón `aceptarYDescartarEnOtras()`, al lado de "✅ Aceptar de todas formas", hace las dos
partes de una: acepta el duplicado en ESTA solicitud (mismo `duplicado_aceptado = true` de siempre) y
además le pone `a_comprar = false` directo en la base al ítem equivalente (mismo `cod_articulo` +
`nro_solicitud`) en cada una de las otras solicitudes listadas en "También cargada en" — sin tener que
abrirlas. Si el mismo `nro_solicitud` estaba repartido en más de una solicitud vieja a la vez (ver la
columna "COT, URG" en la captura del usuario), se descarta en todas de una.

**Aviso cuando el duplicado ya estaba CONFIRMADO en otra parte** (pedido explícito del usuario,
2026-10-25, caso real reportado tal cual pasó): "cargué una solicitud y luego le puse los precios...
la confirmé y resulta que cuando estaba presentando la orden de compra me di cuenta que habían pedido
más material... volví a descargar el listado... y como eso que yo tenía puse confirmar compra, no le
hice la orden de compra, me figuró como pendiente... me volví a traer los mismos materiales de la misma
solicitud que yo ya había en teoría confirmado". El chequeo de duplicados de más arriba
(`buscarDuplicadosEntreSolicitudes()`) filtra a propósito `confirmado = false` — un ítem ya confirmado se
trata como "historial cerrado", no como duplicado activo — así que este caso quedaba completamente
invisible: "confirmado" en esta app solo significa "Compras decidió comprarle esto a este proveedor", no
"ya existe la Orden de Compra real en Tango" (no hay ningún vínculo entre las dos cosas, ver 9.4), así
que si la decisión se revierte en la vida real (acá, porque apareció más material antes de emitir la OC)
el sistema no tiene forma de enterarse solo.

`buscarConfirmadosEnOtrasSolicitudes()` cubre ese agujero — mismo criterio de "comparar por
`nro_solicitud`" que el chequeo de arriba, pero mirando `confirmado = true` en vez de `false`, y **sin**
filtrar por `estado = 'ABIERTA'` de la solicitud vieja (a propósito: confirmar una compra puede cerrar
sola toda una solicitud si no le queda nada más pendiente — `verificarCierreAutomatico()` — aunque nunca
se haya emitido la OC real, así que el cierre tampoco es garantía de que esté todo bien). Se le preguntó
explícitamente al usuario cómo resolverlo una vez detectado — **"solo avisar claro"**, no un botón de
resolución automática tipo "🔁 Quedarme con este" (de arriba) — así que corregir la confirmación vieja
sigue siendo 100% manual, con el ↩️ que ya existía en "Mostrar confirmados". El aviso aparece en dos
lugares:
1. **Al cargar el archivo** (mismo `confirm()` de siempre, un párrafo aparte marcado 🔁 en vez de ⚠️,
   listando solicitud + nombre de la vieja).
2. **Banner persistente en la ficha** (`#cot_confirmados_otras_alerta`, `.alert-box` — mismo estilo que
   ya usan `#app-error-msg`/`#login-error`), `renderAlertaConfirmadosOtras()`, calculado también al abrir
   cualquier solicitud existente (`abrirDetalle()`) — a diferencia del `confirm()` (que se puede pasar
   por alto sin leer del todo), este queda visible mientras la ficha esté abierta, para que el aviso no
   dependa de haberlo leído con atención en el momento exacto de la carga.

**"+ Agregar ítem para cotizar"** (pedido explícito del usuario, 2026-10-15): caso real — material
estructural urgente que Ingeniería necesita pero que no pasó por el pedido formal en Capataz, así que
nunca va a aparecer en ningún Excel importado. El botón, debajo de la tabla comparativa, abre un modal
(`mCOTITEM`/`abrirModalAgregarItem()`/`guardarItemManual()` en `js/modules/cotizaciones.js`) con Código,
Descripción, Detalle (opcional), Cantidad + Unidad (`<select>` fijo KGS/MTS/MT2/LTS/UNI) y OT (opcional)
— un `insert` directo en `compras_cotizaciones_items` con `nro_solicitud = null` (no viene de Capataz) y
`bloque = bloqueActual()`, para que quede en el mismo bloque que se esté viendo (General/Pañol/
Despacho), igual criterio que invitar un proveedor o tildar "Marcar como Pañol/Despacho". De ahí en más
se comporta como cualquier ítem normal (cotizar, elegir ganador, confirmar compra, exportar) — la única
diferencia real es consecuencia directa de no tener `nro_solicitud`, no un caso especial en el código:
**nunca se marca como duplicado entre solicitudes** (ver más arriba) — `claveDuplicado()` es
`it.nro_solicitud`, y `buscarDuplicadosEntreSolicitudes()` ya descarta los ítems sin ese dato, no se
necesitó ningún cambio para que esto funcione bien solo.

El botón se oculta mientras se está viendo el tab "⚠️ Duplicado" (`BLOQUE_DUPLICADOS`, un modo de vista
que nunca se guarda como bloque real — ver 9.4) — agregar ahí no tendría a qué bloque real asignarse.

**Equivalencia en KG al agregar un ítem manual** (mismo pedido, ampliado el mismo día: "necesito que me
deje poner los kg, es decir puse los metros pero debería dejarme poner kg"): el primer diseño del modal
solo tenía una Cantidad + Unidad, que se guardaba siempre como `cant_umc`/`umc` — para un perfil cargado
en MTS, eso dejaba al ítem sin la equivalencia mts↔kg editable de la sección 9.1 (`tieneEquivalencia()`
en `renderTablaComparativa()` la exige: `ums`/`umc` distintos + `cant_ums > 0`), porque un ítem manual
nunca tuvo `cant_ums`/`ums` en absoluto. Ahora, si la unidad elegida es **MTS o MT2** (`UNIDADES_CON_
EQUIVALENCIA_KG` — las únicas con una conversión física real a kg, mismo criterio que "Ajustar a barra
entera"), el modal suma un campo opcional **"Equivalencia en KG"**: si se completa, el ítem se guarda con
`cant_ums`/`ums` = lo tipeado en Cantidad/Unidad y `cant_umc`/`umc` = ese KG / `'KGS'` — exactamente la
misma forma que trae un ítem de Capataz con equivalencia, así que la comparativa ya lo trata igual (dos
cantidades editables, cualquiera de las dos recalcula la otra, "Ajustar a barra entera" disponible). Si
se deja vacío (o la unidad es KGS/LTS/UNI), se guarda como antes — una sola cantidad, sin equivalencia.

**Quitar un ítem agregado a mano** (mismo pedido): como el primer ítem urgente que cargó el usuario para
probar el modal quedó sin esta equivalencia (ya no había forma de agregarla después — la comparativa solo
ofrece *editar* `cant_ums`/`cant_umc` cuando `tieneEquivalencia()` ya es cierto desde el alta), hacía
falta poder borrarlo y volver a cargarlo bien. La columna "N° Sol." muestra "–" para cualquier ítem sin
`nro_solicitud` (siempre un ítem agregado a mano, nunca uno de Capataz) junto a un botón 🗑️
(`borrarItemManual()`) que pide confirmación y hace un `delete` real en `compras_cotizaciones_items` (sus
precios cargados se van solos por `on delete cascade`, ver 9.3). Es exclusivo de los ítems manuales a
propósito — uno importado de Capataz no se borra nunca desde acá, tiene su propio circuito ("No comprar"
si no hace falta, ver 9.2 punto 2).

**Editar un ítem agregado a mano** (pedido explícito del usuario, mismo día, tras olvidarse de cargarle
la OT a uno real: "quiero que además de borrar pongas para editar"): borrar y volver a cargar todo de
cero por un campo mal puesto era demasiado para un error chico. El botón ✏️, al lado del 🗑️, abre el
mismo modal `mCOTITEM` pero en **modo edición** (`abrirModalEditarItem()`/`ITEM_EDITANDO_ID` en
`js/modules/cotizaciones.js` — una variable de módulo en vez de duplicar el formulario: `null` = modo
"agregar", un id = modo "editar"), precargado con los valores actuales — incluida la equivalencia en KG
si el ítem ya la tenía (`tieneEquiv = item.ums && item.cant_ums != null`, mismo criterio que
`tieneEquivalencia()` en la comparativa). `guardarItemManual()` queda compartida entre altas y
ediciones: arma `camposCantidad` una sola vez (igual lógica de siempre) y al final hace `update` en vez
de `insert` si `ITEM_EDITANDO_ID` está seteado — sin tocar `bloque`/`nro_solicitud`/`t_comp`, que no se
editan desde este modal. También sirve para el caso de "Le faltan los KG, se los quiero poner": abrir un
ítem MTS/MT2 ya cargado sin equivalencia y completar el campo "Equivalencia en KG" que antes solo
aparecía al crear.

**Los ítems agregados a mano quedan siempre al final de la lista** (mismo pedido: "necesito que todo lo
que agregue quede último"): `itemsVisibles()` ordenaba todo alfabéticamente por descripción sin distinguir
el origen, así que un ítem urgente recién cargado podía aparecer intercalado en cualquier parte de la
tabla según su nombre. Ahora el criterio de orden es primero "¿tiene `nro_solicitud`?" (los de Capataz
antes, los manuales después) y recién dentro de cada grupo, alfabético como siempre — así lo que se va
agregando queda junto, al pie de la tabla, fácil de encontrar. Aplica también a `exportarParaCotizar()`
(reusa `itemsVisibles()`, igual que siempre) pero no a la vista global "Pendientes (todas)" ni a su propio
export (`exportarParaCotizarPendientes()`), que ordenan con su propia lógica aparte (ver 9.5).

**Marcar un precio como "alternativo"** (pedido explícito del usuario, 2026-10-15, viendo el modal de
carga enfocada por proveedor — ver punto 6): caso real — un proveedor cotizó una medida/spec distinta a
la pedida (ej. otro espesor de chapa), pero el usuario igual quiere comparar ese precio contra el resto:
"quiero comparar los precios contra otros proveedores". El botón 🔀 al lado de cada precio ya cargado
(`toggleAlternativoPrecio()` en `js/modules/cotizaciones.js`, disponible tanto en la comparativa como en
el modal `mCOTPROV`) marca `alternativo = true` en `compras_cotizaciones_precios` y pide una nota corta
de qué es distinto (ej. "cotizó 3/16 en vez de 1/4"). **Primera versión con `prompt()` nativo** (mismo
criterio que `crearGrupo()` en Proveedores — un solo campo opcional, no parecía justificar un modal
propio), **cambiada el mismo día** a pedido explícito del usuario ("podés hacer una ventana más
atractiva") por el modal `mALTERNATIVO` (`abrirModalAlternativo` inline en `toggleAlternativoPrecio()`/
`confirmarAlternativo()`), que sigue el mismo diseño que el resto de los modales del tablero en vez del
cuadro gris del navegador. Marcarlo es **solo un aviso visual** — borde/fondo amarillo en la celda y la
nota debajo si se cargó — y **no saca nada del cálculo**: sigue participando en `cheapestForItem()`
(resaltado de más barato), en el "Resumen por proveedor" y en el informe de reparto exactamente igual que
cualquier otro precio, a propósito, porque el usuario pidió poder seguir comparándolo, no excluirlo. Solo
se puede marcar un precio ya cargado (una celda vacía no tiene nada que marcar); **desmarcarlo es directo,
sin modal** (mismo criterio que "🔄 Volver a automático" en el ganador — la nota solo hace falta al
activar la marca).
`compras_cotizaciones_precios.alternativo`/`nota_alternativo` (ver
[`sql/027_cotizaciones_precio_alternativo.sql`](sql/027_cotizaciones_precio_alternativo.sql)) no se
tocan en el `upsert` de `guardarPrecio()` (solo manda `item_id`/`proveedor_id`/`precio_unitario`/
`moneda`) — Postgres conserva el resto de las columnas en un `ON CONFLICT DO UPDATE` parcial, así que
corregir el precio de una celda ya marcada alternativa no le borra la marca sola.

**Autocomplete de "Descripción" contra el catálogo** (mismo pedido, 2026-10-15, ampliado: "que si
escribo busque el nombre exacto"): tipear en el campo Descripción busca entre los artículos ya conocidos
por el tablero (código y descripción, acento/case-insensitive vía `norm()`) y, al elegir uno, completa
Código + Descripción + Unidad de una — mismo patrón visual `.ac-box`/`.ac-item` que ya usa el buscador de
proveedores para invitar (ver 9.2 punto 5), reusado tal cual. El catálogo (`cargarCatalogoArticulos()`)
se arma combinando `compras_stock_saldos` y `compras_materot_items` (código/descripción/unidad, ambos
vienen de Capataz — no hace falta clasificar nada nuevo ni mantener una tabla aparte); Stock pisa encima
de Materiales OT porque su `unidad_medida` es la fuente más directa, sin derivar nada, pero ninguna de
las dos fuentes es "más correcta" para la descripción en sí. Se carga **lazy** (recién la primera vez que
se abre el modal, no en cada visita a la ficha) y se cachea en el módulo — es un catálogo de miles de
artículos, no tiene sentido traerlo si nunca se usa el buscador. Si ninguna de las dos fuentes responde,
el formulario sigue funcionando igual (sin sugerencias) — el campo siempre admite texto libre, por si el
artículo urgente todavía no apareció en ningún Stock/Materiales OT cargado.

**Aviso ANTES de guardar un precio sospechoso** (caso real del usuario, 2026-11-03): varios perfiles/
chapas (`AN13/4M1/8`, `CH1/2F24`, `CUADR1/2AE1010`, `PERUPN120`, `PERUPN260`, `PERW250X17.9`,
`PERW31021F-36`, además de `JUNT20AIS316` de otro proveedor, este último ya **confirmado**) quedaron
cargados el 30/10/2026 con el selector de moneda dejado en "$" (ARS) en vez de "U$S" — mismo número
tipeado, pero sin cambiar el selector del encabezado esa sesión completa (ver 9.2 punto 6). El resultado:
un precio real de ≈U$S 1,20/kg quedaba guardado como "$1,20 ARS", que convertido daba ≈U$S 0,0008 — y
la celda de "💡 Estimar gasto"/la variación de 9.7 mostraban un número absurdo ("+155.900%") que pasó
desapercibido durante días. Se corrigieron los 14 precios afectados a mano (reetiquetar `moneda` de ARS
a USD sin tocar `precio_unitario`, verificado antes contra `compras_cotizaciones_precios` por API) y el
usuario pidió una regla que "saque estos errores" en vez de confiar en notar el aviso pasivo de 9.7.

`precioEsPlausible()` en `js/modules/cotizaciones.js`, llamada desde `guardarPrecio()` (el único punto de
guardado compartido por la comparativa y el modal `mCOTPROV`, ver 9.2 punto 6 — **no** se sumó a
"Pendientes (todas)"/`guardarPrecioPendiente()`, mismo alcance que ya se decidió para el aviso de 9.7)
interrumpe con un `confirm()` **antes** de guardar, en dos casos:
1. **Moneda atípica para ese proveedor**: `monedaHabitualProveedores()` cuenta, para todo el historial de
   `compras_cotizaciones_precios` (cacheado una vez por sesión, no por ficha), qué moneda usa cada
   proveedor — si el 80%+ de sus precios (con al menos 5 cargados) está en una moneda y el precio nuevo
   se está por cargar en la otra, avisa. Es la regla que pidió el usuario explícitamente ("aceros coco
   siempre me cotiza en dólares").
2. **Variación extrema vs. historial** (mismo dato que ya usa el resaltado pasivo de 9.7,
   `historialParaComparar()`, sin agregar ninguna consulta nueva): si el precio convertido a USD es más
   de 20 veces más caro o más barato que la última cotización conocida de ese artículo, avisa — un umbral
   que 9.7 **no** tiene a propósito (ahí cualquier variación real se muestra, sin umbral de negocio) pero
   acá sí hace falta uno para no interrumpir con cada variación de precio real, solo con las que huelen a
   error de carga (moneda equivocada, coma/punto corrido).

Cancelar el `confirm()` no guarda el precio (mismo criterio que "Precio inválido": se avisa con un toast
y se corta ahí, sin re-pintar la tabla) — el usuario puede corregir el valor/moneda y volver a intentar.
Un proveedor sin costumbre de moneda clara (menos de 5 precios históricos, o mezcla pareja de las dos)
no dispara el primer chequeo — no se inventa una costumbre que todavía no existe.

### 9.3 Modelo de datos — `sql/013_cotizaciones.sql` + `sql/014_cotizaciones_bloques.sql` + `sql/015_cotizaciones_confirmado.sql` + `sql/016_cotizaciones_condicion_pago.sql` + `sql/017_cotizaciones_duplicado_aceptado.sql` + `sql/018_articulos_largo_barra.sql` + `sql/027_cotizaciones_precio_alternativo.sql`

Cinco tablas (ver `sql/schema.sql` para el estado final), sin RLS (mismo criterio que el resto de
`compras_*`):

- `compras_cotizaciones` — la solicitud en sí: nombre, fecha, estado (`ABIERTA`/`CERRADA` — un flag
  simple para filtrar, no bloquea edición al cerrarla; se pone en `CERRADA` con el botón manual o solo,
  cuando no queda ningún ítem a comprar sin confirmar, ver 9.2 punto 9).
- `compras_cotizaciones_items` — una fila por artículo del Excel importado, con `a_comprar`, `bloque`
  (columna de texto pero en la práctica solo tres valores: `''` = "General (sin dividir)" antes de
  clasificar, `'Pañol'` o `'Despacho'` — el usuario confirmó que la división es siempre esa, así que la
  UI ofrece un select fijo + dos botones en vez de texto libre, ver 9.2), el vínculo al ganador
  (`ganador_proveedor_id` + `ganador_manual`, ver 9.2) y `confirmado` (compra ya decidida a ese
  proveedor — se oculta de la comparativa, ver 9.2 punto 9). `duplicado_aceptado` (ver 9.2, aviso de
  duplicado entre solicitudes) es la excepción explícita a mano para un ítem que se decidió cotizar/
  comprar también acá a pesar de estar duplicado en otra solicitud abierta.
- `compras_cotizaciones_proveedores` — la lista de proveedores invitados, **por bloque**: un proveedor se
  invita a un bloque puntual de la solicitud, no a toda la solicitud entera (`unique(cotizacion_id,
  proveedor_id, bloque)` — permite invitar al mismo proveedor a más de un bloque si hiciera falta).
  Decisión tomada con el usuario: se invita una lista fija a mano por bloque, no se sugiere
  automáticamente por rubro/grupo de Proveedores (ver 9.4). `condicion_pago` (texto, ver 9.2 punto 10)
  también vive acá, no por ítem/precio — es una condición del bloque completo con ese proveedor.
- `compras_cotizaciones_precios` — el precio cargado por cada proveedor invitado para cada artículo
  (`unique(item_id, proveedor_id)`, sin columna de bloque propia — se resuelve solo, porque el `item_id`
  ya define a qué bloque pertenece), con su propia `moneda` (aunque la UI la fija por columna, ver 9.2).
  `alternativo`/`nota_alternativo` (ver 9.2, "Marcar un precio como alternativo") marcan una cotización
  en otra medida/spec sin excluirla de ningún cálculo — es solo un aviso visual.
- `compras_articulos_largo_barra` — `cod_articulo` como PK (un largo de barra por artículo, igual
  criterio que `compras_articulos_grupo`), independiente de cualquier solicitud puntual: cargado una vez
  para un artículo, queda disponible para cualquier otra cotización futura que tenga ese mismo artículo
  (ver 9.1, "Ajustar a barra entera").

### 9.4 Decisiones tomadas y alcance actual

- **La solicitud se divide en "bloques" — siempre Pañol o Despacho**: nació de un caso real — una misma
  solicitud casi siempre mezcla artículos que en la práctica cotizan proveedores completamente distintos
  (ej. lo que confirma Pañol lo cotiza un proveedor, lo que confirma Despacho otro; "eso va a pasar
  siempre o en la mayoría de los casos", palabras del usuario). El usuario confirmó explícitamente que la
  división **siempre** es esa (no un texto libre variable) — por eso, en vez de un input de texto, la UI
  tiene tres botones fijos ("🏷️ Marcar como Pañol" / "🏷️ Marcar como Despacho" / "↩️ Quitar bloque") sobre
  los ítems tildados (tocar y arrastrar). Los tres bloques posibles son siempre los mismos (General/
  Pañol/Despacho, hardcodeados en el JS, no se pueblan desde ninguna tabla), pero arriba de la tabla se
  muestran como **tabs** en vez de un `<select>`, y **el tab de un bloque aparece si tiene algún ítem O
  algún proveedor invitado** (`poblarTabsBloque()`) — pedido explícito del usuario, para no ver
  "Despacho" vacío en una solicitud que todavía no se dividió; en cuanto se etiqueta el primer ítem con
  ese bloque, su tab aparece solo. **Bug real corregido (2026-09-03):** al principio el tab solo se
  fijaba en si el bloque tenía ítems — si se reetiquetaban TODOS los ítems de "General" a "Despacho", el
  tab de General desaparecía junto con los proveedores que se le habían invitado ahí, sin ítems de por
  medio, dejándolos invisibles para siempre (el usuario lo reportó como "tengo proveedores pero no
  aparece ninguno" — la lista mostraba 5 invitados en total mientras Despacho, el único tab visible, no
  tenía ninguno). Por eso ahora también cuenta los proveedores invitados a la hora de decidir qué tabs
  mostrar, no solo los ítems. El bloque filtra tanto las filas visibles como la lista de proveedores
  invitados/columnas de precio, así cada bloque funciona como su propia mini-cotización dentro de la
  misma solicitud. Retaguear un ítem a otro bloque le resetea el ganador
  (`ganador_proveedor_id`/`ganador_manual`), porque el proveedor ganador del bloque viejo puede no estar
  invitado al bloque nuevo.
- **Invitación individual o escalonada por grupo** (actualizado 2026-10-07): se conserva el autocomplete
  para invitar de a uno. Por grupo, `Invitar preferidos` agrega al bloque actual solo los Preferidos;
  `Sumar proveedores...` permite ampliar después con Activos/Alternativos. Siempre excluye Suspendidos
  y evita duplicar los ya invitados. El filtro de
  rubro de artículos (`cot_f_grupo`) sigue siendo independiente: filtra filas, mientras la agenda arma
  la lista de participantes.
- **Sin envío de mail todavía**: el módulo no manda nada a los proveedores — invitar es solo un registro
  interno. El email del contacto (Proveedores, sección 7.2) sigue disponible por si más adelante se arma
  un envío real.
- **Confirmar compra por proveedor, no por ítem individual**: se evaluó un checkbox de confirmar por
  fila, pero el caso real del usuario es "ya le compré a este proveedor" como decisión de bloque
  completo — un botón por tarjeta en el resumen es más rápido que tildar ítem por ítem. Confirmar no
  exige que ese proveedor haya sido el más barato (el usuario puede tener mínimos de compra u otros
  motivos para comprarle igual, mismo espíritu que `ganador_manual`).
- **El cierre automático de la solicitud es reversible**: se decidió que se cierre sola (no solo avisar)
  cuando no queda nada sin confirmar, para no depender de que el usuario se acuerde de tocar "Cerrar
  solicitud" — pero sigue siendo un simple `estado`, no un lock: se puede reabrir con el mismo botón de
  siempre si hace falta corregir algo después.
- **Sin vínculo con Orden de Compra ni con Nota de Pedido todavía**: elegir un "ganador" por artículo no
  genera ninguna OC/NP automáticamente — es una decisión registrada, el paso de comprar de verdad sigue
  siendo manual (Tango o una Nota de Pedido aparte). Podría conectarse más adelante si hace falta.
- **`Cotizar.xlsx`** (el archivo de ejemplo real que se usó para diseñar el parseo) queda en la raíz del
  repo pero en `.gitignore` — tiene datos reales de compras/proveedores/precios, mismo criterio que
  `Excels/` (ver 5.5/6.5).

### 9.5 Vista global: "Pendientes (todas)"

Nace de un caso real del usuario (2026-09-28): tenía varias solicitudes abiertas ("Nuevo URG 1",
"Pañol", "COT", "URG", "Varias OT") pidiendo el mismo artículo (metal desplegado) cada una por
separado, y como nunca es demasiada cantidad en ninguna solicitud puntual, terminaba sin cotizarse en
ninguna — nadie lo notaba junto. Es un segundo sub-ítem de nav dentro de Cotizaciones (`cot-pendientes`,
"🌐 Pendientes (todas)"), que junta **todos** los ítems `a_comprar=true`/`confirmado=false` de **todas**
las solicitudes `ABIERTA`, agrupados por `cod_articulo`, para invitar proveedores/cargar precios/elegir
ganador **una sola vez por artículo** en vez de solicitud por solicitud.

**No es una tabla ni un estado paralelo** — cada acción de esta vista escribe directo sobre las mismas
filas de `compras_cotizaciones_items`/`compras_cotizaciones_proveedores`/`compras_cotizaciones_precios`
que ya usa la ficha individual de cada solicitud (pedido explícito del usuario: "que si modifico algo
en ese global de pendientes me modifique... las solicitudes individuales"). Por eso:

- **Cargar un precio para un artículo acá** (`guardarPrecioPendiente()`) escribe el mismo
  `precio_unitario`/`moneda` en `compras_cotizaciones_precios` para **todos** los `item_id` que tengan
  ese `cod_articulo` entre las solicitudes pendientes — un solo número por proveedor y artículo, sin
  importar en cuántas solicitudes esté repartida la cantidad.
- **Invitar un proveedor acá** (`invitarProveedorGlobal()`) inserta una fila en
  `compras_cotizaciones_proveedores` para **cada** par (solicitud, bloque) que tenga algo pendiente en
  ese momento (`upsert` con `ignoreDuplicates`, por si ya estaba invitado a alguno) — necesario para que
  ese proveedor aparezca como columna de verdad al abrir después cualquiera de esas solicitudes
  puntuales, no solo acá.
- **Elegir un ganador para un artículo** (`setGanadorGrupo()`) actualiza `ganador_proveedor_id` +
  `ganador_manual=true` en **todos** los ítems de ese artículo entre solicitudes. Si alguno de esos
  ítems ya tenía un ganador elegido a mano desde antes (en su propia solicitud, previo a esta vista) y
  no coincide con el resto, la fila se marca **"⚠️ ya tenía ganadores distintos"** en vez de inventar
  cuál vale — el usuario elige uno para unificarlos. Mientras ningún ítem del grupo tenga ganador
  todavía, sigue sugiriendo el más barato solo, igual que la comparativa normal.
- **"✅ Confirmar compra" por proveedor** (`confirmarCompraPendienteProveedor()`, pedido explícito del
  usuario — no quedó solo en cotizar/elegir ganador) marca `confirmado=true` en todos los ítems que ese
  proveedor ganó, **en todas las solicitudes que correspondan a la vez** — a diferencia del botón
  homónimo dentro de una ficha puntual, que solo toca esa solicitud. Después de confirmar, cada
  solicitud afectada se revisa con `verificarCierreRemoto()` (mismo criterio que
  `verificarCierreAutomatico()`, incluida la exclusión de duplicados vía `buscarDuplicadosEntreSolicitudes()`
  — no reimplementado, reusado tal cual) para cerrarse sola si ya no le queda nada pendiente.

**Deduplicado de solicitudes de Capataz repetidas**: si el mismo `nro_solicitud` de Capataz aparece en
más de una solicitud abierta (el caso ya cubierto por el tab "⚠️ Duplicado" dentro de cada ficha, ver
9.2), acá se resuelve igual — cuenta una sola vez, la de la solicitud más vieja, salvo que ya se haya
aceptado explícitamente (`duplicado_aceptado`). Confirmado con el usuario (2026-09-28): sumar todas las
apariciones sin filtrar hubiera inflado la cantidad a cotizar de un pedido de Capataz cargado dos veces
por error.

**Alcance de esta primera versión** — decisiones tomadas para no sobre-extender la vista:
- La **Cantidad** que se ve es de solo lectura (la suma de lo pedido en cada solicitud de origen,
  desglosada al desplegar la fila) — corregirla (ej. redondeo a barra entera) se sigue haciendo en la
  solicitud individual donde corresponda esa partida puntual.
- No hay filtro de rubro ni de bloque acá (a propósito, para no repetir toda la UI de una ficha) — solo
  un buscador de texto por código/descripción (`cotp_f_q`).
- El detalle desplegable de cada fila ("De dónde viene") lista cada solicitud/bloque de origen con su
  cantidad y N° de solicitud de Capataz, para poder rastrear de dónde sale el total sin tener que
  adivinar.

**Exportar para cotizar** (`exportarParaCotizarPendientes()`, mismo botón/nombre que la ficha
individual, ver 9.2): mismo layout de columnas (N° Sol./Código/OT/Descripción/Detalle/Cantidad/Unidad/
Equivalencia/Unidad), respetando el buscador `cotp_f_q` — la diferencia es que acá cada fila es un
artículo agrupado entre varias solicitudes, así que **N° Sol.** y **OT** juntan los distintos valores de
origen separados por coma (puede haber más de uno) y Cantidad/Equivalencia son el total pendiente
sumado, no el de una ficha puntual.

### 9.6 Historial de precios por artículo

Pedido explícito del usuario (2026-10-26): "algo que me ayude a comparar los precios históricos y ver
cuándo varían... un historial de precios de un artículo, cuántas veces me lo cotizaron, en qué fecha y
cuánto valían". Antes de construir nada se verificó con datos reales que no hacía falta ninguna tabla
nueva: el artículo `CH1/4A`, por ejemplo, ya tenía 8 cotizaciones cargadas entre 6 solicitudes distintas
(27/08 a 24/09/2026), con precios de U$S 1,13 → 1,002 → 1,04 → 1,11 según proveedor y fecha — toda esa
historia ya vive en `compras_cotizaciones_items` + `compras_cotizaciones_precios` + `compras_cotizaciones`
(precio, moneda, proveedor, fecha de creación de la solicitud), solo que hasta ahora nunca se había
mirado agrupada por `cod_articulo` en vez de por solicitud.

**Dónde vive** (preguntado explícitamente al usuario, tres puntos, las tres respondidas con la opción
recomendada): es una tercera sub-vista dentro del grupo de nav **Cotizaciones** ("📈 Historial de
precios", `cot-historial`, junto a "Solicitudes" y "Pendientes (todas)"), no un módulo de nav propio —
a diferencia de OT/Consolidado (paneles de panorama, pensados para "trabajarlos desde ahí" todo el día,
por eso sí se promovieron a su propio grupo), esto es una herramienta de **consulta puntual de un solo
artículo a la vez**, más parecida a "Pendientes (todas)" (9.5): otra forma de mirar los mismos datos de
Cotizaciones. Sin tablas propias — mismo criterio que OT/Materiales OT/Consolidado.

### Cómo se usa

Un buscador (`coth_buscar`, mismo `.ac-box`/`.ac-item` que "+ Agregar ítem para cotizar", ver 9.2) por
código o descripción. **Sugiere solo artículos que ya tienen al menos un precio cargado** — corregido
2026-12-07, caso real del usuario: el buscador usaba el mismo catálogo general que "+ Agregar ítem"
(`cargarCatalogoArticulos()`, todo lo que aparece en Stock/Materiales OT, miles de artículos) y al
tipear por ejemplo "Perfil" sugería todos los perfiles del catálogo, la mayoría sin ninguna cotización
cargada todavía ("no todos los perfiles los cotiza de una vez... quisiera que solamente me filtre y me
traiga los que tienen precio"). `cargarCodigosConPrecio()` arma un set aparte, directo desde
`compras_cotizaciones_items` + `compras_cotizaciones_precios` (solo códigos con al menos una fila de
precio, de cualquier proveedor/solicitud) — el catálogo general sigue siendo el que usa "+ Agregar ítem
para cotizar", donde sí tiene sentido sugerir cualquier artículo conocido se haya cotizado o no. Al
elegir un artículo, `buscarHistorialPrecios()` trae **todas** las filas de
`compras_cotizaciones_precios` para ese `cod_articulo` (de cualquier proveedor invitado, haya ganado o
no, esté o no confirmada la compra — pedido explícito del usuario, "todas las cargadas") y arma:

- **KPIs**: veces cotizado, última cotización (precio + fecha + proveedor), variación % vs. la cotización
  anterior (rojo si subió, verde si bajó), mín.–máx. en USD, cantidad de precios "sin T.C. de su fecha".
- **Gráfico de línea** (Chart.js) — precio en USD a lo largo del tiempo, **un color por proveedor**
  (primer gráfico multi-serie del tablero por entidad — hasta ahora todos los charts eran de una sola
  serie; paleta fija de 10 colores cíclica, `PALETA_HISTORIAL`), para poder ver de un vistazo si un
  proveedor puntual viene subiendo o si la variación es solo por cambiar de proveedor.
- **Tabla** (más reciente primero): Fecha / Solicitud / Proveedor / Precio (en su moneda original) / ≈ USD
  / Estado (badges "Ganador"/"Confirmado"/"🔀 Alternativo", reusando los mismos criterios que ya existen
  en la comparativa — ver 9.2).

**La fecha de cada precio es la de creación de la SOLICITUD** (`compras_cotizaciones.created_at`), no la
de confirmación de compra — a propósito: acá importa "cuándo me cotizaron esto", no "cuándo se terminó
comprando" (eso es un caso de uso distinto, ya resuelto en Materiales OT → Costo con `confirmado_en`, ver
13.12) — y está disponible para **cualquier** precio cargado, no solo los confirmados, que es justo lo
que hacía falta para "todas las cargadas".

**Conversión a USD con el dólar del día de CADA cotización** (tercer punto preguntado al usuario, mismo
mecanismo que Materiales OT 13.12, `obtenerDolarEnFecha()` en `js/utils.js`): un precio en ARS se divide
por el dólar oficial vigente esa fecha exacta (o la más cercana hacia atrás si cae en fin de semana/
feriado); uno en USD se usa tal cual. Pedido explícito del usuario — "para que puedas tomar como
referencia" la variación real sin que la inflación en pesos la tape. Sin tipo de cambio para esa fecha
(ej. anterior a 2011, el arranque de la serie), el precio queda marcado **"⚠️ sin T.C."** en la tabla y
se excluye de los KPIs/gráfico (que solo promedian/grafican lo convertible) — no se inventa una
conversión.

Un precio marcado **alternativo** (otra medida/spec, ver 9.2) se sigue mostrando en la tabla y en el
gráfico — no se excluye, mismo criterio que el resto del tablero ("no inventar, mostrar todo real, avisar
sin ocultar") — solo se distingue con el badge 🔀 y su nota.

**Acceso directo desde donde ya se está mirando el artículo** (pedido explícito del usuario,
2026-10-30: "cotizo la chapa pero resulta que ya me la cotizaron un montón de veces... podemos agregar un
botón que me permita eso? o que yo pueda tocar un artículo y me traiga todos los que la cotizaron y a
cuánto?"): hasta acá había que entrar a "📈 Historial de precios" y buscar el código a mano. Un botón
**"📈"** junto al código de cada artículo — en la comparativa de una solicitud, en el modal `mCOTPROV`
(carga enfocada por proveedor) y en "🌐 Pendientes (todas)".

**Se abre en un modal aparte, sin navegar** (corregido 2026-12-07, caso real del usuario cargando
precios de VAZQUEZ HNOS: "quisiera que cuando toque en el circulo rojo para ver el precio historico me
abra una ventana emergente y no me saque de la cotización"). La primera versión (`irAHistorialArticulo()`)
navegaba a la sub-vista de página completa (simulando el click del nav), lo que sacaba al usuario de la
comparativa que estaba armando — para retomarla había que volver a "Solicitudes" (`COT_ACTUAL` no se
perdía, pero igual era un viaje de ida y vuelta). Ahora `abrirHistorialModal()` abre el modal
`mHISTORIALART` (mismo contenido — KPIs, gráfico, tabla — reusando `renderHistorialPrecios()` con un
parámetro de prefijo de ids: `'coth'` para la sub-vista de página completa, `'mhist'` para este modal) y
se apila sobre lo que ya esté abierto (la comparativa o el modal `mCOTPROV`) sin cerrar nada —
el stack de modales de `js/modal-motion.js` ya soporta modales superpuestos (Esc cierra el de más
arriba). El botón desde "📈 Buscar proveedor" en Órdenes de Compra (ver 5.6) es un caso distinto y
sigue navegando de verdad a esta sub-vista — tiene sentido ahí porque el usuario viene de OTRO módulo,
no está "en medio de" nada acá.

### 9.7 Aviso de variación vs. historial al cargar un precio (en la comparativa)

Pedido explícito del usuario, mismo día que 9.6: "cuando cargue los precios quisiera que busque entre el
historial y me diga cuando haya variaciones... cotizo un perfil de una medida y resulta que varía en 0.10
USD, quisiera que me diga antes valía esto y ahora vale esto, aumentó un tanto %". Se le preguntó si
quería esto también en "Pendientes (todas)" (eligió que no, **solo en la ficha de una solicitud** — tanto
en la comparativa normal como en el modal de carga enfocada por proveedor, `mCOTPROV`) y cómo mostrarlo:
en vez de un toast con un umbral mínimo, pidió explícitamente que la celda donde se tipea el precio se
pinte de un color llamativo — **naranja si subió, verde si bajó** — contra una cotización anterior, con
el detalle de cuándo y cuánto valía.

**Carga única al abrir la ficha** (`cargarHistorialParaComparar()` en `js/modules/cotizaciones.js`,
llamada desde `abrirDetalle()`): trae, para todos los `cod_articulo` de la solicitud, el precio más
reciente cargado en **cualquier OTRA** solicitud (se excluye la propia) — mismas tablas que el Historial
de precios (9.6), sin tabla propia. Se cachea en memoria (`HISTORIAL_COMPARAR`, `cod_articulo` →
precios ordenados por fecha descendente) para no consultar de nuevo con cada tecla tipeada.

**Contra qué se compara un precio nuevo** (`historialParaComparar()`): preferentemente el más reciente
del **mismo proveedor** para ese artículo — es la comparación más justa ("¿este proveedor subió?"); si
ese proveedor nunca lo cotizó antes, se cae al más reciente de **cualquier otro** (la notita aclara
"otro proveedor" en ese caso, para no confundir "subió este proveedor" con "cambié de proveedor y salió
más caro").

**Todo en USD** (mismo criterio que 9.6/13.12): un precio en USD se usa tal cual; uno en ARS se convierte
con el mismo campo **"Tipo de cambio"** que ya está arriba de la tabla (`tipoCambioActual()`, precargado
solo con el dólar oficial de hoy, ver `precargarTipoCambio()`) — sin ese campo cargado, una celda en
pesos no tiene con qué compararse (no se inventa una conversión), simplemente no muestra nada.

**Dónde se ve**: la celda de precio (`<input class="cot-precio-input">`/`<input class="cotprov-precio-input">`)
se pinta con `.cot-precio-subio` (borde/fondo naranja) o `.cot-precio-bajo` (borde/fondo verde) — clases
separadas de `.cot-precio-min` (la celda más barata de la fila, que sigue siendo su propio resaltado
verde independiente a nivel `<td>`, no del input: las dos cosas pueden coincidir o no en la misma celda
sin pisarse). Debajo del input, una línea chica muestra "▲ +10,6% vs 23/09/2026" (o "▼" si bajó), con un
tooltip con el precio y la fecha exactos. El umbral de ±0,05% es solo para no resaltar ruido de redondeo
del tipo de cambio — no un piso de "variación relevante": cualquier variación real se muestra, suba o
baje, sin umbral de negocio (pedido explícito del usuario).

## 10. Módulo: OT `[RETIRADO — fusionado con Materiales OT, ver sección 13]`

> **Fusionado el 2026-11-06.** Pedido explícito del usuario: "quiero que borres el módulo OT y a este que
> se llama materiales OT le pongas OT y que sea el nuevo OT, teniendo en cuenta que presentan la misma
> información nada más que el materiales OT es mil veces más completo". El módulo **OT** (descrito más
> abajo, histórico) y **Materiales OT** (sección 13) perseguían la misma idea — gasto por orden de
> trabajo — pero de dos fuentes distintas: OT leía `compras_cotizaciones_items.n_ot` (solo cubre lo que
> pasó por una solicitud de Cotizaciones, sin Cotizado/Planificado/Solicitado/Asignado/Recibido/
> Entregado, sin presupuesto, sin horas); Materiales OT lee el export dedicado de Capataz y además ya
> tenía el cruce de costo con Cotizaciones, el presupuesto por artículo y las horas de Capataz (ver
> 13.9-13.13) — estrictamente un superconjunto. Se borró `js/modules/ot.js` entero, se sacó su grupo de
> nav ("🏷️ OT", `nav-ot`) y sus dos secciones (`s-ot-dash`/`s-ot-cards`) de `index.html`, y el grupo de
> nav de Materiales OT (`nav-materot`, sin cambiar su `id` ni el `key` `'materot'` de `MODULOS_APP` en
> `js/utils.js` — un perfil restringido a `materot` sigue funcionando igual) pasó a mostrarse como
> "🏷️ OT" (reusando el ícono que tenía el módulo viejo). Las secciones internas se siguen llamando
> `materot-dash`/`materot-cards`/`materot-grupos` — invisible para quien usa el tablero, no hacía falta
> tocarlo para cumplir el pedido y tocarlo hubiera sido mucho más riesgo (relaciones `compras_usuarios.
> modulos_habilitados` ya guardadas, etc.) sin ningún beneficio real.
>
> De lo que tenía el OT viejo y Materiales OT todavía no mostraba, se incorporaron al Dashboard de
> Materiales OT (ver 13.5/13.14) las dos cosas genuinamente nuevas: un **monto en dólares** (el Dashboard
> de Materiales OT era 100% kg/calidad de carga, sin un solo número de plata — un vacío real para
> presentarle esto al directorio, ver 13.14) y una **evolución mensual** del gasto. El resto de las
> secciones de abajo (10.1-10.5) quedan como **referencia histórica** de cómo funcionaba el módulo
> retirado, no para reimplementarse — toda esa lógica no se portó porque no era superconjunto de nada
> (ver el chequeo `esOT1()`, que SÍ convendría evaluar si hace falta en Materiales OT más adelante — no
> se agregó ahora porque no se pidió y "OT1" no se detectó como un problema real en los datos de
> Materiales OT todavía).

### 10.1 De dónde sale el dato

El número de OT **no sale de Tango** — `compras_oc_lineas` (el export de OC de Tango, sección 5) no trae
ningún campo de OT — sino de la columna `N_OT` que ya trae el export de Capataz con el que se arma cada
solicitud de **Cotizaciones** (sección 9.1), guardada en `compras_cotizaciones_items.n_ot`. Por eso el
seguimiento por OT solo puede cubrir lo que pasa por una solicitud de Cotizaciones — no las compras que
van directo por Tango sin pasar por acá. El usuario lo aceptó como punto de partida ("me gustaría que
todas las OC tengan una OT asignada pero tendría que ver...") en vez de esperar a tener OT en el 100% de
las compras; también aclaró que **"OT1" es un cajón para compras de planta en general**, no un trabajo
puntual. Al principio el módulo no le daba ningún tratamiento especial (era una OT más, que concentraba
más monto que el resto a propósito) pero el usuario pidió después excluirla del desglose por OT
(2026-09-03) — mezclada con las OT reales no sirve para comparar. `esOT1()` en `js/modules/ot.js`
descarta cualquier ítem cuyo `n_ot` normalice a "1" (con o sin ceros a la izquierda) antes de agruparlo
(`agruparPorOT()`), así que no aparece ni en "Por OT" ni en el Ranking ni cuenta para "OTs con datos" —
sus ítems siguen sumando igual en los KPIs/dona combinados del Dashboard, que no pasan por esa
agrupación por OT.

### 10.2 La idea central: distinguir comprado de asignado de stock

El pedido explícito del usuario fue diferenciar, dentro de cada OT, **qué se compró de verdad** de **qué
se cubrió con stock existente** (el "purgado" que se hace en cada solicitud de Cotizaciones marcando
ítems "No" porque ya hay — ver 9.2 punto 2), en vez de mezclar ambos en un solo total. `clasificarItemOT()`
en `js/modules/ot.js` clasifica cada ítem en tres orígenes:

- **`comprado`** — `a_comprar = true` y tiene un ganador elegido. Suma cantidad (en su unidad real,
  kg/lts/uni, sin convertir) y monto por moneda (mismo criterio de Cotizaciones de no mezclar ARS/USD en
  una misma suma, ver 9.2 punto 7).
- **`stock`** — `a_comprar = false` (ya había stock). Suma cantidad en su unidad real pero **nunca monto**
  — no se le compra a nadie.
- **`pendiente`** — `a_comprar = true` pero todavía sin ganador elegido. No cuenta en ninguno de los dos
  totales anteriores, para no inflar "comprado" ni "de stock" con algo que todavía no se definió — se
  muestra aparte para que no se pierda de vista que falta resolverlo.

Los ítems sin OT (la columna `N_OT` de Capataz no siempre viene completa) se agrupan aparte como
**"(Sin OT)"** en vez de perderse del total, para que se note que faltan etiquetar.

### 10.3 Vistas

- **Dashboard** (`ot-dash`) — 4 KPIs (OTs con datos, ítems comprados, ítems de stock, ítems sin OT,
  estos dos últimos sobre el total de ítems sin excluir OT1 — ver 10.1) + **un gráfico de dona Comprado
  vs. de stock por unidad** (todas las OT juntas, ver 10.3 más abajo) + un **Ranking de OTs por monto
  comprado** (barras horizontales, top 10, etiquetas ya pasadas por `formatOT()` — sin esto mostraban el
  N° crudo con ceros, ej. "000000000596" en vez de "596"; OT1 nunca aparece acá, ver 10.1). Acceso
  rápido a "Ver por OT".
- **Por OT** (`ot-cards`) — grilla de **tarjetas**, una por OT (`.ot-card`, clickeable), cada una con sus
  números de comprado (ítems + cantidad + monto) y de stock (ítems + cantidad) de un vistazo, más un
  buscador por OT. El N° de OT se muestra **sin los ceros a la izquierda** que trae el export de Capataz
  (`000000000596` → `596`, `formatOT()` en `js/modules/ot.js`) — solo se recorta si es puramente
  numérico, así que "OT1" (el cajón de compras de planta en general, ver 10.1) queda tal cual; el dato
  crudo (con ceros) se sigue usando para agrupar/filtrar, `formatOT()` es solo de presentación. Las
  cantidades por unidad (`chipsUnidades()`) siempre muestran **KGS primero, aunque sea "0 KGS"** — es la
  unidad de referencia del rubro (estructuras/tanques, la mayoría del material se compra por peso), así
  que conviene verla siempre para comparar entre OT en vez de que aparezca o no según si esa OT tuvo
  algo en kg — el resto de las unidades presentes (LTS, UNI, etc.) van después. La columna UMC de
  Capataz a veces trae basura en vez de una unidad real (`***`, o `?` cuando el módulo la completa por
  venir vacía) — `esUnidadValida()` descarta cualquier valor sin ninguna letra antes de mostrarlo (una
  unidad real siempre tiene alguna, KGS/LTS/UNI/MTS...), tanto acá como en los gráficos de dona de abajo.
- Click en una tarjeta abre su **detalle**, dividido en dos **sub-pestañas** (`.subtabs`/`.subtab`,
  patrón visual reusado de las tabs de bloque de Cotizaciones — ver 9.2 punto 3 — pero con clase propia
  porque no es específico de Cotizaciones): **Resumen** (KPIs + los 3 bloques de gráficos de abajo,
  pestaña por defecto al abrir una OT) y **Detalle** (la tabla artículo por artículo). Se separaron a
  pedido del usuario para no mezclar "panorama" con "línea por línea" en una sola pantalla larga. Los
  gráficos se dibujan siempre con el panel Resumen momentáneamente visible (`mostrarTabOT()` en
  `js/modules/ot.js`) aunque la sub-pestaña activa sea Detalle — Chart.js necesita que el contenedor
  tenga tamaño real en el momento de crear el canvas, si no queda con dimensiones 0.
  1. **Comprado vs. de stock** — **una dona por unidad** (KGS, LTS, UNI...), no una sola dona por
     cantidad de ítems: un ítem "1 tonelada" y un ítem "1 tornillo" cuentan igual como "1 ítem", así que
     ese número no dice mucho para decidir compras — pedido explícito del usuario tras ver el dashboard
     con datos reales. `renderDonutsPorUnidad()` en `js/modules/ot.js` arma un `.chart-card` por unidad
     presente entre comprado y stock (mismo criterio de "un chart-card por serie" que
     `renderBarrasPorMoneda()`/`renderEvolucionPorMoneda()`), con KGS siempre primero (aunque sea
     "0 KGS") — mismo criterio que `chipsUnidades()` en las tarjetas de la vista Por OT. Se usa tanto en
     el Dashboard general (todas las OT juntas) como en el Resumen de cada OT.
  2. **Gasto por proveedor** dentro de esa OT (barras horizontales).
  3. **Evolución en el tiempo** — monto comprado por mes, agrupado por la fecha de la solicitud de
     Cotizaciones a la que pertenece cada ítem (no hay una fecha propia por ítem).

  La tabla de Detalle muestra el artículo por artículo (código, descripción, cantidad, origen — 🛒/📦/⏳
  —, proveedor ganador, precio, subtotal, estado, de qué solicitud salió) para poder rastrear de dónde
  sale cada número del Resumen, no solo verlo.

**Gráficos multi-moneda:** ningún gráfico mezcla ARS y USD en el mismo eje (sería un dual-axis
encubierto) — `renderBarrasPorMoneda()`/`renderEvolucionPorMoneda()` arman **un `.chart-card` por
moneda** dentro del contenedor (`otd_ranking_wrap`, `otdet_prov_wrap`, `otdet_evol_wrap`), así que con
una sola moneda (el caso normal) queda un único gráfico y con dos aparecen dos, cada uno con su propio
título y escala — mismo criterio de "no mezclar monedas, mostrar aparte" que ya usa Cotizaciones (ver
9.2 punto 7). Los gráficos usan Chart.js (mismo CDN que el Dashboard de Órdenes de Compra, sección 5.3)
con los mismos colores de acento (`#22c55e` verde, `#6366f1` índigo, `#3b82f6` azul, `#64748b` gris) y
leen `--muted`/`--border`/`--bg2` del tema activo en cada render, igual que el resto del tablero (ver
sección 11).

### 10.4 Modelo de datos

Sin tablas propias — `js/modules/ot.js` trae en cada visita (no se cachea, mismo motivo que antes: lo
que alimenta los totales pasa en la vista detalle de una solicitud de Cotizaciones, no acá) **todos** los
`compras_cotizaciones_items` y `compras_cotizaciones_precios` de **todas** las solicitudes (no solo la
abierta), más `compras_proveedores` (nombres) y `compras_cotizaciones` (nombre/fecha de cada solicitud,
para la evolución en el tiempo y la columna "Solicitud" del detalle).

### 10.5 Decisiones tomadas

- **Módulo de nav propio, no una sub-vista de Cotizaciones**: se evaluó dejarlo anidado bajo Cotizaciones
  (más simple, deja claro de dónde sale el dato) pero el usuario prefirió un grupo de nav al mismo nivel
  que Flota/OC/Stock/Proveedores, para poder "trabajarlo de ahí" — el módulo sigue leyendo las mismas
  tablas de Cotizaciones, no hay tablas nuevas.
- **Comprado vs. stock, no un solo total**: ver 10.2 — nació de que el usuario "purga" cada solicitud
  marcando qué ya hay en stock antes de cotizar, y quería que ese trabajo se reflejara en el seguimiento
  por OT en vez de perderse (o peor, contarse como si se hubiera comprado).

## 11. Stack técnico

- **Frontend:** HTML/JS vanilla, mismo criterio que Nexo RRHH y CIMOMET v3.
- **Diferencia respecto a Nexo RRHH:** en vez de un único archivo HTML, para este proyecto conviene
  **arquitectura modular con ES Modules** (varios archivos, uno por módulo/entidad) — el mismo enfoque
  que ya está planificado para el Tablero de Control Ejecutivo. Motivo: pediste que esto sea "súper
  personalizable" y fácil de modificar a futuro; un solo archivo gigante se vuelve difícil de mantener
  a medida que sumes los módulos de la sección 3.
- **Tema claro/oscuro:** toggle 🌙/☀️ en el header (`index.html`, `js/main.js`), persistido en
  `localStorage` (`compras_tema`) y aplicado vía `data-theme` en `<html>`. Oscuro es el default (look
  original, sin cambios). Un `<script>` inline al principio de `<head>` aplica el tema guardado antes de
  pintar la página, para que no haya un flash del tema equivocado al cargar. Los colores estructurales
  (`--bg`, `--bg2`, `--bg3`, `--border`, `--text`, `--muted`, `--row-hover`) están en `css/styles.css`
  como variables, redefinidas bajo `html[data-theme="light"]`; los colores de acento/estado (verde, rojo,
  amarillo, etc.) quedan iguales en los dos temas. Los gráficos de Chart.js (Dashboard de OC) leen esas
  variables en cada `render()` (`getComputedStyle`) para adaptar el color de texto/grilla al tema activo
  — si se agregan gráficos a otro módulo, hay que hacer lo mismo en vez de hardcodear colores.
- **Instructivo de carga:** en OC y Stock, el botón "Cargar archivo" no abre el selector de archivo
  directo — primero abre un modal genérico (`mINSTRUCTIVO` en `index.html`, `INSTRUCTIVOS` en
  `js/main.js`) con el paso a paso exacto para bajar el informe del sistema de origen (Tango Gestión
  para OC, Capataz para Stock), para no depender de la memoria cada vez. El botón "Ya lo tengo, elegir
  archivo" cierra el modal y dispara el click del `<input type="file">` real (que sigue oculto). Se
  activa con `data-instructivo="oc"` / `data-instructivo="stock"` en el botón — agregar un módulo nuevo
  con carga de archivo implica sumar una entrada a `INSTRUCTIVOS` y el atributo en el botón, nada más.
- **Límite de 1000 filas por consulta (Supabase/PostgREST):** el servidor devuelve como máximo 1000
  filas por request **sin importar** qué `.limit()` se le pida del lado del cliente — un
  `.select('*').limit(20000)` sobre una tabla con más de 1000 filas se trunca en silencio a las primeras
  1000, sin orden garantizado. Esto pasó desapercibido mientras las tablas eran chicas, pero explotó en
  producción cuando el usuario subió un archivo histórico de OC (5588 líneas): el Dashboard y "Abiertas"
  de golpe mostraban datos parciales/incoherentes (0 pendientes, 100% completado) porque solo veían un
  subconjunto arbitrario de la tabla. La solución es `fetchAll()` en `js/utils.js` — pagina con `.range()`
  hasta que una página vuelve incompleta — usada en vez de `.select().limit(N)` en cualquier fetch que
  necesite **la tabla completa** (`compras_oc_lineas`, `compras_stock_saldos`, `compras_articulos_grupo`
  en `oc.js`/`stock.js`/`proveedores.js`). Los `.limit(100)`/`.limit(200)` de Flota (vistas acotadas a
  propósito, ej. "últimos 100 movimientos") no necesitan esto — el límite ahí es intencional y menor a
  1000. Si una tabla nueva puede crecer sin techo, hay que usar `fetchAll()` desde el principio.
  **Reaparición real en `compras_proveedores` (2026-10-15):** la tabla pasó a tener ~2510 filas en
  cuanto se corrió el sync con Tango (ver sección 7.0) — `js/modules/notas-pedido.js` todavía traía esta
  tabla con `SB.from('compras_proveedores').select('id,nombre').order('nombre')` sin `fetchAll()` (a
  diferencia de `cotizaciones.js`/`ot.js`/`proveedores.js`, que ya la paginaban bien), así que el
  autocomplete de "Proveedor" al crear una Nota de Pedido solo veía los primeros 1000 proveedores en
  orden alfabético — cualquiera después de ahí (caso real: "MADETEC SA", cód. Tango `000994`, visible
  en Proveedores → Directorio pero ausente del autocomplete) quedaba invisible sin ningún aviso.
  Corregido envolviendo esa misma consulta en `fetchAll()`.
- **Escapar comillas en HTML generado dinámicamente:** los códigos de artículo de bulonería traen
  comillas literales de verdad — ej. `BUL5/8"X134A257`, la marca de pulgada — no son un caso raro, están
  por todo el catálogo. Un `data-cod="${cod}"` o un `onclick="fn('${cod}')"` sin escapar esa comilla
  corta el atributo/string a la mitad y desalinea el HTML de ahí en adelante; en Clasificar Artículos
  esto llegó a producir dos checkboxes con el mismo `data-cod`, y la asignación masiva mandaba ese código
  duplicado en el mismo `upsert`, que Postgres rechaza con "ON CONFLICT DO UPDATE command cannot affect
  row a second time" (500). `escAttr()`/`escJsArg()` en `js/utils.js` son los helpers para esto —
  `escAttr()` para atributos comunes (`data-*`), `escJsArg()` para cuando el valor va dentro de un
  string JS de un solo entrecomillado adentro de un atributo doble-entrecomillado (`onclick="fn('...')"`,
  necesita escapar backslash, comilla simple *y* comilla doble). Cualquier `cod_articulo`/`articulo_cod`
  insertado en un atributo HTML tiene que pasar por uno de los dos.
- **Backend/datos:** Supabase — proyecto compartido con el sistema de legajos (ver 4.4), no uno dedicado.
- **Conexión:** las credenciales de Supabase (URL + anon key) están **hardcodeadas** en
  `js/supabase-client.js`, `porteria.html` y `solicitud.html` — no hay credenciales que configurar, las
  3 páginas conectan solas al cargar. La anon key es pública por diseño (va en el front) y las tablas
  `compras_*` **no tienen RLS** — están protegidas solo por no difundir el link/anon key, no por
  autenticación real (ver aviso de seguridad al final de `sql/schema.sql`). Si falla la conexión (ej.
  falta correr `sql/schema.sql`), se muestra un cartel de error en vez de la app.
- **Login por PIN (`js/login.js`, `sql/008_usuarios.sql`):** después de conectar a Supabase, `index.html`
  muestra una grilla de perfiles (`compras_usuarios`, hoy Cimolai/Angulo, diseño en tarjetas con avatar
  de iniciales — pedido explícito del usuario, mirando una pantalla parecida del Tablero de RRHH) antes
  de mostrar `#app` — **no es autenticación real**, mismo criterio de seguridad que el resto del
  proyecto (el PIN se guarda en texto plano en la tabla, cualquiera con la anon key podría leerlo). Sirve
  para saber **quién** está usando la sesión, principalmente para que `compras_notas_pedido.revisado_por`
  (sección 8.2) quede con el nombre de quien autorizó cada Nota de Pedido en vez de tipearlo a mano.
  `compras_usuarios.pin` arranca en `null` a propósito: un perfil sin PIN todavía muestra la etiqueta
  "Crear PIN" y la propia persona lo define la primera vez que entra (se le pide dos veces para evitar
  errores de tipeo) — no hace falta que un admin precargue PINs a mano por SQL, solo el nombre. Se pide
  en **cada carga de página** a propósito (pedido explícito del usuario, no persiste en localStorage) —
  por eso alcanza con guardar el usuario logueado en una variable de módulo (`getUsuarioActual()` en
  `js/login.js`), dura toda la sesión de la SPA hasta el próximo reload. `porteria.html` y
  `solicitud.html` no tienen este login (quedan fuera del SPA modular, ver 4.4).
- **Hosting:** GitHub Pages, igual que Nexo RRHH (evaluar si necesita dominio propio o si alcanza con el
  subdominio de GitHub).

### Estructura de carpetas (actual)

```
tablero-compras/
├── CLAUDE.md              (este archivo)
├── HANDOFF.md             (estado de sesión — igual que en tus otros proyectos)
├── index.html             (tablero modular de Compras — nav con Flota + módulos TBD deshabilitados)
├── porteria.html          (página standalone para el portero — salidas/retornos, excepciones)
├── solicitud.html         (página standalone para cualquier empleado — pedir vehículo + historial)
├── Logo Cimomet HD.png    (fuente del logo embebido en base64 en notas-pedido.js, ver 8.3)
├── css/
│   └── styles.css         (sistema de diseño compartido por index.html)
├── js/
│   ├── main.js             (nav / routing / ciclo de vida de módulos)
│   ├── supabase-client.js  (credenciales hardcodeadas, conexión automática + login por PIN)
│   ├── login.js            (login por PIN — atribución, no seguridad real, ver sección 11)
│   ├── utils.js            (toast, formateo de fechas/montos, estado de vencimiento, parseo de Excel compartido por OC y Stock)
│   └── modules/
│       ├── flota-dashboard.js
│       ├── flota-vehiculos.js
│       ├── flota-solicitudes.js
│       ├── flota-movimientos.js
│       ├── flota-gantt.js
│       ├── flota-mantenimiento.js
│       ├── flota-vtv.js
│       ├── flota-documentos.js  (Seguros + Permisos unificados, ver 4.4)
│       ├── flota-personal.js  (lista de personal habilitado a manejar/solicitar, ver 4.4)
│       ├── oc.js  (Órdenes de Compra — módulo aparte, sin relación con Flota, ver sección 5)
│       ├── stock.js  (Stock — módulo aparte, sin relación con Flota ni OC, ver sección 6)
│       ├── proveedores.js  (Proveedores — se alimenta de OC, ver sección 7)
│       ├── notas-pedido.js  (Notas de Pedido — numeración + PDF + vínculo con OC, ver sección 8)
│       ├── cotizaciones.js  (Cotizaciones — se alimenta de Capataz y de Proveedores, ver sección 9)
│       ├── materot.js  (OT — Cotizado/Planificado/Solicitado/Comprado en KGS + costo/presupuesto en USD, ver sección 13; fusiona y reemplaza al viejo ot.js, ver 13.14)
│       ├── consolidado.js  (Consolidado de Compras — confirmado por proveedor y por semana, ver sección 14)
│       ├── ing-terceriza.js  (Ingeniería Tercerizada — encargos a ingeniería externa, ver sección 15)
│       ├── parametrizacion.js  (Parametrización — alta de perfiles y módulos habilitados, ver sección 12)
│       └── dolar.js  (Dólar histórico — sync con ArgentinaDatos, sin tablas propias de otros módulos, ver sección 12.5)
├── Excels/                (archivos de ejemplo de OC, Stock y NP — en .gitignore, no se suben al repo)
├── Cotizar.xlsx           (archivo de ejemplo de Cotizaciones — también en .gitignore, datos reales)
├── MatxPro.xlsx           (archivo de ejemplo de Materiales OT, formato original — en .gitignore, datos reales)
├── MatxPronew.xlsx        (archivo de ejemplo de Materiales OT, formato con kg por etapa — también en .gitignore)
├── Significado OT.xlsx    (archivo de ejemplo de nombre de proyecto/cliente por OT — también en .gitignore)
└── sql/
    ├── schema.sql
    ├── 002_seguros_archivo.sql
    ├── 003_documentos_unificados.sql
    ├── 004_ordenes_compra.sql
    ├── 005_stock.sql
    ├── 006_proveedores.sql
    ├── 007_notas_pedido.sql
    ├── 008_usuarios.sql
    ├── 009_entrega_parcial.sql
    ├── 010_moneda.sql
    ├── 011_cotizacion_ref.sql
    ├── 012_reset_notas_pedido.sql
    ├── 013_cotizaciones.sql
    ├── 014_cotizaciones_bloques.sql
    ├── 015_cotizaciones_confirmado.sql
    ├── 016_cotizaciones_condicion_pago.sql
    ├── 017_cotizaciones_duplicado_aceptado.sql
    ├── 018_articulos_largo_barra.sql
    ├── 019_usuarios_modulos.sql
    ├── 020_materiales_ot.sql
    ├── 021_materot_archivado.sql
    ├── 022_materot_kg_por_etapa.sql
    ├── 023_materot_ot_info.sql
    ├── 024_proveedores_agenda_por_grupos.sql
    ├── 025_proveedores_tango_api.sql
    ├── 026_proveedores_sync_tango.sql
    ├── 027_cotizaciones_precio_alternativo.sql
    ├── 028_cotizaciones_confirmado_en.sql
    ├── 029_notas_pedido_cerrada.sql
    ├── 030_dolar_historico.sql
    ├── 031_materot_presupuesto.sql
    ├── 032_notas_pedido_nota_aclaratoria.sql
    ├── 033_ing_tercerizada.sql
    ├── 034_ing_terceriza_vinculo_valorhora.sql
    ├── 035_notas_pedido_cuit.sql
    ├── 036_ing_terceriza_contratista_proveedor.sql
    ├── 037_proveedores_evaluacion_oc.sql
    └── 038_proveedores_evaluacion_historico.sql
```

> `porteria.html` y `solicitud.html` son entry points separados (audiencias distintas: portero de
> planta y personal general) — no están integrados al SPA modular de `index.html`, que es exclusivo
> del área de Compras. Comparten la misma base de Supabase y el mismo esquema (`compras_vehiculos`,
> `compras_movimientos`, `compras_solicitudes`). El viejo `admin.html` (el tercer HTML que se usó de
> base) quedó sin tocar en la raíz como referencia — su funcionalidad ya está migrada a `index.html` +
> los módulos `flota-*.js`; se puede borrar cuando lo confirmes.

## 12. Módulo: Parametrización `[DETALLADO]`

Nace de un pedido puntual del usuario (2026-09-28): poder agregar perfiles nuevos que **no** tengan
acceso a todo el tablero, sino a un subconjunto de módulos elegido al crearlos ("necesitaria agregar
perfiles pero que no tengan acceso a todos los módulos si no que a módulos preseleccionados"). Es un
grupo de nav propio ("⚙️ Parametrización ▾", `js/modules/parametrizacion.js`) con una única sub-vista
por ahora: **Usuarios**.

### 12.1 Alcance: restricción de interfaz, no seguridad real

Antes de construir esto se le preguntó explícitamente al usuario qué nivel de control necesitaba,
porque el resto del tablero (login por PIN, sin RLS, anon key pública — ver sección 11) es **solo
atribución**, no una barrera de seguridad real. Confirmó que le alcanza con que sea **a nivel
interfaz**: se ocultan del nav los grupos de módulos que el perfil no tiene habilitado, mismo criterio
que el PIN de siempre (para que la persona no navegue a algo que no le corresponde, no como defensa
contra alguien con conocimientos técnicos). Implementarlo de verdad (que ni con la anon key se pueda
leer/escribir un módulo sin permiso) requeriría sumar Supabase Auth + RLS por tabla en las ~30 tablas
`compras_*` — un cambio grande, que queda afuera de esta versión (sigue como TBD en la sección 17).

### 12.2 Modelo de datos — `sql/019_usuarios_modulos.sql`

Una sola columna nueva en `compras_usuarios` (ver `sql/008_usuarios.sql`/sección 11 para el resto de la
tabla): `modulos_habilitados jsonb`.
- **`null`** (el valor que ya tenían Cimolai y Angulo, los dos perfiles existentes antes de este módulo)
  significa **sin restricción — ve todos los módulos**, exactamente el mismo comportamiento que tenían
  hasta ahora. Confirmado con el usuario: este sistema aplica solo a los perfiles nuevos que se creen de
  acá en más, no retroactivo a los dos que ya existían.
- Un **array** (aunque sea de un solo elemento, ej. `["flota"]`) restringe el nav a esos módulos
  únicamente.
- Los módulos disponibles para elegir están hardcodeados en `MODULOS_APP` (`js/utils.js`), compartida
  entre `parametrizacion.js` (para pintar los checkboxes) y `main.js` (para saber qué grupo de nav
  ocultar) — cada `key` coincide con el sufijo del `id` de su `<div class="nav-group" id="nav-<key>">`
  en `index.html`, así no hay que mantener esa lista en dos lugares.

### 12.3 Cómo se usa

- **"+ Nuevo perfil"** abre un modal con nombre + un checkbox **"Acceso total (admin)"** + una grilla de
  checkboxes, uno por módulo. Si se tilda "Acceso total", los checkboxes individuales quedan
  deshabilitados (no importa qué tengan tildado, se guarda `null`); si no, hace falta tildar al menos
  uno — no tiene sentido crear un perfil sin ningún módulo. Al guardar, se hace un `insert` en
  `compras_usuarios` **sin PIN** — reusa tal cual el circuito ya existente (sección 11): la propia
  persona lo crea la primera vez que entra ("Crear PIN"), no hace falta que el usuario le asigne uno
  a mano.
- **"✏️ Módulos"** en la tabla reabre el mismo modal para un perfil existente, pero con el nombre
  **deshabilitado** (a propósito: cambiarlo podría desalinearlo de dónde ya quedó guardado como texto
  libre en otras tablas, ej. `compras_notas_pedido.revisado_por`) — solo se puede corregir qué módulos
  tiene habilitados.
- **"🚫 Desactivar" / "✅ Reactivar"** cambia `compras_usuarios.activo` (columna que ya existía) — un
  perfil inactivo deja de aparecer en la grilla de perfiles del login (`js/login.js` ya filtraba por
  `activo=true`) sin borrar nada de lo que esa persona haya cargado antes.
- **"🗑️ Eliminar"** (pedido explícito del usuario, 2026-09-28) borra la fila de `compras_usuarios` para
  siempre — a diferencia de Desactivar, no se puede deshacer. No hace falta tocar ninguna otra tabla al
  borrar: el nombre queda como texto libre copiado en otros lados (ej.
  `compras_notas_pedido.revisado_por`), no hay ninguna FK que dependa de este perfil. Bloqueado a mano
  para el perfil con el que se está logueado en el momento (`getUsuarioActual()`), para no poder
  borrarse a uno mismo en medio de la sesión.

### 12.4 Aplicación del permiso — `js/main.js`

`aplicarPermisos()` resetea primero todos los `.nav-group` a visibles y recién ahí, si
`getUsuarioActual().modulos_habilitados` no es `null`, oculta (`display:none`) los que no estén en la
lista — el reset primero es necesario para "Cerrar sesión" (ver más abajo): si el perfil anterior tenía
módulos ocultos, el siguiente que entre (puede tener más acceso) no debería arrastrar ese
`display:none`. Devuelve el `data-default-sec` del primer grupo permitido — necesario porque la
pantalla de arranque de siempre (`dash`, el Dashboard de Flota) vive dentro del grupo Flota: si a ese
perfil no le tocó Flota, aterrizar ahí mostraría igual el contenido de un módulo que se supone no
debería ver. No es un guard en cada `go()` — como el nav ya queda oculto, no hay manera de navegar ahí
haciendo click; solo se podría forzando la URL/consola, que es exactamente el nivel de "no seguridad
real" que se confirmó que alcanzaba (ver 12.1).

**"🚪 Cerrar sesión"** (botón en el header, al lado del toggle de tema — pedido explícito del usuario,
2026-09-28): antes no había forma de que otra persona entrara con su propio perfil sin recargar la
página entera. `cerrarSesion()` en `js/main.js` oculta `#app` y vuelve a llamar a `mostrarLogin()` (el
mismo de siempre, se puede invocar de nuevo sin problema — cada llamada vuelve a pintar la grilla de
perfiles con datos frescos de `compras_usuarios`); al elegir un perfil y confirmar el PIN, se vuelve a
mostrar `#app` y se corre `entrarComoUsuarioActual()` — la parte de `onConnected()` que se puede
repetir en cada login (aplicar permisos + aterrizar en la primera sección disponible), separada a
propósito de la inicialización de módulos/nav (`init()`, `wireNav()`, etc.), que solo debe correr una
vez por carga de página — repetirla en cada login duplicaría los event listeners de toda la app. El
header también muestra quién está logueado (`#usuario-actual`, "👤 Apellido") para que quede claro con
qué perfil se está viendo el tablero antes de decidir cerrar sesión.

### 12.5 Dólar histórico

Pedido explícito del usuario (2026-10-24), en el mismo pedido que llevó a comparar precios por OT en
Materiales OT (ver 13.11): "a las cosas en pesos lo que podríamos hacer es cargar una cotización de
todos los días del dólar... para que puedas tomar como referencia para pasar los precios en pesos a
dólares". Antes de construir nada se le preguntaron dos cosas explícitas (ninguna inferible — elegir mal
acá arruina cualquier comparación en pesos de ahí en más):
- **Qué cotización usar**: eligió **oficial / mayorista (BNA)** — se implementó con el dólar **oficial**
  (Banco Nación). Cambiar a mayorista es solo cambiar la constante `CASA` en `js/modules/dolar.js`.
- **De dónde sale el histórico**: eligió **API pública automática** en vez de cargarlo a mano con un
  Excel. Se usa **ArgentinaDatos** (`api.argentinadatos.com/v1/cotizaciones/dolares/oficial`) — se
  probó con `curl` antes de integrarla: responde `access-control-allow-origin: *` (CORS abierto, se
  puede llamar directo desde el navegador sin backend propio, mismo criterio de "sin servidor
  intermedio" de todo el tablero) y devuelve la serie completa diaria desde 2011-01-03 hasta hoy
  (5773 días verificados el día de la implementación), cada fila con `{casa, compra, venta, fecha}`.

**¿Es realmente el "billete" de Banco Nación y no otra cosa? Verificado el 2026-10-24** (pregunta
explícita del usuario: "necesito que sea el billete de Banco Nación" — Banco Nación publica dos
cotizaciones bien distintas, **Billete** (caja/efectivo) y **Divisa** (Mercado Libre de Cambios,
transferencias — liquida "valor hoy", con un día de desfasaje y más decimales), así que no alcanzaba con
"es del Banco Nación", hacía falta confirmar cuál de las dos). Se investigó en este orden:
1. **La documentación pública no lo aclara**: ni ArgentinaDatos ni dolarapi.com (que, se confirmó,
   terminan tomando el dato de Ámbito Financiero/DolarHoy) documentan si su "oficial" es billete, divisa
   o un promedio — solo dicen "precio en bancos y casas de cambio autorizadas por el BCRA".
2. **Se leyó directo `bna.com.ar/Personas`** (HTML server-renderizado, sin ejecutar JS) el 2026-10-24: la
   página trae embebidas las dos tablas (`id="billetes"` e `id="divisas"`) una al lado de la otra.
   - **Billete** (23/10/2026): Dólar U.S.A. Compra `1500,00` / Venta `1550,00`.
   - **Divisa** (22/10/2026 — un día de desfasaje, "valor hoy"): Compra `1519,0000` / Venta `1528,0000`.
3. **Comparado contra lo que ya traía `compras_dolar_historico`** para esa misma fecha (2026-10-23):
   `compra: 1500, venta: 1550` — **coincide exacto, al centavo, con Billete, no con Divisa**. Mismo
   patrón se repite en el resto de la serie (movimientos en escalones de $5, típico de la pizarra de
   billete; Divisa cotiza con 4 decimales y no se mueve en escalones redondos).
4. **`bna.com.ar` no tiene CORS habilitado** (sin header `access-control-allow-origin`, confirmado con
   `curl -D -`) — aunque hiciera falta cambiar de fuente más adelante, no se puede llamar directo desde
   el navegador sin backend propio (mismo problema ya documentado para la API de Tango, ver sección 7.0).

**Conclusión: no hace falta cambiar nada** — lo que ya carga `dolar.js`/`obtenerDolarReferencia()` (ver
12.6) es, en la práctica, el dólar **Billete** de Banco Nación, verificado contra la fuente primaria. Si
algún día BNA y el agregador llegaran a divergir (pasó que el "oficial" de mercado no siempre coincide
con un banco puntual), conviene volver a comparar así antes de asumir que sigue siendo lo mismo.

Es una sub-vista nueva dentro de **Parametrización** (`param-dolar`, "💵 Dólar histórico",
`js/modules/dolar.js`) — vive ahí porque es una referencia de configuración transversal al tablero, no
un dato de compras en sí, mismo criterio que "Usuarios" (12.1-12.4) ya vivía ahí por ser configuración
del sistema y no un módulo de compras.

- **"🔄 Cargar/actualizar histórico completo"**: trae toda la serie de ArgentinaDatos y hace `upsert`
  por `fecha` en tandas de 500 (mismo patrón `BATCH` que `horas-ot.js`/`notas-pedido.js`) — con un
  `confirm()` previo mostrando cuántos días se van a cargar/actualizar, mismo criterio de "avisar antes
  de una carga masiva" que OC/Stock/Materiales OT. Como es `upsert` por fecha, **nunca borra nada** —
  repetirlo no tiene riesgo, sirve tanto para la carga inicial como para "repasar" todo el histórico si
  hiciera falta.
- **"↻ Actualizar últimos 30 días"**: mismo mecanismo pero solo con la cola de la serie — para ponerse
  al día sin tener que re-traer los 5700+ días completos cada vez.
- KPIs (días cargados, desde, hasta, cotización de hoy) + un gráfico de línea (`type: 'line'`, primer
  gráfico de línea del tablero — Chart.js v4 ya lo soporta nativo, sin plugin adicional) recortado a los
  **últimos ~2 años** (no todo el histórico — desde 2011 la hiperinflación aplastaría visualmente
  cualquier variación reciente; el histórico completo igual queda guardado en la base, el recorte es
  solo de presentación) + una tabla chica con los últimos 10 días para chequeo manual rápido.

**Modelo de datos** — `sql/030_dolar_historico.sql` (ver `sql/schema.sql` para el estado final), sin RLS
(mismo criterio que el resto de `compras_*`): una sola tabla, `compras_dolar_historico` (`fecha` date
como PK, `compra`/`venta` numeric tal cual los trae la API, sin recalcular).

**Ningún módulo importa funciones de `js/modules/dolar.js`** (mismo criterio de siempre: los módulos de
compras se independizan compartiendo por tabla, no por `import` cruzado — ver, por ejemplo, cómo el
módulo OT lee `compras_cotizaciones_*` sin importar nada de `cotizaciones.js`) — `dolar.js` es solo la
pantalla de administración. Lo que sí se comparte es la **lectura** del último valor, ver 12.6.

### 12.6 Sincronización automática — `obtenerDolarReferencia()`

Pedido explícito del usuario (2026-10-24), al ver el primer resultado de 12.5: "¿se va a actualizar solo
o tengo que tocar algo?" + "me gustaría que a la hora de cotizar de forma automática me traiga el precio
del dólar para que se arme sola la comparativa ya que está" — hasta acá la tabla solo se llenaba con los
dos botones manuales de 12.5, nada la mantenía al día sola, y ningún otro módulo la usaba todavía salvo
Materiales OT (ver 13.11, que en ese momento consultaba la tabla directo, sin sincronizar nada).

`obtenerDolarReferencia()` en **`js/utils.js`** (no en `dolar.js` — es la única función de este feature
que sí vive en el archivo compartido por todos los módulos, como `fetchAll`/`toast`/`escAttr`, precisamente
para que Materiales OT y Cotizaciones la puedan usar sin importarse funciones entre sí) hace dos cosas:
1. **Una sola vez por carga de página** (`dolarSincronizadoEstaCarga`, sin importar cuántos módulos la
   pidan), completa los días recientes que falten desde la última fecha ya guardada hasta hoy — pero
   **no** volviendo a traer la serie completa (~5700+ filas, pesado para algo tan chico), sino con el
   endpoint **puntual** de ArgentinaDatos (`/oficial/{año}/{mes}/{día}`, confirmado con `curl`: devuelve
   una sola cotización o 404 si ese día no tiene — fin de semana, feriado, o todavía sin publicar) una
   fecha a la vez, con un tope de 10 días por las dudas (si el hueco es mayor, conviene el botón manual
   "↻ Actualizar últimos 30 días" de 12.5, una sola request en vez de muchas). Si la tabla está vacía
   todavía, no hace nada — la carga **inicial** sigue siendo 100% manual, con aviso previo (ver 12.5).
2. Devuelve `{fecha, compra, venta}` de la fecha más reciente ya disponible (después de ese intento de
   sincronizar). Si la sincronización falla (sin internet, API caída), se sigue devolviendo lo que ya
   hubiera en la tabla, sin romper nada.

Con esto, la tabla **se mantiene al día sola** en la práctica — no hace falta volver a entrar a
Parametrización → Dólar histórico salvo para la carga inicial o para revisar el gráfico.

**Dos funciones más, agregadas el mismo día en una segunda vuelta** (ver 13.12 — el pedido original solo
hablaba de "precargar un campo con la cotización de hoy", pero Materiales OT terminó necesitando el
histórico completo para convertir cada costo al dólar del día real en que se compró, no al de hoy):
- `obtenerHistoricoDolarCompleto()` — trae **toda** la tabla (no solo la última fila) y la cachea en un
  `Map` fecha→{compra,venta} para el resto de la sesión (misma sincronización de 12.6 antes de traerla).
- `obtenerDolarEnFecha(fechaISO)` — la cotización vigente en una fecha puntual, usando ese Map; si esa
  fecha exacta no tiene cotización propia (fin de semana/feriado), toma la última disponible **hacia
  atrás** (nunca hacia adelante — no tendría sentido usar un dólar que todavía no existía ese día).

Consumidores hoy:
- **Cotizaciones** sigue usando solo `obtenerDolarReferencia()` (la cotización de **hoy**, sin cambios) —
  tanto en la ficha de una solicitud puntual (`cot_tipo_cambio`) como en "🌐 Pendientes (todas)"
  (`cotp_tipo_cambio`, ver sección 9.5) — `precargarTipoCambio()` en `js/modules/cotizaciones.js`, llamada
  al abrir cada una de las dos vistas. Tiene sentido ahí porque se está comparando una cotización **de
  hoy** contra el dólar **de hoy**, no reconstruyendo un costo ya pagado en el pasado.
- **Materiales OT → Costo** pasó a usar `obtenerHistoricoDolarCompleto()`/la fecha real de cada compra en
  vez de la cotización de hoy — ver 13.12, es un caso distinto (costo YA realizado, no una comparación en
  vivo) y necesitaba el tipo de cambio del día real, no el de hoy.

## 13. Módulo: Materiales OT `[DETALLADO]`

Pedido explícito del usuario (2026-10-02): un módulo nuevo, sin relación con Flota/OC/Stock/
Proveedores/Notas de Pedido/Cotizaciones ni con el módulo **OT** (sección 10, que lee datos de
Cotizaciones) — se alimenta de un export de Capataz **distinto**, con mucha más riqueza por OT:
Cotizado (lo que dijo Presupuestos que iba a hacer falta) → Planificado (lo que dice Ingeniería que
hace falta, puede variar) → Solicitado (lo que Ingeniería pidió por sistema — lo que Compras tiene
pendiente de comprar) → Comprado (con OC) → Asignado de stock → Recibido → Entregado, más un flag
`Estado` (OK/DIF) que ya calcula Capataz. El archivo de ejemplo real que pasó el usuario para diseñar
el parseo (`MatxPro.xlsx`, 4141 filas × 21 columnas) tiene datos reales de compras — queda en la raíz
del repo pero en `.gitignore`, mismo criterio que `Excels/`/`Cotizar.xlsx` (ver 5.5/6.5/9.4). El mismo
día el usuario ajustó el reporte en Capataz y pasó un segundo archivo de ejemplo con el formato nuevo
(`MatxPronew.xlsx`, 2304 filas × 27 columnas, también en `.gitignore`) — ver 13.2, deja obsoleta la
necesidad de cargar un factor de conversión a mano.

### 13.1 De dónde viene el dato

Capataz, menú **Venta y Compras → Movimientos → Gestión personalizada de ventas y compras** (mismo
menú general que usa Cotizaciones, sección 9.1, pero una vista/export distinta — con más columnas y
pensada para seguimiento por OT en vez de para armar una comparativa de precios). Columnas reales del
archivo (nombres tal cual los pone Capataz, case original): `id, id_vproy, numero, version,
estado_proy, t_ot, n_ot, cod_articu, agrupacion, descripcio, desc_adic, ume, cant_cotiz, cant_plan,
cant_solic, comprado, KgsComprados, cant_asig, recibido, entregado, estado`. Es una **foto completa**
del estado a la fecha del export (no trae fecha por fila, no hay forma de hacer un reemplazo parcial
por rango como en Órdenes de Compra) — cada carga reemplaza toda `compras_materot_items`, mismo
criterio que Stock (sección 6.2).

Semántica de cada cantidad (explicada por el usuario, 2026-10-02):
- **Cotizado** (`cant_cotiz`) — lo que Presupuestos dijo que se iba a necesitar en esa OT.
- **Planificado** (`cant_plan`) — lo que Ingeniería dice que hace falta; puede variar, Ingeniería lo
  actualiza.
- **Solicitado** (`cant_solic`) — lo que Ingeniería pidió por sistema. "Es algo importante, ya que es
  lo que después Compras... tengo pendiente de compra" (palabras del usuario) — es el número que
  importa para saber qué falta comprar.
- **Comprado** (`comprado`) — lo que se compró (se le hizo Orden de Compra).
- **Asignado** (`cant_asig`) — lo que se cubrió asignando stock existente, sin comprar.
- **Recibido** (`recibido`) / **Entregado** (`entregado`) — lo que efectivamente llegó / se entregó a
  la obra.
- **Estado** (`estado`, OK/DIF) — Capataz ya calcula esta bandera: la regla de fondo (explicada por el
  usuario con un ejemplo real — Ingeniería solicita 10L de pintura, Compras asigna 10L de stock, pero
  Despacho termina entregando 20L) es que **no se puede entregar material que no haya sido comprado +
  recibido, o asignado de stock** — si Despacho/Pañol entregó de más, algo está mal y hay que corregirlo
  pidiendo ese excedente formalmente para que Compras lo asigne/compre y "cierre todo correctamente".
  Esta bandera se **muestra tal cual la trae el archivo, no se recalcula** — mismo criterio de "no
  inventar" que el resto del tablero (ver IMPORTE/CANT_PEN en Órdenes de Compra, sección 5.1).
- `cant_cotiz/cant_plan/cant_solic/comprado/cant_asig/recibido/entregado` vienen en la unidad que
  indica `ume` **de esa fila** (no siempre metros — con datos reales `ume` varía: `UNI`, `MTS`, `MT2`,
  `LTS`, `KGS`). Ver 13.2 para cómo se resuelve el equivalente en kg de cada una.

### 13.2 Conversión a KGS

**Versión actual (desde 2026-10-02, archivo `MatxPronew.xlsx`):** el usuario ajustó el reporte en
Capataz y ahora el archivo trae, al lado de cada cantidad, su **kg equivalente ya calculado**:
`kg_cotiz`, `kg_plan`, `kg_solic` (además del `KgsComprados` que ya traía la versión original) y,
sumados en esta vuelta, `kg_asig`, `kg_recibido`, `kg_entregado`. Confirmado con datos reales: en las
filas donde `ume` ya es `KGS`, el valor de la columna kg coincide exactamente con el de la columna
nativa (ej. `cant_cotiz = kg_cotiz = 2800`) — es la misma lógica de conversión para cualquier unidad,
sin casos especiales. El módulo usa estos valores **tal cual vienen**, sin derivar ni recalcular nada
(`kgsItem()` en `js/modules/materot.js` es ahora un simple mapeo de columnas) — mismo criterio de "no
inventar" que el resto del tablero.

**Versión anterior (archivo `MatxPro.xlsx` original, ya reemplazada):** el primer archivo que pasó el
usuario solo traía el kg equivalente de lo **comprado** (`KgsComprados`) — para las demás cantidades no
había ningún kg equivalente en el archivo, así que esta primera versión del módulo resolvía la
conversión con un factor kg-por-unidad cargado/editado a mano por artículo
(`compras_articulos_kg_equivalencia`, mismo criterio que `compras_articulos_largo_barra` en
Cotizaciones). Quedó obsoleto en cuanto Capataz empezó a traer el kg real de cada etapa — la tabla se
renombró a `compras_articulos_kg_equivalencia_old` en vez de borrarse (ver 13.7), por si hiciera falta
consultarla, pero el módulo ya no la usa ni muestra la columna "kg/unidad" editable que tenía el
detalle de cada OT.

### 13.3 Agrupación de OT "adicionales"

El usuario señaló que "vas a ver muchas OT pero algunas se agrupan — varios números corresponden a una
sola OT pero son adicionales de esa OT inicial". Antes de construir nada se revisaron las 142 OT reales
del archivo de ejemplo: son **correlativas simples** (`000000000170`, `000000000391`, ...), sin ningún
sufijo/letra/patrón que distinga una OT adicional de su madre, y cada una tiene un único `numero`/
`id_vproy` propio (no hay ninguna otra columna del archivo que las relacione). Confirmado con el
usuario: **es una relación que solo él conoce** (misma obra, números de OT distintos) y la carga a
mano — no se puede inferir del archivo.

Por eso existe la sub-vista **Agrupar OT** (`materot-grupos`): se elige primero la OT madre en un
`<select>`, y recién ahí aparece una grilla de checkboxes con el resto de las OT disponibles para
tildar como adicionales de esa madre — de a varias a la vez, con un buscador arriba para ubicarlas
rápido entre las 142+ OT reales (`renderPanelHijas()`/`actualizarContadorHijas()` en
`js/modules/materot.js`). El botón "Agrupar seleccionadas (N)" hace un único `upsert` en bloque contra
`compras_materot_ot_grupos` (`n_ot_hija` como PK, para que cada OT sea adicional de una sola madre) —
pedido explícito del usuario tras la primera versión (dos `<select>` sueltos, uno para la hija y otro
para la madre, que solo permitía agrupar de a una por vez y además confundía: al abrir la pantalla los
dos arrancaban mostrando la misma OT por default, sin dejar claro cuál era cuál). El resto del módulo
(`agruparPorOTMadre()`) suma los ítems de toda OT hija bajo su madre antes de mostrar tarjetas/
Dashboard.

Reglas de qué OT aparece en cada lista (`otsCandidatasMadre()`/`otsCandidatasHija()`, pedido explícito
del usuario tras probar la primera versión, 2026-10-02):
- Una OT **archivada** no aparece ni como candidata a madre ni como candidata a adicional — ya está
  cerrada, no tiene sentido seguir agrupándola.
- Una OT que **ya es hija** de otra no puede volver a elegirse ni como hija de una tercera ni como
  madre de nadie — "una OT no puede tener 2 madres" (palabras del usuario).
- Una OT que **ya es madre** de otras hijas tampoco puede tildarse como adicional de una tercera OT —
  evita que una madre con hijas propias termine, a su vez, "adentro" de otra madre (una cadena
  hija→hija→madre dejaría artículos a mitad de camino, sin llegar nunca a la madre real). Sí puede
  seguir eligiéndose como madre las veces que haga falta, para sumarle más adicionales.

**Carga inicial asistida (2026-10-02):** el usuario pasó `Significado OT.xlsx` (export de Tango con
`nombre`/`nota_proy` en texto libre por cada OT, ver 13.4) pidiendo "leé ahí los nombres de los
proyectos y podés intentar hilarlos con su OT madre y sus sub OT". Se armó un cruce puntual (no es una
función del código, fue un análisis manual con Python sobre el archivo): buscar frases tipo "Adicional
a OT 540", "Adicional OT371", "SE TRABAJA TODO EN LA OT 582" en `nombre`/`nota_proy`, restringido a las
OT que realmente aparecen en `MatxPronew.xlsx`. De 94 menciones de "adicional"/"OT" encontradas, 18
daban una única OT madre candidata (sin ambigüedad) y se cargaron directo en `compras_materot_ot_grupos`
vía API — entre ellas, 491 quedó como madre de 5 adicionales (505/510/512/517/518) y 540 de 2
(555/556). Un caso quedó ambiguo (**587**, "Adicional a OT 550/551" — no aclara cuál de las dos) y el
usuario prefirió dejarlo sin agrupar para revisarlo él mismo. Cuatro menciones más (564→445, 460→382,
471→451, 461→425) señalan una OT madre que no aparece en el archivo actual, así que no hay nada para
agrupar ahí todavía. Este cruce no quedó como una función reusable del módulo — fue trabajo puntual
sobre datos reales, documentado acá para que quede registro de qué se cargó y por qué.

### 13.4 Nombre de proyecto y cliente por OT

Pedido del usuario (2026-10-02): "podés agregarle el nombre del proyecto y el cliente" a las tarjetas/
detalle de OT. A diferencia del resto del módulo, este dato **no sale de Capataz** (ni del archivo de
ítems ni del de agrupación) sino de un export distinto de **Tango** — archivo de ejemplo real
`Significado OT.xlsx` (NO va al repo, mismo criterio que `MatxPro.xlsx`/`MatxPronew.xlsx`), con columnas
`n_ot`, `nombre`, `razon_soci` (cliente) y `fecha` entre otras. Es una tabla de **referencia** aparte,
`compras_materot_ot_info`, con su propio botón de carga ("📋 Cargar nombres de proyecto (.xlsx)", en
"Por OT") — no se cruza con `compras_materot_items`, solo sirve para mostrar.

- El archivo puede traer **más de una fila para la misma OT** (distintos presupuestos/versiones a lo
  largo del tiempo para el mismo número) — `parseWorkbookOtInfo()` en `js/modules/materot.js` se queda
  con la fila de `fecha` más reciente antes de insertar, así que `n_ot` queda único en la tabla.
- Es una **foto completa**: cada carga reemplaza toda `compras_materot_ot_info`, igual criterio que
  `compras_materot_items`.
- Se muestra debajo del número de OT en cada tarjeta (nombre · cliente, con tooltip si no entra) y
  debajo del título al abrir el detalle de una OT. El buscador de "Por OT" (`mro_f_q`) también busca por
  nombre de proyecto/cliente, no solo por número de OT. El tooltip del badge "+N adicionales" lista
  también el nombre de cada hija, cuando está cargado.
- El menú exacto de Tango para bajar este export no está confirmado con el usuario — pendiente (ver
  sección 17).

### 13.5 Vistas

Mismo patrón de nav colapsable que el resto ("🏷️ OT ▾" — renombrado de "📐 Materiales OT" el 2026-11-06
al fusionarse con el viejo módulo OT, ver 13.14):

- **Dashboard** (`materot-dash`) — desde el rediseño de 2026-11-06 (ver 13.14) arranca con el bloque
  **"💰 Panorama de costos (USD)"** (Monto comprado, Presupuestado, veredicto "¿Compramos caro o
  barato?", evolución mensual en USD, Top 10 OT por monto comprado, tabla de mayor desvío vs.
  presupuesto — todo cargado lazy) y recién después el bloque original de kg/calidad de carga: 4 KPIs
  (OTs con datos — ya agrupadas por madre —, ítems OK, ítems DIF, ítems sin OT) + 3 gráficos (donut OK
  vs. DIF, barras "Top 10 OT por KGS comprados", barras "Top 10 rubros por KGS comprados" — ver más
  abajo, "Rubro (`agrupacion`) — datos que ya estaban, sin usar").
- **Por OT** (`materot-cards`) — grilla de tarjetas (mismo patrón visual `.ot-card` que el módulo OT,
  sección 10.3), una por OT madre (con un badge "+N adicionales" si tiene hijas agrupadas), mostrando
  KGS **cotizado**/comprado/solicitado/**asignado de stock** y la cantidad de ítems con diferencia (DIF)
  de un vistazo (pedido explícito del usuario, 2026-10-02, que ya tenía comprado y solicitado pero
  quería ver también lo cubierto con stock sin entrar al detalle; **Cotizado** sumado el 2026-11-06,
  mismo dato — `kg_cotiz`, ver 13.2 — que ya se veía en el Resumen de cada OT puntual, sección 13.10,
  pero no en la tarjeta, para poder comparar comprado vs. presupuestado sin entrar al detalle). Acá vive
  el botón **"📤 Cargar archivo (.xlsx)"**
  y, al lado, **"📥 Exportar diferencias (.xlsx)"** (`exportarDiferencias()`, pedido explícito del
  usuario, 2026-10-08): baja a un Excel el código, descripción, unidad y las 7 cantidades en kg de
  **todos** los ítems con Estado "DIF" entre las OT que se estén viendo en ese momento en la grilla
  (mismo alcance que la grilla — respeta el buscador y el checkbox "Mostrar archivadas",
  `gruposVisiblesCards()` reusado por las dos) — para poder revisar o repartir las diferencias
  detectadas sin tener que entrar OT por OT. Si no hay ninguna visible, avisa en vez de bajar un Excel
  vacío. Suma una columna **"Diferencia (kg)"** (pedido explícito del usuario el mismo día) =
  `Entregado − (Recibido + Asignado)`, la misma cuenta de la regla de fondo del módulo (ver 13.1: no se
  puede entregar más de lo recibido + asignado de stock) — un positivo marca cuánto se entregó sin
  cobertura, que suele ser justo lo que dispara el DIF. Es un dato de referencia calculado solo para
  este Excel, no reemplaza ni recalcula el Estado que ya trae Capataz.
  Click en una tarjeta abre el detalle con sub-pestañas **Resumen** (KPIs + donut OK/DIF + barras "KGS
  comprados por rubro de esta OT", ver más abajo) y **Detalle** (tabla artículo por artículo con las 7
  cantidades en kg, directo del archivo — ver 13.2 —, el badge de Estado, una columna **Rubro** y una
  columna **OT** al principio: cuando la tarjeta agrupa adicionales, mezcla ítems de más de una OT real
  y esta columna muestra de cuál viene cada fila — con un badge si es de una adicional, texto simple si
  es de la OT madre misma — pedido explícito del usuario para poder rastrear el origen de cada material
  sin tener que desarmar la agrupación). El Detalle suma un filtro de **rubro** (`mrod_f_rubro`, solo
  lista los rubros presentes en ESTA OT, mismo criterio que `cot_f_grupo` en Cotizaciones) y el checkbox
  **"Ocultar ítems sin movimiento"** (`mrod_f_sinmov`, tildado por defecto, ver más abajo). Una tercera
  sub-pestaña, **💰 Costo**, valoriza esos mismos ítems cruzando contra Cotizaciones — ver 13.9.
- **Agrupar OT** (`materot-grupos`) — administración de la relación OT adicional → OT madre (ver 13.3).

**Revisión exhaustiva de un archivo real y "qué más se puede armar"** (pedido explícito del usuario,
2026-10-22, con un archivo nuevo `MP.xlsx`, viendo la OT 596 con muchas columnas en cero: "me trae todo
en 0 y no debería... revisalo exaustivamente y corregilo" + "busca qué más se puede armar para
optimizar"): se comparó el Excel crudo (abierto con Python/openpyxl), fila por fila, contra lo que ya
había quedado guardado en Supabase para esa misma OT/artículo — **coinciden exactamente, número por
número** (confirmado también contra la fila real vía API) — así que **no hay ningún bug de parseo**: los
ceros que se ven en pantalla son literalmente los que trae el export de Capataz, no un error de carga.

Analizando el archivo completo (4214 filas) sí aparecieron dos cosas aprovechables:
- **~50% de las filas de CUALQUIER archivo real tienen las 7 cantidades en KGS en cero** (confirmado:
  2103 de 4214 filas, y 81 de 163 solo para la OT 596) — Capataz parece listar, para cada OT, todo un
  catálogo de variantes posibles de cada rubro (ej. decenas de arandelas distintas) aunque esa obra
  puntual no haya necesitado la mayoría. Es lo que daba la sensación de "todo en cero": la mitad de cada
  lista es ruido de catálogo sin uso real, no datos faltantes. Se agregó `tieneMovimiento()` en
  `js/modules/materot.js` (alguna de las 7 cantidades en kg distinta de cero) y el checkbox **"Ocultar
  ítems sin movimiento"** de la viñeta de arriba usa ese criterio — tildado por defecto, con un contador
  chico de cuántos quedaron ocultos.
- **La columna `agrupacion` (el rubro — CHAPAS/PERFIL/ANGULO/BULONE/CONSUM/etc., 24 valores distintos en
  el archivo real) ya se parseaba y guardaba desde el principio** (`compras_materot_items.agrupacion`,
  ver 13.7) **pero ningún gráfico ni filtro la usaba todavía** — fue la respuesta más directa a "qué más
  se puede armar" (no hacía falta ningún dato nuevo, solo aprovechar el que ya estaba). Se sumaron tres
  usos (`kgPorRubro()`/`renderBarrasRubro()` en `js/modules/materot.js`): el gráfico "Top 10 rubros por
  KGS comprados" en el Dashboard (todas las OT activas), el mismo gráfico pero acotado a una sola OT en
  su pestaña Resumen, y el filtro de rubro + columna "Rubro" en la tabla Detalle de cada OT (ver viñetas
  de arriba). En el archivo real, CHAPAS (1,6M kg) y PERFIL (1,2M kg) concentran la mayor parte de lo
  comprado — consistente con el rubro de la empresa (estructuras metálicas/tanques).

### 13.6 Archivado de OT viejas/cerradas

Pedido explícito del usuario (2026-10-02): poder sacar del Dashboard y de la grilla "Por OT" las OT ya
terminadas, para que el panorama general se quede enfocado en lo activo. Se archiva por **OT efectiva**
(la madre, si tiene adicionales agrupadas — ver 13.3): madre + hijas se archivan juntas como una sola
unidad, consistente con que ya se muestran/cuentan juntas en todo el resto del módulo. Guardado en
`compras_materot_ot_archivadas` (`n_ot` como PK) — persiste entre cargas del Excel, a diferencia de
`compras_materot_items` que se reemplaza entero en cada carga (ver 13.1).

Confirmado con el usuario: el archivado **sí afecta los números del Dashboard** (KPIs y los dos
gráficos se calculan solo sobre OT activas — `renderDashboard()` filtra `agruparPorOTMadre()` antes de
sumar nada) — una OT archivada es "ya cerrada, no tiene que pesar en el panorama general". En cambio,
**entrar al detalle de una OT archivada sigue mostrando sus propios indicadores sin ningún cambio**
(Resumen + Detalle funcionan igual esté o no archivada) — el archivado no es un borrado ni un bloqueo,
solo saca a esa OT de las vistas "generales".

En "Por OT", las archivadas quedan ocultas por defecto; el checkbox **"Mostrar archivadas"**
(`mro_f_archivadas`) las trae de vuelta mezcladas con las activas, marcadas con el badge "📦 Archivada"
y con menor opacidad. Cada tarjeta tiene su botón "📦 Archivar"/"♻️ Reactivar"
(`toggleArchivoOT()` en `js/modules/materot.js`), y el mismo botón se repite arriba del título al abrir
el detalle de una OT puntual, para poder archivarla/reactivarla sin tener que volver a la grilla.

### 13.7 Modelo de datos — `sql/020_materiales_ot.sql` + `sql/021_materot_archivado.sql` + `sql/022_materot_kg_por_etapa.sql` + `sql/023_materot_ot_info.sql`

Cuatro tablas vigentes (ver `sql/schema.sql` para el estado final), sin RLS (mismo criterio que el
resto de `compras_*`):

- `compras_materot_items` — foto completa del archivo, reemplazada entera en cada carga (igual criterio
  que `compras_stock_saldos`). Guarda todas las columnas del export tal cual (incluido `estado`, sin
  recalcular — ver 13.1), más las columnas `kg_cotiz/kg_plan/kg_solic/kg_asig/kg_recibido/kg_entregado`
  sumadas en `sql/022_materot_kg_por_etapa.sql` cuando Capataz empezó a traer el kg de cada etapa (ver
  13.2).
- `compras_materot_ot_grupos` — la relación manual OT adicional → OT madre (ver 13.3). `n_ot_hija` como
  PK (una OT no puede ser adicional de más de una madre a la vez).
- `compras_materot_ot_archivadas` — qué OT efectiva está archivada (ver 13.6). `n_ot` como PK; sobrevive
  a cada reemplazo completo de `compras_materot_items` porque es una tabla aparte.
- `compras_materot_ot_info` — nombre de proyecto y cliente por OT (ver 13.4), export aparte de Tango.
  Foto completa, igual criterio que `compras_materot_items` pero sin relación con esa tabla (solo se
  cruza por `n_ot` al mostrar, no hay FK).

**Tabla obsoleta:** `compras_articulos_kg_equivalencia` (el factor kg-por-unidad de la primera versión,
ver 13.2) se renombró a `compras_articulos_kg_equivalencia_old` en `sql/022_materot_kg_por_etapa.sql`
en vez de borrarse — mismo criterio que `compras_seguros_old`/`compras_permisos_old` (sección 4.4): no
se pierde nada, solo deja de usarse. El módulo ya no la lee ni la escribe.

### 13.8 Decisiones tomadas y alcance actual

- **Instructivo de carga sin confirmar todavía**: el paso a paso que muestra el modal antes de elegir
  el archivo (`js/main.js`, `INSTRUCTIVOS.materot`) asume el mismo menú de Capataz que usa Cotizaciones
  (Venta y Compras → Movimientos → Gestión personalizada de ventas y compras) aclarando "la vista por
  OT" — no se confirmó con el usuario el nombre exacto de esa variante dentro de Capataz, revisar el
  texto cuando lo use de verdad por primera vez.
- **Fusionado con el módulo OT el 2026-11-06**: el viejo módulo OT (que leía `compras_cotizaciones_items.n_ot`,
  sin Cotizado/Planificado/Asignado/Recibido/Entregado ni presupuesto) era un subconjunto estricto de
  este módulo — se borró y Materiales OT pasó a ser el único/nuevo "OT" — ver 13.14.
  Con **Cotizaciones** el vínculo es el cruce de precios de 13.9/13.11, agregado el 2026-10-22.

### 13.9 Costo realizado — cruce con Cotizaciones

Pedido explícito del usuario (2026-10-22): "ponerle precio a cada uno de los ítems... armar un resumen
de costo realizado de cada OT... determinar el costo realizado del OT en materiales, y también que me
pueda decir cuánto me ahorré sacando de stock". Antes de construirlo se conversó el criterio (ninguna de
las dos preguntas tenía una respuesta obvia) y el usuario confirmó: **"por ahora lo mismo local, lo que
tenemos, y en el caso que no tenga el precio, no se lo pongamos... para ver cómo queda"** — una primera
versión simple, explícitamente provisoria ("después iremos ajustando").

- **De dónde sale el precio — primero por OT, después genérico** (ajustado 2026-10-24, pedido explícito
  del usuario: "a veces algunos precios varían según la OT" — distinta cantidad, distinto momento,
  distinta negociación con el proveedor). Materiales OT no tiene precios propios — se cruza cada
  `cod_articulo` de la OT contra `compras_cotizaciones_items`/`compras_cotizaciones_precios` buscando el
  precio del proveedor **ganador** (`ganador_proveedor_id`). `precioParaItem()` en
  `js/modules/materot.js` prueba primero `PRECIO_POR_ARTICULO_OT` — el precio ganador más reciente de una
  solicitud de Cotizaciones cuyo `n_ot` coincide exactamente con el `n_ot` del ítem (comparado ya sin
  ceros a la izquierda, mismo `formatOT()` de siempre) — y solo si no hay ninguno, cae al genérico
  `PRECIO_POR_ARTICULO` (el más reciente de **cualquier** OT/solicitud, como antes). **Caso real
  verificado con datos reales (2026-10-24):** el artículo `CH1/4A`, cotizado en la misma solicitud al
  mismo proveedor ganador, tiene dos ítems con `n_ot` distinto (`596` y `604`) — antes el "más reciente
  global" podía resolver de forma ambigua entre fechas iguales (misma solicitud, mismo `created_at`);
  ahora cada OT toma el precio de su propia fila, determinístico. El `n_ot` que se compara es siempre el
  **del ítem individual**, nunca el de la OT "madre" que agrupa adicionales en este módulo (ver 13.3) —
  esa agrupación es un concepto exclusivo de Materiales OT, Cotizaciones no la conoce. En la tabla de la
  pestaña Costo, un precio que salió del cruce por-OT se marca con **🎯** (tooltip "precio cotizado
  específicamente para esta OT"); sin la marca, es el genérico de siempre. Un mismo artículo puede
  haberse cotizado varias veces (en la misma OT o en otras) — se toma siempre la **más reciente** (por
  `compras_cotizaciones.created_at`), no un promedio ni la más barata histórica, mismo criterio de "no
  inventar, usar el dato real más actual" que el resto del tablero. `cargarPreciosCotizaciones()` arma
  los dos mapas en la misma consulta (no hace falta una query aparte) una sola vez (**lazy**, recién al
  entrar por primera vez a la sub-pestaña "💰 Costo" de alguna OT, no en cada visita al módulo) y los
  cachea en memoria para el resto de la sesión.
- **Un artículo que nunca se cotizó queda "Sin cotización", sin precio inventado** — la fila sigue
  apareciendo en la tabla (con el Comprado/Asignado reales) pero las columnas de costo quedan vacías, a
  propósito, para no ensuciar los totales con un número inventado.
- **Chequeo de unidad — siempre KG cuando Cotizaciones cotiza por KG** (corregido 2026-10-22, pedido
  explícito del usuario tras ver casi todos los ítems de perfiles/ángulos marcados "⚠️ unidad distinta":
  "siempre se tiene que tomar el KG como unidad de medida"). La primera versión exigía que `umc`
  (Cotizaciones) y `ume` (Materiales OT) coincidieran como texto — pero perfiles/chapas/ángulos se
  cotizan en Cotizaciones por **KG** (ver 9.1: "kg para perfiles/chapas"), mientras que Materiales OT a
  veces los mide nativamente en `MTS`/`MT2` (longitud/superficie) — con ese chequeo, prácticamente
  cualquier perfil o ángulo quedaba "sin costear" aunque sí tenía precio cargado, porque `ume` y `umc`
  nunca iban a coincidir como texto para ese artículo. `cantidadParaCosto()` en `js/modules/materot.js`
  ahora distingue: si el precio ganador está cotizado en `KGS`, se usa siempre el **kg equivalente** del
  ítem (`kgsItem()`, el mismo que ya usa toda la pestaña Detalle — ver 13.2) para Comprado/Asignado, sin
  importar en qué unidad lo mida esta OT — es el mismo peso físico, no una conversión inventada. Solo si
  el precio está en otra unidad (`UNI`/`LTS`, ej. bulonería/pintura) se sigue exigiendo que coincida con
  la unidad nativa del ítem (`ume === umc`), usando la cantidad nativa como antes — ahí no hay un
  equivalente en kg que tenga sentido multiplicar contra un precio por unidad/litro. El "⚠️ unidad
  distinta" queda como aviso real para ese caso residual, no como el estado por defecto.
- **Costo realizado (Comprado)** = cantidad (en KG si el precio está cotizado en KG, nativa en caso
  contrario — ver arriba) `× precio`. **Ahorro por stock asignado** = cantidad (misma regla) `× precio`
  — no es un gasto real, es la referencia de cuánto hubiera costado comprar lo que en cambio se cubrió
  con stock existente. Las dos cosas se muestran **separadas**, nunca sumadas entre sí (mezclarlas
  confundiría gasto real con valor de inventario que ya se tenía).
- **Monedas**: se agrupan por separado (ARS/USD, mismo criterio de "no mezclar" de todo el tablero, ver
  9.2 punto 7) con el mismo patrón de **"Tipo de cambio" de referencia** que ya usa Cotizaciones/
  Consolidado (`mroc_tipo_cambio`, no se guarda en ningún lado) para mostrar un total combinado en pesos
  si hace falta.
- **Alcance de esta primera versión**: solo vive en la sub-pestaña "💰 Costo" de **cada OT puntual**
  (`renderCosto()`) — todavía no hay un total agregado en el Dashboard del módulo, a propósito, para
  poder revisar primero cómo da por OT antes de sumarlo todo.

**Bug real corregido (2026-10-23): la pestaña Costo quedaba "pegada" a la última OT vista.** Reportado
por el usuario con capturas reales — OT 604 ("Estructuras para cinta — Siderca SAIC") y OT 550
("Filtros de GAC Fase Vapor — YPF", con sus adicionales) mostraban exactamente los mismos números de
costo/ahorro/horas, a pesar de ser obras distintas. La causa: el listener de las sub-pestañas
(`init()`) solo llamaba a `renderCosto()` la primera vez que hacía falta *cargar* los datos
(`!PRECIO_POR_ARTICULO || !HORAS_POR_OT`) — `mostrarTabOT()` solo muestra/oculta el panel, no lo
repinta. Como `abrirDetalle()` siempre resetea a la sub-pestaña "Resumen" al abrir una OT nueva, el
flujo real era: abrir OT 604 → entrar a Costo (primera vez, carga datos, pinta bien) → volver a "Por
OT" → abrir OT 550 → entrar a Costo de nuevo → como los datos ya estaban en caché, la condición daba
falso y **nunca se volvía a llamar a `renderCosto()`** — el panel quedaba con el HTML de la OT anterior
(604), sin ningún error visible. Afectaba tanto al costo de materiales como a las horas (sección
siguiente) desde que existe la pestaña, no es un bug nuevo de las horas. Corregido separando las dos
cosas: `if (!PRECIO_POR_ARTICULO || !HORAS_POR_OT) await Promise.all(...)` (carga solo si hace falta)
y, afuera de ese if, `if (OT_TAB === 'costo') renderCosto()` **siempre** — así cada click en la
sub-pestaña repinta contra la OT que esté activa en ese momento, haya que esperar una carga o no.

**Horas por OT — cruce con el Tablero RRHH (2026-10-22):** el usuario retomó el pedido de horas que
había quedado afuera ("por el momento creo que avanzamos solamente con los materiales") con un pedido
explícito y más concreto: "quiero que tenga las horas... que me saques la cantidad de horas, por
ejemplo, de armado, soldadura, de corte, de movimiento, etc... que esté dentro de este resumen de OT
más de los kilos comprados, los kilos asignados, los kilos ahorrados, etcétera" — con el objetivo final
de armar un costo de proyecto y compararlo contra presupuesto. Antes de construir se investigó dónde
vive ese dato: **`Tablero_RRHH/components/horas-ot.js`** (otro proyecto del mismo usuario, carpeta
`Tablero_RRHH` en OneDrive) carga el export de Capataz "Gestión Personalizada PCP" a una tabla
**`horas_ot_detalle`** — confirmado que vive en el **mismo proyecto Supabase** que usa este tablero
(`bmueojeeexheprteavay.supabase.co`), así que no hace falta ninguna credencial nueva. Se verificó con
datos reales (OT 596, vía API) que esa tabla trae exactamente las categorías que pidió el usuario
("APOYO Y ARMADO", "CORTE GENERAL", "SOLDADURA", "GRANALLA", "PINTURA", "MOVIMIENTO DE MATERIALES",
etc. en la columna `operacion`) agrupadas por `ot` — mismo número de OT que ya usa Materiales OT, solo
que sin los ceros a la izquierda (mismo formato que ya produce `formatOT()` acá).

Antes de implementar se le preguntaron tres decisiones explícitas al usuario (ninguna inferible del
código ni de la consigna), las tres resueltas con la opción recomendada:
- **Alcance**: solo horas por categoría, **sin convertir a pesos ni comparar contra presupuesto
  todavía** — no existe en ningún tablero una tarifa $/hora ni una fuente de presupuesto de horas/costo
  (se buscó explícitamente antes de preguntar). Queda para una vuelta futura, igual criterio de "primera
  versión simple, se va ajustando" que ya se usó para el costo de materiales.
- **Agrupación**: las horas de una OT "adicional" se suman bajo su OT madre, igual que ya se hace con
  los kilos (sección 13.3) — necesitó su propio mapeo porque `horas_ot_detalle.ot` usa el N° de OT sin
  ceros (`mapaMadresFormateado()`, igual que `mapaMadres()` pero con las claves/valores pasados por
  `formatOT()`), a diferencia de `compras_materot_items.n_ot` que los conserva.
- **Filtro**: se replica exactamente el mismo filtro que el propio Tablero RRHH aplica antes de
  totalizar (`cargarFilasOT()` en `horas-ot.js`) — excluye horas anómalas (`anomalo = true`, más de 16h
  en un día — carga acumulada de costeo, no asistencia real de ese día) y excluye al personal **mensual**
  completo (no usa Capataz como su forma habitual de registrar horas, carga de forma inconsistente) —
  así los números de horas por OT coinciden entre los dos tableros en vez de divergir por un criterio
  distinto. Esto reusa `rrhh_puestos_config` (desc_puesto → tipo mensual/quincenal) y `empleados`
  (legajo, empresa, desc_puesto), las mismas tablas de legajos que Flota ya lee para el personal
  habilitado (ver sección 4.4) — un puesto sin fila en `rrhh_puestos_config` queda "sin_asignar" (no se
  excluye), mismo criterio que `tipoPuesto()` en el Tablero RRHH.

`cargarHorasPorOT()` en `js/modules/materot.js` arma `HORAS_POR_OT` (`Map` de OT-sin-ceros →
`Map`(categoría → horas)) con una sola carga **lazy**, junto con `cargarPreciosCotizaciones()` (mismo
disparador: la primera vez que se abre la sub-pestaña "💰 Costo" de alguna OT, `Promise.all` de los dos)
— mismo criterio de "no traer si no se usa" de siempre. `renderHorasOT()`, llamada al final de
`renderCosto()`, pinta un KPI de horas totales y una tabla Categoría/Horas/% debajo de la tabla de costo
de materiales, dentro de la misma sub-pestaña — es contexto del mismo resumen de costo de la OT, no una
pestaña nueva. Es independiente del cruce de precios (puede faltar uno y mostrarse el otro igual), pero
en la práctica los dos se cargan siempre juntos.

Pendiente, explícitamente diferido por el usuario en esta misma conversación: convertir las horas a
costo en pesos (falta definir una tarifa $/hora, posiblemente distinta por categoría) y la comparación
contra presupuesto (todavía no existe esa fuente de datos en ningún tablero — habría que definir de
dónde sale antes de construirla).

### 13.10 Resumen enriquecido — tablero de costo realizado por OT

Pedido explícito del usuario (2026-10-23), mirando la pestaña "Resumen" tal como había quedado (3 KPIs
chicos + 2 gráficos): "mejoremos todo este sistema de resumen, quiero que sea súper completo... que me
ayude a analizar la información... y que sea moderno, [...] fácil de leer, interpretar". Pidió también
investigar qué se usa habitualmente para calcular un "costo realizado de OT" — antes de tocar código se
revisó qué datos ya existían en el propio módulo (no se agregó ninguna tabla ni fuente nueva):

- **El "presupuesto" ya existía, en kg**: `cant_cotiz`/`kg_cotiz` (sección 13.1) es literalmente "lo que
  Presupuestos dijo que iba a hacer falta" — un presupuesto real, solo que en kilos y no en pesos. Nunca
  se había comparado contra lo que terminó pasando. Cruzarlo contra Cubierto (Comprado + Asignado) da un
  **desvío real vs. presupuesto** sin inventar ninguna tarifa ni esperar ningún dato nuevo — es la pieza
  central de este rediseño y la que más directamente sirve para "mejorar la cotización" a futuro: señala
  qué rubros/artículos Presupuestos viene subestimando o sobreestimando de manera sistemática.
- **HH por tonelada** (horas cargadas / (kg Cubierto ÷ 1000)) es el indicador de productividad estándar
  en un taller de estructuras metálicas/fabricación por proyecto (mano de obra por tonelada producida) —
  se agregó cruzando los KGS que ya calcula el módulo con las horas de la sección 13.9, sin pedir ningún
  dato adicional.
- El resto (costo $/kg promedio, cobertura de precio, costo y proveedores por rubro) son desgloses del
  mismo cruce con Cotizaciones que ya existía para "Costo realizado" (13.9), solo que antes solo se
  veían en la tabla línea por línea de la pestaña Costo — acá se resumen y visualizan.

**Qué cambió en la pestaña "📊 Resumen"** (antes: Ítems/OK/DIF + donut + un bar simple de KGS comprados
por rubro) — ahora cuatro grupos de KPIs con título propio, más gráficos y una tabla de alertas:

1. **📦 Avance físico (kg)** — Cotizado (Presupuestos), Cubierto (comprado+asignado), % Avance de compra
   (Cubierto/Solicitado, con una barra de progreso chica — `.mprog`/`.mprog-fill`, CSS nuevo) y **Desvío
   vs. Cotizado** (%, coloreado: rojo si se pasó más de 15%, verde si quedó dentro, celeste/accent si
   quedó más de 15% por debajo — "accent" en vez de rojo para no leer "quedó bajo presupuesto" como algo
   necesariamente malo, puede ser simplemente que falta comprar todavía).
2. **💰 Costo real** — Costo realizado (comprado), Ahorro por stock asignado, **Valor total de material
   usado** (comprado + ahorro, nuevo — la referencia de "cuánto vale en total el material que se usó en
   esta OT, se haya comprado o sacado de stock"), **Costo promedio por kg** (nuevo, solo si el costo
   quedó en una sola moneda — con dos monedas mezcladas se muestra "–" en vez de promediar monedas
   distintas, mismo criterio de siempre) y Cobertura de precio (% de ítems con precio encontrado en
   Cotizaciones, con el detalle "N de M ítems con precio" debajo).
3. **👷 Mano de obra (Capataz)** — Horas cargadas, **HH por tonelada cubierta** (nuevo, ver arriba) y la
   categoría con más horas de un vistazo (nuevo).
4. **✅ Calidad de carga** — Ítems/OK/DIF, igual que antes.

Gráficos: el donut OK/DIF se mantiene; el bar de "KGS comprados por rubro" se **reemplazó** por
**"Cotizado vs. Cubierto por rubro"** (`renderBarrasCotizadoVsCubierto()`, grouped bar — dos series por
rubro) porque es estrictamente más informativo en el mismo espacio y la misma dimensión (rubro) —
muestra de un vistazo en qué rubros el desvío es mayor, no solo cuánto se compró. Se suman **"Horas por
categoría"** (bar, de la sección 13.9) y, dinámicos según cuántas monedas tenga el costo de esta OT (uno
o dos `.chart-card` según haga falta, mismo patrón que ya usa Cotizaciones/OT — ver 9.2 punto 7),
**"Costo comprado por rubro"** y **"Top proveedores (costo comprado)"** — estos dos últimos agrupan
`calcularCosto(items).filas` por `agrupacion`/`proveedor_nombre` respectivamente
(`agruparCostoPor()`/`renderGrupoPorMoneda()` en `js/modules/materot.js`, genérico para no duplicar
código entre los dos).

**Tabla "⚠️ Mayor desvío vs. presupuesto (por artículo)"** (nueva, `topDesvios()`/`renderTablaDesvios()`):
los 8 artículos donde `Cubierto − Cotizado` (en kg) es mayor en valor absoluto, con el kg de cada lado,
el desvío en kg (signado, rojo si se excedió / verde si quedó por debajo) y en % — descarta antes los
ítems "sin movimiento" (ruido de catálogo, ver 13.5) y los que no tienen ni Cotizado ni Cubierto cargado
(nada que comparar). Es la lista concreta para revisar antes de la próxima cotización de un rubro
parecido — "qué nos salió mal/bien en los números", en palabras del pedido original.

**Refactor para no duplicar lógica**: `calcularCosto(items)` (antes lógica inline de `renderCosto()`) y
`calcularHoras(ot)` (antes inline de `renderHorasOT()`) quedaron como funciones puras reusadas tanto por
el Resumen como por la pestaña Costo — la pestaña Costo sigue mostrando exactamente lo mismo que antes
(la tabla línea por línea), solo que ahora comparte el cálculo en vez de repetirlo.

**El Resumen ahora necesita los mismos datos que la pestaña Costo desde el primer momento** (antes solo
se cargaban al entrar a "💰 Costo"): `renderDetalle()` dispara `cargarPreciosCotizaciones()` +
`cargarHorasPorOT()` apenas se abre cualquier OT (si todavía no están en caché) y repinta el Resumen
cuando terminan — como son lazy/singleton para toda la sesión (ver 13.9), en la práctica esto es una
sola carga extra la primera vez que se abre CUALQUIER detalle de OT en la sesión, nunca más. Lleva una
**guarda de carrera** (`otAlAbrir`, comparado contra `OT_ACTUAL` dentro del `.then()`) para no repetir el
bug recién corregido de la pestaña Costo (ver más abajo) si el usuario cambia de OT mientras esa carga
todavía está en vuelo.

**Bug real corregido en el mismo día, antes de este rediseño:** el usuario reportó con capturas reales
que OT 604 y OT 550 mostraban exactamente los mismos números de costo/horas a pesar de ser obras
distintas. Causa: el listener de las sub-pestañas solo llamaba a `renderCosto()` la primera vez que hacía
falta *cargar* los datos — como `PRECIO_POR_ARTICULO`/`HORAS_POR_OT` ya estaban en caché de la OT
anterior, cambiar de OT y volver a entrar a "💰 Costo" nunca disparaba un repintado, dejando el panel con
el HTML de la OT vieja. Corregido separando "cargar si hace falta" de "repintar siempre que se entra a la
pestaña" — la guarda de carrera de más arriba sigue el mismo espíritu para el nuevo flujo del Resumen.

**Alcance de esta vuelta** — lo que se dejó explícitamente afuera:
- Sigue sin existir un $/hora ni un presupuesto en pesos — el "Desvío vs. Cotizado" es en kg, no en
  plata, y las horas se muestran en cantidad, no costeadas (mismo TBD que ya estaba anotado en 13.9).
- Sin agregado al Dashboard del módulo — este resumen enriquecido vive por ahora solo en el detalle de
  cada OT puntual, mismo criterio que 13.9 ("revisar primero cómo da por OT antes de sumarlo todo").
- El tipo de cambio de referencia (`mroc_tipo_cambio`) sigue viviendo solo en la pestaña Costo, no se
  trajo al Resumen — el Resumen no mezcla monedas en ningún KPI (`Costo promedio por kg` se oculta si
  hay más de una moneda, en vez de convertir).

### 13.11 Precio por OT + tipo de cambio automático (2026-10-24)

Dos ajustes al cruce con Cotizaciones de la sección 13.9, pedidos juntos por el usuario: "yo tengo
solicitudes de compra y tienen un número y también una OT... si corresponde a esa OT tendría que ser el
precio con el que se compró para esa OT... porque sucede que a veces algunos precios varían según la
OT" + "a las cosas en pesos... cargar una cotización de todos los días del dólar... para que puedas
tomar como referencia".

- **Precio por OT, antes de caer al genérico**: `precioParaItem()` en `js/modules/materot.js` prueba
  primero `PRECIO_POR_ARTICULO_OT` — el precio ganador más reciente de una solicitud de Cotizaciones
  cuyo `n_ot` coincide exactamente con el `n_ot` del ítem (sin ceros a la izquierda, mismo `formatOT()`
  de siempre) — y solo si no hay ninguno cae al genérico `PRECIO_POR_ARTICULO` (más reciente de
  cualquier OT, como antes). **Verificado con un caso real antes de dar por buena la lógica:** el
  artículo `CH1/4A`, cotizado en la misma solicitud al mismo proveedor ganador, tiene dos ítems con
  `n_ot` distinto (`596` y `604`) — antes el "más reciente global" podía resolver de forma ambigua entre
  fechas iguales (misma solicitud, mismo `created_at`); ahora cada OT toma el precio de su propia fila,
  determinístico. El `n_ot` que se compara es siempre el **del ítem individual**, nunca el de la OT
  "madre" que agrupa adicionales acá (ver 13.3) — esa agrupación es exclusiva de Materiales OT,
  Cotizaciones no la conoce. En la tabla de la pestaña Costo, un precio que salió del cruce por-OT se
  marca con **🎯** (tooltip "precio cotizado específicamente para esta OT"); sin la marca, es el genérico.
  `cargarPreciosCotizaciones()` arma los dos mapas en la misma consulta (agregó `n_ot` al `select`, no
  hace falta una query aparte).
- **Tipo de cambio**: ver 13.12 — dejó de ser un campo manual/precargado para pasar a ser un tipo de
  cambio histórico automático, resuelto por ítem según la fecha real en que se confirmó esa compra.

### 13.12 Costo realizado — todo convertido a dólares, con el tipo de cambio del DÍA DE COMPRA (2026-10-24)

Pedido explícito del usuario, viendo que la sección 13.9/13.10 mezclaba pesos y dólares en los mismos
KPIs ("U$S 3.793,37 + $234.754,42"): **"la idea es que me traiga todo en dólares porque me trae pesos
más dólares"**. Pero el pedido no se quedó en "convertir a dólares" — agregó una condición económica
clave: **"tené en cuenta que cargar el histórico es para que pases a dólares los precios en pesos, es
decir si se compró el 10 de octubre tiene que tomar a ese día el valor dólar... no convertirlo al día de
hoy porque si hoy subió el dólar me va a de la nada incrementar algo que no pagué"** — un costo ya
pagado no puede cambiar de valor en dólares porque el dólar se mueva *después*; hay que usar el tipo de
cambio del día real de la compra, no el de "hoy". Esto es exactamente para lo que se había armado el
histórico de la sección 12.5/12.6 — hasta acá solo se usaba para precargar un campo manual de "hoy", sin
aprovechar que ya guarda la serie completa día por día.

- **De qué fecha sale el "día de compra" de cada ítem**: `compras_cotizaciones_items.confirmado_en` (el
  timestamp real de cuando se tocó "✅ Confirmar compra" — ver sección 14.1, ya usado por Consolidado de
  Compras) si existe; si no (ítem todavía no confirmado, o de antes de que existiera esa columna), cae a
  la fecha de creación de la solicitud de Cotizaciones (`compras_cotizaciones.created_at`) como
  aproximación — mismo criterio de backfill que ya usa Consolidado. `cargarPreciosCotizaciones()` suma
  `confirmado_en` al `select` y arma `fechaCompra` (recortada a `YYYY-MM-DD`) dentro de cada `precioInfo`,
  tanto en el mapa genérico como en el mapa por-OT de 13.11.
- **Conversión**: en `calcularCosto()`, un precio en **USD** se usa tal cual (no hace falta convertir
  nada — un dólar de entonces vale lo mismo que un dólar de ahora, a diferencia de un peso). Un precio en
  **ARS** se divide por `dolarEnFecha(precioInfo.fechaCompra).venta` — el dólar oficial vigente ESE día
  (ver `js/utils.js` 12.6: si esa fecha exacta no tiene cotización propia —fin de semana, feriado—, toma
  la última disponible hacia atrás, nunca hacia adelante). `DOLAR_HISTORICO` (copia local del Map
  completo de `obtenerHistoricoDolarCompleto()`) se carga lazy junto con
  `cargarPreciosCotizaciones()`/`cargarHorasPorOT()` (misma guarda de carrera `otAlAbrir`) para poder
  resolver la fecha de cada ítem de forma sincrónica dentro de `calcularCosto()`, sin tener que volver
  async toda la cadena de render.
- **Sin inventar cuando falta el dato**: si no hay ninguna cotización del dólar cargada hasta esa fecha
  (ej. el histórico no llega tan atrás todavía), el ítem queda marcado **"⚠️ sin T.C. de su fecha"**
  (`nSinTipoCambio`, KPI propio en la pestaña Costo) en vez de usar cualquier otro tipo de cambio a mano
  — mismo criterio de "no inventar" de siempre, igual que "sin cotización"/"unidad distinta".
- **Qué cambió en la UI**: el campo manual **"Tipo de cambio" se eliminó** (`mroc_tipo_cambio`, con su
  listener y los sub-labels "≈ combinado") — ya no hace falta, el tipo de cambio se resuelve solo por
  ítem. Las sumas que antes se mostraban como "U$S X + $Y" (chips por moneda) ahora son **un solo monto
  en USD** en los dos lugares: el Resumen (sección 13.10 — Costo realizado, Ahorro por stock, Valor
  total de material, Costo promedio por kg, todos con el sufijo "(USD)" en el label) y la pestaña Costo
  (tabla línea por línea: columnas "Costo comprado (USD)"/"Ahorro stock (USD)", con un tooltip por celda
  que dice si ya estaba en dólares o con qué fecha/cotización se convirtió). "Costo por rubro"/"Top
  proveedores" (gráficos del Resumen) dejaron de necesitar "un gráfico por moneda" — con todo en USD
  siempre es un único gráfico (`agruparCostoPor()` ahora agrupa directo en una sola clave `'USD'`, sin
  tocar `renderGrupoPorMoneda()`, que se mantuvo genérica a propósito).
- **Verificado con un caso real antes de dar por buena la cuenta**: artículo `BULO5/8X11/2Bg` (OT 596),
  precio ganador $550,68 ARS, `confirmado_en` = 2026-10-21, comprado = 5 UNI → costo en pesos
  $2.753,40 → dólar oficial del 21/10/2026: $1.545 (venta) → **≈ U$S 1,78** — un número chico y
  razonable para una compra de bulones, confirmado contra la API directamente antes de dar el cálculo
  por bueno.

### 13.13 Presupuesto en precio por OT — cargado POR ARTÍCULO (2026-10-30)

Pedido explícito del usuario: "quiero que sumemos lo presupuestado en precio. Yo lo tengo en un PDF
quisiera que por ahora se pueda agregar a mano y luego vemos de alguna forma de automatizarlo.
Lógicamente la idea sería poder comparar presupuestado vs. comprado/asignado". Hasta acá el único
"presupuesto" del módulo era `cant_cotiz`/`kg_cotiz` — en **kg**, viene solo del export de Capataz (ver
13.1/13.10). Esto es distinto: un monto en **dinero**, que Presupuestos arma aparte en un PDF que el
módulo no puede leer todavía — por eso se carga a mano, con la idea explícita de automatizarlo más
adelante (ver TBD en sección 17).

**Primera versión (descartada el mismo día): un monto único por OT.** El primer diseño pedía un solo
total en ARS o USD por OT, con una fecha para convertir. El usuario, al ver el modal, aclaró que en
realidad el dato que tiene es otro: **"lo que yo quiero es poner por artículo los precios en USD a los
que se cotizó, ese dato lo tengo"** — tiene, del mismo PDF, un precio por cada artículo, no un total a
mano alzada. Se rehizo el feature entero sobre esa base.

**Un precio en U$S/KG por artículo, dentro de cada OT** (`compras_materot_presupuesto_precios`, ver
[`sql/031_materot_presupuesto.sql`](sql/031_materot_presupuesto.sql)) — clave `(n_ot, cod_articulo)`,
con `n_ot` siempre la **OT efectiva** (madre, si tiene adicionales agrupadas — mismo criterio que el
archivado, sección 13.6): el presupuesto es un documento por obra, no por cada N° de OT hija individual.
Se edita directo en la pestaña **Detalle** de cada OT: una columna nueva **"Precio presup. (U$S/kg)"**
(`guardarPrecioPresupuesto()` en `js/modules/materot.js`) con un input de texto por fila — mismo patrón
que cualquier precio editable del tablero (se guarda solo al salir del campo, sin botón "Guardar", y
acepta coma decimal). Dejarlo vacío borra el precio cargado para ese artículo.

**Siempre U$S por KG** (preguntado explícitamente al usuario antes de construirlo — la diferencia entre
interpretar el número como $/metro o $/kg puede ser de 40-50 veces para un perfil): se multiplica contra
`kg_cotiz` del artículo (`kgsItem(it).cotiz`, ver 13.2) — la cantidad que Presupuestos dijo que iba a
necesitar, al precio que Presupuestos cotizó, las dos cosas de la misma fuente — mismo criterio de
"siempre KG" que ya usa el cruce con Cotizaciones de "Costo realizado" (ver 13.9). Como ya está en
dólares, no hace falta ninguna conversión ni fecha de por medio — a diferencia del monto único
descartado, que sí necesitaba resolver un tipo de cambio.

**Total presupuestado de la OT** = suma de `kg_cotiz × precio` entre todos los artículos que tengan
precio cargado (`calcularPresupuesto()`) — un artículo sin precio no entra en la suma ni se inventa
nada, pero sí cuenta aparte para mostrar la cobertura ("N de M ítems con precio cargado").

**Dónde se ve**: en la pestaña **Resumen**, dos KPIs en el grupo "💰 Costo real" — **"Presupuestado
(USD)"** (con la cobertura como subtítulo) y **"Desvío vs. presupuesto (USD)"** = (Costo realizado +
Ahorro por stock asignado) − Presupuestado, en rojo si se excedió y verde si quedó por debajo —
comparando contra el **valor total de material usado** (comprado + asignado), no solo contra lo
comprado, porque el presupuesto cubre todo el material que se iba a necesitar, se haya terminado
comprando o cubierto con stock. Sin ningún artículo con precio cargado, ambos quedan en "–". En la
pestaña **Detalle**, debajo del input de cada fila se muestra el valor presupuestado de esa línea
puntual ("≈ U$S X"), para poder revisar artículo por artículo antes de mirar el total.

**Alcance de esta primera versión** (mismo criterio que "Costo realizado", ver 13.9): solo vive en el
detalle de **cada OT puntual**, no hay un total agregado en el Dashboard del módulo todavía — se agrega
más adelante si hace falta, una vez que se revise cómo da OT por OT.

**Comparativo línea por línea, en la pestaña "💰 Costo"** (pedido explícito del usuario, 2026-11-02:
"necesitaría acá tener un comparativo de comprado vs cotizado" — viendo la tabla artículo por artículo
de esa pestaña, que hasta acá solo mostraba lo realmente comprado/asignado, sin ningún punto de
comparación). `renderCosto()` suma cuatro columnas a esa tabla: **"Cotizado (kg)"** (lo que Presupuestos
dijo que iba a necesitar para ese artículo, `kgsItem(it).cotiz` — mismo dato que ya se ve en Detalle/
Resumen, ver 13.1/13.10) junto a **"Comprado"**, y **"Precio presup. (U$S/kg)"** / **"Valorizado presup.
(USD)"** (= Cotizado × precio presupuestado) junto a **"Precio unit."**/**"Costo comprado (USD)"**, más
una columna **"Desvío (USD)"** = Costo comprado − Valorizado presupuestado (rojo si se excedió, verde si
quedó por debajo). Como el precio presupuestado ya está en dólares (ver más arriba), estas columnas se
muestran **igual** aunque la fila esté "Sin cotización" o "⚠️ sin T.C. de su fecha" del lado de lo
comprado (dos problemas independientes: no tener con qué valorizar lo comprado no impide saber cuánto se
había presupuestado para ese artículo) — en esos casos "Desvío" queda en "–" porque no hay costo
comprado real con qué comparar, no se inventa nada. Un artículo sin precio presupuestado cargado muestra
"Sin presupuesto" en vez de "0" o un desvío inventado.

**"Precio unit." siempre en dólares** (corregido el mismo día, pedido explícito del usuario: "pasame
todo a dólares es un quilombo así" — la columna mostraba el precio en la moneda REAL cargada en
Cotizaciones para cada fila, mezclando "$" y "U$S" según el caso, a diferencia de "Costo comprado (USD)"
que sí ya estaba siempre convertido). Ahora "Precio unit. (USD)" también convierte un precio en ARS con
el mismo dólar oficial de la fecha de esa compra (`f.tcUsado`, el mismo que ya usa "Costo comprado") — el
precio original en su moneda nativa no se pierde, queda en el tooltip de la celda. El 🎯 (precio
cotizado específicamente para esta OT, ver 13.9) se mantiene al lado del valor ya convertido.

**Orden de columnas: Presupuesto antes que Real** (corregido el mismo día, pedido explícito del usuario:
"quisiera que tenga mas sentido esto me estas poniendo el precio presupuestado ultimo y considero que
deberia primero mostrar el precio cotizado luego el precio comprado"). Antes de reordenar se investigó
qué columnas suele mostrar un reporte de presupuesto-vs-real de este estilo (plantillas de
budget-vs-actual de obra/manufactura) — confirma la intuición del usuario: el orden estándar es
Presupuesto → Real → Diferencia, nunca al revés. La tabla de la pestaña "💰 Costo" quedó así: Código /
Descripción / Rubro / **Cotizado (kg) / Precio presup. (U$S/kg) / Valorizado presup. (USD)** / Comprado /
Precio unit. (USD) / Costo comprado (USD) / Desvío (USD) / Desvío (%) / Asignado / Ahorro stock (USD) —
con un encabezado de dos filas (`<thead>` con una fila de grupos por `colspan` arriba:
"📋 Presupuesto" / "🛒 Real (comprado)" / "📊 Diferencia" / "📦 Stock") para que las tres columnas de
presupuesto, las tres de lo comprado, y las dos de diferencia se lean como bloques, no como una lista
plana de 13 columnas sueltas — mismo patrón de grupo visual, llevado a la tabla.

**Desvío también en %** (mismo pedido de "optimizar", misma investigación): además del monto en dólares,
se sumó una columna **"Desvío (%)"** (`desvio / valorPresupUSD × 100`) al lado de "Desvío (USD)" — es
estándar mostrar las dos formas juntas en este tipo de reporte (el monto para dimensionar, el % para
comparar artículos de magnitudes distintas). Mismo color que "Desvío (USD)" (rojo si se excedió, verde si
quedó por debajo) — **sin un umbral que decida cuándo "alertar"**: cualquier desvío real se muestra con
su signo, a propósito, mismo criterio que ya se usa en el aviso de variación de precio de Cotizaciones
(ver 9.7, "sin umbral de negocio... cualquier variación real se muestra"). Se investigó si convenía un
umbral de alerta tipo "±10%" (práctica común en dashboards de procurement) y se descartó a propósito por
esa misma razón — no inventar un punto de corte de negocio que el usuario no pidió.

**KPI nuevo: "Costo proyectado total (USD)"** (mismo pedido de "optimizar" — versión simplificada de lo
que en gestión de proyectos se llama Estimate at Completion/EAC, investigado antes de construir: la
fórmula completa con CPI/SPI es para proyectos grandes, no aplica acá, pero la idea simple sí —
"gastado hasta ahora + lo que falta, estimado"). `calcularProyectado()` en `js/modules/materot.js` suma
**lo ya cubierto** (Costo realizado + Ahorro por stock asignado — lo mismo que ya se llama "Valor total
de material usado" en el Resumen, ver más arriba) más **lo que todavía falta cubrir** valorizado al
precio presupuestado: para cada artículo, `max(0, Cotizado − Comprado − Asignado)` en kg, multiplicado
por su precio presupuestado — mismo precio que ya se carga por artículo en Detalle, no uno nuevo. Un
artículo pendiente sin precio presupuestado cargado no se estima (no se inventa un precio) y queda
contado aparte en el subtítulo del KPI ("N pendiente(s) sin ese precio, no incluido(s)"), para que la
proyección avise que está incompleta en vez de mostrar un total que parece cerrado sin estarlo. Mismo
KPI de **Presupuestado (USD)** y **Desvío vs. presupuesto (USD)** que ya existían en el Resumen (13.13,
más arriba) se sumaron también acá, en la misma pestaña Costo, para no tener que ir y volver entre las
dos pestañas para ver el total contra el detalle línea por línea.

**Lo que se investigó y se decidió NO sumar, por ahora**: una columna "comprometido" (lo ya pedido/en OC
pero aún no recibido/pagado) — el "Comprado" de este módulo ya nace de una decisión ya tomada en
Cotizaciones (ganador confirmado), no hay un estado intermedio real que trackear acá; una fila TOTAL al
pie de la tabla — se descartó porque "Comprado"/"Asignado" están en la unidad nativa de cada artículo
(kg, lts, uni, mts mezclados fila por fila) y sumarlos sin convertir daría un total sin sentido, mismo
problema que ya evitan los "Resumen por proveedor" de Cotizaciones (ver 9.2 punto 8) — los nuevos KPIs
de cabecera (Presupuestado/Costo realizado/Desvío/Proyectado, todos en USD) ya cumplen ese rol de "total
a nivel OT" sin ese problema.

**El presupuesto no siempre es por KG** (corregido 2026-11-02, caso real reportado por el usuario viendo
la OT 617: la bulonería — tuercas, bulones — aparecía con "0 kg" cotizado, y cargarle un precio en
U$S/kg contra esa cantidad siempre daba U$S 0; "no es representativo, los bulones no van a tener kg").
La decisión original de la sección 13.13 ("siempre U$S por KG") asumía el caso típico del rubro
(perfiles/chapas/ángulos), pero Capataz directamente no calcula ningún peso para artículos que se
cuentan por unidad o se miden por litro (bulonería, pintura) — para esos, `kg_cotiz`/`kg_plan`/etc. son
sistemáticamente 0, sin importar cuánta actividad real tenga el artículo. `tieneKgEquivalente(it)` en
`js/modules/materot.js` detecta esto mirando si CUALQUIERA de las 7 etapas en kg (Cotizado/Planificado/
Solicitado/Comprado/Asignado/Recibido/Entregado) es distinta de cero — si ninguna lo es, el artículo no
tiene un peso real que trackear y `cantidadesPresup(it)` pasa a usar su **cantidad y unidad nativas**
(`cant_cotiz`/`comprado`/`cant_asig` + `ume`, el mismo criterio que ya usa `cantidadParaCosto()` del
lado de "Costo realizado" — ver 13.9 — cuando el precio ganador de Cotizaciones no está en KGS). Si en
cambio el artículo sí tiene algún kg real en alguna etapa (perfiles/chapas/ángulos, con una conversión
física real a peso aunque esta OT los mida nativamente en MTS/MT2), se sigue presupuestando por KG, sin
cambios. `calcularPresupuesto()`/`calcularProyectado()` y las celdas de "Cotizado"/"Precio presup."/
"Valorizado presup." (tanto en Detalle como en Costo) usan esta misma función — la unidad real de cada
fila se muestra al lado del precio/cantidad (ej. "U$S 1,20/uni" en vez de forzar "/kg"), para que quede
claro en qué unidad se está cargando/leyendo cada precio.

**Carga masiva puntual desde los PDF de presupuesto reales (2026-11-05):** pedido explícito del usuario
— "en la carpeta OT tiene las OT con su número, dentro de cada carpeta hay un archivo que se llama 3,
en ese está el valor de cada ítem con el que se cotizó, ¿podrás agregarmelo a la tabla de Supabase?".
Confirma y resuelve la pregunta abierta de la sección 17 ("¿tiene el PDF un formato lo bastante regular
como para parsearlo?") — **sí**: cada carpeta `OT/<número>/` tiene 5 PDF numerados (`1`-`5`) que son el
paquete estándar de reportes de presupuesto de Tango (RESUMEN GENERAL / ITEMS DEL PROYECTO / PLANILLA DE
MATERIALES DE ITEMS / PRESUPUESTO DE PROYECTO / PLANILLA DE MATERIALES DE ITEMS TOTAL — códigos de
reporte Tango `PI200A`-`PI200E`); el `3` es siempre la Planilla de Materiales de Ítems, con una tabla
Código/Descripción/Cantidad/UME/Precio/Importe/KGS por cada "Item" (sub-parte) de la OT — exactamente el
precio U$S por unidad de compra que se carga en esta sección (confirmado: `Moneda: DOL` en el encabezado
de cada Item, así que `Precio` ya está en dólares, sin conversión).

Se procesaron a mano las 15 carpetas existentes (546, 550, 551, 563, 582, 583, 584, 592, 595, 596, 597,
598, 602, 604, 617) — fue una carga puntual vía API directa a `compras_materot_presupuesto_precios`
(`upsert` por lotes), **no** una funcionalidad nueva del tablero (no hay botón "Cargar PDF" en el módulo,
ver TBD sección 17 — parsear un PDF en el navegador es más trabajoso que un Excel con SheetJS y no se
pidió para esta vuelta). Dos decisiones tomadas al procesar:
- **OT efectiva, no la carpeta**: `551` y `563` son hijas de `550` y `435` respectivamente en
  `compras_materot_ot_grupos` (ver 13.3) — sus precios se cargaron bajo el `n_ot` de la madre, nunca bajo
  su propio número, porque `precioPresupArticulo()` nunca busca por el número de una hija (ver 13.3/13.13:
  "madre + adicionales juntas"). `551` resultó ser un duplicado exacto de `550` (mismo presupuesto, 8
  módulos idénticos repetidos) — no aportó ningún precio nuevo.
- **Promedio ponderado por cantidad cuando el mismo artículo se repite con precios distintos dentro de
  la misma OT** (pasa seguido: la OT real suma varios "Items"/sub-partes, cada uno con su propia lista de
  materiales, y a veces el mismo código aparece en dos Items a precios ligeramente distintos — ej.
  `BRIDAWNRF2` en la OT 582 varió entre U$S 12,87 y U$S 16,00 según el Item). En vez de quedarse con el
  último valor leído o promediar sin ponderar, se sumó `cantidad × precio` de todas las apariciones y se
  dividió por la cantidad total — así un Item grande no queda tapado por uno chico con precio distinto.

Resultado: 364 pares (OT efectiva, artículo) cargados, cubriendo las 14 OT efectivas resultantes. Quedó
documentado acá para que, si se repite este proceso con carpetas `OT/` nuevas más adelante, se sepa el
criterio exacto usado (archivo `3`, siempre Items en USD, promedio ponderado, resolución de OT efectiva
antes de cargar).

### 13.14 Fusión con el módulo OT + Dashboard para el directorio (2026-11-06)

Pedido explícito del usuario: "quiero mejorar el módulo de materiales OT en principio quiero que borres
el módulo OT y a este que se llama materiales OT le pongas OT y que sea el nuevo OT, teniendo en cuenta
que presentan la misma información nada más que el materiales OT es mil veces más completo" + "la idea
sería ese módulo presentárselo al directorio... necesitaría que analises todos los dashboards y veas que
mostramos y que no... quisiera que revises exaustivamente este apartado y busques optimizarlo... la idea
sería que tengan información clara para la toma de decisiones en cada OT particular" + un defecto puntual
señalado por el usuario: "si vamos al costo de una OT tenés el siguiente defecto, tenés el precio
cotizado y el comprado en algunos casos pero no te dice si lo compraste barato o lo compraste caro según
presupuesto".

**Fusión de módulos** — ver nota al principio de la sección 10 (ahora retirada/histórica): se borró
`js/modules/ot.js` y su grupo de nav, y el de Materiales OT pasó a llamarse **"🏷️ OT"** en pantalla (sin
tocar `id`s/claves internas — `nav-materot`, `materot-dash`/`materot-cards`/`materot-grupos`, el `key`
`'materot'` de `MODULOS_APP` — para no romper nada que ya dependiera de esos nombres, como los perfiles
de Parametrización). De lo que tenía el módulo viejo, lo único que realmente faltaba acá (el resto era
subconjunto de lo que Materiales OT ya hacía) eran dos vistas en **dólares** a nivel de todas las OT
juntas — ver el punto siguiente.

**El Dashboard no tenía ni un solo monto en dólares** — era 100% kg/calidad de carga (OTs con datos,
ítems OK/DIF, Top 10 OT por KGS, Top 10 rubros por KGS). Para una mesa directiva eso no sirve de
"información clara para la toma de decisiones": kilos no dicen cuánta plata hay en juego. Se sumó, antes
de los gráficos de siempre, un bloque **"💰 Panorama de costos (USD)"**:
- KPIs: **Monto comprado (USD)** (suma de `calcularCosto().costoUSD` de cada OT activa — el mismo cálculo
  que ya hacía cada OT puntual en su pestaña Costo, sin inventar nada nuevo), **Presupuestado (USD)**
  (suma de `calcularPresupuesto()` solo de las OT que tienen al menos un artículo presupuestado, con la
  cobertura como subtítulo) y un KPI de veredicto — ver el punto siguiente.
- Dos gráficos nuevos: **"Monto comprado por mes (USD)"** (agrupa `costoCompradoUSD` de cada ítem
  valorizado por el mes de `fechaCompra` — la fecha real de cuando se confirmó esa compra, mismo criterio
  del dólar histórico de 13.12 — entre TODAS las OT activas juntas) y **"Top 10 OT por monto comprado
  (USD)"** (mismo ranking que ya hacía el módulo OT viejo, pero reemplazando KGS por dólares reales, que
  es lo que a una mesa directiva le importa comparar entre obras).
- Una tabla nueva, **"⚠️ OT con mayor desvío vs. presupuesto"**: ranquea las OT con presupuesto cargado
  por el módulo de su desvío % (mismo cálculo que ya hace cada OT puntual, `valorUsado − presupTotal`),
  con Proyecto/Cliente (de `compras_materot_ot_info`, ya existente) para que el directorio identifique la
  obra sin tener que recordar números de OT. Es el punteo concreto para preguntar "¿qué pasó acá?" sin
  entrar OT por OT — exactamente lo que un panorama ejecutivo necesita y el Dashboard viejo no daba.
- Todo esto se carga **lazy** (mismo criterio que ya usaba el detalle de una OT puntual — `cargarPreciosCotizaciones()`/
  `cargarDolarHistoricoCompleto()`): el Dashboard pinta primero lo que ya tenía (kg/calidad, instantáneo)
  y repinta el bloque de costos en cuanto termina de cargar, sin bloquear el resto.
- El bloque de kg/calidad de carga que ya existía se mantuvo igual, pero se movió **después** del de
  costos (antes era todo lo que había) — la plata es lo primero que un directorio necesita ver, el detalle
  de calidad de carga es la segunda capa para quien quiera profundizar.

**El defecto del "no me dice si compré caro o barato"** — investigado antes de tocar nada: el dato SÍ
existía (`mrod_k_desviopresup`/`mroc_k_desviopresup`, ver 13.13), pero con dos problemas reales:
1. **Cobertura**: la comparación solo aparece si al menos un artículo de la OT tiene precio presupuestado
   cargado — hasta la carga masiva de la sección 13.13 (2026-11-05), casi ninguna OT real tenía ese dato,
   así que en la práctica el usuario nunca veía el número aunque el código ya lo calculara ("tenés el
   precio cotizado y el comprado **en algunos casos**" — la queja describe exactamente esta cobertura
   parcial). Con las 14 OT ya cargadas, esto empieza a funcionar de verdad.
2. **Redacción**: el KPI se llamaba "Desvío vs. presupuesto (USD)" y mostraba un monto con signo + un
   color — correcto, pero no decía "caro" o "barato" con todas las letras, exigía interpretar el signo.
   Se agregó `veredictoDesvio(desvioUSD, desvioPct)` en `js/modules/materot.js`, reusada por el Resumen,
   el Costo de cada OT y el nuevo panorama del Dashboard, que devuelve un texto directo —
   **"🔴 Compramos más caro"** / **"🟢 Compramos más barato"** / **"🟡 En línea con el presupuesto"** (ver
   más abajo) — en vez de un número pelado. El label del KPI pasó a ser **"¿Compramos caro o barato?"**.

**Tolerancia de ±5% para el veredicto "en línea"** — única excepción a propósito al criterio de "sin
umbral de negocio" que ya usa el Desvío (%) crudo de la tabla línea por línea (ver 13.13, Cotizaciones
9.7: "cualquier variación real se muestra, sin umbral de negocio"). Se investigó antes de decidir: esos
umbrales rechazados eran para decidir cuándo **alertar** sobre un número que de por sí ya se muestra tal
cual, sin opinar. Acá el objetivo es distinto — resumir un % continuo en un veredicto de tres palabras
para un panorama ejecutivo — y decir "compramos más caro" por un desvío de +0,3% sería alarmar por ruido
de redondeo/negociación normal, no por un hallazgo real. La tabla línea por línea de la pestaña Costo
(Desvío USD/Desvío %, ver 13.13) sigue sin ningún umbral — ahí el usuario de Compras ya sabe interpretar
el número crudo; el veredicto de 3 palabras es para quien no va a abrir esa tabla.

**Alcance de esta vuelta** — lo que se dejó explícitamente afuera, para no sobre-extender un pedido ya
grande:
- No se tocó el resto de la interfaz del módulo (pestaña Detalle, Agrupar OT, exportar diferencias) — el
  pedido de "revisar toda la interfaz" se interpretó centrado en el Dashboard (lo que se va a presentar al
  directorio) y en el defecto puntual señalado, no como una reescritura visual completa del módulo entero.
- `esOT1()` (el cajón "OT1" de compras de planta en general que el módulo viejo excluía del desglose, ver
  10.1 histórico) no se portó a Materiales OT — no se detectó ese mismo patrón en los datos reales de
  Materiales OT todavía; si aparece, conviene sumar el mismo filtro.
- No se verificó visualmente en un navegador (sin herramienta de automatización de navegador disponible
  en esta sesión) — se validó la sintaxis de `materot.js`, se verificó que cada `id` nuevo usado en el JS
  exista en el HTML (y viceversa) y se sirvió `index.html` con un servidor estático local para confirmar
  que el marcado llega entero. Conviene abrir el tablero real y mirar "OT → Dashboard" antes de la
  presentación, sobre todo con las 14 OT que ya tienen presupuesto cargado (sección 13.13) para ver el
  veredicto funcionando con datos reales.

### 13.15 Bug corregido: "Cotizado" se contaba una vez por cada N° de OT del grupo (2026-11-11)

El usuario armó 4 OT de prueba (582, 592, 604, 617) para preparar la presentación al directorio y
encontró números contradictorios en la 582: "¿por qué tengo presupuestado 212.000 kilogramos y tengo
cubiertos 69.000 kilos... el desvío menos 68%?... tengo costo realizado comprado $6.000, ahorrado $6.600...
esta OT fue prácticamente lo mejor que me pasó, porque no estoy gastando nada" — preguntó de dónde salía
cada número, sospechando (con razón) que algo no cerraba.

**Causa real, verificada contra la base** (no una suposición): Capataz exporta "Cotizado" (`kg_cotiz`/
`cant_cotiz`) como un dato a nivel de **obra completa**, y lo estampa **igual** en la fila de cada N° de
OT que pertenece a esa obra, en vez de repartirlo — confirmado con el artículo `CHAP5/8A516G70` en el
grupo de la OT 582 (madre + 3 adicionales: 585, 586, 607): las 4 filas traen el **mismo**
`kg_cotiz = 48.824,64 kg`, pero solo la 582 tiene algo comprado (390 kg); 585/586/607 tienen comprado = 0.
Se repite en **66 de los 69** artículos que comparte el grupo — no es un caso aislado. Comprado/Asignado/
Solicitado/Recibido/Entregado sí son datos reales y distintos por cada N° de OT (confirmado que difieren
fila a fila) — el problema es exclusivo de Cotizado.

El módulo, al agrupar "madre + adicionales" (ver 13.3), **sumaba** el `kg_cotiz` de las 4 filas como si
fueran 4 presupuestos distintos — inflando Cotizado por un factor igual a la cantidad de OT del grupo, y
con él todo lo que depende de Cotizado: Desvío vs. Cotizado, Presupuestado (USD), Costo proyectado, el
gráfico "Cotizado vs. Cubierto por rubro" y la tabla "Mayor desvío vs. presupuesto". **Verificado con la
OT 582 real**: antes del fix, Cotizado = 212.695 kg y Presupuestado = U$S 506.993; después de deduplicar
por artículo, Cotizado = 70.898 kg y Presupuestado = U$S 168.998 — con esos valores, el Desvío vs.
Cotizado pasa de -68% a **-2,5%**, coherente con el Avance de compra (101%) que ya estaba bien calculado.
Solo afecta OT con el badge "+N adicionales" (582, 550, 491, 540, etc.) — 592, 604 y 617 (sin
adicionales, parte de las mismas 4 OT de prueba) nunca tuvieron este problema.

**Fix**: Cotizado se cuenta **una sola vez por artículo** (el mayor valor visto entre las filas del
grupo, por si alguna vez difiriera levemente) en vez de sumarse por cada fila/OT —
`kgCotizDedupTotal()` (para el total en kg de Cards/Resumen) y `consolidarCantidadesPorArticulo()` (para
`calcularPresupuesto()`/`calcularProyectado()`, que manejan tanto kg como unidad nativa vía
`cantidadesPresup()`) en `js/modules/materot.js`. `kgPorRubroMulti()` y `topDesvios()` (la tabla "Mayor
desvío") se reescribieron para consolidar por artículo antes de calcular el desvío, en vez de operar
fila por fila — si no, un artículo de una OT agrupada aparecía 2-3 veces en esa tabla.

**Segundo problema, independiente del bug**: el usuario también notó que "Costo realizado $6.000 /
Presupuestado $506.000" se leía como un ahorro enorme, cuando en realidad reflejaba que la mayoría de lo
comprado en esa OT nunca pasó por una solicitud de Cotizaciones. Verificado: solo **~22%** de los
artículos del grupo 582 tienen algún precio ganador en Cotizaciones (de cualquier solicitud) — el resto
se compró probablemente directo por Tango/Nota de Pedido, sin pasar por ese módulo. `veredictoDesvio()`
ahora recibe un tercer parámetro `coberturaPct` y, si la cobertura es menor al **40%**
(`COBERTURA_MINIMA_VEREDICTO`), devuelve **"⚪ Dato insuficiente"** en vez de un veredicto "compramos
barato/caro" — mismo criterio de "no inventar" de siempre, aplicado acá a no opinar sin datos
suficientes. Se enchufó en los 4 lugares donde se llama `veredictoDesvio()`: Resumen y Costo de cada OT
puntual, la tabla "⚠️ OT con mayor desvío" y el veredicto agregado del Dashboard — para esto último,
`calcularPanoramaCostos()` ahora también agrega `nValorizados/nSinPrecio/nSinTipoCambio` por OT. El KPI
"Cobertura de precio" (Resumen) también se colorea (rojo <40%, amarillo <70%, verde ≥70%) y su subtítulo
avisa "muy baja, el costo de abajo es poco representativo" cuando corresponde — antes era un número
plano, fácil de pasar por alto al lado de números que parecían una buena noticia.

**Claridad adicional, pedida explícitamente tras ver los otros 3 casos de prueba (592/604/617, sin el
bug de arriba)**: el usuario interpretaba "Avance de compra 108%"/"Desvío +12% en verde" como errores —
no lo eran, pero la redacción no ayudaba. Dos aclaraciones agregadas a la UI (sin cambiar ningún cálculo):
- **"Avance de compra"** suma el subtítulo fijo "% de lo Solicitado ya cubierto (no del presupuesto)" —
  se mide contra lo que Ingeniería pidió, no contra Cotizado, por eso puede superar 100%.
- **"Desvío vs. Cotizado"** pasó a llamarse **"Desvío de cantidad vs. Cotizado (kg)"**, y su subtítulo
  ahora nombra el margen de tolerancia (±15%, el mismo de siempre — ver `renderResumenOT()`) en vez de
  solo decir "por encima"/"dentro" — un +12% caía dentro del margen normal, pero sin decir "±15%" se leía
  como "no hay desvío". El subtítulo también aclara "no es un desvío de plata, ver 'Costo real' abajo" —
  el usuario conflaba un desvío de **kilos** (más o menos material usado que lo cotizado) con un desvío
  de **precio** ($/kg más caro o barato), que es un cálculo totalmente aparte (la sección Costo).

**KPI "Solicitado (Ingeniería)" agregado al grupo "📦 Avance físico (kg)"** (mismo día, viendo el
resumen en pantalla con el fix ya aplicado): "Avance de compra" se calcula contra Solicitado (ver
arriba), pero ese número **no se mostraba en ningún lado** del Resumen — solo se podía inferir
dividiendo Cubierto por el % de avance. Se agregó una tarjeta más, entre Cotizado y Cubierto
(`mrod_k_solic` en `index.html`/`renderResumenOT()`), con `tot.solic` tal cual ya lo calculaba
`sumarKg()` — no hizo falta ningún cálculo nuevo, Solicitado nunca tuvo el problema de duplicado entre
OT/adicionales (ver 13.15: a diferencia de Cotizado, `kg_solic` sí difiere fila a fila, es un dato real
por cada N° de OT).

**"Presupuestado (USD)" también puede estar incompleto — mismo día** (el usuario, mirando la 582 con
el fix ya aplicado: "¿este dato de plata está bien? ¿es eso lo presupuestado? tan por encima estuvimos
no creo"): el subtítulo ya decía "66 de 184 ítems con precio cargado", pero nada llamaba la atención
sobre que **118 de esos 184 artículos (64%) no tienen NINGÚN precio presupuestado cargado** — así que
U$S 168.997,77 no es "el presupuesto de la OT", es la suma de los únicos 66 artículos que sí tienen
precio del PDF cargado (ver 13.13: carga puntual vía API, 2026-11-05) — el total real, si se cargaran
los 118 restantes, casi seguro sería mayor. Es un problema de cobertura **independiente** del de "Costo
real" (21% de cobertura ahí, por el lado de Cotizaciones) — los dos lados de la comparación pueden
estar incompletos por separado, y antes solo el de Costo real bloqueaba el veredicto.

- `peorCobertura(...)` (nueva función en `js/modules/materot.js`) toma el mínimo entre varias coberturas
  (ignorando `null`) — el veredicto "¿Compramos caro o barato?" ahora usa `peorCobertura(coberturaCosto,
  coberturaPresupuesto)` en los 4 lugares donde se llama `veredictoDesvio()` (Resumen, Costo, tabla
  "⚠️ OT con mayor desvío" y el veredicto agregado del Dashboard — `calcularPanoramaCostos()` ahora
  también agrega `nArticulosPresupConPrecio`/`nArticulosPresupSinPrecio` entre las OT con presupuesto).
- El subtítulo de "Presupuestado (USD)" (Resumen y Costo) se pinta en rojo y agrega
  "— incompleto, el total real probablemente sea mayor" cuando la cobertura de ese lado también cae
  debajo del mismo 40% (`COBERTURA_MINIMA_VEREDICTO`) — mismo umbral que ya usaba "Cobertura de precio",
  para no inventar un segundo criterio.

## 14. Módulo: Consolidado de Compras `[DETALLADO]`

Pedido explícito del usuario (2026-10-15), mirando a mano la hoja "Consolidado" que ya arma el informe
de reparto de Cotizaciones (ver sección 9.2) cada vez que necesitaba saber cuánto le estaba comprando a
cada proveedor: "por cada cotización que voy armando que me diga tanto a cada proveedor... en lo posible
separado por semana". Esa hoja existe por solicitud/bloque — acá hacía falta una vista continua, across
todas las solicitudes, agrupada en el tiempo. Mismo criterio que OT/Materiales OT (secciones 10/13):
módulo de nav propio ("💰 Consolidado ▾"), **sin tablas propias** — lee y reagrupa los datos de
Cotizaciones (`js/modules/consolidado.js`).

### 14.1 De dónde sale el dato y qué cuenta

Antes de construir esto se le preguntó explícitamente al usuario dos cosas, porque cualquiera de las dos
respuestas era razonable y cambiaba el diseño:

- **¿Qué compras cuenta?** — eligió **solo las confirmadas** (`confirmado = true`, botón "✅ Confirmar
  compra", ver 9.2 punto 9), no cualquier ítem con un ganador sugerido/elegido (que es lo que sí suma el
  "Resumen por proveedor" dentro de cada cotización). El consolidado tiene que reflejar compras
  realmente decididas, no una estimación que puede cambiar.
- **¿Con qué fecha se arman las semanas?** — eligió la **fecha real en que se confirmó la compra**, no
  la fecha de creación de la solicitud. Como `confirmado` nunca había guardado un timestamp, esto sumó
  una columna nueva: `compras_cotizaciones_items.confirmado_en` (ver 14.4), que se completa sola al
  tocar "✅ Confirmar compra" (`confirmarCompraProveedor()`/`confirmarCompraPendienteProveedor()` en
  `js/modules/cotizaciones.js`) y se borra si se deshace esa confirmación
  (`deshacerConfirmacion()`) o si el ítem pierde su ganador (retaguearlo a otro bloque, desinvitar al
  proveedor ganador — mismos puntos donde ya se reseteaba `confirmado`, ver 9.2/9.4).

**Compras confirmadas antes de esta migración:** no había forma de recuperar la fecha real en que se
tocó "Confirmar compra" en esos casos (no se guardaba), así que la migración
[`sql/028_cotizaciones_confirmado_en.sql`](sql/028_cotizaciones_confirmado_en.sql) les hace un backfill
aproximado con `compras_cotizaciones.created_at` (fecha de creación de la solicitud) — mejor esa
aproximación, dejándolas visibles aunque en la semana equivocada, que perderlas en silencio del
consolidado. De acá en más todo ítem que se confirme ya queda con la fecha real.

### 14.2 Qué muestra el tablero

- **Dashboard** (`consol-dash`) — 4 KPIs (semanas con compras confirmadas, proveedores distintos,
  ítems confirmados en total, ítems confirmados en la semana actual) + **"Monto confirmado por
  semana"** (barras, últimas 12 semanas en orden cronológico) + **"Top proveedores por monto
  confirmado"** (barras horizontales, todas las semanas) — un gráfico por moneda en los dos casos si
  hay más de una (mismo criterio de no mezclar ARS/USD en un mismo eje que el resto del tablero, ver
  9.2 punto 7).
- **Por semana** (`consol-semanas`) — una tabla con una fila por semana (lunes a domingo, la más
  reciente primero), expandible (mismo patrón `.oc-row`/`.oc-detail` que OC/Stock/Proveedores/Notas de
  Pedido) mostrando cantidad de proveedores, ítems y monto total; al desplegar, el detalle por
  proveedor (Proveedor/Ítems/Monto/Cantidad/**OT**/**Cond. pago** — mismas columnas que la hoja
  "Consolidado" del informe de reparto, ver 9.2, pero ahora juntando todas las solicitudes de esa
  semana). El botón **"📥 Exportar (.xlsx)"** (`exportarConsolidado()`) baja **todas** las semanas de una
  (no solo lo que se está viendo) a una sola hoja plana Semana/Proveedor/$/Monto/Cantidad/OT/Cond.,
  pensada para poder armar una tabla dinámica en Excel si hiciera falta más adelante.

**OT y Cond. pago agregadas** (pedido explícito del usuario, 2026-11-26: "quisiera que el consolidado
tenga como en el informe de reparto de cotización que me dice la OT y demás" — hasta acá esta vista
solo tenía Proveedor/Ítems/Monto/Cantidad, sin las dos columnas que sí trae la hoja "Consolidado" del
informe de reparto de cada cotización, ver 9.2). Mismo criterio que esa hoja: todas las OT que cubrió
ese proveedor **en esa semana** (entre todas las cotizaciones confirmadas, no solo una) juntas en una
celda separadas por coma (`formatOTExport()`, duplicada a propósito en `consolidado.js` — mismo
criterio de "duplicar en vez de importar entre módulos" que ya usa el resto del tablero, ver sección
11); si un ítem no tiene `n_ot` cargado, cuenta como "(Sin OT)" en vez de perderse. La **condición de
pago** vive por (cotización, proveedor, bloque) en `compras_cotizaciones_proveedores`, no por ítem — si
un proveedor cubrió la semana con más de una condición entre distintas cotizaciones/bloques, se
muestran todas juntas (mismo criterio que OT, `chipsSet()`) en vez de inventar cuál vale; sin ninguna
cargada queda "Sin definir". Sin tabla nueva — `cargarTodo()` solo suma `n_ot`/`cotizacion_id`/`bloque`
al `select` de los ítems que ya traía y una consulta más a `compras_cotizaciones_proveedores` (ya
existía para Cotizaciones, acá se lee tal cual).

### 14.3 Cómo se define "semana"

Lunes a domingo, en hora local del navegador — `claveSemana()`/`labelSemana()` en
`js/modules/consolidado.js` calculan el lunes de la semana de un `confirmado_en` dado y lo usan como
clave de agrupación (ordena bien como texto, no hace falta guardar nada aparte). No es una semana ISO
con número de semana del año, es simplemente "esta semana calendario" tal como la piensa el usuario.

### 14.4 Modelo de datos

No crea tablas nuevas. La única columna nueva es
[`sql/028_cotizaciones_confirmado_en.sql`](sql/028_cotizaciones_confirmado_en.sql),
`compras_cotizaciones_items.confirmado_en timestamptz` (ver también sección 9.3) — todo lo demás
(`compras_cotizaciones_items`, `compras_cotizaciones_precios`, `compras_proveedores`) ya existía para
Cotizaciones. `cargarTodo()` en `js/modules/consolidado.js` solo trae los ítems con `confirmado = true`
(no toda la tabla como hace OT) — es lo único que le importa a este módulo, y evita traer de más.

### 14.5 Decisiones tomadas y alcance actual

- **Solo confirmadas, no "con ganador"** y **semana por fecha de confirmación, no por fecha de la
  solicitud** — ver 14.1, las dos decisiones se le preguntaron explícitamente al usuario antes de
  construir el módulo, ambas con la opción recomendada elegida.
- **Sin desglose por OT en esta vista** — el usuario pidió "cuánto a cada proveedor" y "separado por
  semana", no por OT; ese cruce ya existe en el módulo **OT** (sección 10) si hiciera falta más
  adelante, no se duplicó acá a propósito para no repetir la misma vista dos veces.
- **Sin vínculo con Notas de Pedido ni con Orden de Compra todavía** — es un panorama de lo ya
  decidido/confirmado en Cotizaciones, no genera ni cierra nada en otros módulos.

## 15. Módulo: Ingeniería Tercerizada `[DETALLADO]`

Pedido explícito del usuario (2026-12-01), con tres mails/planillas reales de referencia adjuntos:
"Estamos tercerizando ingeniería a una persona conocida que trabajó con nosotros. Ahora se jubiló y está
trabajando desde su casa con algunos proyectos cuando tenemos demasiadas cosas para hacer en ingeniería.
Sucede que tengo que controlar un poco los trabajos que hace, el rendimiento que tiene, para medir un
poco la calidad de su trabajo y saber que le estamos pagando de forma correcta." + "yo como le hago una
orden de compra a este muchacho, no le pongo precio a las horas... le paso un monto final" + "algo que
me sirva para medir y que el directorio le dé un dato si vale la pena o no contratar ingeniería afuera".
Sin relación con ningún otro módulo del tablero ni con Tango/Capataz — es 100% carga manual, porque el
encargo nace de un mail/planilla que el propio usuario arma a mano, no de un export de un sistema externo
con formato estable.

### 15.1 El caso real

El contratista (hoy uno solo, "Ricardo" — ver 15.4) es un ingeniero jubilado al que se le tercerizan
encargos puntuales de **modelado 3D con Tekla** (sin planos) cuando Ingeniería propia no da abasto. Se le
paga un **monto final fijo por encargo** (no por hora — "no le pongo precio a las horas... le paso un
monto final"), así que la OC real en Tango no tiene ningún desglose de horas/precio que se pueda leer.
Dos mails reales de ejemplo (uno por una sola estructura urgente, otro con una planilla de 4 estructuras
del mes) muestran el dato que el usuario ya calcula a mano antes de encargar algo: **OT, Cliente,
Tipología, fecha de entrega, Kilos (aprox., según ingeniería básica del cliente), rendimiento estimado
(kg/hora) y horas estimadas de trabajo** (= kg ÷ rendimiento). No hay ningún dato "real" reportado por el
contratista — ni horas trabajadas ni kilos exactos — más allá de cuándo entrega cada estructura.

### 15.2 Qué se preguntó antes de construir (las tres decisiones de diseño, no inferibles)

Antes de tocar código se le preguntaron tres cosas explícitas, las tres resueltas con la opción
recomendada:
- **Qué dato "real" se puede cargar**: eligió **solo la fecha real de entrega** (+ kilos reales si
  cambiaron) — no hay horas reales reportadas, porque el contratista cobra un monto fijo, no por hora.
  El "ritmo real" se infiere de forma aproximada comparando kg contra los días corridos entre la fecha
  del pedido y la entrega real (ver 15.3) — nunca se inventan horas reales que no existen.
- **Si el monto pagado se carga acá**: eligió **sí** — un monto final por pedido (el de la OC real en
  Tango, tipeado a mano), para poder calcular costo/kg y costo/hora estimada, el dato que le sirve al
  directorio.
- **Cómo entra cada encargo nuevo**: eligió **carga manual, un formulario por pedido** (mismo criterio
  que Notas de Pedido) — no importar el Excel que él arma a mano, porque ese archivo no tiene un formato
  fijo de un sistema externo (lo arma él mismo cada vez) y un parseo se rompería en cuanto cambiara una
  columna.

### 15.3 La idea central: "pedido" agrupa una o varias "estructuras"

Un **pedido** es el encargo que se le manda (hoy por mail) — puede ser una sola estructura urgente o un
lote de varias para todo el mes (como la planilla real de ejemplo, 4 estructuras). Cada **estructura**
dentro de un pedido tiene: OT, Cliente, Tipología, Descripción, Kg estimado, Rendimiento estimado (kg/h,
de donde se deriva **Horas estimadas** = kg ÷ rendimiento, igual cuenta que ya hacía el usuario a mano en
su planilla), Fecha de entrega comprometida, y (una vez que se entrega) Fecha de entrega real + Kg real
(opcional, si varió). Mismo patrón que `compras_notas_pedido` (sección 8.3): un array `items` (jsonb)
dentro de la fila del pedido, no una tabla hija — no se pidió ningún dato adicional por estructura que
justificara relacionar tablas.

**Cumplimiento de entrega** (`cumplimiento()` en `js/modules/ing-terceriza.js`): una vez cargada la fecha
real, se compara contra la comprometida — "A tiempo"/"Adelantado Nd" (verde) o "Atrasado Nd" (rojo). Sin
fecha real todavía, se usa el mismo semáforo de vencimiento de siempre (`estadoVencimiento()`,
ámbar/rojo según proximidad) para que una entrega por vencer salte a la vista.

**"Ritmo aprox." (kg/día corrido)** (`ritmoAprox()`): kg (real si se cargó, si no el estimado) ÷ días
corridos entre la fecha del pedido y la entrega real — **a propósito NO se llama "kg/hora real"**, ni se
agrega a ningún KPI del Dashboard: es una referencia aproximada por estructura, con un tooltip que
explica por qué (no hay horas reales reportadas, y si el contratista tenía más de una estructura
asignada a la vez, el tiempo transcurrido no fue exclusivo de esa — el supuesto de "se dedicó full-time a
esto" puede ser falso). Se muestra solo en el detalle de cada pedido, nunca como un número agregado que
sugiera más precisión de la que realmente hay.

### 15.4 Qué muestra el tablero

Mismo patrón de nav colapsable que el resto ("📐 Ing. Tercerizada ▾") con Dashboard + una sola sub-vista
de administración:

- **Dashboard** (`ingter-dash`) — 6 KPIs: Estructuras pendientes, Entregadas, % entregadas a tiempo (de
  las ya entregadas), Monto total pagado, Costo promedio por kg y Costo promedio por hora estimada (estos
  tres últimos solo contemplan pedidos con `monto_pagado` cargado — un pedido sin monto todavía no entra
  en el promedio, no se inventa un costo). Un gráfico de barras "Kilos procesados por mes" (de la fecha
  del pedido) + "Monto pagado por mes" (un `.chart-card` por moneda si hay más de una, mismo criterio de
  siempre de no mezclar ARS/USD). Una tabla **"Próximas entregas"** — todas las estructuras sin fecha real
  todavía, ordenadas por fecha comprometida, con el semáforo de vencimiento de siempre — para no tener
  que entrar pedido por pedido a ver qué está por vencer.
- **Pedidos** (`ingter-pedidos`) — tabla expandible (mismo patrón `.oc-row`/`.oc-detail` que
  OC/Stock/Proveedores/Notas de Pedido/Consolidado), una fila por pedido (Fecha/Contratista/cantidad de
  estructuras/Kg/Monto/Estado). Estado del pedido: `PENDIENTE` (ninguna estructura con fecha real
  todavía), `PARCIAL` (algunas sí) o `ENTREGADO` (todas). El detalle desplegable muestra la tabla de
  estructuras completa (con el badge de cumplimiento y el "≈ kg/día" de cada una) + el monto pagado/N°
  de OC/notas del pedido. Botón **"+ Nuevo pedido"** abre el modal `mINGPEDIDO`.

**Un solo modal para todo** (`mINGPEDIDO`, alta y edición): a diferencia de otros módulos que separan
"crear" de "marcar entregada" en acciones distintas, acá la tabla de ítems del modal YA tiene las columnas
"Entrega real"/"Kg real" editables desde el principio — así "cargar el avance real de una estructura" es
simplemente reabrir el pedido con **"✏️ Editar"** y completar esas dos columnas en la fila que corresponda,
sin necesitar un modal/botón aparte por acción. El monto pagado/N° de OC/notas del pedido también se
pueden corregir ahí en cualquier momento (ej. cargar el monto recién cuando se emite la OC real, días
después de crear el pedido).

**Contratista como texto libre, con sugerencias** (`ingp_contratistas_dl`, un `<datalist>` poblado con
los nombres ya usados en pedidos anteriores) — no hay un catálogo de contratistas aparte: alcanza con un
campo de texto para el caso real (un solo contratista, "Ricardo"), pero no fuerza a que sea siempre el
mismo si más adelante se tercerizara con alguien más.

### 15.5 Vínculo manual con Notas de Pedido

Pedido explícito del usuario (2026-12-01), tras una pregunta exploratoria ("no sé si hilarlo con las
notas de pedido, se puedan machear o algo por el estilo"): un pedido de ingeniería tercerizada es, en los
hechos, un **servicio** — y Notas de Pedido (sección 8) ya es el mecanismo del tablero para formalizar/
mandarle ese tipo de encargo a un proveedor. Mismo criterio que Notas de Pedido ↔ Orden de Compra (sección
8.2): un **link a mano**, no un matching automático — a diferencia de OC↔Cotizaciones (sección 5.6), acá
no hay ninguna clave de negocio en común confiable (artículo/proveedor_cod) para cruzar solo, y Ricardo ni
siquiera necesita tener ficha en `compras_proveedores`.

Cada pedido tiene un botón **"🔗 Vincular NP"** (en la fila de "Pedidos", al lado de "✏️ Editar") que abre
el modal `mVINCULARNP` — buscador por proveedor o N° de Nota de Pedido, con el estado de cada una
(Pendiente/Vinculada/Cerrada) para elegir la correcta. Vinculado, el botón pasa a **"Desvincular NP {N°}"**.
El detalle del pedido muestra "Nota de Pedido vinculada: N° X — proveedor Y (estado)" o "Sin vincular".
Es **unidireccional** — Notas de Pedido no muestra ningún aviso recíproco ("esto es de un pedido de
ingeniería tercerizada"), mismo alcance que se eligió para OC↔Cotizaciones en su momento (sección 5.6):
se puede sumar más adelante si hace falta, no se pidió para esta vuelta.

### 15.6 Valor hora — calcular el monto pagado desde las horas estimadas

Pedido explícito del usuario (2026-12-01): "yo en definitiva quiero pagar la hora $15.000 la hora de
ingeniería, y quisiera poder armar el cálculo ahí también... y yo puedo decir, bueno, no, el valor hora es
de $15.000, no tener que decirle la orden de compra" — hasta acá `monto_pagado` había que copiarlo a mano
desde la OC real en Tango; esto suma una forma de llegar a ese número **sin** tener que mirar la OC.

Un campo opcional **"Valor hora"** (`ingp_valor_hora`, ej. $15.000) se precarga solo con el último valor
cargado en cualquier pedido anterior (`PEDIDOS` viene ordenado por fecha desc — mismo criterio que
`precargarTipoCambio()` en Cotizaciones, sección 12.6: no se inventa, se repite el último real y se puede
corregir a mano). Mientras se cargan/editan las estructuras, un preview en vivo debajo de "Monto pagado"
(`actualizarPreviewMonto()`) muestra "≈ $X (N horas × $Y/h)" — horas totales de **todas** las estructuras
del formulario (no solo las ya guardadas) × el valor hora — con un botón **"Usar este monto"** que copia
ese cálculo a "Monto pagado". Es una sugerencia que el usuario aplica con un click, no un auto-llenado
silencioso: "Monto pagado" sigue siendo un campo común, editable a mano después si el monto final
terminó siendo otro (ej. una negociación puntual) — mismo criterio que "🔧 Ajustar a barra entera" en
Cotizaciones (sección 9.1): un botón que calcula y aplica, no dos campos que se pisan solos mientras se
escribe.

### 15.7 Generar Nota de Pedido desde acá

Pedido explícito del usuario (2026-12-01): "me gustaría que en vez de hacer una nota de pedido [a mano,
en el otro módulo], la pueda hacer automáticamente desde acá... para poder enviarle, y para que pueda
facturar, y que de acá mismo pueda armarlo". Además del vínculo manual con una NP ya existente (15.5),
el botón **"📝 Generar NP"** (al lado de "🔗 Vincular NP", solo visible si el pedido todavía no tiene
ninguna vinculada) arma y guarda una Nota de Pedido nueva directo desde acá, la vincula sola
(`nota_pedido_id`) y navega a Notas de Pedido, que descarga el PDF automáticamente — sin que el usuario
tenga que volver a tipear nada.

**Una línea por estructura, nunca por hora** (`generarNotaPedido()`/`repartirMontoPorEstructura()` en
`js/modules/ing-terceriza.js`) — pasó por dos correcciones seguidas viendo el PDF real:
1. La primera versión facturaba una línea por estructura con cantidad = horas estimadas y unidad "Hora"
   (+ kg/rendimiento en la descripción); el usuario la rechazó al toque: **"hace justo lo que no quiero
   que haga que le ponga las horas a las que se cotizó"**.
2. La corrección pasó a **una única línea** con todas las estructuras amontonadas en una sola
   descripción separadas por punto y coma — el usuario también la rechazó: **"necesito que este
   ordenado que sean variass lineas... no todo en una sola linea se ve horrible"**.

La versión vigente arma **una línea por estructura** (cantidad 1, unidad "Unidad", descripción
OT/cliente/tipología/descripción — **sin** kg ni rendimiento) con el **monto total prorrateado** entre
ellas según el peso de las horas estimadas de cada una (`horas_it / horas_totales × monto_total`), para
que la NP se lea ordenada sin volver a mostrar el cálculo por hora. El monto total sigue siendo
`monto_pagado` si ya se cargó, si no `horas_estimadas_total × valor_hora` calculado en silencio (ver
15.6) — el cálculo por hora sigue siendo **100% interno**, nunca se imprime "Hora" como unidad ni el
kg/rendimiento de cada estructura en el documento que recibe el contratista. Si ninguna estructura tiene
horas estimadas (nunca se cargó kg/rendimiento), se reparte en partes iguales en vez de a prorrata. El
redondeo de cada línea es a 2 decimales salvo la última, que absorbe el resto — así el subtotal de la NP
coincide exacto con el monto total aunque el prorrateo no dé centavos redondos.

**Proveedor y CUIT, si el contratista tiene ficha** (ver 15.8): si `contratista_proveedor_id` está
resuelto (o el nombre matchea una ficha real al momento de generar), la NP sale con `proveedor_id` y
`cuit` (sección 8.3) ya completos — no hace falta volver a tipearlos en Notas de Pedido.

**Nota aclaratoria (cláusula de cumplimiento de plazo) precargada sola** (pedido explícito del usuario,
2026-12-02: "al tratarse de una ingeniería, automáticamente me ponga esta nota aclaratoria... por
defecto venga escrita"): el usuario ya venía tipeando a mano, en cada NP de ingeniería, la misma leyenda
— "si se entrega en término se abona el 100%, si se entrega tarde se aplica un descuento proporcional a
los días de atraso" (verificado contra una NP real ya cargada, NP-8150, antes de usar este texto: idéntico,
carácter por carácter). `generarNotaPedido()` ahora completa sola el campo `nota_aclaratoria` (sección
8.3) con esa misma leyenda (`NOTA_ACLARATORIA_DEFAULT` en `js/modules/ing-terceriza.js`) — sigue siendo
el mismo campo de texto libre de siempre, así que se puede corregir como cualquier otra NP con el botón
"📝 Nota" en Notas de Pedido si hace falta, no queda fijo.

**Sin duplicar el motor de PDF ni el logo** (mismo criterio de independencia entre módulos de siempre,
ver sección 11): `generarNotaPedido()` inserta directo en `compras_notas_pedido` (la misma tabla que usa
Notas de Pedido, sin importar ninguna de sus funciones) y usa el mismo buzón de deep-link ya existente
(`irANotaPedidoGenerada()`/`consumirDeepLinkPendiente()` en `js/utils.js`, generalización del mecanismo
que ya usaba "📈 Buscar proveedor" en Órdenes de Compra, sección 5.6) para avisarle a Notas de Pedido que
acaba de nacer una NP nueva — ese módulo la detecta al entrar a su sección y descarga el PDF solo
(`descargarPdf()`, reusada tal cual), sin que Ingeniería Tercerizada necesite conocer `generarPdfNP()` ni
cargar de nuevo el logo embebido en base64.

**Alcance de esta primera versión**: el `ot`/`fecha_entrega` de la NP generada se completan solo si hay
un dato claro (todas las OT distintas de las estructuras, juntas separadas por coma; la fecha de entrega
comprometida más próxima entre todas) — el resto de los campos opcionales de Notas de Pedido (bonificación,
condiciones de pago, lugar de entrega, entrega parcial, nota aclaratoria) quedan vacíos, para completar a
mano si hace falta desde el propio módulo Notas de Pedido después de generada.

### 15.8 Contratista desde el catálogo de proveedores

Pedido explícito del usuario (2026-12-01): "quiero que el nombre se pueda seleccionar de los proveedores
ya q mostafa es un proveedor por ende tiene alta en tango" — el contratista real (Mostafa Ricardo) ya
tiene ficha en `compras_proveedores` (sincronizada desde Tango, ver sección 7.0), así que no tenía
sentido seguir sugiriendo solo los nombres usados antes en otros pedidos de este módulo.

`poblarDatalistContratistas()` ahora mezcla **ambas** fuentes — los nombres de `compras_proveedores` y
los contratistas ya usados en pedidos anteriores sin ficha — mismo criterio que
`nombresProveedoresSugeridos()` en Notas de Pedido (sección 8.3), duplicado a propósito entre módulos.
Sigue siendo el mismo `<input>` con `<datalist>` de siempre (no se armó un autocomplete nuevo) — el campo
sigue siendo texto libre, no se bloquea si el contratista todavía no tiene ficha propia.

`contratista_proveedor_id` (ver [`sql/036_ing_terceriza_contratista_proveedor.sql`](sql/036_ing_terceriza_contratista_proveedor.sql))
se resuelve por nombre exacto contra `compras_proveedores` recién **al guardar** (`guardarPedido()`),
mismo mecanismo que ya usa Notas de Pedido para su propio `proveedor_id` — no depende de haber elegido la
sugerencia con el mouse, alcanza con que el nombre tipeado coincida. Sirve para dos cosas: mostrarlo
implícitamente resuelto en cualquier parte que lo necesite, y copiar el **CUIT** del proveedor a la Nota
de Pedido generada (ver 15.7/8.3) sin tener que volver a cargarlo a mano.

### 15.9 Modelo de datos — `sql/033_ing_tercerizada.sql` + `sql/034_ing_terceriza_vinculo_valorhora.sql` + `sql/036_ing_terceriza_contratista_proveedor.sql`

Una sola tabla, `compras_ing_terceriza_pedidos` (ver `sql/schema.sql` para el estado final), sin RLS
(mismo criterio que el resto de `compras_*`): `contratista`, `contratista_proveedor_id` (FK opcional a
`compras_proveedores`, resuelto por nombre al guardar — ver 15.8), `fecha` (la fecha del pedido —
"cuándo se le asignó", usada también como base para el "ritmo aprox." de cada estructura), `items`
(jsonb, ver 15.3), `moneda`/`monto_pagado` (el monto final de la OC real, opcional — se puede cargar
después, a mano o con "Usar este monto" de 15.6), `valor_hora` (opcional, $/hora de ingeniería, ver 15.6),
`oc_ref` (opcional, referencia a la OC real en Tango), `notas` (texto libre) y `nota_pedido_id` (FK
opcional a `compras_notas_pedido`, `on delete set null` — el vínculo manual o generado de 15.5/15.7; si
se borra la Nota de Pedido, el pedido de ingeniería no se borra, solo pierde el vínculo).

`nota_pedido_id`, `valor_hora` y `contratista_proveedor_id` quedaron en migraciones aparte (**034** y
**036**) en vez de sumarse al `create table` de 033: para cuando se construyeron esas funcionalidades, el
usuario ya había corrido 033 en la base real — como esa migración usa `create table if not exists`,
volver a correrla no agrega columnas a una tabla que ya existe (quedó en evidencia con un error real:
"Could not find the 'valor_hora' column... in the schema cache"). 034/036 las suman con `alter table ...
add column if not exists`, seguro de repetir.

**`guardarPedidoEnBase()` tolera que 036 todavía no esté corrida**: si el insert/update falla
puntualmente por `contratista_proveedor_id` (columna inexistente), reintenta sin ese campo en vez de
bloquear la carga/edición de todo el pedido — mismo criterio que `cargarProveedoresConCuit()` en 8.3/8.4
para el CUIT, que tampoco está disponible hasta correr 025.

### 15.10 Decisiones tomadas y alcance actual

- **Sin horas reales ni rendimiento "real" preciso** — confirmado explícitamente con el usuario (ver
  15.2): el contratista no reporta horas, cobra un monto fijo. El único proxy de rendimiento real es el
  "ritmo aprox. (kg/día corrido)" de 15.3, mostrado con su propia aclaración de que es aproximado.
- **Carga 100% manual, sin importar ningún Excel** — el archivo que el usuario arma a mano para mandarle
  el encargo al contratista es una referencia suya, no un export de sistema externo con formato
  garantizado (a diferencia de Tango/Capataz en el resto del tablero) — preguntado explícitamente antes
  de construir, ver 15.2.
- **El monto pagado vive por pedido, no por estructura** — el contratista cobra un monto final por todo
  el lote que se le encarga (puede ser una sola estructura o varias del mismo mes), no por cada una por
  separado — consistente con los dos mails de ejemplo reales.
- **Vínculo manual con Notas de Pedido, sin matching automático ni con Órdenes de Compra** — ver 15.5. El
  N°/ref. de OC (`oc_ref`) sigue siendo solo texto libre de referencia, no un vínculo real contra
  `compras_oc_lineas` — la OC de un contratista tercerizado de ingeniería no es un artículo de catálogo,
  no tendría con qué cruzarse ahí.
- **"Valor hora" es un número sugerido, no un auto-llenado** (ver 15.6) — "Monto pagado" sigue siendo un
  campo común que se puede editar a mano en cualquier momento, el preview solo ofrece aplicarlo con un
  click.
- **"Generar NP" solo arma líneas por hora o una sola línea plana** (ver 15.7) — no replica estructura
  por estructura con su propio precio individual cuando no hay `valor_hora`, porque el único dato de
  plata disponible en ese caso es el monto total del pedido, no un precio por estructura.

### 15.11 Ideas pendientes, no implementadas todavía

- Si en algún momento el contratista empezara a reportar horas reales (ej. una planilla propia de horas
  por estructura), se podría sumar un campo `horas_reales` por estructura y reemplazar el "ritmo aprox."
  de 15.3 por un rendimiento real de verdad (kg/hora real vs. estimado) — hoy no existe esa fuente de
  datos, así que no se inventó.
- Sin tarifa estándar de referencia (ej. "¿cuánto costaría esto mismo con Ingeniería propia?") para
  comparar contra el costo/kg y costo/hora de acá — el usuario pidió "que el directorio le dé un dato" a
  partir de estos números, pero no se definió todavía contra qué compararlos exactamente.
- Sin aviso recíproco en Notas de Pedido cuando una NP nace de "Generar NP" (ver 15.7) — ese módulo no
  sabe que esa NP puntual viene de un pedido de ingeniería tercerizada, mismo alcance unidireccional que
  ya se eligió para el vínculo manual (15.5).

- Dijiste que vas a trabajar este proyecto en **Antigravity** (cuenta de la empresa). Ojo con un detalle
  que ya tenemos registrado de tu workflow: **Antigravity no carga `CLAUDE.md` automáticamente** — usa
  `GEMINI.md` o `AGENTS.md`. Este archivo está nombrado `CLAUDE.md` porque así lo pediste, pero para que
  se cargue solo en Antigravity vas a necesitar guardarlo también (o renombrarlo) como `AGENTS.md` o
  `GEMINI.md`. Si en algún momento retomás este proyecto en Claude Code, ahí sí lo vas a querer como
  `CLAUDE.md`. Lo más simple: mantener el contenido en `CLAUDE.md` y tener una copia (o symlink) como
  `AGENTS.md`.

## 16. Evaluación de Proveedores (PG-7.03, ISO 9001) `[DETALLADO]`

Pedido explícito del usuario (2026-12-18), de cara a la auditoría ISO del **15 y 16 de abril de 2027**:
"quiero que veamos qué podemos agregar al tablero que no se esté haciendo, que sea relevante para poner
como indicador de compras, y también hacer lo que sea evaluación de proveedores y demás, que yo no lo
estoy haciendo, pero necesito hacerlo para poder presentarlo en la ISO". No es un módulo de nav propio —
es una funcionalidad cruzada entre **Órdenes de Compra** (sección 5, donde se marca el problema) y
**Proveedores** (sección 7, donde se ve la clasificación), documentada acá aparte por tocar los dos.

### 16.1 El gap encontrado en la carpeta `ISO/`

Antes de construir nada se revisó a fondo la carpeta `ISO/` que el usuario copió para este pedido (la
mayoría son `.doc`/`.xls` viejos, leídos con `antiword`/`xlrd` porque no son `.docx`/`.xlsx`). El
procedimiento **PG-7.03 "Selección y Evaluación de desempeño Proveedores"** (rev. 4, fecha 03/14, nunca
actualizado desde entonces) define una metodología formal que **nunca se operacionalizó**:

- Clasifica cada proveedor en **APTO A / APTO B / NO APTO** según dos ejes:
  - **Cumplimiento de fecha** (tolerancia +5 días hábiles): APTO A 100%-50% a tiempo, APTO B 49%-20%,
    NO APTO <20%.
  - **Cumplimiento de calidad** (condiciona al anterior, puede bajarlo un escalón): para APTO A, Aprobado
    100%-70% (hasta 30% con desvío) con Rechazado ≤5%; para APTO B, Aprobado 69%-50% con Rechazado ≤15%;
    si no se cumple, baja de nivel.
  - Hace falta un mínimo de **3 entregas sucesivas** antes de poder clasificar a un proveedor.
- Sus planillas (**F-43** "Registro Eval desempeño Proveedores", **F-58** "Listado de proveedores") están
  **en blanco** — nunca se cargó un solo dato real.
- El registro que sí tiene datos reales, **F-92 "Listado de Reclamos a Proveedores"**, solo llega hasta
  **abril de 2022** — y, importante para el diseño de abajo, **confirmado revisando sus filas reales**:
  nunca tiene una fila de "entrega OK", solo reclamos/rechazos (HEMPEL, SIDERSA, IVANAR, PENTAKA, etc.) —
  es decir, el procedimiento en la práctica siempre funcionó anotando solo lo que salió mal, nunca
  registrando cada entrega buena.

### 16.2 La idea central: marcar el problema, no registrar cada entrega

Primer diseño propuesto (descartado): un formulario genérico "+ Registrar entrega" para cargar cada
recepción, buena o mala. El usuario lo corrigió de inmediato: "en el caso que yo detecto una orden de
compra que no me dio el resultado que yo esperaba... debería levantar y decir, bueno, mira, tal orden de
compra no vino, no se cumplió, se cerró" — y, sobre la simplificación resultante: "me gusta... si las
cosas salen bien, nadie se acuerda... cuando salen las cosas bien, nadie dice nada... eso se lo puedo
decir al auditor tranquilamente" (es, de hecho, el mismo criterio con el que se usó el F-92 real durante
años, ver 16.1).

Por eso el diseño final es, a propósito, mucho más liviano que "cargar cada entrega":

- **El punto de entrada es Órdenes de Compra** (sección 5), no un formulario aparte — la OC ya tiene
  proveedor/fecha/artículos cargados, no hay que volver a tipear nada. Cada fila de la tabla (en
  Abiertas/Completadas/Todas, `renderTabla()` en `js/modules/oc.js`) suma un botón **"⚠️ Evaluar esta
  OC"** que abre el modal `mEVALUAROC` — elegís **🔴 Rechazado** o **🟠 Aprobado con desvío** + una
  observación libre de qué pasó. El proveedor se resuelve solo por `cod_tango` (mismo cruce que ya usa el
  módulo para el posible origen en Cotizaciones, ver 5.6) — si el proveedor todavía no tiene ficha propia
  en `compras_proveedores`, se le crea en el momento (mismo criterio que un proveedor "detectado" en
  Proveedores/Cotizaciones, ver 7.2/9.2). Una vez marcada, la fila muestra el badge con el veredicto en
  vez del botón neutro (con la observación en el tooltip), y se puede reabrir para corregirla o quitarla
  (🗑️ Quitar evaluación).
- **Una OC sin marcar cuenta como "salió bien" por default** — no hace falta cargar nada para las que no
  tuvieron problema. El denominador para calcular el % de cumplimiento de cada proveedor sale solo de
  contar sus OC con algo recibido en `compras_oc_lineas` (dato que Órdenes de Compra ya tiene) — no de
  una lista manual de entregas buenas. Una OC marcada entra igual al denominador aunque Tango todavía no
  la haya cerrado del todo (si hay algo para reclamar es porque algo se entregó), para que el numerador
  nunca supere el total.
- **Una sola evaluación vigente por OC** (`orden_compra` como clave primaria) — si aparece un problema
  nuevo en la misma orden, se corrige la observación existente en vez de acumular filas.

**Desvío básico — automático, sin cargar nada** (pedido explícito del usuario, 2026-12-21, viendo una OC
con una línea "⚠️ Cerrada sin recibir" — ver 5.3 — y preguntando por qué eso no contaba en ningún lado
como indicador de cumplimiento: "quisiera que tenga algún indicador de cumplimiento de OC por ejemplo
esto que tiene cerrados sin recibir quiero que sea también un indicador"). A diferencia del
"⚠️ Evaluar esta OC" (que requiere que el usuario la marque a mano — una "devolución escrita"), este
indicador se calcula solo: cualquier OC con al menos una línea "Cerrada sin recibir" (`estadoLinea()` en
`js/modules/oc.js`, el mismo criterio ya usado para el badge de línea — ver 5.3) cuenta como un
**desvío básico** para ese proveedor en `calcularEvaluaciones()` (`js/modules/proveedores.js`),
**salvo que esa misma OC ya tenga una evaluación manual** (Rechazado o Aprobado con desvío) — en ese caso
la manual manda y no se cuenta doble. Confirmado explícitamente con el usuario que debía pesar menos que
un reclamo cargado a mano ("debería ser un desvío pero un desvío básico, lo que debe ser un desvío mayor
es cuando doy una devolución escrita") — por eso un desvío básico pesa **la mitad** (`PESO_DESVIO_BASICO
= 0.5`) de un desvío mayor (la evaluación manual `APROBADO_CON_DESVIO`) al calcular `apPct`/`rPct` para
la clasificación Apto A/B/No apto (ver 16.4). Es un valor de referencia razonable para "más leve pero
real", no una cifra que haya pedido el usuario con un número exacto — ajustable si hace falta más
adelante. Se ve en dos lugares:
- **Órdenes de Compra**: la fila de la OC (no solo el detalle línea por línea) suma un badge
  "⚠️ Cerrada sin recibir" junto al botón de evaluación — pero solo mientras esa OC no tenga ya una
  evaluación manual (si la tiene, el badge de la evaluación ya es la señal principal, no hace falta
  duplicar el aviso).
- **Proveedores → Evaluación**: el detalle de cada proveedor lista sus desvíos básicos igual que los
  reclamos manuales (con el mismo patrón `.oc-row`/`.oc-detail`), marcados "⚠️ Desvío básico (auto)" para
  distinguirlos de un reclamo cargado a mano, y el resumen de calidad separa "N con desvío mayor" de
  "N con desvío básico (auto)".

### 16.3 Sin eje de cumplimiento de fecha (retirado 2026-12-22)

**Versión original (2026-12-18, ya no vigente):** hasta acá existía un segundo eje, cumplimiento de
fecha, resuelto gratis desde donde ya hay una pareja comprometida/real en el sistema — Notas de Pedido
vinculadas a una OC (`fecha_entrega` vs. `vinculada_en`) e Ingeniería Tercerizada
(`fecha_entrega_comprometida` vs. `fecha_entrega_real`, por estructura) — con tolerancia de +5 días
hábiles y la clasificación final como la peor entre ese eje y el de calidad.

**Se retiró por completo**, pedido explícito del usuario: "a mí siempre me piden el material siempre de
la noche a la mañana... hay muchos factores que yo no puedo contemplar... no hay un criterio justo,
creo yo". La fecha de entrega real depende de factores que ni Compras ni el proveedor controlan (pedidos
mal planificados, cortes de ruta, urgencias) — penalizar a un proveedor por eso sería castigar algo que
no necesariamente es su culpa. La clasificación Apto A/B/No apto pasa a depender **únicamente** del eje
de calidad (16.2): `claseCalidadDe(apPct, rPct)` directo, sin combinar con ningún otro eje
(`calcularEvaluaciones()` en `js/modules/proveedores.js`) — se sacaron `diasHabilesEntre()`,
`entregaATiempo()`, `paresFechaDesdeNP()`, `paresFechaDesdeIngTerceriza()`, `claseFechaDe()` y
`peorClaseEval()`, y las columnas "Fecha de entrega" de la tabla (`index.html`).

**El seguimiento de fecha por documento sigue intacto** — no se tocó nada de esto, son trackers de un
documento puntual, no un veredicto agregado de aptitud: el semáforo de días en Notas de Pedido (sección
8.2) y el badge de cumplimiento por estructura en Ingeniería Tercerizada (sección 15.3) se siguen viendo
igual que antes. Lo único que cambió es que esos datos ya no alimentan la clasificación de Proveedores →
Evaluación.

### 16.4 Cómo se calcula la clasificación

Dentro del eje de calidad, el desvío efectivo que se resta del % aprobado es
`desvío_mayor + desvío_básico × 0,5` (ver 16.2) — un proveedor con varios desvíos básicos puede terminar
pesando como uno mayor, pero nunca al mismo ritmo artículo por artículo.

Necesita **mínimo 3 entregas** para aplicar (mismo mínimo que pide PG-7.03, "3 entregas sucesivas"):
`claseCalidadDe(apPct, rPct)` directo si hay datos suficientes, si no el proveedor queda **"Datos
insuficientes"** — ni apto ni no apto, a propósito, para no opinar sin base real (mismo criterio de "no
inventar" de siempre).

### 16.5 Dónde se ve

Nueva sub-vista **Proveedores → Evaluación** (`prov-evaluacion`, `js/modules/proveedores.js`,
`calcularEvaluaciones()`/`renderEvaluacion()`): 4 KPIs (cantidad de proveedores Apto A / Apto B / No apto
/ Datos insuficientes) + una tabla con un buscador por nombre, una fila por proveedor con su
clasificación (badge) y el detalle de calidad (% aprobado/rechazado y cantidad de entregas) — ordenada
con los problemas primero (No apto → Apto B → Apto A → Datos insuficientes), para que salten a la vista
antes que lo que ya está bien. Cada fila es expandible (mismo patrón `.oc-row`/`.oc-detail` que el resto
del tablero) y muestra el historial de reclamos de ese proveedor (OC, veredicto, fecha, observación) — el
reemplazo directo del F-92 en blanco.

### 16.6 Modelo de datos — `sql/037_proveedores_evaluacion_oc.sql`

Una sola tabla nueva, `compras_proveedores_evaluaciones` (ver `sql/schema.sql` para el estado final), sin
RLS (mismo criterio que el resto de `compras_*`): `orden_compra` como PK (una evaluación vigente por
orden), `proveedor_id` (FK opcional a `compras_proveedores`, `on delete set null`), `proveedor_nombre`
(copiado al crear, igual criterio que `compras_oc_lineas.proveedor_nombre`), `resultado` (`RECHAZADO` /
`APROBADO_CON_DESVIO` — **no existe un valor "APROBADO"**, porque una OC sin fila acá ya cuenta como
aprobada por default), `observacion`, `creado_por` (atribución, mismo criterio que el resto del login por
PIN) y `creado_en`.

### 16.7 Alcance de esta primera versión

- **El eje de calidad hoy solo aplica a materiales** (se marca desde Órdenes de Compra) — un contratista
  de servicio puro (sin ninguna OC de materiales a su nombre) queda siempre en "Datos insuficientes",
  sin eje de fecha que lo pueda clasificar por otro lado (ver 16.3, retirado). Apartarse del alcance
  literal de PG-7.03 (que solo habla de proveedores de materiales/insumos/mecanizados) para cubrir
  también servicios/contratistas sigue siendo la intención — falta sumarles un dato real de calidad
  propio si se quiere que lleguen a clasificar.
- **La "evaluación de proveedores de servicios por documentación certificable"** que menciona PG-7.03
  (para proveedores que no se pueden evaluar por fecha/calidad — ej. laboratorios de ensayos, service de
  calibración) **no tiene ninguna funcionalidad propia en el tablero** — sigue siendo una verificación
  manual, fuera de sistema, tal como ya la describe el procedimiento. Queda como TBD si en algún momento
  hace falta trackearla acá (ver sección 17).
- **Sin migrar el historial 2014-2022 del F-92 real** — decidido explícitamente con el usuario: esos
  reclamos viejos no tienen fecha comprometida de entrega para la mayoría, así que no se puede reconstruir
  bien cuántas entregas buenas hubo en el medio; migrarlos igual hubiera arrancado el cálculo sesgado para
  abajo. Quedan como referencia histórica en la carpeta `ISO/`, fuera del cálculo automático — el tablero
  arranca a contar desde cero a partir de esta fecha.
- **Sin evaluación de calidad por línea/artículo** — el veredicto es por OC completa, no por artículo
  puntual dentro de ella (más simple, y coincide con cómo el usuario describe el caso de uso: "tal orden
  de compra no vino, no se cumplió").
- **Sin envío de alertas ni circuito de aprobación** ("no comercializar con proveedores no aptos", que
  menciona PG-7.03) — por ahora es solo el indicador/clasificación, la decisión de seguir comprándole o
  no a un proveedor NO APTO sigue siendo manual.

### 16.8 Ideas pendientes, no implementadas todavía

- Priorizar/filtrar a los proveedores NO APTO en algún lugar donde se decide a quién comprarle (ej.
  Proveedores → Agenda, Cotizaciones → invitar proveedores) — hoy la clasificación es solo informativa,
  no condiciona ningún flujo de compra.
- Darle a un contratista de servicio puro (sin OC de materiales) algún dato real de calidad propio, si se
  quiere que pueda clasificar — hoy queda siempre en "Datos insuficientes" (ver 16.7, consecuencia directa
  de haber retirado el eje de fecha).
- Si hace falta, trackear en el tablero la "evaluación de proveedores de servicios por documentación
  certificable" que menciona PG-7.03 (ver 16.7) — hoy es 100% manual/fuera de sistema.

### 16.9 Revisión de los procedimientos ISO (PG-7.01/PG-7.03)

Pedido explícito del usuario (2026-12-22), de cara a la auditoría del 15-16/04/2027: revisar a fondo la
carpeta `ISO/` (copiada por el usuario para este trabajo, sin subir al repo — ver nota en sección 11)
para ver qué más hay que adecuar al tablero además de la Evaluación de Proveedores. Se leyeron
`PG-7.01-Compras REV 6.doc` (rev. 6, 11/17), `PG-7.03 Selección y Evaluación desempeño proveedores rev.
4.doc` (rev. 4, 03/14) y el índice maestro (`Índice PG rev 42.doc`) — ninguno de los dos se había
revisado desde esas fechas.

**Criterio de redacción — corregido 2026-12-22, mismo día, tras una primera pasada rechazada por el
usuario**: la primera versión de estos dos documentos describía en detalle el mecanismo interno del
Tablero (nombres de módulo, botones, secuencia exacta de pasos de software) en reemplazo de los 4
diagramas de flujo originales. El usuario lo frenó explícitamente: "necesito que sea más ambiguo... no
necesito que dé tanto detalle porque me puede meter en un lío a la hora de la auditoría. Si me salto un
paso es una no conformidad" — cuanto más literal/específico el procedimiento escrito, más superficie hay
para una no conformidad si la operación real se desvía un poco de la letra exacta (un bypass de
emergencia, un paso hecho en otro orden, etc.). Mismo criterio que ya se había aplicado, sin que se
notara en el momento, al revisar el PG-6.01 de RRHH: esa revisión cambió una sola oración ("los
registros... se llevan en forma digital en el Tablero de RRHH") y dejó el resto del texto original
prácticamente intacto, sin describir mecánica de software en ningún lado.

**La regla general para cualquier revisión de procedimiento de acá en más**: cambiar solo lo
estrictamente necesario, conservando el texto original palabra por palabra en todo lo demás. Nombrar "el
Tablero de Compras" como sistema único y genérico está bien (igual que RRHH), pero **nunca** nombrar
módulos, botones o la secuencia interna de pasos de una funcionalidad puntual dentro del cuerpo del
procedimiento — eso es implementación, no el compromiso operativo que firma la empresa.

**Hallazgo real, verificado contra el texto original con `antiword` antes de escribir nada** (corrige un
error de la primera pasada): el PG-7.01 vigente **nunca cita** F-32, F-33, F-73 ni F-03 — el único
formulario mencionado en su texto es F-92. La correspondencia "F-32 = Pedido Interno de Materiales" que
se había armado en la primera pasada fue una inferencia propia (emparejar el NOMBRE del formulario
obsoleto con la frase genérica "emite pedido interno de materiales no productivo" del diagrama), no algo
que el documento realmente dijera — **se descartó por completo**. Esos 5 formularios ya estaban
archivados como obsoletos de antes, sin relación con esta revisión puntual, así que no hay ninguna baja
nueva que gestionar por este cambio.

- **"Talleres externos" / trabajo a terceros de fabricación** (corte, plegado, rolado de estructuras,
  distinto de Ingeniería Tercerizada que es solo modelado) tiene formularios reales propios —
  **F-102 "Planilla de control para talleres externos"** y **F-08 "Certificación de contratistas"** — y
  **ningún módulo del tablero lo cubre todavía**. Queda como TBD (sección 17), sin ningún cambio al texto
  del procedimiento por esto — el circuito de "trabajo a terceros" del PG-7.01 queda igual que en la rev.
  6, sin mencionar el tablero en absoluto (ver más abajo).

**Documentos generados** (Word, carpeta `ISO/Revisión 2026-12-22 (Tablero de Compras)/` dentro de este
repo, sin subir a git, ver sección 11):
- `PG-7.01-Compras rev. 7.docx` — ver el detalle de las dos vueltas de ajuste más abajo.
- `PG-7.03-Proceso de Selección y Evaluación de desempeño de Proveedores rev. 5.docx` — único cambio
  real: se retira el eje de cumplimiento de fecha y el ejemplo que lo ilustraba ("4 entregas sucesivas, 3
  en fecha y una fuera de fecha..."). Las bandas de calidad, la cláusula de "documentación certificable"
  y el párrafo final sobre el F-92 quedan textualmente iguales a la rev. 4. No necesitó ningún ajuste en
  las vueltas siguientes (no tiene diagrama — "4. Diagrama Explicativo: No corresponde.", igual que el
  original).
- `Baja de formularios Compras - PG-7.01 y PG-7.03.docx` — acotada a lo que efectivamente cambia por esta
  revisión: solo F-43/F-58/F-92 pasan a formato digital. No incluye F-32/F-33/F-73/F-05/F-03 (ver
  hallazgo de arriba).

**Diagramas como imagen, no como texto — segunda vuelta de feedback**: la primera versión de PG-7.01 ya
tenía el texto correcto (igual que la rev. 6), pero presentaba los 4 circuitos como un párrafo con
flechas ("→"), no como una imagen de diagrama — el usuario lo comparó de nuevo contra el de RRHH: "tiene
un procedimiento corto, sencillo... el diagrama es un cuadrito chiquito, explicativo, simple, sencillo,
sin nada más". Se generaron 4 imágenes de diagrama de flujo (`diagramas.py`, Python + `matplotlib`,
estilo visual calcado del diagrama ya redibujado de PG-6.01 — cajas celestes redondeadas, rombos de
decisión naranjas con borde rojo, flechas negras), agrupando los pasos del original por responsable/etapa
en menos cajas (sin borrar ninguno) para que cada diagrama quedara chico — un primer intento sin agrupar
daba ~20 pulgadas de alto, nada parecido a "chiquito".

**Unificación en un único diagrama + procedimiento narrado en prosa — tercera vuelta de feedback,
mismo día** (dos correcciones distintas, pedidas en el mismo mensaje): primero el usuario revisó el
diagrama 1 (compras productivas) ya corregido y lo dio por bueno ("según lo que tengo ya está bien"), pero
al mirar el diagrama 2 (trabajo a terceros) señaló que **los 4 circuitos son, en esencia, el mismo
procedimiento** — "es exactamente lo mismo... voy a buscar proveedores, voy a buscar precios, y me voy a
quedar con el que más me guste... con el que cumpla mi expectativa, precio y calidad... no entiendo por
qué se divide" — y pidió unificar criterios, dejando como única aclaración real el tema de los reclamos:
"tienen un reclamo automático en caso de hacer una orden de compra y que no me entreguen ese material".
Además, señaló un segundo problema, independiente del diagrama: el punto "3. Procedimiento" nunca describe
el procedimiento en sí (solo dice "Ver Punto 4" y agrega el registro digital) — a diferencia de PG-6.01
(RRHH), que sí lo detalla, corto, en sub-puntos de prosa. Verificado comparando ambos originales con
`antiword`/`python-docx`: el PG-7.01 original realmente nunca tuvo prosa en el punto 3 (todo el contenido
vivía solo en los 4 diagramas), mientras que PG-6.01 sí la tiene (3.3 Ingresantes, 3.4 Evaluación de
período de prueba, etc.) — confirma que acá faltaba agregarla, no es una resta de algo que ya estuviera.

Los 4 diagramas se reemplazaron por **uno solo** ("Diagrama de flujo — Proceso general de compras"):
sector solicitante determina la necesidad y la solicita a Compras → Compras cotiza, compara precios y
selecciona proveedor → emite Orden de Compra o Nota de Pedido → Recepción y Despacho ingresa e inspecciona
→ ¿OK descripción y cantidad? → ¿Calidad OK? → SI: remitos a Administración; NO (cualquiera de los dos
rombos): Reclamos al proveedor (NOTA1). Los 2 rombos de decisión (¿OK descripción y cantidad? / ¿Calidad
OK?) se mantuvieron separados — fusionarlos sí cambiaría la lógica real de control, a diferencia de
agrupar cajas de texto del mismo responsable, que no pierde ninguna acción.

El punto 3 "Procedimiento" sumó sub-puntos de prosa corta (3.3 a 3.6, mismo patrón numerado que PG-6.01):
3.3 narra el circuito único (cotizar, comparar precio y calidad, emitir OC o NP); 3.4 cubre recepción e
inspección; 3.5 lista, en 3 viñetas cortas, la única particularidad real de cada tipo de compra (qué
entrega el sector solicitante en trabajos a terceros, que el contratista presupuesta en mano de obra, que
el pedido nace en Pañol para insumos no productivos — sin repetir el circuito completo); 3.6 remite a
NOTA1. NOTA1 se amplió con la frase pedida por el usuario sobre el reclamo automático ("Una Orden de
Compra que se cierra sin que el proveedor haya entregado el material solicitado genera un reclamo en
forma automática") — es la única mención a una funcionalidad del tablero en todo el documento, y está a
propósito expresada como regla de negocio (qué pasa), no como mecánica de software (qué módulo/botón).

**PG-7.01 rev. 7 — confirmado por el usuario (2026-12-22)**: "ese me gustó". Abrió el Word final y le hizo
4 ajustes manuales menores, directo en el archivo de
`ISO/Revisión 2026-12-22 (Tablero de Compras)/PG-7.01-Compras rev. 7.docx` (no en `build.js`, que se
sincronizó después para que el script siga siendo fuente de verdad si hace falta regenerar algo):
3.4 pasó de "Recepción y Despacho de materiales" a "Despacho y pañol"; 3.5 corrigió "especificaciones
necesarios" → "necesarias" y sacó ", que firma el contratista" de la viñeta de mano de obra; NOTA1 cambió
"genera un reclamo en forma automática" por "genera un **desvío** en forma automática" — más preciso,
coincide con el término que ya usa el tablero (`PESO_DESVIO_BASICO`, sección 16.2) para distinguir este
caso automático de un reclamo/rechazo cargado a mano. El archivo del repo ya tiene estos 4 cambios; el
único ajuste propio fue corregir el acento del último ("desvió" → "desvío") al sincronizar `build.js`.

**PG-7.03 rev. 5 y "Baja de formularios" — primera revisión, sin cambios**: tras la corrección de
PG-7.01, se releyó el texto completo de los otros dos documentos contra el mismo criterio (procedimiento
narrado en prosa corta, sin mecánica de software) — en esa primera pasada PG-7.03 ya tenía prosa desde el
original (nunca dependió solo de un diagrama, a diferencia de PG-7.01) y no pareció necesitar ningún
ajuste; "Baja de formularios" tampoco.

**Las dos últimas dudas, resueltas con el usuario (2026-12-22):**
- **Aprobador confirmado**: sí es P. Cimolai (Pablo Cimolai) — la inferencia del índice maestro era
  correcta, no hace falta cambiar nada en el pie de ninguno de los dos documentos.
- **Historial de revisiones anteriores**: el usuario lo completa él mismo a mano, directo en el Word
  (mismo mecanismo que ya usó para los 4 ajustes de PG-7.01) — copiándolo de la copia vigente de cada
  documento. No hace falta ninguna acción de mi lado para esto.

**PG-7.03 reorganizado en sub-puntos cortos — corrección posterior, mismo día** (pedido explícito del
usuario tras ver el resultado final de PG-7.01: "que sea sencillo, corto, pero que se entienda qué es lo
que hace... si algo similar a eso"): la "primera revisión" de arriba resultó incompleta — el texto
original de PG-7.03, aunque sí tenía prosa (a diferencia de PG-7.01), era un solo bloque de ~10 párrafos
sin ningún sub-punto ni etiqueta, con las 3 bandas de calidad (Apto A / Apto B / No apto) escritas como 3
párrafos casi idénticos que repetían la misma frase ("...y el resto utilizado con o sin retrabajo de
acuerdo al criterio de Control de Calidad") tres veces — eso es lo que lo hacía sentir "complicado" a
pesar de no tener ningún dato de más.

Se reorganizó el punto 3 en sub-puntos cortos (3.1 a 3.6, mismo patrón numerado que PG-7.01/PG-6.01),
**sin cambiar ningún criterio de clasificación** (ningún porcentaje ni umbral se tocó — a diferencia de
PG-7.01, acá los números SON la política sustantiva del documento, no un detalle de implementación, así
que no correspondía "ambiguar" nada de eso): 3.1 Registros (misma línea que ya tienen PG-7.01/PG-6.01,
nueva acá); 3.2 Selección inicial del proveedor (primer contacto, 3 entregas sucesivas → Apto A); 3.3
Evaluación continua por calidad, con las 3 bandas como **lista corta de 3 viñetas** en vez de 3 párrafos
casi iguales, y la regla "pasa al nivel inferior" dicha una sola vez al final (antes se repetía después de
cada banda); 3.4 Proveedores de servicios (documentación certificable); 3.5 Desvíos y reclamos (quién
emite el acta, quién mantiene la clasificación actualizada); 3.6 Uso de la clasificación (priorizar aptos,
no comercializar con no aptos salvo emergencia). El punto 4 ("Diagrama Explicativo: No corresponde.")
queda igual — PG-7.03 nunca tuvo diagrama.

Con esto, el tema queda cerrado del lado del contenido — solo falta que el usuario complete las filas de
historial en el pie de los dos documentos, revise una última vez en Word, y los apruebe/firme formalmente
junto con la hoja de baja de formularios.

### 16.10 Historial real migrado del Excel que Compras llevaba a mano, por año

Pedido explícito del usuario (2026-12-23/28): "puedo pasar el Excel de las evaluaciones anteriores para
que tomes de modo referencia o me pongas un historial de las evaluaciones para evaluar de forma más
completa" — tras sacar el eje de fecha (ver 16.3), Evaluación de Proveedores arrancaba desde cero el
2026-12-18, con apenas 4 evaluaciones manuales cargadas. El usuario pasó
`EVALUACION DE  PROVEEDORES GENERAL AL 31-12-25.xls` — el **F-43/F-58 real** que Compras viene llevando
a mano desde hace más de una década, por fuera del tablero (distinto del F-92 que se había revisado
antes, sección 16.1, que solo llegaba hasta 2022 y nunca registraba las entregas que salían bien).

**Qué tiene el archivo** (verificado antes de tocar nada): hoja "F43 datos", **10.908 filas reales**, una
por entrega — proveedor (texto libre), O.C./N.P., fecha solicitada, fecha real (mezcla fechas en serial
de Excel y como texto `dd/mm/aaaa` según la época de carga — el parseo contempla ambos formatos), y el
veredicto de calidad (**Aprobó** / **Rechazó** / **Ap. c/desv**). Hojas "F58 evaluación 2019" a "2025": la
clasificación Apto A/B/No apto ya calculada a mano, proveedor por proveedor, **año por año**, con el
**mismo criterio exacto** que ya tiene PG-7.03/el tablero (AP 100-70% R≤5% → Apto A, etc.) — confirma que
la metodología del procedimiento no es nueva, se venía aplicando igual, solo que fuera de sistema.

**No se revive el eje de fecha** (decisión reconfirmada explícitamente antes de cargar nada, aunque el
archivo sí tiene cumplimiento de fecha real para cada entrega): se usa **solo el eje de calidad**
(Aprobó/Rechazó/Ap. c/desv), consistente con 16.3 — la razón para sacar ese eje (factores fuera del
control de Compras/proveedor) no cambia por tener más datos históricos de lo mismo.

**Por año, no un total único de toda la vida** (ajustado tras una primera versión que sí colapsaba todo
en un solo acumulado): el usuario señaló que necesitaba poder "ver un año particular" y "comparar años",
no solo un total — justo lo que ya resolvían a mano las hojas F58 por año. Se preguntó explícitamente
cómo tenía que comportarse la clasificación de acá en más y se eligió mantener el **acumulado de todos
los años como vista por defecto** (no recomenzar de cero cada año) con un **selector de año** aparte para
aislar uno puntual — ver "Dónde se ve" más abajo.

**Cruce de nombres** (el Excel no trae código Tango, solo texto libre — 560 nombres distintos): se
normalizó (mayúsculas, sin tildes/puntuación) y se cruzó contra `compras_proveedores.nombre`. No se
enumeran acá los nombres reales de proveedores/personas uno por uno (este archivo es público en GitHub,
mismo criterio que mantiene `Excels/`/`Cotizar.xlsx` fuera del repo, ver sección 11) — el detalle
proveedor por proveedor con sus rechazos reales queda solo en el propio tablero (Proveedores →
Evaluación), no en este documento. Resultado del cruce, en números:
- **~450 nombres con alta confianza** (exacto o variación de escritura clara entre el texto del Excel y
  la razón social real) cubren el grueso de las ~10.200 filas resueltas.
- Un puñado de **casos con más de un candidato real posible** se resolvieron con criterio propio donde
  el riesgo era bajo (sin rechazos de por medio, o coincidencia de nombre inequívoca).
- **Un pequeño grupo de apellidos sueltos, sin razón social, que concentran rechazos reales y coinciden
  con más de una persona/ficha del catálogo** se dejó **a propósito fuera de esta carga** — asignarle mal
  un rechazo a la persona equivocada sería un error serio en un registro de auditoría. Quedó pendiente
  que el usuario confirme a cuál corresponde cada uno (ver sección 17).
- **3 fichas nuevas** (sin código Tango, mismo criterio que un proveedor "detectado" sin ficha propia,
  ver 7.2) para no perder historial real con peso que no tenía ninguna ficha parecida en el catálogo
  actual — confirmado explícitamente con el usuario antes de crearlas.
- El resto (un remanente de nombres sin ningún candidato razonable, mayormente sin rechazos o con muy
  poco volumen) queda fuera del historial cargado — no afecta negativamente a ningún proveedor existente,
  solo significa que esas entregas viejas no suman al denominador de nadie.

**Diseño: agregado por proveedor Y AÑO, no entrega por entrega** (ver
[`sql/038_proveedores_evaluacion_historico.sql`](sql/038_proveedores_evaluacion_historico.sql)): cargar
las 10.908 filas una por una no tendría sentido — la inmensa mayoría son "salió bien", sin ningún detalle
útil para mostrar. Dos tablas:
- `compras_proveedores_evaluacion_historico_totales` — **una fila por proveedor y año** (total de
  entregas, aprobadas, rechazadas, con desvío ese año), PK compuesta `(proveedor_id, anio)` — alimenta el
  **denominador** del % de calidad en `calcularEvaluaciones(anioFiltro)` (`js/modules/proveedores.js`):
  con "Todos los años" se suman todos los años de cada proveedor (igual que antes); con un año puntual,
  solo ese año — sumado, en cualquiera de los dos casos, a lo que ya aporta `compras_oc_lineas` para lo
  reciente, filtrado también por año cuando corresponde.
- `compras_proveedores_evaluacion_historico_detalle` — **una fila por entrega con problema** (137 en
  total, Rechazado o Aprobado con desvío), con su propia columna `anio` (independiente de `fecha`: una
  entrega vieja puede tener año conocido sin fecha exacta) — se muestra en el detalle de cada proveedor
  junto a los reclamos manuales y al desvío básico automático, marcada con el badge "📋 Histórico". Sin
  `orden_compra` como PK (el Excel viejo mezcla números de OC reales, contratos y referencias de OT, no
  todos únicos) — tiene su propio `id` autoincremental.

**Dónde se ve**: Proveedores → Evaluación suma un selector de año (`pve2_f_anio`,
`poblarFiltroAnioEvaluacion()`) al lado del buscador — poblado con la unión de años que tienen algún dato
real (OC recibidas, evaluaciones manuales, historial migrado), nunca años vacíos. **"Todos los años
(acumulado)" es el default** (a diferencia del filtro de año de Órdenes de Compra, que sí arranca en el
año vigente — acá no corresponde, el usuario pidió explícitamente mantener el acumulado como vista
principal). Elegir un año puntual recalcula `calcularEvaluaciones()` con ese filtro: KPIs, clasificación,
% de calidad y el detalle de reclamos (manuales + históricos) quedan acotados a ese año solo — un
proveedor sin ninguna entrega ese año directamente no aparece en la lista.

**El desvío básico automático ("Cerrada sin recibir", sección 16.2) no tiene equivalente histórico** — el
sistema viejo no distinguía ese caso, así que el historial migrado solo suma al eje de calidad
Aprobó/Rechazó/Ap. c/desv, nunca a `conDesvioBasico`. El detalle de cada proveedor en pantalla muestra
cuántas de sus entregas (dentro del año o acumulado elegido) son del histórico migrado, para que quede
claro de un vistazo cuánto pesa el archivo migrado frente a lo cargado desde diciembre de 2026.

## 17. Decisiones abiertas (TBD)

Ya decidido al construir el módulo Flota (2026-08-04):
- [x] Esquema de datos: se migró al diseño de la sección 4.4 (`compras_vehiculos` separado de
  `compras_vtv`/`compras_seguros` como historial), no al esquema `fm_*` del prototipo — el prototipo no
  tenía datos reales cargados.
- [x] `porteria.html` y `solicitud.html` quedan como páginas standalone (audiencias distintas), fuera
  del SPA modular; solo la parte de gestión (ex `admin.html`) se integró a `index.html`.
- [x] Proyecto Supabase: se usa el mismo proyecto del sistema de legajos indicado por el usuario
  (`bmueojeeexheprteavay.supabase.co`), con prefijo `compras_` en todas las tablas/vistas para no
  chocar con las tablas de RRHH.
- [x] Conexión: credenciales hardcodeadas (no hay pantalla de login/config) — ver sección 5.

Ya decidido al construir el módulo Notas de Pedido (2026-08-24):
- [x] Numeración: secuencia real de Postgres arrancando en 8123 (siguiendo la numeración real que
  traían del Word) — ver sección 8.1.
- [x] Seguimiento: vínculo simple con el N° de Orden de Compra que la cierra, sin replicar el cálculo
  pendiente/parcial/completada de OC — ver sección 8.2.
- [x] Sin campo "Material" vs "Servicio" — son pocas NP, no lo justifica.
- [x] PDF con diseño nuevo (no réplica del Word viejo), membrete y logo actuales de Cimomet — ver 8.3.
- [x] Solo para CIMOMET, sin selector de empresa.

Ya decidido al construir el login por PIN (2026-08-24):
- [x] Es solo atribución (saber quién hizo qué), no seguridad real — mismo criterio que el resto del
  tablero (protegido por no compartir el link/anon key). Confirmado con el usuario.
- [x] El PIN se pide al entrar a `index.html` (todo el tablero), no solo al crear una Nota de Pedido.
- [x] Se pide en cada carga de página — no se persiste en localStorage.
- [x] El "Revisado por" de la Nota de Pedido es el mismo campo que "quién autorizó" (el usuario
  logueado), no dos campos separados.
- [x] Diseño en grilla de tarjetas con avatar de iniciales (pedido explícito, mostrando de referencia
  una pantalla parecida del Tablero de Control de RRHH) y creación de PIN self-service la primera vez
  ("Crear PIN") en vez de que un admin precargue PINs por SQL.

Ya decidido al construir el módulo Cotizaciones (2026-08-27):
- [x] Se invita una lista fija de proveedores a mano por solicitud, no se sugiere automáticamente por
  rubro/grupo de Proveedores — ver sección 9.4.
- [x] Marcar "no comprar" (ya hay stock) se hace tildando filas en bloque (tocar y arrastrar, mismo
  patrón que Clasificar Artículos), no un toggle individual por fila únicamente.
- [x] Sí se registra un "ganador" por artículo, con la posibilidad de fijarlo a mano
  (`ganador_manual = true`) para poder repartir la compra entre proveedores y cumplir mínimos de compra
  sin que el sistema lo pise recalculando solo al más barato — ver 9.2.
- [x] Sin envío de mail a proveedores ni vínculo con OC/Nota de Pedido en esta primera versión — ver 9.4.

Ya decidido al construir el módulo Parametrización (2026-09-28):
- [x] El control de acceso por módulo es a nivel interfaz (se oculta el nav), no una restricción real de
  datos — confirmado explícitamente con el usuario antes de construirlo, ver sección 12.1.
- [x] Los dos perfiles que ya existían (Cimolai, Angulo) no cambian: `modulos_habilitados = null` sigue
  significando acceso total, igual que antes de que existiera esta pantalla.
- [x] El alta de un perfil nuevo sigue sin pedir contraseña — reusa el mismo circuito de "Crear PIN" en
  el primer ingreso que ya existía (sección 11), solo se le suma elegir los módulos habilitados.

Ya decidido al construir el módulo Materiales OT (2026-10-02):
- [x] La agrupación de "OT adicionales" bajo su OT madre es 100% manual (el usuario la carga a mano en
  la sub-vista "Agrupar OT") — se confirmó que las 142 OT reales del archivo de ejemplo son
  correlativas simples, sin ningún patrón que permita inferirlo solo — ver sección 13.3.
- [x] La conversión a KGS de Cotizado/Planificado/Solicitado/Asignado/Recibido/Entregado usaba al
  principio un factor kg-por-unidad editable por artículo — quedó obsoleto el mismo día: Capataz ahora
  exporta el kg equivalente de cada etapa directo (`kg_cotiz`/`kg_plan`/`kg_solic`/`KgsComprados`/
  `kg_asig`/`kg_recibido`/`kg_entregado`), nunca se recalcula nada — ver sección 13.2.
- [x] El flag `Estado` (OK/DIF) se muestra tal cual lo trae Capataz, no se recalcula con una regla
  propia — ver sección 13.1.
- [x] Nuevo grupo de nav + tabla propia en Supabase (mismo patrón que OC/Stock/Cotizaciones), no una
  sub-vista de otro módulo ni una herramienta de solo lectura sin persistencia.
- [x] El archivado de OT (sección 13.6) **sí** excluye del Dashboard (KPIs y gráficos) — una OT
  archivada no pesa en el panorama general, pero su propio detalle se sigue viendo igual que cualquier
  otra. Se archiva por OT efectiva (madre + adicionales juntas), no hija por hija.

Ya decidido al construir el módulo Consolidado de Compras (2026-10-15):
- [x] Solo cuenta compras **confirmadas** (`confirmado = true`), no cualquier ítem con un ganador
  sugerido/elegido — preguntado explícitamente antes de construir, ver sección 14.1.
- [x] La semana se arma con la fecha real de confirmación (`confirmado_en`, columna nueva), no con la
  fecha de creación de la solicitud — mismo motivo, ver sección 14.1. Las compras confirmadas antes de
  la migración quedaron con un backfill aproximado (fecha de la solicitud) en vez de perderse.
- [x] Sin tablas propias — lee y reagrupa `compras_cotizaciones_items`/`_precios`/`compras_proveedores`,
  mismo patrón que OT/Materiales OT.
- [x] Sin desglose por OT en esta vista (ya existe en el módulo OT, sección 10) ni vínculo con Notas de
  Pedido/OC todavía — ver sección 14.5.

Ya decidido al construir Dólar histórico + precio por OT en Materiales OT (2026-10-24):
- [x] Cotización de referencia: **dólar oficial** (Banco Nación), no blue ni MEP/CCL — preguntado
  explícitamente antes de construir, ver sección 12.5.
- [x] Fuente del histórico: **API pública automática** (ArgentinaDatos), no carga manual por Excel —
  misma pregunta, mismo lugar.
- [x] El precio de Materiales OT → Costo prueba primero un precio **específico de la misma OT** antes
  de caer al genérico de cualquier OT — ver sección 13.11.

Ya decidido al corregir el aviso de duplicado "ya confirmado en otra parte" (2026-10-25):
- [x] Cuando se detecta que un N° de solicitud de Capataz ya fue **confirmado** en otra solicitud (sin
  que conste una OC real), el sistema **solo avisa** — no hay botón de resolución automática — la
  decisión de deshacer esa confirmación vieja sigue siendo manual, preguntado explícitamente antes de
  construir, ver sección 9.2.

Ya decidido al construir el Historial de precios por artículo (2026-10-26):
- [x] Vive como sub-vista dentro del grupo de nav **Cotizaciones** ("📈 Historial de precios"), no como
  módulo de nav propio — es una herramienta de consulta de un solo artículo, no un panorama tipo OT/
  Consolidado — preguntado explícitamente antes de construir, ver sección 9.6.
- [x] Muestra **todas** las cotizaciones cargadas para el artículo (cualquier proveedor invitado, gane o
  no), no solo las ganadoras/confirmadas — misma pregunta, mismo lugar.
- [x] Todo se normaliza a dólares con el oficial del día de CADA cotización (mismo mecanismo que
  Materiales OT 13.12) — misma pregunta, mismo lugar.

Ya decidido al construir el aviso de variación de precio al cargar (2026-10-26):
- [x] Solo en la ficha de una solicitud (comparativa + modal por proveedor), no en "Pendientes (todas)"
  — preguntado explícitamente antes de construir, ver sección 9.7.
- [x] En vez de un toast con un umbral mínimo, la celda del precio se pinta (naranja si subió, verde si
  bajó) con una notita de fecha/precio anterior debajo — pedido explícito del usuario, sin umbral de
  negocio (cualquier variación real se muestra).

Ya decidido al construir "Posible origen en Cotizaciones" en Órdenes de Compra (2026-10-26):
- [x] Es un cruce automático en vivo (artículo + proveedor + precio + fecha), no un vínculo manual tipo
  Notas de Pedido ↔ OC — el usuario aclaró explícitamente el mecanismo que quería antes de construir,
  ver sección 5.6.
- [x] Sin tabla propia ni vínculo persistido — se recalcula cada vez, a propósito, porque
  `compras_oc_lineas` se reemplaza entera en cada re-carga del Excel y cualquier vínculo guardado contra
  esas filas se perdería solo.
- [x] Por ahora el aviso solo se ve del lado de Órdenes de Compra, sin nada recíproco en Cotizaciones —
  preguntado explícitamente antes de construir, misma sección.

Ya decidido al construir el Presupuesto en precio por OT en Materiales OT (2026-10-30):
- [x] Se carga **a mano** por ahora (el usuario lo tiene en un PDF que el tablero todavía no puede leer)
  — pedido explícito del usuario, con la automatización quedando para más adelante, ver sección 13.13.
- [x] Es un precio **por artículo** (U$S/kg), no un monto único por OT — el primer diseño (un total a
  mano por OT) se descartó el mismo día: el usuario aclaró que lo que tiene es un precio por artículo,
  no un total. Se edita en la pestaña Detalle, fila por fila.
- [x] El precio es siempre **U$S por KG** — preguntado explícitamente antes de construir (confundir
  $/metro con $/kg puede ser un error de 40-50 veces) — se multiplica contra `kg_cotiz` de cada
  artículo, mismo criterio "siempre KG" que ya usa "Costo realizado" (13.9).
- [x] Clave `(OT efectiva, cod_articulo)` — madre + adicionales juntas, no un precio por cada N° de OT
  individual, mismo criterio que el archivado (sección 13.6).
- [x] El total se compara contra el **valor total de material usado** (comprado + asignado), no solo
  contra lo comprado — el presupuesto cubre todo el material que se iba a necesitar, se haya comprado o
  cubierto con stock.
- [x] Sin total agregado en el Dashboard del módulo todavía — mismo criterio que "Costo realizado"
  (13.9), vive solo en el detalle de cada OT puntual por ahora.

Ya decidido al fusionar el módulo OT con Materiales OT (2026-11-06):
- [x] Se borra `js/modules/ot.js` y su grupo de nav — Materiales OT pasa a ser el único/nuevo "OT" en
  pantalla, sin tocar `id`s/claves internas (`nav-materot`, `materot-dash`/`materot-cards`/
  `materot-grupos`, el `key` `'materot'` de `MODULOS_APP`) para no romper nada que ya dependiera de esos
  nombres (ej. perfiles de Parametrización) — pedido explícito del usuario, ver sección 13.14.
- [x] El Dashboard se rediseña para mostrar montos en **USD** (antes era 100% kg/calidad de carga, sin
  un solo número de plata) — pedido explícito del usuario pensando en presentarlo al directorio, ver
  13.14.
- [x] El defecto "no me dice si compré caro o barato" se resuelve con un veredicto en texto plano
  (`veredictoDesvio()`, "🔴 Compramos más caro" / "🟢 Compramos más barato" / "🟡 En línea con el
  presupuesto"), con una tolerancia de ±5% — única excepción a propósito al criterio de "sin umbral de
  negocio" del resto del tablero, justificada por ser un veredicto categórico para un panorama
  ejecutivo, no un valor crudo de diagnóstico — ver 13.14.
- [x] `esOT1()` (el cajón "OT1" que el módulo viejo excluía del desglose) no se portó — no se detectó
  ese mismo patrón en los datos reales de Materiales OT todavía, queda como TBD si aparece.

Ya decidido al corregir el bug de Cotizado duplicado en OT agrupadas (2026-11-11):
- [x] Cotizado se cuenta una sola vez por artículo (no por cada N° de OT del grupo) — verificado contra
  datos reales (OT 582: 66 de 69 artículos compartidos con sus 3 adicionales traían el mismo `kg_cotiz`
  repetido) antes de dar el fix por bueno, ver sección 13.15.
- [x] Umbral de cobertura mínima para el veredicto "¿Compramos caro o barato?": **40%** — por debajo,
  "⚪ Dato insuficiente" en vez de opinar sin datos. El usuario aprobó el plan completo (bug + los 3
  cambios de claridad) de una sola vez, sin objetar el número puntual — queda documentado acá por si en
  el futuro conviene ajustarlo con un caso real.
- [x] "Avance de compra"/"Desvío vs. Cotizado" se aclaran con texto, no se cambia el cálculo ni el
  margen de ±15% ya existente — el usuario no pidió cambiar el umbral, solo entender de dónde salía.

Ya decidido al agregar la nota aclaratoria a Notas de Pedido (2026-11-06):
- [x] **Sí se imprime en el PDF** (no es información solo interna como "Adjuntos") — preguntado
  explícitamente antes de construir, entre tres alcances posibles, el usuario eligió este: "quiero que
  salga en el PDF la idea es agregarle una leyenda a una nota de pedido" — ver sección 8.3.
- [x] Editable en cualquier momento, no solo al crear la NP — botón "📝 Nota" disponible sin importar el
  estado (Pendiente/Vinculada/Cerrada), además del campo en el modal de alta — mismo lugar.

Ya decidido al construir el módulo Ingeniería Tercerizada (2026-12-01):
- [x] El único dato "real" disponible es la **fecha de entrega real** (+ kg reales si cambiaron) — sin
  horas reales reportadas, el contratista cobra un monto fijo, no por hora. El rendimiento real se
  aproxima con "kg/día corrido" (no "kg/hora"), mostrado solo por estructura, nunca como KPI agregado —
  preguntado explícitamente antes de construir, ver sección 15.2.
- [x] El monto pagado **sí** se carga en el módulo (por pedido, no por estructura) para calcular costo
  por kg y por hora estimada — misma pregunta, mismo lugar.
- [x] Carga manual (un formulario por pedido, mismo patrón que Notas de Pedido), **no** importar el
  Excel que el usuario arma a mano — ese archivo no tiene un formato fijo de sistema externo (Tango/
  Capataz), así que un parseo se rompería en cuanto cambiara una columna — misma pregunta, mismo lugar.
- [x] Vínculo manual con Notas de Pedido (botón "🔗 Vincular NP", igual criterio que Notas de Pedido ↔
  Orden de Compra), sin matching automático — pedido explícito del usuario tras una pregunta
  exploratoria, ver sección 15.5.
- [x] "Valor hora" ($/hora de ingeniería) calcula una sugerencia de monto a partir de las horas ya
  estimadas, con un botón para aplicarla a "Monto pagado" — no reemplaza ese campo por un cálculo
  automático que se pise solo, sigue siendo editable a mano — ver sección 15.6.
- [x] "Generar NP" crea la Nota de Pedido directo desde acá y descarga el PDF sola, sin duplicar el
  motor de PDF/logo de Notas de Pedido — pedido explícito del usuario, ver sección 15.7.
- [x] La NP generada **nunca** factura por hora ni expone kg/rendimiento — siempre una sola línea con
  el monto total (corregido tras ver el PDF real, el usuario rechazó la primera versión con una línea
  por hora: "hace justo lo que no quiero que haga que le ponga las horas a las que se cotizó") — ver
  sección 15.7.
- [x] "Contratista" en Ingeniería Tercerizada sugiere también los proveedores con ficha propia
  (`compras_proveedores`, ej. Mostafa Ricardo, ya dado de alta en Tango), resuelto por nombre al
  guardar — pedido explícito del usuario, ver sección 15.8.
- [x] Notas de Pedido suma un campo CUIT (texto libre, precargado solo si el proveedor elegido ya lo
  tiene en su ficha) — pedido explícito del usuario, ver sección 8.3.

Ya decidido al agregar "✏️ Editar" en Notas de Pedido (2026-12-18):
- [x] Reabre el mismo modal de alta, precargado con todos los campos de la NP existente, y hace un
  `update()` en vez de `insert()` al guardar — en vez de un formulario de edición aparte o limitado a un
  solo campo — caso real del usuario: a una NP de TDL S.A. le faltaba cargar el O.T. Disponible sin
  importar el estado (Pendiente/Vinculada/Cerrada), mismo criterio que "📝 Nota" — ver sección 8.3.

Ya decidido al construir Evaluación de Proveedores (PG-7.03, 2026-12-18):
- [x] El punto de entrada es un botón por OC en Órdenes de Compra ("⚠️ Evaluar esta OC"), no un
  formulario genérico de "registrar cada entrega" — pedido explícito del usuario tras ver la primera
  propuesta, ver sección 16.2.
- [x] Una OC sin marcar cuenta como "salió bien" por default — el denominador sale solo de contar OC con
  algo recibido, no de cargar a mano cada entrega buena (mismo criterio con el que históricamente se usó
  el F-92 real, confirmado con los datos: nunca tiene una fila de "entrega OK") — misma sección.
- [x] El eje de cumplimiento de fecha se resuelve gratis desde Notas de Pedido vinculadas e Ingeniería
  Tercerizada (donde ya hay fecha comprometida vs. real) — sin pedir una fecha comprometida por OC que
  Tango no exporta — ver sección 16.3.
- [x] Alcanza también a servicios/contratistas (no solo materiales/OC, que es el alcance literal de
  PG-7.03) — elegido explícitamente por el usuario entre las opciones presentadas, ver sección 16.7.
- [x] Sin migrar el historial 2014-2022 del F-92 real al cálculo automático (sin fecha comprometida
  confiable para la mayoría, hubiera sesgado el cálculo) — queda como referencia histórica nomás, ver
  sección 16.7.

Ya decidido al agregar el desvío básico automático ("Cerrada sin recibir") a Evaluación de Proveedores
(2026-12-21):
- [x] Una OC con alguna línea "⚠️ Cerrada sin recibir" cuenta sola como un problema de calidad, sin que
  el usuario tenga que marcarla con "⚠️ Evaluar" — pedido explícito del usuario, ver sección 16.2.
- [x] Pesa **la mitad** de un desvío manual (`APROBADO_CON_DESVIO`) — confirmado explícitamente con el
  usuario: "debería ser un desvío pero un desvío básico, lo que debe ser un desvío mayor es cuando doy
  una devolución escrita" — misma sección.
- [x] Si la OC ya tiene una evaluación manual, esa manda y no se cuenta también como desvío básico (no
  se duplica el castigo) — misma sección.
- [x] El badge "⚠️ Cerrada sin recibir" se agregó también a la fila de la OC en Órdenes de Compra (no
  solo al detalle de línea que ya existía) — pedido explícito del usuario.

Ya decidido al retirar el eje de fecha de Evaluación de Proveedores y revisar PG-7.01/PG-7.03 (2026-12-22):
- [x] Se retira por completo el eje de cumplimiento de fecha (ver 16.3) — el usuario lo consideró un
  criterio injusto en la práctica, dado que la fecha real de entrega depende de factores que ni Compras
  ni el proveedor controlan. La clasificación Apto A/B/No apto pasa a depender únicamente del eje de
  calidad. El seguimiento de fecha por documento (semáforo de Notas de Pedido, badge de Ingeniería
  Tercerizada) no se tocó, son trackers de un documento puntual, no un veredicto agregado.
- [x] Se redactaron PG-7.01 rev. 7 y PG-7.03 rev. 5 (Word, carpeta
  `ISO/Revisión 2026-12-22 (Tablero de Compras)/`, sin subir a git) más una hoja de baja de formularios —
  ver 16.9 para el detalle completo. PG-7.01 pasó por una tercera vuelta (diagrama único + procedimiento
  narrado en prosa) antes de que el usuario lo diera por bueno con 4 ajustes propios; PG-7.03 y la hoja
  de baja no necesitaron cambios. Aprobador confirmado (P. Cimolai); el historial real de revisiones
  anteriores lo completa el usuario a mano en el Word.
- [x] La "evaluación por documentación certificable" de PG-7.03 se preserva en el texto sin ninguna
  funcionalidad nueva en el tablero — no se pidió construirla esta vez, queda como TBD.
- [x] El gap de "talleres externos"/trabajo a terceros de fabricación (F-102/F-08) se identificó pero no
  se construyó nada — distinto de Ingeniería Tercerizada (que es solo modelado), queda como TBD.
- [x] **Corrección el mismo día**: la primera pasada de los dos documentos describía en detalle la
  mecánica interna del Tablero (módulos, botones, secuencia de pasos) en vez de los diagramas originales
  — el usuario la frenó ("necesito que sea más ambiguo... si me salto un paso es una no conformidad"). Se
  rehicieron conservando el texto original palabra por palabra salvo el cambio mínimo indispensable en
  cada uno — ver 16.9, que ahora documenta este criterio como regla general para cualquier revisión de
  procedimiento futura. De paso se detectó y corrigió un error de la primera pasada: el PG-7.01 real nunca
  citó F-32/F-33/F-73/F-03 (solo F-92) — esa correspondencia era una inferencia propia, no algo real del
  documento.

Ya decidido al migrar el historial real a Evaluación de Proveedores (2026-12-28):
- [x] Se carga como historial real (no solo de referencia) — ver 16.10 para el detalle completo del
  cruce de nombres, qué quedó adentro/afuera, y el diseño de las dos tablas nuevas.
- [x] No se revive el eje de fecha aunque el Excel migrado lo tenga completo — la razón por la que se
  sacó (16.3) no cambia por tener más datos de lo mismo.
- [x] Un puñado de apellidos sueltos con rechazos reales y más de un candidato posible en el catálogo
  quedaron explícitamente afuera de esta carga por ambigüedad de nombre — pendiente que el usuario
  confirme a qué proveedor real corresponde cada uno (detalle en el chat de esa sesión, no en este
  archivo público).
- [x] **Ajustado el mismo día**: la primera versión guardaba un único total de toda la vida por
  proveedor — el usuario pidió poder ver/comparar años puntuales, ver 16.10. Se rediseñó por
  `(proveedor_id, año)` con un selector en pantalla, acumulado de todos los años como default.

- [ ] Evaluación de Proveedores: confirmar con el usuario, fuera de este documento (son apellidos
  sueltos con rechazos reales y candidatos ambiguos en el catálogo), a qué proveedor real corresponde
  cada uno de los pocos casos que quedaron sin resolver del historial 2014-2025 migrado (ver 16.10) — no
  se quiso adivinar.
- [ ] Materiales OT: sumar un importador en el tablero para el PDF de presupuesto — se confirmó
  (2026-11-05, ver 13.13) que el archivo `3` de cada carpeta `OT/<número>/` tiene un formato Tango
  regular y parseable (se hizo una carga masiva puntual de las 15 carpetas existentes vía API), pero
  sigue sin existir un botón "Cargar PDF" en el módulo — hoy que se repita esto para una OT nueva sigue
  siendo a mano. Falta decidir si conviene parsear el PDF en el navegador (más trabajo que un Excel con
  SheetJS) o pedir que el PDF reemplace a algo más simple de leer.
- [ ] Materiales OT: confirmar el nombre exacto de la variante del export de Capataz (el instructivo de
  carga en `js/main.js` asume el mismo menú que Cotizaciones, sin confirmar — ver sección 13.7).
- [ ] Materiales OT: confirmar el menú exacto de Tango para exportar el nombre de proyecto/cliente por
  OT (ver sección 13.4).
- [ ] ¿Conviene construir un módulo (o sub-vista) para "talleres externos" / trabajo a terceros de
  fabricación (corte, plegado, rolado) con el detalle de F-102/F-08 (seguimiento por OT, peso, liberación,
  certificación quincenal de avance)? Hoy ese circuito solo pasa por Notas de Pedido (cotización/pedido),
  sin ese nivel de detalle — ver sección 16.9.
- [ ] ¿Conviene trackear en el tablero la "evaluación de proveedores de servicios por documentación
  certificable" de PG-7.03 (vencimiento de certificados/documentación de proveedores de servicio que no
  se pueden evaluar por calidad)? Hoy queda 100% fuera de sistema — ver sección 16.7/16.9. Un diseño
  posible, si hace falta, es reusar el mismo patrón de Flota → Documentos (vencimiento + archivo subido).
- [ ] ¿Se integra el combustible/YPF Ruta al módulo Flota o queda como módulo aparte?
- [ ] ¿Las alertas de vencimiento se envían por mail (reutilizando Resend, ya integrado en Nexo RRHH) o solo se muestran en el tablero?
- [ ] ¿Este tablero va a alimentar de datos a la sección "Flota" del Tablero de Control Ejecutivo, o van a ser fuentes de datos separadas?
- [ ] Definir el siguiente módulo a desarrollar en detalle después de Flota (¿Proveedores? ¿Presupuesto?).
- [ ] Dominio propio para hosting o alcanza con GitHub Pages por ahora.
- [ ] Login/roles real (RLS/autenticación) — `index.html` desde 2026-08-24 pide un PIN de 4 dígitos por
  perfil (ver 11, `js/login.js`) y desde 2026-09-28 restringe qué módulos ve cada perfil (ver sección
  12), pero los dos son solo **atribución/interfaz**, no seguridad: cualquiera con la anon key sigue
  pudiendo leer/escribir todas las tablas `compras_*` sin pasar por ahí. `porteria.html` y
  `solicitud.html` siguen sin ningún control de acceso.
- [ ] ¿Se borra el `admin.html` original de la raíz ahora que su funcionalidad está migrada a `index.html`?
- [ ] Documentación: hoy el archivo viejo de un documento reemplazado queda en el Storage (no se borra,
  ver 4.4). ¿Conviene borrarlo automáticamente al cargar el nuevo, o dejarlo como está por si sirve de
  respaldo?
- [ ] ¿Se borran del todo `compras_seguros_old` / `compras_permisos_old` (ver 4.4) una vez confirmado
  que no hace falta consultarlas?
- [ ] Categorización de proveedores (ver 5.3): clasificarlos por tipo (materia prima, pintura, insumos,
  etc.) para poder adaptar/filtrar el Dashboard de OC según categoría — todavía no tiene tabla ni UI.
- [ ] Materiales OT — Horas por OT (ver 13.9): falta definir una tarifa $/hora (¿única para toda la
  empresa o distinta por categoría — armado, soldadura, corte...?) para convertir las horas ya sumadas
  por OT a un costo real en pesos, y falta definir de dónde sale el presupuesto de horas/costo por OT
  contra el que comparar (no existe esa fuente de datos en ningún tablero todavía).

## 18. Próximos pasos sugeridos

1. Correr `sql/schema.sql` contra el proyecto Supabase real (ya hecho — tablas `compras_*` creadas).
2. Correr [`sql/002_seguros_archivo.sql`](sql/002_seguros_archivo.sql) (ya hecho) y
   [`sql/003_documentos_unificados.sql`](sql/003_documentos_unificados.sql) (ya hecho — fusiona Seguros
   + Permisos en `compras_documentos`).
3. Correr [`sql/004_ordenes_compra.sql`](sql/004_ordenes_compra.sql) (ya hecho — crea `compras_oc_lineas`).
4. Correr [`sql/005_stock.sql`](sql/005_stock.sql) (ya hecho — crea `compras_stock_saldos` y
   `compras_stock_minimos`; ya hay artículos reales cargados en seguimiento).
5. Correr [`sql/006_proveedores.sql`](sql/006_proveedores.sql) (ya hecho — crea `compras_grupos`,
   `compras_articulos_grupo`, `compras_proveedores` y `compras_proveedores_contactos`; ya hay ~2965
   artículos clasificados en 28 grupos, ver 7.1).
6. Correr [`sql/007_notas_pedido.sql`](sql/007_notas_pedido.sql) (ya hecho — crea `compras_notas_pedido`
   y la secuencia `compras_np_numero_seq`).
7. Correr [`sql/008_usuarios.sql`](sql/008_usuarios.sql) (ya hecho — crea `compras_usuarios` y carga
   Cimolai, Pablo Luis / Angulo, Valentín Eduardo sin PIN; cada uno lo crea solo al entrar).
8. Correr [`sql/009_entrega_parcial.sql`](sql/009_entrega_parcial.sql) (ya hecho — agrega
   `entrega_parcial` a `compras_notas_pedido`).
9. Correr [`sql/010_moneda.sql`](sql/010_moneda.sql) (ya hecho — agrega `moneda` a
   `compras_notas_pedido`).
10. Correr [`sql/011_cotizacion_ref.sql`](sql/011_cotizacion_ref.sql) para agregar la columna
    `cotizacion_ref` (**todavía falta**).
11. Correr [`sql/012_reset_notas_pedido.sql`](sql/012_reset_notas_pedido.sql) — borra las Notas de Pedido
    de prueba cargadas mientras se armaba el módulo y reinicia la numeración en 8122 (**todavía falta**).
12. Correr [`sql/013_cotizaciones.sql`](sql/013_cotizaciones.sql) — crea las 4 tablas del módulo
    Cotizaciones (ya hecho — el usuario ya creó una solicitud real de prueba).
13. Correr [`sql/014_cotizaciones_bloques.sql`](sql/014_cotizaciones_bloques.sql) — agrega la división
    en bloques (Pañol/Despacho, ver sección 9.2/9.4) (ya hecho — el usuario ya lo está usando con
    proveedores reales invitados por bloque).
14. Correr [`sql/015_cotizaciones_confirmado.sql`](sql/015_cotizaciones_confirmado.sql) — agrega
    `confirmado` para poder cerrar la compra por proveedor (ver sección 9.2 punto 9) (ya hecho — el
    usuario ya está confirmando compras reales con esto).
15. Correr [`sql/016_cotizaciones_condicion_pago.sql`](sql/016_cotizaciones_condicion_pago.sql) — agrega
    `condicion_pago` a `compras_cotizaciones_proveedores` para el pedido del director financiero (ver
    sección 9.2 punto 10) (**todavía falta**).
16. Correr [`sql/017_cotizaciones_duplicado_aceptado.sql`](sql/017_cotizaciones_duplicado_aceptado.sql) —
    agrega `duplicado_aceptado` a `compras_cotizaciones_items` para el tab "⚠️ Duplicado" (ver sección
    9.2) (**todavía falta**).
17. Correr [`sql/018_articulos_largo_barra.sql`](sql/018_articulos_largo_barra.sql) — crea
    `compras_articulos_largo_barra` para "Ajustar a barra entera" (ver sección 9.1/9.3) (**todavía
    falta**).
18. Correr [`sql/019_usuarios_modulos.sql`](sql/019_usuarios_modulos.sql) — agrega
    `modulos_habilitados` a `compras_usuarios` para el módulo Parametrización (ver sección 12)
    (**todavía falta**).
19. Correr [`sql/020_materiales_ot.sql`](sql/020_materiales_ot.sql) — crea
    `compras_materot_items`, `compras_materot_ot_grupos` y `compras_articulos_kg_equivalencia` para el
    módulo Materiales OT (ver sección 13) (ya hecho — el usuario ya lo corrió).
20. Correr [`sql/021_materot_archivado.sql`](sql/021_materot_archivado.sql) — crea
    `compras_materot_ot_archivadas` para poder archivar OT viejas/cerradas (ver sección 13.6) (ya
    hecho — el usuario ya archivó OT reales con esto).
21. Correr [`sql/022_materot_kg_por_etapa.sql`](sql/022_materot_kg_por_etapa.sql) — agrega las columnas
    `kg_cotiz/kg_plan/kg_solic/kg_asig/kg_recibido/kg_entregado` a `compras_materot_items` y renombra
    `compras_articulos_kg_equivalencia` a `_old` (ver sección 13.2/13.7) (ya hecho).
22. Correr [`sql/023_materot_ot_info.sql`](sql/023_materot_ot_info.sql) — crea `compras_materot_ot_info`
    para mostrar nombre de proyecto/cliente por OT (ver sección 13.4) (**todavía falta**).
23. Correr [`sql/024_proveedores_agenda_por_grupos.sql`](sql/024_proveedores_agenda_por_grupos.sql) —
    crea la relación muchos-a-muchos de la nueva agenda y migra las asignaciones anteriores
    (**todavía falta correr en la base real**).
24. Correr [`sql/025_proveedores_tango_api.sql`](sql/025_proveedores_tango_api.sql) — agrega a la ficha
    los campos maestros que se toman de Tango API, entre ellos `cuit` (**todavía falta correr en la base
    real** — confirmado con un error real, 2026-12-01: "column compras_proveedores.cuit does not exist",
    al entrar a Notas de Pedido después de sumarle el campo CUIT, sección 8.3 — hasta que se corra, tanto
    Notas de Pedido como Ingeniería Tercerizada van a fallar al cargar la lista de proveedores).
25. Correr [`sql/026_proveedores_sync_tango.sql`](sql/026_proveedores_sync_tango.sql) — asegura los
    campos de teléfono/email y el índice único requerido por el upsert del actualizador unificado
    (**todavía falta correr en la base real**).
26. Correr [`sql/027_cotizaciones_precio_alternativo.sql`](sql/027_cotizaciones_precio_alternativo.sql) —
    agrega `alternativo`/`nota_alternativo` a `compras_cotizaciones_precios` para marcar una cotización
    en otra medida/spec sin excluirla de la comparación (ver sección 9.2) (**todavía falta correr en la
    base real**).
27. Correr [`sql/028_cotizaciones_confirmado_en.sql`](sql/028_cotizaciones_confirmado_en.sql) — agrega
    `confirmado_en` a `compras_cotizaciones_items` (con backfill aproximado para lo ya confirmado) y
    alimenta el módulo Consolidado de Compras (ver sección 14) (**todavía falta correr en la base
    real** — hasta que se corra, el módulo Consolidado no va a mostrar ninguna compra confirmada).
28. Correr [`sql/029_notas_pedido_cerrada.sql`](sql/029_notas_pedido_cerrada.sql) — agrega el estado
    `CERRADA` (+ `motivo_cierre`/`cerrada_en`) a `compras_notas_pedido` para poder cerrar una NP sin
    vincularla a una OC (ver sección 8.2) (**todavía falta correr en la base real** — hasta que se
    corra, el botón "🔒 Cerrar" va a fallar con un error de constraint).
29. Correr [`sql/030_dolar_historico.sql`](sql/030_dolar_historico.sql) — crea
    `compras_dolar_historico` para el nuevo módulo Parametrización → Dólar histórico (ver sección 12.5)
    (**todavía falta correr en la base real** — hasta que se corra, "Cargar/actualizar histórico
    completo" va a fallar porque la tabla no existe).
30. Correr [`sql/031_materot_presupuesto.sql`](sql/031_materot_presupuesto.sql) — crea
    `compras_materot_presupuesto_precios` para el presupuesto en precio por artículo de Materiales OT
    (ver sección 13.13) (**todavía falta correr en la base real** — hasta que se corra, cargar un precio
    en la columna "Precio presup. (U$S/kg)" de la pestaña Detalle va a fallar porque la tabla no existe).
31. Correr [`sql/032_notas_pedido_nota_aclaratoria.sql`](sql/032_notas_pedido_nota_aclaratoria.sql) —
    agrega `nota_aclaratoria` a `compras_notas_pedido` para la leyenda que se imprime en el PDF (ver
    sección 8.3) (**todavía falta correr en la base real** — hasta que se corra, el botón "📝 Nota" y el
    campo del modal de alta van a fallar porque la columna no existe).
32. Correr [`sql/033_ing_tercerizada.sql`](sql/033_ing_tercerizada.sql) — crea
    `compras_ing_terceriza_pedidos` para el nuevo módulo Ingeniería Tercerizada (ver sección 15)
    (**ya corrida** — confirmado con un error real, "Could not find the 'valor_hora' column... in the
    schema cache", solo posible si la tabla ya existía).
33. Correr [`sql/034_ing_terceriza_vinculo_valorhora.sql`](sql/034_ing_terceriza_vinculo_valorhora.sql) —
    agrega `nota_pedido_id` y `valor_hora` a `compras_ing_terceriza_pedidos` (ver sección 15.9)
    (**todavía falta correr en la base real** — hasta que se corra, "🔗 Vincular NP"/"📝 Generar NP" y el
    campo "Valor hora" van a fallar al guardar porque esas columnas no existen).
34. Correr [`sql/035_notas_pedido_cuit.sql`](sql/035_notas_pedido_cuit.sql) — agrega `cuit` a
    `compras_notas_pedido` (ver sección 8.3) (**todavía falta correr en la base real** — hasta que se
    corra, el campo "CUIT" del modal de alta va a fallar al guardar porque la columna no existe).
35. Correr [`sql/036_ing_terceriza_contratista_proveedor.sql`](sql/036_ing_terceriza_contratista_proveedor.sql) —
    agrega `contratista_proveedor_id` a `compras_ing_terceriza_pedidos` (ver sección 15.9)
    (**todavía falta correr en la base real** — hasta que se corra, guardar/editar un pedido va a fallar
    porque la columna no existe).
36. Correr [`sql/037_proveedores_evaluacion_oc.sql`](sql/037_proveedores_evaluacion_oc.sql) — crea
    `compras_proveedores_evaluaciones` para Evaluación de Proveedores (ver sección 16) (**ya corrida** —
    confirmado, ya hay evaluaciones reales cargadas desde el 18/12).
37. Correr [`sql/038_proveedores_evaluacion_historico.sql`](sql/038_proveedores_evaluacion_historico.sql) —
    crea `compras_proveedores_evaluacion_historico_totales` y `_detalle` para el historial real migrado
    del Excel, por año (ver sección 16.10) (**todavía falta correr en la base real** — hasta que se corra,
    Evaluación de Proveedores sigue funcionando igual que antes, solo que sin el historial migrado; en
    cuanto esté corrida, avisar para cargar las 1.506 filas de totales (por proveedor y año) + 137 de
    detalle ya preparadas).
38. Probar el circuito completo: pedir vehículo (solicitud.html) → aprobar y asignar (index.html) →
   registrar salida/retorno (porteria.html) → ver el movimiento reflejado en el dashboard.
39. Evaluar RLS (Row Level Security) en las tablas `compras_*` — hoy cualquiera con el link de
   `solicitud.html`/`porteria.html` puede leer/escribir todas las tablas, sin ningún login de por medio.
40. Ir completando los módulos `[TBD]` de la sección 3 a medida que los necesites, usando el módulo
   Flota (carpeta `js/modules/`) como plantilla.
