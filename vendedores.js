
// ============================================================================
// MÓDULO: COTIZACIONES MULTI-EMPRESA (SANME, SERMA, SANMART, MONCA)
// ============================================================================

const EMPRESAS_CATALOGO = [
    {
        codigo: "SANME",
        permisoKey: "EMP_SANME",
        nombreComercial: "SANME",
        razonSocial: "Maquinados y Servicios Industriales SANME",
        rfc: "MSI2304128Z0",
        direccion: "América del Norte No.1207 Col. Satélite C.P 78380, San Luis Potosí, S.L.P.",
        telefono: "",
        correo: "",
        prefijoFolio: "SANME-",
        siguienteFolio: 105,
        diasVigencia: 30,
        ivaPorcentaje: 16,
        colorPrimario: "#1e3a8a",
        colorSecundario: "#1e3a8a",
        logoBase64: "",
        saludo: "Apreciable cliente, a continuación le presentamos nuestra propuesta económica del proyecto solicitado, agradecemos su preferencia para trabajar con nosotros. Por lo tanto, si hubiera alguna duda o comentario estamos para servirle.",
        terminos: "-Esta cotización representa un intento genuino de cubrir todos los requisitos expresados en la RFQ proporcionada, pero solo representa un compromiso para entregar los elementos enumerados explícitamente. Confirme nuestra coincidencia de alcances antes de emitir su orden de compra.\n-Todos los plazos de entrega comienzan a partir de la recepción confirmada de: Anticipos, órdenes de compra, muestras y documentación solicitadas. Cotización válida por {VIGENCIA} días.\n-Incoterms Ex-Works SLP/MX excepto actualizaciones y tiempo de soporte en el lugar solicitado.\n-Le recordamos que nuestra empresa organiza la producción conforme se van liberando las diferentes órdenes de compra de todos nuestros clientes. Por esta razón, le sugerimos solicitar la fecha de entrega de su trabajo para que pueda planificar su recepción adecuadamente.\n-No se incluyen fianzas, pólizas o seguros en esta cotización. Precios antes mostrados NO INCLUYEN IVA, se cargará este impuesto al momento de facturar.",
        firma: "Atentamente\nEquipo de Atención al Cliente"
    },
    {
        codigo: "SERMA",
        permisoKey: "EMP_SERMA",
        nombreComercial: "SERMA",
        razonSocial: "SERMA Servicios y Maquinados Industriales",
        rfc: "",
        direccion: "San Luis Potosí, S.L.P.",
        telefono: "",
        correo: "",
        prefijoFolio: "SERMA-",
        siguienteFolio: 1,
        diasVigencia: 30,
        ivaPorcentaje: 16,
        colorPrimario: "#065f46",
        colorSecundario: "#065f46",
        logoBase64: "",
        saludo: "Apreciable cliente, a continuación ponemos a su consideración nuestra propuesta técnica y económica conforme a sus requerimientos.",
        terminos: "-Esta cotización cubre exclusivamente los conceptos detallados en las partidas anteriores.\n-Los tiempos de entrega corren a partir de la recepción de Orden de Compra y/o anticipo correspondiente. Vigencia de la propuesta: {VIGENCIA} días naturales.\n-Precios expresados antes de IVA (16%).",
        firma: "Atentamente\nDepartamento Comercial SERMA"
    },
    {
        codigo: "SANMART",
        permisoKey: "EMP_SANMART",
        nombreComercial: "SANMART",
        razonSocial: "SANMART Soluciones Industriales",
        rfc: "",
        direccion: "San Luis Potosí, S.L.P.",
        telefono: "",
        correo: "",
        prefijoFolio: "SANMART-",
        siguienteFolio: 1,
        diasVigencia: 30,
        ivaPorcentaje: 16,
        colorPrimario: "#991b1b",
        colorSecundario: "#991b1b",
        logoBase64: "",
        saludo: "Apreciable cliente, agradecemos la oportunidad de cotizar su requerimiento y presentamos nuestra propuesta comercial:",
        terminos: "-Propuesta válida por {VIGENCIA} días a partir de la fecha de emisión.\n-El plazo de entrega inicia una vez confirmada la Orden de Compra.\n-Precios sujetos a cambio sin previo aviso una vez vencida la vigencia. No incluyen IVA.",
        firma: "Atentamente\nVentas SANMART"
    },
    {
        codigo: "MONCA",
        permisoKey: "EMP_MONCA",
        nombreComercial: "MONCA",
        razonSocial: "MONCA Ingeniería y Manufactura",
        rfc: "",
        direccion: "San Luis Potosí, S.L.P.",
        telefono: "",
        correo: "",
        prefijoFolio: "MONCA-",
        siguienteFolio: 1,
        diasVigencia: 30,
        ivaPorcentaje: 16,
        colorPrimario: "#334155",
        colorSecundario: "#334155",
        logoBase64: "",
        saludo: "Apreciable cliente, presentamos a usted nuestra propuesta económica esperando vernos favorecidos con su Orden de Compra:",
        terminos: "-Cotización válida por {VIGENCIA} días.\n-Tiempos de entrega sujetos a disponibilidad de material y confirmación de Orden de Compra.\n-Los precios mostrados no incluyen IVA.",
        firma: "Atentamente\nAtención a Clientes MONCA"
    }
];

let configsEmpresasMap = {};
let empresaActivaCodigo = null;
let todasCotizaciones = [];
let catalogoClientes = [];
let filtroEstatusActual = "Abierta";
let logoTemporalBase64 = "";

function normalizarFechaCorta(valor) {
    if (!valor) return "";
    const str = String(valor).trim();
    if (/^\d{4}-\d{2}-\d{2}/.test(str)) {
        return str.slice(0, 10);
    }
    if (/^\d{2}\/\d{2}\/\d{4}$/.test(str)) {
        const [dd, mm, yyyy] = str.split("/");
        return `${yyyy}-${mm}-${dd}`;
    }
    const d = new Date(str);
    if (!isNaN(d.getTime())) {
        return obtenerFechaLocalISO(d);
    }
    return str;
}

function formatearFechaMX(valor) {
    const iso = normalizarFechaCorta(valor);
    if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) {
        const [y, m, d] = iso.split("-");
        return `${d}/${m}/${y}`;
    }
    return iso || "";
}

async function postBackendAppsScript(payload) {
    const resp = await fetch(API_URL, {
        method: "POST",
        body: JSON.stringify(payload)
    });
    const texto = await resp.text();
    if (!texto || !texto.trim()) {
        throw new Error("El servidor devolvió una respuesta vacía.");
    }
    try {
        return JSON.parse(texto);
    } catch (e) {
        throw new Error("Respuesta inesperada del servidor: " + texto.slice(0, 140));
    }
}

document.addEventListener("DOMContentLoaded", async () => {
    document.getElementById("lblUsuarioActual").textContent = `👤 ${usr.nombre}`;
    await cargarDatosGlobalesCotizador();
    renderSelectorEmpresas();
});

function esUsuarioAdmin() {
    return String(usr.nombre || "").trim().toLowerCase() === "admin" || !!(usr.permisos && usr.permisos["Admin"] === true);
}

function tienePermisoEmpresa(permisoKey) {
    if (esUsuarioAdmin()) return true;
    if (!usr.permisos) return false;
    const norm = s => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
    const target = norm(permisoKey);
    return Object.entries(usr.permisos).some(([k, val]) => val === true && norm(k) === target);
}

function puedeConfigurarEmpresas() {
    return esUsuarioAdmin() || tienePermisoEmpresa("Config_Cotis");
}

async function cargarDatosGlobalesCotizador() {
    EMPRESAS_CATALOGO.forEach(emp => {
        configsEmpresasMap[emp.codigo] = { ...emp };
    });

    try {
        const [resCfg, resCotis, resClientes] = await Promise.all([
            fetch(`${API_URL}?tabla=config_empresas_cotis&t=${Date.now()}`, { cache: "no-store" }).then(r => r.json()).catch(() => []),
            fetch(`${API_URL}?tabla=cotizaciones_empresas&t=${Date.now()}`, { cache: "no-store" }).then(r => r.json()).catch(() => []),
            fetch(`${API_URL}?tabla=clientes&t=${Date.now()}`, { cache: "no-store" }).then(r => r.json()).catch(() => [])
        ]);

        if (Array.isArray(resCfg)) {
            resCfg.forEach(row => {
                const cod = String(row.codigo || "").toUpperCase().trim();
                if (configsEmpresasMap[cod]) {
                    configsEmpresasMap[cod] = {
                        ...configsEmpresasMap[cod],
                        ...row,
                        siguienteFolio: Number(row.siguienteFolio) || configsEmpresasMap[cod].siguienteFolio,
                        diasVigencia: Number(row.diasVigencia) || 30,
                        ivaPorcentaje: row.ivaPorcentaje !== "" && row.ivaPorcentaje !== undefined ? Number(row.ivaPorcentaje) : 16
                    };
                }
            });
        }

        if (Array.isArray(resCotis)) {
            todasCotizaciones = resCotis.map(c => ({
                ...c,
                fecha: normalizarFechaCorta(c.fecha),
                fecha_vencimiento: normalizarFechaCorta(c.fecha_vencimiento),
                estatus: String(c.estatus || "Borrador").trim()
            }));
            await verificarYActualizarVencidas();
        }

        if (Array.isArray(resClientes)) {
            catalogoClientes = resClientes;
        }
    } catch (e) {
        console.error("Error cargando datos de cotizador:", e);
    }
}

