const usuarioActual = JSON.parse(sessionStorage.getItem("sesionTaller")).nombre;
let dataTallerCache = null;
let reqActivaSobrante = null;
let reqActivaRecepcion = null;
let omActivaProgramar = null;
let omActivaPiso = null;
let pasosOmActivaCache = [];
let reqsOmActivaCache = [];
let otsTemporalesLista = [];
let otControlActivaId = null;

function cambiarTabPlan(tab) {
    document.getElementById("secPlanMain").style.display = tab === "main" ? "block" : "none";
    document.getElementById("secPlanControl").style.display = tab === "control" ? "block" : "none";
    document.getElementById("secPlanGantt").style.display = tab === "gantt" ? "block" : "none";
    document.getElementById("secPlanOps").style.display = tab === "ops" ? "block" : "none";

    document.getElementById("btnTabPlanMain").classList.toggle("activo", tab === "main");
    document.getElementById("btnTabPlanControl").classList.toggle("activo", tab === "control");
    document.getElementById("btnTabPlanGantt").classList.toggle("activo", tab === "gantt");
    document.getElementById("btnTabPlanOps").classList.toggle("activo", tab === "ops");

    if (tab === "control") renderizarControlOtsPlaneacion();
    if (tab === "gantt") renderizarGanttExcel();
}

async function cargarPlaneacion(forzar = false) {
    try {
        dataTallerCache = await cargarTodoTaller(forzar);
        mostrarBannerEcoGlobal(dataTallerCache.ordenes, "Planeacion", usuarioActual, () => cargarPlaneacion(false));
        renderizarSobrantes();
        renderizarRecepcion();
        renderizarOrdenesPlaneacion();
        renderizarControlOtsPlaneacion();
        renderizarCatalogoOperadores();
    } catch (e) {
        alert("⚠️ Error cargando planeación: " + e.message);
    }
}

// =========================================================================
// CONTROL OPERATIVO DE PISO EJECUTADO POR PLANEACIÓN
// =========================================================================
function calcularSegundosActivosPlan(ot) {
    let base = Number(ot.Tiempo_Real_Seg || 0);
    if (ot.Estado_OT === "En Curso" && ot.Fecha_Inicio_Real) {
        const inicioMs = new Date(String(ot.Fecha_Inicio_Real).replace(" ", "T")).getTime();
        if (!isNaN(inicioMs)) base += Math.max(0, Math.floor((Date.now() - inicioMs) / 1000));
    }
    return base;
}

function formatearMinSegPlan(totalSeg) {
    const min = Math.floor(totalSeg / 60);
    const seg = totalSeg % 60;
    return `${String(min).padStart(2, "0")}:${String(seg).padStart(2, "0")}`;
}

function renderizarControlOtsPlaneacion() {
    const tbody = document.getElementById("tbodyControlOtsPlan");
    if (!tbody || !dataTallerCache) return;

    const filtro = document.getElementById("filtroTipoOtPlan").value;
    const todasOts = (dataTallerCache.ordenes_trabajo || []).filter(o => o.Estado_OT !== "Cancelada");

    let lista = todasOts.filter(ot => {
        const tipo = String(ot.Tipo_Operacion || "CNC").trim();
        if (filtro === "CONV_MAN") return tipo !== "CNC";
        if (filtro === "CNC") return tipo === "CNC";
        return true;
    });

    lista.sort((a, b) => {
        const tA = a.Estado_OT === "Terminada" ? 1 : 0;
        const tB = b.Estado_OT === "Terminada" ? 1 : 0;
        if (tA !== tB) return tA - tB;
        if (String(a.Folio_OM) === String(b.Folio_OM)) return Number(a.Numero_Paso || 1) - Number(b.Numero_Paso || 1);
        return 0;
    });

    if (lista.length === 0) {
        tbody.innerHTML = "<tr><td colspan='9'>✅ No hay Órdenes de Trabajo en este filtro.</td></tr>";
        return;
    }

    tbody.innerHTML = "";
    lista.forEach(ot => {
        const tipoOp = String(ot.Tipo_Operacion || "CNC");
        const est = String(ot.Estado_OT || "En Cola");
        const segAct = calcularSegundosActivosPlan(ot);
        const estMin = Number(ot.Tiempo_Est_Total_Min || 0);
        const atrasado = segAct > (estMin * 60) && est !== "Terminada";

        const numPaso = Number(ot.Numero_Paso || 1);
        const tipoEnt = String(ot.Tipo_Entrega_Plan || "Lote Completo");
        const bloqueoPrevio = (est !== "Terminada" && numPaso > 1 && numPaso !== 99 && !tipoEnt.includes("Parcial"))
            ? todasOts.find(x => String(x.Folio_OM).trim() === String(ot.Folio_OM).trim() && Number(x.Numero_Paso || 1) < numPaso && x.Estado_OT !== "Terminada")
            : null;

        let controles = "";
        if (est === "En Cola" || est === "Pausada") {
            if (bloqueoPrevio) {
                controles = `<span class="badge bg-rev">🔒 Esperando Paso ${bloqueoPrevio.Numero_Paso} (${bloqueoPrevio.Tipo_Operacion})</span>`;
            } else {
                controles = `
                    <button type="button" class="btn btn-verde" onclick="iniciarOTDesdePlan('${ot.ID_OT}')">▶️ ${est === 'Pausada' ? 'Reanudar' : 'Iniciar'}</button>
                    <button type="button" class="btn btn-gris" onclick="abrirModalAsignarOpPlan('${ot.ID_OT}')">👷 Asignar</button>
                `;
            }
        } else if (est === "En Curso") {
            controles = `
                <button type="button" class="btn btn-naranja" onclick="abrirModalPausaPlan('${ot.ID_OT}')">⏸️ Pausar</button>
                <button type="button" class="btn btn-verde" onclick="abrirModalCerrarPlan('${ot.ID_OT}')">⏹️ Terminar</button>
            `;
        } else {
            const efic = segAct > 0 ? Math.round(((estMin * 60) / segAct) * 100) : 100;
            controles = `<span style="font-weight:bold; color:${efic >= 90 ? '#15803d' : '#b91c1c'};">Efic: ${efic}%</span>`;
        }

        tbody.innerHTML += `
            <tr style="${atrasado ? 'background:#fef2f2;' : ''}">
                <td><strong>${ot.ID_OT}</strong><br><small>${ot.Folio_OM}</small></td>
                <td><span class="badge ${tipoOp === 'CNC' ? 'bg-prod' : 'bg-rev'}">${tipoOp}</span></td>
                <td><strong>Paso ${ot.Numero_Paso}</strong>: ${ot.Pieza}</td>
                <td><strong>${ot.Maquina_Asignada}</strong><br><small>${ot.Operario_Asignado}</small></td>
                <td><strong>${ot.Cantidad_Lote} pzas</strong></td>
                <td><strong>${estMin} min</strong></td>
                <td>
                    <span class="reloj-vivo ${atrasado ? 'reloj-atrasado' : ''}" data-plan-reloj="1" data-base="${ot.Tiempo_Real_Seg || 0}" data-inicio="${est === 'En Curso' ? ot.Fecha_Inicio_Real : ''}" data-est="${estMin * 60}">
                        ${formatearMinSegPlan(segAct)}
                    </span>
                </td>
                <td><span class="badge ${est === 'En Curso' ? 'bg-prod' : (est === 'Terminada' ? 'bg-rack' : 'bg-rev')}">${est}</span></td>
                <td style="white-space:nowrap;">${controles}</td>
            </tr>
        `;
    });
}

