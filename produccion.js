const usuarioActual = JSON.parse(sessionStorage.getItem("sesionTaller")).nombre;
let dataTallerProd = null;
let otSeleccionadaId = null;

function cambiarTabProd(tab) {
    document.getElementById("seccionCola").style.display = tab === "cola" ? "block" : "none";
    document.getElementById("seccionKpis").style.display = tab === "kpis" ? "block" : "none";

    document.getElementById("tabBtnCola").classList.toggle("activo", tab === "cola");
    document.getElementById("tabBtnKpis").classList.toggle("activo", tab === "kpis");
}

function obtenerEstadoCambioOM(folioOM) {
    if (!dataTallerProd || !Array.isArray(dataTallerProd.ordenes)) return "";
    const om = dataTallerProd.ordenes.find(o => String(o.Folio_OM || "").trim() === String(folioOM || "").trim());
    if (!om) return "";
    const est = String(om.Estado_General || "").trim();
    if (est.includes("EVALUANDO") || est.includes("DETENIDA") || est.includes("EDICIÓN ING") || est.includes("OBJECIÓN")) {
        return est;
    }
    return "";
}

// =========================================================================
// LISTENER GLOBAL DE ESCÁNER USB (NO REQUIERE ENFOCAR CURSOR)
// REGLA: SOLO INICIA (si está En Cola) O ABRE CIERRE (si está En Curso)
// =========================================================================
(function instalarLectorUsbGlobal() {
    let bufferScan = "";
    let ultimoKeyTime = 0;

    document.addEventListener("keydown", async function (e) {
        const tag = (e.target && e.target.tagName) ? e.target.tagName.toUpperCase() : "";
        if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;

        const ahora = Date.now();
        if (ahora - ultimoKeyTime > 120) {
            bufferScan = "";
        }
        ultimoKeyTime = ahora;

        if (e.key === "Enter") {
            const code = bufferScan.trim().toUpperCase();
            bufferScan = "";
            if (code.startsWith("OT-")) {
                e.preventDefault();
                await procesarLecturaPistolaOT(code);
            }
            return;
        }

        if (e.key.length === 1) {
            bufferScan += e.key;
        }
    });
})();

async function procesarLecturaPistolaOT(codigoLeido) {
    const fb = document.getElementById("feedbackScanner");
    if (!dataTallerProd) await cargarProduccionMES(false);

    const ot = (dataTallerProd.ordenes_trabajo || []).find(
        x => String(x.ID_OT || "").trim().toUpperCase() === codigoLeido
    );

    if (!ot) {
        fb.innerHTML = `<span style="color:#fca5a5; font-weight:bold;">❌ Código "${codigoLeido}" no encontrado en Órdenes de Trabajo.</span>`;
        return;
    }

    const bloqueoCambio = obtenerEstadoCambioOM(ot.Folio_OM);
    if (bloqueoCambio && ot.Estado_OT !== "En Curso") {
        fb.innerHTML = `<span style="color:#fca5a5; font-weight:bold;">🛑 ${ot.ID_OT} (${ot.Folio_OM}) detenida: ${bloqueoCambio}.</span>`;
        return;
    }

    if (ot.Estado_OT === "Terminada" || ot.Estado_OT === "Cancelada") {
        fb.innerHTML = `<span style="color:#fde047; font-weight:bold;">⚠️ ${ot.ID_OT} ya está ${ot.Estado_OT}.</span>`;
        return;
    }

    if (ot.Estado_OT === "Pausada") {
        fb.innerHTML = `<span style="color:#fbbf24; font-weight:bold;">⏸️ ${ot.ID_OT} está PAUSADA. La reanudación es manual con el botón ▶️ Reanudar.</span>`;
        return;
    }

    if (ot.Estado_OT === "En Curso") {
        fb.innerHTML = `<span style="color:#4ade80; font-weight:bold;">⏹️ Abriendo cierre de ${ot.ID_OT} (${ot.Pieza})...</span>`;
        abrirModalCerrar(ot.ID_OT);
        return;
    }

    // Estado === "En Cola" -> Arranca automáticamente
    fb.innerHTML = `<span style="color:#4ade80; font-weight:bold;">▶️ Arrancando ${ot.ID_OT} (${ot.Pieza})...</span>`;
    await iniciarOReanudarOT(ot.ID_OT, true);
}

