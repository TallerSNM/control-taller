let ticketSeleccionado = null;

function mostrarCarga(visible, msg = "Procesando...", submsg = "Por favor espera, no cierres la ventana.") {
    document.getElementById("textoCarga").textContent = msg;
    document.getElementById("subtextoCarga").textContent = submsg;
    document.getElementById("pantallaCarga").style.display = visible ? "flex" : "none";
}

function leerArchivoBase64(archivo) {
    return new Promise((resolve, reject) => {
        const lector = new FileReader();
        lector.onload = () => {
            resolve({
                nombre: archivo.name,
                tipo: archivo.type || "application/octet-stream",
                base64: lector.result.split(",")[1]
            });
        };
        lector.onerror = error => reject(error);
        lector.readAsDataURL(archivo);
    });
}

async function cargarTickets() {
    const tbody = document.getElementById("tablaTickets");
    try {
        const res = await fetch(`${API_URL}?tabla=tickets_cad`);
        const tickets = await res.json();
        const activos = tickets.filter(t => t.Estado_CAD === "Pendiente CAD" || t.Estado_CAD === "Rechazado por Ing");

        if (activos.length === 0) {
            tbody.innerHTML = "<tr><td colspan='7'>✅ No hay tickets pendientes en CAD.</td></tr>";
            return;
        }

        tbody.innerHTML = "";
        activos.reverse().forEach(t => {
            const tr = document.createElement("tr");
            const claseBadge = t.Estado_CAD === "Rechazado por Ing" ? "badge badge-rechazo" : "badge";
            tr.innerHTML = `
                <td><strong>${t.ID_Ticket}</strong></td>
                <td>${t.Folio_OM}</td>
                <td>${String(t.Fecha_Entrega_Req).split("T")[0]}</td>
                <td>${t.Descripcion}</td>
                <td><span class="${claseBadge}">${t.Estado_CAD}</span></td>
                <td style="color:#dc2626; font-weight:bold;">${t.Observaciones_Ing || "-"}</td>
                <td><button class="btn" onclick='abrirTicket(${JSON.stringify(t)})'>Abrir</button></td>
            `;
            tbody.appendChild(tr);
        });
    } catch (e) {
        tbody.innerHTML = "<tr><td colspan='7'>⚠️ Error cargando tickets: " + e.message + "</td></tr>";
    }
}

async function abrirTicket(ticket) {
    ticketSeleccionado = ticket;
    cancelarEdicionPaso();
    cancelarEdicionReq();
    document.getElementById("panelTrabajo").style.display = "block";
    document.getElementById("tituloTicketActivo").textContent = `Trabajando en ${ticket.ID_Ticket} (${ticket.Folio_OM}) — ${ticket.Descripcion}`;
    await cargarDetallesOM(ticket.Folio_OM);
}

async function cargarDetallesOM(folioOM) {
    mostrarCarga(true, "Cargando pasos CAM y requisiciones...");
    try {
        const resCam = await fetch(`${API_URL}?tabla=operaciones_cam`);
        const pasos = (await resCam.json()).filter(p => p.Folio_OM === folioOM);
        const tbodyPasos = document.getElementById("tablaPasos");
        tbodyPasos.innerHTML = pasos.length ? "" : "<tr><td colspan='7'>Sin pasos CAM agregados aún.</td></tr>";
        pasos.forEach(p => {
            tbodyPasos.innerHTML += `<tr>
                <td><strong>${p.Pieza}</strong></td>
                <td>${p.Num_Paso}</td>
                <td>${p.Tiempo_Estimado_Min} min</td>
                <td><a href="${p.Link_Hoja_Taller}" target="_blank">📄 Ver HTML</a></td>
                <td><a href="${p.Link_Archivo_NC}" target="_blank">⚙️ Ver .NC</a></td>
                <td>${p.Comentarios || "-"}</td>
                <td style="white-space:nowrap;">
                    <button class="btn btn-editar" onclick='prepararEdicionPaso(${JSON.stringify(p)})'>✏️</button>
                    <button class="btn btn-eliminar" onclick="eliminarPaso('${p.ID_Paso}')">🗑️</button>
                </td>
            </tr>`;
        });

        const resReq = await fetch(`${API_URL}?tabla=requisiciones`);
        const reqs = (await resReq.json()).filter(r => r.Folio_OM === folioOM);
        const tbodyReq = document.getElementById("tablaReq");
        tbodyReq.innerHTML = reqs.length ? "" : "<tr><td colspan='6'>Sin materiales solicitados aún.</td></tr>";
        reqs.forEach(r => {
            tbodyReq.innerHTML += `<tr>
                <td><strong>${r.Material}</strong></td>
                <td>${r.Medidas_Bruto}</td>
                <td>${r.Cantidad}</td>
                <td>${r.Comentarios || "-"}</td>
                <td>${r.Estado_Material}</td>
                <td style="white-space:nowrap;">
                    <button class="btn btn-editar" onclick='prepararEdicionReq(${JSON.stringify(r)})'>✏️</button>
                    <button class="btn btn-eliminar" onclick="eliminarReq('${r.ID_Req}')">🗑️</button>
                </td>
            </tr>`;
        });
    } finally {
        mostrarCarga(false);
    }
}