setInterval(() => {
    document.querySelectorAll("[data-plan-reloj]").forEach(el => {
        const ini = el.getAttribute("data-inicio");
        if (!ini) return;
        const base = Number(el.getAttribute("data-base") || 0);
        const estSeg = Number(el.getAttribute("data-est") || 0);
        const ms = new Date(ini.replace(" ", "T")).getTime();
        if (isNaN(ms)) return;
        const tot = base + Math.max(0, Math.floor((Date.now() - ms) / 1000));
        el.textContent = formatearMinSegPlan(tot);
        if (tot > estSeg) el.classList.add("reloj-atrasado");
    });
}, 1000);

function abrirModalAsignarOpPlan(idOT) {
    otControlActivaId = idOT;
    const ot = dataTallerCache.ordenes_trabajo.find(x => x.ID_OT === idOT);
    document.getElementById("modalAsignarOpPlan").style.display = "flex";
    document.getElementById("selOperadorModalPlan").innerHTML = generarOpcionesOperadores(dataTallerCache, ot.Operario_Asignado, false);
    document.getElementById("txtMaquinaModalPlan").value = ot.Maquina_Asignada || "";
}

async function guardarAsignacionOperadorPlan() {
    const op = document.getElementById("selOperadorModalPlan").value;
    const maq = document.getElementById("txtMaquinaModalPlan").value.trim();
    if (!op || !maq) return alert("⚠️ Selecciona operador y máquina.");

    await fetch(API_URL, {
        method: "POST",
        body: JSON.stringify({
            accion: "actualizar_estado_ot",
            idOT: otControlActivaId,
            usuario: usuarioActual,
            operarioAsignado: op,
            maquinaAsignada: maq,
            eventoTexto: `Asignada por Planeación a ${op} en ${maq}`
        })
    });
    document.getElementById("modalAsignarOpPlan").style.display = "none";
    await cargarPlaneacion(false);
}

async function iniciarOTDesdePlan(idOT) {
    const ot = dataTallerCache.ordenes_trabajo.find(x => x.ID_OT === idOT);
    if (!ot.Operario_Asignado || ot.Operario_Asignado === "Por Asignar") {
        abrirModalAsignarOpPlan(idOT);
        return;
    }
    const ahoraIso = new Date().toISOString().slice(0, 19).replace("T", " ");
    const res = await fetch(API_URL, {
        method: "POST",
        body: JSON.stringify({
            accion: "actualizar_estado_ot",
            idOT: idOT,
            usuario: usuarioActual,
            operarioAsignado: ot.Operario_Asignado,
            nuevoEstadoOT: "En Curso",
            fechaInicioReal: ahoraIso,
            motivoPausa: "",
            eventoTexto: `Iniciada / Reanudada por Planeación (${ot.Operario_Asignado})`
        })
    });
    const data = await res.json();
    if (!data.exito) return alert("🚫 " + data.error);
    await cargarPlaneacion(false);
}

function abrirModalPausaPlan(idOT) {
    otControlActivaId = idOT;
    document.getElementById("modalPausaOTPlan").style.display = "flex";
}

async function confirmarPausaOTPlan() {
    const ot = dataTallerCache.ordenes_trabajo.find(x => x.ID_OT === otControlActivaId);
    const motivo = document.getElementById("selMotivoPausaPlan").value;
    const segAcum = calcularSegundosActivosPlan(ot);

    await fetch(API_URL, {
        method: "POST",
        body: JSON.stringify({
            accion: "actualizar_estado_ot",
            idOT: ot.ID_OT,
            usuario: usuarioActual,
            nuevoEstadoOT: "Pausada",
            tiempoRealSeg: segAcum,
            motivoPausa: motivo,
            eventoTexto: `Pausada por Planeación: ${motivo}`
        })
    });
    document.getElementById("modalPausaOTPlan").style.display = "none";
    await cargarPlaneacion(false);
}

function abrirModalCerrarPlan(idOT) {
    otControlActivaId = idOT;
    const ot = dataTallerCache.ordenes_trabajo.find(x => x.ID_OT === idOT);
    document.getElementById("modalCerrarOTPlan").style.display = "flex";
    document.getElementById("tituloCerrarOTPlan").textContent = `⏹️ Terminar ${ot.ID_OT} — ${ot.Pieza}`;
    document.getElementById("otBuenasPlan").value = ot.Cantidad_Lote;
    document.getElementById("otScrapPlan").value = 0;
}

async function confirmarCierreOTPlan() {
    const ot = dataTallerCache.ordenes_trabajo.find(x => x.ID_OT === otControlActivaId);
    const buenas = Number(document.getElementById("otBuenasPlan").value || 0);
    const scrap = Number(document.getElementById("otScrapPlan").value || 0);
    const segFinales = calcularSegundosActivosPlan(ot);
    const ahoraIso = new Date().toISOString().slice(0, 19).replace("T", " ");

    await fetch(API_URL, {
        method: "POST",
        body: JSON.stringify({
            accion: "actualizar_estado_ot",
            idOT: ot.ID_OT,
            usuario: usuarioActual,
            nuevoEstadoOT: "Terminada",
            piezasTerminadas: buenas,
            piezasScrap: scrap,
            tiempoRealSeg: segFinales,
            fechaFinReal: ahoraIso,
            enviarACalidad: true,
            piezasAInspeccionar: buenas,
            eventoTexto: `Cerrada por Planeación: ${buenas} buenas, ${scrap} scrap en ${Math.round(segFinales / 60)} min`
        })
    });
    document.getElementById("modalCerrarOTPlan").style.display = "none";
    await cargarPlaneacion(false);
}

function abrirModalNuevaActaPlan() {
    document.getElementById("modalActaPlan").style.display = "flex";
    document.getElementById("formActaPlan").reset();
    document.getElementById("actaOperarioPlan").innerHTML = generarOpcionesOperadores(dataTallerCache, "", false);
}

document.getElementById("formActaPlan").addEventListener("submit", async function (e) {
    e.preventDefault();
    const res = await fetch(API_URL, {
        method: "POST",
        body: JSON.stringify({
            accion: "registrar_incidencia_personal",
            operario: document.getElementById("actaOperarioPlan").value.trim(),
            folioOM: document.getElementById("actaOMPlan").value.trim(),
            idOT: document.getElementById("actaOTPlan").value.trim(),
            tipoFalta: document.getElementById("actaTipoPlan").value,
            minutosPerdidos: document.getElementById("actaMinutosPlan").value,
            piezasDanadas: document.getElementById("actaPiezasPlan").value,
            materialAfectado: document.getElementById("actaMaterialPlan").value.trim(),
            descripcion: document.getElementById("actaDescPlan").value.trim(),
            supervisor: usuarioActual
        })
    });
    const data = await res.json();
    if (data.exito) {
        alert(`✅ Acta ${data.idActa} registrada correctamente.`);
        document.getElementById("modalActaPlan").style.display = "none";
        await cargarPlaneacion(false);
    }
});