async function verificarYActualizarVencidas() {
    const hoyStr = obtenerFechaLocalISO(new Date());
    const vencidasPorCerrar = [];

    todasCotizaciones.forEach(c => {
        const est = String(c.estatus || "Borrador").trim();
        const venc = normalizarFechaCorta(c.fecha_vencimiento);
        if (est === "Abierta" && venc && venc < hoyStr) {
            c.estatus = "Vencida";
            c.motivo_cierre = c.motivo_cierre || "Vigencia expirada automáticamente";
            vencidasPorCerrar.push(c.id);
        }
    });

    if (vencidasPorCerrar.length > 0) {
        postBackendAppsScript({
            accion: "cerrar_cotizaciones_vencidas",
            ids: vencidasPorCerrar,
            usuario: usr.nombre
        }).catch(() => { });
    }
}

function renderSelectorEmpresas() {
    const grid = document.getElementById("gridEmpresas");
    grid.innerHTML = "";

    const autorizadas = EMPRESAS_CATALOGO.filter(emp => tienePermisoEmpresa(emp.permisoKey));

    if (autorizadas.length === 0) {
        grid.innerHTML = `<div class="card" style="grid-column:1/-1; text-align:center; padding:40px;">
            <h3>🔒 Sin empresas asignadas</h3>
            <p style="color:#64748b;">Tu usuario no tiene permisos activos para ninguna empresa (EMP_SANME, EMP_SERMA, EMP_SANMART, EMP_MONCA). Solicita acceso al administrador.</p>
        </div>`;
        return;
    }

    autorizadas.forEach(empBase => {
        const cfg = configsEmpresasMap[empBase.codigo];
        const cotisEmp = todasCotizaciones.filter(c => String(c.empresa || "").toUpperCase() === empBase.codigo);
        const borradores = cotisEmp.filter(c => c.estatus === "Borrador").length;
        const abiertas = cotisEmp.filter(c => c.estatus === "Abierta").length;
        const ganadas = cotisEmp.filter(c => c.estatus === "Ganada").length;

        const logoHtml = cfg.logoBase64
            ? `<img src="${cfg.logoBase64}" alt="${cfg.nombreComercial}">`
            : `<div style="font-size:24px; font-weight:700; color:${cfg.colorPrimario}; letter-spacing:1px;">${cfg.nombreComercial}</div>`;

        grid.innerHTML += `
            <div class="empresa-card" style="border-top-color:${cfg.colorPrimario};" onclick="seleccionarEmpresa('${empBase.codigo}')">
                <div>
                    <div class="logo-preview-card">${logoHtml}</div>
                    <h3 style="margin:10px 0 4px 0; font-size:18px; color:#0f172a;">${cfg.razonSocial}</h3>
                    <div style="font-size:12px; color:#64748b;">RFC: ${cfg.rfc || "Sin RFC configurado"}</div>
                </div>
                <div style="border-top:1px solid #e2e8f0; padding-top:10px; display:flex; justify-content:space-between; font-size:12px; flex-wrap:wrap; gap:4px;">
                    <span>📝 <strong>${borradores}</strong> Borr.</span>
                    <span>🟢 <strong>${abiertas}</strong> Abiertas</span>
                    <span>🏆 <strong>${ganadas}</strong> Ganadas</span>
                    <span style="color:${cfg.colorPrimario}; font-weight:700;">Entrar →</span>
                </div>
            </div>
        `;
    });
}

function seleccionarEmpresa(codigo) {
    empresaActivaCodigo = codigo;
    const cfg = configsEmpresasMap[codigo];

    document.getElementById("vistaSelectorEmpresas").style.display = "none";
    document.getElementById("vistaOperacionEmpresa").style.display = "block";
    document.getElementById("btnVolverEmpresas").style.display = "inline-block";

    const banner = document.getElementById("bannerEmpresaActiva");
    banner.style.borderLeftColor = cfg.colorPrimario;
    document.getElementById("bannerNombreEmpresa").textContent = cfg.nombreComercial;
    document.getElementById("bannerNombreEmpresa").style.color = cfg.colorPrimario;
    document.getElementById("bannerRazonFiscal").textContent = `${cfg.razonSocial} ${cfg.rfc ? "• RFC: " + cfg.rfc : ""}`;
    document.getElementById("bannerProximoFolio").textContent = `${cfg.prefijoFolio}${String(cfg.siguienteFolio).padStart(3, "0")}`;

    const bannerLogo = document.getElementById("bannerLogoEmpresa");
    bannerLogo.innerHTML = cfg.logoBase64
        ? `<img src="${cfg.logoBase64}" style="max-height:52px; max-width:150px; object-fit:contain;">`
        : `<div style="background:${cfg.colorPrimario}; color:white; padding:10px 16px; border-radius:10px; font-weight:700; font-size:16px;">${cfg.nombreComercial}</div>`;

    document.getElementById("tabBtnConfig").style.display = puedeConfigurarEmpresas() ? "inline-block" : "none";

    filtrarPorEstatus("Abierta");
    cambiarTab("historial");
}

function mostrarSelectorEmpresas() {
    empresaActivaCodigo = null;
    document.getElementById("vistaOperacionEmpresa").style.display = "none";
    document.getElementById("vistaSelectorEmpresas").style.display = "block";
    document.getElementById("btnVolverEmpresas").style.display = "none";
    renderSelectorEmpresas();
}

function cambiarTab(tab) {
    ["historial", "nueva", "clientes", "config"].forEach(t => {
        const panel = document.getElementById("panel" + t.charAt(0).toUpperCase() + t.slice(1));
        const btn = document.getElementById("tabBtn" + t.charAt(0).toUpperCase() + t.slice(1));
        if (panel) panel.style.display = (t === tab) ? "block" : "none";
        if (btn) btn.classList.toggle("active", t === tab);
    });

    if (tab === "historial") {
        renderKPIsEmpresa();
        renderTablaCotizaciones();
    } else if (tab === "clientes") {
        renderTablaClientes();
    } else if (tab === "config") {
        cargarFormularioConfigEmpresa();
    }
}

async function recargarDatosEmpresa() {
    await cargarDatosGlobalesCotizador();
    if (empresaActivaCodigo) {
        seleccionarEmpresa(empresaActivaCodigo);
    }
}

function filtrarPorEstatus(estatus) {
    filtroEstatusActual = estatus;
    ["Borrador", "Abierta", "Ganada", "Cerrada", "Perdida", "Vencida", "Cancelada", "Todas"].forEach(est => {
        const b = document.getElementById("filtro" + est);
        if (!b) return;
        b.className = (est === estatus) ? "btn btn-primary btn-sm" : "btn btn-outline btn-sm";
    });
    renderTablaCotizaciones();
}

function renderKPIsEmpresa() {
    const cfg = configsEmpresasMap[empresaActivaCodigo];
    const lista = todasCotizaciones.filter(c => String(c.empresa || "").toUpperCase() === empresaActivaCodigo);

    const borradores = lista.filter(c => c.estatus === "Borrador");
    const abiertas = lista.filter(c => c.estatus === "Abierta");
    const ganadas = lista.filter(c => c.estatus === "Ganada");
    const cerradas = lista.filter(c => c.estatus === "Cerrada");
    const perdidas = lista.filter(c => c.estatus === "Perdida");
    const vencidas = lista.filter(c => c.estatus === "Vencida");
    const canceladas = lista.filter(c => c.estatus === "Cancelada");

    document.getElementById("cntBorrador").textContent = borradores.length;
    document.getElementById("cntAbierta").textContent = abiertas.length;
    document.getElementById("cntGanada").textContent = ganadas.length;
    document.getElementById("cntCerrada").textContent = cerradas.length;
    document.getElementById("cntPerdida").textContent = perdidas.length;
    document.getElementById("cntVencida").textContent = vencidas.length;
    document.getElementById("cntCancelada").textContent = canceladas.length;
    document.getElementById("cntTodas").textContent = lista.length;

    const montoBorradores = borradores.reduce((acc, c) => acc + (Number(c.subtotal) || Number(c.total) || 0), 0);
    const montoAbiertas = abiertas.reduce((acc, c) => acc + (Number(c.subtotal) || Number(c.total) || 0), 0);
    const montoGanadas = ganadas.reduce((acc, c) => acc + (Number(c.subtotal) || Number(c.total) || 0), 0);
    const tasaCierre = (ganadas.length + perdidas.length) > 0
        ? Math.round((ganadas.length / (ganadas.length + perdidas.length)) * 100)
        : 0;

    document.getElementById("kpisEmpresa").innerHTML = `
        <div class="kpi-card" style="border-left-color:#d97706;">
            <span>📝 En Borrador (${borradores.length})</span>
            <strong>$${formatearMoneda(montoBorradores)}</strong>
        </div>
        <div class="kpi-card" style="border-left-color:${cfg.colorPrimario};">
            <span>🟢 Abiertas / Enviadas (${abiertas.length})</span>
            <strong>$${formatearMoneda(montoAbiertas)}</strong>
        </div>
        <div class="kpi-card" style="border-left-color:#16a34a;">
            <span>🏆 Ganadas con OC (${ganadas.length})</span>
            <strong>$${formatearMoneda(montoGanadas)}</strong>
        </div>
        <div class="kpi-card" style="border-left-color:#0f172a;">
            <span>📈 Efectividad (Ganadas vs Perdidas)</span>
            <strong>${tasaCierre}%</strong>
        </div>
    `;
}

