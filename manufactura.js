const usuarioActual = JSON.parse(sessionStorage.getItem("sesionTaller")).nombre;
let dataTallerMfg = null;
let otMfgActivaId = null;
let paroActivoMfg = null;

function cambiarTabMfg(tab) {
    document.getElementById("secMfgCnc").style.display = tab === "cnc" ? "block" : "none";
    document.getElementById("secMfgParos").style.display = tab === "paros" ? "block" : "none";
    document.getElementById("secMfgMant").style.display = tab === "mant" ? "block" : "none";
    document.getElementById("secMfgEns").style.display = tab === "ens" ? "block" : "none";

    document.getElementById("btnTabMfgCnc").classList.toggle("activo", tab === "cnc");
    document.getElementById("btnTabMfgParos").classList.toggle("activo", tab === "paros");
    document.getElementById("btnTabMfgMant").classList.toggle("activo", tab === "mant");
    document.getElementById("btnTabMfgEns").classList.toggle("activo", tab === "ens");
}

function calcularSegundosMfg(ot) {
    let base = Number(ot.Tiempo_Real_Seg || 0);
    if (ot.Estado_OT === "En Curso" && ot.Fecha_Inicio_Real) {
        const ms = new Date(String(ot.Fecha_Inicio_Real).replace(" ", "T")).getTime();
        if (!isNaN(ms)) base += Math.max(0, Math.floor((Date.now() - ms) / 1000));
    }
    return base;
}

