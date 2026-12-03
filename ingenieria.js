const usuarioActual = JSON.parse(sessionStorage.getItem("sesionTaller")).nombre;
let ticketRevActivo = null;
let dirHandleTemporal = null;
let reqEnResolucion = null;
let ordenesCacheIng = [];
let ultimoPaqueteTodoIng = null;

function obtenerEstadoTicket(t) { return String(t.Estado_CAD || t.Estado || "").trim(); }
function obtenerDescripcionTicket(t) { return t.Descripcion_Trabajo || t.Descripcion || ""; }
function obtenerFechaEntregaTicket(t) {
    const f = t.Fecha_Entrega || t.Fecha_Entrega_Solicitada || t.Fecha_Entrega_Cliente || "";
    return String(f).split("T")[0];
}

function base64AArrayBuffer(base64) {
    const binaryString = atob(base64);
    const bytes = new Uint8Array(binaryString.length);
    for (let i = 0; i < binaryString.length; i++) bytes[i] = binaryString.charCodeAt(i);
    return bytes.buffer;
}

function archivoABase64(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve({ nombre: file.name, tipo: file.type || "application/octet-stream", base64: reader.result.split(",")[1] });
        reader.onerror = reject;
        reader.readAsDataURL(file);
    });
}

async function descargarArchivoDirectoIng(fileId) {
    try {
        const res = await fetch(API_URL, {
            method: "POST",
            body: JSON.stringify({ accion: "descargar_archivo_drive", fileId: fileId })
        });
        const data = await res.json();
        if (!data.exito) throw new Error(data.error);

        const byteChars = atob(data.base64);
        const byteNums = new Array(byteChars.length);
        for (let i = 0; i < byteChars.length; i++) byteNums[i] = byteChars.charCodeAt(i);
        const blob = new Blob([new Uint8Array(byteNums)], { type: data.tipo });

        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = data.nombre;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
    } catch (e) {
        alert("⚠️ Error al descargar archivo: " + e.message);
    }
}

async function descargarPorUrlIng(url) {
    const match = String(url || "").match(/[-\w]{25,}/);
    if (!match) return alert("⚠️ Archivo no disponible.");
    await descargarArchivoDirectoIng(match[0]);
}

async function inicializarIngenieria(forzar = false) {
    const tbodyIng = document.getElementById("tablaTicketsIng");
    const tbodyCtrl = document.getElementById("tablaControlReq");
    try {
        const todo = await cargarTodoTaller(forzar);
        ultimoPaqueteTodoIng = todo;
        ordenesCacheIng = todo.ordenes || [];
        mostrarBannerEcoGlobal(ordenesCacheIng, "Ingenieria", usuarioActual, () => inicializarIngenieria(true));

        renderizarTicketsIngenieria(todo.tickets_cad);
        renderizarControlRequisiciones(todo.requisiciones);
    } catch (e) {
        tbodyIng.innerHTML = "<tr><td colspan='7'>⚠️ Error cargando datos: " + e.message + "</td></tr>";
        tbodyCtrl.innerHTML = "<tr><td colspan='8'>⚠️ Error cargando datos: " + e.message + "</td></tr>";
    }
}

