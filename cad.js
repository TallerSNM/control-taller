const usuarioActual = JSON.parse(sessionStorage.getItem("sesionTaller")).nombre;
const MAX_MB_ARCHIVO = 18;
const MAX_BYTES_ARCHIVO = MAX_MB_ARCHIVO * 1024 * 1024;

let dataTallerCache = null;
let ticketActivo = null;
let ticketInternoActivo = null;
let pasosCamCache = [];
let reqsOmCache = [];
let archivosDisenoVinculadoCache = [];
let abrirDesdeModalOM = false;

function obtenerDescTicket(t) {
    return t.Descripcion_Trabajo || t.Descripcion_Pieza || t.Descripcion || "";
}

function obtenerFechaTicket(t) {
    const raw = t.Fecha_Entrega || t.Fecha_Compromiso || t.Fecha_Entrega_Solicitada || "";
    return raw ? String(raw).split("T")[0] : "-";
}

function inicializarBannerPuente() {
    const banner = document.getElementById("estadoCarpetaPuenteBanner");
    if (!banner) return;
    if (window.showDirectoryPicker) {
        banner.innerHTML = `<div class="alerta-puente">🟢 <strong>CarpetaPuente Lista:</strong> Vincula un diseño (DIS-XXX) dentro de cualquier ticket para ver su estado (Disponible / Bloqueado) y descargarlo o sincronizarlo con <code>C:\\CarpetaPuente</code>.</div>`;
    } else {
        banner.innerHTML = `<div class="alerta-puente-off">⚠️ <strong>Navegador no compatible con CarpetaPuente:</strong> Usa Google Chrome o Microsoft Edge para editar archivos locales.</div>`;
    }
}

async function cargarTodoCAD(forzar = true) {
    dataTallerCache = await cargarTodoTaller(forzar);
    mostrarBannerEcoGlobal(dataTallerCache.ordenes, "CAD", usuarioActual, () => cargarTodoCAD(true));
    renderizarTicketsOM();
    renderizarTicketsInternos();
}

function abrirModalNuevoDiseno(desdeModalOM = false) {
    abrirDesdeModalOM = desdeModalOM;
    const modal = document.getElementById("modalNuevoDiseno");
    modal.style.display = "flex";
    document.getElementById("formNuevoDiseno").reset();

    let clienteSugerido = "";
    if (desdeModalOM && ticketActivo) {
        const omObj = (dataTallerCache.ordenes || []).find(o => String(o.Folio_OM).trim() === String(ticketActivo.Folio_OM).trim());
        if (omObj) {
            clienteSugerido = omObj.Cliente || "";
            document.getElementById("pdmProyecto").value = omObj.Proyecto_Descripcion || "";
            if (omObj.Material_Sugerido_Ventas) {
                document.getElementById("pdmNotas").value = `Mat. Ventas: ${omObj.Material_Sugerido_Ventas}`;
            }
        }
    }
    document.getElementById("pdmCliente").innerHTML = generarOpcionesClientes(dataTallerCache, clienteSugerido);
}

document.getElementById("formNuevoDiseno").addEventListener("submit", async function (e) {
    e.preventDefault();
    const btn = document.getElementById("btnGuardarNuevoDiseno");
    btn.disabled = true;
    btn.textContent = "Creando carpeta PDM...";

    try {
        const res = await fetch(API_URL, {
            method: "POST",
            body: JSON.stringify({
                accion: "crear_diseno_cad",
                nombreDiseno: document.getElementById("pdmNombreDiseno").value.trim(),
                cliente: document.getElementById("pdmCliente").value.trim(),
                proyecto: document.getElementById("pdmProyecto").value.trim(),
                notas: document.getElementById("pdmNotas").value.trim(),
                usuario: usuarioActual
            })
        });
        const data = await res.json();
        if (data.exito) {
            document.getElementById("modalNuevoDiseno").style.display = "none";
            await cargarTodoCAD(true);
            if (abrirDesdeModalOM && ticketActivo) {
                llenarSelectDisenos("selDisenoParaTicketOM", data.folioDiseno);
                await vincularDisenoATicketOM(true);
            }
            alert(`✅ Diseño creado y vinculado con éxito:\nFolio PDM: ${data.folioDiseno}\n\n📁 La información y fotos de levantamiento de Ventas se guardaron automáticamente dentro de la subcarpeta OTROS.`);
        } else {
            alert("❌ Error: " + data.error);
        }
    } finally {
        btn.disabled = false;
        btn.textContent = "📁 Crear Carpeta PDM y Vincular";
    }
});

async function abrirDisenoEnPuente(folioDiseno) {
    if (!window.showDirectoryPicker) {
        return alert("⚠️ Usa Google Chrome o Microsoft Edge para conectar con C:\\CarpetaPuente.");
    }
    alert(`📂 En la siguiente ventana selecciona tu carpeta local:\n\nC:\\CarpetaPuente\n\nSe bloqueará "${folioDiseno}" a tu nombre y se descargarán sus 4 subcarpetas (incluyendo OTROS con el levantamiento de Ventas).`);
    let dirPuente;
    try {
        dirPuente = await window.showDirectoryPicker({ mode: "readwrite" });
    } catch (e) {
        return;
    }

    try {
        const resBloq = await fetch(API_URL, {
            method: "POST",
            body: JSON.stringify({ accion: "checkout_diseno_cad", folioDiseno: folioDiseno, usuario: usuarioActual })
        });
        const dataBloq = await resBloq.json();
        if (!dataBloq.exito) return alert("❌ " + dataBloq.error);

        const dirFolio = await dirPuente.getDirectoryHandle(folioDiseno, { create: true });
        const subsHandles = {};
        for (const s of ["CAD_CAM", "POSTPROCESADOS", "PLANOS", "OTROS"]) {
            subsHandles[s] = await dirFolio.getDirectoryHandle(s, { create: true });
        }

        const resList = await fetch(API_URL, {
            method: "POST",
            body: JSON.stringify({ accion: "listar_archivos_diseno", folioDiseno: folioDiseno })
        });
        const dataList = await resList.json();
        const archivos = dataList.archivos || [];

        for (const arch of archivos) {
            const rF = await fetch(API_URL, {
                method: "POST",
                body: JSON.stringify({ accion: "descargar_archivo_drive", fileId: arch.id })
            });
            const dF = await rF.json();
            if (dF.exito) {
                const byteChars = atob(dF.base64);
                const byteArray = new Uint8Array(byteChars.length);
                for (let b = 0; b < byteChars.length; b++) byteArray[b] = byteChars.charCodeAt(b);

                const fileHandle = await subsHandles[arch.subcarpeta].getFileHandle(dF.nombre, { create: true });
                const writable = await fileHandle.createWritable();
                await writable.write(byteArray);
                await writable.close();
            }
        }

        await cargarTodoCAD(true);
        if (ticketActivo && String(ticketActivo.Folio_Diseno || "").trim() === String(folioDiseno).trim()) {
            cargarDetalleDisenoVinculadoOM(folioDiseno);
        }
        alert(`📂 Diseño ${folioDiseno} bloqueado y creado en C:\\CarpetaPuente\\${folioDiseno}.\n\nYa puedes editar tus archivos en Inventor/CAM y luego presionar "🔓 Sincronizar y Sobrescribir".`);
    } catch (e) {
        alert("⚠️ Error en Check-Out PDM: " + e.message);
        await cargarTodoCAD(true);
    }
}