async function cargarProduccionMES(forzar = false) {
    try {
        dataTallerProd = await cargarTodoTaller(forzar);
        mostrarBannerEcoGlobal(dataTallerProd.ordenes, "Produccion", usuarioActual, () => cargarProduccionMES(false));

        llenarFiltroOperarios();
        renderizarColaOT();
        renderizarKpisYActas();
    } catch (e) {
        alert("⚠️ Error cargando Producción MES: " + e.message);
    }
}

function llenarFiltroOperarios() {
    const ots = dataTallerProd.ordenes_trabajo || [];
    const opsCat = (dataTallerProd.operadores || []).filter(o => String(o.Activo || "Sí") === "Sí").map(o => o.Nombre);
    const opsOts = ots.map(o => String(o.Operario_Asignado || "").trim()).filter(x => x && x !== "Por Asignar");
    const operarios = [...new Set([...opsCat, ...opsOts])];

    const sel = document.getElementById("filtroOperarioCola");
    const valPrev = sel.value;
    sel.innerHTML = `<option value="">Todos los operadores (${ots.length} OTs)</option>` +
        operarios.map(op => `<option value="${op}">${op}</option>`).join("");
    sel.value = valPrev;
}

function pesoPrioridad(prio) {
    const p = String(prio || "").toUpperCase();
    if (p.includes("RECHAZO")) return 1;
    if (p.includes("URGENCIA")) return 2;
    return 3;
}

function calcularSegundosActivos(ot) {
    let base = Number(ot.Tiempo_Real_Seg || 0);
    if (ot.Estado_OT === "En Curso" && ot.Fecha_Inicio_Real) {
        const inicioMs = new Date(String(ot.Fecha_Inicio_Real).replace(" ", "T")).getTime();
        if (!isNaN(inicioMs)) {
            base += Math.max(0, Math.floor((Date.now() - inicioMs) / 1000));
        }
    }
    return base;
}

function formatearMinSeg(totalSeg) {
    const min = Math.floor(totalSeg / 60);
    const seg = totalSeg % 60;
    return `${String(min).padStart(2, "0")}:${String(seg).padStart(2, "0")}`;
}

function pasoAnteriorPendiente(ot, todasOts) {
    const numPaso = Number(ot.Numero_Paso || 1);
    const tipoEnt = String(ot.Tipo_Entrega_Plan || "Lote Completo");
    if (numPaso <= 1 || numPaso === 99 || tipoEnt.includes("Parcial")) return null;

    return todasOts.find(x =>
        String(x.Folio_OM).trim() === String(ot.Folio_OM).trim() &&
        Number(x.Numero_Paso || 1) < numPaso &&
        String(x.Estado_OT).trim() !== "Terminada" &&
        String(x.Estado_OT).trim() !== "Cancelada"
    ) || null;
}