function formatearMinSegMfg(segTot) {
    const m = Math.floor(segTot / 60);
    const s = segTot % 60;
    return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

async function cargarManufactura(forzar = false) {
    try {
        dataTallerMfg = await cargarTodoTaller(forzar);
        mostrarBannerEcoGlobal(dataTallerMfg.ordenes, "Produccion", usuarioActual, () => cargarManufactura(false));
        renderizarColaCncMfg();
        renderizarParosMfg();
        renderizarMantenimientoMfg();
        renderizarEnsamblesMfg();
    } catch (e) {
        alert("⚠️ Error cargando Manufactura: " + e.message);
    }
}

// =========================================================================
// 1. COLA CNC
// =========================================================================
function renderizarColaCncMfg() {
    const tbody = document.getElementById("tbodyColaCncMfg");
    const todasOts = (dataTallerMfg.ordenes_trabajo || []).filter(o => o.Estado_OT !== "Cancelada");
    const cncOts = todasOts.filter(o => String(o.Tipo_Operacion || "CNC").trim() === "CNC");

    cncOts.sort((a, b) => {
        const tA = a.Estado_OT === "Terminada" ? 1 : 0;
        const tB = b.Estado_OT === "Terminada" ? 1 : 0;
        if (tA !== tB) return tA - tB;
        return Number(a.Numero_Paso || 1) - Number(b.Numero_Paso || 1);
    });

    if (cncOts.length === 0) {
        tbody.innerHTML = "<tr><td colspan='8'>✅ No hay Órdenes de Trabajo CNC pendientes.</td></tr>";
        return;
    }

    tbody.innerHTML = "";
    cncOts.forEach(ot => {
        const lote = Number(ot.Cantidad_Lote || 1);
        const esVolumen = lote > 6;
        const est = String(ot.Estado_OT || "En Cola");
        const seg = calcularSegundosMfg(ot);
        const estMin = Number(ot.Tiempo_Est_Total_Min || 0);
        const numPaso = Number(ot.Numero_Paso || 1);
        const tipoEnt = String(ot.Tipo_Entrega_Plan || "Lote Completo");

        const bloqueoPrevio = (est !== "Terminada" && numPaso > 1 && numPaso !== 99 && !tipoEnt.includes("Parcial"))
            ? todasOts.find(x => String(x.Folio_OM).trim() === String(ot.Folio_OM).trim() && Number(x.Numero_Paso || 1) < numPaso && x.Estado_OT !== "Terminada")
            : null;

        const reglaHtml = esVolumen
            ? `<span class="badge bg-volumen">📦 Volumen (${lote} pzas): Setup Ing + Operador</span>`
            : `<span class="badge bg-corto">🎯 Lote Corto (${lote} pzas): Ejecuta Ing. Mfg</span>`;

        const setupInfo = ot.Setup_Realizado_Por
            ? `<div style="font-size:11px; color:#0f766e; font-weight:bold;">🔧 Setup: ${ot.Setup_Realizado_Por}</div>`
            : "";

        let botones = "";
        if (est === "En Cola" || est === "Pausada") {
            if (bloqueoPrevio) {
                botones = `<span class="badge bg-volumen">🔒 Esperando Paso ${bloqueoPrevio.Numero_Paso} (${bloqueoPrevio.Tipo_Operacion})</span>`;
            } else {
                botones = `
                    <button type="button" class="btn btn-verde" onclick="iniciarCncMfg('${ot.ID_OT}')">▶️ ${est === 'Pausada' ? 'Reanudar' : 'Iniciar CNC'}</button>
                    <button type="button" class="btn btn-teal" onclick="abrirPaqueteDisenoCnc('${ot.Folio_OM}')">📂 Ver Archivos</button>
                    <button type="button" class="btn btn-rojo" onclick="reportarParoCncMfg('${ot.ID_OT}')">🚨 Paro</button>
                `;
            }
        } else if (est === "En Curso") {
            botones = `
                <button type="button" class="btn btn-naranja" onclick="pausarCncMfg('${ot.ID_OT}')">⏸️ Pausar</button>
                ${esVolumen ? `<button type="button" class="btn" onclick="abrirModalDelegarVolumen('${ot.ID_OT}')">👷 Soltar Volumen a Operador</button>` : ''}
                <button type="button" class="btn btn-verde" onclick="abrirModalCerrarCncMfg('${ot.ID_OT}')">⏹️ Terminar</button>
                <button type="button" class="btn btn-rojo" onclick="reportarParoCncMfg('${ot.ID_OT}')">🚨 Paro</button>
            `;
        } else {
            const efic = seg > 0 ? Math.round(((estMin * 60) / seg) * 100) : 100;
            botones = `<span class="badge bg-ok">✅ Terminada (Efic: ${efic}%)</span>`;
        }

        if (ot.Archivo_Rescate_URL && est !== "Terminada") {
            botones += ` <button type="button" class="btn btn-naranja" onclick="abrirVisorArchivo('${ot.Archivo_Rescate_URL}', '${ot.Archivo_Rescate_Nombre || 'Rescate.nc'}')">⚡ NC Rescate</button>`;
        }

        tbody.innerHTML += `
            <tr>
                <td><strong>${ot.ID_OT}</strong><br><small>${ot.Folio_OM}</small></td>
                <td>${reglaHtml}</td>
                <td><strong>Paso ${ot.Numero_Paso}</strong>: ${ot.Pieza}</td>
                <td><strong>${ot.Maquina_Asignada}</strong><br><small>${ot.Operario_Asignado}</small>${setupInfo}</td>
                <td><strong>${estMin} min</strong></td>
                <td><span class="reloj-vivo" data-mfg-reloj="1" data-base="${ot.Tiempo_Real_Seg || 0}" data-inicio="${est === 'En Curso' ? ot.Fecha_Inicio_Real : ''}">${formatearMinSegMfg(seg)}</span></td>
                <td><strong>${est}</strong></td>
                <td style="white-space:nowrap;">${botones}</td>
            </tr>
        `;
    });
}

setInterval(() => {
    document.querySelectorAll("[data-mfg-reloj]").forEach(el => {
        const ini = el.getAttribute("data-inicio");
        if (!ini) return;
        const base = Number(el.getAttribute("data-base") || 0);
        const ms = new Date(ini.replace(" ", "T")).getTime();
        if (isNaN(ms)) return;
        el.textContent = formatearMinSegMfg(base + Math.max(0, Math.floor((Date.now() - ms) / 1000)));
    });
}, 1000);

async function iniciarCncMfg(idOT) {
    const ot = dataTallerMfg.ordenes_trabajo.find(x => x.ID_OT === idOT);
    const ejecutor = (!ot.Operario_Asignado || ot.Operario_Asignado === "Por Asignar") ? usuarioActual : ot.Operario_Asignado;
    const ahoraIso = new Date().toISOString().slice(0, 19).replace("T", " ");

    const res = await fetch(API_URL, {
        method: "POST",
        body: JSON.stringify({
            accion: "actualizar_estado_ot",
            idOT: idOT,
            usuario: usuarioActual,
            operarioAsignado: ejecutor,
            nuevoEstadoOT: "En Curso",
            fechaInicioReal: ahoraIso,
            motivoPausa: "",
            eventoTexto: `Iniciada en Manufactura CNC (${ejecutor})`
        })
    });
    const d = await res.json();
    if (!d.exito) return alert("🚫 " + d.error);
    await cargarManufactura(false);
}

async function pausarCncMfg(idOT) {
    const motivo = prompt("⏸️ Motivo de pausa (ej. Ajuste de offsets, Cambio de inserto, Lunch):");
    if (!motivo) return;
    const ot = dataTallerMfg.ordenes_trabajo.find(x => x.ID_OT === idOT);
    const seg = calcularSegundosMfg(ot);

    await fetch(API_URL, {
        method: "POST",
        body: JSON.stringify({
            accion: "actualizar_estado_ot",
            idOT: idOT,
            usuario: usuarioActual,
            nuevoEstadoOT: "Pausada",
            tiempoRealSeg: seg,
            motivoPausa: motivo.trim(),
            eventoTexto: `Pausada en Manufactura: ${motivo.trim()}`
        })
    });
    await cargarManufactura(false);
}

function abrirModalDelegarVolumen(idOT) {
    otMfgActivaId = idOT;
    document.getElementById("modalDelegarVolumen").style.display = "flex";
    document.getElementById("selOperadorApoyoCnc").innerHTML = generarOpcionesOperadores(dataTallerMfg, "", false);
}

async function confirmarDelegarVolumen() {
    const op = document.getElementById("selOperadorApoyoCnc").value;
    if (!op) return alert("⚠️ Selecciona un operador.");
    await fetch(API_URL, {
        method: "POST",
        body: JSON.stringify({
            accion: "delegar_lote_cnc_operador",
            idOT: otMfgActivaId,
            operadorApoyo: op,
            usuario: usuarioActual
        })
    });
    alert(`✅ Setup validado y lote transferido al operador ${op}.`);
    document.getElementById("modalDelegarVolumen").style.display = "none";
    await cargarManufactura(false);
}

function abrirModalCerrarCncMfg(idOT) {
    otMfgActivaId = idOT;
    const ot = dataTallerMfg.ordenes_trabajo.find(x => x.ID_OT === idOT);
    document.getElementById("modalCerrarCncMfg").style.display = "flex";
    document.getElementById("tituloCerrarCncMfg").textContent = `⏹️ Terminar ${ot.ID_OT} — ${ot.Pieza}`;
    document.getElementById("mfgBuenas").value = ot.Cantidad_Lote;
    document.getElementById("mfgScrap").value = 0;
}

async function confirmarCierreCncMfg() {
    const ot = dataTallerMfg.ordenes_trabajo.find(x => x.ID_OT === otMfgActivaId);
    const buenas = Number(document.getElementById("mfgBuenas").value || 0);
    const scrap = Number(document.getElementById("mfgScrap").value || 0);
    const seg = calcularSegundosMfg(ot);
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
            tiempoRealSeg: seg,
            fechaFinReal: ahoraIso,
            enviarACalidad: true,
            piezasAInspeccionar: buenas,
            eventoTexto: `Cerrada en Manufactura CNC: ${buenas} buenas, ${scrap} scrap`
        })
    });
    document.getElementById("modalCerrarCncMfg").style.display = "none";
    await cargarManufactura(false);
}