async function sincronizarDisenoDesdePuente(folioDiseno) {
    if (!window.showDirectoryPicker) {
        return alert("⚠️ Usa Google Chrome o Microsoft Edge.");
    }
    alert(`📂 Selecciona tu carpeta local:\n\nC:\\CarpetaPuente\n\nSe subirán los archivos actualizados de "${folioDiseno}" a Drive y se desbloqueará el diseño.`);
    let dirPuente;
    try {
        dirPuente = await window.showDirectoryPicker({ mode: "readwrite" });
    } catch (e) {
        return;
    }

    try {
        let dirFolio;
        try {
            dirFolio = await dirPuente.getDirectoryHandle(folioDiseno, { create: false });
        } catch (eNoDir) {
            return alert(`⚠️ No se encontró la subcarpeta "${folioDiseno}" dentro de la carpeta que seleccionaste.\n\nAsegúrate de seleccionar la carpeta raíz C:\\CarpetaPuente.`);
        }

        const archivosPorSub = {};
        const archivosExcedidos = [];

        for (const sub of ["CAD_CAM", "POSTPROCESADOS", "PLANOS", "OTROS"]) {
            archivosPorSub[sub] = [];
            let subHandle;
            try {
                subHandle = await dirFolio.getDirectoryHandle(sub, { create: false });
            } catch (eSub) { continue; }

            for await (const entry of subHandle.values()) {
                if (entry.kind === "file") {
                    const file = await entry.getFile();
                    if (file.name.startsWith("~$") || file.name.endsWith(".lck")) continue;
                    if (file.size > MAX_BYTES_ARCHIVO) {
                        archivosExcedidos.push(`• [${sub}] ${file.name} (${(file.size / 1048576).toFixed(1)} MB)`);
                    } else {
                        archivosPorSub[sub].push(file);
                    }
                }
            }
        }

        if (archivosExcedidos.length > 0) {
            return alert(`🚫 ARCHIVOS EXCEDEN ${MAX_MB_ARCHIVO} MB:\n${archivosExcedidos.join("\n")}\n\nAligera los archivos e intenta nuevamente.`);
        }

        let totalSubidos = 0;
        for (const sub of ["CAD_CAM", "POSTPROCESADOS", "PLANOS", "OTROS"]) {
            await fetch(API_URL, {
                method: "POST",
                body: JSON.stringify({ accion: "preparar_sobrescritura_diseno", folioDiseno: folioDiseno, subcarpeta: sub })
            });

            for (const file of (archivosPorSub[sub] || [])) {
                const base64 = await new Promise((res, rej) => {
                    const r = new FileReader();
                    r.onload = () => res(r.result.split(",")[1]);
                    r.onerror = rej;
                    r.readAsDataURL(file);
                });
                await fetch(API_URL, {
                    method: "POST",
                    body: JSON.stringify({
                        accion: "subir_archivo_diseno_pdm",
                        folioDiseno: folioDiseno,
                        subcarpeta: sub,
                        archivo: { nombre: file.name, tipo: file.type || "application/octet-stream", base64: base64 }
                    })
                });
                totalSubidos++;
            }
        }

        let carpetaBorrada = true;
        try {
            await dirPuente.removeEntry(folioDiseno, { recursive: true });
        } catch (eDel) {
            carpetaBorrada = false;
        }

        await fetch(API_URL, {
            method: "POST",
            body: JSON.stringify({ accion: "checkin_diseno_cad", folioDiseno: folioDiseno, usuario: usuarioActual })
        });

        await cargarTodoCAD(true);
        if (ticketActivo && String(ticketActivo.Folio_Diseno || "").trim() === String(folioDiseno).trim()) {
            cargarDetalleDisenoVinculadoOM(folioDiseno);
        }

        alert(carpetaBorrada
            ? `✅ ${folioDiseno} sobrescrito en Drive (${totalSubidos} archivos), limpiado de C:\\CarpetaPuente y desbloqueado.`
            : `✅ ${folioDiseno} sobrescrito en Drive (${totalSubidos} archivos) y desbloqueado.\n\n⚠️ Nota: Cierra Inventor/Mastercam y borra manualmente C:\\CarpetaPuente\\${folioDiseno}.`);
    } catch (e) {
        alert("⚠️ Error en Check-In PDM: " + e.message);
    }
}

async function cancelarBloqueoDiseno(folioDiseno) {
    if (!confirm(`¿Liberar el bloqueo de ${folioDiseno} sin subir cambios?`)) return;
    await fetch(API_URL, {
        method: "POST",
        body: JSON.stringify({ accion: "checkin_diseno_cad", folioDiseno: folioDiseno, usuario: usuarioActual })
    });
    await cargarTodoCAD(true);
    if (ticketActivo && String(ticketActivo.Folio_Diseno || "").trim() === String(folioDiseno).trim()) {
        cargarDetalleDisenoVinculadoOM(folioDiseno);
    }
}

