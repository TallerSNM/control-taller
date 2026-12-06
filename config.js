const API_URL = "https://script.google.com/macros/s/AKfycbyNHqkVvSP-0MWYRoISFK7l7_jm2A9O0jhJZVJplqVtKdetIm_eVven2z0Kjb7AmMiB/exec";

const MINUTOS_NUBLADO = 10;
const MINUTOS_LOGOUT = 30;

// =========================================================================
// BLOQUEO GLOBAL DE AUTOCOMPLETADO FANTASMA EN TODOS LOS INPUTS/FORMS
// =========================================================================
(function desactivarAutocompletadoGlobal() {
    const limpiarInputs = () => {
        document.querySelectorAll("form").forEach(f => f.setAttribute("autocomplete", "off"));
        document.querySelectorAll("input").forEach(inp => {
            if (inp.type === "password") {
                inp.setAttribute("autocomplete", "new-password");
            } else if (["text", "number", "search", "email", "tel"].includes(inp.type)) {
                inp.setAttribute("autocomplete", "off");
            }
        });
    };
    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", limpiarInputs);
    } else {
        limpiarInputs();
    }
    const obs = new MutationObserver(limpiarInputs);
    if (document.documentElement) {
        obs.observe(document.documentElement, { childList: true, subtree: true });
    }
})();

// =========================================================================
// FORMATEADOR UNIVERSAL DE CHATS EN BURBUJAS LIMPIAS
// =========================================================================
function formatearChatBurbujas(textoRaw) {
    if (!textoRaw || String(textoRaw).trim() === "") {
        return `<span style="color:#94a3b8; font-size:12px;">Sin mensajes</span>`;
    }

    const partes = String(textoRaw)
        .split(/\||\r?\n/)
        .map(x => x.trim())
        .filter(Boolean);

    if (partes.length === 0) return `<span style="color:#94a3b8; font-size:12px;">Sin mensajes</span>`;

    const burbujas = partes.map(p => {
        const up = p.toUpperCase();
        let bg = "#f8fafc";
        let border = "#64748b";
        let color = "#1e293b";
        let align = "flex-start";
        let tag = "💬 Nota";

        if (up.includes("DUDA COMPRAS") || up.includes("COMPRAS OK") || up.includes("COMPRAS RECHAZA") || up.includes("DIVIDIDA") || up.includes("COMPRAS (")) {
            bg = "#fffbeb";
            border = "#d97706";
            color = "#78350f";
            align = "flex-start";
            tag = "🛒 Compras";
        } else if (up.includes("RESUELTO ING") || up.includes("REENVIADO") || up.includes("INGENIERIA (") || up.includes("ING):")) {
            bg = "#eff6ff";
            border = "#2563eb";
            color = "#1e3a8a";
            align = "flex-end";
            tag = "📐 Ingeniería";
        } else if (up.includes("STOP ING") || up.includes("PARO") || up.includes("RECHAZ")) {
            bg = "#fef2f2";
            border = "#dc2626";
            color = "#7f1d1d";
            align = "flex-end";
            tag = "🛑 Alerta / Stop";
        } else if (up.includes("VENTAS")) {
            bg = "#f0fdf4";
            border = "#16a34a";
            color = "#14532d";
            align = "flex-start";
            tag = "📋 Ventas";
        } else if (up.includes("CAD")) {
            bg = "#f5f3ff";
            border = "#7c3aed";
            color = "#4c1d95";
            align = "flex-end";
            tag = "🖥️ CAD/CAM";
        }

        let headerTxt = tag;
        let cuerpoTxt = p;
        const match = p.match(/^\[([^\]]+)\]:?\s*(.*)$/);
        if (match) {
            headerTxt = `${tag} • ${match[1]}`;
            cuerpoTxt = match[2] || match[1];
        }

        return `
            <div style="align-self:${align}; max-width:94%; background:${bg}; border-left:4px solid ${border}; color:${color}; padding:7px 10px; border-radius:8px; box-shadow:0 1px 2px rgba(0,0,0,0.06); font-size:12px; line-height:1.4;">
                <div style="font-size:10.5px; font-weight:800; opacity:0.85; margin-bottom:2px;">${headerTxt}</div>
                <div style="white-space:pre-wrap; word-break:break-word;">${cuerpoTxt}</div>
            </div>
        `;
    }).join("");

    return `<div style="display:flex; flex-direction:column; gap:7px; max-height:220px; overflow-y:auto; padding:6px; background:#f1f5f9; border-radius:8px; border:1px solid #e2e8f0;">${burbujas}</div>`;
}

