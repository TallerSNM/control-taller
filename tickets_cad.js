const usuarioActual = JSON.parse(sessionStorage.getItem("sesionTaller")).nombre;
let ticketActivo = null;

function archivoABase64(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve({
            nombre: file.name,
            tipo: file.type || "application/octet-stream",
            base64: reader.result.split(",")[1]
        });
        reader.onerror = reject;
        reader.readAsDataURL(file);
    });
}

async function cargarTicketsInternos() {
    const tbody = document.getElementById("tablaTicketsInt");
    try {
        const res = await fetch(`${API_URL}?tabla=tickets_internos_cad`);
        const lista = await res.json();

        if (!lista || lista.length === 0) {
            tbody.innerHTML = "<tr><td colspan='9'>No hay tickets internos registrados aún.</td></tr>";
            return;
        }

        tbody.innerHTML = "";
        lista.reverse().forEach(t => {
            let claseBadge = "bg-pend";
            if (t.Estado === "Fecha Confirmada por CAD") claseBadge = "bg-conf";
            if (t.Estado === "Reprogramado por CAD") claseBadge = "bg-reprog";
            if (t.Estado === "Entregado / Cerrado") claseBadge = "bg-listo";

            const tr = document.createElement("tr");
            tr.innerHTML = `
                <td><strong>${t.ID_Ticket_Int}</strong></td>
                <td>${t.Fecha_Creacion}</td>
                <td>${t.Solicitante}</td>
                <td><strong>${t.Titulo_Pieza}</strong></td>
                <td>${t.Prioridad === "Urgente" ? "🔥 Urgente" : "Normal"}</td>
                <td>${String(t.Fecha_Solicitada).split("T")[0]}</td>
                <td><strong>${String(t.Fecha_Compromiso_CAD).split("T")[0]}</strong></td>
                <td><span class="badge ${claseBadge}">${t.Estado}</span></td>
                <td><button class="btn" onclick='abrirDetalleTicket(${JSON.stringify(t)})'>Ver / Chat</button></td>
            `;
            tbody.appendChild(tr);
        });
    } catch (e) {
        tbody.innerHTML = "<tr><td colspan='9'>⚠️ Error cargando tickets: " + e.message + "</td></tr>";
    }
}

document.getElementById("formTicketInt").addEventListener("submit", async function (e) {
    e.preventDefault();
    const btn = document.getElementById("btnEnviarTicket");
    btn.disabled = true;
    btn.textContent = "Creando ticket...";

    try {
        const res = await fetch(API_URL, {
            method: "POST",
            body: JSON.stringify({
                accion: "crear_ticket_interno_cad",
                solicitante: usuarioActual,
                titulo: document.getElementById("txtTitulo").value.trim(),
                prioridad: document.getElementById("selPrioridad").value,
                fechaSolicitada: document.getElementById("txtFechaSol").value,
                descripcion: document.getElementById("txtDesc").value.trim()
            })
        });
        const data = await res.json();

        if (!data.exito) {
            alert("❌ Error: " + data.error);
            return;
        }

        const archivos = document.getElementById("fileRef").files;
        if (archivos.length > 0) {
            for (let i = 0; i < archivos.length; i++) {
                btn.textContent = `Subiendo referencia ${i + 1} de ${archivos.length}...`;
                const fileObj = await archivoABase64(archivos[i]);
                await fetch(API_URL, {
                    method: "POST",
                    body: JSON.stringify({
                        accion: "subir_archivo_diseno_individual",
                        folioOM: data.idTicket,
                        subcarpeta: "Referencias_Solicitante",
                        archivo: fileObj
                    })
                });
            }
        }

        alert(`✅ Ticket ${data.idTicket} enviado a CAD-CAM. Queda en espera de confirmación de fecha.`);
        document.getElementById("formTicketInt").reset();
        await cargarTicketsInternos();
    } catch (err) {
        alert("⚠️ Error de conexión: " + err.message);
    } finally {
        btn.disabled = false;
        btn.textContent = "📨 Enviar Ticket a CAD-CAM";
    }
});

function abrirDetalleTicket(t) {
    ticketActivo = t;
    document.getElementById("panelChatTicket").style.display = "block";
    document.getElementById("tituloChatTck").textContent = `${t.ID_Ticket_Int} — ${t.Titulo_Pieza}`;
    document.getElementById("linkCarpetaTck").href = t.Link_Carpeta_Drive || "#";
    document.getElementById("infoFechasTck").innerHTML = `
        <strong>Solicitado por:</strong> ${t.Solicitante} &nbsp;|&nbsp;
        <strong>Fecha Solicitada:</strong> ${String(t.Fecha_Solicitada).split("T")[0]} &nbsp;|&nbsp;
        <strong>Fecha Compromiso CAD:</strong> <span style="color:#1e40af; font-weight:bold;">${String(t.Fecha_Compromiso_CAD).split("T")[0]}</span> &nbsp;|&nbsp;
        <strong>Estado:</strong> ${t.Estado}
    `;
    document.getElementById("cajaChatTck").textContent = t.Bitacora_Chat || "Sin mensajes aún.";
}

async function enviarMensajeChat() {
    if (!ticketActivo) return;
    const input = document.getElementById("txtNuevoMsg");
    const msg = input.value.trim();
    if (!msg) return;

    const btn = document.getElementById("btnEnviarMsg");
    btn.disabled = true;

    try {
        const res = await fetch(API_URL, {
            method: "POST",
            body: JSON.stringify({
                accion: "responder_ticket_interno_cad",
                idTicket: ticketActivo.ID_Ticket_Int,
                usuario: usuarioActual,
                mensaje: msg
            })
        });
        const data = await res.json();
        if (data.exito) {
            input.value = "";
            await cargarTicketsInternos();
            const resRefresh = await fetch(`${API_URL}?tabla=tickets_internos_cad`);
            const todos = await resRefresh.json();
            const actualizado = todos.find(x => x.ID_Ticket_Int === ticketActivo.ID_Ticket_Int);
            if (actualizado) abrirDetalleTicket(actualizado);
        }
    } catch (e) {
        alert("⚠️ Error enviando mensaje: " + e.message);
    } finally {
        btn.disabled = false;
    }
}

cargarTicketsInternos();