async function reportarParoCncMfg(idOT) {
    const ot = dataTallerMfg.ordenes_trabajo.find(x => x.ID_OT === idOT);
    const detalle = prompt(`🚨 PARO DE MÁQUINA EN ${ot.ID_OT} (${ot.Folio_OM})\n\nDescribe la falla o ajuste requerido:`);
    if (!detalle || !detalle.trim()) return;
    const huboScrap = confirm("¿Hubo pieza dañada (Scrap) que requiera validación de Ingeniería?");

    const tck = (dataTallerMfg.tickets_cad || []).find(t => String(t.Folio_OM).trim() === String(ot.Folio_OM).trim());
    const folioDis = tck && tck.Folio_Diseno ? String(tck.Folio_Diseno).trim() : "";

    await fetch(API_URL, {
        method: "POST",
        body: JSON.stringify({
            accion: "solicitar_soporte_urgente_maquina",
            folioOM: ot.Folio_OM,
            folioDiseno: folioDis,
            pasoInfo: `Paso ${ot.Numero_Paso} - ${ot.Pieza} (CNC)`,
            motivo: "Paro de Máquina CNC (Manufactura)",
            huboScrap: huboScrap,
            detalle: detalle.trim(),
            solicitante: usuarioActual
        })
    });
    alert("🚨 Ticket de Paro creado en tu bandeja de Paros de Máquina.");
    await cargarManufactura(false);
}