// =========================================================================
// VALIDACIÓN MÓVIL / TABLET
// =========================================================================
function esDispositivoMovilOTablet() {
    const ua = navigator.userAgent || navigator.vendor || window.opera || "";
    const regexMovil = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini|Mobile|Tablet/i;
    const esIpadOS = (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    return regexMovil.test(ua) || esIpadOS;
}

function obtenerInfoDispositivo() {
    const ua = navigator.userAgent || "";
    let so = "Windows / PC";
    if (/Android/i.test(ua)) so = "Android Móvil/Tablet";
    else if (/iPhone|iPad|iPod/i.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)) so = "iOS / iPadOS";
    else if (/Mac/i.test(ua)) so = "MacOS";

    let nav = "Navegador";
    if (/Edg\//i.test(ua)) nav = "Edge";
    else if (/Chrome\//i.test(ua)) nav = "Chrome";
    else if (/Safari\//i.test(ua)) nav = "Safari";
    else if (/Firefox\//i.test(ua)) nav = "Firefox";

    return { dispositivo: so, navegador: nav, resolucion: `${window.screen.width}x${window.screen.height}` };
}

function registrarEventoSesionSilencioso(usuario, resultado) {
    const info = obtenerInfoDispositivo();
    fetch(API_URL, {
        method: "POST",
        keepalive: true,
        headers: { "X-Silencioso": "1" },
        body: JSON.stringify({
            accion: "registrar_intento_login",
            usuario: usuario,
            resultado: resultado,
            dispositivo: info.dispositivo,
            navegador: info.navegador,
            resolucion: info.resolucion
        })
    }).catch(() => { });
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
            registrarEventoSesionSilencioso(usrObj.nombre, "BLOQUEO_MOVIL_NO_AUTORIZADO");
            const bloquearPantallaMovil = () => {
                document.body.innerHTML = `
                    <div style="min-height:100vh; display:flex; align-items:center; justify-content:center; background:#0f172a; padding:20px; font-family:'Segoe UI',sans-serif;">
                        <div style="background:white; max-width:440px; width:100%; border-radius:16px; padding:32px; text-align:center; box-shadow:0 20px 40px rgba(0,0,0,0.45); border-top:6px solid #dc2626;">
                            <div style="font-size:52px; margin-bottom:12px;">📱🚫</div>
                            <h2 style="margin:0 0 12px 0; color:#991b1b; font-size:21px;">Acceso Móvil No Autorizado</h2>
                            <p style="color:#334155; font-size:15px; line-height:1.55; margin:0 0 20px 0;">
                                Hola <strong>${usrObj.nombre}</strong>,<br><br>
                                Usted no tiene permisos para usar este sistema en su dispositivo móvil.
                            </p>
                            <button type="button" onclick="sessionStorage.clear(); window.location.replace('index.html');" style="width:100%; background:#1e293b; color:white; border:none; padding:13px; border-radius:8px; font-size:15px; font-weight:bold; cursor:pointer;">
                                ⬅ Cerrar Sesión y Volver
                            </button>
                        </div>
                    </div>
                `;
            };
            if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", bloquearPantallaMovil);
            else bloquearPantallaMovil();
            throw new Error("Acceso móvil bloqueado.");
        }
    }
})();

// =========================================================================
// MONITOR DE RED ÁGIL + CACHÉ LOCAL INTELIGENTE
// =========================================================================
let _peticionesActivas = 0;
let _inicioProcesoTimestamp = null;

const CACHE_KEY_TALLER = "cacheTodoTaller_v4";
const CACHE_TTL_MS = 45000;

function guardarCacheDesdeRespuesta(dataPaquete) {
    if (!dataPaquete || typeof dataPaquete !== "object") return;
    try {
        sessionStorage.setItem(CACHE_KEY_TALLER, JSON.stringify({ ts: Date.now(), data: dataPaquete }));
    } catch (e) { }
}

function obtenerCacheLocalInstantaneo() {
    try {
        const guardado = sessionStorage.getItem(CACHE_KEY_TALLER);
        if (guardado) {
            const parsed = JSON.parse(guardado);
            if (parsed && parsed.data) return parsed.data;
        }
    } catch (e) { }
    return null;
}

function asegurarOverlayProcesando() {
    if (!document.body) return null;
    let ov = document.getElementById("overlayProcesandoTaller");
    if (!ov) {
        const style = document.createElement("style");
        style.textContent = `@keyframes spinTaller { 0% { transform: rotate(0deg); } 100% { transform: rotate(360deg); } }`;
        document.head.appendChild(style);

        ov = document.createElement("div");
        ov.id = "overlayProcesandoTaller";
        ov.style.cssText = "position:fixed; inset:0; background:rgba(15,23,42,0.45); backdrop-filter:blur(3px); display:none; justify-content:center; align-items:center; z-index:9999998; cursor:wait;";
        ov.innerHTML = `
            <div style="background:#ffffff; padding:22px 30px; border-radius:14px; box-shadow:0 20px 45px rgba(0,0,0,0.3); text-align:center; max-width:310px; width:86%; border-top:4px solid #2563eb; font-family:'Segoe UI',sans-serif;">
                <div style="width:38px; height:38px; border:4px solid #dbeafe; border-top-color:#2563eb; border-radius:50%; margin:0 auto 12px auto; animation:spinTaller 0.7s linear infinite;"></div>
                <div style="font-size:15px; font-weight:800; color:#0f172a; margin-bottom:4px;">Guardando en nube...</div>
                <div id="txtSubProcesando" style="font-size:12px; color:#64748b;">Sincronizando (00:00)</div>
            </div>
        `;
        document.body.appendChild(ov);
    }
    return ov;
}

(function instalarMonitorRed() {
    const fetchOriginal = window.fetch.bind(window);
    window.fetch = async function (...args) {
        const opciones = args[1] || {};
        const esSilencioso = opciones.headers && opciones.headers["X-Silencioso"] === "1";

        if (!esSilencioso) {
            if (_peticionesActivas === 0) _inicioProcesoTimestamp = Date.now();
            _peticionesActivas++;
            const ov = asegurarOverlayProcesando();
            if (ov) ov.style.display = "flex";
        }

        try {
            let respuesta = await fetchOriginal(...args);
            if (opciones.method === "POST") {
                for (let intento = 1; intento <= 3; intento++) {
                    const clon = respuesta.clone();
                    try {
                        const jsonTemp = await clon.json();
                        if (jsonTemp && jsonTemp.error && String(jsonTemp.error).includes("BUSY_LOCK")) {
                            await new Promise(r => setTimeout(r, 900 * intento));
                            respuesta = await fetchOriginal(...args);
                            continue;
                        }
                        if (jsonTemp && jsonTemp.paqueteActualizado) {
                            guardarCacheDesdeRespuesta(jsonTemp.paqueteActualizado);
                        }
                    } catch (eParse) { }
                    break;
                }
            }
            return respuesta;
        } finally {
            if (!esSilencioso) {
                _peticionesActivas = Math.max(0, _peticionesActivas - 1);
                if (_peticionesActivas === 0) {
                    _inicioProcesoTimestamp = null;
                    const ov = document.getElementById("overlayProcesandoTaller");
                    if (ov) ov.style.display = "none";
                }
            }
        }
    };
})();

// =========================================================================
// SEGURIDAD DE DOBLE CAPA + RELOJ DISCRETO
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
    badgeReloj.style.cssText = "position:fixed; bottom:8px; right:10px; background:rgba(15,23,42,0.55); color:rgba(255,255,255,0.92); font-family:monospace; font-size:11px; padding:5px 11px; border-radius:12px; z-index:9999999; user-select:none; backdrop-filter:blur(3px);";
    badgeReloj.textContent = "⏱️ 00:00";

    const modal = document.createElement("div");
    modal.id = "modalInactividadTaller";
    modal.style.cssText = "position:fixed; inset:0; background:rgba(15,23,42,0.78); backdrop-filter:blur(8px); display:none; justify-content:center; align-items:center; z-index:999999;";
    modal.innerHTML = `
        <div style="background:white; padding:30px; border-radius:14px; width:92%; max-width:400px; box-shadow:0 20px 40px rgba(0,0,0,0.4); text-align:center; font-family:'Segoe UI',sans-serif;">
            <div style="font-size:40px; margin-bottom:8px;">🔒</div>
            <h3 style="margin:0 0 6px 0; color:#0f172a;">Sesión Pausada por Inactividad</h3>
            <p style="font-size:13px; color:#475569; margin:0 0 14px 0;">Usuario activo: <strong>${usrObj.nombre}</strong></p>
            <div id="contadorCierreSesion" style="font-size:12px; font-weight:bold; color:#dc2626; background:#fef2f2; padding:6px; border-radius:6px; margin-bottom:14px;">Cierre automático en --:-- min</div>
            <input type="password" id="txtPassDesbloqueo" autocomplete="new-password" placeholder="Contraseña..." style="width:100%; padding:11px; border:1px solid #cbd5e1; border-radius:8px; font-size:14px; margin-bottom:12px; box-sizing:border-box;">
            <div id="errDesbloqueo" style="color:#dc2626; font-size:12px; font-weight:bold; margin-bottom:10px; display:none;"></div>
            <div style="display:flex; gap:8px;">
                <button type="button" id="btnDesbloquearSesion" style="flex:1; background:#2563eb; color:white; border:none; padding:11px; border-radius:8px; font-weight:bold; cursor:pointer;">🔓 Continuar</button>
                <button type="button" id="btnSalirAhora" style="background:#64748b; color:white; border:none; padding:11px 14px; border-radius:8px; font-weight:bold; cursor:pointer;">Salir</button>
            </div>
        </div>
    `;

    function adjuntarElementos() {
        if (!document.body) return;
        if (!document.getElementById("relojInactividadDiscreto")) document.body.appendChild(badgeReloj);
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
                err.style.display = "none";
                try {
                    const res = await fetch(API_URL, {
                        method: "POST",
                        body: JSON.stringify({ accion: "validar_password_usuario", usuario: usrObj.nombre, contrasena: pass })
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
                    }
                } finally {
                    btn.disabled = false;
                }
            };
            document.getElementById("btnDesbloquearSesion").onclick = intentarDesbloquear;
            document.getElementById("txtPassDesbloqueo").addEventListener("keydown", (ev) => {
                if (ev.key === "Enter") { ev.preventDefault(); intentarDesbloquear(); }
            });
        }
    }

    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", adjuntarElementos);
    else adjuntarElementos();

    const registrarActividad = () => { if (!pantallaBloqueada) ultimoMovimiento = Date.now(); };
    ["mousemove", "mousedown", "keydown", "scroll", "touchstart"].forEach(evt => window.addEventListener(evt, registrarActividad, { passive: true }));

    function formatearSegundos(totalSeg) {
        const min = String(Math.floor(totalSeg / 60)).padStart(2, "0");
        const seg = String(totalSeg % 60).padStart(2, "0");
        return `${min}:${seg}`;
    }

    setInterval(() => {
        adjuntarElementos();
        if (_peticionesActivas > 0) {
            if (!pantallaBloqueada) ultimoMovimiento = Date.now();
            const segProc = Math.floor((Date.now() - (_inicioProcesoTimestamp || Date.now())) / 1000);
            const fmt = formatearSegundos(segProc);
            badgeReloj.textContent = `⚙️ ${fmt}`;
            const subOv = document.getElementById("txtSubProcesando");
            if (subOv) subOv.textContent = `Sincronizando (${fmt})`;
            return;
        }
        const transcurrido = Date.now() - ultimoMovimiento;
        badgeReloj.textContent = `⏱️ ${formatearSegundos(Math.floor(transcurrido / 1000))}`;
        if (transcurrido >= TIEMPO_LOGOUT_MS) {
            sessionStorage.clear();
            window.location.replace("index.html");
            return;
        }
        if (transcurrido >= TIEMPO_NUBLADO_MS) {
            if (!pantallaBloqueada) {
                pantallaBloqueada = true;
                modal.style.display = "flex";
            }
            const restanteSeg = Math.max(0, Math.ceil((TIEMPO_LOGOUT_MS - transcurrido) / 1000));
            const lbl = document.getElementById("contadorCierreSesion");
            if (lbl) lbl.textContent = `Cierre automático en ${formatearSegundos(restanteSeg)} min`;
        }
    }, 500);
})();

