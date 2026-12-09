const usuarioActual = JSON.parse(sessionStorage.getItem("sesionTaller")).nombre;
const KEY_VISTOS = `chatVistos_${usuarioActual}`;

let estadoChat = { fechaDia: "", usuarios: [], grupos: [], mensajes: [], presencia: {} };
let canalActivo = { id: "GENERAL", nombre: "# General Taller", tipo: "general", destinatarios: [], creador: "" };
let archivoAdjuntoBase64 = null;
let replyMensajeObj = null;
let ultimoPulsoTypingMs = 0;

function escHtmlChat(s) {
    return String(s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function actualizarBotonPermisoWindows() {
    const btn = document.getElementById("btnActivarNotifWin");
    if (!btn) return;
    if (!("Notification" in window) || Notification.permission === "granted") {
        btn.style.display = "none";
    }
}

function solicitarPermisoWindowsManual() {
    if (!("Notification" in window)) return alert("Tu navegador no soporta notificaciones de escritorio.");
    Notification.requestPermission().then(perm => {
        actualizarBotonPermisoWindows();
        if (perm === "granted") {
            new Notification("✅ Alertas de Windows Activadas", { body: "Recibirás avisos y zumbidos del chat aunque minimices el navegador." });
        }
    });
}

function obtenerVistosLocal() {
    try { return JSON.parse(localStorage.getItem(KEY_VISTOS) || "[]"); } catch (e) { return []; }
}

function marcarIdsComoVistos(listaIds) {
    if (!listaIds || listaIds.length === 0) return;
    try {
        const actuales = obtenerVistosLocal();
        let cambio = false;
        listaIds.forEach(id => {
            if (!actuales.includes(id)) {
                actuales.push(id);
                cambio = true;
            }
        });
        if (cambio) {
            if (actuales.length > 400) actuales.splice(0, actuales.length - 400);
            localStorage.setItem(KEY_VISTOS, JSON.stringify(actuales));
        }
    } catch (e) { }
}

function construirIdCanalDirecto(u1, u2) {
    return "DM_" + [String(u1).trim(), String(u2).trim()].sort((a, b) => a.localeCompare(b)).join("__");
}

function notificarEscribiendoChat() {
    const ahora = Date.now();
    if (ahora - ultimoPulsoTypingMs < 2200) return;
    ultimoPulsoTypingMs = ahora;

    fetch(`${API_URL}?silencioso=1`, {
        method: "POST",
        body: JSON.stringify({
            accion: "pulso_chat_rapido",
            usuario: usuarioActual,
            estado: window._estadoPresenciaTaller || "online",
            escribiendoEn: canalActivo.id
        })
    }).catch(() => { });
}

// Pegar recortes / capturas de Windows con Ctrl + V
document.getElementById("txtMensajeChat").addEventListener("paste", function (ev) {
    const items = (ev.clipboardData || ev.originalEvent?.clipboardData)?.items;
    if (!items) return;
    for (const item of items) {
        if (item.type && item.type.startsWith("image/")) {
            ev.preventDefault();
            const blob = item.getAsFile();
            const reader = new FileReader();
            reader.onload = () => {
                const nombreRecorte = `Captura_${new Date().toTimeString().slice(0, 8).replace(/:/g, "")}.png`;
                archivoAdjuntoBase64 = {
                    nombre: nombreRecorte,
                    tipo: blob.type || "image/png",
                    base64: reader.result.split(",")[1]
                };
                document.getElementById("nombreArchivoChatSel").textContent = `🖼️ Recorte de pantalla pegado: ${nombreRecorte}`;
                document.getElementById("previewArchivoChat").style.display = "flex";
            };
            reader.readAsDataURL(blob);
            break;
        }
    }
});

async function sincronizarChat(primerCarga = false) {
    try {
        const estActual = window._estadoPresenciaTaller || "online";
        const url = `${API_URL}?tabla=chat_hoy&usr=${encodeURIComponent(usuarioActual)}&est=${encodeURIComponent(estActual)}${primerCarga ? '' : '&silencioso=1'}&t=${Date.now()}`;
        const res = await fetch(url, { cache: "no-store" });
        const data = await res.json();
        if (!data || !data.exito) return;

        estadoChat = data;
        document.getElementById("badgeFechaChat").textContent = `📅 Hoy: ${data.fechaDia}`;

        if (primerCarga) {
            const params = new URLSearchParams(window.location.search);
            const canalParam = params.get("canal");
            if (canalParam) seleccionarCanalPorId(canalParam);
        }

        if (canalActivo.tipo === "grupo") {
            const sigueExistiendo = (estadoChat.grupos || []).some(g => g.idGrupo === canalActivo.id);
            if (!sigueExistiendo) {
                canalActivo = { id: "GENERAL", nombre: "# General Taller", tipo: "general", destinatarios: [], creador: "" };
            }
        }

        renderizarSidebarCanales();
        renderizarMensajesSalaActiva(primerCarga);
    } catch (e) { }
}

function seleccionarCanalPorId(canalId) {
    if (canalId === "GENERAL") {
        canalActivo = { id: "GENERAL", nombre: "# General Taller", tipo: "general", destinatarios: [], creador: "" };
        return;
    }
    const grp = (estadoChat.grupos || []).find(g => g.idGrupo === canalId);
    if (grp) {
        canalActivo = { id: grp.idGrupo, nombre: `👥 ${grp.nombre}`, tipo: "grupo", destinatarios: grp.miembros || [], creador: grp.creador || "" };
        return;
    }
    if (canalId.startsWith("DM_")) {
        const partes = canalId.replace("DM_", "").split("__");
        const otro = partes.find(p => p.toLowerCase() !== usuarioActual.toLowerCase()) || partes[0];
        canalActivo = { id: canalId, nombre: `👤 ${otro}`, tipo: "directo", destinatarios: [usuarioActual, otro], creador: "" };
    }
}

function contarNoLeidosCanal(canalId) {
    const vistos = obtenerVistosLocal();
    return (estadoChat.mensajes || []).filter(m =>
        !m.eliminado &&
        m.canalId === canalId &&
        String(m.remitente || "").toLowerCase() !== usuarioActual.toLowerCase() &&
        !vistos.includes(m.idMsg)
    ).length;
}

function obtenerInfoPresenciaUsuario(nombreUsr) {
    const mapa = estadoChat.presencia || {};
    const entry = mapa[nombreUsr] || Object.entries(mapa).find(([k]) => k.toLowerCase() === String(nombreUsr).toLowerCase())?.[1];
    if (!entry) {
        return { clase: "dot-offline", texto: "Fuera de línea" };
    }
    if (entry.estado === "ausente") {
        return { clase: "dot-ausente", texto: "Ausente (pantalla bloqueada)" };
    }
    return { clase: "dot-online", texto: "Activo en el sistema" };
}

function renderizarSidebarCanales() {
    const nlGen = contarNoLeidosCanal("GENERAL");
    document.getElementById("listaCanalGeneral").innerHTML = `
        <div class="item-canal ${canalActivo.id === 'GENERAL' ? 'activo' : ''}" onclick="cambiarCanal('GENERAL', '# General Taller', 'general', [], '')">
            <span># General Taller</span>
            ${nlGen > 0 ? `<span class="badge-unread">${nlGen}</span>` : ''}
        </div>
    `;

    const misGrupos = (estadoChat.grupos || []).filter(g =>
        Array.isArray(g.miembros) && g.miembros.some(m => String(m).toLowerCase() === usuarioActual.toLowerCase())
    );
    const boxGrp = document.getElementById("listaGruposChat");
    boxGrp.innerHTML = misGrupos.length === 0
        ? `<div style="padding:8px 14px; font-size:12px; color:#64748b;">Sin grupos aún</div>`
        : misGrupos.map(g => {
            const nl = contarNoLeidosCanal(g.idGrupo);
            return `
                <div class="item-canal ${canalActivo.id === g.idGrupo ? 'activo' : ''}" onclick='cambiarCanal("${g.idGrupo}", "👥 ${escHtmlChat(g.nombre)}", "grupo", ${JSON.stringify(g.miembros)}, "${escHtmlChat(g.creador || '')}")'>
                    <span>👥 ${escHtmlChat(g.nombre)}</span>
                    ${nl > 0 ? `<span class="badge-unread">${nl}</span>` : ''}
                </div>
            `;
        }).join("");

    const otrosUsuarios = (estadoChat.usuarios || []).filter(u => String(u).toLowerCase() !== usuarioActual.toLowerCase());
    document.getElementById("listaUsuariosChat").innerHTML = otrosUsuarios.map(u => {
        const dmId = construirIdCanalDirecto(usuarioActual, u);
        const nl = contarNoLeidosCanal(dmId);
        const pres = obtenerInfoPresenciaUsuario(u);
        return `
            <div class="item-canal ${canalActivo.id === dmId ? 'activo' : ''}" onclick='cambiarCanal("${dmId}", "👤 ${escHtmlChat(u)}", "directo", ${JSON.stringify([usuarioActual, u])}, "")' title="${pres.texto}">
                <span style="display:flex; align-items:center;">
                    <i class="dot-estado ${pres.clase}"></i>${escHtmlChat(u)}
                </span>
                ${nl > 0 ? `<span class="badge-unread">${nl}</span>` : ''}
            </div>
        `;
    }).join("");
}

function cambiarCanal(id, nombre, tipo, destinatarios, creador = "") {
    canalActivo = { id, nombre, tipo, destinatarios, creador };
    limpiarReplyChat();
    renderizarSidebarCanales();
    renderizarMensajesSalaActiva(true);
}

function actualizarBannerEscribiendoEnSala() {
    const lbl = document.getElementById("indicadorEscribiendo");
    if (!lbl) return;
    const mapa = estadoChat.presencia || {};
    const escribiendo = Object.entries(mapa)
        .filter(([usr, info]) =>
            usr.toLowerCase() !== usuarioActual.toLowerCase() &&
            info && info.typingCanal === canalActivo.id
        )
        .map(([usr]) => usr);

    if (escribiendo.length === 1) {
        lbl.textContent = `✍️ ${escribiendo[0]} está escribiendo...`;
    } else if (escribiendo.length > 1) {
        lbl.textContent = `✍️ ${escribiendo.join(", ")} están escribiendo...`;
    } else {
        lbl.textContent = "";
    }
}

function calcularPalomitasMensaje(m) {
    const yo = usuarioActual.toLowerCase();
    const entregadosOtros = (m.entregados || []).filter(u => String(u).toLowerCase() !== yo);
    const leidosOtros = (m.leidos || []).filter(u => String(u).toLowerCase() !== yo);

    if (m.tipoCanal === "directo") {
        const dest = (m.destinatarios || []).find(u => String(u).toLowerCase() !== yo);
        const yaLeyo = dest && leidosOtros.some(u => String(u).toLowerCase() === String(dest).toLowerCase());
        const yaRecibio = dest && entregadosOtros.some(u => String(u).toLowerCase() === String(dest).toLowerCase());

        if (yaLeyo) return `<span class="tick-leido" title="Visto por ${dest}">✓✓</span>`;
        if (yaRecibio) return `<span class="tick-entregado" title="Entregado a ${dest}">✓✓</span>`;
        return `<span class="tick-enviado" title="Enviado">✓</span>`;
    }

    if (leidosOtros.length > 0) {
        return `<span class="tick-leido" title="Visto por: ${leidosOtros.join(', ')}">✓✓</span>`;
    }
    if (entregadosOtros.length > 0) {
        return `<span class="tick-entregado" title="Entregado a: ${entregadosOtros.join(', ')}">✓✓</span>`;
    }
    return `<span class="tick-enviado" title="Enviado">✓</span>`;
}

function citarMensajeSala(idMsg, remitente, texto) {
    replyMensajeObj = { idMsg, remitente, texto: String(texto || "").slice(0, 90) };
    document.getElementById("textoReplyChatSel").textContent = `↩️ Respondiendo a ${remitente}: "${replyMensajeObj.texto}"`;
    document.getElementById("previewReplyChat").style.display = "flex";
    document.getElementById("txtMensajeChat").focus();
}

function limpiarReplyChat() {
    replyMensajeObj = null;
    const p = document.getElementById("previewReplyChat");
    if (p) p.style.display = "none";
}

async function eliminarMensajeSala(idMsg) {
    if (!confirm("🗑️ ¿Eliminar este mensaje para todos?")) return;
    const res = await fetch(`${API_URL}?silencioso=1`, {
        method: "POST",
        body: JSON.stringify({
            accion: "eliminar_mensaje_chat_interno",
            idMsg: idMsg,
            usuario: usuarioActual
        })
    });
    const d = await res.json();
    if (!d.exito) alert("❌ " + d.error);
    await sincronizarChat(false);
}

async function eliminarGrupoActual() {
    if (canalActivo.tipo !== "grupo") return;
    if (!confirm(`🗑️ ¿Eliminar por completo el grupo "${canalActivo.nombre}" y todos sus mensajes?`)) return;
    const res = await fetch(`${API_URL}?silencioso=1`, {
        method: "POST",
        body: JSON.stringify({
            accion: "eliminar_grupo_chat",
            idGrupo: canalActivo.id,
            usuario: usuarioActual
        })
    });
    const d = await res.json();
    if (!d.exito) return alert("❌ " + d.error);
    cambiarCanal("GENERAL", "# General Taller", "general", [], "");
    await sincronizarChat(false);
}

function renderizarMensajesSalaActiva(forzarScrollAbajo = false) {
    document.getElementById("tituloSalaChat").textContent = canalActivo.nombre;
    const btnDelGrp = document.getElementById("btnEliminarGrupoSala");

    if (canalActivo.tipo === "general") {
        document.getElementById("subtituloSalaChat").textContent = "Canal abierto para todo el personal • Se borra al finalizar el día";
        btnDelGrp.style.display = "none";
    } else if (canalActivo.tipo === "grupo") {
        document.getElementById("subtituloSalaChat").textContent = `Integrantes: ${(canalActivo.destinatarios || []).join(", ")}`;
        const puedeBorrar = String(canalActivo.creador || "").toLowerCase() === usuarioActual.toLowerCase() || usuarioActual.toLowerCase() === "admin";
        btnDelGrp.style.display = puedeBorrar ? "inline-block" : "none";
    } else {
        const otro = (canalActivo.destinatarios || []).find(u => u.toLowerCase() !== usuarioActual.toLowerCase()) || "";
        const pres = obtenerInfoPresenciaUsuario(otro);
        document.getElementById("subtituloSalaChat").textContent = `Estado: ${pres.texto} • Conversación directa`;
        btnDelGrp.style.display = "none";
    }

    actualizarBannerEscribiendoEnSala();

    const cont = document.getElementById("contenedorMensajesChat");
    const msgsSala = (estadoChat.mensajes || []).filter(m => m.canalId === canalActivo.id);

    const ajenosSala = msgsSala.filter(m => String(m.remitente || "").toLowerCase() !== usuarioActual.toLowerCase());
    marcarIdsComoVistos(ajenosSala.map(m => m.idMsg));

    const sinMarcarLeidoServidor = ajenosSala
        .filter(m => !Array.isArray(m.leidos) || !m.leidos.some(u => String(u).toLowerCase() === usuarioActual.toLowerCase()))
        .map(m => m.idMsg);

    if (sinMarcarLeidoServidor.length > 0) {
        fetch(`${API_URL}?silencioso=1`, {
            method: "POST",
            body: JSON.stringify({
                accion: "marcar_estado_mensajes_chat",
                usuario: usuarioActual,
                idsEntregados: sinMarcarLeidoServidor,
                idsLeidos: sinMarcarLeidoServidor
            })
        }).catch(() => { });
    }

    if (msgsSala.length === 0) {
        cont.innerHTML = `<div style="text-align:center; color:#64748b; margin-top:50px; font-size:13.5px;">💬 Aún no hay mensajes hoy en <strong>${escHtmlChat(canalActivo.nombre)}</strong>.<br><small>Escribe abajo o pega una captura con Ctrl+V para iniciar la conversación.</small></div>`;
        return;
    }

    const estabaAbajo = forzarScrollAbajo || ((cont.scrollHeight - cont.scrollTop - cont.clientHeight) < 120);
    cont.innerHTML = msgsSala.map(m => {
        const esMio = String(m.remitente || "").toLowerCase() === usuarioActual.toLowerCase();
        const esZumbido = String(m.texto || "").startsWith("📳 [ZUMBIDO]");
        const citaHtml = (m.replyTo && !m.eliminado)
            ? `<div class="cita-burbuja"><strong>↩️ ${escHtmlChat(m.replyTo.remitente)}:</strong> ${escHtmlChat(m.replyTo.texto)}</div>`
            : "";
        const adjHtml = (m.archivoId && !m.eliminado)
            ? `<div style="margin-top:6px;"><button type="button" onclick="abrirVisorArchivo('${m.archivoId}', '${escHtmlChat(m.archivoNombre || 'Archivo')}')" style="background:${esMio ? 'rgba(255,255,255,0.22)' : '#e0e7ff'}; color:${esMio ? 'white' : '#1e3a8a'}; border:none; padding:5px 10px; border-radius:6px; cursor:pointer; font-size:12px; font-weight:bold;">📎 Ver: ${escHtmlChat(m.archivoNombre || 'Archivo')}</button></div>`
            : "";
        const ticksHtml = (esMio && !m.eliminado) ? `<div class="pie-estado-msg">${calcularPalomitasMensaje(m)}</div>` : "";
        const btnsMsg = !m.eliminado ? `
            <span style="display:inline-flex; gap:4px; margin-left:6px;">
                <button type="button" class="btn-mini-msg" onclick="citarMensajeSala('${m.idMsg}', '${escHtmlChat(m.remitente)}', '${escHtmlChat(m.texto || m.archivoNombre || '')}')" title="Responder mensaje">↩️</button>
                ${(esMio || usuarioActual.toLowerCase() === 'admin') ? `<button type="button" class="btn-mini-msg" onclick="eliminarMensajeSala('${m.idMsg}')" title="Eliminar mensaje">🗑️</button>` : ''}
            </span>
        ` : "";

        return `
            <div class="burbuja ${esMio ? 'mia' : 'otra'} ${esZumbido ? 'zumbido' : ''}">
                <div class="meta-msg">
                    <span>${esMio ? 'Tú' : escHtmlChat(m.remitente)}</span>
                    <span>${m.hora} ${btnsMsg}</span>
                </div>
                ${citaHtml}
                <div style="white-space:pre-wrap; word-break:break-word; ${m.eliminado ? 'font-style:italic; opacity:0.75;' : ''}">${escHtmlChat(m.texto || '')}</div>
                ${adjHtml}
                ${ticksHtml}
            </div>
        `;
    }).join("");

    if (estabaAbajo) cont.scrollTop = cont.scrollHeight;
}

function seleccionarArchivoChat(input) {
    const file = input.files && input.files[0];
    if (!file) return;
    if (file.size > 15 * 1024 * 1024) {
        alert("⚠️ El archivo supera el límite de 15 MB.");
        input.value = "";
        return;
    }
    const reader = new FileReader();
    reader.onload = () => {
        archivoAdjuntoBase64 = {
            nombre: file.name,
            tipo: file.type || "application/octet-stream",
            base64: reader.result.split(",")[1]
        };
        document.getElementById("nombreArchivoChatSel").textContent = `📎 Archivo listo para enviar: ${file.name}`;
        document.getElementById("previewArchivoChat").style.display = "flex";
    };
    reader.readAsDataURL(file);
}

function limpiarArchivoChat() {
    archivoAdjuntoBase64 = null;
    document.getElementById("inputArchivoChat").value = "";
    document.getElementById("previewArchivoChat").style.display = "none";
}

async function enviarMensajeChat(textoForzado = null) {
    const inp = document.getElementById("txtMensajeChat");
    const texto = textoForzado !== null ? textoForzado : inp.value.trim();
    if (!texto && !archivoAdjuntoBase64) return;

    const btn = document.getElementById("btnEnviarChat");
    btn.disabled = true;

    const archivoEnviar = textoForzado !== null ? null : archivoAdjuntoBase64;
    const replyEnviar = textoForzado !== null ? null : replyMensajeObj;
    const horaLocal = new Date().toTimeString().slice(0, 5);

    try {
        const res = await fetch(`${API_URL}?silencioso=1`, {
            method: "POST",
            body: JSON.stringify({
                accion: "enviar_mensaje_chat_interno",
                canalId: canalActivo.id,
                canalNombre: canalActivo.nombre,
                tipoCanal: canalActivo.tipo,
                remitente: usuarioActual,
                destinatarios: canalActivo.destinatarios,
                texto: texto,
                archivo: archivoEnviar,
                replyTo: replyEnviar
            })
        });
        const data = await res.json();
        if (data && data.exito) {
            if (textoForzado === null) {
                inp.value = "";
                limpiarArchivoChat();
                limpiarReplyChat();
            }

            estadoChat.mensajes.push({
                idMsg: data.idMsg || ("TMP-" + Date.now()),
                fechaDia: estadoChat.fechaDia,
                hora: data.hora || horaLocal,
                canalId: canalActivo.id,
                canalNombre: canalActivo.nombre,
                tipoCanal: canalActivo.tipo,
                remitente: usuarioActual,
                destinatarios: canalActivo.destinatarios,
                texto: texto,
                archivoId: data.archivoId || "",
                archivoNombre: archivoEnviar ? archivoEnviar.nombre : "",
                entregados: [],
                leidos: [],
                replyTo: replyEnviar,
                eliminado: false
            });
            renderizarMensajesSalaActiva(true);
            await sincronizarChat(false);
        } else {
            alert("❌ No se pudo enviar: " + (data && data.error ? data.error : "Error de conexión"));
        }
    } finally {
        btn.disabled = false;
        inp.focus();
    }
}

async function enviarZumbidoChat() {
    const btnZ = document.getElementById("btnZumbidoChat");
    btnZ.disabled = true;

    ejecutarZumbidoPantalla(`Enviaste un zumbido a ${canalActivo.nombre}`);

    try {
        await enviarMensajeChat(`📳 [ZUMBIDO] ¡${usuarioActual} envió un zumbido de atención!`);
    } finally {
        setTimeout(() => { btnZ.disabled = false; }, 2500);
    }
}

function abrirModalNuevoGrupo() {
    document.getElementById("modalNuevoGrupo").style.display = "flex";
    document.getElementById("txtNombreNuevoGrupo").value = "";
    const otros = (estadoChat.usuarios || []).filter(u => String(u).toLowerCase() !== usuarioActual.toLowerCase());
    document.getElementById("checklistMiembrosGrupo").innerHTML = otros.map(u => `
        <label style="display:flex; align-items:center; gap:8px; padding:6px 4px; cursor:pointer; font-size:13.5px;">
            <input type="checkbox" class="chk-miembro-grupo" value="${u}" style="width:auto; transform:scale(1.15);">
            <span>${u}</span>
        </label>
    `).join("");
}

async function guardarNuevoGrupoChat() {
    const nombre = document.getElementById("txtNombreNuevoGrupo").value.trim();
    if (!nombre) return alert("⚠️ Escribe un nombre para el grupo.");

    const seleccionados = Array.from(document.querySelectorAll(".chk-miembro-grupo:checked")).map(c => c.value);
    if (seleccionados.length === 0) return alert("⚠️ Selecciona al menos un compañero para el grupo.");
    seleccionados.push(usuarioActual);

    const btn = document.getElementById("btnGuardarGrupo");
    btn.disabled = true;

    try {
        const res = await fetch(`${API_URL}?silencioso=1`, {
            method: "POST",
            body: JSON.stringify({
                accion: "crear_grupo_chat",
                nombreGrupo: nombre,
                miembros: seleccionados,
                creador: usuarioActual
            })
        });
        const data = await res.json();
        if (data && data.exito) {
            document.getElementById("modalNuevoGrupo").style.display = "none";
            await sincronizarChat(false);
            cambiarCanal(data.idGrupo, `👥 ${nombre}`, "grupo", seleccionados, usuarioActual);
        } else {
            alert("❌ Error al crear grupo: " + (data && data.error ? data.error : "Error desconocido"));
        }
    } finally {
        btn.disabled = false;
    }
}

actualizarBotonPermisoWindows();
sincronizarChat(true);
setInterval(() => sincronizarChat(false), 2500);