async function abrirPaqueteDisenoCnc(folioOM) {
    const tck = (dataTallerMfg.tickets_cad || []).find(t => String(t.Folio_OM).trim() === String(folioOM).trim());
    const folioDis = tck && tck.Folio_Diseno ? String(tck.Folio_Diseno).trim() : "";
    const res = await fetch(API_URL, {
        method: "POST",
        body: JSON.stringify({ accion: "listar_archivos_paquete_completo", folioDiseno: folioDis, folioOM: folioOM })
    });
    const d = await res.json();
    const todos = [...(d.archivosDiseno || []), ...(d.archivosOM || [])];
    if (todos.length === 0) return alert("📂 Esta orden no tiene archivos adjuntos todavía.");

    const listaStr = todos.map((a, idx) => `${idx + 1}. [${a.subcarpeta || a.carpeta}] ${a.nombre}`).join("\n");
    const selIdx = prompt(`📂 Archivos disponibles para ${folioOM}:\n\n${listaStr}\n\nEscribe el número del archivo que deseas abrir en el Visor:`);
    const n = parseInt(selIdx, 10);
    if (!isNaN(n) && n >= 1 && n <= todos.length) {
        abrirVisorArchivo(todos[n - 1].id, todos[n - 1].nombre);
    }
}

// =========================================================================
// 2. TICKETS DE PARO DE MÁQUINA (ATENDIDOS POR MANUFACTURA CNC)
// =========================================================================
function renderizarParosMfg() {
    const tbody = document.getElementById("tbodyParosMfg");
    const paros = (dataTallerMfg.tickets_internos_cad || []).filter(t =>
        String(t.Prioridad || "") === "PARO DE MÁQUINA" || String(t.Estado || "").includes("Paro de Máquina")
    );

    const activos = paros.filter(p => p.Estado !== "Retrabajo Temporal Liberado" && p.Estado !== "Entregado / Cerrado");
    document.getElementById("badgeCountParosMfg").textContent = activos.length;

    if (paros.length === 0) {
        tbody.innerHTML = "<tr><td colspan='7'>✅ Sin tickets de paro de máquina registrados.</td></tr>";
        return;
    }

    tbody.innerHTML = "";
    [...paros].reverse().forEach(p => {
        const resuelto = p.Estado === "Retrabajo Temporal Liberado" || p.Estado === "Entregado / Cerrado";
        tbody.innerHTML += `
            <tr style="${!resuelto ? 'background:#fef2f2;' : ''}">
                <td><strong>${p.ID_Ticket_Int}</strong></td>
                <td>${p.Solicitante}</td>
                <td><strong>${p.Titulo_Pieza}</strong></td>
                <td>${p.Folio_Diseno ? `<span class="badge bg-corto">${p.Folio_Diseno}</span>` : "Sin diseño"}</td>
                <td><strong>${p.Hubo_Scrap || "No"}</strong></td>
                <td><span class="badge ${resuelto ? 'bg-ok' : 'bg-err'}">${p.Estado}</span></td>
                <td><button type="button" class="btn ${resuelto ? 'btn-gris' : 'btn-rojo'}" onclick="abrirModalParoMfg('${p.ID_Ticket_Int}')">🛠️ ${resuelto ? 'Ver Detalle' : 'Atender Paro'}</button></td>
            </tr>
        `;
    });
}