function renderTablaCotizaciones() {
    const tbody = document.getElementById("tbodyCotizaciones");
    const q = String(document.getElementById("txtBuscarCoti").value || "").toLowerCase().trim();
    const hoyStr = obtenerFechaLocalISO(new Date());

    let lista = todasCotizaciones.filter(c => String(c.empresa || "").toUpperCase() === empresaActivaCodigo);

    if (filtroEstatusActual !== "Todas") {
        lista = lista.filter(c => String(c.estatus || "Borrador") === filtroEstatusActual);
    }

    if (q) {
        lista = lista.filter(c =>
            String(c.folio || "").toLowerCase().includes(q) ||
            String(c.cliente || "").toLowerCase().includes(q) ||
            String(c.atencion || "").toLowerCase().includes(q)
        );
    }

    lista.sort((a, b) => Number(b.consecutivo || 0) - Number(a.consecutivo || 0));

    if (lista.length === 0) {
        tbody.innerHTML = `<tr><td colspan="7" style="text-align:center; padding:28px; color:#64748b;">No hay cotizaciones en esta vista.</td></tr>`;
        return;
    }

    tbody.innerHTML = lista.map(c => {
        let partidas = [];
        try { partidas = typeof c.partidas_json === "string" ? JSON.parse(c.partidas_json) : (c.partidas_json || []); } catch (e) { }
        const resumenPartidas = partidas.length > 0
            ? `${partidas.length} partida(s): ${partidas[0].descripcion.slice(0, 48)}${partidas[0].descripcion.length > 48 ? "..." : ""}`
            : "Sin partidas";

        const est = String(c.estatus || "Borrador");
        let badgeHtml = `<span class="badge badge-borrador">📝 Borrador</span>`;
        if (est === "Abierta") badgeHtml = `<span class="badge badge-abierta">🟢 Abierta</span>`;
        else if (est === "Ganada") badgeHtml = `<span class="badge badge-ganada">🏆 Ganada</span>`;
        else if (est === "Cerrada") badgeHtml = `<span class="badge badge-cerrada">🔒 Cerrada</span>`;
        else if (est === "Perdida") badgeHtml = `<span class="badge badge-perdida">❌ Perdida</span>`;
        else if (est === "Vencida") badgeHtml = `<span class="badge badge-vencida">⌛ Vencida</span>`;
        else if (est === "Cancelada") badgeHtml = `<span class="badge badge-cancelada">🗄️ Cancelada</span>`;

        const fechaIso = normalizarFechaCorta(c.fecha);
        const vencIso = normalizarFechaCorta(c.fecha_vencimiento);
        const fechaLimpia = formatearFechaMX(fechaIso);
        const vencLimpia = formatearFechaMX(vencIso);
        const vencInfo = vencLimpia
            ? `<div style="font-size:11.5px; color:${vencIso < hoyStr ? '#dc2626' : '#64748b'};">Vence: ${vencLimpia}</div>`
            : "";

        const motivoBadge = c.motivo_cierre
            ? `<div style="font-size:11px; color:#64748b; margin-top:2px;">Motivo: ${escaparHtml(c.motivo_cierre)}</div>`
            : "";

        const notaInternaBadge = c.notas_internas
            ? `<div style="font-size:11px; color:#b45309; margin-top:3px;" title="${escaparHtml(c.notas_internas)}">🔒 Tiene nota interna</div>`
            : "";

        const montoMostrar = c.subtotal !== undefined && c.subtotal !== "" ? c.subtotal : c.total;

        return `
            <tr>
                <td><strong>${escaparHtml(c.folio)}</strong></td>
                <td><div>${escaparHtml(fechaLimpia)}</div>${vencInfo}</td>
                <td>
                    <strong>${escaparHtml(c.cliente)}</strong>
                    <div style="font-size:12px; color:#475569;">At'n: ${escaparHtml(c.atencion || "-")}</div>
                </td>
                <td>
                    <div style="font-size:12.5px;">${escaparHtml(resumenPartidas)}</div>
                    ${notaInternaBadge}
                </td>
                <td>
                    <strong>$${formatearMoneda(montoMostrar)}</strong>
                    <div style="font-size:11px; color:#64748b;">${escaparHtml(c.moneda || "MXP")} + IVA</div>
                </td>
                <td>${badgeHtml}${motivoBadge}</td>
                <td>
                    <div style="display:flex; gap:5px; flex-wrap:wrap;">
                        <button type="button" class="btn btn-primary btn-sm" onclick="generarPDFCotizacion('${c.id}')" title="Generar PDF Formal">🖨️ PDF</button>
                        <button type="button" class="btn btn-outline btn-sm" onclick="editarCotizacion('${c.id}')" title="Editar / Ver detalle">✏️ Editar</button>
                        <button type="button" class="btn btn-outline btn-sm" onclick="duplicarCotizacion('${c.id}')" title="Recotizar en un nuevo folio">📋 Duplicar</button>
                        ${est === "Borrador" ? `
                            <button type="button" class="btn btn-success btn-sm" onclick="cambiarEstatusCotizacion('${c.id}', 'Abierta')" title="Enviar al cliente y abrir seguimiento">📤 Enviar</button>
                            <button type="button" class="btn btn-secondary btn-sm" onclick="cambiarEstatusCotizacion('${c.id}', 'Cancelada')" title="Anular borrador">🗄️ Cancelar</button>
                        ` : ""}
                        ${est === "Abierta" ? `
                            <button type="button" class="btn btn-success btn-sm" onclick="cambiarEstatusCotizacion('${c.id}', 'Ganada')" title="Marcar como Ganada con OC">🏆 Ganar</button>
                            <button type="button" class="btn btn-danger btn-sm" onclick="cambiarEstatusCotizacion('${c.id}', 'Perdida')" title="Marcar como Perdida">❌ Perdida</button>
                            <button type="button" class="btn btn-secondary btn-sm" onclick="cambiarEstatusCotizacion('${c.id}', 'Cancelada')" title="Anular cotización">🗄️ Cancelar</button>
                        ` : ""}
                        ${est === "Ganada" ? `
                            <button type="button" class="btn btn-warning btn-sm" onclick="generarBoletaEntregaPDF('${c.id}')" title="Notificación / Boleta de Entrega">📦 Boleta</button>
                            <button type="button" class="btn btn-secondary btn-sm" onclick="cambiarEstatusCotizacion('${c.id}', 'Cerrada')" title="Pedido entregado: archivar como Cerrada">🔒 Cerrar</button>
                        ` : ""}
                        ${est === "Cerrada" ? `
                            <button type="button" class="btn btn-warning btn-sm" onclick="generarBoletaEntregaPDF('${c.id}')" title="Reimprimir Boleta de Entrega">📦 Boleta</button>
                        ` : ""}
                        ${(est === "Perdida" || est === "Vencida" || est === "Cancelada") ? `
                            <button type="button" class="btn btn-outline btn-sm" onclick="cambiarEstatusCotizacion('${c.id}', 'Abierta')" title="Reabrir seguimiento">🔄 Reabrir</button>
                        ` : ""}
                        <button type="button" class="btn btn-danger btn-sm" onclick="abrirModalEliminarCoti('${c.id}')" title="Eliminar definitivamente (requiere contraseña)">🗑️ Eliminar</button>
                    </div>
                </td>
            </tr>
        `;
    }).join("");
}

function prepararNuevaCotizacion() {
    const cfg = configsEmpresasMap[empresaActivaCodigo];
    document.getElementById("cotiIdEdicion").value = "";
    document.getElementById("tituloFormCotizacion").textContent = `Nueva Cotización — ${cfg.nombreComercial}`;
    document.getElementById("badgeFolioEdicion").textContent = `Folio Automático: ${cfg.prefijoFolio}${String(cfg.siguienteFolio).padStart(3, "0")} (Borrador)`;

    poblarSelectClientes("");
    document.getElementById("txtAtencionCoti").value = "";
    document.getElementById("txtFechaCoti").value = obtenerFechaLocalISO(new Date());
    document.getElementById("selMonedaCoti").value = "MXP.- Pesos";
    document.getElementById("txtTerminosPagoCoti").value = "Pago: Crédito Pactado con Cliente.";
    document.getElementById("txtCreditoDiasCoti").value = "30";
    document.getElementById("txtPromesaEntregaCoti").value = "3 días hábiles";
    document.getElementById("txtObsClienteCoti").value = "";
    document.getElementById("txtNotasInternasCoti").value = "";
    document.getElementById("lblPorcentajeIva").textContent = cfg.ivaPorcentaje;

    const tbody = document.getElementById("tbodyPartidasCoti");
    tbody.innerHTML = "";
    agregarFilaPartida(1, "", 0);
    recalcularTotalesCoti();

    cambiarTab("nueva");
}

function poblarSelectClientes(clienteSeleccionado) {
    const sel = document.getElementById("selClienteCoti");
    sel.innerHTML = `<option value="">-- Selecciona un cliente --</option>`;

    const nombresUnicos = new Map();
    catalogoClientes.forEach(cli => {
        const nom = String(cli.nombre || cli.Nombre_Cliente || cli.cliente || "").trim();
        if (nom) nombresUnicos.set(nom.toLowerCase(), cli);
    });

    Array.from(nombresUnicos.values())
        .sort((a, b) => String(a.nombre || a.Nombre_Cliente || a.cliente).localeCompare(String(b.nombre || b.Nombre_Cliente || b.cliente)))
        .forEach(cli => {
            const nom = String(cli.nombre || cli.Nombre_Cliente || cli.cliente).trim();
            const opt = document.createElement("option");
            opt.value = nom;
            opt.textContent = nom;
            if (clienteSeleccionado && nom.toLowerCase() === clienteSeleccionado.toLowerCase()) {
                opt.selected = true;
            }
            sel.appendChild(opt);
        });
}

