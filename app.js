const LIMITE_PASOS_AUTO = 5000;

// Estado global de la aplicación
let maquina = null;
let historial = [];
let indiceHistorial = -1;
let temporizador = null;

// Referencias del DOM
const archivoTxt = document.getElementById("archivoTxt");
const editorFormal = document.getElementById("editorFormal");
const btnValidar = document.getElementById("btnValidar");
const panelValidacion = document.getElementById("panelValidacion");
const resumenFormal = document.getElementById("resumenFormal");
const tituloMaquina = document.getElementById("tituloMaquina");

const inputCadena = document.getElementById("inputCadena");
const btnInicializar = document.getElementById("btnInicializar");
const btnPasoAnterior = document.getElementById("btnPasoAnterior");
const btnPaso = document.getElementById("btnPaso");
const btnEjecutar = document.getElementById("btnEjecutar");
const btnPausar = document.getElementById("btnPausar");
const btnReiniciar = document.getElementById("btnReiniciar");
const rangoVelocidad = document.getElementById("rangoVelocidad");
const textoVelocidad = document.getElementById("textoVelocidad");

const estadoActualEl = document.getElementById("estadoActual");
const posCabezalEl = document.getElementById("posCabezal");
const contadorPasosEl = document.getElementById("contadorPasos");
const estatusEjecucionEl = document.getElementById("estatusEjecucion");
const cintaVisual = document.getElementById("cintaVisual");
const reglaActivaBox = document.getElementById("reglaActivaBox");
const historialPasosEl = document.getElementById("historialPasos");
const cuerpoTransiciones = document.getElementById("cuerpoTransiciones");

// =======================================================
// UTILIDADES
// =======================================================
function escaparHTML(texto) {
  return String(texto)
    .replaceAll("&", "&" + "amp;")
    .replaceAll("<", "&" + "lt;")
    .replaceAll(">", "&" + "gt;")
    .replaceAll('"', "&" + "quot;");
}

function claveTransicion(estado, simbolo) {
  return `${estado}\u0000${simbolo}`;
}