function renderizarTicketsIngenieria(tickets) {
    const tbody = document.getElementById("tablaTicketsIng");
    const enRevision = (tickets || []).filter(t => {
        const est = obtenerEstadoTicket(t);
        return est === "En Revisión Ingeniería" || est === "En Edición Ingeniería";
    });

    if (enRevision.length === 0) {
        tbody.innerHTML = "<tr><td colspan='7'>✅ No hay paquetes pendientes de revisión técnica.</td></tr>";
        return;
    }

    tbody.innerHTML = "";
    enRevision.forEach(t => {
        const est = obtenerEstadoTicket(t);
        const enEdicion = est === "En Edición Ingeniería";
        const om = ordenesCacheIng.find(o => String(o.Folio_OM).trim() === String(t.Folio_OM).trim());
        const cliente = om ? om.Cliente : "-";
        const desc = om ? om.Proyecto_Descripcion : obtenerDescripcionTicket(t);
        const entrega = om ? String(om.Fecha_Entrega).split("T")[0] : obtenerFechaEntregaTicket(t);
        const badgeDis = t.Folio_Diseno ? `<div style="margin-top:3px;"><span class="badge" style="background:#ccfbf1;color:#115e59;">📁 ${t.Folio_Diseno}</span></div>` : "";

        const tr = document.createElement("tr");
        tr.innerHTML = `
            <td><strong>${t.ID_Ticket}</strong>${badgeDis}</td>
            <td>${t.Folio_OM}</td>
            <td><strong>${cliente}</strong></td>
            <td style="white-space:pre-wrap;">${desc}</td>
            <td>${entrega}</td>
            <td><span class="badge ${enEdicion ? 'bg-edit' : 'bg-rev'}">${est}</span></td>
            <td><button class="btn" onclick='abrirRevision(${JSON.stringify(t)})'>Revisar Paquete</button></td>
        `;
        tbody.appendChild(tr);
    });
}

async function abrirRevision(ticket) {
    ticketRevActivo = ticket;
    const folioDis = String(ticket.Folio_Diseno || "").trim();

    document.getElementById("panelRevision").style.display = "block";
    document.getElementById("tituloRevActivo").textContent = `Revisando ${ticket.ID_Ticket} (${ticket.Folio_OM})${folioDis ? ` — Diseño PDM: ${folioDis}` : ""}`;
    document.getElementById("txtObservacionesIng").value = "";

    const enEdicion = obtenerEstadoTicket(ticket) === "En Edición Ingeniería";
    const inputCheckIn = document.getElementById("archivosCheckIn");

    if (folioDis) {
        document.getElementById("btnCheckOut").textContent = `📥 Bloquear ${folioDis} y Descargar a C:\\CarpetaPuente`;
        document.getElementById("btnCheckIn").textContent = `📤 Liberar ${folioDis} y Sobrescribir desde C:\\CarpetaPuente`;
        document.getElementById("btnCheckOut").style.display = enEdicion ? "none" : "inline-block";
        inputCheckIn.style.display = "none";
        document.getElementById("btnCheckIn").style.display = enEdicion ? "inline-block" : "none";
        document.getElementById("msgCheckOut").textContent = enEdicion
            ? `🔒 Diseño ${folioDis} bloqueado por Ingeniería en C:\\CarpetaPuente. Al terminar presiona el botón verde para sobrescribir y desbloquear.`
            : "";
    } else {
        document.getElementById("btnCheckOut").textContent = "📥 Check-Out: Extraer Archivos a Carpeta Temporal";
        document.getElementById("btnCheckIn").textContent = "📤 Check-In: Subir Corregidos y Liberar";
        document.getElementById("btnCheckOut").style.display = enEdicion ? "none" : "inline-block";
        inputCheckIn.style.display = enEdicion ? "inline-block" : "none";
        document.getElementById("btnCheckIn").style.display = enEdicion ? "inline-block" : "none";
        document.getElementById("msgCheckOut").textContent = enEdicion
            ? "⚠️ Este paquete está en Check-Out. Sube los archivos corregidos desde tu carpeta temporal para liberarlo."
            : "";
    }

    cancelarEdicionRevReq();
    renderizarTablasDetalleDesdeCache();
    document.getElementById("panelRevision").scrollIntoView({ behavior: "smooth" });
    await cargarArchivosPaqueteUnificado(ticket);
}