function renderizarTicketsOM() {
    const tbody = document.getElementById("tablaTickets");
    const tickets = dataTallerCache.tickets_cad || [];
    const ordenes = dataTallerCache.ordenes || [];

    const visibles = tickets.filter(t => {
        const est = String(t.Estado_CAD || t.Estado || "Pendiente CAD").trim();
        const omObj = ordenes.find(o => String(o.Folio_OM).trim() === String(t.Folio_OM).trim());
        const cancelada = omObj && String(omObj.Estado_General || "").includes("CANCELADA");
        return !cancelada && (est === "Pendiente CAD" || est === "Rechazado por Ing" || est.includes("CAD"));
    });

    if (visibles.length === 0) {
        tbody.innerHTML = "<tr><td colspan='9'>✅ No hay tickets pendientes en CAD/CAM.</td></tr>";
        return;
    }

    tbody.innerHTML = "";
    [...visibles].reverse().forEach(t => {
        const estado = String(t.Estado_CAD || t.Estado || "Pendiente CAD").trim();
        const omObj = ordenes.find(o => String(o.Folio_OM).trim() === String(t.Folio_OM).trim());

        const clienteTxt = omObj ? omObj.Cliente : "-";
        const cantPiezas = omObj ? `${omObj.Cantidad_Piezas} pzas` : "-";
        const descTxt = omObj ? omObj.Proyecto_Descripcion : obtenerDescTicket(t);
        const entregaTxt = omObj ? String(omObj.Fecha_Entrega).split("T")[0] : obtenerFechaTicket(t);

        const bloqPor = String(t.Ticket_Bloqueado_Por || "").trim();
        const atiende = String(t.Usuario_Atiende_CAD || "").trim();
        const esMio = !bloqPor || bloqPor === usuarioActual;

        const badgeClass = estado.includes("Rechazado") ? "bg-rech" : (estado.includes("Pendiente") ? "bg-pend" : "bg-ok");
        const disBadge = t.Folio_Diseno
            ? `<span class="badge bg-pdm">📁 ${t.Folio_Diseno}</span>`
            : `<span style="color:#94a3b8; font-size:11px;">Sin vincular</span>`;

        const matOm = omObj && omObj.Material_Sugerido_Ventas ? `<div style="font-size:11px; color:#0f766e; margin-top:3px;">🧱 Mat. Ventas: ${omObj.Material_Sugerido_Ventas}</div>` : "";
        const notasOm = omObj && omObj.Notas_Ventas ? `<div style="font-size:11px; color:#0369a1; margin-top:2px;">📝 ${omObj.Notas_Ventas}</div>` : "";
        const numMsgs = omObj && omObj.Chat_Tecnico_OM ? String(omObj.Chat_Tecnico_OM).split(/\r?\n/).filter(Boolean).length : 0;
        const chatTag = numMsgs > 0 ? `<div style="font-size:11px; color:#4f46e5; font-weight:bold; margin-top:2px;">💬 ${numMsgs} msg(s) en Chat Técnico</div>` : "";
        const infoBloq = bloqPor
            ? `<div style="font-size:11px; color:#b45309; font-weight:bold; margin-top:2px;">🔒 Atendiendo: ${bloqPor}</div>`
            : (atiende ? `<div style="font-size:11px; color:#475569; margin-top:2px;">👤 Atendió: ${atiende}</div>` : "");

        const btnAccion = esMio
            ? `<button class="btn" onclick="abrirModalGestion('${t.ID_Ticket}')">${bloqPor === usuarioActual ? '✏️ Continuar Paquete' : '🔒 Tomar y Gestionar'}</button>`
            : `<button class="btn" disabled>🔒 Bloqueado (${bloqPor})</button>`;

        tbody.innerHTML += `
            <tr>
                <td><strong>${t.ID_Ticket}</strong></td>
                <td><strong>${t.Folio_OM}</strong></td>
                <td><strong>${clienteTxt}</strong></td>
                <td style="white-space:pre-wrap;">${descTxt}${matOm}${notasOm}${chatTag}</td>
                <td><strong style="color:#1e40af;">${cantPiezas}</strong></td>
                <td>${disBadge}</td>
                <td>${entregaTxt}</td>
                <td><span class="badge ${badgeClass}">${estado}</span>${infoBloq}</td>
                <td style="white-space:nowrap;">${btnAccion}</td>
            </tr>
        `;
    });
}

function llenarSelectDisenos(idSelect, valorSeleccionado = "") {
    const sel = document.getElementById(idSelect);
    const disenos = dataTallerCache.disenos_cad || [];
    sel.innerHTML = `<option value="">-- Ninguno / Sin vincular --</option>` +
        [...disenos].reverse().map(d => `<option value="${d.Folio_Diseno}" ${d.Folio_Diseno === valorSeleccionado ? "selected" : ""}>${d.Folio_Diseno} — ${d.Nombre_Diseno} (${d.Cliente})</option>`).join("");
}

async function abrirModalGestion(idTicket) {
    await cargarTodoCAD(true);

    const tck = (dataTallerCache.tickets_cad || []).find(x => String(x.ID_Ticket).trim() === String(idTicket).trim());
    if (!tck) return;

    const bloqPor = String(tck.Ticket_Bloqueado_Por || "").trim();
    if (!bloqPor) {
        const resT = await fetch(API_URL, {
            method: "POST",
            body: JSON.stringify({ accion: "tomar_ticket_cad", idTicket: idTicket, usuario: usuarioActual })
        });
        const dataT = await resT.json();
        if (!dataT.exito) {
            alert("🚫 " + dataT.error);
            await cargarTodoCAD(true);
            return;
        }
        await cargarTodoCAD(true);
    }

    ticketActivo = (dataTallerCache.tickets_cad || []).find(x => String(x.ID_Ticket).trim() === String(idTicket).trim()) || tck;
    const omObj = (dataTallerCache.ordenes || []).find(o => String(o.Folio_OM).trim() === String(ticketActivo.Folio_OM).trim());

    document.getElementById("modalTrabajo").style.display = "flex";
    document.getElementById("tituloModal").textContent = `📦 Paquete Técnico: ${ticketActivo.ID_Ticket} — Orden ${ticketActivo.Folio_OM}`;

    const obsBox = document.getElementById("boxObsIng");
    if (ticketActivo.Observaciones_Ing && ticketActivo.Observaciones_Ing !== "Validado por Ingeniería") {
        obsBox.style.display = "block";
        obsBox.innerHTML = `<strong>⚠️ Observaciones de Ingeniería:</strong> ${ticketActivo.Observaciones_Ing}`;
    } else {
        obsBox.style.display = "none";
    }

    const ficha = document.getElementById("fichaOrdenCad");
    if (omObj) {
        const matClienteEsSi = String(omObj.Material_Cliente || "").trim() === "Sí";
        ficha.innerHTML = `
            <div style="font-size:12px; font-weight:800; color:#1e40af; margin-bottom:8px;">📋 DATOS DE LA ORDEN DE MAQUINADO (VENTAS)</div>
            <div class="ficha-grid">
                <div class="ficha-dato"><span>Cliente</span><strong>${omObj.Cliente || "-"}</strong></div>
                <div class="ficha-dato" style="border-color:#93c5fd; background:#dbeafe;"><span>Cantidad a Fabricar</span><strong style="font-size:17px; color:#1d4ed8;">${omObj.Cantidad_Piezas || "-"} piezas</strong></div>
                <div class="ficha-dato"><span>Material en Bruto</span><strong style="color:${matClienteEsSi ? '#15803d' : '#b45309'};">${matClienteEsSi ? '📦 Proporciona Cliente' : '🛒 Comprar / Sobrante'}</strong></div>
                <div class="ficha-dato"><span>Fecha Entrega</span><strong>${String(omObj.Fecha_Entrega).split("T")[0]}</strong></div>
                <div class="ficha-dato"><span>Vendedor</span><strong>${omObj.Usuario_Creador || "-"}</strong></div>
            </div>
            <div class="ficha-dato">
                <span>Proyecto / Descripción de la Pieza</span>
                <div style="margin-top:4px; font-size:14px; font-weight:600; color:#0f172a; white-space:pre-wrap;">${omObj.Proyecto_Descripcion || obtenerDescTicket(ticketActivo)}</div>
                ${omObj.Material_Sugerido_Ventas ? `<div style="margin-top:6px; padding:6px 10px; background:#f0fdfa; border:1px solid #99f6e4; border-radius:6px; color:#0f766e; font-size:12.5px;"><strong>🧱 Material / Materiales Sugeridos por Ventas:</strong> ${omObj.Material_Sugerido_Ventas}</div>` : ""}
                ${omObj.Notas_Ventas ? `<div style="margin-top:6px; padding:6px 10px; background:#e0f2fe; border-radius:6px; color:#075985; font-size:12.5px;"><strong>📝 Notas de Ventas:</strong> ${omObj.Notas_Ventas}</div>` : ""}
            </div>
        `;
    } else {
        ficha.innerHTML = `<strong>Descripción del Trabajo:</strong> ${obtenerDescTicket(ticketActivo)}`;
    }

    document.getElementById("cuerpoChatOmCad").innerHTML = formatearChatBurbujas(omObj ? omObj.Chat_Tecnico_OM : "");
    document.getElementById("txtNuevoMsgChatCad").value = "";

    cancelarEdicionReq();
    cancelarEdicionCam();
    renderizarReqsOM();
    renderizarCamOM();

    llenarSelectDisenos("selDisenoParaTicketOM", ticketActivo.Folio_Diseno || "");
    cargarDetalleDisenoVinculadoOM(ticketActivo.Folio_Diseno || "");
    cargarArchivosDrive();
}

