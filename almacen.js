const usuarioActual = JSON.parse(sessionStorage.getItem("sesionTaller")).nombre;
let dataTallerAlm = null;
let ptActivaEntrega = null;

function cambiarTabAlmacen(tab) {
    document.getElementById("secAlmPT").style.display = tab === "pt" ? "block" : "none";
    document.getElementById("secAlmHta").style.display = tab === "hta" ? "block" : "none";

    document.getElementById("btnTabAlmPT").classList.toggle("activo", tab === "pt");
    document.getElementById("btnTabAlmHta").classList.toggle("activo", tab === "hta");
}

async function cargarAlmacen(forzar = false) {
    try {
        dataTallerAlm = await cargarTodoTaller(forzar);
        document.getElementById("htaOperario").innerHTML = generarOpcionesOperadores(dataTallerAlm, "", false);
        renderizarProductoTerminado();
        renderizarHerramientasAlmacen();
    } catch (e) {
        alert("⚠️ Error cargando Almacén: " + e.message);
    }
}

// =========================================================================
// 1. PRODUCTO TERMINADO Y ENTREGAS AL CLIENTE
// =========================================================================
function renderizarProductoTerminado() {
    const lista = dataTallerAlm.almacen_pt_entregas || [];
    const enAlmacen = lista.filter(x => String(x.Estado_PT || "") !== "Entregado a Cliente");
    const entregados = lista.filter(x => String(x.Estado_PT || "") === "Entregado a Cliente");

    const tbodyPend = document.getElementById("tbodyPtPendientes");
    tbodyPend.innerHTML = enAlmacen.length ? "" : "<tr><td colspan='9'>✅ No hay lotes pendientes de entrega en Almacén PT.</td></tr>";

    [...enAlmacen].reverse().forEach(pt => {
        const sinUbicar = String(pt.Ubicacion_PT || "").includes("Por Ubicar");
        tbodyPend.innerHTML += `
            <tr>
                <td><strong>${pt.ID_PT}</strong></td>
                <td>${pt.Fecha_Ingreso}</td>
                <td><strong>${pt.Folio_OM}</strong></td>
                <td><strong>${pt.Cliente}</strong></td>
                <td>${pt.Pieza}</td>
                <td><strong style="color:#0f766e; font-size:14px;">${pt.Cantidad_Liberada} pzas</strong></td>
                <td><span class="badge ${sinUbicar ? 'bg-pend' : 'bg-listo'}">${pt.Ubicacion_PT}</span></td>
                <td><span class="badge bg-listo">${pt.Estado_PT}</span></td>
                <td style="white-space:nowrap;">
                    <button type="button" class="btn btn-teal" onclick="ubicarLotePT('${pt.ID_PT}')">📍 Ubicar</button>
                    <button type="button" class="btn btn-verde" onclick='abrirModalEntregaCliente(${JSON.stringify(pt)})'>🚚 Entregar a Cliente</button>
                </td>
            </tr>
        `;
    });

    const tbodyEnt = document.getElementById("tbodyPtEntregados");
    tbodyEnt.innerHTML = entregados.length ? "" : "<tr><td colspan='9'>Aún no hay entregas cerradas al cliente.</td></tr>";
    [...entregados].reverse().forEach(e => {
        tbodyEnt.innerHTML += `
            <tr>
                <td><strong>${e.ID_PT}</strong></td>
                <td><strong>${e.Folio_OM}</strong></td>
                <td>${e.Cliente}</td>
                <td>${e.Pieza}</td>
                <td><strong>${e.Cantidad_Liberada} pzas</strong></td>
                <td>${e.Fecha_Entrega_Cliente || "-"}</td>
                <td><strong>${e.Recibio_Cliente || "-"}</strong></td>
                <td>${e.Remision_Notas || "-"}</td>
                <td>${e.Responsable_Almacen || "-"}</td>
            </tr>
        `;
    });
}

async function ubicarLotePT(idPT) {
    const ubic = prompt(`📍 UBICACIÓN EN ALMACÉN DE PRODUCTO TERMINADO (${idPT})\n\nEscribe el anaquel, tarima o zona de embarque (ej. Anaquel PT-2 / Tarima Embarques):`);
    if (!ubic || !ubic.trim()) return;

    await fetch(API_URL, {
        method: "POST",
        body: JSON.stringify({
            accion: "registrar_ubicacion_almacen_pt",
            idPT: idPT,
            ubicacionPT: ubic.trim(),
            usuario: usuarioActual
        })
    });
    await cargarAlmacen(false);
}

function abrirModalEntregaCliente(pt) {
    ptActivaEntrega = pt;
    document.getElementById("modalEntregaCliente").style.display = "flex";
    document.getElementById("tituloEntregaCliente").textContent = `🚚 Entregar ${pt.ID_PT} — ${pt.Folio_OM} (${pt.Cliente})`;
    document.getElementById("formEntregaCliente").reset();
}