function alSeleccionarCliente() {
    const nom = document.getElementById("selClienteCoti").value;
    if (!nom) return;
    const cli = catalogoClientes.find(c => String(c.nombre || c.Nombre_Cliente || c.cliente || "").trim().toLowerCase() === nom.toLowerCase());
    if (cli) {
        if (cli.moneda) document.getElementById("selMonedaCoti").value = cli.moneda;
        if (cli.terminos_pago) document.getElementById("txtTerminosPagoCoti").value = cli.terminos_pago;
        if (cli.credito_dias !== undefined && cli.credito_dias !== "") {
            document.getElementById("txtCreditoDiasCoti").value = cli.credito_dias;
        }
    }
}

function agregarFilaPartida(cantidad = 1, descripcion = "", precioUnitario = 0) {
    const tbody = document.getElementById("tbodyPartidasCoti");
    const tr = document.createElement("tr");
    tr.innerHTML = `
        <td><input type="number" class="p-cant" min="0.01" step="any" value="${cantidad}" oninput="recalcularTotalesCoti()"></td>
        <td><textarea class="p-desc" rows="2" placeholder="Descripción de la pieza, material, plano o servicio...">${escaparHtml(descripcion)}</textarea></td>
        <td><input type="number" class="p-precio" min="0" step="any" value="${precioUnitario}" oninput="recalcularTotalesCoti()"></td>
        <td style="text-align:right; font-weight:700; padding-top:14px;" class="p-importe">$0.00</td>
        <td style="text-align:center; padding-top:10px;">
            <button type="button" class="btn btn-danger btn-sm" onclick="eliminarFilaPartida(this)" title="Quitar partida">✕</button>
        </td>
    `;
    tbody.appendChild(tr);
    recalcularTotalesCoti();
}

function eliminarFilaPartida(btn) {
    const tbody = document.getElementById("tbodyPartidasCoti");
    if (tbody.children.length <= 1) {
        alert("La cotización debe tener al menos 1 partida.");
        return;
    }
    btn.closest("tr").remove();
    recalcularTotalesCoti();
}

function recalcularTotalesCoti() {
    const cfg = configsEmpresasMap[empresaActivaCodigo];
    const tasaIva = (Number(cfg.ivaPorcentaje) || 0) / 100;
    let subtotal = 0;

    document.querySelectorAll("#tbodyPartidasCoti tr").forEach(tr => {
        const cant = parseFloat(tr.querySelector(".p-cant").value) || 0;
        const precio = parseFloat(tr.querySelector(".p-precio").value) || 0;
        const imp = cant * precio;
        subtotal += imp;
        tr.querySelector(".p-importe").textContent = "$" + formatearMoneda(imp);
    });

    const iva = subtotal * tasaIva;
    const total = subtotal + iva;

    document.getElementById("lblSubtotalCoti").textContent = "$" + formatearMoneda(subtotal);
    document.getElementById("lblIvaCoti").textContent = "$" + formatearMoneda(iva);
    document.getElementById("lblTotalCoti").textContent = "$" + formatearMoneda(total);
}

function setVal(id, val) { document.getElementById(id).value = val; }
function appendObs(texto) {
    const el = document.getElementById("txtObsClienteCoti");
    el.value = el.value ? el.value.trim() + " " + texto : texto;
}
function recalcularVencimientoPreview() { }

function obtenerDatosFormularioCotizacion(permitirIncompleto = false) {
    const cliente = document.getElementById("selClienteCoti").value.trim();
    const atencion = document.getElementById("txtAtencionCoti").value.trim();
    const fecha = document.getElementById("txtFechaCoti").value || obtenerFechaLocalISO(new Date());

    if (!permitirIncompleto) {
        if (!cliente) { alert("⚠️ Selecciona un cliente del catálogo."); return null; }
        if (!atencion) { alert("⚠️ Escribe el nombre de la persona en 'Atención a'."); return null; }
        if (!fecha) { alert("⚠️ Selecciona la fecha de la cotización."); return null; }
    }

    const partidas = [];
    document.querySelectorAll("#tbodyPartidasCoti tr").forEach(tr => {
        const cantidad = parseFloat(tr.querySelector(".p-cant").value) || 0;
        const descripcion = tr.querySelector(".p-desc").value.trim();
        const precio_unitario = parseFloat(tr.querySelector(".p-precio").value) || 0;
        if (descripcion && cantidad > 0) {
            partidas.push({
                cantidad,
                descripcion,
                precio_unitario,
                importe: cantidad * precio_unitario
            });
        }
    });

    if (!permitirIncompleto && partidas.length === 0) {
        alert("⚠️ Agrega al menos una partida con descripción y cantidad mayor a 0.");
        return null;
    }

    const cfg = configsEmpresasMap[empresaActivaCodigo];
    const subtotal = partidas.reduce((acc, p) => acc + p.importe, 0);
    const iva = subtotal * ((Number(cfg.ivaPorcentaje) || 0) / 100);
    const total = subtotal + iva;
    const fechaVencimiento = sumarDiasISO(fecha, Number(cfg.diasVigencia) || 30);

    return {
        empresa: empresaActivaCodigo,
        folio: `${cfg.prefijoFolio}${String(cfg.siguienteFolio).padStart(3, "0")} (BORRADOR)`,
        fecha,
        fecha_vencimiento: fechaVencimiento,
        cliente: cliente || "CLIENTE SIN SELECCIONAR",
        atencion: atencion || "---",
        moneda: document.getElementById("selMonedaCoti").value,
        partidas_json: JSON.stringify(partidas.length > 0 ? partidas : [{ cantidad: 1, descripcion: "(Sin partidas capturadas aún)", precio_unitario: 0, importe: 0 }]),
        subtotal,
        iva,
        total,
        promesa_entrega: document.getElementById("txtPromesaEntregaCoti").value.trim(),
        terminos_pago: document.getElementById("txtTerminosPagoCoti").value.trim(),
        credito_dias: Number(document.getElementById("txtCreditoDiasCoti").value) || 0,
        observaciones_cliente: document.getElementById("txtObsClienteCoti").value.trim(),
        notas_internas: document.getElementById("txtNotasInternasCoti").value.trim()
    };
}

function previsualizarCotizacionActual() {
    const datosTemp = obtenerDatosFormularioCotizacion(true);
    if (!datosTemp) return;
    const idEdicion = document.getElementById("cotiIdEdicion").value;
    if (idEdicion) {
        const orig = todasCotizaciones.find(x => String(x.id) === String(idEdicion));
        if (orig && orig.folio) datosTemp.folio = `${orig.folio} (${orig.estatus || "Borrador"})`;
    }
    const htmlDoc = construirHtmlDocumentoCotizacion(datosTemp, true);
    document.getElementById("contenedorHojaVistaPrevia").innerHTML = htmlDoc;
    document.getElementById("areaImpresionPDF").innerHTML = htmlDoc;
    document.getElementById("modalVistaPreviaPDF").style.display = "flex";
}

function cerrarModalVistaPrevia() {
    document.getElementById("modalVistaPreviaPDF").style.display = "none";
}

function previsualizarBorradorListado(id) {
    const c = todasCotizaciones.find(x => String(x.id) === String(id));
    if (!c) return;
    const htmlDoc = construirHtmlDocumentoCotizacion({ ...c, folio: `${c.folio} (BORRADOR)` }, true);
    document.getElementById("contenedorHojaVistaPrevia").innerHTML = htmlDoc;
    document.getElementById("areaImpresionPDF").innerHTML = htmlDoc;
    document.getElementById("modalVistaPreviaPDF").style.display = "flex";
}

async function guardarCotizacion(estatusGuardar = "Borrador") {
    const datosForm = obtenerDatosFormularioCotizacion(false);
    if (!datosForm) return;

    const idEdicion = document.getElementById("cotiIdEdicion").value;
    const payload = {
        accion: idEdicion ? "actualizar_cotizacion_empresa" : "crear_cotizacion_empresa",
        id: idEdicion || undefined,
        ...datosForm,
        estatus: estatusGuardar,
        usuario: usr.nombre
    };

    const btn0 = document.getElementById("btnGuardarBorrador");
    if (btn0) btn0.disabled = true;

    try {
        const data = await postBackendAppsScript(payload);
        if (!data.exito) throw new Error(data.error || "Error al guardar cotización");

        await cargarDatosGlobalesCotizador();
        seleccionarEmpresa(empresaActivaCodigo);
        const estDestino = idEdicion
            ? (todasCotizaciones.find(x => String(x.id) === String(idEdicion))?.estatus || "Borrador")
            : "Borrador";
        filtrarPorEstatus(estDestino);
    } catch (err) {
        alert("❌ Error: " + err.message);
    } finally {
        if (btn0) btn0.disabled = false;
    }
}