async function enviarMsgChatOmCad() {
    if (!ticketActivo) return;
    const inp = document.getElementById("txtNuevoMsgChatCad");
    const msg = inp.value.trim();
    if (!msg) return;

    const btn = document.getElementById("btnEnviarChatCad");
    btn.disabled = true;

    try {
        await fetch(API_URL, {
            method: "POST",
            body: JSON.stringify({
                accion: "enviar_mensaje_chat_om",
                folioOM: ticketActivo.Folio_OM,
                area: "CAD/CAM",
                usuario: usuarioActual,
                mensaje: msg
            })
        });
        inp.value = "";
        await cargarTodoCAD(true);
        const omObj = (dataTallerCache.ordenes || []).find(o => String(o.Folio_OM).trim() === String(ticketActivo.Folio_OM).trim());
        document.getElementById("cuerpoChatOmCad").innerHTML = formatearChatBurbujas(omObj ? omObj.Chat_Tecnico_OM : "");
    } finally {
        btn.disabled = false;
    }
}

async function liberarTicketActualCAD() {
    if (!ticketActivo) return;
    await fetch(API_URL, {
        method: "POST",
        body: JSON.stringify({ accion: "liberar_ticket_cad", idTicket: ticketActivo.ID_Ticket, usuario: usuarioActual })
    });
    document.getElementById("modalTrabajo").style.display = "none";
    await cargarTodoCAD(true);
}

function cerrarModalTrabajo() {
    document.getElementById("modalTrabajo").style.display = "none";
}

async function vincularDisenoATicketOM(silenciosoAlerta = false) {
    if (!ticketActivo) return;
    const folioDis = document.getElementById("selDisenoParaTicketOM").value;
    const res = await fetch(API_URL, {
        method: "POST",
        body: JSON.stringify({
            accion: "vincular_diseno_ticket",
            tipoTicket: "om",
            idTicket: ticketActivo.ID_Ticket,
            folioDiseno: folioDis,
            usuario: usuarioActual
        })
    });
    const data = await res.json();
    ticketActivo.Folio_Diseno = folioDis;
    await cargarTodoCAD(true);
    cargarDetalleDisenoVinculadoOM(folioDis);

    if (!silenciosoAlerta && folioDis) {
        const extra = data && data.archivosCopiados > 0
            ? `\n\n📁 Se copiaron ${data.archivosCopiados} archivo(s) del levantamiento de Ventas a la subcarpeta OTROS de ${folioDis}.`
            : `\n\n📁 La nota de levantamiento de Ventas quedó guardada en la subcarpeta OTROS de ${folioDis}.`;
        alert(`✅ Diseño ${folioDis} vinculado correctamente.${extra}`);
    }
}

async function cargarDetalleDisenoVinculadoOM(folioDis) {
    const box = document.getElementById("detalleDisenoVinculadoOM");
    const selHoja = document.getElementById("selHojaDesdeDiseno");
    const selNc = document.getElementById("selNcDesdeDiseno");

    archivosDisenoVinculadoCache = [];
    selHoja.style.display = "none";
    selNc.style.display = "none";

    if (!folioDis) {
        box.innerHTML = `<span style="font-size:12px; color:#64748b;">ℹ️ Sin diseño maestro vinculado todavía. Al crear o vincular un diseño, el levantamiento de Ventas se copiará automáticamente a su subcarpeta <strong>OTROS</strong>.</span>`;
        return;
    }

    const disObj = (dataTallerCache.disenos_cad || []).find(d => String(d.Folio_Diseno).trim() === String(folioDis).trim());
    const bloq = disObj && String(disObj.Estado_Bloqueo || "").trim() === "Bloqueado";
    const usrBloq = disObj ? String(disObj.Usuario_Bloqueo || "").trim() : "";
    const esMio = bloq && usrBloq.toLowerCase() === usuarioActual.toLowerCase();

    let barraEstadoPuente = "";
    if (!bloq) {
        barraEstadoPuente = `
            <div style="background:#ffffff; border:1px solid #99f6e4; border-radius:8px; padding:10px 12px; margin-bottom:10px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
                <div>
                    <span class="badge bg-ok">🟢 Disponible en Servidor</span>
                    <span style="font-size:11.5px; color:#475569; margin-left:6px;">${disObj && disObj.Fecha_Bloqueo ? disObj.Fecha_Bloqueo : "Listo para descargar a C:\\CarpetaPuente"}</span>
                </div>
                <button type="button" class="btn btn-teal" onclick="abrirDisenoEnPuente('${folioDis}')">🔒 Abrir en C:\\CarpetaPuente</button>
            </div>
        `;
    } else if (esMio) {
        barraEstadoPuente = `
            <div style="background:#fffbeb; border:2px solid #f59e0b; border-radius:8px; padding:10px 12px; margin-bottom:10px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
                <div>
                    <span class="badge bg-bloq">🟡 En Edición Local en C:\\CarpetaPuente\\${folioDis}</span>
                    <div style="font-size:11.5px; color:#92400e; margin-top:3px;">Cuando termines de guardar en Inventor/CAM, presiona <strong>Sincronizar y Sobrescribir</strong>.</div>
                </div>
                <div style="display:flex; gap:6px; flex-wrap:wrap;">
                    <button type="button" class="btn btn-verde" onclick="sincronizarDisenoDesdePuente('${folioDis}')">🔓 Sincronizar y Sobrescribir</button>
                    <button type="button" class="btn btn-gris" onclick="cancelarBloqueoDiseno('${folioDis}')">Cancelar Bloqueo</button>
                </div>
            </div>
        `;
    } else {
        barraEstadoPuente = `
            <div style="background:#fef2f2; border:1px solid #fecaca; border-radius:8px; padding:10px 12px; margin-bottom:10px;">
                <span class="badge bg-rech">🔒 Bloqueado por ${usrBloq}</span>
                <span style="font-size:12px; color:#991b1b; margin-left:6px;">Otro diseñador está editando este archivo actualmente.</span>
            </div>
        `;
    }

    box.innerHTML = barraEstadoPuente + `<span style="font-size:12px; color:#0f766e;">⏳ Leyendo archivos de ${folioDis}...</span>`;
    try {
        const res = await fetch(`${API_URL}?silencioso=1`, {
            method: "POST",
            body: JSON.stringify({ accion: "listar_archivos_diseno", folioDiseno: folioDis })
        });
        const data = await res.json();
        archivosDisenoVinculadoCache = data.archivos || [];

        const postFiles = archivosDisenoVinculadoCache.filter(a => a.subcarpeta === "POSTPROCESADOS" || a.subcarpeta === "PLANOS");
        if (postFiles.length > 0) {
            selHoja.style.display = "block";
            selNc.style.display = "block";
            selHoja.innerHTML = `<option value="">-- Elegir Hoja/Plano de ${folioDis} (o subir abajo) --</option>` +
                postFiles.map(f => `<option value="${f.url}">📁 [${f.subcarpeta}] ${f.nombre}</option>`).join("");
            selNc.innerHTML = `<option value="">-- Elegir Código NC de ${folioDis} (o subir abajo) --</option>` +
                postFiles.map(f => `<option value="${f.url}">⚙️ [${f.subcarpeta}] ${f.nombre}</option>`).join("");
        }

        const listaHtml = archivosDisenoVinculadoCache.length === 0
            ? `<span style="font-size:12px; color:#b45309;">⚠️ La carpeta ${folioDis} aún no tiene archivos subidos.</span>`
            : `<div style="font-size:12px; font-weight:bold; color:#0f766e;">Archivos guardados en ${folioDis} (${archivosDisenoVinculadoCache.length}):</div>
                <div class="lista-archivos-pdm">` +
            archivosDisenoVinculadoCache.map(a => `<span class="chip-archivo">📄 [${a.subcarpeta}] ${a.nombre} <button type="button" style="border:none; background:#2563eb; color:white; border-radius:4px; cursor:pointer; font-size:10px; padding:2px 6px;" onclick="abrirVisorArchivo('${a.id}', '${a.nombre}')">👁️ Ver</button></span>`).join("") +
            `</div>`;

        box.innerHTML = barraEstadoPuente + listaHtml;
    } catch (e) {
        box.innerHTML = barraEstadoPuente + `<span style="font-size:12px; color:#b45309;">⚠️ No se pudieron listar archivos de ${folioDis} (${e.message}).</span>`;
    }
}