function renderizarTablasDetalleDesdeCache() {
    if (!ultimoPaqueteTodoIng || !ticketRevActivo) return;
    const pasos = (ultimoPaqueteTodoIng.operaciones_cam || []).filter(p => p.Folio_OM === ticketRevActivo.Folio_OM);
    const reqs = (ultimoPaqueteTodoIng.requisiciones || []).filter(r => r.Folio_OM === ticketRevActivo.Folio_OM);

    const tbodyCam = document.getElementById("revTablaCam");
    tbodyCam.innerHTML = pasos.length ? "" : "<tr><td colspan='6'>Sin operaciones registradas.</td></tr>";
    pasos.forEach(p => {
        const tipoOp = p.Tipo_Operacion || "CNC";
        const btnDoc1 = p.Archivo_Hoja_Taller
            ? `<button type="button" class="btn btn-gris" onclick="descargarPorUrlIng('${p.Archivo_Hoja_Taller}')">${tipoOp === 'CNC' ? '📄 Descargar Hoja' : '📐 Descargar Plano/Ref'}</button>`
            : `<span style="color:#94a3b8; font-size:12px;">Sin plano (${tipoOp})</span>`;
        const btnDoc2 = (tipoOp === "CNC" && p.Archivo_Programa_NC)
            ? `<button type="button" class="btn btn-gris" onclick="descargarPorUrlIng('${p.Archivo_Programa_NC}')">⚙️ Descargar NC</button>`
            : `<span style="color:#94a3b8; font-size:12px;">N/A (${tipoOp})</span>`;

        tbodyCam.innerHTML += `<tr>
            <td><strong>[${tipoOp}]</strong> ${p.Pieza}</td>
            <td>Paso ${p.Numero_Paso}</td>
            <td>${btnDoc1}</td>
            <td>${btnDoc2}</td>
            <td>${p.Tiempo_Estimado_Min} min</td>
            <td>${p.Comentarios || ""}</td>
        </tr>`;
    });

    const tbodyReq = document.getElementById("revTablaReq");
    tbodyReq.innerHTML = reqs.length ? "" : "<tr><td colspan='6'>Sin requisiciones de material.</td></tr>";
    reqs.forEach(r => {
        tbodyReq.innerHTML += `<tr>
            <td>${r.ID_Req}</td>
            <td>${r.Material}</td>
            <td>${r.Medidas_Bruto}</td>
            <td>${r.Cantidad}</td>
            <td>${r.Comentarios || ""}</td>
            <td style="white-space:nowrap;">
                <button class="btn btn-naranja" onclick='prepararEdicionRevReq(${JSON.stringify(r)})'>✏️</button>
                <button class="btn btn-rojo" onclick="eliminarRevReq('${r.ID_Req}')">🗑️</button>
            </td>
        </tr>`;
    });
}

async function cargarArchivosPaqueteUnificado(ticket) {
    const box = document.getElementById("listaArchivosPaqueteIng");
    const folioDis = String(ticket.Folio_Diseno || "").trim();
    box.innerHTML = "⏳ Listando archivos técnicos del paquete...";

    try {
        const res = await fetch(API_URL, {
            method: "POST",
            body: JSON.stringify({
                accion: "listar_archivos_paquete_completo",
                folioDiseno: folioDis,
                folioOM: ticket.Folio_OM
            })
        });
        const data = await res.json();
        const archDis = data.archivosDiseno || [];
        const archOm = (data.archivosOM || []).filter(a => a.carpeta !== "CAM_Hojas_NC");

        let html = "";

        if (folioDis) {
            html += `<div style="margin-bottom:10px;"><strong>📁 Bóveda PDM Vinculada (${folioDis}) — Descarga Directa:</strong>`;
            if (archDis.length === 0) {
                html += ` <span style="color:#64748b;">(Sin archivos en las subcarpetas aún)</span>`;
            } else {
                ["CAD_CAM", "PLANOS", "POSTPROCESADOS", "OTROS"].forEach(sub => {
                    const listaSub = archDis.filter(a => a.subcarpeta === sub);
                    if (listaSub.length > 0) {
                        html += `<div style="margin-top:6px;"><strong>${sub}:</strong> ` +
                            listaSub.map(a => `<button type="button" class="btn btn-gris" style="margin:2px 4px; padding:4px 9px;" onclick="descargarArchivoDirectoIng('${a.id}')">⬇️ ${a.nombre}</button>`).join("") +
                            `</div>`;
                    }
                });
            }
            html += `</div>`;
        }

        if (archOm.length > 0) {
            html += `<div><strong>📎 Archivos Adjuntos de la Orden (${ticket.Folio_OM}):</strong><br>` +
                archOm.map(a => `<button type="button" class="btn btn-gris" style="margin:4px 6px 0 0;" onclick="descargarArchivoDirectoIng('${a.id}')">⬇️ ${a.nombre} (${a.carpeta})</button>`).join("") +
                `</div>`;
        }

        box.innerHTML = html || "📁 Sin archivos adjuntos en este paquete.";
    } catch (e) {
        box.innerHTML = "⚠️ Error listando archivos: " + e.message;
    }
}