async function abrirModalParoMfg(idTck) {
    const p = (dataTallerMfg.tickets_internos_cad || []).find(x => String(x.ID_Ticket_Int).trim() === String(idTck).trim());
    if (!p) return;
    paroActivoMfg = p;

    document.getElementById("modalAtenderParoMfg").style.display = "flex";
    document.getElementById("tituloParoMfg").textContent = `🚨 Paro de Máquina: ${p.ID_Ticket_Int}`;
    document.getElementById("infoParoMfg").innerHTML = `<strong>Reportó:</strong> ${p.Solicitante} | <strong>¿Hubo Scrap?:</strong> ${p.Hubo_Scrap || "No"}<br><strong>Detalle:</strong> ${p.Descripcion}`;
    document.getElementById("chatParoMfg").innerHTML = formatearChatBurbujas(p.Comentarios_Chat || "");
    document.getElementById("txtIndicacionesRescateMfg").value = "";

    actualizarBotonesPuenteParoMfg();
    await cargarArchivosRescateParoMfg();
}

function actualizarBotonesPuenteParoMfg() {
    if (!paroActivoMfg || !paroActivoMfg.Folio_Diseno) {
        document.getElementById("btnAbrirPuenteParoMfg").style.display = "none";
        document.getElementById("btnSyncPuenteParoMfg").style.display = "none";
        return;
    }
    const dis = (dataTallerMfg.disenos_cad || []).find(d => String(d.Folio_Diseno).trim() === String(paroActivoMfg.Folio_Diseno).trim());
    const bloqMio = dis && String(dis.Estado_Bloqueo) === "Bloqueado" && String(dis.Usuario_Bloqueo) === usuarioActual;
    document.getElementById("btnAbrirPuenteParoMfg").style.display = bloqMio ? "none" : "inline-block";
    document.getElementById("btnSyncPuenteParoMfg").style.display = bloqMio ? "inline-block" : "none";
}

async function abrirPuenteParoMfg() {
    if (!window.showDirectoryPicker) return alert("⚠️ Usa Chrome o Edge para abrir en C:\\CarpetaPuente.");
    const folioDis = paroActivoMfg.Folio_Diseno;
    alert(`📂 Selecciona tu carpeta local C:\\CarpetaPuente para descargar "${folioDis}".`);
    let dirPuente;
    try { dirPuente = await window.showDirectoryPicker({ mode: "readwrite" }); } catch (e) { return; }

    const resBloq = await fetch(API_URL, {
        method: "POST",
        body: JSON.stringify({ accion: "checkout_diseno_cad", folioDiseno: folioDis, usuario: usuarioActual })
    });
    const dBloq = await resBloq.json();
    if (!dBloq.exito) return alert("❌ " + dBloq.error);

    const dirFolio = await dirPuente.getDirectoryHandle(folioDis, { create: true });
    const subs = {};
    for (const s of ["CAD_CAM", "POSTPROCESADOS", "PLANOS", "OTROS"]) {
        subs[s] = await dirFolio.getDirectoryHandle(s, { create: true });
    }
    const resList = await fetch(API_URL, { method: "POST", body: JSON.stringify({ accion: "listar_archivos_diseno", folioDiseno: folioDis }) });
    const dList = await resList.json();
    for (const arch of (dList.archivos || [])) {
        const rF = await fetch(API_URL, { method: "POST", body: JSON.stringify({ accion: "descargar_archivo_drive", fileId: arch.id }) });
        const dF = await rF.json();
        if (dF.exito) {
            const bytes = Uint8Array.from(atob(dF.base64), c => c.charCodeAt(0));
            const fh = await subs[arch.subcarpeta].getFileHandle(dF.nombre, { create: true });
            const w = await fh.createWritable();
            await w.write(bytes);
            await w.close();
        }
    }
    await cargarManufactura(true);
    actualizarBotonesPuenteParoMfg();
    alert(`📂 Diseño ${folioDis} listo en C:\\CarpetaPuente\\${folioDis}.`);
}

