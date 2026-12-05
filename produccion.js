const usuarioActual = JSON.parse(sessionStorage.getItem("sesionTaller")).nombre;
let dataTallerProd = null;
let otSeleccionadaId = null;

function cambiarTabProd(tab) {
    document.getElementById("seccionCola").style.display = tab === "cola" ? "block" : "none";
    document.getElementById("seccionHorario").style.display = tab === "horario" ? "block" : "none";
    document.getElementById("seccionKpis").style.display = tab === "kpis" ? "block" : "none";

    document.getElementById("tabBtnCola").classList.toggle("activo", tab === "cola");
    document.getElementById("tabBtnHorario").classList.toggle("activo", tab === "horario");
    document.getElementById("tabBtnKpis").classList.toggle("activo", tab === "kpis");
}

// =========================================================================
// MODO PISTOLA ESCÁNER USB AUTOMÁTICO (START / PAUSE SIN MENÚ INTERMEDIO)
// =========================================================================
document.getElementById("inputScannerOT").addEventListener("keydown", async function (e) {
    if (e.key !== "Enter") return;
    e.preventDefault();
    const codigo = this.value.trim().toUpperCase();
    this.value = "";
    if (!codigo) return;

    await procesarLecturaPistolaOT(codigo);
});

async function procesarLecturaPistolaOT(codigoLeido) {
    const fb = document.getElementById("feedbackScanner");
    if (!dataTallerProd) await cargarProduccionMES(true);

    const ot = (dataTallerProd.ordenes_trabajo || []).find(
        x => String(x.ID_OT || "").trim().toUpperCase() === codigoLeido
    );

    if (!ot) {
        fb.innerHTML = `<span style="color:#fca5a5; font-weight:bold;">❌ Código "${codigoLeido}" no encontrado en Órdenes de Trabajo.</span>`;
        return;
    }

    if (ot.Estado_OT === "Terminada") {
        fb.innerHTML = `<span style="color:#fde047; font-weight:bold;">⚠️ ${ot.ID_OT} ya está TERMINADA.</span>`;
        return;
    }

    if (ot.Estado_OT === "En Curso") {
        // Pausa automática inmediata al volver a escanear
        fb.innerHTML = `<span style="color:#fbbf24; font-weight:bold;">⏸️ Pausando automáticamente ${ot.ID_OT} (${ot.Pieza} - Paso ${ot.Numero_Paso})...</span>`;
        const segAcumulados = calcularSegundosActivos(ot);
        const res = await fetch(API_URL, {
            method: "POST",
            body: JSON.stringify({
                accion: "actualizar_estado_ot",
                idOT: ot.ID_OT,
                usuario: usuarioActual,
                nuevoEstadoOT: "Pausada",
                tiempoRealSeg: segAcumulados,
                motivoPausa: "Pausa por Escáner USB",
                eventoTexto: `Pausada automáticamente por escáner USB (${Math.round(segAcumulados / 60)} min)`
            })
        });
        const data = await res.json();
        if (data.exito) {
            fb.innerHTML = `<span style="color:#fde047; font-weight:bold;">⏸️ ${ot.ID_OT} PAUSADA automáticamente.</span>`;
        }
        invalidarCacheMemoriaLocal();
        await cargarProduccionMES(true);
    } else {
        // Inicio / Reanudación automática inmediata (respetando candado de secuencia en servidor)
        fb.innerHTML = `<span style="color:#4ade80; font-weight:bold;">▶️ Arrancando automáticamente ${ot.ID_OT} (${ot.Pieza} - Paso ${ot.Numero_Paso})...</span>`;
        const operario = (!ot.Operario_Asignado || ot.Operario_Asignado === "Por Asignar") ? usuarioActual : ot.Operario_Asignado;
        const ahoraIso = new Date().toISOString().slice(0, 19).replace("T", " ");

        const res = await fetch(API_URL, {
            method: "POST",
            body: JSON.stringify({
                accion: "actualizar_estado_ot",
                idOT: ot.ID_OT,
                usuario: usuarioActual,
                operarioAsignado: operario,
                nuevoEstadoOT: "En Curso",
                fechaInicioReal: ahoraIso,
                motivoPausa: "",
                eventoTexto: `Iniciada / Reanudada automáticamente por escáner USB (${operario})`
            })
        });
        const data = await res.json();
        if (!data.exito) {
            fb.innerHTML = `<span style="color:#fca5a5; font-weight:bold;">🚫 ${data.error}</span>`;
            alert("🚫 " + data.error);
            return;
        }
        fb.innerHTML = `<span style="color:#4ade80; font-weight:bold;">▶️ ${ot.ID_OT} EN CURSO — Cronómetro corriendo (${operario}).</span>`;
        invalidarCacheMemoriaLocal();
        await cargarProduccionMES(true);
    }
}

