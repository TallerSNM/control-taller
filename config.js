const API_URL = "https://script.google.com/macros/s/AKfycbyNHqkVvSP-0MWYRoISFK7l7_jm2A9O0jhJZVJplqVtKdetIm_eVven2z0Kjb7AmMiB/exec";

const MINUTOS_NUBLADO = 5;
const MINUTOS_LOGOUT = 30;

// =========================================================================
// VALIDACIÓN DE DISPOSITIVO MÓVIL / TABLET VS NIVELES EN COLUMNA "Movil"
// =========================================================================
function esDispositivoMovilOTablet() {
    const ua = navigator.userAgent || navigator.vendor || window.opera || "";
    const regexMovil = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini|Mobile|Tablet/i;
    const esIpadOS = (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    return regexMovil.test(ua) || esIpadOS;
}

function obtenerInfoDispositivo() {
    const ua = navigator.userAgent || "";
    let so = "PC Escritorio";
    if (/Android/i.test(ua)) so = "Android Móvil/Tablet";
    else if (/iPhone|iPad|iPod/i.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)) so = "iOS / iPadOS";
    else if (/Windows/i.test(ua)) so = "Windows PC";
    else if (/Mac/i.test(ua)) so = "MacOS";

    let nav = "Navegador";
    if (/Edg\//i.test(ua)) nav = "Edge";
    else if (/Chrome\//i.test(ua)) nav = "Chrome";
    else if (/Safari\//i.test(ua)) nav = "Safari";
    else if (/Firefox\//i.test(ua)) nav = "Firefox";

    return {
        dispositivo: so,
        navegador: nav,
        resolucion: `${window.screen.width}x${window.screen.height}`
    };
}

function obtenerNivelMovilUsuario(usrObj) {
    if (!usrObj) return "NO";
    if (usrObj.nivelMovil) return String(usrObj.nivelMovil).toUpperCase();
    if (usrObj.permisos && usrObj.permisos["Movil"] === true) return "NIVEL_3_TOTAL";
    return "NO";
}

(function verificarPermisoMovil() {
    const sesionRaw = sessionStorage.getItem("sesionTaller");
    if (!sesionRaw) return;
    if (window.location.pathname.toLowerCase().includes("index.html")) return;

    let usrObj = null;
    try { usrObj = JSON.parse(sesionRaw); } catch (e) { return; }

    if (esDispositivoMovilOTablet()) {
        const nivel = obtenerNivelMovilUsuario(usrObj);
        if (nivel === "NO") {
            const info = obtenerInfoDispositivo();
            fetch(API_URL, {
                method: "POST",
                body: JSON.stringify({
                    accion: "registrar_intento_login",
                    usuario: usrObj.nombre,
                    resultado: "BLOQUEO_MOVIL_NO_AUTORIZADO",
                    dispositivo: info.dispositivo,
                    navegador: info.navegador,
                    resolucion: info.resolucion
                })
            }).catch(() => { });

            const bloquearPantallaMovil = () => {
                document.body.innerHTML = `
                    <div style="min-height:100vh; display:flex; align-items:center; justify-content:center; background:#0f172a; padding:20px; font-family:'Segoe UI',sans-serif;">
                        <div style="background:white; max-width:440px; width:100%; border-radius:16px; padding:32px; text-align:center; box-shadow:0 20px 40px rgba(0,0,0,0.45); border-top:6px solid #dc2626;">
                            <div style="font-size:52px; margin-bottom:12px;">📱🚫</div>
                            <h2 style="margin:0 0 12px 0; color:#991b1b; font-size:21px;">Acceso Móvil No Autorizado</h2>
                            <p style="color:#334155; font-size:15px; line-height:1.55; margin:0 0 20px 0;">
                                Hola <strong>${usrObj.nombre}</strong>,<br><br>
                                Usted no tiene permisos para usar este sistema en su dispositivo móvil. Es necesario pedir permisos para usarlo desde aquí; por lo pronto le sugerimos hacer uso de su computadora. Gracias.
                            </p>
                            <button type="button" onclick="sessionStorage.clear(); window.location.replace('index.html');" style="width:100%; background:#1e293b; color:white; border:none; padding:13px; border-radius:8px; font-size:15px; font-weight:bold; cursor:pointer;">
                                ⬅ Cerrar Sesión y Volver
                            </button>
                        </div>
                    </div>
                `;
            };
            if (document.readyState === "loading") {
                document.addEventListener("DOMContentLoaded", bloquearPantallaMovil);
            } else {
                bloquearPantallaMovil();
            }
            throw new Error("Acceso móvil bloqueado por política de permisos.");
        }
    }
})();

// =========================================================================
// MONITOR AUTOMÁTICO DE RED + REINTENTO AUTOMÁTICO ANTI-CONCURRENCIA
// =========================================================================
let _peticionesActivas = 0;
let _inicioProcesoTimestamp = null;

(function instalarMonitorRed() {
    const fetchOriginal = window.fetch.bind(window);
    window.fetch = async function (...args) {
        if (_peticionesActivas === 0) {
            _inicioProcesoTimestamp = Date.now();
        }
        _peticionesActivas++;
        try {
            let respuesta = await fetchOriginal(...args);
            const opciones = args[1] || {};
            if (opciones.method === "POST") {
                for (let intento = 1; intento <= 3; intento++) {
                    const clon = respuesta.clone();
                    try {
                        const jsonTemp = await clon.json();
                        if (jsonTemp && jsonTemp.error && String(jsonTemp.error).includes("BUSY_LOCK")) {
                            await new Promise(r => setTimeout(r, 1200 * intento));
                            respuesta = await fetchOriginal(...args);
                            continue;
                        }
                    } catch (eParse) { }
                    break;
                }
            }
            return respuesta;
        } finally {
            _peticionesActivas = Math.max(0, _peticionesActivas - 1);
            if (_peticionesActivas === 0) {
                _inicioProcesoTimestamp = null;
            }
        }
    };
})();

// =========================================================================
// SEGURIDAD DE DOBLE CAPA + BOTÓN GLOBAL DE SINCRONIZACIÓN
// =========================================================================
(function iniciarControlInactividad() {
    const sesionRaw = sessionStorage.getItem("sesionTaller");
    if (!sesionRaw) return;
    if (window.location.pathname.toLowerCase().includes("index.html")) return;

    const usrObj = JSON.parse(sesionRaw);
    const TIEMPO_NUBLADO_MS = MINUTOS_NUBLADO * 60 * 1000;
    const TIEMPO_LOGOUT_MS = MINUTOS_LOGOUT * 60 * 1000;
    let ultimoMovimiento = Date.now();
    let pantallaBloqueada = false;

    const badgeReloj = document.createElement("div");
    badgeReloj.id = "relojInactividadDiscreto";
    badgeReloj.title = "Clic para sincronizar datos ahora";
    badgeReloj.style.cssText = "position:fixed; bottom:8px; right:10px; background:rgba(15,23,42,0.55); color:rgba(255,255,255,0.92); font-family:monospace; font-size:11px; padding:5px 11px; border-radius:12px; z-index:9999999; cursor:pointer; user-select:none; backdrop-filter:blur(3px); transition:all 0.25s ease; box-shadow:0 2px 6px rgba(0,0,0,0.22);";
    badgeReloj.textContent = "⏱️ 00:00";
    badgeReloj.onclick = () => {
        invalidarCacheMemoriaLocal();
        window.location.reload();
    };

    const modal = document.createElement("div");
    modal.id = "modalInactividadTaller";
    modal.style.cssText = "position:fixed; inset:0; background:rgba(15,23,42,0.78); backdrop-filter:blur(8px); -webkit-backdrop-filter:blur(8px); display:none; justify-content:center; align-items:center; z-index:999999;";
    modal.innerHTML = `
        <div style="background:white; padding:30px; border-radius:14px; width:92%; max-width:400px; box-shadow:0 20px 40px rgba(0,0,0,0.4); text-align:center; font-family:'Segoe UI',sans-serif;">
            <div style="font-size:40px; margin-bottom:8px;">🔒</div>
            <h3 style="margin:0 0 6px 0; color:#0f172a;">Sesión Pausada por Inactividad</h3>
            <p style="font-size:13px; color:#475569; margin:0 0 14px 0;">
                Usuario activo: <strong>${usrObj.nombre}</strong><br>
                Ingresa tu contraseña para continuar donde te quedaste.
            </p>
            <div id="contadorCierreSesion" style="font-size:12px; font-weight:bold; color:#dc2626; background:#fef2f2; padding:6px; border-radius:6px; margin-bottom:14px;">
                Cierre automático en --:-- min
            </div>
            <input type="password" id="txtPassDesbloqueo" placeholder="Contraseña..." style="width:100%; padding:11px; border:1px solid #cbd5e1; border-radius:8px; font-size:14px; margin-bottom:12px; box-sizing:border-box;">
            <div id="errDesbloqueo" style="color:#dc2626; font-size:12px; font-weight:bold; margin-bottom:10px; display:none;"></div>
            <div style="display:flex; gap:8px;">
                <button type="button" id="btnDesbloquearSesion" style="flex:1; background:#2563eb; color:white; border:none; padding:11px; border-radius:8px; font-weight:bold; cursor:pointer;">🔓 Continuar</button>
                <button type="button" id="btnSalirAhora" style="background:#64748b; color:white; border:none; padding:11px 14px; border-radius:8px; font-weight:bold; cursor:pointer;">Salir</button>
            </div>
        </div>
    `;

    function adjuntarElementos() {
        if (!document.body) return;
        if (!document.getElementById("relojInactividadDiscreto")) {
            document.body.appendChild(badgeReloj);
        }
        if (!document.getElementById("modalInactividadTaller")) {
            document.body.appendChild(modal);

            document.getElementById("btnSalirAhora").onclick = () => {
                sessionStorage.clear();
                window.location.replace("index.html");
            };

            const intentarDesbloquear = async () => {
                const input = document.getElementById("txtPassDesbloqueo");
                const err = document.getElementById("errDesbloqueo");
                const btn = document.getElementById("btnDesbloquearSesion");
                const pass = input.value.trim();
                if (!pass) return;

                btn.disabled = true;
                btn.textContent = "Verificando...";
                err.style.display = "none";

                try {
                    const res = await fetch(API_URL, {
                        method: "POST",
                        body: JSON.stringify({
                            accion: "validar_password_usuario",
                            usuario: usrObj.nombre,
                            contrasena: pass
                        })
                    });
                    const data = await res.json();
                    if (data.exito) {
                        pantallaBloqueada = false;
                        ultimoMovimiento = Date.now();
                        input.value = "";
                        modal.style.display = "none";
                    } else {
                        err.textContent = "❌ Contraseña incorrecta.";
                        err.style.display = "block";
                        input.value = "";
                        input.focus();
                    }
                } catch (e) {
                    err.textContent = "⚠️ Error de red al validar.";
                    err.style.display = "block";
                } finally {
                    btn.disabled = false;
                    btn.textContent = "🔓 Continuar";
                }
            };

            document.getElementById("btnDesbloquearSesion").onclick = intentarDesbloquear;
            document.getElementById("txtPassDesbloqueo").addEventListener("keydown", (ev) => {
                if (ev.key === "Enter") {
                    ev.preventDefault();
                    intentarDesbloquear();
                }
            });
        }
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", adjuntarElementos);
    } else {
        adjuntarElementos();
    }

    const registrarActividad = () => {
        if (!pantallaBloqueada) {
            ultimoMovimiento = Date.now();
        }
    };

    ["mousemove", "mousedown", "keydown", "scroll", "touchstart"].forEach(evt => {
        window.addEventListener(evt, registrarActividad, { passive: true });
    });

    function formatearSegundos(totalSeg) {
        const min = String(Math.floor(totalSeg / 60)).padStart(2, "0");
        const seg = String(totalSeg % 60).padStart(2, "0");
        return `${min}:${seg}`;
    }

    setInterval(() => {
        adjuntarElementos();

        if (_peticionesActivas > 0) {
            if (!pantallaBloqueada) {
                ultimoMovimiento = Date.now();
            }
            const segProc = Math.floor((Date.now() - (_inicioProcesoTimestamp || Date.now())) / 1000);
            badgeReloj.style.background = "rgba(37, 99, 235, 0.92)";
            badgeReloj.style.color = "#ffffff";
            badgeReloj.style.fontWeight = "bold";
            badgeReloj.textContent = `⚙️ Procesando... ${formatearSegundos(segProc)}`;
            return;
        }

        const transcurrido = Date.now() - ultimoMovimiento;
        const segTranscurridos = Math.floor(transcurrido / 1000);
        const segLimiteNublado = Math.floor(TIEMPO_NUBLADO_MS / 1000);

        badgeReloj.style.fontWeight = "normal";
        badgeReloj.textContent = `🔄 ⏱️ ${formatearSegundos(segTranscurridos)} / ${formatearSegundos(segLimiteNublado)}`;

        if (transcurrido >= TIEMPO_NUBLADO_MS * 0.75 && !pantallaBloqueada) {
            badgeReloj.style.background = "rgba(217,119,6,0.82)";
            badgeReloj.style.color = "#ffffff";
        } else {
            badgeReloj.style.background = "rgba(15,23,42,0.55)";
            badgeReloj.style.color = "rgba(255,255,255,0.92)";
        }

        if (transcurrido >= TIEMPO_LOGOUT_MS) {
            sessionStorage.clear();
            window.location.replace("index.html");
            return;
        }

        if (transcurrido >= TIEMPO_NUBLADO_MS) {
            if (!pantallaBloqueada) {
                pantallaBloqueada = true;
                modal.style.display = "flex";
                const inp = document.getElementById("txtPassDesbloqueo");
                if (inp) setTimeout(() => inp.focus(), 100);
            }
            const restanteSeg = Math.max(0, Math.ceil((TIEMPO_LOGOUT_MS - transcurrido) / 1000));
            const lbl = document.getElementById("contadorCierreSesion");
            if (lbl) lbl.textContent = `Cierre automático de sesión en ${formatearSegundos(restanteSeg)} min`;
        }
    }, 500);
})();

// =========================================================================
// ACELERADOR MULTI-USUARIO (CACHÉ PERSISTENTE EN SESSIONSTORAGE + SERVIDOR)
// =========================================================================
const CACHE_KEY_TALLER = "cacheTodoTaller_v2";
const CACHE_TTL_MS = 25000;

async function cargarTodoTaller(forzarRecarga = false) {
    const ahora = Date.now();
    if (!forzarRecarga) {
        try {
            const guardado = sessionStorage.getItem(CACHE_KEY_TALLER);
            if (guardado) {
                const parsed = JSON.parse(guardado);
                if (parsed && parsed.data && (ahora - parsed.ts) < CACHE_TTL_MS) {
                    return parsed.data;
                }
            }
        } catch (e) { }
    }

    const url = forzarRecarga
        ? `${API_URL}?tabla=todo&nocache=1&t=${ahora}`
        : `${API_URL}?tabla=todo`;

    const res = await fetch(url, { cache: "no-store" });
    const data = await res.json();
    if (data.error) throw new Error(data.error);

    try {
        sessionStorage.setItem(CACHE_KEY_TALLER, JSON.stringify({ ts: Date.now(), data: data }));
    } catch (e) { }

    return data;
}

function invalidarCacheMemoriaLocal() {
    try {
        sessionStorage.removeItem(CACHE_KEY_TALLER);
    } catch (e) { }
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
                        <div style="font-size:12px; font-weight:bold; color:#475569; margin-bottom:6px;">💬 Bitácora / Chat de la ECO:</div>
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
        ? `✅ APROBAR CAMBIO (ECO) en ${folioOM}\n\nPuedes escribir un comentario opcional:`
        : `❌ RECHAZAR / OBJETAR CAMBIO (ECO) en ${folioOM}\n\nEscribe el motivo obligatorio por el cual no se puede aceptar este cambio:`;

    const mensaje = prompt(promptTxt);
    if (mensaje === null) return;
    if (!aprobado && mensaje.trim() === "") {
        return alert("⚠️ Debes escribir el motivo del rechazo.");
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

    invalidarCacheMemoriaLocal();
    if (typeof window._recargarTrasEco === "function") await window._recargarTrasEco();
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

    invalidarCacheMemoriaLocal();
    if (typeof window._recargarTrasEco === "function") await window._recargarTrasEco();
}