async function sincronizarPuenteParoMfg() {
    const folioDis = paroActivoMfg.Folio_Diseno;
    alert(`📂 Selecciona tu carpeta local C:\\CarpetaPuente para subir los cambios de "${folioDis}".`);
    let dirPuente;
    try { dirPuente = await window.showDirectoryPicker({ mode: "readwrite" }); } catch (e) { return; }

    const dirFolio = await dirPuente.getDirectoryHandle(folioDis, { create: false });
    for (const sub of ["CAD_CAM", "POSTPROCESADOS", "PLANOS", "OTROS"]) {
        await fetch(API_URL, { method: "POST", body: JSON.stringify({ accion: "preparar_sobrescritura_diseno", folioDiseno: folioDis, subcarpeta: sub }) });
        let subH;
        try { subH = await dirFolio.getDirectoryHandle(sub, { create: false }); } catch (e) { continue; }
        for await (const entry of subH.values()) {
            if (entry.kind === "file") {
                const f = await entry.getFile();
                if (f.name.startsWith("~$") || f.name.endsWith(".lck")) continue;
                const b64 = await new Promise(res => { const r = new FileReader(); r.onload = () => res(r.result.split(",")[1]); r.readAsDataURL(f); });
                await fetch(API_URL, {
                    method: "POST",
                    body: JSON.stringify({ accion: "subir_archivo_diseno_pdm", folioDiseno: folioDis, subcarpeta: sub, archivo: { nombre: f.name, tipo: f.type, base64: b64 } })
                });
            }
        }
    }
    try { await dirPuente.removeEntry(folioDis, { recursive: true }); } catch (e) { }
    await fetch(API_URL, { method: "POST", body: JSON.stringify({ accion: "checkin_diseno_cad", folioDiseno: folioDis, usuario: usuarioActual }) });
    await cargarManufactura(true);
    actualizarBotonesPuenteParoMfg();
    await cargarArchivosRescateParoMfg();
    alert("✅ Diseño sincronizado y desbloqueado.");
}

async function cargarArchivosRescateParoMfg() {
    const sel = document.getElementById("selArchivoRescateMfg");
    const folioDis = paroActivoMfg ? paroActivoMfg.Folio_Diseno : "";
    if (!folioDis) {
        sel.innerHTML = `<option value="RESCATE_EN_PIE_MAQUINA" data-nombre="Ajuste_Directo_CNC.nc">⚙️ Ajuste Directo en Pie de Máquina</option>`;
        return;
    }
    const res = await fetch(`${API_URL}?silencioso=1`, {
        method: "POST",
        body: JSON.stringify({ accion: "listar_archivos_diseno", folioDiseno: folioDis })
    });
    const data = await res.json();
    const archivos = (data.archivos || []).filter(a => a.subcarpeta === "POSTPROCESADOS" || a.subcarpeta === "PLANOS");
    sel.innerHTML = `<option value="RESCATE_EN_PIE_MAQUINA" data-nombre="Ajuste_Directo_CNC.nc">⚙️ Ajuste Directo en Pie de Máquina</option>` +
        archivos.map(a => `<option value="${a.url}" data-nombre="${a.nombre}">⚙️ [${a.subcarpeta}] ${a.nombre}</option>`).join("");
}

async function liberarRescateParoMfg() {
    if (!paroActivoMfg) return;
    const matchOm = String(paroActivoMfg.Titulo_Pieza || paroActivoMfg.Descripcion).match(/OM-2026-\d+/);
    const folioOM = matchOm ? matchOm[0] : "";
    const sel = document.getElementById("selArchivoRescateMfg");
    const archivoUrl = sel.value === "RESCATE_EN_PIE_MAQUINA" ? "" : sel.value;
    const archivoNombre = sel.options[sel.selectedIndex].getAttribute("data-nombre") || "Rescate_CNC";
    const mensaje = document.getElementById("txtIndicacionesRescateMfg").value.trim();
    if (!mensaje) return alert("⚠️ Escribe las indicaciones de rescate.");

    const res = await fetch(API_URL, {
        method: "POST",
        body: JSON.stringify({
            accion: "entregar_retrabajo_urgente_cad",
            idTicket: paroActivoMfg.ID_Ticket_Int,
            folioOM: folioOM,
            usuario: usuarioActual,
            archivoUrl: archivoUrl,
            archivoNombre: archivoNombre,
            mensaje: mensaje
        })
    });
    const data = await res.json();
    if (data.exito) {
        alert(data.requiereIng ? "🔍 Rescate enviado a validación de Ingeniería (por Scrap)." : "⚡ ¡Rescate liberado para continuar maquinado!");
        document.getElementById("modalAtenderParoMfg").style.display = "none";
        await cargarManufactura(true);
    }
}