// =========================================================================
// LECTURA RÁPIDA + CATÁLOGOS DE CLIENTES Y OPERADORES + VISOR
// =========================================================================
async function cargarTodoTaller(forzarRecarga = false, silencioso = false) {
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

    const url = forzarRecarga ? `${API_URL}?tabla=todo&nocache=1&t=${ahora}` : `${API_URL}?tabla=todo`;
    const opciones = { cache: "no-store" };
    if (silencioso) opciones.headers = { "X-Silencioso": "1" };

    const res = await fetch(url, opciones);
    const data = await res.json();
    if (data.error) throw new Error(data.error);

    guardarCacheDesdeRespuesta(data);
    return data;
}

function invalidarCacheMemoriaLocal() {
    try { sessionStorage.removeItem(CACHE_KEY_TALLER); } catch (e) { }
}

function abrirVisorArchivo(idOrUrl, nombreOpcional = "") {
    let fileId = String(idOrUrl || "").trim();
    const match = fileId.match(/[-\w]{25,}/);
    if (match) fileId = match[0];
    if (!fileId) return alert("⚠️ Archivo no disponible para vista previa.");
    const url = `visor_archivos.html?id=${encodeURIComponent(fileId)}&nombre=${encodeURIComponent(nombreOpcional || "Archivo")}`;
    window.open(url, "_blank", "width=1240,height=880,resizable=yes,scrollbars=yes");
}