function editarCotizacion(id) {
    const c = todasCotizaciones.find(x => String(x.id) === String(id));
    if (!c) return;

    const cfg = configsEmpresasMap[empresaActivaCodigo];
    document.getElementById("cotiIdEdicion").value = c.id;
    document.getElementById("tituloFormCotizacion").textContent = `Editando Cotización ${c.folio}`;
    document.getElementById("badgeFolioEdicion").textContent = `Folio: ${c.folio} (${c.estatus})`;

    poblarSelectClientes(c.cliente);
    document.getElementById("txtAtencionCoti").value = c.atencion || "";
    document.getElementById("txtFechaCoti").value = normalizarFechaCorta(c.fecha) || obtenerFechaLocalISO(new Date());
    document.getElementById("selMonedaCoti").value = c.moneda || "MXP.- Pesos";
    document.getElementById("txtTerminosPagoCoti").value = c.terminos_pago || "";
    document.getElementById("txtCreditoDiasCoti").value = c.credito_dias || 0;
    document.getElementById("txtPromesaEntregaCoti").value = c.promesa_entrega || "";
    document.getElementById("txtObsClienteCoti").value = c.observaciones_cliente || "";
    document.getElementById("txtNotasInternasCoti").value = c.notas_internas || "";
    document.getElementById("lblPorcentajeIva").textContent = cfg.ivaPorcentaje;

    const tbody = document.getElementById("tbodyPartidasCoti");
    tbody.innerHTML = "";
    let partidas = [];
    try { partidas = typeof c.partidas_json === "string" ? JSON.parse(c.partidas_json) : (c.partidas_json || []); } catch (e) { }
    if (partidas.length === 0) partidas.push({ cantidad: 1, descripcion: "", precio_unitario: 0 });

    partidas.forEach(p => agregarFilaPartida(p.cantidad, p.descripcion, p.precio_unitario));
    recalcularTotalesCoti();

    cambiarTab("nueva");
}

function duplicarCotizacion(id) {
    editarCotizacion(id);
    const cfg = configsEmpresasMap[empresaActivaCodigo];
    document.getElementById("cotiIdEdicion").value = "";
    document.getElementById("txtFechaCoti").value = obtenerFechaLocalISO(new Date());
    document.getElementById("tituloFormCotizacion").textContent = `Nueva Cotización (Duplicada) — ${cfg.nombreComercial}`;
    document.getElementById("badgeFolioEdicion").textContent = `Nuevo Folio Automático: ${cfg.prefijoFolio}${String(cfg.siguienteFolio).padStart(3, "0")} (Borrador)`;
}

async function cambiarEstatusCotizacion(id, nuevoEstatus) {
    let motivo = "";
    if (nuevoEstatus === "Perdida") {
        const resp = prompt(
            "❌ MARCAR COTIZACIÓN COMO PERDIDA\n\nIndica el motivo (ej. 1 = Precio alto, 2 = Tiempo de entrega, 3 = Proyecto cancelado por cliente, 4 = Otro):",
            "Precio alto"
        );
        if (resp === null) return;
        const mapMotivos = { "1": "Precio alto", "2": "Tiempo de entrega", "3": "Proyecto cancelado por cliente" };
        motivo = mapMotivos[resp.trim()] || resp.trim() || "No adjudicada";
    } else if (nuevoEstatus === "Cancelada") {
        const resp = prompt("🗄️ Motivo de cancelación / anulación interna:", "Anulada por error / duplicada");
        if (resp === null) return;
        motivo = resp.trim() || "Cancelada";
    } else if (nuevoEstatus === "Cerrada") {
        const resp = prompt("🔒 CERRAR COTIZACIÓN GANADA (PEDIDO ENTREGADO)\n\nNota de entrega / remisión / factura (opcional):", "Entregado completo");
        if (resp === null) return;
        motivo = resp.trim() || "Entregado completo";
    }

    try {
        const data = await postBackendAppsScript({
            accion: "cambiar_estatus_cotizacion_empresa",
            id,
            estatus: nuevoEstatus,
            motivo_cierre: motivo,
            usuario: usr.nombre
        });
        if (!data.exito) throw new Error(data.error || "No se pudo actualizar estatus");
        await cargarDatosGlobalesCotizador();
        renderKPIsEmpresa();
        renderTablaCotizaciones();
    } catch (e) {
        alert("❌ Error: " + e.message);
    }
}

function abrirModalEliminarCoti(id) {
    const c = todasCotizaciones.find(x => String(x.id) === String(id));
    if (!c) return;
    document.getElementById("idCotiAEliminar").value = c.id;
    document.getElementById("lblEliminarFolio").textContent = c.folio;
    document.getElementById("lblEliminarCliente").textContent = c.cliente;
    document.getElementById("lblEliminarUsuario").textContent = usr.nombre;
    document.getElementById("txtPassEliminarCoti").value = "";
    document.getElementById("errEliminarCoti").style.display = "none";
    document.getElementById("modalEliminarCoti").style.display = "flex";
    setTimeout(() => document.getElementById("txtPassEliminarCoti").focus(), 60);
}

function cerrarModalEliminarCoti() {
    document.getElementById("modalEliminarCoti").style.display = "none";
}

async function confirmarEliminarCotizacion() {
    const id = document.getElementById("idCotiAEliminar").value;
    const contrasena = document.getElementById("txtPassEliminarCoti").value.trim();
    const errBox = document.getElementById("errEliminarCoti");
    const btn = document.getElementById("btnConfirmarEliminarCoti");

    if (!contrasena) {
        errBox.textContent = "⚠️ Ingresa tu contraseña para confirmar.";
        errBox.style.display = "block";
        return;
    }

    btn.disabled = true;
    errBox.style.display = "none";

    try {
        const data = await postBackendAppsScript({
            accion: "eliminar_cotizacion_empresa_segura",
            id: id,
            usuario: usr.nombre,
            contrasena: contrasena
        });
        if (!data.exito) {
            errBox.textContent = "❌ " + (data.error || "Contraseña incorrecta.");
            errBox.style.display = "block";
            document.getElementById("txtPassEliminarCoti").value = "";
            document.getElementById("txtPassEliminarCoti").focus();
            return;
        }
        cerrarModalEliminarCoti();
        await cargarDatosGlobalesCotizador();
        renderKPIsEmpresa();
        renderTablaCotizaciones();
    } catch (e) {
        errBox.textContent = "❌ Error: " + e.message;
        errBox.style.display = "block";
    } finally {
        btn.disabled = false;
    }
}

// ============================================================================
// GENERACIÓN DE PDF FORMAL (BORDES CERRADOS AL 100%, SOLO SUBTOTAL, TEXTO NEGRO)
// ============================================================================
function generarPDFCotizacion(id) {
    const c = todasCotizaciones.find(x => String(x.id) === String(id));
    if (!c) return;
    const html = construirHtmlDocumentoCotizacion(c, false);
    const area = document.getElementById("areaImpresionPDF");
    area.innerHTML = html;
    const tituloOriginal = document.title;
    document.title = `Cotizacion_${c.folio}_${c.cliente.replace(/[^a-zA-Z0-9]/g, "_")}`;
    window.print();
    document.title = tituloOriginal;
}