document.getElementById("formEntregaCliente").addEventListener("submit", async function (e) {
    e.preventDefault();
    if (!ptActivaEntrega) return;
    const btn = document.getElementById("btnConfirmarEntrega");
    btn.disabled = true;

    try {
        await fetch(API_URL, {
            method: "POST",
            body: JSON.stringify({
                accion: "entregar_pt_cliente_almacen",
                idPT: ptActivaEntrega.ID_PT,
                recibioCliente: document.getElementById("entRecibio").value.trim(),
                remisionNotas: document.getElementById("entRemision").value.trim(),
                usuario: usuarioActual
            })
        });
        alert(`✅ Entrega registrada y Orden ${ptActivaEntrega.Folio_OM} actualizada.`);
        document.getElementById("modalEntregaCliente").style.display = "none";
        await cargarAlmacen(false);
    } finally {
        btn.disabled = false;
    }
});

// =========================================================================
// 2. PRÉSTAMO Y DEVOLUCIÓN DE HERRAMIENTA (TOOL CRIB)
// =========================================================================
document.getElementById("formPrestarHta").addEventListener("submit", async function (e) {
    e.preventDefault();
    const btn = document.getElementById("btnPrestarHta");
    btn.disabled = true;

    try {
        const res = await fetch(API_URL, {
            method: "POST",
            body: JSON.stringify({
                accion: "prestar_herramienta_almacen",
                operario: document.getElementById("htaOperario").value,
                herramienta: document.getElementById("htaNombre").value.trim(),
                cantidad: document.getElementById("htaCantidad").value,
                folioOM: document.getElementById("htaFolioOM").value.trim().toUpperCase(),
                usuario: usuarioActual
            })
        });
        const data = await res.json();
        if (data.exito) {
            document.getElementById("formPrestarHta").reset();
            document.getElementById("htaCantidad").value = 1;
            await cargarAlmacen(false);
        }
    } finally {
        btn.disabled = false;
    }
});

function renderizarHerramientasAlmacen() {
    const lista = dataTallerAlm.prestamos_herramienta || [];
    const prestadas = lista.filter(x => String(x.Estado_Prestamo || "") === "Prestada");
    const devueltas = lista.filter(x => String(x.Estado_Prestamo || "") !== "Prestada");

    const tbodyPrest = document.getElementById("tbodyHtaPrestada");
    tbodyPrest.innerHTML = prestadas.length ? "" : "<tr><td colspan='7'>✅ Toda la herramienta está en Almacén (0 adeudos activos).</td></tr>";

    [...prestadas].reverse().forEach(p => {
        tbodyPrest.innerHTML += `
            <tr style="background:#fffbeb;">
                <td><strong>${p.ID_Prestamo}</strong></td>
                <td>${p.Fecha_Salida}</td>
                <td><strong>👷 ${p.Operario}</strong></td>
                <td><strong>${p.Herramienta}</strong></td>
                <td><strong>${p.Cantidad}</strong></td>
                <td>${p.Folio_OM_Ref || "-"}</td>
                <td style="white-space:nowrap;">
                    <button type="button" class="btn btn-verde" onclick="devolverHta('${p.ID_Prestamo}', 'Devuelta OK')">✅ Devuelta OK</button>
                    <button type="button" class="btn btn-naranja" onclick="devolverHta('${p.ID_Prestamo}', 'Afilar / Desgastada')">⚠️ Afilar</button>
                    <button type="button" class="btn btn-rojo" onclick="devolverHta('${p.ID_Prestamo}', 'Rota / Dañada')">❌ Rota</button>
                </td>
            </tr>
        `;
    });

    const tbodyDev = document.getElementById("tbodyHtaDevuelta");
    tbodyDev.innerHTML = devueltas.length ? "" : "<tr><td colspan='7'>Aún no hay historial de devoluciones.</td></tr>";
    [...devueltas].reverse().forEach(d => {
        const cond = String(d.Condicion_Devolucion || d.Estado_Prestamo || "");
        const cls = cond.includes("OK") ? "bg-ok" : (cond.includes("Afilar") ? "bg-pend" : "bg-err");
        tbodyDev.innerHTML += `
            <tr>
                <td><strong>${d.ID_Prestamo}</strong></td>
                <td>${d.Operario}</td>
                <td>${d.Herramienta}</td>
                <td>${d.Cantidad}</td>
                <td>${d.Fecha_Salida}</td>
                <td>${d.Fecha_Devolucion || "-"}</td>
                <td><span class="badge ${cls}">${cond}</span></td>
            </tr>
        `;
    });
}

async function devolverHta(idPrestamo, condicion) {
    await fetch(API_URL, {
        method: "POST",
        body: JSON.stringify({
            accion: "devolver_herramienta_almacen",
            idPrestamo: idPrestamo,
            condicion: condicion,
            usuario: usuarioActual
        })
    });
    await cargarAlmacen(false);
}

cargarAlmacen(true);