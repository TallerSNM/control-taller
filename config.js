const API_URL = "https://script.google.com/macros/s/AKfycbyNHqkVvSP-0MWYRoISFK7l7_jm2A9O0jhJZVJplqVtKdetIm_eVven2z0Kjb7AmMiB/exec";

async function cargarTodoTaller() {
    const res = await fetch(`${API_URL}?tabla=todo&t=${Date.now()}`, { cache: "no-store" });
    const data = await res.json();
    if (data.error) throw new Error(data.error);
    return data;
}

function parsearEco(ecoRaw) {
    if (!ecoRaw) return null;
    try {
        const obj = JSON.parse(String(ecoRaw));
        if (obj && typeof obj === "object" && obj.estado) return obj;
    } catch (e) { }
    const txt = String(ecoRaw);
    if (txt.includes("ACTIVO")) {
        return {
            revision: 1,
            estado: "ACTIVO",
            motivo: txt,
            detalleDiseno: "",
            estadoPrevio: "En Diseño CAD",
            requeridos: ["CAD"],
            respuestas: {},
            dudasPendientes: {},
            chat: [txt]
        };
    }
    return null;
}

function mostrarBannerEcoGlobal(ordenes, departamentoClave, usuarioNombre, callbackRecargar) {
    if (!Array.isArray(ordenes)) return;

    // Oculta el banner si el departamento ya respondió (aprobó/rechazó) O si envió una duda que Ventas aún no contesta
    const pendientes = ordenes.filter(o => {
        const eco = parsearEco(o.Cambios_ECO);
        if (!eco || eco.estado === "CERRADO") return false;
        if (!Array.isArray(eco.requeridos) || !eco.requeridos.includes(departamentoClave)) return false;
        const resp = eco.respuestas ? eco.respuestas[departamentoClave] : null;
        const duda = eco.dudasPendientes ? eco.dudasPendientes[departamentoClave] : null;
        return !resp && !duda;
    });

    const contenedor = document.querySelector(".contenedor");
    if (!contenedor) return;
    const previo = document.getElementById("bannerEcoGlobal");
    if (previo) previo.remove();

    if (pendientes.length > 0) {
        window._recargarTrasEco = callbackRecargar;
        const div = document.createElement("div");
        div.id = "bannerEcoGlobal";
        div.style.cssText = "background:#fef2f2; border:2px solid #dc2626; padding:18px; border-radius:10px; margin-bottom:22px; box-shadow:0 4px 10px rgba(220,38,38,0.12);";

        let html = `<h3 style="margin:0 0 10px 0; color:#991b1b;">🚨 ALERTA DE CAMBIO DE CLIENTE (ECO) — REQUIERE RESPUESTA DE ${departamentoClave.toUpperCase()}</h3>`;

        pendientes.forEach(o => {
            const eco = parsearEco(o.Cambios_ECO);
            const chatTexto = (eco.chat || []).join("\n");
            html += `
                <div style="background:white; border:1px solid #fecaca; border-radius:8px; padding:14px; margin-top:10px;">
                    <div style="display:flex; justify-content:space-between; align-items:flex-start; flex-wrap:wrap; gap:10px;">
                        <div>
                            <strong style="color:#991b1b; font-size:15px;">${o.Folio_OM} — ${o.Cliente} (${o.Proyecto_Descripcion})</strong>
                            <div style="margin-top:4px; font-size:13px; color:#1e293b;"><strong>Cambio solicitado:</strong> ${eco.motivo}</div>
                        </div>
                        <div style="display:flex; gap:8px; flex-wrap:wrap;">
                            <button type="button" class="btn btn-verde" onclick="responderEcoDepto('${o.Folio_OM}', '${departamentoClave}', '${usuarioNombre}', true)">✅ Aprobar Cambio</button>
                            <button type="button" class="btn btn-rojo" onclick="responderEcoDepto('${o.Folio_OM}', '${departamentoClave}', '${usuarioNombre}', false)">❌ Rechazar / Objeción</button>
                        </div>
                    </div>

                    <div style="margin-top:12px; background:#f8fafc; border:1px solid #cbd5e1; border-radius:6px; padding:10px;">
                        <div style="font-size:12px; font-weight:bold; color:#475569; margin-bottom:6px;">💬 Bitácora / Chat de la ECO (Si envías una duda se notificará a Ventas):</div>
                        <pre style="margin:0 0 8px 0; white-space:pre-wrap; font-family:inherit; font-size:12px; color:#0f172a; max-height:130px; overflow-y:auto;">${chatTexto}</pre>
                        <div style="display:flex; gap:8px;">
                            <input type="text" id="msgEco_${o.Folio_OM}" placeholder="Escribir duda para Ventas..." style="flex:1; padding:7px; border:1px solid #cbd5e1; border-radius:6px; font-size:12px;">
                            <button type="button" class="btn" onclick="enviarMensajeChatEco('${o.Folio_OM}', '${departamentoClave}', '${usuarioNombre}')">❓ Enviar Duda a Ventas</button>
                        </div>
                    </div>
                </div>
            `;
        });

        div.innerHTML = html;
        contenedor.prepend(div);
    }
}

async function responderEcoDepto(folioOM, depto, usuario, aprobado) {
    const promptTxt = aprobado
        ? `✅ APROBAR CAMBIO (ECO) en ${folioOM}\n\nPuedes escribir un comentario opcional (ej. "Ajustado sin problema") o dejarlo en blanco:`
        : `❌ RECHAZAR / OBJETAR CAMBIO (ECO) en ${folioOM}\n\nEscribe el motivo obligatorio por el cual no se puede aceptar este cambio:`;

    const mensaje = prompt(promptTxt);
    if (mensaje === null) return;
    if (!aprobado && mensaje.trim() === "") {
        return alert("⚠️ Debes escribir el motivo del rechazo para que Ventas y los demás departamentos lo vean.");
    }

    await fetch(API_URL, {
        method: "POST",
        body: JSON.stringify({
            accion: "responder_eco_departamento",
            folioOM: folioOM,
            departamento: depto,
            usuario: usuario,
            aprobado: aprobado,
            mensaje: mensaje.trim()
        })
    });

    alert(aprobado
        ? `✅ Cambio aprobado por ${depto} en ${folioOM}.`
        : `❌ Objeción registrada por ${depto} en ${folioOM}. La notificación se ocultará hasta que Ventas actualice la ECO.`);
    if (typeof window._recargarTrasEco === "function") window._recargarTrasEco();
}

async function enviarMensajeChatEco(folioOM, area, usuario) {
    const input = document.getElementById(`msgEco_${folioOM}`);
    if (!input || !input.value.trim()) return;
    const msg = input.value.trim();
    input.disabled = true;

    await fetch(API_URL, {
        method: "POST",
        body: JSON.stringify({
            accion: "mensaje_chat_eco",
            folioOM: folioOM,
            area: area,
            usuario: usuario,
            mensaje: msg
        })
    });

    alert(`❓ Duda enviada a Ventas. Se ocultará esta alerta en tu bandeja hasta que Ventas responda en la bitácora.`);
    if (typeof window._recargarTrasEco === "function") window._recargarTrasEco();
}