// =========================================================================
// CATÁLOGO DE OPERADORES
// =========================================================================
function renderizarCatalogoOperadores() {
    const tbody = document.getElementById("tbodyCatalogoOperadores");
    const ops = dataTallerCache.operadores || [];
    tbody.innerHTML = ops.length ? "" : "<tr><td colspan='6'>Sin operadores registrados.</td></tr>";
    ops.forEach(o => {
        const activo = String(o.Activo || "Sí") === "Sí";
        tbody.innerHTML += `
            <tr>
                <td><strong>${o.ID_Operador}</strong></td>
                <td><strong>${o.Nombre}</strong></td>
                <td>${o.Especialidad || "-"}</td>
                <td>${o.Maquina_Principal || "-"}</td>
                <td><span class="badge ${activo ? 'bg-rack' : 'bg-rev'}">${activo ? 'Sí' : 'Inactivo'}</span></td>
                <td><button type="button" class="btn btn-gris" onclick="toggleOperador('${o.ID_Operador}')">${activo ? 'Desactivar' : 'Activar'}</button></td>
            </tr>
        `;
    });
}

document.getElementById("formNuevoOperador").addEventListener("submit", async function (e) {
    e.preventDefault();
    await fetch(API_URL, {
        method: "POST",
        body: JSON.stringify({
            accion: "agregar_operador",
            nombre: document.getElementById("opNuevoNombre").value.trim(),
            especialidad: document.getElementById("opNuevaEsp").value,
            maquina: document.getElementById("opNuevaMaq").value.trim()
        })
    });
    document.getElementById("formNuevoOperador").reset();
    await cargarPlaneacion(false);
});

async function toggleOperador(idOp) {
    await fetch(API_URL, { method: "POST", body: JSON.stringify({ accion: "toggle_operador", idOperador: idOp }) });
    await cargarPlaneacion(false);
}

// =========================================================================
// SOBRANTES Y RECEPCIÓN A RACK
// =========================================================================
function renderizarSobrantes() {
    const tbody = document.getElementById("tablaSobrantes");
    const pendientes = dataTallerCache.requisiciones.filter(r => r.Estado_Material === "Por Revisar Sobrante (Planeación)");
    if (pendientes.length === 0) {
        tbody.innerHTML = "<tr><td colspan='7'>✅ No hay requisiciones pendientes de revisión de sobrante.</td></tr>";
        return;
    }
    tbody.innerHTML = "";
    pendientes.forEach(r => {
        tbody.innerHTML += `
            <tr>
                <td><strong>${r.ID_Req}</strong></td>
                <td>${r.Folio_OM}</td>
                <td><strong>${r.Material}</strong></td>
                <td>${r.Medidas_Bruto}</td>
                <td><strong>${r.Cantidad}</strong></td>
                <td style="font-size:12px;">${r.Comentarios || "-"}</td>
                <td style="white-space:nowrap;">
                    <button class="btn btn-verde" onclick='abrirModalSobrante(${JSON.stringify(r)})'>♻️ Usar Sobrante</button>
                    <button class="btn" onclick="mandarTodoACompras('${r.ID_Req}')">🛒 Comprar Todo</button>
                </td>
            </tr>
        `;
    });
}

function abrirModalSobrante(req) {
    reqActivaSobrante = req;
    document.getElementById("modalSobrante").style.display = "flex";
    document.getElementById("tituloSobrante").textContent = `♻️ Asignar Sobrante: ${req.ID_Req} (${req.Material} - Pedido: ${req.Cantidad})`;
    document.getElementById("sobCantidad").max = req.Cantidad;
    document.getElementById("sobCantidad").value = req.Cantidad;
    document.getElementById("sobRack").value = "";
}

document.getElementById("formSobrante").addEventListener("submit", async function (e) {
    e.preventDefault();
    const res = await fetch(API_URL, {
        method: "POST",
        body: JSON.stringify({
            accion: "decidir_sobrante_planeacion",
            idReq: reqActivaSobrante.ID_Req,
            usarSobrante: true,
            cantidadSobrante: document.getElementById("sobCantidad").value,
            ubicacionRack: document.getElementById("sobRack").value.trim(),
            usuario: usuarioActual
        })
    });
    const data = await res.json();
    if (data.exito) {
        let msg = `✅ Etiqueta generada: ${data.folioEtiqueta}. Material reservado.`;
        if (data.restoACompras > 0) msg += `\n🛒 Se generó requisición automática a Compras por las ${data.restoACompras} piezas faltantes.`;
        alert(msg);
        document.getElementById("modalSobrante").style.display = "none";
        await cargarPlaneacion(false);
    }
});

async function mandarTodoACompras(idReq) {
    if (!confirm(`¿Autorizas la compra total de ${idReq}?`)) return;
    await fetch(API_URL, {
        method: "POST",
        body: JSON.stringify({ accion: "decidir_sobrante_planeacion", idReq: idReq, usarSobrante: false, usuario: usuarioActual })
    });
    await cargarPlaneacion(false);
}

function renderizarRecepcion() {
    const tbody = document.getElementById("tablaRecepcion");
    const estadosVisibles = [
        "Espera Material Cliente",
        "Autorizado Compras",
        "En Cotización / Compra",
        "Ordenado a Proveedor",
        "Recibido Parcial en Rack",
        "En Rack Producción",
        "En Proceso en Máquina"
    ];
    const lista = dataTallerCache.requisiciones.filter(r => estadosVisibles.includes(r.Estado_Material));

    if (lista.length === 0) {
        tbody.innerHTML = "<tr><td colspan='8'>✅ No hay materiales activos en tránsito o rack.</td></tr>";
        return;
    }

    tbody.innerHTML = "";
    lista.reverse().forEach(r => {
        const recibido = Number(r.Cantidad_Recibida || 0);
        const total = Number(r.Cantidad);
        const faltante = total - recibido;
        const est = String(r.Estado_Material || "");

        const puedeIngresarRack = (est === "Ordenado a Proveedor" || est === "Recibido Parcial en Rack" || est === "Espera Material Cliente");
        const puedeRecuperarACompras = (est === "Autorizado Compras" || est === "En Cotización / Compra");
        const esSobranteRevertible = (est === "En Rack Producción" && String(r.Origen_Material || "").includes("Sobrante"));

        let botonesAccion = "";
        if (puedeIngresarRack && faltante > 0) {
            botonesAccion += `<button class="btn btn-verde" onclick='abrirModalRecepcion(${JSON.stringify(r)}, ${faltante})'>📥 Ingresar a Rack</button> `;
        }
        if (puedeRecuperarACompras) {
            botonesAccion += `<button class="btn btn-naranja" onclick="recuperarCompraASobrante('${r.ID_Req}')">♻️ Recuperar (Hay Sobrante)</button> `;
        }
        if (esSobranteRevertible) {
            botonesAccion += `<button class="btn btn-rojo" onclick="revertirSobranteACompras('${r.ID_Req}')">↩️ No había sobrante -> Compras</button> `;
        }
        if (r.Folio_Etiqueta) {
            botonesAccion += `<button class="btn btn-oscuro" onclick='imprimirEtiquetaRack(${JSON.stringify(r)})'>🏷️ Etiqueta</button> `;
        }
        if (!botonesAccion) {
            botonesAccion = `<span style="color:#64748b; font-size:12px;">⏳ Esperando orden a proveedor</span>`;
        }

        tbody.innerHTML += `
            <tr>
                <td><strong>${r.ID_Req}</strong></td>
                <td>${r.Folio_OM}</td>
                <td><span class="badge ${r.Origen_Material === 'Material Cliente' ? 'bg-rack' : 'bg-rev'}">${r.Origen_Material || 'Compra'}</span></td>
                <td><strong>${r.Material}</strong><br><small>${r.Medidas_Bruto}</small></td>
                <td><strong>${recibido} de ${total}</strong></td>
                <td><span class="badge ${est.includes('Rack') || est.includes('Máquina') ? 'bg-rack' : (est.includes('Ordenado') ? 'bg-prod' : 'bg-rev')}">${est}</span></td>
                <td style="font-size:12px;">${r.Ubicacion_Rack || "-"}</td>
                <td style="white-space:nowrap;">${botonesAccion}</td>
            </tr>
        `;
    });
}