function parsearConjunto(contenido) {
  if (!contenido.trim()) return [];
  return contenido
    .split(",")
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

// =======================================================
// 1. PARSER Y VALIDADOR DE LA DESCRIPCIÓN FORMAL (.TXT)
// =======================================================
function analizarDescripcionFormal(textoCrudo) {
  // Quitar BOM de Windows si existe y normalizar saltos de línea
  const texto = textoCrudo.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n");
  const lineas = texto.split("\n");

  let titulo = "Máquina de Turing";
  let Q = null;
  let Sigma = null;
  let T = null;
  let q0 = null;
  let B = null;
  let F = null;

  const transiciones = new Map();
  const listaTransiciones = [];
  const errores = [];

  const regexQ = /^Q\s*=\s*\{([^}]*)\}$/;
  const regexSigma = /^(?:Σ|Sigma)\s*=\s*\{([^}]*)\}$/;
  const regexT = /^(?:T|Γ|Gamma)\s*=\s*\{([^}]*)\}$/;
  const regexQ0 = /^q0\s*=\s*(\S+)$/;
  const regexB = /^B\s*=\s*(\S+)$/;
  const regexF = /^F\s*=\s*\{([^}]*)\}$/;
  const regexDelta =
    /^(?:δ|delta|d)\s*\(\s*([^,\s]+)\s*,\s*([^)\s]+)\s*\)\s*=\s*\(\s*([^,\s]+)\s*,\s*([^,\s]+)\s*,\s*([RLS])\s*\)$/i;

  lineas.forEach((lineaOriginal, idx) => {
    const numLinea = idx + 1;
    const linea = lineaOriginal.trim();
    if (!linea) return;

    // Comentario o título ###...###
    if (linea.startsWith("#")) {
      const limpio = linea.replace(/^#+|#+$/g, "").trim();
      if (limpio && titulo === "Máquina de Turing") {
        titulo = limpio;
      }
      return;
    }

    let match;
    if ((match = linea.match(regexQ))) {
      Q = new Set(parsearConjunto(match[1]));
    } else if ((match = linea.match(regexSigma))) {
      Sigma = new Set(parsearConjunto(match[1]));
    } else if ((match = linea.match(regexT))) {
      T = new Set(parsearConjunto(match[1]));
    } else if ((match = linea.match(regexQ0))) {
      q0 = match[1];
    } else if ((match = linea.match(regexB))) {
      B = match[1];
    } else if ((match = linea.match(regexF))) {
      F = new Set(parsearConjunto(match[1]));
    } else if ((match = linea.match(regexDelta))) {
      const estado = match[1];
      const lee = match[2];
      const nuevoEstado = match[3];
      const escribe = match[4];
      const dir = match[5].toUpperCase();

      const clave = claveTransicion(estado, lee);
      if (transiciones.has(clave)) {
        errores.push(
          `Línea ${numLinea}: Violación de determinismo. Ya existe una transición para (${estado}, ${lee}).`
        );
      } else {
        const regla = {
          id: listaTransiciones.length,
          linea: numLinea,
          estado,
          lee,
          nuevoEstado,
          escribe,
          dir,
        };
        transiciones.set(clave, regla);
        listaTransiciones.push(regla);
      }
    } else {
      errores.push(`Línea ${numLinea}: Sintaxis no reconocida -> "${linea}"`);
    }
  });

  // Validar existencia de todos los elementos de la séptupla
  if (!Q || Q.size === 0) errores.push("Falta definir el conjunto de estados Q={...}.");
  if (!Sigma || Sigma.size === 0) errores.push("Falta definir el alfabeto de entrada Σ={...}.");
  if (!T || T.size === 0) errores.push("Falta definir el alfabeto de cinta T={...}.");
  if (!q0) errores.push("Falta definir el estado inicial q0=...");
  if (!B) errores.push("Falta definir el símbolo en blanco B=...");
  if (!F || F.size === 0) errores.push("Falta definir el conjunto de estados finales F={...}.");
  if (listaTransiciones.length === 0) errores.push("No se encontró ninguna transición δ.");

  // Validaciones semánticas de la séptupla
  if (Q && Sigma && T && q0 && B && F) {
    // T completo incluye automáticamente B (compatible con T={0,1} y B=%)
    const alfabetoCintaCompleto = new Set([...T, B]);

    if (!Q.has(q0)) {
      errores.push(`El estado inicial q0="${q0}" no pertenece al conjunto Q.`);
    }

    for (const ef of F) {
      if (!Q.has(ef)) {
        errores.push(`El estado final "${ef}" en F no pertenece a Q.`);
      }
    }

    for (const s of Sigma) {
      if (!alfabetoCintaCompleto.has(s)) {
        errores.push(`El símbolo "${s}" de Σ debe pertenecer también a T.`);
      }
      if (s === B) {
        errores.push(`El símbolo en blanco B="${B}" no debe pertenecer al alfabeto de entrada Σ.`);
      }
    }

    for (const r of listaTransiciones) {
      if (!Q.has(r.estado)) {
        errores.push(`Línea ${r.linea}: El estado origen "${r.estado}" no está en Q.`);
      }
      if (!Q.has(r.nuevoEstado)) {
        errores.push(`Línea ${r.linea}: El estado destino "${r.nuevoEstado}" no está en Q.`);
      }
      if (!alfabetoCintaCompleto.has(r.lee)) {
        errores.push(`Línea ${r.linea}: El símbolo leído "${r.lee}" no está en T ni es B.`);
      }
      if (!alfabetoCintaCompleto.has(r.escribe)) {
        errores.push(`Línea ${r.linea}: El símbolo escrito "${r.escribe}" no está en T ni es B.`);
      }
    }
  }

  if (errores.length > 0) {
    return { valida: false, errores };
  }

  return {
    valida: true,
    maquina: {
      titulo,
      Q,
      Sigma,
      T,
      q0,
      B,
      F,
      transiciones,
      listaTransiciones,
    },
  };
}

// =======================================================
// 2. MOTOR DE SIMULACIÓN DE LA MÁQUINA DE TURING
// =======================================================
function obtenerSimboloCinta(cinta, pos, blanco) {
  return cinta.has(pos) ? cinta.get(pos) : blanco;
}

function crearSnapshot(paso, estado, cabezal, cintaMap, regla, estatus) {
  return {
    paso,
    estado,
    cabezal,
    cinta: new Map(cintaMap),
    regla,
    estatus,
  };
}