async function hacerCheckOut() {
    if (!window.showDirectoryPicker) {
        return alert("⚠️ Tu navegador no soporta carpetas locales directas. Usa Google Chrome o Microsoft Edge.");
    }
    const folioDis = String(ticketRevActivo.Folio_Diseno || "").trim();

    try {
        if (folioDis) {
            alert(`📂 Selecciona tu carpeta local:\n\nC:\\CarpetaPuente\n\nSe bloqueará "${folioDis}" a tu nombre y se descargarán sus 4 subcarpetas adentro.`);
        } else {
            alert("Selecciona o crea una carpeta vacía en tu PC donde se descargarán los archivos de Inventor para editar.");
        }

        dirHandleTemporal = await window.showDirectoryPicker({ mode: "readwrite" });

        const btn = document.getElementById("btnCheckOut");
        btn.disabled = true;
        btn.textContent = "⏳ Bloqueando y descargando...";

        const res = await fetch(API_URL, {
            method: "POST",
            body: JSON.stringify({
                accion: "checkout_ingenieria",
                idTicket: ticketRevActivo.ID_Ticket,
                folioOM: ticketRevActivo.Folio_OM,
                folioDiseno: folioDis,
                usuario: usuarioActual
            })
        });
        const data = await res.json();
        if (!data.exito) throw new Error(data.error);

        if (folioDis) {
            const dirFolio = await dirHandleTemporal.getDirectoryHandle(folioDis, { create: true });
            const subsHandles = {};
            for (const s of ["CAD_CAM", "POSTPROCESADOS", "PLANOS", "OTROS"]) {
                subsHandles[s] = await dirFolio.getDirectoryHandle(s, { create: true });
            }

            const resList = await fetch(API_URL, {
                method: "POST",
                body: JSON.stringify({ accion: "listar_archivos_diseno", folioDiseno: folioDis })
            });
            const dataList = await resList.json();
            const archivos = dataList.archivos || [];

            for (const arch of archivos) {
                const resFile = await fetch(API_URL, {
                    method: "POST",
                    body: JSON.stringify({ accion: "descargar_archivo_drive", fileId: arch.id })
                });
                const dataFile = await resFile.json();
                const fileHandle = await subsHandles[arch.subcarpeta].getFileHandle(arch.nombre, { create: true });
                const writable = await fileHandle.createWritable();
                await writable.write(base64AArrayBuffer(dataFile.base64));
                await writable.close();
            }

            alert(`✅ Diseño ${folioDis} bloqueado a tu nombre y descargado en C:\\CarpetaPuente\\${folioDis}.`);
            document.getElementById("btnCheckOut").style.display = "none";
            document.getElementById("btnCheckIn").style.display = "inline-block";
            document.getElementById("msgCheckOut").textContent = `🔒 Diseño ${folioDis} bloqueado por Ingeniería. Al terminar presiona Check-In para sobrescribir y liberar.`;
        } else {
            for (const arch of data.archivos) {
                const fileHandle = await dirHandleTemporal.getFileHandle(arch.nombre, { create: true });
                const writable = await fileHandle.createWritable();
                await writable.write(base64AArrayBuffer(arch.base64));
                await writable.close();
            }

            alert(`✅ Check-Out completado. Se guardaron ${data.archivos.length} archivos en tu carpeta seleccionada y quedaron bloqueados.`);
            document.getElementById("btnCheckOut").style.display = "none";
            document.getElementById("archivosCheckIn").style.display = "inline-block";
            document.getElementById("btnCheckIn").style.display = "inline-block";
            document.getElementById("msgCheckOut").textContent = "🔒 Archivos en edición local. Selecciona los archivos corregidos arriba y presiona Check-In al terminar.";
        }

        invalidarCacheMemoriaLocal();
        await inicializarIngenieria(true);
    } catch (e) {
        if (e.name !== "AbortError") alert("⚠️ Error en Check-Out: " + e.message);
    } finally {
        document.getElementById("btnCheckOut").disabled = false;
    }
}