function imprimirEtiquetaRack(req) {
    const etiq = String(req.Folio_Etiqueta || "SIN-ETIQUETA").split(",")[0].trim();
    const win = window.open("", "_blank", "width=550,height=420");
    win.document.write(`
        <!DOCTYPE html>
        <html lang="es">
        <head>
            <meta charset="UTF-8">
            <title>Etiqueta Rack - ${etiq}</title>
            <script src="https://cdn.jsdelivr.net/npm/jsbarcode@3.11.6/dist/JsBarcode.all.min.js"><\/script>
            <style>
                body { font-family: Arial, sans-serif; padding: 20px; text-align: center; }
                .etiqueta { border: 3px solid #000; border-radius: 10px; padding: 16px; max-width: 400px; margin: auto; }
                h2 { margin: 0 0 4px 0; font-size: 20px; }
                .meta { font-size: 13px; text-align: left; margin-top: 10px; border-top: 1px dashed #333; padding-top: 8px; line-height: 1.5; }
                @media print { .no-print { display: none; } }
            </style>
        </head>
        <body>
            <div class="no-print" style="margin-bottom:14px;">
                <button onclick="window.print()" style="padding:8px 18px; background:#0f172a; color:white; border:none; border-radius:6px; font-weight:bold; cursor:pointer;">🖨️ Imprimir Etiqueta</button>
            </div>
            <div class="etiqueta">
                <h2>IDENTIFICACIÓN DE MATERIAL</h2>
                <svg id="barcodeMat"></svg>
                <div class="meta">
                    <strong>Orden (OM):</strong> ${req.Folio_OM} &nbsp;|&nbsp; <strong>Req:</strong> ${req.ID_Req}<br>
                    <strong>Material:</strong> ${req.Material}<br>
                    <strong>Medidas:</strong> ${req.Medidas_Bruto}<br>
                    <strong>Cantidad:</strong> ${req.Cantidad_Recibida || req.Cantidad} pzas<br>
                    <strong>Ubicación:</strong> ${req.Ubicacion_Rack || "Rack General"}
                </div>
            </div>
            <script>JsBarcode("#barcodeMat", "${etiq}", { format: "CODE128", width: 2, height: 55, displayValue: true, fontSize: 16 });<\/script>
        </body>
        </html>
    `);
    win.document.close();
}

async function recuperarCompraASobrante(idReq) {
    if (!confirm(`♻️ ¿Recuperar ${idReq} a "Filtro de Sobrantes"?`)) return;
    const res = await fetch(API_URL, { method: "POST", body: JSON.stringify({ accion: "recuperar_compra_a_sobrante", idReq, usuario: usuarioActual }) });
    const data = await res.json();
    if (!data.exito) alert("❌ " + data.error);
    await cargarPlaneacion(false);
}

async function revertirSobranteACompras(idReq) {
    if (!confirm(`↩️ ¿Enviar ${idReq} a Compras?`)) return;
    await fetch(API_URL, { method: "POST", body: JSON.stringify({ accion: "revertir_sobrante_a_compras", idReq, usuario: usuarioActual }) });
    await cargarPlaneacion(false);
}

function abrirModalRecepcion(req, faltante) {
    reqActivaRecepcion = req;
    document.getElementById("modalRecepcion").style.display = "flex";
    document.getElementById("tituloRecepcion").textContent = `📥 Ingreso a Rack: ${req.ID_Req} — ${req.Material} (Faltan ${faltante} pzas)`;
    document.getElementById("recCantidad").max = faltante;
    document.getElementById("recCantidad").value = faltante;
    document.getElementById("recRack").value = "";
}

document.getElementById("formRecepcion").addEventListener("submit", async function (e) {
    e.preventDefault();
    const res = await fetch(API_URL, {
        method: "POST",
        body: JSON.stringify({
            accion: "ingreso_material_rack_planeacion",
            idReq: reqActivaRecepcion.ID_Req,
            cantidadRecibida: document.getElementById("recCantidad").value,
            ubicacionRack: document.getElementById("recRack").value.trim(),
            usuario: usuarioActual
        })
    });
    const data = await res.json();
    if (data.exito) {
        alert(`✅ Ingreso registrado con etiqueta: ${data.folioEtiqueta}`);
        document.getElementById("modalRecepcion").style.display = "none";
        await cargarPlaneacion(false);
    }
});