function renderizarReqsOM() {
    const folioBuscado = String(ticketActivo.Folio_OM || "").trim();
    reqsOmCache = (dataTallerCache.requisiciones || []).filter(r => {
        const omFila = String(r.Folio_OM || r.Orden_OM || r.OM || "").trim();
        return omFila === folioBuscado;
    });

    const tbody = document.getElementById("tablaReqsOM");
    tbody.innerHTML = reqsOmCache.length ? "" : "<tr><td colspan='7'>Sin material agregado aún para esta orden.</td></tr>";

    const selCamMat = document.getElementById("camReqMatSelect");
    const prevMatVal = selCamMat.value;
    selCamMat.innerHTML = `<option value="">-- Usa pieza del paso anterior --</option>` +
        reqsOmCache.map(r => `<option value="${r.ID_Req}">📦 ${r.ID_Req}: ${r.Material} (${r.Medidas_Bruto}) x ${r.Cantidad}</option>`).join("");
    selCamMat.value = prevMatVal;

    reqsOmCache.forEach(r => {
        const est = String(r.Estado_Material || "Pendiente Aprobación Ing").trim();
        const editable = (est === "Pendiente Aprobación Ing" || est === "Devuelto a Ing (Duda Compras)" || est === "Modificación Autorizada por Compras");
        tbody.innerHTML += `
            <tr>
                <td><strong>${r.ID_Req}</strong></td>
                <td>${r.Material}</td>
                <td>${r.Medidas_Bruto}</td>
                <td>${r.Cantidad}</td>
                <td>${est}</td>
                <td>${formatearChatBurbujas(r.Comentarios)}</td>
                <td style="white-space:nowrap;">
                    ${editable ? `
                        <button type="button" class="btn" onclick='editarReq(${JSON.stringify(r)})'>✏️</button>
                        <button type="button" class="btn btn-rojo" onclick="eliminarReq('${r.ID_Req}')">🗑️</button>
                    ` : `<span style="font-size:11px; color:#64748b;">🔒 Bloqueado</span>`}
                </td>
            </tr>
        `;
    });
}

function editarReq(req) {
    document.getElementById("editReqId").value = req.ID_Req;
    document.getElementById("reqMat").value = req.Material;
    document.getElementById("reqMed").value = req.Medidas_Bruto;
    document.getElementById("reqCant").value = req.Cantidad;
    document.getElementById("reqCom").value = req.Comentarios || "";
    document.getElementById("btnGuardarReq").textContent = "💾 Guardar Cambios";
    document.getElementById("btnCancelarReq").style.display = "inline-block";
}

function cancelarEdicionReq() {
    document.getElementById("formReq").reset();
    document.getElementById("editReqId").value = "";
    document.getElementById("btnGuardarReq").textContent = "+ Agregar Material";
    document.getElementById("btnCancelarReq").style.display = "none";
}

async function eliminarReq(idReq) {
    if (!confirm("¿Eliminar esta requisición de material?")) return;
    const res = await fetch(API_URL, { method: "POST", body: JSON.stringify({ accion: "eliminar_requisicion", idReq: idReq, usuario: usuarioActual }) });
    const data = await res.json();
    if (!data.exito) alert("❌ " + data.error);
    await cargarTodoCAD(true);
    renderizarReqsOM();
}

document.getElementById("formReq").addEventListener("submit", async function (e) {
    e.preventDefault();
    const editId = document.getElementById("editReqId").value;
    const accion = editId ? "editar_requisicion" : "agregar_requisicion";
    const btn = document.getElementById("btnGuardarReq");
    btn.disabled = true;

    try {
        const res = await fetch(API_URL, {
            method: "POST",
            body: JSON.stringify({
                accion: accion,
                idReq: editId,
                folioOM: ticketActivo.Folio_OM,
                material: document.getElementById("reqMat").value.trim(),
                medidas: document.getElementById("reqMed").value.trim(),
                cantidad: document.getElementById("reqCant").value,
                comentarios: document.getElementById("reqCom").value.trim(),
                usuario: usuarioActual
            })
        });
        const data = await res.json();
        if (!data.exito) {
            alert("❌ Error al guardar requisición: " + data.error);
        } else {
            cancelarEdicionReq();
            await cargarTodoCAD(true);
            renderizarReqsOM();
        }
    } catch (err) {
        alert("⚠️ Error de conexión al guardar requisición: " + err.message);
    } finally {
        btn.disabled = false;
    }
});

function actualizarCamposSegunTipoOp() {
    const tipo = document.getElementById("camTipoOp").value;
    const boxNc = document.getElementById("boxArchivoNc");
    const lblHoja = document.getElementById("lblArchivoHoja");

    if (tipo === "CNC") {
        boxNc.style.display = "block";
        lblHoja.textContent = "Hoja de Taller (HTML/PDF)";
    } else if (tipo === "Convencional") {
        boxNc.style.display = "none";
        lblHoja.textContent = "Plano / Croquis Convencional (Opcional)";
    } else {
        boxNc.style.display = "none";
        lblHoja.textContent = "Instructivo / Referencia Manual (Opcional)";
    }
}

