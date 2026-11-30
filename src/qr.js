/* Programa: src/qr.js | Utilidad: Generación de códigos QR únicos por boleto electrónico y verificación de asistencia en sala para Primer Acto. */
(function (global) {
  const STORAGE_ASISTENCIAS = 'teatro_asistencias_db';
  const STORAGE_RESERVAS = 'teatro_reservas_db';
  const STORAGE_BOLETOS_QR = 'teatro_boletos_qr_db';
  const STORAGE_LAN_HOST = 'teatro_qr_lan_host';
  const CANAL_QR_VIVO = 'teatro_qr_asistencia';
  const DEFAULT_LAN_IP = '192.168.100.71';
  let publicBaseUrlCache = '';

  function resolverApiBaseUrl() {
    if (!global.location || global.location.protocol === 'file:') return '';
    if (global.location.protocol === 'https:') return '';
    if (global.location.port === '3000') return '';
    const host = global.location.hostname || DEFAULT_LAN_IP;
    if (host !== 'localhost' && host !== '127.0.0.1' && !/^192\.168\.|^10\./.test(host)) return '';
    return `${global.location.protocol}//${host}:3000`;
  }

  function cargarPublicUrl() {
    if (typeof fetch !== 'function' || (global.location && global.location.protocol === 'file:')) return;
    const apiBase = resolverApiBaseUrl();
    fetch(`${apiBase}/api/qr-public-url`)
      .then(r => (r.ok ? r.json() : null))
      .then(d => {
        if (d && d.publicUrl) publicBaseUrlCache = String(d.publicUrl).trim().replace(/\/+$/, '');
      })
      .catch(() => {});
  }
  cargarPublicUrl();

  function emitirBroadcastAsistencia(payload) {
    try {
      if (typeof BroadcastChannel === 'function') {
        const ch = new BroadcastChannel(CANAL_QR_VIVO);
        ch.postMessage(payload);
        ch.close();
      }
    } catch {}
  }

  function leerBoletosQRDb() {
    try {
      const raw = localStorage.getItem(STORAGE_BOLETOS_QR);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function guardarBoletosQRDb(lista) {
    try {
      localStorage.setItem(STORAGE_BOLETOS_QR, JSON.stringify(lista));
    } catch {}
  }

  /* Genera un token de integridad determinístico por boleto único (incluye qr_uid y asiento) */
  function generarTokenIntegridad(codigo, idObra, email, asiento, qrUid) {
    const raw = `${codigo || ''}|${idObra || 0}|${(email || '').toLowerCase()}|${asiento || ''}|${qrUid || ''}|PRIMER_ACTO_UCB_2026`;
    let hash = 0;
    for (let i = 0; i < raw.length; i++) {
      hash = ((hash << 5) - hash) + raw.charCodeAt(i);
      hash |= 0;
    }
    return 'QR-' + Math.abs(hash).toString(36).toUpperCase();
  }

  /* Asegura un identificador único (qr_uid) y registro persistente en la BD local para cada boleto */
  function asegurarBoletoQR(datos) {
    const codigo = String(datos.codigo || 'RES-UCB').trim();
    const idObra = Number(datos.id_obra || 1);
    const asiento = String(datos.asiento || 'General').trim();
    const email = String(datos.email || '').trim();
    const usuario = String(datos.usuario || 'Espectador').trim();
    const funcion = String(datos.funcion || '').trim();
    const idUsuario = datos.id_usuario ? Number(datos.id_usuario) : 0;

    const db = leerBoletosQRDb();
    let existente = db.find(b =>
      (datos.qr_uid && b.qr_uid === datos.qr_uid) ||
      (b.codigo_reserva === codigo && Number(b.id_obra) === idObra && String(b.asiento || '') === asiento)
    );

    if (!existente) {
      const seatSlug = asiento.replace(/[^a-zA-Z0-9]/g, '').toUpperCase() || 'GRAL';
      const rand = (global.crypto && typeof global.crypto.randomUUID === 'function')
        ? global.crypto.randomUUID().split('-')[0].toUpperCase()
        : Math.random().toString(36).substring(2, 10).toUpperCase();
      const qrUid = String(datos.qr_uid || `QRB-${codigo}-${seatSlug}-${rand}`);
      const token = generarTokenIntegridad(codigo, idObra, email, asiento, qrUid);

      existente = {
        qr_uid: qrUid,
        codigo_reserva: codigo,
        id_obra: idObra,
        obra_titulo: String(datos.obra || ''),
        id_usuario: idUsuario,
        usuario_nombre: usuario,
        usuario_email: email,
        asiento,
        funcion_texto: funcion,
        token_integridad: token,
        asistencia_verificada: false,
        fecha_verificacion: null,
        creado_en: new Date().toISOString()
      };
      db.push(existente);
      guardarBoletosQRDb(db);

      if (typeof fetch === 'function') {
        const apiBase = resolverApiBaseUrl();

    if (typeof fetch === 'function' && (!global.location || global.location.protocol !== 'file:')) {
      fetch(`${apiBase}/api/qr-public-url`)
        .then(r => (r.ok ? r.json() : null))
        .then(d => {
          if (d && d.publicUrl) publicBaseUrlCache = String(d.publicUrl).trim().replace(/\/+$/, '');
        })
        .catch(() => {});
    }
        fetch(`${apiBase}/api/boletos-qr`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(existente)
        }).catch(() => {});
      }
    }

    return {
      ...datos,
      codigo,
      id_obra: idObra,
      asiento,
      email,
      usuario,
      funcion,
      qr_uid: existente.qr_uid,
      token: existente.token_integridad,
      asistencia_verificada: Boolean(existente.asistencia_verificada)
    };
  }

  /* Resuelve la URL externa (web aparte) o host accesible desde un celular */
  function obtenerHostParaCelular() {
    let saved = '';
    try { saved = (localStorage.getItem(STORAGE_LAN_HOST) || '').trim(); } catch {}
    if (saved) return saved;
    if (publicBaseUrlCache) return publicBaseUrlCache;
    const host = (global.location && global.location.hostname) ? global.location.hostname : '';
    const port = (global.location && global.location.port) ? `:${global.location.port}` : '';
    if (host === 'localhost' || host === '127.0.0.1' || (global.location && global.location.protocol === 'file:')) {
      return `${DEFAULT_LAN_IP}:3000`;
    }
    return `${host}${port}`;
  }

  /* Construye la URL única de verificación para un boleto específico (apuntando a la web aparte) */
  function generarUrlVerificacion(datos) {
    const boleto = asegurarBoletoQR(datos);
    const baseHref = global.location && global.location.href
      ? global.location.href.split('#')[0].split('?')[0]
      : '';
    let baseDir = baseHref.substring(0, baseHref.lastIndexOf('/') + 1);
    const host = (global.location && global.location.hostname) ? global.location.hostname : '';
    const isLocal = host === 'localhost' || host === '127.0.0.1' || (global.location && global.location.protocol === 'file:');
    const rawTarget = obtenerHostParaCelular().replace(/\/+$/, '');

    if (isLocal || /^https?:\/\//i.test(rawTarget)) {
      if (/^https?:\/\//i.test(rawTarget)) {
        baseDir = `${rawTarget}/`;
      } else {
        baseDir = `http://${rawTarget.replace(/^https?:\/\//i, '')}/`;
      }
    }

    const params = new URLSearchParams({
      qr_uid: String(boleto.qr_uid),
      codigo: String(boleto.codigo),
      id_obra: String(boleto.id_obra),
      obra: String(boleto.obra || ''),
      usuario: String(boleto.usuario || 'Espectador'),
      email: String(boleto.email || ''),
      id_usuario: String(boleto.id_usuario || ''),
      asiento: String(boleto.asiento || 'General'),
      funcion: String(boleto.funcion || ''),
      token: String(boleto.token)
    });
    const targetPath = baseDir.endsWith('/src/') ? 'verificar-asistencia.html' : 'src/verificar-asistencia.html';
    return `${baseDir}${targetPath}?${params.toString()}`;
  }

  /* Respaldo offline en Canvas en caso de no contar con conexión para cargar la imagen QR externa */
  function dibujarQrFallbackCanvas(canvas, texto) {
    if (!canvas || !canvas.getContext) return;
    const size = 160;
    const cells = 21;
    const cellSize = Math.floor(size / cells);
    canvas.width = cells * cellSize;
    canvas.height = cells * cellSize;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#0B1020';

    const drawFinder = (ox, oy) => {
      for (let y = 0; y < 7; y++) {
        for (let x = 0; x < 7; x++) {
          const border = x === 0 || y === 0 || x === 6 || y === 6;
          const inner = x >= 2 && x <= 4 && y >= 2 && y <= 4;
          if (border || inner) {
            ctx.fillRect((ox + x) * cellSize, (oy + y) * cellSize, cellSize, cellSize);
          }
        }
      }
    };
    drawFinder(0, 0);
    drawFinder(cells - 7, 0);
    drawFinder(0, cells - 7);

    let seed = 2166136261;
    for (let i = 0; i < texto.length; i++) {
      seed ^= texto.charCodeAt(i);
      seed = Math.imul(seed, 16777619);
    }

    for (let y = 0; y < cells; y++) {
      for (let x = 0; x < cells; x++) {
        const inFinder =
          (x < 8 && y < 8) ||
          (x >= cells - 8 && y < 8) ||
          (x < 8 && y >= cells - 8);
        if (inFinder) continue;
        seed ^= (x * 31 + y * 17);
        seed = Math.imul(seed, 16777619);
        if ((seed >>> 0) % 2 === 0) {
          ctx.fillRect(x * cellSize, y * cellSize, cellSize, cellSize);
        }
      }
    }
  }

  function escaparHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function normalizarListaBoletos(datosOLista) {
    const arr = Array.isArray(datosOLista) ? datosOLista : [datosOLista];
    return arr.filter(Boolean).map(item => asegurarBoletoQR(item));
  }

  /* Abre un código QR único por cada boleto electrónico en una nueva ventana del navegador */
  function abrirQREnNuevaVentana(datosOLista) {
    if (!datosOLista) return;
    const lista = normalizarListaBoletos(datosOLista);
    if (lista.length === 0) return;

    const first = lista[0];
    const items = lista.map((b, idx) => {
      const urlLocal = generarUrlVerificacion(b, false);
      const urlQr = generarUrlVerificacion(b, true);
      const qrImgUrl = `https://api.qrserver.com/v1/create-qr-code/?size=240x240&margin=10&data=${encodeURIComponent(urlQr)}`;
      return { ...b, idx, urlVerificacion: urlLocal, urlQr, qrImgUrl };
    });

    const win = global.open('', '_blank', 'width=580,height=740,resizable=yes,scrollbars=yes');
    if (!win) {
      global.open(items[0].qrImgUrl, '_blank');
      return;
    }

    const cardsHtml = items.map((item) => `
      <div class="card" data-qr-idx="${item.idx}">
        <div class="kicker">Boleto Electrónico Único #${item.idx + 1} · Primer Acto</div>
        <div class="title-row">
          <h1>${escaparHtml(item.obra || 'Función Teatral')}</h1>
          <div class="code">${escaparHtml(item.codigo || 'RES-UCB')}</div>
        </div>
        <div class="uid-pill">ID QR: ${escaparHtml(item.qr_uid)}</div>
        <a href="${item.urlVerificacion}" target="_blank" rel="noopener" class="qr-wrap" id="win-qr-link-${item.idx}" title="Haz clic para abrir la pantalla de verificación" style="text-decoration:none; cursor:pointer;">
          <img id="win-qr-img-${item.idx}" src="${item.qrImgUrl}" alt="Código QR de verificación" width="220" height="220" style="display:block; border-radius:6px;" />
          <canvas id="win-qr-canvas-${item.idx}" style="display:none; border-radius:6px;"></canvas>
        </a>
        <p style="font-size:12px; color:#94A3B8; margin:0 0 12px; line-height:1.4;">
          Escanea este QR único con tu celular o haz clic sobre él para verificar tu asistencia.
        </p>
        <div class="meta" style="margin-bottom:0;">
          <div><strong>Titular:</strong> ${escaparHtml(item.usuario || 'Espectador')}</div>
          <div><strong>Función:</strong> ${escaparHtml(item.funcion || 'Por confirmar')}</div>
          <div><strong>Butaca / Plaza:</strong> ${escaparHtml(item.asiento || 'General')}</div>
        </div>
      </div>
    `).join('');

    const html = `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>QR Boletos ${escaparHtml(first.codigo || '')} · Primer Acto</title>
  <style>
    body { margin:0; font-family:'Segoe UI',system-ui,sans-serif; background:#0B1020; color:#F8FAFC; min-height:100vh; display:flex; flex-direction:column; align-items:center; gap:18px; padding:20px; box-sizing:border-box; }
    .card { width:100%; max-width:460px; background:#131B2E; border:2px solid #F2C230; border-radius:16px; padding:22px; text-align:center; box-shadow:0 20px 60px rgba(0,0,0,0.65); box-sizing:border-box; }
    .kicker { font-size:11px; font-weight:800; letter-spacing:1.2px; text-transform:uppercase; color:#F2C230; margin-bottom:8px; }
    .title-row { display:flex; align-items:center; justify-content:space-between; gap:12px; flex-wrap:wrap; margin-bottom:8px; text-align:left; }
    h1 { font-size:1.2rem; margin:0; color:#F8FAFC; flex:1; min-width:160px; }
    .code { display:inline-block; font-family:'Consolas',monospace; font-size:12px; font-weight:700; color:#00B5D8; background:rgba(0,181,216,0.12); border:1px solid rgba(0,181,216,0.35); padding:4px 10px; border-radius:8px; white-space:nowrap; flex-shrink:0; }
    .uid-pill { display:inline-block; font-family:'Consolas',monospace; font-size:11px; color:#A5F3FC; background:rgba(255,255,255,0.05); border:1px solid rgba(255,255,255,0.12); padding:3px 9px; border-radius:999px; margin-bottom:10px; }
    .qr-wrap { background:#FFFFFF; padding:12px; border-radius:14px; display:inline-flex; align-items:center; justify-content:center; margin:6px auto 12px; box-shadow:0 8px 24px rgba(0,0,0,0.4); }
    .meta { text-align:left; background:rgba(255,255,255,0.04); border:1px solid rgba(255,255,255,0.1); border-radius:10px; padding:10px 14px; font-size:13px; line-height:1.55; color:#CBD5E1; margin-bottom:14px; }
    .meta strong { color:#F8FAFC; }
    .actions { display:flex; gap:10px; flex-wrap:wrap; justify-content:center; }
    .btn { display:inline-flex; align-items:center; justify-content:center; gap:6px; padding:10px 16px; border-radius:8px; font-size:13px; font-weight:700; text-decoration:none; cursor:pointer; border:none; }
    .btn-gold { background:#F2C230; color:#0B1020; flex:1; }
    .btn-outline { background:transparent; color:#F2C230; border:1px solid rgba(242,194,48,0.55); }
    .toolbar { width:100%; max-width:460px; background:#131B2E; border:1px solid rgba(255,255,255,0.12); border-radius:12px; padding:14px; box-sizing:border-box; }
    @media print { body { background:#fff; color:#000; } .actions, .toolbar { display:none; } .card { border:1px solid #000; box-shadow:none; background:#fff; color:#000; page-break-inside:avoid; } .meta { color:#111; border-color:#ccc; } .meta strong { color:#000; } }
  </style>
</head>
<body>
  ${cardsHtml}
  <div class="toolbar">
    <div style="display:flex; gap:8px;">
      <button type="button" class="btn btn-outline" style="flex:1;" onclick="window.print()">🖨️ Imprimir QR(s)</button>
      <button type="button" class="btn btn-outline" style="flex:1;" onclick="window.close()">Cerrar</button>
    </div>
  </div>
</body>
</html>`;

    win.document.open();
    win.document.write(html);
    win.document.close();

    items.forEach((item) => {
      const imgWin = win.document.getElementById(`win-qr-img-${item.idx}`);
      const canvasWin = win.document.getElementById(`win-qr-canvas-${item.idx}`);
      const qrWrapLink = win.document.getElementById(`win-qr-link-${item.idx}`);
      if (imgWin && canvasWin) {
        imgWin.addEventListener('error', () => {
          imgWin.style.display = 'none';
          canvasWin.style.display = 'block';
          dibujarQrFallbackCanvas(canvasWin, (qrWrapLink && qrWrapLink.href) || item.urlVerificacion);
        });
      }
    });
  }

  /* Registra y guarda los boletos QR únicos en el contenedor del modal sin renderizar botón interno duplicado */
  function renderizarQREnContenedor(contenedor, datosOLista) {
    if (!contenedor || !datosOLista) return;
    const lista = normalizarListaBoletos(datosOLista);
    contenedor._listaBoletosQR = lista;
    contenedor._datosQR = lista[0] || null;
    contenedor.innerHTML = '';
  }

  /* Parsea y valida los parámetros del QR sin registrar asistencia todavía */
  function leerYValidarDatosURL(searchString) {
    const params = new URLSearchParams(searchString || (global.location ? global.location.search : ''));
    const qrUid = (params.get('qr_uid') || '').trim();
    const codigo = (params.get('codigo') || '').trim();
    const idObra = parseInt(params.get('id_obra') || '0', 10);
    const obra = (params.get('obra') || '').trim();
    const usuario = (params.get('usuario') || 'Espectador').trim();
    const email = (params.get('email') || '').trim();
    const idUsuarioRaw = params.get('id_usuario');
    const idUsuario = idUsuarioRaw ? parseInt(idUsuarioRaw, 10) : null;
    const asiento = (params.get('asiento') || 'General').trim();
    const funcion = (params.get('funcion') || '').trim();
    const token = (params.get('token') || '').trim();

    if (!codigo || !idObra) {
      return {
        ok: false,
        sinParametros: !codigo && !idObra,
        mensaje: 'El código QR no contiene información válida de un boleto electrónico.'
      };
    }

    const tokenEsperado = generarTokenIntegridad(codigo, idObra, email, asiento, qrUid);
    const tokenLegacy = generarTokenIntegridad(codigo, idObra, email, '', '');
    if (token && token !== tokenEsperado && token !== tokenLegacy) {
      return {
        ok: false,
        mensaje: 'El token de seguridad del boleto QR es inválido o fue alterado.'
      };
    }

    const yaVerificada = esBoletoVerificadoPorQR(codigo, idObra, asiento);
    return {
      ok: true,
      yaVerificada,
      datos: {
        qr_uid: qrUid,
        codigo,
        id_obra: idObra,
        obra: obra || `Obra #${idObra}`,
        usuario,
        email,
        id_usuario: idUsuario,
        asiento,
        funcion,
        token
      }
    };
  }

  /* Valida la contraseña (lugar de la butaca asignada) ingresada en el textField de verificar-asistencia.html */
  function validarCodigoVerificador(datosQR, codigoIngresado) {
    const ingresadoRaw = String(codigoIngresado || '').trim().toUpperCase();
    if (!ingresadoRaw) {
      return { ok: false, mensaje: 'Debes ingresar la butaca asignada como contraseña antes de confirmar.' };
    }

    const asientoRaw = String(datosQR?.asiento || 'General').trim().toUpperCase();
    const norm = (s) => s.replace(/[\s\-_]+/g, '');
    const ingresadoNorm = norm(ingresadoRaw);
    const asientoNorm = norm(asientoRaw);

    // Extrae formato corto ej. "Fila A - Asiento 1" -> "A1"
    const m = asientoRaw.match(/FILA\s*([A-Z])\s*[-–]?\s*ASIENTO\s*(\d+)/i);
    const corto = m ? `${m[1]}${m[2]}`.toUpperCase() : '';

    const coincide =
      ingresadoRaw === asientoRaw ||
      ingresadoNorm === asientoNorm ||
      (corto && ingresadoNorm === corto);

    if (!coincide) {
      return {
        ok: false,
        mensaje: 'Contraseña incorrecta. Ingresa el lugar exacto de la butaca (ej. "Fila A - Asiento 1" o "A1").'
      };
    }
    return { ok: true };
  }

  /* Verifica el código ingresado y registra la asistencia en tiempo real (localStorage + BroadcastChannel + Backend/BD) */
  async function verificarAsistenciaConCodigo(searchString, codigoIngresado) {
    const lectura = leerYValidarDatosURL(searchString);
    if (!lectura.ok) return lectura;

    const validacion = validarCodigoVerificador(lectura.datos, codigoIngresado);
    if (!validacion.ok) return validacion;

    const res = verificarYRegistrarAsistenciaDesdeURL(searchString);
    if (!res.ok) return res;

    if (typeof fetch === 'function' && (!global.location || global.location.protocol !== 'file:')) {
      try {
        const apiBase = resolverApiBaseUrl();

    if (typeof fetch === 'function' && (!global.location || global.location.protocol !== 'file:')) {
      fetch(`${apiBase}/api/qr-public-url`)
        .then(r => (r.ok ? r.json() : null))
        .then(d => {
          if (d && d.publicUrl) publicBaseUrlCache = String(d.publicUrl).trim().replace(/\/+$/, '');
        })
        .catch(() => {});
    }
        const resp = await fetch(`${apiBase}/api/asistencias/qr`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(res.registro)
        });
        if (resp && resp.ok) {
          const dataApi = await resp.json().catch(() => null);
          if (dataApi && dataApi.id_asistencia) {
            res.registro.id_asistencia = dataApi.id_asistencia;
          }
          res.sincronizadoServidor = true;
        }
      } catch {}
    }

    return res;
  }

  /* Verifica el boleto único escaneado desde la URL y registra la asistencia en la base de datos */
  function verificarYRegistrarAsistenciaDesdeURL(searchString) {
    const params = new URLSearchParams(searchString || (global.location ? global.location.search : ''));
    const qrUid = (params.get('qr_uid') || '').trim();
    const codigo = (params.get('codigo') || '').trim();
    const idObra = parseInt(params.get('id_obra') || '0', 10);
    const obra = (params.get('obra') || '').trim();
    const usuario = (params.get('usuario') || 'Espectador').trim();
    const email = (params.get('email') || '').trim();
    const idUsuarioRaw = params.get('id_usuario');
    const idUsuario = idUsuarioRaw ? parseInt(idUsuarioRaw, 10) : null;
    const asiento = (params.get('asiento') || 'General').trim();
    const funcion = (params.get('funcion') || '').trim();
    const token = (params.get('token') || '').trim();

    if (!codigo || !idObra) {
      return {
        ok: false,
        mensaje: 'El código QR no contiene información válida de un boleto electrónico.'
      };
    }

    const tokenEsperado = generarTokenIntegridad(codigo, idObra, email, asiento, qrUid);
    const tokenLegacy = generarTokenIntegridad(codigo, idObra, email, '', '');
    if (token && token !== tokenEsperado && token !== tokenLegacy) {
      return {
        ok: false,
        mensaje: 'El token de seguridad del boleto QR es inválido o fue alterado.'
      };
    }

    let asistencias = [];
    try {
      const rawA = localStorage.getItem(STORAGE_ASISTENCIAS);
      asistencias = rawA ? JSON.parse(rawA) : [];
      if (!Array.isArray(asistencias)) asistencias = [];
    } catch {
      asistencias = [];
    }

    const existente = asistencias.find(a =>
      Number(a.id_obra) === idObra &&
      (
        (qrUid && a.qr_uid && a.qr_uid === qrUid) ||
        (a.codigo_reserva === codigo && String(a.asiento || 'General') === asiento)
      )
    );

    let yaRegistrada = false;
    let registroFinal = existente;

    if (existente) {
      yaRegistrada = true;
    } else {
      const maxId = asistencias.reduce((max, a) => Math.max(max, Number(a.id_asistencia || 0)), 0);
      registroFinal = {
        id_asistencia: maxId + 1,
        qr_uid: qrUid || `QR-${codigo}-${asiento}`,
        id_usuario: idUsuario || 0,
        usuario_nombre: usuario,
        usuario_email: email,
        id_obra: idObra,
        obra_titulo: obra || `Obra #${idObra}`,
        codigo_reserva: codigo,
        asiento,
        fecha_asistencia: new Date().toISOString(),
        metodo_verificacion: 'escaneo_qr_sala',
        verificado_por: 'Verificador QR Primer Acto'
      };
      asistencias.push(registroFinal);
      try {
        localStorage.setItem(STORAGE_ASISTENCIAS, JSON.stringify(asistencias));
      } catch {}
    }

    /* Actualiza el estado del boleto único en teatro_boletos_qr_db */
    try {
      const boletosDb = leerBoletosQRDb();
      let bMod = false;
      boletosDb.forEach(b => {
        if ((qrUid && b.qr_uid === qrUid) || (b.codigo_reserva === codigo && Number(b.id_obra) === idObra && String(b.asiento || 'General') === asiento)) {
          b.asistencia_verificada = true;
          b.fecha_verificacion = registroFinal.fecha_asistencia;
          bMod = true;
        }
      });
      if (bMod) guardarBoletosQRDb(boletosDb);
    } catch {}

    /* Confirma la reserva correspondiente a esta butaca en teatro_reservas_db */
    try {
      const rawR = localStorage.getItem(STORAGE_RESERVAS);
      if (rawR) {
        const reservas = JSON.parse(rawR);
        if (Array.isArray(reservas)) {
          let mod = false;
          reservas.forEach(r => {
            const rAsiento = String(r.butaca || r.asiento || 'General').trim();
            if (r.codigo === codigo && Number(r.id_obra) === idObra && (!asiento || rAsiento === asiento)) {
              r.confirmacion_asistencia = 'confirmada';
              r.estado = 'confirmada';
              r.qr_verificado = true;
              mod = true;
            }
          });
          if (mod) localStorage.setItem(STORAGE_RESERVAS, JSON.stringify(reservas));
        }
      }
    } catch {}

    emitirBroadcastAsistencia({
      tipo: 'asistencia_verificada',
      qr_uid: registroFinal.qr_uid,
      codigo_reserva: registroFinal.codigo_reserva,
      id_obra: registroFinal.id_obra,
      asiento: registroFinal.asiento,
      usuario_nombre: registroFinal.usuario_nombre,
      obra_titulo: registroFinal.obra_titulo,
      fecha_asistencia: registroFinal.fecha_asistencia
    });

    /* Sincronización con API REST si el servidor backend Express está activo */
    if (typeof fetch === 'function') {
      const apiBase = resolverApiBaseUrl();

    if (typeof fetch === 'function' && (!global.location || global.location.protocol !== 'file:')) {
      fetch(`${apiBase}/api/qr-public-url`)
        .then(r => (r.ok ? r.json() : null))
        .then(d => {
          if (d && d.publicUrl) publicBaseUrlCache = String(d.publicUrl).trim().replace(/\/+$/, '');
        })
        .catch(() => {});
    }
      fetch(`${apiBase}/api/asistencias/qr`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(registroFinal)
      }).catch(() => {});
    }

    return {
      ok: true,
      yaRegistrada,
      registro: {
        ...registroFinal,
        funcion
      },
      mensaje: yaRegistrada
        ? 'La asistencia de este boleto único ya se encontraba verificada en la base de datos.'
        : 'Asistencia verificada y registrada exitosamente en la base de datos de Primer Acto.'
    };
  }

  /* Aplica un evento de asistencia recibida en directo (SSE / polling / BroadcastChannel) sobre localStorage */
  function aplicarEventoAsistenciaEnLocal(evt) {
    if (!evt || (!evt.codigo_reserva && !evt.qr_uid)) return false;
    const codigo = String(evt.codigo_reserva || '').trim();
    const idObra = Number(evt.id_obra || 0);
    const asiento = String(evt.asiento || '').trim();
    const qrUid = String(evt.qr_uid || '').trim();
    const esComodin = !asiento || asiento === 'General' || asiento === 'Plaza en Sala';
    let huboCambio = false;

    try {
      const rawR = localStorage.getItem(STORAGE_RESERVAS);
      if (rawR) {
        const reservas = JSON.parse(rawR);
        if (Array.isArray(reservas)) {
          let mod = false;
          reservas.forEach(r => {
            const rAsiento = String(r.butaca || r.asiento || 'General').trim();
            const coincideAsiento = esComodin || rAsiento === asiento || rAsiento === 'General' || rAsiento === 'Plaza en Sala';
            if (r.codigo === codigo && (!idObra || Number(r.id_obra) === idObra) && coincideAsiento) {
              if (!r.qr_verificado || r.confirmacion_asistencia !== 'confirmada') {
                r.confirmacion_asistencia = 'confirmada';
                r.estado = 'confirmada';
                r.qr_verificado = true;
                mod = true;
                huboCambio = true;
              }
            }
          });
          if (mod) localStorage.setItem(STORAGE_RESERVAS, JSON.stringify(reservas));
        }
      }
    } catch {}

    try {
      const boletosDb = leerBoletosQRDb();
      let bMod = false;
      boletosDb.forEach(b => {
        const bAsiento = String(b.asiento || 'General').trim();
        if ((qrUid && b.qr_uid === qrUid) || (b.codigo_reserva === codigo && (esComodin || bAsiento === asiento))) {
          if (!b.asistencia_verificada) {
            b.asistencia_verificada = true;
            b.fecha_verificacion = evt.fecha_asistencia || new Date().toISOString();
            bMod = true;
            huboCambio = true;
          }
        }
      });
      if (bMod) guardarBoletosQRDb(boletosDb);
    } catch {}

    try {
      const rawA = localStorage.getItem(STORAGE_ASISTENCIAS);
      const asistencias = rawA ? JSON.parse(rawA) : [];
      if (Array.isArray(asistencias)) {
        const ya = asistencias.some(a =>
          (qrUid && a.qr_uid === qrUid) || (a.codigo_reserva === codigo && (esComodin || String(a.asiento || 'General') === asiento))
        );
        if (!ya) {
          const maxId = asistencias.reduce((m, a) => Math.max(m, Number(a.id_asistencia || 0)), 0);
          asistencias.push({
            id_asistencia: maxId + 1,
            qr_uid: qrUid || `QR-${codigo}-${asiento || 'General'}`,
            id_obra: idObra || 1,
            obra_titulo: String(evt.obra_titulo || ''),
            codigo_reserva: codigo,
            asiento: asiento || 'General',
            usuario_nombre: String(evt.usuario_nombre || 'Espectador'),
            fecha_asistencia: evt.fecha_asistencia || new Date().toISOString(),
            metodo_verificacion: 'escaneo_qr_sala',
            verificado_por: 'Verificador QR Primer Acto'
          });
          localStorage.setItem(STORAGE_ASISTENCIAS, JSON.stringify(asistencias));
          huboCambio = true;
        }
      }
    } catch {}

    return huboCambio;
  }

  /* Verifica en localStorage si un boleto ya fue validado por QR */
  function esBoletoVerificadoPorQR(codigo, idObra, asiento) {
    const cod = String(codigo || '').trim();
    if (!cod) return false;
    const asNorm = String(asiento || '').trim();
    const esComodin = !asNorm || asNorm === 'General' || asNorm === 'Plaza en Sala';

    try {
      const boletos = leerBoletosQRDb();
      if (boletos.some(b =>
        b.asistencia_verificada === true &&
        b.codigo_reserva === cod &&
        (!idObra || Number(b.id_obra) === Number(idObra)) &&
        (esComodin || String(b.asiento || 'General').trim() === asNorm)
      )) return true;
    } catch {}

    try {
      const rawA = localStorage.getItem(STORAGE_ASISTENCIAS);
      const asistencias = rawA ? JSON.parse(rawA) : [];
      if (Array.isArray(asistencias) && asistencias.some(a =>
        a.codigo_reserva === cod &&
        (!idObra || Number(a.id_obra) === Number(idObra)) &&
        (esComodin || String(a.asiento || 'General').trim() === asNorm || String(a.asiento || '') === 'General' || String(a.asiento || '') === 'Plaza en Sala')
      )) return true;
    } catch {}

    return false;
  }

  const STORAGE_MEMBRESIAS_QR = 'teatro_membresias_qr_db';

  function leerMembresiasQRDb() {
    try {
      const raw = localStorage.getItem(STORAGE_MEMBRESIAS_QR);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function guardarMembresiasQRDb(lista) {
    try { localStorage.setItem(STORAGE_MEMBRESIAS_QR, JSON.stringify(lista)); } catch {}
  }

  function generarTokenMembresia(memUid, idPlan, monto, email) {
    const raw = `${memUid || ''}|${idPlan || 0}|${Number(monto || 0).toFixed(2)}|${(email || '').toLowerCase()}|MEMBRESIA_PRIMER_ACTO_2026`;
    let hash = 0;
    for (let i = 0; i < raw.length; i++) {
      hash = ((hash << 5) - hash) + raw.charCodeAt(i);
      hash |= 0;
    }
    return 'QRM-' + Math.abs(hash).toString(36).toUpperCase();
  }

  function generarUrlVerificacionMembresia(datos) {
    const memUid = String(datos.mem_uid || '');
    const idPlan = Number(datos.id_plan || 1);
    const plan = String(datos.plan || 'Membresía');
    const monto = Number(datos.monto || 0);
    const idUsuario = Number(datos.id_usuario || 0);
    const usuario = String(datos.usuario || 'Espectador');
    const email = String(datos.email || '');
    const token = generarTokenMembresia(memUid, idPlan, monto, email);

    const baseHref = global.location && global.location.href
      ? global.location.href.split('#')[0].split('?')[0]
      : '';
    let baseDir = baseHref.substring(0, baseHref.lastIndexOf('/') + 1);
    const host = (global.location && global.location.hostname) ? global.location.hostname : '';
    const isLocal = host === 'localhost' || host === '127.0.0.1' || (global.location && global.location.protocol === 'file:');
    const rawTarget = obtenerHostParaCelular().replace(/\/+$/, '');

    if (isLocal || /^https?:\/\//i.test(rawTarget)) {
      baseDir = /^https?:\/\//i.test(rawTarget)
        ? `${rawTarget}/`
        : `http://${rawTarget.replace(/^https?:\/\//i, '')}/`;
    }

    const params = new URLSearchParams({
      mem_uid: memUid,
      id_plan: String(idPlan),
      plan,
      monto: monto.toFixed(2),
      id_usuario: String(idUsuario),
      usuario,
      email,
      token
    });
    const targetPath = baseDir.endsWith('/src/') ? 'verificar-membresia.html' : 'src/verificar-membresia.html';
    return `${baseDir}${targetPath}?${params.toString()}`;
  }

  /* Abre un QR único para pagar y activar una membresía en nueva ventana */
  function abrirQRMembresiaEnNuevaVentana(datos) {
    if (!datos) return;
    const rand = (global.crypto && typeof global.crypto.randomUUID === 'function')
      ? global.crypto.randomUUID().split('-')[0].toUpperCase()
      : Math.random().toString(36).substring(2, 10).toUpperCase();
    const orden = {
      mem_uid: String(datos.mem_uid || `MEM-P${datos.id_plan || 1}-${rand}`),
      id_plan: Number(datos.id_plan || 1),
      plan: String(datos.plan || 'Membresía Teatral'),
      monto: Number(datos.monto || 0),
      precio_texto: String(datos.precio_texto || `${datos.monto || 0} BOB`),
      id_usuario: Number(datos.id_usuario || 0),
      usuario: String(datos.usuario || 'Espectador'),
      email: String(datos.email || '')
    };
    const urlVerificacion = generarUrlVerificacionMembresia(orden);
    const qrImgUrl = `https://api.qrserver.com/v1/create-qr-code/?size=240x240&margin=10&data=${encodeURIComponent(urlVerificacion)}`;

    const win = global.open('', '_blank', 'width=540,height=700,resizable=yes,scrollbars=yes');
    if (!win) {
      global.open(qrImgUrl, '_blank');
      return;
    }

    const html = `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>QR Pago ${escaparHtml(orden.plan)} · Primer Acto</title>
  <style>
    body { margin:0; font-family:'Segoe UI',system-ui,sans-serif; background:#0B1020; color:#F8FAFC; min-height:100vh; display:flex; flex-direction:column; align-items:center; gap:16px; padding:20px; box-sizing:border-box; }
    .card { width:100%; max-width:450px; background:#131B2E; border:2px solid #F2C230; border-radius:16px; padding:22px; text-align:center; box-shadow:0 20px 60px rgba(0,0,0,0.65); box-sizing:border-box; }
    .kicker { font-size:11px; font-weight:800; letter-spacing:1.2px; text-transform:uppercase; color:#F2C230; margin-bottom:8px; }
    .title-row { display:flex; align-items:center; justify-content:space-between; gap:10px; flex-wrap:wrap; margin-bottom:8px; text-align:left; }
    h1 { font-size:1.2rem; margin:0; color:#F8FAFC; flex:1; }
    .code { font-family:'Consolas',monospace; font-size:12px; font-weight:700; color:#00B5D8; background:rgba(0,181,216,0.12); border:1px solid rgba(0,181,216,0.35); padding:4px 10px; border-radius:8px; }
    .qr-wrap { background:#FFFFFF; padding:12px; border-radius:14px; display:inline-flex; align-items:center; justify-content:center; margin:8px auto 12px; box-shadow:0 8px 24px rgba(0,0,0,0.4); }
    .meta { text-align:left; background:rgba(255,255,255,0.04); border:1px solid rgba(255,255,255,0.1); border-radius:10px; padding:10px 14px; font-size:13px; line-height:1.6; color:#CBD5E1; }
    .meta strong { color:#F8FAFC; }
    .toolbar { width:100%; max-width:450px; background:#131B2E; border:1px solid rgba(255,255,255,0.12); border-radius:12px; padding:14px; box-sizing:border-box; }
    .btn { display:inline-flex; align-items:center; justify-content:center; padding:9px 14px; border-radius:8px; font-size:12.5px; font-weight:700; cursor:pointer; background:transparent; color:#F2C230; border:1px solid rgba(242,194,48,0.55); }
  </style>
</head>
<body>
  <div class="card">
    <div class="kicker">Pago de Membresía por QR · Primer Acto</div>
    <div class="title-row">
      <h1>${escaparHtml(orden.plan)}</h1>
      <div class="code">${escaparHtml(orden.mem_uid)}</div>
    </div>
    <a href="${urlVerificacion}" target="_blank" rel="noopener" class="qr-wrap" id="win-mem-qr-link" title="Haz clic para abrir la página de activación">
      <img id="win-mem-qr-img" src="${qrImgUrl}" alt="QR pago membresía" width="220" height="220" style="display:block; border-radius:6px;" />
      <canvas id="win-mem-qr-canvas" style="display:none; border-radius:6px;"></canvas>
    </a>
    <p style="font-size:12px; color:#94A3B8; margin:0 0 12px; line-height:1.4;">
      Escanea este QR con tu celular (o haz clic sobre él) e ingresa el monto exacto (<strong>${orden.monto.toFixed(2)} BOB</strong>) para activar tu membresía al instante.
    </p>
    <div class="meta">
      <div><strong>Titular:</strong> ${escaparHtml(orden.usuario)} (${escaparHtml(orden.email)})</div>
      <div><strong>Plan:</strong> ${escaparHtml(orden.plan)}</div>
      <div><strong>Monto a Pagar:</strong> ${escaparHtml(orden.precio_texto)}</div>
    </div>
  </div>
  <div class="toolbar">
    <div style="display:flex; gap:8px;">
      <button type="button" class="btn" style="flex:1;" onclick="window.print()">🖨️ Imprimir</button>
      <button type="button" class="btn" style="flex:1;" onclick="window.close()">Cerrar</button>
    </div>
  </div>
</body>
</html>`;

    win.document.open();
    win.document.write(html);
    win.document.close();

    const imgWin = win.document.getElementById('win-mem-qr-img');
    const canvasWin = win.document.getElementById('win-mem-qr-canvas');
    const linkWin = win.document.getElementById('win-mem-qr-link');
    if (imgWin && canvasWin) {
      imgWin.addEventListener('error', () => {
        imgWin.style.display = 'none';
        canvasWin.style.display = 'block';
        dibujarQrFallbackCanvas(canvasWin, (linkWin && linkWin.href) || urlVerificacion);
      });
    }
  }

  function leerDatosMembresiaURL(searchString) {
    const params = new URLSearchParams(searchString || (global.location ? global.location.search : ''));
    const memUid = (params.get('mem_uid') || '').trim();
    const idPlan = parseInt(params.get('id_plan') || '0', 10);
    const plan = (params.get('plan') || '').trim();
    const monto = parseFloat(params.get('monto') || '0');
    const idUsuario = parseInt(params.get('id_usuario') || '0', 10);
    const usuario = (params.get('usuario') || 'Espectador').trim();
    const email = (params.get('email') || '').trim();
    const token = (params.get('token') || '').trim();

    if (!memUid || !idPlan || !plan || !monto) {
      return { ok: false, mensaje: 'El código QR no contiene datos válidos de membresía.' };
    }
    const esperado = generarTokenMembresia(memUid, idPlan, monto, email);
    if (token && token !== esperado) {
      return { ok: false, mensaje: 'El token de seguridad de la orden QR es inválido o fue alterado.' };
    }
    const ya = leerMembresiasQRDb().some(m => m.mem_uid === memUid);
    return {
      ok: true,
      yaActivada: ya,
      datos: { mem_uid: memUid, id_plan: idPlan, plan, monto, id_usuario: idUsuario, usuario, email }
    };
  }

  async function confirmarPagoMembresiaDesdeURL(searchString, montoIngresado) {
    const lectura = leerDatosMembresiaURL(searchString);
    if (!lectura.ok) return lectura;
    const d = lectura.datos;
    const ingresado = parseFloat(String(montoIngresado || '').replace(',', '.'));
    if (isNaN(ingresado) || Math.abs(ingresado - Number(d.monto)) > 0.01) {
      return {
        ok: false,
        mensaje: `Monto incorrecto. Debes ingresar exactamente ${Number(d.monto).toFixed(2)} BOB para activar ${d.plan}.`
      };
    }

    const registro = {
      tipo: 'membresia_activada',
      mem_uid: d.mem_uid,
      id_plan: d.id_plan,
      plan: d.plan,
      monto: Number(d.monto),
      id_usuario: d.id_usuario,
      usuario: d.usuario,
      email: d.email,
      fecha_activacion: new Date().toISOString()
    };

    const db = leerMembresiasQRDb();
    if (!db.some(m => m.mem_uid === registro.mem_uid)) {
      db.push(registro);
      guardarMembresiasQRDb(db);
    }

    emitirBroadcastAsistencia(registro);

    if (typeof fetch === 'function') {
      const apiBase = resolverApiBaseUrl();
      try {
        await fetch(`${apiBase}/api/membresias/qr`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(registro)
        });
      } catch {}
    }

    return {
      ok: true,
      registro,
      mensaje: `¡Pago confirmado! Tu membresía "${d.plan}" ha sido activada correctamente.`
    };
  }

  /* Escucha en directo confirmaciones QR desde otras pestañas (BroadcastChannel/storage) y desde celulares (SSE + polling) */
  function iniciarEscuchaAsistenciaEnDirecto(onAsistencia, onMembresia) {
    if (typeof onAsistencia !== 'function') return;

    const procesadosMem = new Set();
    const notificarMembresia = (evt) => {
      if (!evt || !evt.mem_uid || procesadosMem.has(evt.mem_uid)) return;
      procesadosMem.add(evt.mem_uid);
      if (typeof onMembresia === 'function') onMembresia(evt);
    };

    try {
      if (typeof BroadcastChannel === 'function') {
        const ch = new BroadcastChannel(CANAL_QR_VIVO);
        ch.onmessage = (msg) => {
          if (msg && msg.data && msg.data.tipo === 'asistencia_verificada') {
            aplicarEventoAsistenciaEnLocal(msg.data);
            onAsistencia(msg.data);
          } else if (msg && msg.data && msg.data.tipo === 'membresia_activada') {
            notificarMembresia(msg.data);
          }
        };
      }
    } catch {}

    global.addEventListener('storage', (ev) => {
      if (ev.key === STORAGE_RESERVAS || ev.key === STORAGE_ASISTENCIAS || ev.key === STORAGE_BOLETOS_QR) {
        onAsistencia(null);
      } else if (ev.key === STORAGE_MEMBRESIAS_QR) {
        const lista = leerMembresiasQRDb();
        const ultima = lista[lista.length - 1];
        if (ultima) notificarMembresia(ultima);
      }
    });

    const apiBase = resolverApiBaseUrl();

    if (typeof fetch === 'function' && (!global.location || global.location.protocol !== 'file:')) {
      fetch(`${apiBase}/api/qr-public-url`)
        .then(r => (r.ok ? r.json() : null))
        .then(d => {
          if (d && d.publicUrl) publicBaseUrlCache = String(d.publicUrl).trim().replace(/\/+$/, '');
        })
        .catch(() => {});
    }

    const sincronizarDesdeServidor = () => {
      if (typeof fetch !== 'function' || (global.location && global.location.protocol === 'file:')) return;
      fetch(`${apiBase}/api/asistencias/qr/estado`)
        .then(r => (r.ok ? r.json() : null))
        .then(data => {
          if (!data || !Array.isArray(data.asistencias)) return;
          let ultimoCambio = null;
          data.asistencias.forEach(a => {
            if (aplicarEventoAsistenciaEnLocal(a)) {
              ultimoCambio = a;
            }
          });
          if (ultimoCambio) onAsistencia(ultimoCambio);
        })
        .catch(() => {});

      if (typeof onMembresia === 'function') {
        fetch(`${apiBase}/api/membresias/qr/estado`)
          .then(r => (r.ok ? r.json() : null))
          .then(data => {
            if (!data || !Array.isArray(data.membresias)) return;
            data.membresias.forEach(m => notificarMembresia(m));
          })
          .catch(() => {});
      }
    };

    const conectarSSE = () => {
      if (typeof EventSource !== 'function' || (global.location && global.location.protocol === 'file:')) return;
      try {
        const es = new EventSource(`${apiBase}/api/asistencias/qr/stream`);
        es.onmessage = (msg) => {
          try {
            const data = JSON.parse(msg.data);
            if (data && data.tipo === 'asistencia_verificada') {
              aplicarEventoAsistenciaEnLocal(data);
              onAsistencia(data);
            } else if (data && data.tipo === 'membresia_activada') {
              notificarMembresia(data);
            }
          } catch {}
        };
        es.onerror = () => {
          es.close();
          setTimeout(conectarSSE, 10000);
        };
      } catch {}
    };

    conectarSSE();
    sincronizarDesdeServidor();
    global.setInterval(sincronizarDesdeServidor, 2500);
  }

  global.TeatroQR = {
    generarTokenIntegridad,
    asegurarBoletoQR,
    generarUrlVerificacion,
    abrirQREnNuevaVentana,
    renderizarQREnContenedor,
    leerYValidarDatosURL,
    validarCodigoVerificador,
    verificarAsistenciaConCodigo,
    verificarYRegistrarAsistenciaDesdeURL,
    esBoletoVerificadoPorQR,
    generarTokenMembresia,
    generarUrlVerificacionMembresia,
    abrirQRMembresiaEnNuevaVentana,
    leerDatosMembresiaURL,
    confirmarPagoMembresiaDesdeURL,
    iniciarEscuchaAsistenciaEnDirecto
  };
})(typeof window !== 'undefined' ? window : globalThis);