function renderizarColaOT() {
    const tbody = document.getElementById("tablaColaOT");
    const filtroOp = document.getElementById("filtroOperarioCola").value;
    const todasOts = (dataTallerProd.ordenes_trabajo || []).filter(o => o.Estado_OT !== "Cancelada");
    let ots = [...todasOts];

    if (filtroOp) {
        ots = ots.filter(o => String(o.Operario_Asignado).trim() === filtroOp);
    }

    ots.sort((a, b) => {
        const termA = a.Estado_OT === "Terminada" ? 1 : 0;
        const termB = b.Estado_OT === "Terminada" ? 1 : 0;
        if (termA !== termB) return termA - termB;
        if (String(a.Folio_OM) === String(b.Folio_OM)) {
            return Number(a.Numero_Paso || 1) - Number(b.Numero_Paso || 1);
        }
        return pesoPrioridad(a.Prioridad) - pesoPrioridad(b.Prioridad);
    });

    if (ots.length === 0) {
        tbody.innerHTML = "<tr><td colspan='9'>✅ No hay Órdenes de Trabajo formadas aún.</td></tr>";
        return;
    }

    tbody.innerHTML = "";
    ots.forEach(ot => {
        const prio = String(ot.Prioridad || "NORMAL");
        let badgePrio = "prio-normal";
        if (prio.includes("RECHAZO")) badgePrio = "prio-rechazo";
        else if (prio.includes("URGENCIA")) badgePrio = "prio-urgencia";

        const est = String(ot.Estado_OT || "En Cola");
        let badgeEst = "est-cola";
        if (est === "En Curso") badgeEst = "est-curso";
        else if (est === "Pausada") badgeEst = "est-pausa";
        else if (est === "Terminada") badgeEst = "est-term";

        const segActivos = calcularSegundosActivos(ot);
        const estMin = Number(ot.Tiempo_Est_Total_Min || 0);
        const atrasado = segActivos > (estMin * 60) && est !== "Terminada";
        const atrasoMin = atrasado ? Math.floor((segActivos - estMin * 60) / 60) : 0;

        const tieneRescate = Boolean(ot.Archivo_Rescate_URL && String(ot.Archivo_Rescate_URL).trim() !== "");
        const tieneReporteRechazo = Boolean(ot.Reporte_Rechazo_JSON && String(ot.Reporte_Rechazo_JSON).trim() !== "");

        const bloqueoPrevio = est !== "Terminada" ? pasoAnteriorPendiente(ot, todasOts) : null;
        const bloqueoCambioOM = est !== "Terminada" ? obtenerEstadoCambioOM(ot.Folio_OM) : "";

        let controles = "";
        if (est === "En Cola" || est === "Pausada") {
            if (bloqueoCambioOM) {
                controles = `<span class="badge" style="background:#fee2e2; color:#991b1b; border:1px solid #fecaca;">🛑 ${bloqueoCambioOM}</span>`;
            } else if (bloqueoPrevio) {
                controles = `<span class="badge" style="background:#f1f5f9; color:#64748b; border:1px solid #cbd5e1;">🔒 Esperando Paso ${bloqueoPrevio.Numero_Paso} (${bloqueoPrevio.ID_OT})</span>`;
            } else {
                controles = `
                    <button class="btn btn-verde" onclick="iniciarOReanudarOT('${ot.ID_OT}')">▶️ ${est === 'Pausada' ? 'Reanudar (Manual)' : 'Iniciar'}</button>
                    <button class="btn btn-gris" onclick="abrirModalAsignarOp('${ot.ID_OT}')">👷 Operador</button>
                    <button class="btn btn-rojo" onclick="abrirModalUrgenteProd('${ot.ID_OT}')">🚨 Paro Máquina</button>
                `;
            }
        } else if (est === "En Curso") {
            controles = `
                <button class="btn btn-naranja" onclick="abrirModalPausa('${ot.ID_OT}')">⏸️ Pausar (Manual)</button>
                <button class="btn btn-verde" onclick="abrirModalCerrar('${ot.ID_OT}')">⏹️ Terminar</button>
                <button class="btn btn-rojo" onclick="abrirModalUrgenteProd('${ot.ID_OT}')">🚨 Paro Máquina</button>
            `;
            if (bloqueoCambioOM) {
                controles += `<div style="font-size:11px; color:#dc2626; font-weight:bold; margin-top:4px;">🛑 ${bloqueoCambioOM}</div>`;
            }
        } else {
            const efic = segActivos > 0 ? Math.round(((estMin * 60) / segActivos) * 100) : 100;
            controles = `
                <span style="font-weight:bold; color:${efic >= 90 ? '#15803d' : '#b91c1c'};">Eficiencia: ${efic}%</span>
                ${efic < 85 ? ` <button class="btn btn-rojo" onclick="levantarActaDesdeOT('${ot.ID_OT}')">🖨️ Acta</button>` : ''}
            `;
        }

        if (tieneRescate && est !== "Terminada") {
            controles += ` <button class="btn btn-naranja" onclick="abrirVisorArchivo('${ot.Archivo_Rescate_URL}', '${ot.Archivo_Rescate_Nombre || 'Rescate.nc'}')" title="${ot.Notas_Rescate || ''}">⚡ Ver NC Rescate</button>`;
        }
        if (tieneReporteRechazo) {
            controles += ` <button class="btn btn-rojo" onclick="verReporteRechazoOT('${ot.ID_OT}')">🔍 Ver Reporte Rechazo</button>`;
        }

        tbody.innerHTML += `
            <tr style="${(atrasado || bloqueoCambioOM) ? 'background:#fef2f2;' : ''}">
                <td><strong>${ot.ID_OT}</strong><br><small>${ot.Folio_OM}</small></td>
                <td><span class="badge ${badgePrio}">${prio}</span></td>
                <td><strong>Paso ${ot.Numero_Paso}</strong> (${ot.Tipo_Operacion})<br><small>${ot.Pieza}</small></td>
                <td><strong>${ot.Maquina_Asignada}</strong><br><small>${ot.Operario_Asignado}</small></td>
                <td><strong>${ot.Cantidad_Lote} pzas</strong><br><small>${ot.Tipo_Entrega_Plan || ''}</small></td>
                <td><strong>${estMin} min</strong></td>
                <td>
                    <span class="reloj-vivo ${atrasado ? 'reloj-atrasado' : ''}" data-ot-reloj="${ot.ID_OT}" data-base="${ot.Tiempo_Real_Seg || 0}" data-inicio="${ot.Estado_OT === 'En Curso' ? ot.Fecha_Inicio_Real : ''}" data-est="${estMin * 60}">
                        ${formatearMinSeg(segActivos)}
                    </span>
                    ${atrasado ? `<div style="color:#dc2626; font-size:11px; font-weight:bold;">⚠️ +${atrasoMin} min retraso</div>` : ''}
                </td>
                <td><span class="badge ${badgeEst}">${est}</span>${ot.Motivo_Pausa_Actual ? `<div style="font-size:11px; color:#b45309; font-weight:600;">${ot.Motivo_Pausa_Actual}</div>` : ''}</td>
                <td style="white-space:nowrap;">${controles}</td>
            </tr>
        `;
    });
}