async function hacerCheckIn() {
    const folioDis = String(ticketRevActivo.Folio_Diseno || "").trim();
    const btn = document.getElementById("btnCheckIn");
    const msg = document.getElementById("msgCheckOut");
    btn.disabled = true;

    try {
        if (folioDis) {
            if (!dirHandleTemporal) {
                alert(`📂 Selecciona tu carpeta local:\n\nC:\\CarpetaPuente\n\nPara leer "${folioDis}" y sobrescribir el servidor.`);
                dirHandleTemporal = await window.showDirectoryPicker({ mode: "readwrite" });
            }

            const dirFolio = await dirHandleTemporal.getDirectoryHandle(folioDis, { create: false });

            for (const sub of ["CAD_CAM", "POSTPROCESADOS", "PLANOS", "OTROS"]) {
                msg.textContent = `🧹 Limpiando subcarpeta remota ${sub}...`;
                await fetch(API_URL, {
                    method: "POST",
                    body: JSON.stringify({ accion: "preparar_sobrescritura_diseno", folioDiseno: folioDis, subcarpeta: sub })
                });

                let subHandle;
                try {
                    subHandle = await dirFolio.getDirectoryHandle(sub, { create: false });
                } catch (eSub) { continue; }

                for await (const entry of subHandle.values()) {
                    if (entry.kind === "file") {
                        const file = await entry.getFile();
                        msg.textContent = `⬆️ Subiendo a ${sub}: ${file.name}...`;
                        const fileObj = await archivoABase64(file);
                        await fetch(API_URL, {
                            method: "POST",
                            body: JSON.stringify({
                                accion: "subir_archivo_diseno_pdm",
                                folioDiseno: folioDis,
                                subcarpeta: sub,
                                archivo: fileObj
                            })
                        });
                    }
                }
            }

            try { await dirHandleTemporal.removeEntry(folioDis, { recursive: true }); } catch (eDel) { }

            await fetch(API_URL, {
                method: "POST",
                body: JSON.stringify({
                    accion: "checkin_ingenieria_completado",
                    idTicket: ticketRevActivo.ID_Ticket,
                    folioOM: ticketRevActivo.Folio_OM,
                    folioDiseno: folioDis,
                    usuario: usuarioActual
                })
            });

            alert(`✅ Check-In completado. La carpeta ${folioDis} fue sobrescrita y desbloqueada.`);
            btn.style.display = "none";
            document.getElementById("btnCheckOut").style.display = "inline-block";
            msg.textContent = "";
        } else {
            const input = document.getElementById("archivosCheckIn");
            const archivos = input.files;
            if (archivos.length === 0) {
                btn.disabled = false;
                return alert("⚠️ Selecciona los archivos corregidos antes de hacer Check-In.");
            }

            for (let i = 0; i < archivos.length; i++) {
                msg.textContent = `⏳ Subiendo archivo corregido ${i + 1} de ${archivos.length}: ${archivos[i].name}...`;
                const fileObj = await archivoABase64(archivos[i]);
                const res = await fetch(API_URL, {
                    method: "POST",
                    body: JSON.stringify({
                        accion: "subir_archivo_diseno_individual",
                        folioOM: ticketRevActivo.Folio_OM,
                        archivo: fileObj
                    })
                });
                const data = await res.json();
                if (!data.exito) throw new Error(data.error);
            }

            await fetch(API_URL, {
                method: "POST",
                body: JSON.stringify({
                    accion: "checkin_ingenieria_completado",
                    idTicket: ticketRevActivo.ID_Ticket,
                    folioOM: ticketRevActivo.Folio_OM
                })
            });

            if (dirHandleTemporal) {
                try {
                    for await (const entry of dirHandleTemporal.values()) {
                        if (entry.kind === "file") await dirHandleTemporal.removeEntry(entry.name);
                    }
                } catch (errClean) { }
            }

            alert("✅ Check-In completado. Archivos actualizados y paquete liberado.");
            input.value = "";
            input.style.display = "none";
            btn.style.display = "none";
            document.getElementById("btnCheckOut").style.display = "inline-block";
            msg.textContent = "";
        }

        invalidarCacheMemoriaLocal();
        await cargarArchivosPaqueteUnificado(ticketRevActivo);
        await inicializarIngenieria(true);
    } catch (e) {
        if (e.name !== "AbortError") alert("⚠️ Error en Check-In: " + e.message);
    } finally {
        btn.disabled = false;
    }
}

