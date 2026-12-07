const usuarioActual = JSON.parse(sessionStorage.getItem("sesionTaller")).nombre;
const KEY_VISTOS = `chatVistos_${usuarioActual}`;

let estadoChat = { fechaDia: "", usuarios: [], grupos: [], mensajes: [], presencia: {} };
let canalActivo = { id: "GENERAL", nombre: "# General Taller", tipo: "general", destinatarios: [] };
let archivoAdjuntoBase64 = null;
let ultimoPulsoTypingMs = 0;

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

        renderizarSidebarCanales();
        renderizarMensajesSalaActiva(primerCarga);
    } catch (e) { }
}

function seleccionarCanalPorId(canalId) {
    if (canalId === "GENERAL") {
        canalActivo = { id: "GENERAL", nombre: "# General Taller", tipo: "general", destinatarios: [] };
        return;
    }
    const grp = (estadoChat.grupos || []).find(g => g.idGrupo === canalId);
    if (grp) {
        canalActivo = { id: grp.idGrupo, nombre: `👥 ${grp.nombre}`, tipo: "grupo", destinatarios: grp.miembros || [] };
        return;
    }
    if (canalId.startsWith("DM_")) {
        const partes = canalId.replace("DM_", "").split("__");
        const otro = partes.find(p => p.toLowerCase() !== usuarioActual.toLowerCase()) || partes[0];
        canalActivo = { id: canalId, nombre: `👤 ${otro}`, tipo: "directo", destinatarios: [usuarioActual, otro] };
    }
}

function contarNoLeidosCanal(canalId) {
    const vistos = obtenerVistosLocal();
    return (estadoChat.mensajes || []).filter(m =>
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
        <div class="item-canal ${canalActivo.id === 'GENERAL' ? 'activo' : ''}" onclick="cambiarCanal('GENERAL', '# General Taller', 'general', [])">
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
                <div class="item-canal ${canalActivo.id === g.idGrupo ? 'activo' : ''}" onclick='cambiarCanal("${g.idGrupo}", "👥 ${g.nombre}", "grupo", ${JSON.stringify(g.miembros)})'>
                    <span>👥 ${g.nombre}</span>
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
            <div class="item-canal ${canalActivo.id === dmId ? 'activo' : ''}" onclick='cambiarCanal("${dmId}", "👤 ${u}", "directo", ${JSON.stringify([usuarioActual, u])})' title="${pres.texto}">
                <span style="display:flex; align-items:center;">
                    <i class="dot-estado ${pres.clase}"></i>${u}
                </span>
                ${nl > 0 ? `<span class="badge-unread">${nl}</span>` : ''}
            </div>
        `;
    }).join("");
}

function cambiarCanal(id, nombre, tipo, destinatarios) {
    canalActivo = { id, nombre, tipo, destinatarios };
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
        return `<span class="tick-enviado" title="Enviado (pendiente que le llegue)">✓</span>`;
    }

    if (leidosOtros.length > 0) {
        return `<span class="tick-leido" title="Visto por: ${leidosOtros.join(', ')}">✓✓</span>`;
    }
    if (entregadosOtros.length > 0) {
        return `<span class="tick-entregado" title="Entregado a: ${entregadosOtros.join(', ')}">✓✓</span>`;
    }
    return `<span class="tick-enviado" title="Enviado">✓</span>`;
}

function renderizarMensajesSalaActiva(forzarScrollAbajo = false) {
    document.getElementById("tituloSalaChat").textContent = canalActivo.nombre;
    if (canalActivo.tipo === "general") {
        document.getElementById("subtituloSalaChat").textContent = "Canal abierto para todo el personal • Se borra al finalizar el día";
    } else if (canalActivo.tipo === "grupo") {
        document.getElementById("subtituloSalaChat").textContent = `Integrantes: ${(canalActivo.destinatarios || []).join(", ")}`;
    } else {
        const otro = (canalActivo.destinatarios || []).find(u => u.toLowerCase() !== usuarioActual.toLowerCase()) || "";
        const pres = obtenerInfoPresenciaUsuario(otro);
        document.getElementById("subtituloSalaChat").textContent = `Estado: ${pres.texto} • Conversación directa`;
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
        cont.innerHTML = `<div style="text-align:center; color:#64748b; margin-top:50px; font-size:13.5px;">💬 Aún no hay mensajes hoy en <strong>${canalActivo.nombre}</strong>.<br><small>Escribe abajo para iniciar la conversación.</small></div>`;
        return;
    }

    const estabaAbajo = forzarScrollAbajo || ((cont.scrollHeight - cont.scrollTop - cont.clientHeight) < 120);
    cont.innerHTML = msgsSala.map(m => {
        const esMio = String(m.remitente || "").toLowerCase() === usuarioActual.toLowerCase();
        const esZumbido = String(m.texto || "").startsWith("📳 [ZUMBIDO]");
        const adjHtml = m.archivoId
            ? `<div style="margin-top:6px;"><button type="button" onclick="abrirVisorArchivo('${m.archivoId}', '${m.archivoNombre || 'Archivo'}')" style="background:${esMio ? 'rgba(255,255,255,0.22)' : '#e0e7ff'}; color:${esMio ? 'white' : '#1e3a8a'}; border:none; padding:5px 10px; border-radius:6px; cursor:pointer; font-size:12px; font-weight:bold;">📎 Ver: ${m.archivoNombre || 'Archivo'}</button></div>`
            : "";
        const ticksHtml = esMio ? `<div class="pie-estado-msg">${calcularPalomitasMensaje(m)}</div>` : "";

        return `
            <div class="burbuja ${esMio ? 'mia' : 'otra'} ${esZumbido ? 'zumbido' : ''}">
                <div class="meta-msg">
                    <span>${esMio ? 'Tú' : m.remitente}</span>
                    <span>${m.hora}</span>
                </div>
                <div style="white-space:pre-wrap; word-break:break-word;">${m.texto || ''}</div>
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
                archivo: archivoEnviar
            })
        });
        const data = await res.json();
        if (data && data.exito) {
            if (textoForzado === null) {
                inp.value = "";
                limpiarArchivoChat();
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
                leidos: []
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
            cambiarCanal(data.idGrupo, `👥 ${nombre}`, "grupo", seleccionados);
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