setInterval(() => {
    document.querySelectorAll("[data-ot-reloj]").forEach(el => {
        const inicioStr = el.getAttribute("data-inicio");
        if (!inicioStr) return;
        const base = Number(el.getAttribute("data-base") || 0);
        const estSeg = Number(el.getAttribute("data-est") || 0);
        const inicioMs = new Date(inicioStr.replace(" ", "T")).getTime();
        if (isNaN(inicioMs)) return;
        const total = base + Math.max(0, Math.floor((Date.now() - inicioMs) / 1000));
        el.textContent = formatearMinSeg(total);
        if (total > estSeg) el.classList.add("reloj-atrasado");
    });
}, 1000);

function verReporteRechazoOT(idOT) {
    const ot = dataTallerProd.ordenes_trabajo.find(x => x.ID_OT === idOT);
    if (!ot || !ot.Reporte_Rechazo_JSON) return;
    const rep = JSON.parse(String(ot.Reporte_Rechazo_JSON));

    document.getElementById("modalReporteRechazo").style.display = "flex";
    document.getElementById("tituloRepRechazo").textContent = `🔍 Dictamen de Rechazo (${rep.idInsp}) — ${ot.ID_OT}`;

    const cotasHtml = (rep.cotas && rep.cotas.length)
        ? `<table><thead><tr><th>Medida</th><th>Nominal</th><th>Tolerancia</th><th>Real</th><th>Resultado</th></tr></thead><tbody>` +
        rep.cotas.map(c => `<tr style="${!c.pasa ? 'background:#fef2f2;' : ''}"><td>${c.descripcion}</td><td>${c.nominal}</td><td>${c.tolerancia}</td><td><strong>${c.real}</strong></td><td>${c.pasa ? '✅ Pasa' : '❌ No pasa'}</td></tr>`).join("") +
        `</tbody></table>`
        : "<p>Sin tabla dimensional detallada.</p>";

    document.getElementById("bodyRepRechazo").innerHTML = `
        <p><strong>Inspector:</strong> ${rep.inspector} | <strong>Fecha:</strong> ${rep.fecha} | <strong>Piezas Rechazadas:</strong> ${rep.piezasRechazadas}</p>
        <div style="background:#fef2f2; border:1px solid #fecaca; padding:10px; border-radius:8px; margin-bottom:12px;">
            <strong>Observaciones / Qué corregir:</strong><br>${rep.observaciones || "Sin notas"}
        </div>
        ${cotasHtml}
    `;
}