// =========================================================================
// 3. MANTENIMIENTO DE MÁQUINAS
// =========================================================================
document.getElementById("formMantMaquina").addEventListener("submit", async function (e) {
    e.preventDefault();
    await fetch(API_URL, {
        method: "POST",
        body: JSON.stringify({
            accion: "registrar_mantenimiento_maquina",
            maquina: document.getElementById("mantMaquina").value.trim(),
            tipoMaquina: document.getElementById("mantTipoMaq").value,
            estadoSemaforo: document.getElementById("mantSemaforo").value,
            tipoServicio: document.getElementById("mantTipoServicio").value,
            proximoServicio: document.getElementById("mantProximo").value,
            descripcion: document.getElementById("mantDesc").value.trim(),
            usuario: usuarioActual
        })
    });
    document.getElementById("formMantMaquina").reset();
    alert("✅ Reporte de mantenimiento registrado.");
    await cargarManufactura(false);
});

function renderizarMantenimientoMfg() {
    const tbody = document.getElementById("tbodyMantenimiento");
    const lista = dataTallerMfg.mantenimiento_maquinas || [];
    tbody.innerHTML = lista.length ? "" : "<tr><td colspan='9'>Sin reportes de mantenimiento registrados.</td></tr>";

    [...lista].reverse().forEach(m => {
        const sem = String(m.Estado_Semaforo || "Operativa");
        const cls = sem.includes("Operativa") ? "bg-ok" : (sem.includes("Próximo") ? "bg-volumen" : "bg-err");
        tbody.innerHTML += `
            <tr>
                <td><strong>${m.ID_Mant}</strong></td>
                <td>${m.Fecha_Registro}</td>
                <td><strong>${m.Maquina}</strong></td>
                <td>${m.Tipo_Maquina}</td>
                <td><span class="badge ${cls}">${sem}</span></td>
                <td>${m.Tipo_Servicio}</td>
                <td>${m.Descripcion}</td>
                <td>${m.Responsable}</td>
                <td>${m.Proximo_Servicio ? String(m.Proximo_Servicio).split("T")[0] : "-"}</td>
            </tr>
        `;
    });
}

// =========================================================================
// 4. COORDINACIÓN DE ENSAMBLES Y ÓRDENES MULTI-PASO
// =========================================================================
function renderizarEnsamblesMfg() {
    const tbody = document.getElementById("tbodyEnsamblesMfg");
    const ordenes = (dataTallerMfg.ordenes || []).filter(o => !String(o.Estado_General || "").includes("CANCELADA") && !String(o.Estado_General || "").includes("Entregado a Cliente"));
    const ots = (dataTallerMfg.ordenes_trabajo || []).filter(x => x.Estado_OT !== "Cancelada");

    tbody.innerHTML = ordenes.length ? "" : "<tr><td colspan='5'>No hay órdenes activas en proceso.</td></tr>";
    [...ordenes].reverse().forEach(o => {
        const pasosOm = ots.filter(x => String(x.Folio_OM).trim() === String(o.Folio_OM).trim())
            .sort((a, b) => Number(a.Numero_Paso || 1) - Number(b.Numero_Paso || 1));

        const desglose = pasosOm.length
            ? pasosOm.map(p => {
                const icon = p.Estado_OT === "Terminada" ? "✅" : (p.Estado_OT === "En Curso" ? "⚙️" : "⏳");
                return `${icon} <strong>Paso ${p.Numero_Paso} (${p.Tipo_Operacion}):</strong> ${p.Pieza} — <em>${p.Estado_OT}</em> (${p.Operario_Asignado})`;
            }).join("<br>")
            : `<span style="color:#64748b;">Aún sin OTs generadas en Planeación</span>`;

        tbody.innerHTML += `
            <tr>
                <td><strong>${o.Folio_OM}</strong></td>
                <td><strong>${o.Cliente}</strong><br><small>${o.Proyecto_Descripcion}</small></td>
                <td><strong>${o.Cantidad_Piezas}</strong></td>
                <td style="font-size:12px;">${desglose}</td>
                <td><span class="badge bg-corto">${o.Estado_General}</span></td>
            </tr>
        `;
    });
}

cargarManufactura(true);