function inicializarSimulacion() {
  detenerAuto();
  if (!maquina) return;

  const cadena = inputCadena.value.trim();

  // Validar que cada carácter de la cadena pertenezca a Σ
  for (const ch of cadena) {
    if (!maquina.Sigma.has(ch)) {
      mostrarMensajeValidacion(
        `Error en la cadena de entrada: el símbolo "${ch}" no pertenece a Σ={${[...maquina.Sigma].join(",")}}.`,
        "error"
      );
      return;
    }
  }

  mostrarMensajeValidacion(
    `✔ Máquina lista y cadena "${cadena || maquina.B}" cargada en la cinta.`,
    "ok"
  );

  const cinta = new Map();
  for (let i = 0; i < cadena.length; i++) {
    cinta.set(i, cadena[i]);
  }
  if (cadena.length === 0) {
    cinta.set(0, maquina.B);
  }

  const estadoInicial = maquina.q0;
  const cabezalInicial = 0;
  const simboloInicial = obtenerSimboloCinta(cinta, cabezalInicial, maquina.B);
  const tieneRegla = maquina.transiciones.has(claveTransicion(estadoInicial, simboloInicial));

  let estatusInicial = "En ejecución";
  if (!tieneRegla) {
    estatusInicial = maquina.F.has(estadoInicial) ? "ACEPTADA" : "RECHAZADA";
  }

  historial = [
    crearSnapshot(0, estadoInicial, cabezalInicial, cinta, null, estatusInicial),
  ];
  indiceHistorial = 0;

  actualizarBotones();
  renderizarEstadoActual();
  renderizarHistorialCompleto();
}

function avanzarUnPaso() {
  if (!maquina || indiceHistorial < 0) return false;

  // Si estamos viendo un paso anterior, simplemente avanzamos en el historial ya calculado
  if (indiceHistorial < historial.length - 1) {
    indiceHistorial++;
    actualizarBotones();
    renderizarEstadoActual();
    renderizarHistorialCompleto();
    return true;
  }

  const actual = historial[indiceHistorial];
  if (actual.estatus === "ACEPTADA" || actual.estatus === "RECHAZADA") {
    detenerAuto();
    return false;
  }

  const simboloLeido = obtenerSimboloCinta(actual.cinta, actual.cabezal, maquina.B);
  const regla = maquina.transiciones.get(claveTransicion(actual.estado, simboloLeido));

  if (!regla) {
    actual.estatus = maquina.F.has(actual.estado) ? "ACEPTADA" : "RECHAZADA";
    detenerAuto();
    actualizarBotones();
    renderizarEstadoActual();
    return false;
  }

  // Aplicar transición determinista: escribir, mover cabezal y cambiar estado
  const nuevaCinta = new Map(actual.cinta);
  nuevaCinta.set(actual.cabezal, regla.escribe);

  let nuevoCabezal = actual.cabezal;
  if (regla.dir === "R") nuevoCabezal += 1;
  else if (regla.dir === "L") nuevoCabezal -= 1;
  // Si dir === "S", el cabezal permanece en la misma casilla

  const nuevoEstado = regla.nuevoEstado;
  const siguienteSimbolo = obtenerSimboloCinta(nuevaCinta, nuevoCabezal, maquina.B);
  const existeSiguiente = maquina.transiciones.has(claveTransicion(nuevoEstado, siguienteSimbolo));

  let nuevoEstatus = "En ejecución";
  if (!existeSiguiente) {
    nuevoEstatus = maquina.F.has(nuevoEstado) ? "ACEPTADA" : "RECHAZADA";
  }

  const nuevoSnapshot = crearSnapshot(
    actual.paso + 1,
    nuevoEstado,
    nuevoCabezal,
    nuevaCinta,
    regla,
    nuevoEstatus
  );

  historial.push(nuevoSnapshot);
  indiceHistorial = historial.length - 1;

  if (nuevoEstatus !== "En ejecución") {
    detenerAuto();
  }

  actualizarBotones();
  renderizarEstadoActual();
  renderizarHistorialCompleto();
  return nuevoEstatus === "En ejecución";
}

function retrocederUnPaso() {
  detenerAuto();
  if (indiceHistorial > 0) {
    indiceHistorial--;
    actualizarBotones();
    renderizarEstadoActual();
    renderizarHistorialCompleto();
  }
}

function iniciarAuto() {
  if (!maquina || indiceHistorial < 0) return;
  detenerAuto();

  const velocidad = Number(rangoVelocidad.value);
  let pasosEjecutados = 0;

  temporizador = setInterval(() => {
    pasosEjecutados++;
    if (pasosEjecutados > LIMITE_PASOS_AUTO) {
      detenerAuto();
      mostrarMensajeValidacion(
        `Ejecución pausada tras ${LIMITE_PASOS_AUTO} pasos (posible ciclo infinito).`,
        "error"
      );
      return;
    }
    const continuar = avanzarUnPaso();
    if (!continuar) {
      detenerAuto();
    }
  }, velocidad);

  actualizarBotones();
}

function detenerAuto() {
  if (temporizador !== null) {
    clearInterval(temporizador);
    temporizador = null;
  }
  actualizarBotones();
}