function abrirModalAsignarOp(idOT) {
    otSeleccionadaId = idOT;
    const ot = dataTallerProd.ordenes_trabajo.find(x => x.ID_OT === idOT);
    document.getElementById("modalAsignarOp").style.display = "flex";
    document.getElementById("selOperadorModal").innerHTML = generarOpcionesOperadores(dataTallerProd, ot.Operario_Asignado, false);
    document.getElementById("txtMaquinaModal").value = ot.Maquina_Asignada || "";
}

async function guardarAsignacionOperador() {
    const op = document.getElementById("selOperadorModal").value;
    const maq = document.getElementById("txtMaquinaModal").value.trim();
    if (!op || !maq) return alert("⚠️ Selecciona operador y máquina.");

    await fetch(API_URL, {
        method: "POST",
        body: JSON.stringify({
            accion: "actualizar_estado_ot",
            idOT: otSeleccionadaId,
            usuario: usuarioActual,
            operarioAsignado: op,
            maquinaAsignada: maq,
            eventoTexto: `Asignada a ${op} en ${maq}`
        })
    });
    document.getElementById("modalAsignarOp").style.display = "none";
    await cargarProduccionMES(false);
}

function abrirModalUrgenteProd(idOT) {
    otSeleccionadaId = idOT;
    const ot = dataTallerProd.ordenes_trabajo.find(x => x.ID_OT === idOT);
    document.getElementById("modalUrgenteProd").style.display = "flex";
    document.getElementById("tituloUrgenteProd").textContent = `🚨 Paro de Máquina en ${ot.ID_OT} (${ot.Folio_OM} - Paso ${ot.Numero_Paso})`;
    document.getElementById("urgProdDetalle").value = "";
    document.getElementById("urgProdScrap").checked = false;
}

async function confirmarUrgenteDesdeProd() {
    const ot = dataTallerProd.ordenes_trabajo.find(x => x.ID_OT === otSeleccionadaId);
    const motivo = document.getElementById("urgProdMotivo").value;
    const detalle = document.getElementById("urgProdDetalle").value.trim();
    const huboScrap = document.getElementById("urgProdScrap").checked;
    if (!detalle) return alert("⚠️ Describe qué sucedió en la máquina para CAD/CAM.");

    const segAcum = calcularSegundosActivos(ot);
    const tck = (dataTallerProd.tickets_cad || []).find(t => String(t.Folio_OM).trim() === String(ot.Folio_OM).trim());
    const folioDis = tck && tck.Folio_Diseno ? String(tck.Folio_Diseno).trim() : "";

    await fetch(API_URL, {
        method: "POST",
        body: JSON.stringify({
            accion: "actualizar_estado_ot",
            idOT: ot.ID_OT,
            usuario: usuarioActual,
            nuevoEstadoOT: "Pausada",
            tiempoRealSeg: segAcum,
            motivoPausa: `Paro Máquina: ${motivo}`,
            eventoTexto: `Detenida por Paro de Máquina (${motivo})`
        })
    });

    const res = await fetch(API_URL, {
        method: "POST",
        body: JSON.stringify({
            accion: "solicitar_soporte_urgente_maquina",
            folioOM: ot.Folio_OM,
            folioDiseno: folioDis,
            pasoInfo: `Paso ${ot.Numero_Paso} - ${ot.Pieza} (${ot.Tipo_Operacion})`,
            motivo: motivo,
            huboScrap: huboScrap,
            detalle: detalle,
            solicitante: usuarioActual
        })
    });
    const data = await res.json();

    document.getElementById("modalUrgenteProd").style.display = "none";
    if (data.exito) {
        alert(`🚨 OT pausada y alerta urgente enviada a CAD/CAM (${data.idTicket}).`);
    }
    await cargarProduccionMES(false);
}