async function cargarProduccionMES(forzar = false) {
    try {
        dataTallerProd = await cargarTodoTaller(forzar);
        mostrarBannerEcoGlobal(dataTallerProd.ordenes, "Produccion", usuarioActual, () => cargarProduccionMES(true));

        llenarFiltroOperarios();
        renderizarColaOT();
        renderizarTableroHoraPorHora();
        renderizarKpisYActas();
    } catch (e) {
        alert("⚠️ Error cargando Producción MES: " + e.message);
    }
}

function llenarFiltroOperarios() {
    const ots = dataTallerProd.ordenes_trabajo || [];
    const operarios = [...new Set(ots.map(o => String(o.Operario_Asignado || "").trim()).filter(x => x && x !== "Por Asignar"))];
    const sel = document.getElementById("filtroOperarioCola");
    const valPrev = sel.value;
    sel.innerHTML = `<option value="">Todos los operarios (${ots.length} OTs)</option>` +
        operarios.map(op => {
            const pendientesOp = ots.filter(x => x.Operario_Asignado === op && x.Estado_OT !== "Terminada").length;
            return `<option value="${op}">${op} (${pendientesOp} en cola)</option>`;
        }).join("");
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
        String(x.Pieza).trim() === String(ot.Pieza).trim() &&
        Number(x.Numero_Paso || 1) < numPaso &&
        String(x.Estado_OT).trim() !== "Terminada"
    ) || null;
}