// --- CRUD PASOS CAM ---
function prepararEdicionPaso(p) {
    document.getElementById("editIdPaso").value = p.ID_Paso;
    document.getElementById("txtPieza").value = p.Pieza;
    document.getElementById("txtNumPaso").value = p.Num_Paso;
    document.getElementById("txtTiempoEst").value = p.Tiempo_Estimado_Min;
    document.getElementById("txtComPaso").value = p.Comentarios || "";
    document.getElementById("lblFileHtml").textContent = "Reemplazar .html (Opcional)";
    document.getElementById("lblFileNc").textContent = "Reemplazar .nc (Opcional)";
    document.getElementById("btnGuardarPaso").textContent = "💾 Actualizar Paso";
    document.getElementById("btnCancelarEditPaso").style.display = "inline-block";
}

function cancelarEdicionPaso() {
    document.getElementById("formPasoCam").reset();
    document.getElementById("editIdPaso").value = "";
    document.getElementById("lblFileHtml").textContent = "Hoja Taller (.html) *";
    document.getElementById("lblFileNc").textContent = "Archivo (.nc) *";
    document.getElementById("btnGuardarPaso").textContent = "⬆️ Subir Paso";
    document.getElementById("btnCancelarEditPaso").style.display = "none";
}

document.getElementById("formPasoCam").addEventListener("submit", async function (e) {
    e.preventDefault();
    if (!ticketSeleccionado) return alert("Primero abre un ticket.");

    const idEditando = document.getElementById("editIdPaso").value;
    const fHtml = document.getElementById("fileHtml").files[0];
    const fNc = document.getElementById("fileNc").files[0];

    // Validación estricta de extensiones
    if (!idEditando && (!fHtml || !fNc)) {
        return alert("⚠️ Debes seleccionar ambos archivos: Hoja de taller (.html) y Postprocesado (.nc).");
    }
    if (fHtml && !fHtml.name.toLowerCase().endsWith(".html") && !fHtml.name.toLowerCase().endsWith(".htm")) {
        return alert("⚠️ Formato inválido: La Hoja de Taller debe ser un archivo .html");
    }
    if (fNc && !fNc.name.toLowerCase().endsWith(".nc")) {
        return alert("⚠️ Formato inválido: El archivo postprocesado debe tener extensión .nc");
    }

    mostrarCarga(true, idEditando ? "Actualizando paso CAM..." : "Subiendo Hoja de Taller (.html) y Archivo (.nc)...");
    try {
        const archivoHtml = fHtml ? await leerArchivoBase64(fHtml) : null;
        const archivoNc = fNc ? await leerArchivoBase64(fNc) : null;

        const payload = {
            accion: idEditando ? "editar_paso_cam" : "agregar_paso_cam_archivo",
            idPaso: idEditando,
            folioOM: ticketSeleccionado.Folio_OM,
            pieza: document.getElementById("txtPieza").value.trim(),
            numPaso: document.getElementById("txtNumPaso").value.trim(),
            tiempoEst: document.getElementById("txtTiempoEst").value,
            comentarios: document.getElementById("txtComPaso").value.trim(),
            archivoHtml: archivoHtml,
            archivoNc: archivoNc
        };

        const res = await fetch(API_URL, { method: "POST", body: JSON.stringify(payload) });
        const data = await res.json();
        if (!data.exito) alert("❌ Error: " + data.error);
        else {
            cancelarEdicionPaso();
            await cargarDetallesOM(ticketSeleccionado.Folio_OM);
        }
    } catch (err) {
        alert("⚠️ Error: " + err.message);
    } finally {
        mostrarCarga(false);
    }
});

async function eliminarPaso(idPaso) {
    if (!confirm("¿Seguro que deseas eliminar este paso CAM y borrar sus archivos de Drive?")) return;
    mostrarCarga(true, "Eliminando paso CAM y limpiando Drive...");
    try {
        await fetch(API_URL, { method: "POST", body: JSON.stringify({ accion: "eliminar_paso_cam", idPaso: idPaso }) });
        await cargarDetallesOM(ticketSeleccionado.Folio_OM);
    } finally {
        mostrarCarga(false);
    }
}