async function iniciarOReanudarOT(idOT, desdeEscaner = false) {
    const ot = dataTallerProd.ordenes_trabajo.find(x => x.ID_OT === idOT);
    const bloqueoCambio = obtenerEstadoCambioOM(ot.Folio_OM);
    if (bloqueoCambio) {
        alert(`🛑 No se puede iniciar ${ot.ID_OT} porque la orden ${ot.Folio_OM} está detenida: ${bloqueoCambio}.`);
        return;
    }

    let operario = ot.Operario_Asignado;
    if (!operario || operario === "Por Asignar") {
        if (desdeEscaner) {
            alert("⚠️ Asigna primero un Operador del catálogo a esta OT antes de arrancarla.");
            abrirModalAsignarOp(idOT);
            return;
        }
        abrirModalAsignarOp(idOT);
        return;
    }

    const ahoraIso = new Date().toISOString().slice(0, 19).replace("T", " ");
    const res = await fetch(API_URL, {
        method: "POST",
        body: JSON.stringify({
            accion: "actualizar_estado_ot",
            idOT: idOT,
            usuario: usuarioActual,
            operarioAsignado: operario,
            nuevoEstadoOT: "En Curso",
            fechaInicioReal: ahoraIso,
            motivoPausa: "",
            eventoTexto: `${desdeEscaner ? 'Iniciada por escáner USB' : 'Iniciada / Reanudada'} (${operario})`
        })
    });
    const data = await res.json();
    if (!data.exito) {
        alert("🚫 " + data.error);
        return;
    }
    if (desdeEscaner) {
        document.getElementById("feedbackScanner").innerHTML = `<span style="color:#4ade80; font-weight:bold;">▶️ ${ot.ID_OT} INICIADA por escáner (${operario}).</span>`;
    }
    await cargarProduccionMES(false);
}

function abrirModalPausa(idOT) {
    otSeleccionadaId = idOT;
    document.getElementById("modalPausaOT").style.display = "flex";
}

async function confirmarPausaOT() {
    const ot = dataTallerProd.ordenes_trabajo.find(x => x.ID_OT === otSeleccionadaId);
    const motivo = document.getElementById("selMotivoPausa").value;
    const segAcumulados = calcularSegundosActivos(ot);

    await fetch(API_URL, {
        method: "POST",
        body: JSON.stringify({
            accion: "actualizar_estado_ot",
            idOT: ot.ID_OT,
            usuario: usuarioActual,
            nuevoEstadoOT: "Pausada",
            tiempoRealSeg: segAcumulados,
            motivoPausa: motivo,
            eventoTexto: `Pausada manualmente por: ${motivo}`
        })
    });
    document.getElementById("modalPausaOT").style.display = "none";
    await cargarProduccionMES(false);
}

function abrirModalCerrar(idOT) {
    otSeleccionadaId = idOT;
    const ot = dataTallerProd.ordenes_trabajo.find(x => x.ID_OT === idOT);
    document.getElementById("modalCerrarOT").style.display = "flex";
    document.getElementById("tituloCerrarOT").textContent = `⏹️ Terminar ${ot.ID_OT} — ${ot.Pieza} (Paso ${ot.Numero_Paso})`;
    document.getElementById("otBuenas").value = ot.Cantidad_Lote;
    document.getElementById("otScrap").value = 0;
}

async function confirmarCierreOT() {
    const ot = dataTallerProd.ordenes_trabajo.find(x => x.ID_OT === otSeleccionadaId);
    const buenas = Number(document.getElementById("otBuenas").value || 0);
    const scrap = Number(document.getElementById("otScrap").value || 0);
    const segFinales = calcularSegundosActivos(ot);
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
            eventoTexto: `Operación terminada: ${buenas} buenas, ${scrap} scrap en ${Math.round(segFinales / 60)} min`
        })
    });

    document.getElementById("modalCerrarOT").style.display = "none";
    await cargarProduccionMES(false);
}

