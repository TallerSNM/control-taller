const usuarioActual = JSON.parse(sessionStorage.getItem("sesionTaller")).nombre;
let dataTallerProd = null;
let otSeleccionadaId = null;

// =========================================================================
// ESCÁNER USB SIEMPRE ACTIVO (SIN ENFOCAR CURSOR)
// =========================================================================
(function instalarLectorUsbGlobal() {
    let bufferScan = "";
    let ultimoKeyTime = 0;

    document.addEventListener("keydown", async function (e) {
        const tag = (e.target && e.target.tagName) ? e.target.tagName.toUpperCase() : "";
        if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;

        const ahora = Date.now();
        if (ahora - ultimoKeyTime > 120) bufferScan = "";
        ultimoKeyTime = ahora;

        if (e.key === "Enter") {
            const code = bufferScan.trim().toUpperCase();
            bufferScan = "";
            if (code.startsWith("OT-")) {
                e.preventDefault();
                await procesarLecturaPistolaOT(code);
            }
            return;
        }
        if (e.key.length === 1) bufferScan += e.key;
    });
})();

async function procesarLecturaPistolaOT(codigoLeido) {
    const fb = document.getElementById("feedbackScanner");
    if (!dataTallerProd) await cargarTableroPiso(false);

    const ot = (dataTallerProd.ordenes_trabajo || []).find(
        x => String(x.ID_OT || "").trim().toUpperCase() === codigoLeido
    );

    if (!ot) {
        fb.innerHTML = `<span style="color:#fca5a5; font-weight:bold;">❌ Código "${codigoLeido}" no encontrado.</span>`;
        return;
    }

    if (ot.Estado_OT === "Terminada" || ot.Estado_OT === "Cancelada") {
        fb.innerHTML = `<span style="color:#fde047; font-weight:bold;">⚠️ ${ot.ID_OT} ya está ${ot.Estado_OT}.</span>`;
        return;
    }

    if (ot.Estado_OT === "Pausada") {
        fb.innerHTML = `<span style="color:#fbbf24; font-weight:bold;">⏸️ ${ot.ID_OT} está PAUSADA. Solicita a Planeación o Manufactura reanudarla.</span>`;
        return;
    }

    if (ot.Estado_OT === "En Curso") {
        otSeleccionadaId = ot.ID_OT;
        document.getElementById("modalCerrarOT").style.display = "flex";
        document.getElementById("tituloCerrarOT").textContent = `⏹️ Terminar ${ot.ID_OT} — ${ot.Pieza}`;
        document.getElementById("otBuenas").value = ot.Cantidad_Lote;
        document.getElementById("otScrap").value = 0;
        return;
    }

    if (!ot.Operario_Asignado || ot.Operario_Asignado === "Por Asignar") {
        fb.innerHTML = `<span style="color:#fca5a5; font-weight:bold;">⚠️ ${ot.ID_OT} aún no tiene operador asignado por Planeación.</span>`;
        return;
    }

    const ahoraIso = new Date().toISOString().slice(0, 19).replace("T", " ");
    const res = await fetch(API_URL, {
        method: "POST",
        body: JSON.stringify({
            accion: "actualizar_estado_ot",
            idOT: ot.ID_OT,
            usuario: usuarioActual,
            operarioAsignado: ot.Operario_Asignado,
            nuevoEstadoOT: "En Curso",
            fechaInicioReal: ahoraIso,
            motivoPausa: "",
            eventoTexto: `Iniciada en tablero por escáner USB (${ot.Operario_Asignado})`
        })
    });
    const data = await res.json();
    if (!data.exito) {
        fb.innerHTML = `<span style="color:#fca5a5; font-weight:bold;">🚫 ${data.error}</span>`;
        return;
    }
    fb.innerHTML = `<span style="color:#4ade80; font-weight:bold;">▶️ ${ot.ID_OT} INICIADA (${ot.Operario_Asignado}).</span>`;
    await cargarTableroPiso(false);
}