function generarOpcionesClientes(todoData, valorActual = "") {
    const lista = (todoData && Array.isArray(todoData.clientes)) ? todoData.clientes : [];
    const activos = lista.filter(c => String(c.Activo || "Sí").trim() === "Sí");
    let html = `<option value="">-- Selecciona un Cliente --</option>`;
    activos.forEach(c => {
        const nom = String(c.Nombre_Cliente || "").trim();
        if (!nom) return;
        const sel = nom === String(valorActual).trim() ? "selected" : "";
        html += `<option value="${nom}" ${sel}>${nom}</option>`;
    });
    if (valorActual && !activos.some(c => String(c.Nombre_Cliente).trim() === String(valorActual).trim())) {
        html += `<option value="${valorActual}" selected>${valorActual}</option>`;
    }
    return html;
}

async function registrarNuevoClienteRapido(selectIdDestino, onCreadoCallback = null) {
    const nombre = prompt("➕ NUEVO CLIENTE\n\nEscribe el nombre oficial de la empresa / cliente:");
    if (!nombre || !nombre.trim()) return;

    const res = await fetch(API_URL, {
        method: "POST",
        body: JSON.stringify({ accion: "agregar_cliente", nombre: nombre.trim() })
    });
    const data = await res.json();
    if (data.exito) {
        const todoActualizado = await cargarTodoTaller(true);
        const sel = document.getElementById(selectIdDestino);
        if (sel) sel.innerHTML = generarOpcionesClientes(todoActualizado, data.nombreCliente);
        if (typeof onCreadoCallback === "function") onCreadoCallback(data.nombreCliente);
    }
}