// --- CRUD REQUISICIONES ---
function prepararEdicionReq(r) {
    document.getElementById("editIdReq").value = r.ID_Req;
    document.getElementById("txtMaterial").value = r.Material;
    document.getElementById("txtMedidas").value = r.Medidas_Bruto;
    document.getElementById("txtCantMat").value = r.Cantidad;
    document.getElementById("txtComMat").value = r.Comentarios || "";
    document.getElementById("btnGuardarReq").textContent = "💾 Actualizar";
    document.getElementById("btnCancelarEditReq").style.display = "inline-block";
}

function cancelarEdicionReq() {
    document.getElementById("formReq").reset();
    document.getElementById("editIdReq").value = "";
    document.getElementById("btnGuardarReq").textContent = "➕ Agregar Material";
    document.getElementById("btnCancelarEditReq").style.display = "none";
}

document.getElementById("formReq").addEventListener("submit", async function (e) {
    e.preventDefault();
    if (!ticketSeleccionado) return alert("Primero abre un ticket.");

    const idEditando = document.getElementById("editIdReq").value;
    mostrarCarga(true, idEditando ? "Actualizando material..." : "Agregando material a requisición...");
    try {
        const payload = {
            accion: idEditando ? "editar_requisicion" : "agregar_requisicion",
            idReq: idEditando,
            folioOM: ticketSeleccionado.Folio_OM,
            material: document.getElementById("txtMaterial").value.trim(),
            medidas: document.getElementById("txtMedidas").value.trim(),
            cantidad: document.getElementById("txtCantMat").value,
            comentarios: document.getElementById("txtComMat").value.trim()
        };
        await fetch(API_URL, { method: "POST", body: JSON.stringify(payload) });
        cancelarEdicionReq();
        await cargarDetallesOM(ticketSeleccionado.Folio_OM);
    } finally {
        mostrarCarga(false);
    }
});

async function eliminarReq(idReq) {
    if (!confirm("¿Eliminar este material de la requisición?")) return;
    mostrarCarga(true, "Eliminando material...");
    try {
        await fetch(API_URL, { method: "POST", body: JSON.stringify({ accion: "eliminar_requisicion", idReq: idReq }) });
        await cargarDetallesOM(ticketSeleccionado.Folio_OM);
    } finally {
        mostrarCarga(false);
    }
}

// --- SUBIDA DE CARPETA DE DISEÑO INVENTOR ARCHIVO POR ARCHIVO ---
async function enviarAIngenieria() {
    if (!ticketSeleccionado) return alert("Primero abre un ticket.");

    const inputCarpeta = document.getElementById("carpetaInventor");
    if (inputCarpeta.files.length === 0) {
        return alert("⚠️ Selecciona la carpeta completa de diseño de Inventor.");
    }

    // Filtrar automáticamente carpetas OldVersions y temporales de Inventor/Windows
    const archivosLimpios = Array.from(inputCarpeta.files).filter(f => {
        const ruta = f.webkitRelativePath.toLowerCase();
        const nombre = f.name.toLowerCase();
        if (ruta.includes("oldversions") || nombre.endsWith(".bak") || nombre.endsWith(".lck") || nombre.startsWith("~$")) {
            return false;
        }
        return true;
    });

    if (archivosLimpios.length === 0) {
        return alert("⚠️ La carpeta seleccionada no contiene archivos válidos de Inventor.");
    }

    mostrarCarga(true, `Subiendo carpeta de diseño (0 de ${archivosLimpios.length})...`, "No cierres la ventana mientras se transfieren las piezas y ensambles.");
    try {
        for (let i = 0; i < archivosLimpios.length; i++) {
            const archivo = archivosLimpios[i];
            mostrarCarga(true, `Subiendo archivo ${i + 1} de ${archivosLimpios.length}...`, archivo.name);
            const codificado = await leerArchivoBase64(archivo);

            const res = await fetch(API_URL, {
                method: "POST",
                body: JSON.stringify({
                    accion: "subir_archivo_diseno_individual",
                    folioOM: ticketSeleccionado.Folio_OM,
                    subcarpeta: "Diseno_Inventor",
                    archivo: codificado
                })
            });
            const data = await res.json();
            if (!data.exito) throw new Error("Fallo al subir " + archivo.name);
        }

        mostrarCarga(true, "Cerrando bandeja de CAD y enviando a Ingeniería...");
        await fetch(API_URL, {
            method: "POST",
            body: JSON.stringify({
                accion: "finalizar_envio_ingenieria",
                idTicket: ticketSeleccionado.ID_Ticket,
                folioOM: ticketSeleccionado.Folio_OM
            })
        });

        alert(`✅ Se subieron ${archivosLimpios.length} archivos de Inventor y el paquete quedó bloqueado en revisión de Ingeniería.`);
        document.getElementById("panelTrabajo").style.display = "none";
        ticketSeleccionado = null;
        await cargarTickets();
    } catch (err) {
        alert("⚠️ Error durante la subida: " + err.message);
    } finally {
        mostrarCarga(false);
    }
}

cargarTickets();