async function confirmarCierreOT() {
    const ot = dataTallerProd.ordenes_trabajo.find(x => x.ID_OT === otSeleccionadaId);
    if (!ot) return;
    const buenas = Number(document.getElementById("otBuenas").value || 0);
    const scrap = Number(document.getElementById("otScrap").value || 0);
    const segFinales = calcularSegundosActivos(ot);
    const ahoraIso = new Date().toISOString().slice(0, 19).replace("T", " ");

    await fetch(API_URL, {
        method: "POST",
        body: JSON.stringify({
            accion: "actualizar_estado_ot",
            idOT: ot.ID_OT,
            usuario: usuarioActual,
            nuevoEstadoOT: "Terminada",
            piezasTerminadas: buenas,
            piezasScrap: scrap,
            tiempoRealSeg: segFinales,
            fechaFinReal: ahoraIso,
            enviarACalidad: true,
            piezasAInspeccionar: buenas,
            eventoTexto: `Terminada por escáner USB: ${buenas} buenas, ${scrap} scrap`
        })
    });

    document.getElementById("modalCerrarOT").style.display = "none";
    await cargarTableroPiso(false);
}

function calcularSegundosActivos(ot) {
    let base = Number(ot.Tiempo_Real_Seg || 0);
    if (ot.Estado_OT === "En Curso" && ot.Fecha_Inicio_Real) {
        const inicioMs = new Date(String(ot.Fecha_Inicio_Real).replace(" ", "T")).getTime();
        if (!isNaN(inicioMs)) base += Math.max(0, Math.floor((Date.now() - inicioMs) / 1000));
    }
    return base;
}

function formatearMinSeg(totalSeg) {
    const min = Math.floor(totalSeg / 60);
    const seg = totalSeg % 60;
    return `${String(min).padStart(2, "0")}:${String(seg).padStart(2, "0")}`;
}

async function cargarTableroPiso(silencioso = false) {
    try {
        dataTallerProd = await cargarTodoTaller(false, silencioso);
        llenarFiltroOperariosPiso();
        renderizarTableroPiso();
    } catch (e) { }
}

function llenarFiltroOperariosPiso() {
    const opsCat = (dataTallerProd.operadores || []).filter(o => String(o.Activo || "Sí") === "Sí").map(o => o.Nombre);
    const sel = document.getElementById("filtroOperarioPiso");
    const prev = sel.value;
    sel.innerHTML = `<option value="">👷 Vista General Todo el Piso</option>` +
        opsCat.map(op => `<option value="${op}">👷 ${op}</option>`).join("");
    sel.value = prev;
}