// =======================================================
// 3. RENDERIZADO DE LA INTERFAZ GRÁFICA
// =======================================================
function mostrarMensajeValidacion(mensaje, tipo) {
  panelValidacion.textContent = mensaje;
  panelValidacion.className = `alerta alerta-${tipo}`;
}

function renderizarResumenYTabla() {
  tituloMaquina.textContent = maquina.titulo;
  document.getElementById("infoQ").textContent = `{ ${[...maquina.Q].join(", ")} }`;
  document.getElementById("infoSigma").textContent = `{ ${[...maquina.Sigma].join(", ")} }`;
  document.getElementById("infoT").textContent = `{ ${[...maquina.T].join(", ")} }`;
  document.getElementById("infoQ0").textContent = maquina.q0;
  document.getElementById("infoB").textContent = maquina.B;
  document.getElementById("infoF").textContent = `{ ${[...maquina.F].join(", ")} }`;
  resumenFormal.classList.remove("oculto");

  cuerpoTransiciones.innerHTML = maquina.listaTransiciones
    .map(
      (r) => `
      <tr id="regla-fila-${r.id}">
        <td>${escaparHTML(r.estado)}</td>
        <td>${escaparHTML(r.lee)}</td>
        <td>${escaparHTML(r.nuevoEstado)}</td>
        <td>${escaparHTML(r.escribe)}</td>
        <td>${escaparHTML(r.dir)}</td>
      </tr>`
    )
    .join("");
}

function obtenerRangoCinta(cinta, cabezal) {
  let minIdx = cabezal;
  let maxIdx = cabezal;
  for (const idx of cinta.keys()) {
    if (idx < minIdx) minIdx = idx;
    if (idx > maxIdx) maxIdx = idx;
  }
  // Agregar margen de 2 celdas en blanco a cada lado
  return { inicio: minIdx - 2, fin: maxIdx + 2 };
}

function renderizarEstadoActual() {
  const snap = historial[indiceHistorial];
  if (!snap) return;

  estadoActualEl.textContent = snap.estado;
  posCabezalEl.textContent = snap.cabezal;
  contadorPasosEl.textContent = snap.paso;

  estatusEjecucionEl.textContent = snap.estatus;
  estatusEjecucionEl.className = "";
  if (snap.estatus === "ACEPTADA") estatusEjecucionEl.classList.add("estatus-aceptada");
  else if (snap.estatus === "RECHAZADA") estatusEjecucionEl.classList.add("estatus-rechazada");
  else estatusEjecucionEl.classList.add("estatus-corriendo");

  // Dibujar cinta con cabezal y estado encima de la celda activa
  const { inicio, fin } = obtenerRangoCinta(snap.cinta, snap.cabezal);
  let htmlCinta = "";

  for (let i = inicio; i <= fin; i++) {
    const val = obtenerSimboloCinta(snap.cinta, i, maquina.B);
    const esActiva = i === snap.cabezal;
    const esBlanco = val === maquina.B;

    htmlCinta += `
      <div class="celda-wrapper">
        ${esActiva ? `<div class="indicador-cabezal">${escaparHTML(snap.estado)}</div>` : ""}
        <div class="celda ${esActiva ? "activa" : ""} ${esBlanco ? "es-blanco" : ""}">
          ${escaparHTML(val)}
        </div>
        <span class="indice-celda">${i}</span>
      </div>`;
  }
  cintaVisual.innerHTML = htmlCinta;

  // Mostrar regla aplicada y resaltarla en la tabla
  document.querySelectorAll(".fila-activa").forEach((el) => el.classList.remove("fila-activa"));

  if (snap.regla) {
    const r = snap.regla;
    reglaActivaBox.innerHTML = `Regla aplicada: <strong>δ(${escaparHTML(r.estado)}, ${escaparHTML(r.lee)}) = (${escaparHTML(r.nuevoEstado)}, ${escaparHTML(r.escribe)}, ${escaparHTML(r.dir)})</strong>`;
    const fila = document.getElementById(`regla-fila-${r.id}`);
    if (fila) {
      fila.classList.add("fila-activa");
      fila.scrollIntoView({ block: "nearest" });
    }
  } else {
    reglaActivaBox.innerHTML = `Regla aplicada: <strong>Configuración inicial en ${escaparHTML(snap.estado)}</strong>`;
  }
}