async function cargarDetallesRevision() {
    invalidarCacheMemoriaLocal();
    ultimoPaqueteTodoIng = await cargarTodoTaller(true);
    renderizarTablasDetalleDesdeCache();
}

function prepararEdicionRevReq(r) {
    document.getElementById("revEditReqId").value = r.ID_Req;
    document.getElementById("revReqMaterial").value = r.Material;
    document.getElementById("revReqMedidas").value = r.Medidas_Bruto;
    document.getElementById("revReqCantidad").value = r.Cantidad;
    document.getElementById("revReqComentarios").value = r.Comentarios || "";
    document.getElementById("btnGuardarRevReq").textContent = "💾 Actualizar";
    document.getElementById("btnGuardarRevReq").className = "btn btn-naranja";
    document.getElementById("btnCancelarRevReq").style.display = "inline-block";
}

function cancelarEdicionRevReq() {
    document.getElementById("formRevReq").reset();
    document.getElementById("revEditReqId").value = "";
    document.getElementById("btnGuardarRevReq").textContent = "➕ Agregar Material";
    document.getElementById("btnGuardarRevReq").className = "btn";
    document.getElementById("btnCancelarRevReq").style.display = "none";
}

document.getElementById("formRevReq").addEventListener("submit", async function (e) {
    e.preventDefault();
    const idEditar = document.getElementById("revEditReqId").value;
    const btn = document.getElementById("btnGuardarRevReq");
    btn.disabled = true;

    await fetch(API_URL, {
        method: "POST",
        body: JSON.stringify({
            accion: idEditar ? "editar_requisicion" : "agregar_requisicion",
            idReq: idEditar,
            folioOM: ticketRevActivo.Folio_OM,
            material: document.getElementById("revReqMaterial").value.trim(),
            medidas: document.getElementById("revReqMedidas").value.trim(),
            cantidad: document.getElementById("revReqCantidad").value,
            comentarios: document.getElementById("revReqComentarios").value.trim()
        })
    });
    cancelarEdicionRevReq();
    btn.disabled = false;
    await cargarDetallesRevision();
});