function renderizarKpisYActas() {
    const ots = dataTallerProd.ordenes_trabajo || [];
    const actas = dataTallerProd.incidencias_personal || [];
    const mapa = {};

    ots.forEach(ot => {
        const op = String(ot.Operario_Asignado || "Sin Asignar").trim();
        if (op === "Por Asignar") return;
        if (!mapa[op]) {
            mapa[op] = { asignadas: 0, terminadas: 0, estMin: 0, realMin: 0, scrap: 0, actas: 0 };
        }
        mapa[op].asignadas++;
        mapa[op].scrap += Number(ot.Piezas_Scrap || 0);
        if (ot.Estado_OT === "Terminada") {
            mapa[op].terminadas++;
            mapa[op].estMin += Number(ot.Tiempo_Est_Total_Min || 0);
            mapa[op].realMin += Math.max(1, Math.round(Number(ot.Tiempo_Real_Seg || 0) / 60));
        }
    });

    actas.forEach(a => {
        const op = String(a.Operario || "").trim();
        if (!mapa[op]) mapa[op] = { asignadas: 0, terminadas: 0, estMin: 0, realMin: 0, scrap: 0, actas: 0 };
        mapa[op].actas++;
    });

    const tbodyKpi = document.getElementById("tablaKpisOperarios");
    const listaOps = Object.keys(mapa);
    tbodyKpi.innerHTML = listaOps.length ? "" : "<tr><td colspan='8'>Aún no hay datos de operadores registrados.</td></tr>";

    listaOps.forEach(op => {
        const d = mapa[op];
        const efic = d.realMin > 0 ? Math.round((d.estMin / d.realMin) * 100) : 100;
        const tiempoMuerto = Math.max(0, d.realMin - d.estMin);
        let diag = "🟢 Excelente (Candidato a Bono)";
        if (efic < 80 || d.actas >= 2 || d.scrap > 2) diag = "🔴 Bajo Rendimiento / Revisión RH";
        else if (efic < 95 || d.actas === 1) diag = "🟡 En Observación";

        tbodyKpi.innerHTML += `
            <tr>
                <td><strong>${op}</strong></td>
                <td>${d.asignadas}</td>
                <td>${d.terminadas}</td>
                <td><strong style="color:${efic >= 95 ? '#15803d' : (efic >= 80 ? '#b45309' : '#dc2626')};">${efic}%</strong></td>
                <td>${tiempoMuerto} min sobre plan</td>
                <td><strong>${d.scrap} pzas</strong></td>
                <td><strong>${d.actas}</strong></td>
                <td>${diag}</td>
            </tr>
        `;
    });

    const tbodyActas = document.getElementById("tablaActas");
    tbodyActas.innerHTML = actas.length ? "" : "<tr><td colspan='7'>Sin actas administrativas registradas.</td></tr>";
    [...actas].reverse().forEach(a => {
        tbodyActas.innerHTML += `
            <tr>
                <td><strong>${a.ID_Acta}</strong></td>
                <td>${a.Fecha_Registro}</td>
                <td><strong>${a.Operario}</strong></td>
                <td>${a.Folio_OM} ${a.ID_OT ? `(${a.ID_OT})` : ''}</td>
                <td>${a.Tipo_Falta}</td>
                <td>${a.Minutos_Perdidos} min / ${a.Piezas_Danadas} pzas</td>
                <td><button type="button" class="btn btn-gris" onclick='imprimirActaFormato(${JSON.stringify(a)})'>🖨️ Imprimir Acta</button></td>
            </tr>
        `;
    });
}

function abrirModalNuevaActa() {
    document.getElementById("modalActa").style.display = "flex";
    document.getElementById("formActa").reset();
    document.getElementById("actaOperario").innerHTML = generarOpcionesOperadores(dataTallerProd, "", false);
}

function levantarActaDesdeOT(idOT) {
    const ot = dataTallerProd.ordenes_trabajo.find(x => x.ID_OT === idOT);
    abrirModalNuevaActa();
    if (ot) {
        document.getElementById("actaOperario").innerHTML = generarOpcionesOperadores(dataTallerProd, ot.Operario_Asignado, false);
        document.getElementById("actaOM").value = ot.Folio_OM;
        document.getElementById("actaOT").value = ot.ID_OT;
        const retraso = Math.max(0, Math.round(Number(ot.Tiempo_Real_Seg || 0) / 60) - Number(ot.Tiempo_Est_Total_Min || 0));
        document.getElementById("actaMinutos").value = retraso;
        document.getElementById("actaPiezas").value = ot.Piezas_Scrap || 0;
    }
}