// =========================================================================
// ÓRDENES LISTAS Y CREACIÓN DE OTs CONTRA BANCO DE HORAS VENDIDAS
// =========================================================================
function renderizarOrdenesPlaneacion() {
    const tbody = document.getElementById("tablaOrdenesPlan");
    const activas = (dataTallerCache.ordenes || []).filter(o => {
        const est = String(o.Estado_General || "");
        if (est.includes("CANCELADA") || est.includes("Entregado a Cliente")) return false;
        return est.includes("Planeación") || est.includes("Producción") || est.includes("Calidad") || est.includes("Almacén") || est.includes("Entrega Parcial");
    });

    if (activas.length === 0) {
        tbody.innerHTML = "<tr><td colspan='7'>No hay órdenes aprobadas por Ingeniería listas para planeación.</td></tr>";
        return;
    }

    tbody.innerHTML = "";
    activas.reverse().forEach(o => {
        const reqsOm = dataTallerCache.requisiciones.filter(r => r.Folio_OM === o.Folio_OM);
        const resumenMat = reqsOm.map(r => `${r.ID_Req}: ${r.Cantidad_Recibida || 0}/${r.Cantidad} (${r.Estado_Material})`).join("<br>") || "Sin reqs";

        const tck = (dataTallerCache.tickets_cad || []).find(t => String(t.Folio_OM).trim() === String(o.Folio_OM).trim());
        const ingAprobada = !tck || String(tck.Estado_CAD || tck.Estado || "").includes("Aprobado");
        const matCompleto = reqsOm.every(r => ["En Rack Producción", "En Proceso en Máquina"].includes(String(r.Estado_Material || "").trim()));
        const todoListoParaLiberar = ingAprobada && matCompleto;

        const otsOm = (dataTallerCache.ordenes_trabajo || []).filter(x => String(x.Folio_OM).trim() === String(o.Folio_OM).trim() && x.Estado_OT !== "Cancelada");

        const hCnc = Number(o.Horas_CNC_Cotizadas || 0);
        const hConv = Number(o.Horas_Conv_Cotizadas || 0);
        const hMan = Number(o.Horas_Manual_Cotizadas || 0);

        let botonesHtml = "";
        if (todoListoParaLiberar) {
            botonesHtml += `<button class="btn btn-verde" onclick='abrirModalProgramar(${JSON.stringify(o)})'>🚀 ${otsOm.length > 0 ? 'Agregar / Ver OTs' : 'Crear OTs y Liberar'}</button> `;
            if (otsOm.length > 0) {
                botonesHtml += `<button class="btn btn-oscuro" onclick='imprimirHojaViajeraDirecta(${JSON.stringify(o)})'>🖨️ Hoja Viajera</button> `;
            }
        } else {
            botonesHtml += `<span class="badge bg-rev">🔒 Esperando Material 100% en Rack</span> `;
        }
        botonesHtml += `<button class="btn" onclick='abrirEjecucionPiso(${JSON.stringify(o)})'>📐 Planos / Soporte / Scrap</button>`;

        tbody.innerHTML += `
            <tr>
                <td><strong>${o.Folio_OM}</strong></td>
                <td><strong>${o.Cliente}</strong><br><small>${o.Proyecto_Descripcion}</small></td>
                <td><strong>${o.Cantidad_Piezas}</strong></td>
                <td style="font-size:11.5px;">CNC: <strong>${hCnc}h</strong> | Conv: <strong>${hConv}h</strong><br>Manual: <strong>${hMan}h</strong></td>
                <td style="font-size:11.5px;">${resumenMat}</td>
                <td><span class="badge bg-prod">${o.Estado_General}</span></td>
                <td style="white-space:nowrap;">${botonesHtml}</td>
            </tr>
        `;
    });
}

function calcularSaldoBancoHoras(om) {
    const otsExistentes = (dataTallerCache.ordenes_trabajo || []).filter(x => String(x.Folio_OM).trim() === String(om.Folio_OM).trim() && x.Estado_OT !== "Cancelada");
    const usadas = { CNC: 0, Convencional: 0, Manual: 0 };

    otsExistentes.forEach(x => {
        const t = String(x.Tipo_Operacion || "CNC");
        const h = Number(x.Tiempo_Est_Total_Min || 0) / 60;
        if (t === "Convencional") usadas.Convencional += h;
        else if (t === "Manual") usadas.Manual += h;
        else usadas.CNC += h;
    });

    otsTemporalesLista.forEach(x => {
        const t = String(x.tipoOperacion || "CNC");
        const h = Number(x.horasAsignadas || 0);
        if (t === "Convencional") usadas.Convencional += h;
        else if (t === "Manual") usadas.Manual += h;
        else usadas.CNC += h;
    });

    return {
        cotCnc: Number(om.Horas_CNC_Cotizadas || 0),
        cotConv: Number(om.Horas_Conv_Cotizadas || 0),
        cotMan: Number(om.Horas_Manual_Cotizadas || 0),
        usoCnc: usadas.CNC,
        usoConv: usadas.Convencional,
        usoMan: usadas.Manual
    };
}

function abrirModalProgramar(om) {
    omActivaProgramar = om;
    otsTemporalesLista = [];
    document.getElementById("modalProgramar").style.display = "flex";
    document.getElementById("tituloProgramar").textContent = `🚀 Planificar Órdenes de Trabajo: ${om.Folio_OM} — ${om.Cliente}`;
    document.getElementById("newOtCant").value = om.Cantidad_Piezas || 1;
    document.getElementById("newOtDesc").value = om.Proyecto_Descripcion || "";
    document.getElementById("newOtOperador").innerHTML = generarOpcionesOperadores(dataTallerCache, "", true);

    const otsPrevias = (dataTallerCache.ordenes_trabajo || []).filter(x => String(x.Folio_OM).trim() === String(om.Folio_OM).trim() && x.Estado_OT !== "Cancelada");
    document.getElementById("newOtPaso").value = otsPrevias.length + 1;

    renderizarOtsTemporalesYBanco();
}

function agregarOtAListaTemporal() {
    const desc = document.getElementById("newOtDesc").value.trim();
    const maq = document.getElementById("newOtMaquina").value.trim();
    const horas = Number(document.getElementById("newOtHoras").value || 0);
    if (!desc || !maq || horas <= 0) return alert("⚠️ Completa descripción, máquina y horas asignadas.");

    otsTemporalesLista.push({
        numeroPaso: Number(document.getElementById("newOtPaso").value || 1),
        tipoOperacion: document.getElementById("newOtTipo").value,
        descripcionTrabajo: desc,
        horasAsignadas: horas,
        cantidadLote: Number(document.getElementById("newOtCant").value || 1),
        maquina: maq,
        operario: document.getElementById("newOtOperador").value || "Por Asignar"
    });

    document.getElementById("newOtPaso").value = Number(document.getElementById("newOtPaso").value) + 1;
    renderizarOtsTemporalesYBanco();
}

function quitarOtTemporal(idx) {
    otsTemporalesLista.splice(idx, 1);
    renderizarOtsTemporalesYBanco();
}