async function eliminarRevReq(idReq) {
    if (!confirm("¿Eliminar esta requisición?")) return;
    await fetch(API_URL, { method: "POST", body: JSON.stringify({ accion: "eliminar_requisicion", idReq }) });
    await cargarDetallesRevision();
}

async function aprobarPaquete() {
    if (obtenerEstadoTicket(ticketRevActivo) === "En Edición Ingeniería") {
        return alert("⚠️ Primero debes hacer Check-In para liberar el diseño bloqueado antes de aprobar el paquete.");
    }
    if (!confirm(`¿Confirmas aprobar técnicamente el paquete ${ticketRevActivo.Folio_OM} y liberarlo a Planeación?`)) return;
    const btn = document.getElementById("btnAprobarIng");
    btn.disabled = true;
    btn.textContent = "Liberando...";

    await fetch(API_URL, {
        method: "POST",
        body: JSON.stringify({
            accion: "aprobar_ingenieria",
            idTicket: ticketRevActivo.ID_Ticket,
            folioOM: ticketRevActivo.Folio_OM
        })
    });
    alert(`✅ Paquete ${ticketRevActivo.Folio_OM} aprobado y enviado a Planeación.`);
    document.getElementById("panelRevision").style.display = "none";
    btn.disabled = false;
    btn.textContent = "✅ Aprobar Paquete y Liberar a Planeación";
    invalidarCacheMemoriaLocal();
    await inicializarIngenieria(true);
}

async function rechazarPaquete() {
    if (obtenerEstadoTicket(ticketRevActivo) === "En Edición Ingeniería") {
        return alert("⚠️ Primero debes hacer Check-In para liberar el diseño bloqueado antes de devolverlo a CAD.");
    }
    const obs = document.getElementById("txtObservacionesIng").value.trim();
    if (!obs) return alert("⚠️ Escribe el motivo del rechazo en el cuadro de Observaciones antes de devolverlo a CAD.");

    const btn = document.getElementById("btnRechazarIng");
    btn.disabled = true;
    btn.textContent = "Devolviendo a CAD...";

    await fetch(API_URL, {
        method: "POST",
        body: JSON.stringify({
            accion: "rechazar_ingenieria",
            idTicket: ticketRevActivo.ID_Ticket,
            folioOM: ticketRevActivo.Folio_OM,
            observaciones: obs
        })
    });
    alert(`↩️ Paquete ${ticketRevActivo.Folio_OM} devuelto a CAD con tus observaciones.`);
    document.getElementById("panelRevision").style.display = "none";
    btn.disabled = false;
    btn.textContent = "❌ Rechazar y Devolver a CAD";
    invalidarCacheMemoriaLocal();
    await inicializarIngenieria(true);
}

function renderizarControlRequisiciones(reqs) {
    const tbody = document.getElementById("tablaControlReq");
    const liberadas = (reqs || []).filter(r => r.Estado_Material !== "Pendiente Aprobación Ing");

    if (liberadas.length === 0) {
        tbody.innerHTML = "<tr><td colspan='8'>No hay requisiciones liberadas aún.</td></tr>";
        return;
    }

    tbody.innerHTML = "";
    liberadas.reverse().forEach(r => {
        const esDudaCompras = r.Estado_Material === "Devuelto a Ing (Duda Compras)";
        const esModAutorizada = r.Estado_Material === "Modificación Autorizada por Compras";
        const yaDetenida = r.Estado_Material === "DETENIDA - Solicitud Cambio Ing";
        const yaEnRack = r.Estado_Material === "En Rack Producción";

        let claseBadge = "bg-rev";
        if (esDudaCompras || esModAutorizada) claseBadge = "bg-edit";
        if (yaDetenida) claseBadge = "bg-stop";
        if (yaEnRack) claseBadge = "bg-ok";

        let botonAccion = `<span style="color:#64748b; font-size:12px;">🔒 Bloqueada</span>`;
        if (esDudaCompras || esModAutorizada) {
            botonAccion = `<button class="btn btn-naranja" onclick='abrirResolverReq(${JSON.stringify(r)})'>✏️ Responder / Ajustar</button>`;
        } else if (!yaDetenida && !yaEnRack) {
            botonAccion = `<button class="btn btn-rojo" onclick="solicitarDetencionCambio('${r.ID_Req}')">🛑 Solicitar Modificación</button>`;
        } else if (yaDetenida) {
            botonAccion = `<span style="color:#991b1b; font-weight:bold; font-size:12px;">⏳ Esperando autorización Compras</span>`;
        }

        tbody.innerHTML += `
            <tr>
                <td><strong>${r.ID_Req}</strong></td>
                <td>${r.Folio_OM}</td>
                <td><strong>${r.Material}</strong></td>
                <td>${r.Medidas_Bruto}</td>
                <td>${r.Cantidad}</td>
                <td><span class="badge ${claseBadge}">${r.Estado_Material}</span></td>
                <td style="font-size:12px;">${r.Comentarios || "-"}</td>
                <td style="white-space:nowrap;">${botonAccion}</td>
            </tr>
        `;
    });
}

