let paqueteActivo = null;
let dirHandleRaizLocal = null;
let dirHandleTempOM = null;

function mostrarCarga(visible, msg = "Procesando...", submsg = "Por favor espera.") {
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

async function cargarPaquetesRevision() {
    const tbody = document.getElementById("tablaRevision");
    try {
        const res = await fetch(`${API_URL}?tabla=tickets_cad`);
        const tickets = await res.json();
        const enRevision = tickets.filter(t => t.Estado_CAD === "En Revisión Ingeniería" || t.Estado_CAD === "En Edición Ingeniería");

        if (enRevision.length === 0) {
            tbody.innerHTML = "<tr><td colspan='6'>✅ No hay paquetes pendientes por validar.</td></tr>";
            return;
        }

        tbody.innerHTML = "";
        enRevision.forEach(t => {
            const tr = document.createElement("tr");
            tr.innerHTML = `
                <td><strong>${t.ID_Ticket}</strong></td>
                <td>${t.Folio_OM}</td>
                <td>${String(t.Fecha_Entrega_Req).split("T")[0]}</td>
                <td>${t.Descripcion}</td>
                <td><strong>${t.Estado_CAD}</strong></td>
                <td><button class="btn" onclick='auditarPaquete(${JSON.stringify(t)})'>Revisar / Editar</button></td>
            `;
            tbody.appendChild(tr);
        });
    } catch (e) {
        tbody.innerHTML = "<tr><td colspan='6'>⚠️ Error cargando revisiones.</td></tr>";
    }
}

async function auditarPaquete(ticket) {
    paqueteActivo = ticket;
    document.getElementById("panelAuditoria").style.display = "block";
    document.getElementById("tituloAuditoria").textContent = `Auditando ${ticket.ID_Ticket} — Orden ${ticket.Folio_OM}`;
    document.getElementById("linkCarpetaDrive").href = ticket.Link_Carpeta_Drive;

    // Mostrar botón Check-In si ya estaba en modo edición local
    if (ticket.Estado_CAD === "En Edición Ingeniería") {
        document.getElementById("btnCheckOut").style.display = "none";
        document.getElementById("btnCheckIn").style.display = "inline-block";
    } else {
        document.getElementById("btnCheckOut").style.display = "inline-block";
        document.getElementById("btnCheckIn").style.display = "none";
    }

    await recargarTablasAuditoria();
}

async function recargarTablasAuditoria() {
    mostrarCarga(true, "Cargando pasos CAM y materiales...");
    try {
        const resCam = await fetch(`${API_URL}?tabla=operaciones_cam`);
        const pasos = (await resCam.json()).filter(p => p.Folio_OM === paqueteActivo.Folio_OM);
        const tbodyPasos = document.getElementById("tablaPasosIng");
        tbodyPasos.innerHTML = pasos.length ? "" : "<tr><td colspan='7'>Sin pasos CAM registrados.</td></tr>";
        pasos.forEach(p => {
            tbodyPasos.innerHTML += `<tr>
                <td><strong>${p.Pieza}</strong></td><td>${p.Num_Paso}</td><td>${p.Tiempo_Estimado_Min} min</td>
                <td><a href="${p.Link_Hoja_Taller}" target="_blank">📄 Ver HTML</a></td>
                <td><a href="${p.Link_Archivo_NC}" target="_blank">⚙️ Ver .NC</a></td>
                <td>${p.Comentarios || "-"}</td>
                <td style="white-space:nowrap;">
                    <button class="btn btn-editar" onclick='abrirEditPasoIng(${JSON.stringify(p)})'>✏️</button>
                    <button class="btn btn-eliminar" onclick="eliminarPasoIng('${p.ID_Paso}')">🗑️</button>
                </td>
            </tr>`;
        });

        const resReq = await fetch(`${API_URL}?tabla=requisiciones`);
        const reqs = (await resReq.json()).filter(r => r.Folio_OM === paqueteActivo.Folio_OM);
        const tbodyReq = document.getElementById("tablaReqIng");
        tbodyReq.innerHTML = reqs.length ? "" : "<tr><td colspan='5'>Sin materiales solicitados.</td></tr>";
        reqs.forEach(r => {
            tbodyReq.innerHTML += `<tr>
                <td><strong>${r.Material}</strong></td><td>${r.Medidas_Bruto}</td><td>${r.Cantidad}</td><td>${r.Comentarios || "-"}</td>
                <td style="white-space:nowrap;">
                    <button class="btn btn-editar" onclick='abrirEditReqIng(${JSON.stringify(r)})'>✏️</button>
                    <button class="btn btn-eliminar" onclick="eliminarReqIng('${r.ID_Req}')">🗑️</button>
                </td>
            </tr>`;
        });
    } finally {
        mostrarCarga(false);
    }
}

// --- CHECK-OUT A CARPETA TEMPORAL EN ESCRITORIO ---
async function extraerAEscritorio() {
    if (!window.showDirectoryPicker) {
        return alert("Tu navegador no soporta acceso directo a carpetas locales. Usa Chrome o Edge actualizado.");
    }

    try {
        alert("Selecciona tu Escritorio (o carpeta de trabajo) donde el sistema creará la carpeta temporal TEMP_" + paqueteActivo.Folio_OM);
        dirHandleRaizLocal = await window.showDirectoryPicker({ mode: "readwrite" });
        const nombreCarpetaTemp = "TEMP_" + paqueteActivo.Folio_OM;
        dirHandleTempOM = await dirHandleRaizLocal.getDirectoryHandle(nombreCarpetaTemp, { create: true });

        mostrarCarga(true, "Extrayendo archivos de Inventor y bloqueando nube...", "Descargando a " + nombreCarpetaTemp);

        const res = await fetch(API_URL, {
            method: "POST",
            body: JSON.stringify({
                accion: "checkout_ingenieria",
                idTicket: paqueteActivo.ID_Ticket,
                folioOM: paqueteActivo.Folio_OM
            })
        });
        const data = await res.json();

        if (!data.exito) throw new Error("No se pudieron extraer los archivos.");

        for (let i = 0; i < data.archivos.length; i++) {
            const arch = data.archivos[i];
            mostrarCarga(true, `Guardando en escritorio (${i + 1} de ${data.archivos.length})...`, arch.nombre);
            const byteCharacters = atob(arch.base64);
            const byteNumbers = new Array(byteCharacters.length);
            for (let j = 0; j < byteCharacters.length; j++) {
                byteNumbers[j] = byteCharacters.charCodeAt(j);
            }
            const byteArray = new Uint8Array(byteNumbers);

            const fileHandle = await dirHandleTempOM.getFileHandle(arch.nombre, { create: true });
            const writable = await fileHandle.createWritable();
            await writable.write(byteArray);
            await writable.close();
        }

        document.getElementById("btnCheckOut").style.display = "none";
        document.getElementById("btnCheckIn").style.display = "inline-block";
        alert(`✅ Se descargaron ${data.archivos.length} archivos en la carpeta "${nombreCarpetaTemp}" de tu equipo.\n\nLos archivos quedaron retirados temporalmente de la nube. Edítalos en Inventor, guarda cambios y luego presiona "Subir Carpeta Actualizada".`);
    } catch (err) {
        if (err.name !== "AbortError") alert("⚠️ Error en Check-Out: " + err.message);
    } finally {
        mostrarCarga(false);
    }
}

// --- CHECK-IN DESDE CARPETA TEMPORAL EN ESCRITORIO ---
async function subirActualizadosDesdeEscritorio() {
    try {
        if (!dirHandleTempOM) {
            alert("Selecciona la carpeta temporal TEMP_" + paqueteActivo.Folio_OM + " de tu Escritorio.");
            dirHandleTempOM = await window.showDirectoryPicker({ mode: "readwrite" });
        }

        const archivosParaSubir = [];
        for await (const entry of dirHandleTempOM.values()) {
            if (entry.kind === "file") {
                const nombre = entry.name.toLowerCase();
                if (nombre.endsWith(".bak") || nombre.endsWith(".lck") || nombre.startsWith("~$")) continue;
                const file = await entry.getFile();
                archivosParaSubir.push(file);
            }
        }

        if (archivosParaSubir.length === 0) {
            return alert("⚠️ No se encontraron archivos válidos dentro de la carpeta temporal.");
        }

        mostrarCarga(true, `Subiendo archivos actualizados (0 de ${archivosParaSubir.length})...`);
        for (let i = 0; i < archivosParaSubir.length; i++) {
            const f = archivosParaSubir[i];
            mostrarCarga(true, `Subiendo archivo ${i + 1} de ${archivosParaSubir.length}...`, f.name);
            const codificado = await leerArchivoBase64(f);

            await fetch(API_URL, {
                method: "POST",
                body: JSON.stringify({
                    accion: "subir_archivo_diseno_individual",
                    folioOM: paqueteActivo.Folio_OM,
                    subcarpeta: "Diseno_Inventor",
                    archivo: codificado
                })
            });
        }

        mostrarCarga(true, "Limpiando carpeta temporal y liberando versión actualizada...");
        await fetch(API_URL, {
            method: "POST",
            body: JSON.stringify({
                accion: "checkin_ingenieria_completado",
                idTicket: paqueteActivo.ID_Ticket,
                folioOM: paqueteActivo.Folio_OM
            })
        });

        // Borrar carpeta temporal del escritorio si tenemos el handle padre
        if (dirHandleRaizLocal) {
            try { await dirHandleRaizLocal.removeEntry("TEMP_" + paqueteActivo.Folio_OM, { recursive: true }); } catch (e) { }
        }

        dirHandleTempOM = null;
        document.getElementById("btnCheckIn").style.display = "none";
        document.getElementById("btnCheckOut").style.display = "inline-block";
        alert("✅ Archivos actualizados en la nube y carpeta temporal eliminada de tu equipo. Ya puedes aprobar el paquete.");
    } catch (err) {
        if (err.name !== "AbortError") alert("⚠️ Error al actualizar archivos: " + err.message);
    } finally {
        mostrarCarga(false);
    }
}

// --- EDICIÓN DIRECTA DE PASOS Y MATERIALES POR INGENIERÍA ---
function abrirEditPasoIng(p) {
    document.getElementById("formEditPasoIng").style.display = "grid";
    document.getElementById("ingEditIdPaso").value = p.ID_Paso;
    document.getElementById("ingTxtPieza").value = p.Pieza;
    document.getElementById("ingTxtNumPaso").value = p.Num_Paso;
    document.getElementById("ingTxtTiempo").value = p.Tiempo_Estimado_Min;
    document.getElementById("ingTxtComPaso").value = p.Comentarios || "";
}

document.getElementById("formEditPasoIng").addEventListener("submit", async function (e) {
    e.preventDefault();
    const fHtml = document.getElementById("ingFileHtml").files[0];
    const fNc = document.getElementById("ingFileNc").files[0];

    if (fHtml && !fHtml.name.toLowerCase().endsWith(".html") && !fHtml.name.toLowerCase().endsWith(".htm")) {
        return alert("⚠️ La hoja de taller debe ser .html");
    }
    if (fNc && !fNc.name.toLowerCase().endsWith(".nc")) {
        return alert("⚠️ El archivo postprocesado debe ser .nc");
    }

    mostrarCarga(true, "Guardando cambios de Ingeniería en paso CAM...");
    try {
        await fetch(API_URL, {
            method: "POST",
            body: JSON.stringify({
                accion: "editar_paso_cam",
                idPaso: document.getElementById("ingEditIdPaso").value,
                folioOM: paqueteActivo.Folio_OM,
                pieza: document.getElementById("ingTxtPieza").value.trim(),
                numPaso: document.getElementById("ingTxtNumPaso").value.trim(),
                tiempoEst: document.getElementById("ingTxtTiempo").value,
                comentarios: document.getElementById("ingTxtComPaso").value.trim(),
                archivoHtml: fHtml ? await leerArchivoBase64(fHtml) : null,
                archivoNc: fNc ? await leerArchivoBase64(fNc) : null
            })
        });
        document.getElementById("formEditPasoIng").reset();
        document.getElementById("formEditPasoIng").style.display = "none";
        await recargarTablasAuditoria();
    } finally {
        mostrarCarga(false);
    }
});

async function eliminarPasoIng(idPaso) {
    if (!confirm("¿Eliminar este paso CAM?")) return;
    mostrarCarga(true, "Eliminando paso...");
    try {
        await fetch(API_URL, { method: "POST", body: JSON.stringify({ accion: "eliminar_paso_cam", idPaso: idPaso }) });
        await recargarTablasAuditoria();
    } finally {
        mostrarCarga(false);
    }
}

function abrirEditReqIng(r) {
    document.getElementById("formEditReqIng").style.display = "grid";
    document.getElementById("ingEditIdReq").value = r.ID_Req;
    document.getElementById("ingTxtMaterial").value = r.Material;
    document.getElementById("ingTxtMedidas").value = r.Medidas_Bruto;
    document.getElementById("ingTxtCant").value = r.Cantidad;
    document.getElementById("ingTxtComReq").value = r.Comentarios || "";
}

document.getElementById("formEditReqIng").addEventListener("submit", async function (e) {
    e.preventDefault();
    mostrarCarga(true, "Actualizando material...");
    try {
        await fetch(API_URL, {
            method: "POST",
            body: JSON.stringify({
                accion: "editar_requisicion",
                idReq: document.getElementById("ingEditIdReq").value,
                material: document.getElementById("ingTxtMaterial").value.trim(),
                medidas: document.getElementById("ingTxtMedidas").value.trim(),
                cantidad: document.getElementById("ingTxtCant").value,
                comentarios: document.getElementById("ingTxtComReq").value.trim()
            })
        });
        document.getElementById("formEditReqIng").reset();
        document.getElementById("formEditReqIng").style.display = "none";
        await recargarTablasAuditoria();
    } finally {
        mostrarCarga(false);
    }
});

async function eliminarReqIng(idReq) {
    if (!confirm("¿Eliminar este material?")) return;
    mostrarCarga(true, "Eliminando material...");
    try {
        await fetch(API_URL, { method: "POST", body: JSON.stringify({ accion: "eliminar_requisicion", idReq: idReq }) });
        await recargarTablasAuditoria();
    } finally {
        mostrarCarga(false);
    }
}

async function dictaminar(accion) {
    if (!paqueteActivo) return;
    if (document.getElementById("btnCheckIn").style.display === "inline-block") {
        return alert("⚠️ Tienes archivos extraídos en tu escritorio. Primero presiona 'Subir Carpeta Actualizada (Check-In)' antes de dictaminar.");
    }

    const obs = document.getElementById("txtObservaciones").value.trim();
    if (accion === "rechazar_ingenieria" && !obs) {
        return alert("⚠️ Escribe en observaciones qué debe corregir CAD antes de rechazar.");
    }

    mostrarCarga(true, accion === "aprobar_ingenieria" ? "Cerrando ticket y liberando a Planeación/Compras..." : "Devolviendo ticket a CAD...");
    try {
        await fetch(API_URL, {
            method: "POST",
            body: JSON.stringify({
                accion: accion,
                idTicket: paqueteActivo.ID_Ticket,
                folioOM: paqueteActivo.Folio_OM,
                observaciones: obs
            })
        });

        alert(accion === "aprobar_ingenieria"
            ? "✅ Paquete APROBADO. Ticket cerrado y orden enviada a Planeación y Compras."
            : "❌ Paquete RECHAZADO. El ticket regresó a la bandeja de CAD con tus observaciones.");

        document.getElementById("panelAuditoria").style.display = "none";
        document.getElementById("txtObservaciones").value = "";
        paqueteActivo = null;
        await cargarPaquetesRevision();
    } finally {
        mostrarCarga(false);
    }
}

cargarPaquetesRevision();