function renderizarColaOT() {
    const tbody = document.getElementById("tablaColaOT");
    const filtroOp = document.getElementById("filtroOperarioCola").value;
    const todasOts = dataTallerProd.ordenes_trabajo || [];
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
        tbody.innerHTML = "<tr><td colspan='9'>✅ No hay Órdenes de Trabajo formadas aún. Libera una orden desde Planeación.</td></tr>";
        return;
    }

    const cargaPorOperario = {};
    ots.forEach(o => {
        if (o.Estado_OT !== "Terminada") {
            const op = o.Operario_Asignado || "Sin Asignar";
            cargaPorOperario[op] = (cargaPorOperario[op] || 0) + 1;
        }
    });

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

        const acumOp = cargaPorOperario[ot.Operario_Asignado] || 0;
        const alertaAcum = (acumOp > 1 && est !== "Terminada")
            ? `<div style="font-size:11px; color:#b45309; font-weight:bold;">📚 ${acumOp} OTs acumuladas</div>`
            : "";

        const omObj = (dataTallerProd.ordenes || []).find(x => String(x.Folio_OM).trim() === String(ot.Folio_OM).trim());
        const reworkListo = omObj && String(omObj.Programacion_Taller || "").includes("RETRABAJO LISTO");

        const bloqueoPrevio = est !== "Terminada" ? pasoAnteriorPendiente(ot, todasOts) : null;

        let controles = "";
        if (est === "En Cola" || est === "Pausada") {
            if (bloqueoPrevio) {
                controles = `<span class="badge" style="background:#f1f5f9; color:#64748b; border:1px solid #cbd5e1;">🔒 Esperando Paso ${bloqueoPrevio.Numero_Paso} (${bloqueoPrevio.ID_OT})</span>`;
            } else {
                controles = `
                    <button class="btn btn-verde" onclick="iniciarOReanudarOT('${ot.ID_OT}')">▶️ ${est === 'Pausada' ? 'Reanudar' : 'Iniciar'}</button>
                    <button class="btn btn-gris" onclick="asignarOperarioMaquinaOT('${ot.ID_OT}')">👤 Asignar</button>
                    <button class="btn btn-rojo" onclick="abrirModalUrgenteProd('${ot.ID_OT}')">🚨 Paro Máquina</button>
                `;
            }
        } else if (est === "En Curso") {
            controles = `
                <button class="btn btn-naranja" onclick="abrirModalPausa('${ot.ID_OT}')">⏸️ Pausar</button>
                <button class="btn btn-verde" onclick="abrirModalCerrar('${ot.ID_OT}')">⏹️ Terminar</button>
                <button class="btn btn-rojo" onclick="abrirModalUrgenteProd('${ot.ID_OT}')">🚨 Paro Máquina</button>
            `;
        } else {
            const efic = segActivos > 0 ? Math.round(((estMin * 60) / segActivos) * 100) : 100;
            controles = `
                <span style="font-weight:bold; color:${efic >= 90 ? '#15803d' : '#b91c1c'};">Eficiencia: ${efic}%</span>
                ${efic < 85 ? ` <button class="btn btn-rojo" onclick="levantarActaDesdeOT('${ot.ID_OT}')">🖨️ Acta</button>` : ''}
            `;
        }

        if (reworkListo && est !== "Terminada") {
            controles += ` <button class="btn btn-naranja" onclick="descargarReworkDeOM('${ot.Folio_OM}')">⚡ Bajar NC Rescate</button>`;
        }

        tbody.innerHTML += `
            <tr style="${atrasado ? 'background:#fef2f2;' : ''}">
                <td><strong>${ot.ID_OT}</strong><br><small>${ot.Folio_OM}</small></td>
                <td><span class="badge ${badgePrio}">${prio}</span></td>
                <td><strong>Paso ${ot.Numero_Paso}</strong> (${ot.Tipo_Operacion})<br><small>${ot.Pieza}</small></td>
                <td><strong>${ot.Maquina_Asignada}</strong><br><small>${ot.Operario_Asignado}</small>${alertaAcum}</td>
                <td><strong>${ot.Cantidad_Lote} pzas</strong><br><small>${ot.Tipo_Entrega_Plan || ''}</small></td>
                <td><strong>${estMin} min</strong><br><small>(${ot.Tiempo_Est_Unit_Min} min/pz)</small></td>
                <td>
                    <span class="reloj-vivo ${atrasado ? 'reloj-atrasado' : ''}" data-ot-reloj="${ot.ID_OT}" data-base="${ot.Tiempo_Real_Seg || 0}" data-inicio="${ot.Estado_OT === 'En Curso' ? ot.Fecha_Inicio_Real : ''}" data-est="${estMin * 60}">
                        ${formatearMinSeg(segActivos)}
                    </span>
                    ${atrasado ? `<div style="color:#dc2626; font-size:11px; font-weight:bold;">⚠️ +${atrasoMin} min retraso</div>` : ''}
                </td>
                <td><span class="badge ${badgeEst}">${est}</span>${ot.Motivo_Pausa_Actual ? `<div style="font-size:11px; color:#15803d; font-weight:600;">${ot.Motivo_Pausa_Actual}</div>` : ''}</td>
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

function abrirModalUrgenteProd(idOT) {
    otSeleccionadaId = idOT;
    const ot = dataTallerProd.ordenes_trabajo.find(x => x.ID_OT === idOT);
    document.getElementById("modalUrgenteProd").style.display = "flex";
    document.getElementById("tituloUrgenteProd").textContent = `🚨 Paro de Máquina en ${ot.ID_OT} (${ot.Folio_OM} - Paso ${ot.Numero_Paso})`;
    document.getElementById("urgProdDetalle").value = "";
}

async function confirmarUrgenteDesdeProd() {
    const ot = dataTallerProd.ordenes_trabajo.find(x => x.ID_OT === otSeleccionadaId);
    const motivo = document.getElementById("urgProdMotivo").value;
    const detalle = document.getElementById("urgProdDetalle").value.trim();
    if (!detalle) return alert("⚠️ Describe qué sucedió en la máquina para CAD/CAM.");

    const btn = document.getElementById("btnEnviarUrgProd");
    btn.disabled = true;
    btn.textContent = "Enviando alerta...";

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
            detalle: detalle,
            solicitante: usuarioActual
        })
    });
    const data = await res.json();

    document.getElementById("modalUrgenteProd").style.display = "none";
    btn.disabled = false;
    btn.textContent = "🚨 Pausar OT y Enviar Alerta a CAD/CAM";
    if (data.exito) {
        alert(`🚨 OT pausada y alerta urgente enviada a CAD/CAM (${data.idTicket}). En cuanto liberen el programa aparecerá el botón "⚡ Bajar NC Rescate" en esta fila.`);
    }
    invalidarCacheMemoriaLocal();
    await cargarProduccionMES(true);
}

async function descargarReworkDeOM(folioOM) {
    const res = await fetch(API_URL, {
        method: "POST",
        body: JSON.stringify({ accion: "listar_archivos_carpeta", folioOM: folioOM })
    });
    const data = await res.json();
    const reworks = (data.archivos || []).filter(a => a.carpeta === "_Retrabajos_Temporales");
    if (reworks.length === 0) return alert("⚠️ No se encontraron archivos en _Retrabajos_Temporales.");

    const ultimo = reworks[reworks.length - 1];
    const resFile = await fetch(API_URL, {
        method: "POST",
        body: JSON.stringify({ accion: "descargar_archivo_drive", fileId: ultimo.id })
    });
    const dataFile = await resFile.json();
    if (!dataFile.exito) return alert("⚠️ Error descargando archivo.");

    const byteChars = atob(dataFile.base64);
    const byteNums = new Array(byteChars.length);
    for (let i = 0; i < byteChars.length; i++) byteNums[i] = byteChars.charCodeAt(i);
    const blob = new Blob([new Uint8Array(byteNums)], { type: dataFile.tipo });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = dataFile.nombre;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
}

async function asignarOperarioMaquinaOT(idOT) {
    const ot = dataTallerProd.ordenes_trabajo.find(x => x.ID_OT === idOT);
    const op = prompt("Nombre del Operario que ejecutará esta OT:", ot.Operario_Asignado === "Por Asignar" ? usuarioActual : ot.Operario_Asignado);
    if (op === null || op.trim() === "") return;
    const maq = prompt("Máquina asignada:", ot.Maquina_Asignada);
    if (maq === null || maq.trim() === "") return;

    await fetch(API_URL, {
        method: "POST",
        body: JSON.stringify({
            accion: "actualizar_estado_ot",
            idOT: idOT,
            usuario: usuarioActual,
            operarioAsignado: op.trim(),
            maquinaAsignada: maq.trim(),
            eventoTexto: `Asignada a ${op.trim()} en ${maq.trim()}`
        })
    });
    invalidarCacheMemoriaLocal();
    await cargarProduccionMES(true);
}

async function iniciarOReanudarOT(idOT) {
    const ot = dataTallerProd.ordenes_trabajo.find(x => x.ID_OT === idOT);
    let operario = ot.Operario_Asignado;
    if (!operario || operario === "Por Asignar") {
        const resp = prompt("¿Qué operario inicia esta operación?", usuarioActual);
        if (!resp || resp.trim() === "") return;
        operario = resp.trim();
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
            eventoTexto: `Inició / Reanudó trabajo (${operario})`
        })
    });
    const data = await res.json();
    if (!data.exito) {
        alert("🚫 " + data.error);
        return;
    }
    invalidarCacheMemoriaLocal();
    await cargarProduccionMES(true);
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
            eventoTexto: `Pausada por: ${motivo} (Tiempo activo acumulado: ${Math.round(segAcumulados / 60)} min)`
        })
    });
    document.getElementById("modalPausaOT").style.display = "none";
    invalidarCacheMemoriaLocal();
    await cargarProduccionMES(true);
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

    const btn = document.getElementById("btnConfirmarCierreOT");
    btn.disabled = true;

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
    btn.disabled = false;
    invalidarCacheMemoriaLocal();
    await cargarProduccionMES(true);
}

function proyectarFechaFinConTurnos(fechaInicioBase, minutosRequeridos, maquina) {
    let cursor = new Date(fechaInicioBase.getTime());
    let restantes = Math.max(1, Math.ceil(minutosRequeridos));
    const extras = dataTallerProd.horarios_extra || [];

    const tieneExtra = (fechaStr, campo) => {
        return extras.some(e =>
            String(e.Fecha_Dia).startsWith(fechaStr) &&
            (String(e.Maquina_O_Area).toLowerCase() === String(maquina).toLowerCase() || String(e.Maquina_O_Area).toLowerCase() === "general") &&
            String(e[campo]) === "Sí"
        );
    };

    let guard = 0;
    while (restantes > 0 && guard < 15000) {
        guard++;
        const diaSem = cursor.getDay();
        const yyyy = cursor.getFullYear();
        const mm = String(cursor.getMonth() + 1).padStart(2, "0");
        const dd = String(cursor.getDate()).padStart(2, "0");
        const fechaStr = `${yyyy}-${mm}-${dd}`;
        const minDelDia = cursor.getHours() * 60 + cursor.getMinutes();

        let esLaborable = false;
        if (diaSem >= 1 && diaSem <= 5) {
            if ((minDelDia >= 450 && minDelDia < 780) || (minDelDia >= 810 && minDelDia < 1020)) {
                esLaborable = true;
            } else if (minDelDia >= 360 && minDelDia < 450 && tieneExtra(fechaStr, "Pre_Turno_6_730")) {
                esLaborable = true;
            } else if (minDelDia >= 1020 && minDelDia < 1260 && tieneExtra(fechaStr, "Post_Turno_17_21")) {
                esLaborable = true;
            }
        } else if (diaSem === 6) {
            if (((minDelDia >= 480 && minDelDia < 600) || (minDelDia >= 630 && minDelDia < 780)) && tieneExtra(fechaStr, "Sabado_8_13")) {
                esLaborable = true;
            }
        }

        if (esLaborable) {
            restantes -= 15;
        }
        cursor = new Date(cursor.getTime() + 15 * 60 * 1000);
    }
    return cursor;
}

function renderizarTableroHoraPorHora() {
    const tbody = document.getElementById("tablaProyeccionHora");
    const activas = (dataTallerProd.ordenes_trabajo || []).filter(o => o.Estado_OT !== "Terminada");
    activas.sort((a, b) => pesoPrioridad(a.Prioridad) - pesoPrioridad(b.Prioridad));

    if (activas.length === 0) {
        tbody.innerHTML = "<tr><td colspan='8'>✅ Sin carga pendiente en máquinas.</td></tr>";
        return;
    }

    const relojPorMaquina = {};
    const ahora = new Date();

    tbody.innerHTML = "";
    activas.forEach(ot => {
        const maq = ot.Maquina_Asignada || "General";
        if (!relojPorMaquina[maq]) relojPorMaquina[maq] = new Date(ahora.getTime());

        const inicioEst = new Date(relojPorMaquina[maq].getTime());
        const minConsumidos = Math.floor(calcularSegundosActivos(ot) / 60);
        const minPendientes = Math.max(15, Number(ot.Tiempo_Est_Total_Min || 60) - minConsumidos);
        const finEst = proyectarFechaFinConTurnos(inicioEst, minPendientes, maq);
        relojPorMaquina[maq] = new Date(finEst.getTime());

        const om = (dataTallerProd.ordenes || []).find(x => x.Folio_OM === ot.Folio_OM);
        const fechaCompromiso = om ? String(om.Fecha_Entrega).split("T")[0] : "-";
        const finStr = `${finEst.toISOString().split("T")[0]} ${String(finEst.getHours()).padStart(2, "0")}:${String(finEst.getMinutes()).padStart(2, "0")}`;
        const aTiempo = fechaCompromiso === "-" || finEst.toISOString().split("T")[0] <= fechaCompromiso;

        tbody.innerHTML += `
            <tr>
                <td><strong>${ot.ID_OT}</strong> (${ot.Folio_OM})</td>
                <td>${om ? om.Cliente : "-"}</td>
                <td><strong>${maq}</strong><br><small>${ot.Operario_Asignado}</small></td>
                <td><strong>${minPendientes} min</strong></td>
                <td>${inicioEst.toISOString().split("T")[0]} ${String(inicioEst.getHours()).padStart(2, "0")}:${String(inicioEst.getMinutes()).padStart(2, "0")}</td>
                <td><strong>${finStr}</strong></td>
                <td>${fechaCompromiso}</td>
                <td><span class="badge ${aTiempo ? 'prio-normal' : 'prio-rechazo'}">${aTiempo ? '✅ En Tiempo' : '⚠️ Requiere Tiempo Extra'}</span></td>
            </tr>
        `;
    });
}

document.getElementById("formExtra").addEventListener("submit", async function (e) {
    e.preventDefault();
    const btn = document.getElementById("btnGuardarExtra");
    btn.disabled = true;

    await fetch(API_URL, {
        method: "POST",
        body: JSON.stringify({
            accion: "guardar_horario_extra",
            fechaDia: document.getElementById("extFecha").value,
            maquina: document.getElementById("extMaquina").value.trim(),
            preTurno: document.getElementById("extPre").checked,
            postTurno: document.getElementById("extPost").checked,
            sabado: document.getElementById("extSab").checked,
            notas: document.getElementById("extNotas").value.trim(),
            usuario: usuarioActual
        })
    });

    alert("✅ Tiempo extra autorizado y aplicado al tablero hora por hora.");
    document.getElementById("formExtra").reset();
    btn.disabled = false;
    invalidarCacheMemoriaLocal();
    await cargarProduccionMES(true);
});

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
    tbodyKpi.innerHTML = listaOps.length ? "" : "<tr><td colspan='8'>Aún no hay datos de operarios registrados.</td></tr>";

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
                <td>${tiempoMuerto} min sobre estándar</td>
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
}

function levantarActaDesdeOT(idOT) {
    const ot = dataTallerProd.ordenes_trabajo.find(x => x.ID_OT === idOT);
    abrirModalNuevaActa();
    if (ot) {
        document.getElementById("actaOperario").value = ot.Operario_Asignado;
        document.getElementById("actaOM").value = ot.Folio_OM;
        document.getElementById("actaOT").value = ot.ID_OT;
        const retraso = Math.max(0, Math.round(Number(ot.Tiempo_Real_Seg || 0) / 60) - Number(ot.Tiempo_Est_Total_Min || 0));
        document.getElementById("actaMinutos").value = retraso;
        document.getElementById("actaPiezas").value = ot.Piezas_Scrap || 0;
    }
}

document.getElementById("formActa").addEventListener("submit", async function (e) {
    e.preventDefault();
    const btn = document.getElementById("btnGuardarActa");
    btn.disabled = true;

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
    btn.disabled = false;

    if (data.exito) {
        document.getElementById("modalActa").style.display = "none";
        invalidarCacheMemoriaLocal();
        await cargarProduccionMES(true);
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
                <div>
                    <h1>Notificación Formal / Acta Administrativa Operativa</h1>
                    <div>Departamento de Producción y Control de Calidad</div>
                </div>
                <div style="text-align:right;">
                    <strong>Folio: ${acta.ID_Acta}</strong><br>
                    Fecha: ${acta.Fecha_Registro}
                </div>
            </div>

            <p>Por medio de la presente se deja constancia formal de la incidencia operativa ocurrida durante el proceso de manufactura, documentada para su integración en el expediente de desempeño y KPIs del trabajador:</p>

            <table>
                <tr><th>Trabajador Involucrado:</th><td><strong>${acta.Operario}</strong></td><th>Orden / OT:</th><td>${acta.Folio_OM} ${acta.ID_OT ? `(${acta.ID_OT})` : ''}</td></tr>
                <tr><th>Clasificación de Falta:</th><td><strong>${acta.Tipo_Falta}</strong></td><th>Supervisor que Emite:</th><td>${acta.Supervisor_Emite}</td></tr>
                <tr><th>Tiempo Perdido / Retraso:</th><td><strong>${acta.Minutos_Perdidos} minutos</strong></td><th>Piezas Dañadas (Scrap):</th><td><strong>${acta.Piezas_Danadas} piezas</strong></td></tr>
                <tr><th>Material / Herramienta Afectada:</th><td colspan="3">${acta.Material_Afectado || "N/A"}</td></tr>
            </table>

            <div class="box">
                <strong>DESGLOSE DE LOS HECHOS E IMPACTO EN PRODUCCIÓN:</strong>
                <p style="margin:8px 0 0 0; white-space:pre-wrap;">${acta.Descripcion_Hechos}</p>
            </div>

            <p style="font-size:12px;">El trabajador toma conocimiento de la presente notificación y se compromete a apegarse estrictamente a las hojas de proceso, parámetros de corte y tiempos estándar establecidos, entendiendo que la reincidencia será considerada para evaluaciones de continuidad laboral.</p>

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

cargarProduccionMES(false);