function renderizarCamOM() {
    const folioBuscado = String(ticketActivo.Folio_OM || "").trim();
    pasosCamCache = (dataTallerCache.operaciones_cam || []).filter(p => String(p.Folio_OM || "").trim() === folioBuscado);
    const tbody = document.getElementById("tablaCamOM");
    tbody.innerHTML = pasosCamCache.length ? "" : "<tr><td colspan='9'>Sin operaciones registradas.</td></tr>";

    pasosCamCache.forEach(p => {
        const tipoOp = p.Tipo_Operacion || "CNC";
        const reqMat = reqsOmCache.find(x => String(x.ID_Req).trim() === String(p.ID_Req_Material || "").trim());
        const matTxt = reqMat ? `📦 ${reqMat.ID_Req} (${reqMat.Material})` : `<span style="color:#64748b;">Paso anterior</span>`;

        const btnHoja = p.Archivo_Hoja_Taller
            ? `<button type="button" class="btn" style="padding:4px 8px; font-size:11px;" onclick="abrirVisorArchivo('${p.Archivo_Hoja_Taller}', 'Hoja_Paso_${p.Numero_Paso}')">👁️ Ver</button>`
            : "-";
        const btnNc = (tipoOp === "CNC" && p.Archivo_Programa_NC)
            ? `<button type="button" class="btn btn-verde" style="padding:4px 8px; font-size:11px;" onclick="abrirVisorArchivo('${p.Archivo_Programa_NC}', 'Programa_Paso_${p.Numero_Paso}.nc')">👁️ Ver NC</button>`
            : (tipoOp === "CNC" ? "-" : "N/A");

        tbody.innerHTML += `
            <tr>
                <td><span class="badge ${tipoOp === 'CNC' ? 'bg-ok' : (tipoOp === 'Convencional' ? 'bg-bloq' : 'bg-pdm')}">${tipoOp}</span></td>
                <td>${p.Pieza}</td>
                <td>Paso ${p.Numero_Paso}</td>
                <td style="font-size:12px;">${matTxt}</td>
                <td>${btnHoja}</td>
                <td>${btnNc}</td>
                <td>${p.Tiempo_Estimado_Min} min</td>
                <td>${p.Comentarios || "-"}</td>
                <td style="white-space:nowrap;">
                    <button type="button" class="btn" onclick='editarCam(${JSON.stringify(p)})'>✏️</button>
                    <button type="button" class="btn btn-rojo" onclick="eliminarCam('${p.ID_Paso}')">🗑️</button>
                </td>
            </tr>
        `;
    });
}

function editarCam(paso) {
    document.getElementById("editCamId").value = paso.ID_Paso;
    document.getElementById("camTipoOp").value = paso.Tipo_Operacion || "CNC";
    actualizarCamposSegunTipoOp();
    document.getElementById("camPieza").value = paso.Pieza;
    document.getElementById("camPaso").value = paso.Numero_Paso;
    document.getElementById("camReqMatSelect").value = paso.ID_Req_Material || "";
    document.getElementById("camTiempo").value = paso.Tiempo_Estimado_Min;
    document.getElementById("camCom").value = paso.Comentarios || "";
    document.getElementById("btnGuardarCam").textContent = "💾 Guardar Paso";
    document.getElementById("btnCancelarCam").style.display = "inline-block";
}

function cancelarEdicionCam() {
    document.getElementById("formCam").reset();
    document.getElementById("editCamId").value = "";
    document.getElementById("camTipoOp").value = "CNC";
    actualizarCamposSegunTipoOp();
    document.getElementById("btnGuardarCam").textContent = "+ Agregar Paso";
    document.getElementById("btnCancelarCam").style.display = "none";
}

async function eliminarCam(idPaso) {
    if (!confirm("¿Eliminar esta operación de la ruta?")) return;
    await fetch(API_URL, {
        method: "POST",
        body: JSON.stringify({
            accion: "eliminar_paso_cam",
            idPaso: idPaso,
            preservarArchivosPdm: Boolean(ticketActivo && ticketActivo.Folio_Diseno),
            usuario: usuarioActual
        })
    });
    await cargarTodoCAD(true);
    renderizarCamOM();
}

function leerArchivoBase64(file) {
    return new Promise((resolve) => {
        if (!file) return resolve(null);
        const reader = new FileReader();
        reader.onload = () => resolve({ nombre: file.name, tipo: file.type || "application/octet-stream", base64: reader.result.split(",")[1] });
        reader.readAsDataURL(file);
    });
}

document.getElementById("formCam").addEventListener("submit", async function (e) {
    e.preventDefault();
    const btn = document.getElementById("btnGuardarCam");
    btn.disabled = true;

    try {
        const editId = document.getElementById("editCamId").value;
        const tipoOp = document.getElementById("camTipoOp").value;
        const idReqMat = document.getElementById("camReqMatSelect").value;

        const urlHojaExist = document.getElementById("selHojaDesdeDiseno").value;
        const urlNcExist = tipoOp === "CNC" ? document.getElementById("selNcDesdeDiseno").value : "";

        const fileHtml = urlHojaExist ? null : await leerArchivoBase64(document.getElementById("camFileHtml").files[0]);
        const fileNc = (tipoOp === "CNC" && !urlNcExist) ? await leerArchivoBase64(document.getElementById("camFileNc").files[0]) : null;

        const res = await fetch(API_URL, {
            method: "POST",
            body: JSON.stringify({
                accion: editId ? "editar_paso_cam" : "agregar_paso_cam_archivo",
                idPaso: editId,
                folioOM: ticketActivo.Folio_OM,
                tipoOperacion: tipoOp,
                idReqMaterial: idReqMat,
                pieza: document.getElementById("camPieza").value.trim(),
                numPaso: document.getElementById("camPaso").value,
                tiempoEst: document.getElementById("camTiempo").value,
                comentarios: document.getElementById("camCom").value.trim(),
                urlHtmlExistente: urlHojaExist,
                urlNcExistente: urlNcExist,
                archivoHtml: fileHtml,
                archivoNc: fileNc,
                limpiarNc: (tipoOp !== "CNC"),
                usuario: usuarioActual
            })
        });
        const data = await res.json();
        if (!data.exito) {
            alert("❌ Error al guardar paso: " + data.error);
        } else {
            cancelarEdicionCam();
            await cargarTodoCAD(true);
            renderizarCamOM();
        }
    } finally {
        btn.disabled = false;
    }
});

async function cargarArchivosDrive() {
    const div = document.getElementById("listaArchivosDrive");
    div.textContent = "⏳ Leyendo archivos adjuntos de la orden...";
    try {
        const res = await fetch(`${API_URL}?silencioso=1`, {
            method: "POST",
            body: JSON.stringify({ accion: "listar_archivos_carpeta", folioOM: ticketActivo.Folio_OM })
        });
        const data = await res.json();
        const lista = data.archivos || [];
        if (lista.length === 0) {
            div.innerHTML = "📂 Sin archivos adicionales subidos directo a la orden.";
        } else {
            div.innerHTML = "<strong>Archivos adjuntos en la orden (incluye Levantamiento de Ventas):</strong><br>" + lista.map(a =>
                `<button type="button" class="btn" style="margin:4px 6px 0 0; padding:4px 10px; font-size:11px;" onclick="abrirVisorArchivo('${a.id}', '${a.nombre}')">👁️ ${a.nombre} (${a.carpeta})</button>`
            ).join("");
        }
    } catch (e) {
        div.innerHTML = "📂 Sin archivos adjuntos.";
    }
}