document.getElementById("formActa").addEventListener("submit", async function (e) {
    e.preventDefault();
    const payload = {
        accion: "registrar_incidencia_personal",
        operario: document.getElementById("actaOperario").value.trim(),
        folioOM: document.getElementById("actaOM").value.trim(),
        idOT: document.getElementById("actaOT").value.trim(),
        tipoFalta: document.getElementById("actaTipo").value,
        minutosPerdidos: document.getElementById("actaMinutos").value,
        piezasDanadas: document.getElementById("actaPiezas").value,
        materialAfectado: document.getElementById("actaMaterial").value.trim(),
        descripcion: document.getElementById("actaDesc").value.trim(),
        supervisor: usuarioActual
    };

    const res = await fetch(API_URL, { method: "POST", body: JSON.stringify(payload) });
    const data = await res.json();

    if (data.exito) {
        document.getElementById("modalActa").style.display = "none";
        await cargarProduccionMES(false);
        imprimirActaFormato({
            ID_Acta: data.idActa,
            Fecha_Registro: data.fechaRegistro,
            Operario: payload.operario,
            Folio_OM: payload.folioOM,
            ID_OT: payload.idOT,
            Tipo_Falta: payload.tipoFalta,
            Minutos_Perdidos: payload.minutosPerdidos,
            Piezas_Danadas: payload.piezasDanadas,
            Material_Afectado: payload.materialAfectado,
            Descripcion_Hechos: payload.descripcion,
            Supervisor_Emite: payload.supervisor
        });
    }
});

function imprimirActaFormato(acta) {
    const win = window.open("", "_blank", "width=850,height=950");
    win.document.write(`
        <!DOCTYPE html>
        <html lang="es">
        <head>
            <meta charset="UTF-8">
            <title>Acta Administrativa - ${acta.ID_Acta}</title>
            <style>
                body { font-family: Arial, sans-serif; padding: 40px; color: #111; line-height: 1.5; }
                .header { border-bottom: 3px solid #111; padding-bottom: 12px; margin-bottom: 24px; display: flex; justify-content: space-between; align-items: center; }
                h1 { margin: 0; font-size: 20px; text-transform: uppercase; }
                .box { border: 1px solid #333; padding: 14px; margin-bottom: 18px; background: #f9f9f9; }
                table { width: 100%; border-collapse: collapse; margin-bottom: 20px; }
                td, th { border: 1px solid #333; padding: 8px; text-align: left; font-size: 13px; }
                .firmas { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 30px; margin-top: 70px; text-align: center; }
                .linea-firma { border-top: 1px solid #111; padding-top: 6px; font-size: 12px; font-weight: bold; }
                @media print { .no-print { display: none; } }
            </style>
        </head>
        <body>
            <div class="no-print" style="margin-bottom:20px; text-align:right;">
                <button onclick="window.print()" style="padding:10px 20px; background:#1e293b; color:white; border:none; border-radius:6px; font-weight:bold; cursor:pointer;">🖨️ Imprimir / Guardar PDF</button>
            </div>
            <div class="header">
                <div><h1>Notificación Formal / Acta Administrativa Operativa</h1><div>Departamento de Producción y Control de Calidad</div></div>
                <div style="text-align:right;"><strong>Folio: ${acta.ID_Acta}</strong><br>Fecha: ${acta.Fecha_Registro}</div>
            </div>
            <table>
                <tr><th>Trabajador Involucrado:</th><td><strong>${acta.Operario}</strong></td><th>Orden / OT:</th><td>${acta.Folio_OM} ${acta.ID_OT ? `(${acta.ID_OT})` : ''}</td></tr>
                <tr><th>Clasificación de Falta:</th><td><strong>${acta.Tipo_Falta}</strong></td><th>Supervisor que Emite:</th><td>${acta.Supervisor_Emite}</td></tr>
                <tr><th>Tiempo Perdido / Retraso:</th><td><strong>${acta.Minutos_Perdidos} minutos</strong></td><th>Piezas Dañadas (Scrap):</th><td><strong>${acta.Piezas_Danadas} piezas</strong></td></tr>
                <tr><th>Material / Herramienta Afectada:</th><td colspan="3">${acta.Material_Afectado || "N/A"}</td></tr>
            </table>
            <div class="box"><strong>DESGLOSE DE LOS HECHOS:</strong><p style="margin:8px 0 0 0; white-space:pre-wrap;">${acta.Descripcion_Hechos}</p></div>
            <div class="firmas">
                <div class="linea-firma">${acta.Operario}<br><span style="font-weight:normal;">Firma del Trabajador</span></div>
                <div class="linea-firma">${acta.Supervisor_Emite}<br><span style="font-weight:normal;">Supervisor de Producción</span></div>
                <div class="linea-firma">Recursos Humanos / Dirección<br><span style="font-weight:normal;">Vo. Bo. Expediente</span></div>
            </div>
        </body>
        </html>
    `);
    win.document.close();
}

cargarProduccionMES(true);