function construirHtmlDocumentoCotizacion(c, esVistaPrevia = false) {
    const cfg = configsEmpresasMap[c.empresa] || configsEmpresasMap[empresaActivaCodigo];

    const colorPrim = cfg.colorPrimario || "#1e3a8a";
    const colorBorde = cfg.colorSecundario || colorPrim;
    const colorTint = hexToRgba(colorPrim, 0.12);
    const colorTintSuave = hexToRgba(colorPrim, 0.04);

    let partidas = [];
    try { partidas = typeof c.partidas_json === "string" ? JSON.parse(c.partidas_json) : (c.partidas_json || []); } catch (e) { }

    const esExtensa = partidas.length > 10;
    const padCelda = esExtensa ? "4px 6px" : "6px 8px";
    const fontTabla = esExtensa ? "10.5px" : "11px";

    const filasHtml = partidas.map((p, idx) => `
        <tr style="background-color:${idx % 2 === 1 ? colorTintSuave : '#ffffff'}; color:#000000;">
            <td style="padding:${padCelda}; border:1px solid ${colorBorde}; text-align:center; font-weight:600; color:#000000;">${p.cantidad}</td>
            <td style="padding:${padCelda}; border:1px solid ${colorBorde}; text-align:left; font-weight:400; white-space:pre-line; word-wrap:break-word; color:#000000;">${escaparHtml(p.descripcion)}</td>
            <td style="padding:${padCelda}; border:1px solid ${colorBorde}; text-align:center; font-weight:400; color:#000000;">$${formatearMoneda(p.precio_unitario)}</td>
            <td style="padding:${padCelda}; border:1px solid ${colorBorde}; border-right:1.5px solid ${colorBorde}; text-align:center; font-weight:600; color:#000000;">$${formatearMoneda(p.importe)}</td>
        </tr>
    `).join("");

    const terminosProcesados = String(cfg.terminos || "")
        .replace(/\{VIGENCIA\}/g, cfg.diasVigencia || 30)
        .split("\n")
        .filter(l => l.trim() !== "")
        .map(l => `<div style="margin-bottom:2.5px; font-weight:400; color:#000000;">${escaparHtml(l)}</div>`)
        .join("");

    const logoHtml = cfg.logoBase64
        ? `<img src="${cfg.logoBase64}" style="max-height:80px; max-width:205px; object-fit:contain;">`
        : `<div style="font-size:26px; font-weight:700; color:#000000; letter-spacing:0.5px;">${escaparHtml(cfg.nombreComercial)}</div>`;

    const fechaCorta = formatearFechaMX(c.fecha);
    const vencCorta = formatearFechaMX(c.fecha_vencimiento);
    const obsTexto = String(c.observaciones_cliente || "").trim() || "*** NINGUNA ***";
    const creditoTexto = (c.credito_dias !== undefined && c.credito_dias !== "" && Number(c.credito_dias) > 0)
        ? `${c.credito_dias} días`
        : (c.credito_dias === 0 ? "0 días (Contado)" : "-");

    const marcaAguaHtml = esVistaPrevia ? `
        <div style="position:fixed; top:50%; left:50%; transform:translate(-50%, -50%) rotate(-34deg); font-size:84px; font-weight:800; color:rgba(100, 116, 139, 0.22); letter-spacing:8px; white-space:nowrap; pointer-events:none; z-index:9999; text-transform:uppercase; user-select:none;">
            VISTA PREVIA
        </div>
    ` : "";

    const html = `
        <div style="position:relative; width:99.6%; margin:0 auto; font-family: 'Calibri', 'Segoe UI', Arial, sans-serif; color:#000000; font-size:11pt; line-height:1.35; background:#ffffff; -webkit-font-smoothing:antialiased;">
            ${marcaAguaHtml}
            <!-- Barra superior institucional -->
            <div style="height:4px; background-color:${colorPrim}; margin-bottom:12px;"></div>

            <!-- ENCABEZADO 3 COLUMNAS -->
            <table style="width:100%; table-layout:fixed; border-collapse:collapse; margin-bottom:12px;">
                <tr>
                    <td style="width:28%; vertical-align:middle; text-align:left;">
                        ${logoHtml}
                    </td>
                    <td style="width:43%; vertical-align:middle; text-align:right; padding-right:12px; color:#000000;">
                        <div style="font-size:12.5px; font-weight:600; color:#000000;">${escaparHtml(cfg.razonSocial)}</div>
                        <div style="font-size:12.5px; font-weight:600; color:${colorPrim}; margin-bottom:2px;">${escaparHtml(cfg.nombreComercial)}</div>
                        <div style="font-size:10px; font-weight:400; color:#000000;">${escaparHtml(cfg.direccion)}</div>
                        ${cfg.rfc ? `<div style="font-size:10px; font-weight:400; color:#000000;">RFC: ${escaparHtml(cfg.rfc)}</div>` : ""}
                        ${(cfg.telefono || cfg.correo) ? `<div style="font-size:9.5px; font-weight:400; color:#000000;">${cfg.telefono ? "Tel: " + escaparHtml(cfg.telefono) : ""} ${cfg.correo ? "• " + escaparHtml(cfg.correo) : ""}</div>` : ""}
                    </td>
                    <td style="width:29%; vertical-align:middle;">
                        <table style="width:100%; table-layout:fixed; border-collapse:collapse; font-size:10.5px; color:#000000; border:1px solid ${colorBorde};">
                            <tr>
                                <td style="width:42%; padding:4px 6px; font-weight:600; text-align:right; background-color:${colorTint}; border:1px solid ${colorBorde}; color:#000000;">Cotización:</td>
                                <td style="width:58%; padding:4px 6px; font-weight:700; text-align:center; border:1px solid ${colorBorde}; color:#dc2626; font-size:11.5px;">${escaparHtml(c.folio)}</td>
                            </tr>
                            <tr>
                                <td style="padding:4px 6px; font-weight:600; text-align:right; background-color:${colorTint}; border:1px solid ${colorBorde}; color:#000000;">Fecha:</td>
                                <td style="padding:4px 6px; font-weight:500; text-align:center; border:1px solid ${colorBorde}; color:#000000;">${escaparHtml(fechaCorta)}</td>
                            </tr>
                            <tr>
                                <td style="padding:4px 6px; font-weight:600; text-align:right; background-color:${colorTint}; border:1px solid ${colorBorde}; color:#000000;">Moneda:</td>
                                <td style="padding:4px 6px; font-weight:400; text-align:center; border:1px solid ${colorBorde}; color:#000000;">${escaparHtml(c.moneda)}</td>
                            </tr>
                            <tr>
                                <td style="padding:4px 6px; font-weight:600; text-align:right; background-color:${colorTint}; border:1px solid ${colorBorde}; color:#000000; font-size:10px;">Vigencia:</td>
                                <td style="padding:4px 6px; font-weight:400; text-align:center; border:1px solid ${colorBorde}; color:#000000; font-size:10px;">${escaparHtml(vencCorta)}</td>
                            </tr>
                        </table>
                    </td>
                </tr>
            </table>

            <!-- CLIENTE Y ATENCIÓN -->
            <table style="width:100%; table-layout:fixed; border-collapse:collapse; margin-bottom:10px; color:#000000;">
                <tr>
                    <td style="width:55%; vertical-align:top; padding:3px 0;">
                        <div style="font-weight:600; color:${colorPrim}; font-size:10.5px;">Cliente:</div>
                        <div style="font-size:12px; font-weight:600; color:#000000; margin-top:2px;">${escaparHtml(c.cliente)}</div>
                    </td>
                    <td style="width:45%; vertical-align:top; padding:3px 0;">
                        <div style="font-weight:600; color:${colorPrim}; font-size:10.5px;">Atención:</div>
                        <div style="font-size:11.5px; font-weight:500; color:#000000; margin-top:2px;">${escaparHtml(c.atencion)}</div>
                    </td>
                </tr>
            </table>

            <!-- PÁRRAFO DE SALUDO -->
            <p style="margin:0 0 10px 0; color:#000000; font-size:10.5px; font-weight:400;">
                ${escaparHtml(cfg.saludo)}
            </p>

            <!-- TABLA PRINCIPAL DE PARTIDAS -->
            <table style="width:100%; table-layout:fixed; border-collapse:collapse; margin-bottom:0; font-size:${fontTabla}; border:1px solid ${colorBorde};">
                <thead>
                    <tr style="background-color:${colorPrim}; color:#ffffff;">
                        <th style="padding:6px 8px; border:1px solid ${colorBorde}; width:11%; text-align:center; font-weight:600; letter-spacing:0.3px; color:#ffffff;">Cantidad</th>
                        <th style="padding:6px 8px; border:1px solid ${colorBorde}; width:55%; text-align:center; font-weight:600; letter-spacing:0.3px; color:#ffffff;">Descripción</th>
                        <th style="padding:6px 8px; border:1px solid ${colorBorde}; width:17%; text-align:center; font-weight:600; letter-spacing:0.3px; color:#ffffff;">Precio Unitario</th>
                        <th style="padding:6px 8px; border:1px solid ${colorBorde}; border-right:1.5px solid ${colorBorde}; width:17%; text-align:center; font-weight:600; letter-spacing:0.3px; color:#ffffff;">Importe</th>
                    </tr>
                </thead>
                <tbody>
                    ${filasHtml}
                </tbody>
            </table>

            <!-- BLOQUE DE SUBTOTAL Y CONDICIONES (NO SE CORTA ENTRE HOJAS) -->
            <div class="bloque-no-cortar">
                <table style="width:100%; table-layout:fixed; border-collapse:collapse; margin-bottom:14px; font-size:11px; color:#000000;">
                    <tr>
                        <td style="width:66%; border:none;"></td>
                        <td style="width:17%; padding:6px 8px; border:1px solid ${colorBorde}; border-top:none; text-align:right; font-weight:600; background-color:${colorTint}; color:#000000;">Subtotal</td>
                        <td style="width:17%; padding:6px 8px; border:1px solid ${colorBorde}; border-top:none; border-right:1.5px solid ${colorBorde}; text-align:center; font-weight:600; background-color:#ffffff; color:#000000; font-size:11.5px;">$${formatearMoneda(c.subtotal)}</td>
                    </tr>
                </table>

                <!-- CONDICIONES COMERCIALES (2x2) -->
                <table style="width:100%; table-layout:fixed; border-collapse:collapse; margin-bottom:12px; font-size:10.5px; color:#000000; border:1px solid ${colorBorde};">
                    <tr>
                        <td style="width:18%; padding:5px 8px; border:1px solid ${colorBorde}; background-color:${colorTint}; font-weight:600; color:#000000;">Términos de Pago:</td>
                        <td style="width:36%; padding:5px 8px; border:1px solid ${colorBorde}; text-align:center; font-weight:400; color:#000000;">${escaparHtml(c.terminos_pago || "Pago: 100% Contra Entrega")}</td>
                        <td style="width:18%; padding:5px 8px; border:1px solid ${colorBorde}; background-color:${colorTint}; font-weight:600; color:#000000;">Plazo de Entrega:</td>
                        <td style="width:28%; padding:5px 8px; border:1px solid ${colorBorde}; border-right:1.5px solid ${colorBorde}; text-align:center; font-weight:400; color:#000000;">${escaparHtml(c.promesa_entrega || "A convenir")}</td>
                    </tr>
                    <tr>
                        <td style="padding:5px 8px; border:1px solid ${colorBorde}; background-color:${colorTint}; font-weight:600; color:#000000;">Observaciones:</td>
                        <td style="padding:5px 8px; border:1px solid ${colorBorde}; text-align:center; font-weight:400; color:#000000;">${escaparHtml(obsTexto)}</td>
                        <td style="padding:5px 8px; border:1px solid ${colorBorde}; background-color:${colorTint}; font-weight:600; color:#000000;">Crédito (días):</td>
                        <td style="padding:5px 8px; border:1px solid ${colorBorde}; border-right:1.5px solid ${colorBorde}; text-align:center; font-weight:500; color:#000000;">${escaparHtml(creditoTexto)}</td>
                    </tr>
                </table>

                <!-- TÉRMINOS Y CONDICIONES -->
                <div style="margin-top:8px; font-size:9.5px; color:#000000;">
                    <div style="font-weight:600; color:${colorPrim}; margin-bottom:3px; font-size:10.5px;">Términos y condiciones:</div>
                    <div style="padding-left:12px; color:#000000;">
                        ${terminosProcesados}
                    </div>
                </div>

                <!-- FIRMA CENTRADA -->
                <div style="margin-top:18px; text-align:center; font-size:11px; color:#000000; white-space:pre-line; font-weight:500;">
                    ${escaparHtml(cfg.firma)}
                </div>
            </div>
        </div>
    `;

    return html;
}