function renderizarOtsTemporalesYBanco() {
    const s = calcularSaldoBancoHoras(omActivaProgramar);
    const dispCnc = (s.cotCnc - s.usoCnc).toFixed(2);
    const dispConv = (s.cotConv - s.usoConv).toFixed(2);
    const dispMan = (s.cotMan - s.usoMan).toFixed(2);

    document.getElementById("boxBancoHoras").innerHTML = `
        <div class="banco-item">
            <div style="font-size:11px; color:#64748b; font-weight:bold;">BANCO HORAS CNC</div>
            <div style="font-size:18px; font-weight:800; color:${dispCnc < 0 ? '#dc2626' : '#16a34a'};">${dispCnc}h disp.</div>
            <div style="font-size:11px;">Usadas: ${s.usoCnc.toFixed(2)}h / Cotizadas: ${s.cotCnc}h</div>
        </div>
        <div class="banco-item">
            <div style="font-size:11px; color:#64748b; font-weight:bold;">BANCO CONVENCIONAL</div>
            <div style="font-size:18px; font-weight:800; color:${dispConv < 0 ? '#dc2626' : '#16a34a'};">${dispConv}h disp.</div>
            <div style="font-size:11px;">Usadas: ${s.usoConv.toFixed(2)}h / Cotizadas: ${s.cotConv}h</div>
        </div>
        <div class="banco-item">
            <div style="font-size:11px; color:#64748b; font-weight:bold;">BANCO MANUAL / BANCO</div>
            <div style="font-size:18px; font-weight:800; color:${dispMan < 0 ? '#dc2626' : '#16a34a'};">${dispMan}h disp.</div>
            <div style="font-size:11px;">Usadas: ${s.usoMan.toFixed(2)}h / Cotizadas: ${s.cotMan}h</div>
        </div>
    `;

    const tbody = document.getElementById("tbodyOtsTemporales");
    tbody.innerHTML = otsTemporalesLista.length
        ? otsTemporalesLista.map((x, idx) => `
            <tr>
                <td>Paso ${x.numeroPaso}</td>
                <td><strong>${x.tipoOperacion}</strong></td>
                <td>${x.descripcionTrabajo}</td>
                <td><strong>${x.horasAsignadas} hrs</strong></td>
                <td>${x.cantidadLote}</td>
                <td>${x.maquina}</td>
                <td>${x.operario}</td>
                <td><button type="button" class="btn btn-rojo" style="padding:3px 8px;" onclick="quitarOtTemporal(${idx})">✖</button></td>
            </tr>
        `).join("")
        : "<tr><td colspan='8'>Agrega arriba las Órdenes de Trabajo que deseas generar.</td></tr>";

    const boxSob = document.getElementById("boxAlertaSobregiro");
    const btnGuardar = document.getElementById("btnGuardarProg");
    let excesoMsg = "";
    if (s.usoCnc > s.cotCnc) excesoMsg += `CNC excedido por ${(s.usoCnc - s.cotCnc).toFixed(2)} hrs. `;
    if (s.usoConv > s.cotConv) excesoMsg += `Convencional excedido por ${(s.usoConv - s.cotConv).toFixed(2)} hrs. `;
    if (s.usoMan > s.cotMan) excesoMsg += `Manual excedido por ${(s.usoMan - s.cotMan).toFixed(2)} hrs. `;

    if (excesoMsg) {
        boxSob.style.display = "block";
        document.getElementById("txtDetalleSobregiro").textContent = `${excesoMsg}Para poder liberar estas OTs necesitas pedir autorización de horas extra a Ventas indicando el motivo.`;
        btnGuardar.disabled = true;
    } else {
        boxSob.style.display = "none";
        btnGuardar.disabled = false;
    }
}

async function solicitarAmpliacionHorasVentas() {
    const motivo = document.getElementById("txtMotivoHorasExtra").value.trim();
    if (!motivo) return alert("⚠️ Escribe el motivo por el cual necesitas más horas de las cotizadas.");

    const s = calcularSaldoBancoHoras(omActivaProgramar);
    let tipo = "CNC";
    let extra = Math.max(0, s.usoCnc - s.cotCnc);
    if (s.usoConv - s.cotConv > extra) { tipo = "Convencional"; extra = s.usoConv - s.cotConv; }
    if (s.usoMan - s.cotMan > extra) { tipo = "Manual"; extra = s.usoMan - s.cotMan; }

    await fetch(API_URL, {
        method: "POST",
        body: JSON.stringify({
            accion: "solicitar_ampliacion_horas_ventas",
            folioOM: omActivaProgramar.Folio_OM,
            tipoOperacion: tipo,
            horasExtra: Number(extra.toFixed(2)),
            motivo: motivo,
            usuario: usuarioActual
        })
    });
    alert(`📨 Solicitud de +${extra.toFixed(2)}h (${tipo}) enviada a Ventas.`);
}

async function guardarProgramacion() {
    if (otsTemporalesLista.length === 0) return alert("⚠️ Agrega al menos una Orden de Trabajo a la lista.");

    await fetch(API_URL, {
        method: "POST",
        body: JSON.stringify({
            accion: "crear_ots_planificadas_planeacion",
            folioOM: omActivaProgramar.Folio_OM,
            tipoEntrega: document.getElementById("selPoliticaEntrega").value,
            prioridad: document.getElementById("selPrioridadLib").value,
            notas: document.getElementById("txtNotasPlan").value.trim(),
            ots: otsTemporalesLista,
            usuario: usuarioActual
        })
    });

    alert(`🚀 Órdenes de Trabajo creadas y liberadas.`);
    document.getElementById("modalProgramar").style.display = "none";
    await cargarPlaneacion(false);
}

function imprimirHojaViajeraDirecta(om) {
    const otsOm = (dataTallerCache.ordenes_trabajo || [])
        .filter(x => String(x.Folio_OM).trim() === String(om.Folio_OM).trim() && x.Estado_OT !== "Cancelada")
        .sort((a, b) => Number(a.Numero_Paso || 1) - Number(b.Numero_Paso || 1));

    const reqsOm = (dataTallerCache.requisiciones || []).filter(r => String(r.Folio_OM).trim() === String(om.Folio_OM).trim());

    const filasHtml = otsOm.map(ot => `
        <tr>
            <td style="text-align:center; width:210px;"><svg class="barcode-ot" data-code="${ot.ID_OT}"></svg></td>
            <td>
                <strong>Paso ${ot.Numero_Paso} (${ot.Tipo_Operacion}) — ${ot.Pieza}</strong><br>
                <small><strong>Máquina:</strong> ${ot.Maquina_Asignada} | <strong>Operador:</strong> ${ot.Operario_Asignado} | <strong>Lote:</strong> ${ot.Cantidad_Lote} pzas | <strong>Tiempo Plan:</strong> ${ot.Tiempo_Est_Total_Min} min</small>
            </td>
            <td style="width:140px; font-size:11px;">Buenas: ______<br><br>Scrap: _______<br><br>Firma: _______</td>
        </tr>
    `).join("");

    const matHtml = reqsOm.map(r => `${r.ID_Req}: ${r.Material} (${r.Medidas_Bruto}) — Etiqueta: <strong>${r.Folio_Etiqueta || "Pendiente"}</strong>`).join("<br>") || "Sin requisiciones";

    const win = window.open("", "_blank", "width=920,height=950");
    win.document.write(`
        <!DOCTYPE html>
        <html lang="es">
        <head>
            <meta charset="UTF-8">
            <title>Hoja Viajera - ${om.Folio_OM}</title>
            <script src="https://cdn.jsdelivr.net/npm/jsbarcode@3.11.6/dist/JsBarcode.all.min.js"><\/script>
            <style>
                body { font-family: Arial, sans-serif; padding: 28px; color: #111; }
                .header { border-bottom: 3px solid #000; padding-bottom: 10px; margin-bottom: 16px; display: flex; justify-content: space-between; align-items: center; }
                table { width: 100%; border-collapse: collapse; margin-top: 12px; }
                th, td { border: 1px solid #333; padding: 8px; text-align: left; font-size: 13px; vertical-align: middle; }
                th { background: #e2e8f0; }
                @media print { .no-print { display: none; } }
            </style>
        </head>
        <body>
            <div class="no-print" style="text-align:right; margin-bottom:14px;">
                <button onclick="window.print()" style="padding:10px 20px; background:#0f172a; color:white; border:none; border-radius:6px; font-weight:bold; cursor:pointer;">🖨️ Imprimir Hoja Viajera</button>
            </div>
            <div class="header">
                <div><h1 style="margin:0; font-size:20px;">HOJA VIAJERA DE PRODUCCIÓN</h1><div>Escanear código de barras en Piso al iniciar y al terminar cada operación</div></div>
                <div style="text-align:right;"><strong style="font-size:18px;">${om.Folio_OM}</strong><br>Entrega: <strong>${String(om.Fecha_Entrega).split("T")[0]}</strong></div>
            </div>
            <div style="border:1px solid #333; padding:10px; background:#f8fafc; font-size:13px;">
                <strong>Cliente:</strong> ${om.Cliente} | <strong>Proyecto:</strong> ${om.Proyecto_Descripcion} | <strong>Cantidad:</strong> ${om.Cantidad_Piezas} pzas<br>
                <strong>Materiales:</strong><br>${matHtml}
            </div>
            <table>
                <thead><tr><th style="text-align:center;">Código de Barras OT</th><th>Operación Planificada</th><th>Control Piso</th></tr></thead>
                <tbody>${filasHtml}</tbody>
            </table>
            <script>
                document.querySelectorAll(".barcode-ot").forEach(svg => {
                    JsBarcode(svg, svg.getAttribute("data-code"), { format: "CODE128", width: 1.8, height: 48, displayValue: true, fontSize: 14 });
                });
            <\/script>
        </body>
        </html>
    `);
    win.document.close();
}