async function subirArchivosSeleccionados() {
    const input = document.getElementById("inputArchivosInventor");
    if (!input.files.length) return alert("⚠️ Selecciona uno o varios archivos primero.");

    const btn = document.getElementById("btnSubirInventor");
    btn.disabled = true;

    for (let i = 0; i < input.files.length; i++) {
        const archivoObj = await leerArchivoBase64(input.files[i]);
        await fetch(API_URL, {
            method: "POST",
            body: JSON.stringify({
                accion: "subir_archivo_diseno_individual",
                folioOM: ticketActivo.Folio_OM,
                subcarpeta: "Diseno_Inventor",
                archivo: archivoObj,
                usuario: usuarioActual
            })
        });
    }

    input.value = "";
    btn.disabled = false;
    cargarArchivosDrive();
}

async function limpiarPaqueteCompletoCAD() {
    if (!ticketActivo) return;
    if (!confirm(`⚠️ ¿Limpiar por completo las operaciones CAM, requisiciones y vínculo de diseño de ${ticketActivo.Folio_OM}?`)) return;

    await fetch(API_URL, {
        method: "POST",
        body: JSON.stringify({
            accion: "limpiar_paquete_cad",
            folioOM: ticketActivo.Folio_OM,
            idTicket: ticketActivo.ID_Ticket,
            usuario: usuarioActual
        })
    });

    await cargarTodoCAD(true);
    await abrirModalGestion(ticketActivo.ID_Ticket);
}

async function enviarPaqueteAIngenieria() {
    if (pasosCamCache.length === 0) return alert("⚠️ Agrega al menos una operación antes de enviar.");
    if (!confirm("¿Confirmas que todo el paquete está completo para enviarlo a revisión de Ingeniería?")) return;

    const btn = document.getElementById("btnFinalizar");
    btn.disabled = true;

    await fetch(API_URL, {
        method: "POST",
        body: JSON.stringify({
            accion: "finalizar_envio_ingenieria",
            idTicket: ticketActivo.ID_Ticket,
            folioOM: ticketActivo.Folio_OM,
            folioDiseno: ticketActivo.Folio_Diseno || "",
            usuario: usuarioActual
        })
    });

    alert(`🚀 Paquete enviado a Ingeniería (Atendido por: ${usuarioActual}).`);
    document.getElementById("modalTrabajo").style.display = "none";
    btn.disabled = false;
    await cargarTodoCAD(true);
}

// =========================================================================
// TICKETS INTERNOS Y PARO DE MÁQUINA ÁGIL
// =========================================================================
function renderizarTicketsInternos() {
    const tbody = document.getElementById("tablaTicketsInternos");
    const lista = dataTallerCache.tickets_internos_cad || [];

    if (lista.length === 0) {
        tbody.innerHTML = "<tr><td colspan='9'>No hay solicitudes internas registradas.</td></tr>";
        return;
    }

    tbody.innerHTML = "";
    [...lista].reverse().forEach(t => {
        const esParo = String(t.Prioridad || "") === "PARO DE MÁQUINA" || String(t.Estado || "").includes("Paro de Máquina");
        const badgeClass = esParo ? "bg-rech" : (t.Estado === "Entregado / Cerrado" || t.Estado === "Retrabajo Temporal Liberado" ? "bg-ok" : "bg-pend");
        const disBadge = t.Folio_Diseno
            ? `<span class="badge bg-pdm">📁 ${t.Folio_Diseno}</span>`
            : `<span style="color:#94a3b8; font-size:11px;">Sin vincular</span>`;

        const tr = document.createElement("tr");
        if (esParo && t.Estado !== "Retrabajo Temporal Liberado" && t.Estado !== "Entregado / Cerrado") {
            tr.style.backgroundColor = "#fef2f2";
        }

        tr.innerHTML = `
            <td><strong>${t.ID_Ticket_Int}</strong></td>
            <td>${t.Solicitante}</td>
            <td><strong>${t.Titulo_Pieza}</strong></td>
            <td>${disBadge}</td>
            <td><span class="badge ${esParo ? 'bg-rech' : 'bg-pend'}">${t.Prioridad}</span></td>
            <td>${String(t.Fecha_Solicitada).split("T")[0]}</td>
            <td>${t.Fecha_Compromiso_CAD ? String(t.Fecha_Compromiso_CAD).split("T")[0] : "-"}</td>
            <td><span class="badge ${badgeClass}">${t.Estado}</span></td>
            <td><button class="btn ${esParo ? 'btn-rojo' : ''}" onclick="abrirModalTicketInterno('${t.ID_Ticket_Int}')">${esParo ? '🚨 Atender Paro' : '💬 Gestionar'}</button></td>
        `;
        tbody.appendChild(tr);
    });
}

async function abrirModalTicketInterno(idTckInt) {
    await cargarTodoCAD(true);
    const t = (dataTallerCache.tickets_internos_cad || []).find(x => String(x.ID_Ticket_Int).trim() === String(idTckInt).trim());
    if (!t) return;

    ticketInternoActivo = t;
    const esParo = String(t.Prioridad || "") === "PARO DE MÁQUINA" || String(t.Estado || "").includes("Paro de Máquina") || String(t.Estado || "").includes("Validación Ingeniería");

    document.getElementById("modalTicketInterno").style.display = "flex";
    document.getElementById("tituloTicketInt").textContent = `${esParo ? '🚨 PARO MÁQUINA:' : 'Solicitud Interna:'} ${t.ID_Ticket_Int}`;
    document.getElementById("infoTicketInt").innerHTML = `<strong>Solicitó:</strong> ${t.Solicitante} | <strong>Prioridad:</strong> ${t.Prioridad}<br><strong>Detalle:</strong> ${t.Descripcion}`;
    document.getElementById("chatTicketInt").innerHTML = formatearChatBurbujas(t.Comentarios_Chat || t.Bitacora_Chat || "");

    llenarSelectDisenos("selDisenoParaTicketInt", t.Folio_Diseno || "");

    const boxRework = document.getElementById("boxRetrabajoUrgenteCAD");
    const boxNormForm = document.getElementById("boxControlesNormalesInt");
    const boxNormBtns = document.getElementById("boxBotonesNormalesInt");

    if (esParo) {
        boxRework.style.display = "block";
        boxNormForm.style.display = "none";
        boxNormBtns.style.display = "none";

        const huboScrap = String(t.Hubo_Scrap || "No").trim() === "Sí";
        document.getElementById("infoScrapParo").innerHTML = huboScrap
            ? `<span style="color:#991b1b; background:#fee2e2; padding:4px 8px; border-radius:6px;">⚠️ HUBO SCRAP REPORTADO: Al seleccionar el rescate pasará por validación rápida de Ingeniería.</span>`
            : `<span style="color:#166534; background:#dcfce7; padding:4px 8px; border-radius:6px;">✅ RESCATE SIN SCRAP: Al liberar se enviará directo a Producción.</span>`;

        actualizarBotonesPuenteParo();
        cargarArchivosRescateDeDiseno();
    } else {
        boxRework.style.display = "none";
        boxNormForm.style.display = "grid";
        boxNormBtns.style.display = "flex";
        document.getElementById("intMensaje").value = "";
        document.getElementById("intFechaCompromiso").value = t.Fecha_Compromiso_CAD && String(t.Fecha_Compromiso_CAD).includes("-")
            ? String(t.Fecha_Compromiso_CAD).split("T")[0]
            : String(t.Fecha_Solicitada).split("T")[0];
    }
}