function generarOpcionesOperadores(todoData, valorActual = "", incluirPorAsignar = true) {
    const lista = (todoData && Array.isArray(todoData.operadores)) ? todoData.operadores : [];
    const activos = lista.filter(o => String(o.Activo || "Sí").trim() === "Sí");
    let html = incluirPorAsignar ? `<option value="Por Asignar">-- Por Asignar --</option>` : `<option value="">-- Selecciona Operador --</option>`;
    activos.forEach(op => {
        const nom = String(op.Nombre || "").trim();
        const esp = op.Especialidad ? ` (${op.Especialidad})` : "";
        const sel = nom === String(valorActual).trim() ? "selected" : "";
        html += `<option value="${nom}" ${sel}>${nom}${esp}</option>`;
    });
    if (valorActual && valorActual !== "Por Asignar" && !activos.some(o => String(o.Nombre).trim() === String(valorActual).trim())) {
        html += `<option value="${valorActual}" selected>${valorActual}</option>`;
    }
    return html;
}

function parsearEco(ecoRaw) {
    if (!ecoRaw) return null;
    try {
        const obj = JSON.parse(String(ecoRaw));
        if (obj && typeof obj === "object" && obj.estado) return obj;
    } catch (e) { }
    const txt = String(ecoRaw);
    if (txt.includes("ACTIVO")) {
        return { revision: 1, estado: "ACTIVO", motivo: txt, detalleDiseno: "", estadoPrevio: "En Diseño CAD", requeridos: ["CAD"], respuestas: {}, dudasPendientes: {}, chat: [txt] };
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
        div.style.cssText = "background:#fef2f2; border:2px solid #dc2626; padding:18px; border-radius:10px; margin-bottom:22px;";

        let html = `<h3 style="margin:0 0 10px 0; color:#991b1b;">🚨 ALERTA DE CAMBIO DE CLIENTE (ECO) — REQUIERE RESPUESTA DE ${departamentoClave.toUpperCase()}</h3>`;
        pendientes.forEach(o => {
            const eco = parsearEco(o.Cambios_ECO);
            html += `
                <div style="background:white; border:1px solid #fecaca; border-radius:8px; padding:14px; margin-top:10px;">
                    <div style="display:flex; justify-content:space-between; align-items:flex-start; flex-wrap:wrap; gap:10px;">
                        <div>
                            <strong style="color:#991b1b; font-size:15px;">${o.Folio_OM} — ${o.Cliente} (${o.Proyecto_Descripcion})</strong>
                            <div style="margin-top:4px; font-size:13px; color:#1e293b;"><strong>Cambio solicitado:</strong> ${eco.motivo}</div>
                        </div>
                        <div style="display:flex; gap:8px;">
                            <button type="button" class="btn btn-verde" onclick="responderEcoDepto('${o.Folio_OM}', '${departamentoClave}', '${usuarioNombre}', true)">✅ Aprobar</button>
                            <button type="button" class="btn btn-rojo" onclick="responderEcoDepto('${o.Folio_OM}', '${departamentoClave}', '${usuarioNombre}', false)">❌ Rechazar</button>
                        </div>
                    </div>
                    <div style="margin-top:10px;">
                        ${formatearChatBurbujas((eco.chat || []).join("\n"))}
                        <div style="display:flex; gap:8px; margin-top:8px;">
                            <input type="text" id="msgEco_${o.Folio_OM}" placeholder="Escribir duda para Ventas..." style="flex:1; padding:7px; border:1px solid #cbd5e1; border-radius:6px; font-size:12px;">
                            <button type="button" class="btn" onclick="enviarMensajeChatEco('${o.Folio_OM}', '${departamentoClave}', '${usuarioNombre}')">❓ Enviar Duda</button>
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
    const mensaje = prompt(aprobado ? `✅ APROBAR ECO en ${folioOM} (Comentario opcional):` : `❌ RECHAZAR ECO en ${folioOM} (Motivo obligatorio):`);
    if (mensaje === null) return;
    if (!aprobado && mensaje.trim() === "") return alert("⚠️ Debes escribir el motivo.");
    await fetch(API_URL, {
        method: "POST",
        body: JSON.stringify({ accion: "responder_eco_departamento", folioOM, departamento: depto, usuario, aprobado, mensaje: mensaje.trim() })
    });
    if (typeof window._recargarTrasEco === "function") await window._recargarTrasEco();
}

async function enviarMensajeChatEco(folioOM, area, usuario) {
    const input = document.getElementById(`msgEco_${folioOM}`);
    if (!input || !input.value.trim()) return;
    await fetch(API_URL, {
        method: "POST",
        body: JSON.stringify({ accion: "mensaje_chat_eco", folioOM, area, usuario, mensaje: input.value.trim() })
    });
    if (typeof window._recargarTrasEco === "function") await window._recargarTrasEco();
}