function renderizarTableroPiso() {
    if (!dataTallerProd) return;
    const filtroOp = document.getElementById("filtroOperarioPiso").value;
    const ots = (dataTallerProd.ordenes_trabajo || []).filter(o => o.Estado_OT !== "Cancelada");
    const prestamos = (dataTallerProd.prestamos_herramienta || []).filter(p => String(p.Estado_Prestamo || "") === "Prestada");

    // 1. Eficiencia Personal
    const mapa = {};
    ots.forEach(ot => {
        const op = String(ot.Operario_Asignado || "").trim();
        if (!op || op === "Por Asignar") return;
        if (filtroOp && op !== filtroOp) return;
        if (!mapa[op]) mapa[op] = { cerradas: 0, estMin: 0, realMin: 0, scrap: 0 };
        mapa[op].scrap += Number(ot.Piezas_Scrap || 0);
        if (ot.Estado_OT === "Terminada") {
            mapa[op].cerradas++;
            mapa[op].estMin += Number(ot.Tiempo_Est_Total_Min || 0);
            mapa[op].realMin += Math.max(1, Math.round(Number(ot.Tiempo_Real_Seg || 0) / 60));
        }
    });

    const tbodyEfic = document.getElementById("tbodyEficienciaPiso");
    const listaOps = Object.keys(mapa);
    tbodyEfic.innerHTML = listaOps.length ? "" : "<tr><td colspan='5'>Sin registros cerrados todavía.</td></tr>";
    listaOps.forEach(op => {
        const d = mapa[op];
        const efic = d.realMin > 0 ? Math.round((d.estMin / d.realMin) * 100) : 100;
        const badge = efic >= 95 ? `<span class="badge bg-term">🟢 Excelente</span>` : (efic >= 80 ? `<span class="badge bg-pausa">🟡 En Rango</span>` : `<span class="badge" style="background:#7f1d1d; color:#fca5a5;">🔴 Revisar</span>`);
        tbodyEfic.innerHTML += `
            <tr>
                <td><strong>${op}</strong></td>
                <td>${d.cerradas}</td>
                <td><strong style="color:${efic >= 95 ? '#4ade80' : '#fbbf24'}; font-size:15px;">${efic}%</strong></td>
                <td>${d.scrap} pzas</td>
                <td>${badge}</td>
            </tr>
        `;
    });

    // 2. Adeudos de Herramienta en Almacén ("Qué Debo")
    const adeudosFiltrados = filtroOp
        ? prestamos.filter(p => String(p.Operario || "").trim() === filtroOp)
        : prestamos;

    const boxAdeudos = document.getElementById("listaAdeudosHerramienta");
    if (adeudosFiltrados.length === 0) {
        boxAdeudos.innerHTML = `<div style="background:#052e16; border-left:4px solid #22c55e; padding:12px; border-radius:8px; color:#86efac; font-size:13px;">✅ Sin herramienta pendiente por devolver en Almacén.</div>`;
    } else {
        boxAdeudos.innerHTML = adeudosFiltrados.map(p => `
            <div class="adeudo-item">
                <div style="display:flex; justify-content:space-between;">
                    <strong style="color:#fca5a5;">👷 ${p.Operario}</strong>
                    <span style="font-size:11px; color:#fecaca;">${p.ID_Prestamo} • ${p.Fecha_Salida}</span>
                </div>
                <div style="margin-top:3px; color:#ffffff;">Debe devolver: <strong>${p.Cantidad}x ${p.Herramienta}</strong> ${p.Folio_OM_Ref ? `(${p.Folio_OM_Ref})` : ''}</div>
            </div>
        `).join("");
    }

    // 3. Cola Visual de Máquinas y Siguientes Pasos
    let visibles = ots.filter(o => o.Estado_OT !== "Terminada");
    if (filtroOp) visibles = visibles.filter(o => String(o.Operario_Asignado || "").trim() === filtroOp);

    visibles.sort((a, b) => {
        const peso = e => e === "En Curso" ? 1 : (e === "Pausada" ? 2 : 3);
        if (peso(a.Estado_OT) !== peso(b.Estado_OT)) return peso(a.Estado_OT) - peso(b.Estado_OT);
        return Number(a.Numero_Paso || 1) - Number(b.Numero_Paso || 1);
    });

    const tbodyCola = document.getElementById("tbodyColaVisualPiso");
    if (visibles.length === 0) {
        tbodyCola.innerHTML = "<tr><td colspan='9'>✅ No hay operaciones pendientes en cola.</td></tr>";
        return;
    }

    tbodyCola.innerHTML = visibles.map(ot => {
        const seg = calcularSegundosActivos(ot);
        const estMin = Number(ot.Tiempo_Est_Total_Min || 0);
        const atrasado = seg > (estMin * 60);
        const clsEst = ot.Estado_OT === "En Curso" ? "bg-curso" : (ot.Estado_OT === "Pausada" ? "bg-pausa" : "bg-cola");

        return `
            <tr style="${ot.Estado_OT === 'En Curso' ? 'background:rgba(30,58,138,0.28);' : ''}">
                <td><strong>${ot.ID_OT}</strong><br><small style="color:#94a3b8;">${ot.Folio_OM}</small></td>
                <td><strong>${ot.Tipo_Operacion || "CNC"}</strong></td>
                <td>Paso ${ot.Numero_Paso}: <strong>${ot.Pieza}</strong></td>
                <td><strong style="color:#38bdf8;">${ot.Maquina_Asignada}</strong></td>
                <td><strong>${ot.Operario_Asignado}</strong></td>
                <td>${ot.Cantidad_Lote} pzas</td>
                <td>${estMin} min</td>
                <td>
                    <span class="reloj-vivo ${atrasado ? 'reloj-atrasado' : ''}" data-ot-reloj="1" data-base="${ot.Tiempo_Real_Seg || 0}" data-inicio="${ot.Estado_OT === 'En Curso' ? ot.Fecha_Inicio_Real : ''}" data-est="${estMin * 60}">
                        ${formatearMinSeg(seg)}
                    </span>
                </td>
                <td><span class="badge ${clsEst}">${ot.Estado_OT}</span></td>
            </tr>
        `;
    }).join("");
}

setInterval(() => {
    document.querySelectorAll("[data-ot-reloj]").forEach(el => {
        const ini = el.getAttribute("data-inicio");
        if (!ini) return;
        const base = Number(el.getAttribute("data-base") || 0);
        const estSeg = Number(el.getAttribute("data-est") || 0);
        const ms = new Date(ini.replace(" ", "T")).getTime();
        if (isNaN(ms)) return;
        const tot = base + Math.max(0, Math.floor((Date.now() - ms) / 1000));
        el.textContent = formatearMinSeg(tot);
        if (tot > estSeg) el.classList.add("reloj-atrasado");
    });
}, 1000);

cargarTableroPiso(false);
setInterval(() => cargarTableroPiso(true), 15000);