function renderizarHistorialCompleto() {
  if (historial.length === 0) {
    historialPasosEl.innerHTML =
      '<p class="texto-vacio">Aquí aparecerá cada estado y el contenido de la cinta paso a paso.</p>';
    return;
  }

  let html = "";
  for (let idx = 0; idx <= indiceHistorial; idx++) {
    const s = historial[idx];
    const { inicio, fin } = obtenerRangoCinta(s.cinta, s.cabezal);

    let miniCintaHTML = "";
    for (let i = inicio + 1; i <= fin - 1; i++) {
      const val = obtenerSimboloCinta(s.cinta, i, maquina.B);
      miniCintaHTML += `<span class="mini-celda ${i === s.cabezal ? "cabezal" : ""}">${escaparHTML(val)}</span>`;
    }

    const textoRegla = s.regla
      ? `δ(${s.regla.estado},${s.regla.lee})=(${s.regla.nuevoEstado},${s.regla.escribe},${s.regla.dir})`
      : "Inicio";

    html += `
      <div class="item-historial ${idx === indiceHistorial ? "ultimo" : ""}">
        <div class="item-cabecera">
          <span><strong>Paso ${s.paso}</strong> • Estado: <strong>${escaparHTML(s.estado)}</strong></span>
          <span>${escaparHTML(textoRegla)}</span>
        </div>
        <div class="mini-cinta">${miniCintaHTML}</div>
      </div>`;
  }

  historialPasosEl.innerHTML = html;
  historialPasosEl.scrollTop = historialPasosEl.scrollHeight;
}

function actualizarBotones() {
  const hayMaquina = maquina !== null;
  const haySimulacion = historial.length > 0 && indiceHistorial >= 0;
  const corriendo = temporizador !== null;
  const terminada =
    haySimulacion &&
    indiceHistorial === historial.length - 1 &&
    (historial[indiceHistorial].estatus === "ACEPTADA" ||
      historial[indiceHistorial].estatus === "RECHAZADA");

  btnInicializar.disabled = !hayMaquina;
  btnPasoAnterior.disabled = !haySimulacion || indiceHistorial === 0 || corriendo;
  btnPaso.disabled = !haySimulacion || terminada || corriendo;
  btnEjecutar.disabled = !haySimulacion || terminada || corriendo;
  btnPausar.disabled = !corriendo;
  btnReiniciar.disabled = !haySimulacion;
}

// =======================================================
// 4. EVENTOS DE LA INTERFAZ
// =======================================================
function cargarYValidarDesdeEditor() {
  detenerAuto();
  const resultado = analizarDescripcionFormal(editorFormal.value);

  if (!resultado.valida) {
    maquina = null;
    historial = [];
    indiceHistorial = -1;
    resumenFormal.classList.add("oculto");
    cuerpoTransiciones.innerHTML = "";
    tituloMaquina.textContent = "Error en descripción formal";
    mostrarMensajeValidacion(
      "Se encontraron errores en el archivo .txt:\n• " + resultado.errores.join("\n• "),
      "error"
    );
    actualizarBotones();
    return;
  }

  maquina = resultado.maquina;
  renderizarResumenYTabla();
  mostrarMensajeValidacion(
    `✔ Descripción formal válida (${maquina.listaTransiciones.length} transiciones deterministas). Ingresa una cadena y pulsa "Cargar en Cinta".`,
    "ok"
  );

  // Si ya hay una cadena escrita, inicializar de inmediato
  if (inputCadena.value.trim().length > 0) {
    inicializarSimulacion();
  } else {
    historial = [];
    indiceHistorial = -1;
    actualizarBotones();
  }
}

archivoTxt.addEventListener("change", (e) => {
  const archivo = e.target.files[0];
  if (!archivo) return;

  const lector = new FileReader();
  lector.onload = (ev) => {
    editorFormal.value = ev.target.result;
    cargarYValidarDesdeEditor();
  };
  lector.readAsText(archivo, "UTF-8");
});

btnValidar.addEventListener("click", cargarYValidarDesdeEditor);
btnInicializar.addEventListener("click", inicializarSimulacion);
btnPaso.addEventListener("click", avanzarUnPaso);
btnPasoAnterior.addEventListener("click", retrocederUnPaso);
btnEjecutar.addEventListener("click", iniciarAuto);
btnPausar.addEventListener("click", detenerAuto);
btnReiniciar.addEventListener("click", inicializarSimulacion);

rangoVelocidad.addEventListener("input", () => {
  textoVelocidad.textContent = `${rangoVelocidad.value} ms`;
  if (temporizador !== null) {
    iniciarAuto();
  }
});

inputCadena.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && maquina) {
    inicializarSimulacion();
  }
});