// ============================================================================
// GENERACIÓN DE BOLETA / NOTIFICACIÓN DE ENTREGA
// ============================================================================
function generarBoletaEntregaPDF(id) {
    const c = todasCotizaciones.find(x => String(x.id) === String(id));
    if (!c) return;
    const cfg = configsEmpresasMap[c.empresa] || configsEmpresasMap[empresaActivaCodigo];
    const colorPrim = cfg.colorPrimario || "#1e3a8a";
    const colorBorde = cfg.colorSecundario || colorPrim;
    const colorTint = hexToRgba(colorPrim, 0.12);
    const tipoEntrega = confirm("¿Es entrega TOTAL del pedido?\n\nAceptar = Entrega TOTAL\nCancelar = Entrega PARCIAL") ? "TOTAL" : "PARCIAL";

    let partidas = [];
    try { partidas = typeof c.partidas_json === "string" ? JSON.parse(c.partidas_json) : (c.partidas_json || []); } catch (e) { }

    const filasHtml = partidas.map(p => `
        <tr style="color:#000000;">
            <td style="padding:7px; border:1px solid ${colorBorde}; text-align:center; font-weight:600; color:#000000;">${p.cantidad}</td>
            <td style="padding:7px; border:1px solid ${colorBorde}; border-right:1.5px solid ${colorBorde}; font-weight:400; color:#000000;">${escaparHtml(p.descripcion)}</td>
        </tr>
    `).join("");

    const logoHtml = cfg.logoBase64
        ? `<img src="${cfg.logoBase64}" style="max-height:65px; max-width:190px; object-fit:contain;">`
        : `<div style="font-size:24px; font-weight:700; color:#000000;">${escaparHtml(cfg.nombreComercial)}</div>`;

    const html = `
        <div style="width:99.6%; margin:0 auto; font-family: 'Calibri', 'Segoe UI', Arial, sans-serif; color:#000000; font-size:11.5pt; line-height:1.4; background:#ffffff;">
            <div style="height:4px; background-color:${colorPrim}; margin-bottom:12px;"></div>
            <table style="width:100%; table-layout:fixed; border-collapse:collapse; margin-bottom:14px; color:#000000;">
                <tr>
                    <td style="width:55%; vertical-align:middle;">
                        ${logoHtml}
                        <div style="font-weight:600; color:#000000; margin-top:4px;">${escaparHtml(cfg.razonSocial)}</div>
                    </td>
                    <td style="width:45%; text-align:right; vertical-align:middle; color:#000000;">
                        <div style="background-color:${colorPrim}; color:#ffffff; padding:6px 12px; font-weight:600; display:inline-block;">NOTIFICACIÓN DE ENTREGA (${tipoEntrega})</div>
                        <div style="margin-top:6px;"><span style="font-weight:600;">Fecha:</span> ${formatearFechaMX(obtenerFechaLocalISO(new Date()))}</div>
                        <div><span style="font-weight:600;">Folio Cotización:</span> <span style="color:#dc2626; font-weight:700;">${escaparHtml(c.folio)}</span></div>
                    </td>
                </tr>
            </table>

            <div style="background-color:${colorTint}; border-left:4px solid ${colorPrim}; padding:10px 14px; margin-bottom:14px; color:#000000;">
                <div><span style="font-weight:600;">Apreciable Cliente:</span> ${escaparHtml(c.cliente)} &nbsp;|&nbsp; <span style="font-weight:600;">Atención:</span> ${escaparHtml(c.atencion)}</div>
                <p style="margin:6px 0 0 0; color:#000000;">Te informamos que en un momento haremos entrega <span style="font-weight:600;">${tipoEntrega}</span> correspondiente al pedido de la cotización con folio <span style="font-weight:600;">${escaparHtml(c.folio)}</span>:</p>
            </div>

            <table style="width:100%; table-layout:fixed; border-collapse:collapse; margin-bottom:14px; color:#000000; border:1px solid ${colorBorde};">
                <thead>
                    <tr style="background-color:${colorPrim}; color:#ffffff;">
                        <th style="padding:7px; border:1px solid ${colorBorde}; width:90px; font-weight:600; color:#ffffff;">Cantidad</th>
                        <th style="padding:7px; border:1px solid ${colorBorde}; border-right:1.5px solid ${colorBorde}; text-align:left; font-weight:600; color:#ffffff;">Descripción</th>
                    </tr>
                </thead>
                <tbody>${filasHtml}</tbody>
            </table>

            <div class="bloque-no-cortar" style="border:1px solid ${colorBorde}; border-right:1.5px solid ${colorBorde}; background:#fffbeb; padding:10px 14px; font-size:11px; color:#000000;">
                Es muy importante que confirmes la recepción de tu pedido respondiendo a este mensaje de WhatsApp con <span style="font-weight:600;">“Recibido”</span>. Ten en cuenta que la fecha de esta notificación se considera como el inicio de tu crédito, por lo que necesitamos tu confirmación inmediata al recibir tus piezas.
            </div>
        </div>
    `;

    const area = document.getElementById("areaImpresionPDF");
    area.innerHTML = html;
    window.print();
}

// ============================================================================
// CATÁLOGO DE CLIENTES ENRIQUECIDO
// ============================================================================
function renderTablaClientes() {
    const tbody = document.getElementById("tbodyClientes");
    if (catalogoClientes.length === 0) {
        tbody.innerHTML = `<tr><td colspan="6" style="text-align:center; padding:24px; color:#64748b;">No hay clientes registrados aún.</td></tr>`;
        return;
    }

    tbody.innerHTML = catalogoClientes.map((cli, idx) => {
        const nom = cli.nombre || cli.Nombre_Cliente || cli.cliente || "";
        return `
            <tr>
                <td><strong>${escaparHtml(nom)}</strong><div style="font-size:11.5px; color:#64748b;">${escaparHtml(cli.direccion || "")}</div></td>
                <td>${escaparHtml(cli.rfc || "-")}</td>
                <td><div>${escaparHtml(cli.telefono || cli.Telefono || "-")}</div><div style="font-size:11.5px; color:#64748b;">${escaparHtml(cli.correo || "")}</div></td>
                <td><div>${escaparHtml(cli.moneda || "MXP.- Pesos")}</div><div style="font-size:11.5px; color:#475569;">${escaparHtml(cli.terminos_pago || "")}</div></td>
                <td><strong>${cli.credito_dias || 0} días</strong></td>
                <td><button type="button" class="btn btn-outline btn-sm" onclick="abrirModalCliente(${idx})">✏️ Editar</button></td>
            </tr>
        `;
    }).join("");
}

function abrirModalCliente(idx = null) {
    document.getElementById("modalCliente").style.display = "flex";
    if (idx !== null && catalogoClientes[idx]) {
        const c = catalogoClientes[idx];
        document.getElementById("tituloModalCliente").textContent = "Editar Cliente";
        document.getElementById("cliIdEdicion").value = c.ID_Cliente || c.id || (c.nombre || c.Nombre_Cliente || c.cliente);
        document.getElementById("cliNombre").value = c.nombre || c.Nombre_Cliente || c.cliente || "";
        document.getElementById("cliRfc").value = c.rfc || "";
        document.getElementById("cliTelefono").value = c.telefono || c.Telefono || "";
        document.getElementById("cliDireccion").value = c.direccion || "";
        document.getElementById("cliCorreo").value = c.correo || "";
        document.getElementById("cliMoneda").value = c.moneda || "MXP.- Pesos";
        document.getElementById("cliTerminosPago").value = c.terminos_pago || "Pago: Crédito Pactado con Cliente.";
        document.getElementById("cliCreditoDias").value = c.credito_dias !== undefined ? c.credito_dias : 30;
    } else {
        document.getElementById("tituloModalCliente").textContent = "Registrar Nuevo Cliente";
        document.getElementById("cliIdEdicion").value = "";
        document.getElementById("cliNombre").value = "";
        document.getElementById("cliRfc").value = "";
        document.getElementById("cliTelefono").value = "";
        document.getElementById("cliDireccion").value = "";
        document.getElementById("cliCorreo").value = "";
        document.getElementById("cliMoneda").value = "MXP.- Pesos";
        document.getElementById("cliTerminosPago").value = "Pago: Crédito Pactado con Cliente.";
        document.getElementById("cliCreditoDias").value = 30;
    }
}

function cerrarModalCliente() {
    document.getElementById("modalCliente").style.display = "none";
}

async function guardarClienteCatalogo() {
    const nombre = document.getElementById("cliNombre").value.trim();
    if (!nombre) return alert("⚠️ El nombre o razón social del cliente es obligatorio.");

    const payload = {
        accion: "guardar_cliente_enriquecido",
        id_original: document.getElementById("cliIdEdicion").value,
        nombre,
        rfc: document.getElementById("cliRfc").value.trim(),
        telefono: document.getElementById("cliTelefono").value.trim(),
        direccion: document.getElementById("cliDireccion").value.trim(),
        correo: document.getElementById("cliCorreo").value.trim(),
        moneda: document.getElementById("cliMoneda").value,
        terminos_pago: document.getElementById("cliTerminosPago").value.trim(),
        credito_dias: Number(document.getElementById("cliCreditoDias").value) || 0,
        usuario: usr.nombre
    };

    try {
        const data = await postBackendAppsScript(payload);
        if (!data.exito) throw new Error(data.error || "Error guardando cliente");

        await cargarDatosGlobalesCotizador();
        cerrarModalCliente();
        renderTablaClientes();
        poblarSelectClientes(nombre);
        alSeleccionarCliente();
    } catch (e) {
        alert("❌ Error: " + e.message);
    }
}