// =========================================================================
// TABLERO GANTT HORA POR HORA
// =========================================================================
function renderizarGanttExcel() {
    const inpFecha = document.getElementById("ganttFechaBase");
    if (!inpFecha.value) inpFecha.value = new Date().toISOString().split("T")[0];

    const ots = (dataTallerCache.ordenes_trabajo || []).filter(x => x.Estado_OT !== "Cancelada");
    const tbodyRes = document.getElementById("tbodyResumenGantt");
    tbodyRes.innerHTML = ots.length ? "" : "<tr><td colspan='6'>Sin Órdenes de Trabajo formadas.</td></tr>";

    let minAcumInicio = 0;
    const tramos = ots.map(ot => {
        const planMin = Math.max(30, Number(ot.Tiempo_Est_Total_Min || 60));
        const realMin = Math.round(Number(ot.Tiempo_Real_Seg || 0) / 60);
        let estatus = "Planificado";
        if (ot.Estado_OT === "En Curso") estatus = "⚙️ En Curso";
        else if (ot.Estado_OT === "Terminada") {
            const diff = realMin - planMin;
            estatus = diff > 0 ? `Real (+${diff} min)` : (diff < 0 ? `Real (${diff} min)` : "Real (En tiempo)");
        }

        tbodyRes.innerHTML += `
            <tr>
                <td><strong>${ot.ID_OT}</strong> (${ot.Folio_OM})</td>
                <td>Paso ${ot.Numero_Paso}: ${ot.Pieza}</td>
                <td>${ot.Maquina_Asignada} / ${ot.Operario_Asignado}</td>
                <td><strong>${planMin} min</strong></td>
                <td>${realMin > 0 ? realMin + ' min' : '-'}</td>
                <td><strong>${estatus}</strong></td>
            </tr>
        `;

        const inicio = minAcumInicio;
        const fin = minAcumInicio + planMin;
        if (ot.Estado_OT !== "Terminada") minAcumInicio = fin;
        return { ot, inicio, fin };
    });

    const baseDate = new Date(inpFecha.value + "T00:00:00");
    const diasNombres = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
    const parseHoraMin = (hhmm) => {
        const [h, m] = String(hhmm || "07:30").split(":").map(Number);
        return h * 60 + m;
    };

    const entLV = parseHoraMin(document.getElementById("ganttEntradaLV").value);
    const salLV = parseHoraMin(document.getElementById("ganttSalidaLV").value);
    const lunLV = parseHoraMin(document.getElementById("ganttLunchLV").value);
    const sabAct = document.getElementById("ganttSabActivo").checked;
    const domAct = document.getElementById("ganttDomActivo").checked;

    const dias = [];
    for (let d = 0; d < 7; d++) {
        const dt = new Date(baseDate);
        dt.setDate(baseDate.getDate() + d);
        const dow = dt.getDay();
        let activo = (dow >= 1 && dow <= 5) || (dow === 6 && sabAct) || (dow === 0 && domAct);
        let ent = dow === 6 ? 480 : entLV;
        let sal = dow === 6 ? 780 : salLV;
        let lun = dow === 6 ? 600 : lunLV;
        dias.push({ label: `${diasNombres[dow]} ${dt.toISOString().split("T")[0]}`, activo, ent, sal, lun });
    }

    const slots = [];
    for (let m = 360; m < 1260; m += 30) slots.push(m);

    const mapaCeldas = {};
    let cursorEfectivo = 0;
    dias.forEach((dia, dIdx) => {
        slots.forEach(m => {
            if (!dia.activo || m < dia.ent || m >= dia.sal) {
                mapaCeldas[`${dIdx}_${m}`] = { tipo: "OFF" };
            } else if (m === dia.lun) {
                mapaCeldas[`${dIdx}_${m}`] = { tipo: "LUNCH" };
            } else {
                const encontrado = tramos.find(t => cursorEfectivo >= t.inicio && cursorEfectivo < t.fin && t.ot.Estado_OT !== "Terminada");
                mapaCeldas[`${dIdx}_${m}`] = encontrado ? { tipo: "OT", ot: encontrado.ot } : { tipo: "LIBRE" };
                cursorEfectivo += 30;
            }
        });
    });

    let htmlTabla = `<table class="gantt-table"><thead><tr><th>Horario</th>` +
        dias.map(d => `<th>${d.label}<br><small>${d.activo ? 'ACTIVO' : 'INACTIVO'}</small></th>`).join("") +
        `</tr></thead><tbody>`;

    slots.forEach(m => {
        const hh = String(Math.floor(m / 60)).padStart(2, "0");
        const mm = String(m % 60).padStart(2, "0");
        htmlTabla += `<tr><td><strong>${hh}:${mm}</strong></td>`;
        dias.forEach((dia, dIdx) => {
            const c = mapaCeldas[`${dIdx}_${m}`];
            if (c.tipo === "LUNCH") {
                htmlTabla += `<td class="celda-lunch">LUNCH</td>`;
            } else if (c.tipo === "OT") {
                const cls = c.ot.Estado_OT === "En Curso" ? "celda-ot-curso" : "celda-ot";
                htmlTabla += `<td class="${cls}">${c.ot.ID_OT} — ${c.ot.Pieza}</td>`;
            } else {
                htmlTabla += `<td style="background:${c.tipo === 'OFF' ? '#f1f5f9' : '#ffffff'};"></td>`;
            }
        });
        htmlTabla += `</tr>`;
    });

    htmlTabla += `</tbody></table>`;
    document.getElementById("contenedorMatrizGantt").innerHTML = htmlTabla;
}