async function solicitarDetencionCambio(idReq) {
    const motivo = prompt(`🛑 SOLICITUD DE DETENCIÓN (STOP-ORDER) para ${idReq}\n\nDescribe qué modificación o cancelación necesitas hacer:`);
    if (!motivo || motivo.trim() === "") return;

    const res = await fetch(API_URL, {
        method: "POST",
        body: JSON.stringify({
            accion: "solicitar_cambio_requisicion_ing",
            idReq: idReq,
            motivo: motivo.trim()
        })
    });
    const data = await res.json();
    if (data.exito) {
        alert(`🛑 Solicitud enviada. La requisición ${idReq} quedó CONGELADA en Compras.`);
        invalidarCacheMemoriaLocal();
        await inicializarIngenieria(true);
    }
}

function abrirResolverReq(req) {
    reqEnResolucion = req;
    document.getElementById("panelResolverReq").style.display = "block";
    document.getElementById("tituloResolverReq").textContent = `Ajustar y Devolver a Compras: ${req.ID_Req} (${req.Folio_OM})`;
    document.getElementById("historialResolverReq").innerHTML = `<strong>Bitácora:</strong> ${req.Comentarios || "Sin comentarios"}`;
    document.getElementById("resMaterial").value = req.Material;
    document.getElementById("resMedidas").value = req.Medidas_Bruto;
    document.getElementById("resCantidad").value = req.Cantidad;
    document.getElementById("resRespuesta").value = "";
    document.getElementById("panelResolverReq").scrollIntoView({ behavior: "smooth" });
}

document.getElementById("formResolverReq").addEventListener("submit", async function (e) {
    e.preventDefault();
    if (!reqEnResolucion) return;

    const btn = document.getElementById("btnEnviarResReq");
    btn.disabled = true;
    btn.textContent = "Guardando...";

    const res = await fetch(API_URL, {
        method: "POST",
        body: JSON.stringify({
            accion: "resolver_y_reenviar_requisicion_ing",
            idReq: reqEnResolucion.ID_Req,
            material: document.getElementById("resMaterial").value.trim(),
            medidas: document.getElementById("resMedidas").value.trim(),
            cantidad: document.getElementById("resCantidad").value,
            respuesta: document.getElementById("resRespuesta").value.trim()
        })
    });
    const data = await res.json();
    if (data.exito) {
        alert(`✅ Requisición ${reqEnResolucion.ID_Req} actualizada y devuelta a Compras.`);
        document.getElementById("panelResolverReq").style.display = "none";
        reqEnResolucion = null;
        invalidarCacheMemoriaLocal();
        await inicializarIngenieria(true);
    }
    btn.disabled = false;
    btn.textContent = "✅ Guardar y Devolver a Compras";
});

inicializarIngenieria(true);