// ============================================================================
// CONFIGURADOR GLOBAL POR EMPRESA
// ============================================================================
function abrirConfiguradorDirecto() {
    const autorizadas = EMPRESAS_CATALOGO.filter(emp => tienePermisoEmpresa(emp.permisoKey));
    const primera = autorizadas[0] ? autorizadas[0].codigo : "SANME";
    seleccionarEmpresa(primera);
    cambiarTab("config");
}

function cargarFormularioConfigEmpresa() {
    const cfg = configsEmpresasMap[empresaActivaCodigo];
    document.getElementById("cfgTituloEmpresa").textContent = cfg.nombreComercial;
    document.getElementById("cfgNombreComercial").value = cfg.nombreComercial || "";
    document.getElementById("cfgRazonSocial").value = cfg.razonSocial || "";
    document.getElementById("cfgRfc").value = cfg.rfc || "";
    document.getElementById("cfgDireccion").value = cfg.direccion || "";
    document.getElementById("cfgTelefono").value = cfg.telefono || "";
    document.getElementById("cfgCorreo").value = cfg.correo || "";
    document.getElementById("cfgPrefijoFolio").value = cfg.prefijoFolio || `${empresaActivaCodigo}-`;
    document.getElementById("cfgSiguienteFolio").value = cfg.siguienteFolio || 1;
    document.getElementById("cfgDiasVigencia").value = cfg.diasVigencia || 30;
    document.getElementById("cfgIva").value = cfg.ivaPorcentaje !== undefined ? cfg.ivaPorcentaje : 16;

    document.getElementById("cfgColorPrimario").value = cfg.colorPrimario || "#1e3a8a";
    document.getElementById("cfgColorPrimarioHex").value = cfg.colorPrimario || "#1e3a8a";
    document.getElementById("cfgColorSecundario").value = cfg.colorSecundario || cfg.colorPrimario || "#1e3a8a";
    document.getElementById("cfgColorSecundarioHex").value = cfg.colorSecundario || cfg.colorPrimario || "#1e3a8a";

    logoTemporalBase64 = cfg.logoBase64 || "";
    const prev = document.getElementById("cfgPreviewLogo");
    if (logoTemporalBase64) {
        prev.src = logoTemporalBase64;
        prev.style.display = "inline-block";
    } else {
        prev.style.display = "none";
    }

    document.getElementById("cfgSaludo").value = cfg.saludo || "";
    document.getElementById("cfgFirma").value = cfg.firma || "";
    document.getElementById("cfgTerminos").value = (cfg.terminos || "").replace(/\\n/g, "\n");
}

function procesarLogoSubido(e) {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = function (ev) {
        const img = new Image();
        img.onload = function () {
            const canvas = document.createElement("canvas");
            const maxW = 240;
            const scale = img.width > maxW ? maxW / img.width : 1;
            canvas.width = Math.round(img.width * scale);
            canvas.height = Math.round(img.height * scale);
            const ctx = canvas.getContext("2d");
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
            let dataUrl = canvas.toDataURL("image/png");
            if (dataUrl.length > 42000) {
                dataUrl = canvas.toDataURL("image/jpeg", 0.8);
            }
            logoTemporalBase64 = dataUrl;
            const prev = document.getElementById("cfgPreviewLogo");
            prev.src = logoTemporalBase64;
            prev.style.display = "inline-block";
        };
        img.src = ev.target.result;
    };
    reader.readAsDataURL(file);
}

function limpiarLogoConfig() {
    logoTemporalBase64 = "";
    document.getElementById("cfgFileLogo").value = "";
    document.getElementById("cfgPreviewLogo").style.display = "none";
}

async function guardarConfiguracionEmpresa() {
    const payload = {
        accion: "guardar_config_empresa_cotis",
        codigo: empresaActivaCodigo,
        nombreComercial: document.getElementById("cfgNombreComercial").value.trim(),
        razonSocial: document.getElementById("cfgRazonSocial").value.trim(),
        rfc: document.getElementById("cfgRfc").value.trim(),
        direccion: document.getElementById("cfgDireccion").value.trim(),
        telefono: document.getElementById("cfgTelefono").value.trim(),
        correo: document.getElementById("cfgCorreo").value.trim(),
        prefijoFolio: document.getElementById("cfgPrefijoFolio").value.trim(),
        siguienteFolio: Number(document.getElementById("cfgSiguienteFolio").value) || 1,
        diasVigencia: Number(document.getElementById("cfgDiasVigencia").value) || 30,
        ivaPorcentaje: Number(document.getElementById("cfgIva").value) || 0,
        colorPrimario: document.getElementById("cfgColorPrimarioHex").value.trim(),
        colorSecundario: document.getElementById("cfgColorSecundarioHex").value.trim(),
        logoBase64: logoTemporalBase64,
        saludo: document.getElementById("cfgSaludo").value.trim(),
        firma: document.getElementById("cfgFirma").value.trim(),
        terminos: document.getElementById("cfgTerminos").value.trim(),
        usuario: usr.nombre
    };

    const btn = document.getElementById("btnGuardarConfigEmpresa");
    btn.disabled = true;
    try {
        const data = await postBackendAppsScript(payload);
        if (!data.exito) throw new Error(data.error || "Error al guardar configuración");

        await cargarDatosGlobalesCotizador();
        seleccionarEmpresa(empresaActivaCodigo);
        cambiarTab("config");
        alert("✅ Configuración y tema visual de " + payload.nombreComercial + " guardados correctamente.");
    } catch (e) {
        alert("❌ Error: " + e.message);
    } finally {
        btn.disabled = false;
    }
}

function previsualizarPDFConfig() {
    const tempId = "PREVIEW_" + Date.now();
    const hoy = obtenerFechaLocalISO(new Date());
    const diasVig = Number(document.getElementById("cfgDiasVigencia").value) || 30;
    const ivaPct = Number(document.getElementById("cfgIva").value) || 16;

    const backupCfg = { ...configsEmpresasMap[empresaActivaCodigo] };
    configsEmpresasMap[empresaActivaCodigo] = {
        ...backupCfg,
        nombreComercial: document.getElementById("cfgNombreComercial").value.trim(),
        razonSocial: document.getElementById("cfgRazonSocial").value.trim(),
        rfc: document.getElementById("cfgRfc").value.trim(),
        direccion: document.getElementById("cfgDireccion").value.trim(),
        telefono: document.getElementById("cfgTelefono").value.trim(),
        correo: document.getElementById("cfgCorreo").value.trim(),
        diasVigencia: diasVig,
        ivaPorcentaje: ivaPct,
        colorPrimario: document.getElementById("cfgColorPrimarioHex").value.trim(),
        colorSecundario: document.getElementById("cfgColorSecundarioHex").value.trim(),
        logoBase64: logoTemporalBase64,
        saludo: document.getElementById("cfgSaludo").value.trim(),
        firma: document.getElementById("cfgFirma").value.trim(),
        terminos: document.getElementById("cfgTerminos").value.trim()
    };

    const dummyCoti = {
        id: tempId,
        empresa: empresaActivaCodigo,
        folio: `${document.getElementById("cfgPrefijoFolio").value}${String(document.getElementById("cfgSiguienteFolio").value || 1).padStart(3, "0")}`,
        fecha: hoy,
        fecha_vencimiento: sumarDiasISO(hoy, diasVig),
        cliente: "CLIENTE DE MUESTRA S.A. DE C.V.",
        atencion: "Ing. Ejemplo de Compras",
        moneda: "MXP.- Pesos",
        partidas_json: JSON.stringify([
            { cantidad: 2, descripcion: "Fabricación de pieza muestra en acero 4140 según dibujo proporcionado.", precio_unitario: 1500, importe: 3000 }
        ]),
        subtotal: 3000,
        iva: 3000 * (ivaPct / 100),
        total: 3000 * (1 + ivaPct / 100),
        promesa_entrega: "3 días hábiles",
        terminos_pago: "Pago: Crédito Pactado con Cliente.",
        credito_dias: 30,
        observaciones_cliente: "Incluye material y maquinado."
    };

    const htmlDoc = construirHtmlDocumentoCotizacion(dummyCoti, true);
    document.getElementById("contenedorHojaVistaPrevia").innerHTML = htmlDoc;
    document.getElementById("areaImpresionPDF").innerHTML = htmlDoc;
    document.getElementById("modalVistaPreviaPDF").style.display = "flex";
    configsEmpresasMap[empresaActivaCodigo] = backupCfg;
}

// ============================================================================
// UTILIDADES
// ============================================================================
function hexToRgba(hex, alpha) {
    const clean = String(hex || "#1e3a8a").replace("#", "").trim();
    if (clean.length !== 6) return `rgba(30, 58, 138, ${alpha})`;
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function formatearMoneda(num) {
    return (Number(num) || 0).toLocaleString("es-MX", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function obtenerFechaLocalISO(dateObj) {
    const y = dateObj.getFullYear();
    const m = String(dateObj.getMonth() + 1).padStart(2, "0");
    const d = String(dateObj.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
}

function sumarDiasISO(fechaISO, dias) {
    const [y, m, d] = fechaISO.split("-").map(Number);
    const dt = new Date(y, m - 1, d);
    dt.setDate(dt.getDate() + (Number(dias) || 0));
    return obtenerFechaLocalISO(dt);
}

function escaparHtml(str) {
    return String(str || "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");
}