function actualizarBotonesPuenteParo() {
    if (!ticketInternoActivo || !ticketInternoActivo.Folio_Diseno) {
        document.getElementById("btnAbrirDisenoParo").style.display = "none";
        document.getElementById("btnSyncDisenoParo").style.display = "none";
        return;
    }
    const disObj = (dataTallerCache.disenos_cad || []).find(d => String(d.Folio_Diseno).trim() === String(ticketInternoActivo.Folio_Diseno).trim());
    const bloqPorMio = disObj && String(disObj.Estado_Bloqueo) === "Bloqueado" && String(disObj.Usuario_Bloqueo) === usuarioActual;
    document.getElementById("btnAbrirDisenoParo").style.display = bloqPorMio ? "none" : "inline-block";
    document.getElementById("btnSyncDisenoParo").style.display = bloqPorMio ? "inline-block" : "none";
}

async function abrirDisenoParoEnPuente() {
    if (!ticketInternoActivo || !ticketInternoActivo.Folio_Diseno) return alert("⚠️ Vincula primero el diseño PDM.");
    await abrirDisenoEnPuente(ticketInternoActivo.Folio_Diseno);
    actualizarBotonesPuenteParo();
}

async function sincronizarDisenoParoDesdePuente() {
    if (!ticketInternoActivo || !ticketInternoActivo.Folio_Diseno) return;
    await sincronizarDisenoDesdePuente(ticketInternoActivo.Folio_Diseno);
    actualizarBotonesPuenteParo();
    cargarArchivosRescateDeDiseno();
}

async function cargarArchivosRescateDeDiseno() {
    const sel = document.getElementById("selArchivoRescateExistente");
    const folioDis = ticketInternoActivo ? ticketInternoActivo.Folio_Diseno : "";
    if (!folioDis) {
        sel.innerHTML = `<option value="">-- Vincula arriba el diseño PDM primero --</option>`;
        return;
    }
    sel.innerHTML = `<option value="">⏳ Leyendo carpeta POSTPROCESADOS de ${folioDis}...</option>`;
    const res = await fetch(`${API_URL}?silencioso=1`, {
        method: "POST",
        body: JSON.stringify({ accion: "listar_archivos_diseno", folioDiseno: folioDis })
    });
    const data = await res.json();
    const archivos = (data.archivos || []).filter(a => a.subcarpeta === "POSTPROCESADOS" || a.subcarpeta === "PLANOS");
    if (archivos.length === 0) {
        sel.innerHTML = `<option value="">-- No hay archivos en POSTPROCESADOS de ${folioDis} --</option>`;
    } else {
        sel.innerHTML = `<option value="">-- Selecciona el programa/archivo de rescate --</option>` +
            archivos.map(a => `<option value="${a.url}" data-nombre="${a.nombre}">⚙️ [${a.subcarpeta}] ${a.nombre}</option>`).join("");
    }
}

async function liberarRetrabajoUrgente() {
    if (!ticketInternoActivo) return;
    const matchOm = String(ticketInternoActivo.Titulo_Pieza || ticketInternoActivo.Descripcion).match(/OM-2026-\d+/);
    const folioOM = matchOm ? matchOm[0] : "";
    if (!folioOM) return alert("⚠️ No se detectó el folio OM.");

    const sel = document.getElementById("selArchivoRescateExistente");
    const archivoUrl = sel.value;
    if (!archivoUrl) return alert("⚠️ Selecciona el archivo de rescate existente en la carpeta del diseño.");
    const archivoNombre = sel.options[sel.selectedIndex].getAttribute("data-nombre") || "Programa_Rescate";
    const mensaje = document.getElementById("reworkMensaje").value.trim();
    if (!mensaje) return alert("⚠️ Escribe las indicaciones de rescate para el operador.");

    const btn = document.getElementById("btnLiberarRework");
    btn.disabled = true;

    try {
        const res = await fetch(API_URL, {
            method: "POST",
            body: JSON.stringify({
                accion: "entregar_retrabajo_urgente_cad",
                idTicket: ticketInternoActivo.ID_Ticket_Int,
                folioOM: folioOM,
                usuario: usuarioActual,
                archivoUrl: archivoUrl,
                archivoNombre: archivoNombre,
                mensaje: mensaje
            })
        });
        const data = await res.json();
        if (data.exito) {
            alert(data.requiereIng
                ? "🔍 Rescate enviado a validación rápida de Ingeniería (porque hubo Scrap)."
                : "⚡ ¡Programa de rescate liberado directo a Producción!");
            document.getElementById("modalTicketInterno").style.display = "none";
            await cargarTodoCAD(true);
        }
    } finally {
        btn.disabled = false;
    }
}

async function vincularDisenoATicketInterno() {
    if (!ticketInternoActivo) return;
    const folioDis = document.getElementById("selDisenoParaTicketInt").value;
    await fetch(API_URL, {
        method: "POST",
        body: JSON.stringify({
            accion: "vincular_diseno_ticket",
            tipoTicket: "interno",
            idTicket: ticketInternoActivo.ID_Ticket_Int,
            folioDiseno: folioDis,
            usuario: usuarioActual
        })
    });
    ticketInternoActivo.Folio_Diseno = folioDis;
    await cargarTodoCAD(true);
    actualizarBotonesPuenteParo();
    cargarArchivosRescateDeDiseno();
}

async function guardarRespuestaTicketInterno() {
    if (!ticketInternoActivo) return;
    const fechaComp = document.getElementById("intFechaCompromiso").value;
    const nuevoEst = document.getElementById("intNuevoEstado").value;
    const msg = document.getElementById("intMensaje").value.trim();
    const folioDis = document.getElementById("selDisenoParaTicketInt").value;

    if (!fechaComp) return alert("⚠️ Define la fecha compromiso.");

    const btn = document.getElementById("btnResponderInt");
    btn.disabled = true;

    await fetch(API_URL, {
        method: "POST",
        body: JSON.stringify({
            accion: "responder_ticket_interno_cad",
            idTicket: ticketInternoActivo.ID_Ticket_Int,
            fechaCompromiso: fechaComp,
            nuevoEstado: nuevoEst,
            folioDiseno: folioDis,
            mensaje: msg || `Actualizó estatus a ${nuevoEst}`,
            usuario: usuarioActual
        })
    });

    document.getElementById("modalTicketInterno").style.display = "none";
    btn.disabled = false;
    await cargarTodoCAD(true);
}

inicializarBannerPuente();
cargarTodoCAD(true);