// =========================================================================
// DETALLE DE PISO, PLANOS, SOPORTE URGENTE Y REPOSICIÓN SCRAP
// =========================================================================
async function abrirEjecucionPiso(om) {
    omActivaPiso = om;
    const tck = (dataTallerCache.tickets_cad || []).find(t => String(t.Folio_OM).trim() === String(om.Folio_OM).trim());
    const folioDis = tck && tck.Folio_Diseno ? String(tck.Folio_Diseno).trim() : "";

    document.getElementById("modalEjecucionPiso").style.display = "flex";
    document.getElementById("boxSoporteUrgente").style.display = "none";
    document.getElementById("tituloOmPiso").textContent = `${om.Folio_OM} — ${om.Cliente} (${om.Proyecto_Descripcion})`;

    reqsOmActivaCache = dataTallerCache.requisiciones.filter(r => r.Folio_OM === om.Folio_OM);
    document.getElementById("tablaMatPiso").innerHTML = reqsOmActivaCache.length
        ? reqsOmActivaCache.map(m => `<tr><td><strong>${m.Folio_Etiqueta || "Pendiente"}</strong></td><td>${m.ID_Req}</td><td>${m.Material}</td><td>${m.Medidas_Bruto}</td><td>${m.Cantidad_Recibida || 0} de ${m.Cantidad}</td><td>${m.Ubicacion_Rack || "-"}</td></tr>`).join("")
        : "<tr><td colspan='6'>Sin material en rack.</td></tr>";

    pasosOmActivaCache = dataTallerCache.operaciones_cam.filter(p => p.Folio_OM === om.Folio_OM);
    document.getElementById("tablaCamPiso").innerHTML = pasosOmActivaCache.length
        ? pasosOmActivaCache.map(p => {
            const tipoOp = p.Tipo_Operacion || "CNC";
            return `<tr>
                <td><strong>[${tipoOp}]</strong> ${p.Pieza}</td>
                <td>Paso ${p.Numero_Paso}</td>
                <td>${p.Archivo_Hoja_Taller ? `<button type="button" class="btn" onclick="abrirVisorArchivo('${p.Archivo_Hoja_Taller}', 'Hoja_Paso_${p.Numero_Paso}')">👁️ Ver Hoja</button>` : '-'}</td>
                <td>${(tipoOp === 'CNC' && p.Archivo_Programa_NC) ? `<button type="button" class="btn btn-verde" onclick="abrirVisorArchivo('${p.Archivo_Programa_NC}', 'Programa_Paso_${p.Numero_Paso}.nc')">👁️ Ver NC</button>` : 'N/A'}</td>
                <td>${p.Tiempo_Estimado_Min} min</td>
                <td>${p.Comentarios || "-"}</td>
            </tr>`;
        }).join("")
        : "<tr><td colspan='6'>Sin ruta CAD/CAM.</td></tr>";

    const optsPasos = pasosOmActivaCache.length
        ? pasosOmActivaCache.map(p => `<option value="Paso ${p.Numero_Paso} - ${p.Pieza}">Paso ${p.Numero_Paso} - ${p.Pieza}</option>`).join("")
        : `<option value="Paso 1 - General">Paso 1 - General</option>`;
    document.getElementById("urgPasoAfectado").innerHTML = optsPasos;
    document.getElementById("scrapPasoSelect").innerHTML = optsPasos;
    document.getElementById("scrapMaterialSelect").innerHTML = reqsOmActivaCache.length
        ? reqsOmActivaCache.map(r => `<option value="${r.ID_Req}">${r.ID_Req}: ${r.Material}</option>`).join("")
        : `<option value="">-- Sin requisición --</option>`;

    const boxPlanos = document.getElementById("archivosPlanosPiso");
    boxPlanos.innerHTML = "⏳ Cargando archivos...";
    const resUnif = await fetch(API_URL, {
        method: "POST",
        body: JSON.stringify({ accion: "listar_archivos_paquete_completo", folioDiseno: folioDis, folioOM: om.Folio_OM })
    });
    const dataUnif = await resUnif.json();
    const todos = [...(dataUnif.archivosDiseno || []), ...(dataUnif.archivosOM || [])];
    boxPlanos.innerHTML = todos.length
        ? todos.map(a => `<button type="button" class="btn" style="margin:3px 5px 0 0;" onclick="abrirVisorArchivo('${a.id}', '${a.nombre}')">👁️ ${a.nombre} (${a.subcarpeta || a.carpeta})</button>`).join("")
        : "📐 Sin planos adjuntos.";
}

function abrirModalSoporteUrgente() {
    document.getElementById("boxSoporteUrgente").style.display = "block";
    document.getElementById("urgDetalle").value = "";
    document.getElementById("urgHuboScrap").checked = false;
}

async function enviarSolicitudUrgenteMaquina() {
    if (!omActivaPiso) return;
    const detalle = document.getElementById("urgDetalle").value.trim();
    if (!detalle) return alert("⚠️ Describe qué sucedió en la máquina.");

    const tck = (dataTallerCache.tickets_cad || []).find(t => String(t.Folio_OM).trim() === String(omActivaPiso.Folio_OM).trim());
    const folioDis = tck && tck.Folio_Diseno ? String(tck.Folio_Diseno).trim() : "";

    await fetch(API_URL, {
        method: "POST",
        body: JSON.stringify({
            accion: "solicitar_soporte_urgente_maquina",
            folioOM: omActivaPiso.Folio_OM,
            folioDiseno: folioDis,
            pasoInfo: document.getElementById("urgPasoAfectado").value,
            motivo: document.getElementById("urgMotivo").value,
            huboScrap: document.getElementById("urgHuboScrap").checked,
            detalle: detalle,
            solicitante: usuarioActual
        })
    });
    alert("🚨 Alerta enviada a CAD/CAM.");
    document.getElementById("boxSoporteUrgente").style.display = "none";
    await cargarPlaneacion(false);
}

async function solicitarReposicionScrapPiso() {
    if (!omActivaPiso) return;
    const scrapCant = Number(document.getElementById("txtScrapCantDirecto").value || 0);
    const idReqSel = document.getElementById("scrapMaterialSelect").value;
    const reqObj = reqsOmActivaCache.find(r => String(r.ID_Req).trim() === String(idReqSel).trim());
    const motivo = document.getElementById("scrapMotivoInput").value.trim();
    if (!reqObj || !motivo) return alert("⚠️ Selecciona material y escribe el motivo.");

    await fetch(API_URL, {
        method: "POST",
        body: JSON.stringify({
            accion: "solicitar_reposicion_scrap",
            folioOM: omActivaPiso.Folio_OM,
            pasoInfo: document.getElementById("scrapPasoSelect").value,
            material: reqObj.Material,
            medidas: reqObj.Medidas_Bruto,
            cantidadScrap: scrapCant,
            motivo: motivo,
            usuario: usuarioActual
        })
    });
    alert("✅ Requisición de reposición creada.");
    await cargarPlaneacion(false);
}

cargarPlaneacion(true);