/* Programa: src/backend/server.js | Utilidad: Servidor Express API REST para Teatro UCB. */
'use strict';

require('./config/database');
const path     = require('path');
const express  = require('express');
const cors     = require('cors');
const db       = require('./config/database');
const logger   = require('./middleware/logger');
const { requiereAuth } = require('./middleware/auth.middleware');
const { ApiError }     = require('./utils/http');

const obrasCtrl      = require('./controllers/obras.controller');
const categoriasCtrl = require('./controllers/categorias.controller');
const favoritosCtrl  = require('./controllers/favoritos.controller');
const authCtrl       = require('./controllers/auth.controller');

const PORT    = process.env.PORT || 3000;
const VERSION = '3.0.0';

const ORIGENES_POR_DEFECTO = [
  'http://localhost:4200',
  'http://127.0.0.1:4200',
  'http://localhost:5500',
  'http://127.0.0.1:5500',
];
const origenesPermitidos = () =>
  process.env.CORS_ORIGINS
    ? process.env.CORS_ORIGINS.split(',').map(o => o.trim()).filter(Boolean)
    : ORIGENES_POR_DEFECTO;

const app = express();
app.disable('x-powered-by');

app.use(logger);
app.use(cors({
  origin: (origin, cb) => {
    if (!origin || origenesPermitidos().includes(origin)) return cb(null, true);
    if (/^https?:\/\/(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+)(:\d+)?$/i.test(origin)) {
      return cb(null, true);
    }
    return cb(null, false);
  },
  methods:        ['GET','POST','PUT','PATCH','DELETE','OPTIONS'],
  allowedHeaders: ['Content-Type','Authorization','Accept'],
  maxAge:         600,
}));
app.use(express.json({ limit: '100kb' }));

app.get('/api', (req, res) => {
  res.json({
    plataforma: 'Teatro UCB — API REST',
    version:    VERSION,
    stack:      'Node.js · Express · PostgreSQL (pg.Pool)',
    autenticacion: 'Authorization: Bearer <token>',
    endpoints: [
      'GET    /api/health',
      'GET    /api/categorias',
      'GET    /api/obras?categoria=&titulo=&estreno=&ppv=',
      'GET    /api/obras/destacadas',
      'GET    /api/obras/:id_o_slug',
      'POST   /api/auth/registro',
      'POST   /api/auth/login',
      'GET    /api/auth/me            [auth]',
      'GET    /api/favoritos          [auth]',
      'POST   /api/favoritos          [auth]',
      'DELETE /api/favoritos/:id_obra [auth]',
    ],
  });
});

app.get('/api/health', async (req, res) => {
  try {
    const { base } = await db.verificarConexion();
    res.json({ status: 'ok', baseDeDatos: base, timestamp: new Date().toISOString() });
  } catch {
    res.status(503).json({ status: 'degradado', baseDeDatos: 'sin conexión', timestamp: new Date().toISOString() });
  }
});

app.get('/api/categorias',         categoriasCtrl.getCategorias);
app.get('/api/obras/destacadas',   obrasCtrl.getDestacadas);
app.get('/api/obras',              obrasCtrl.getObras);
app.get('/api/obras/:id',          obrasCtrl.getObraPorId);

app.post('/api/auth/registro',     authCtrl.registro);
app.post('/api/auth/login',        authCtrl.login);
app.get ('/api/auth/me', requiereAuth, authCtrl.me);

app.get   ('/api/favoritos',           requiereAuth, favoritosCtrl.getFavoritos);
app.post  ('/api/favoritos',           requiereAuth, favoritosCtrl.agregarFavorito);
app.delete('/api/favoritos/:id_obra',  requiereAuth, favoritosCtrl.eliminarFavorito);

/* Hub en tiempo real (SSE) + respaldo en memoria para verificación QR en directo */
const sseAsistenciaClientes = new Set();
const asistenciasQrMemoria = [];
const membresiasQrMemoria = [];

function emitirAsistenciaEnDirecto(payload) {
  const data = `data: ${JSON.stringify(payload)}\n\n`;
  sseAsistenciaClientes.forEach((clientRes) => {
    try { clientRes.write(data); } catch {}
  });
}

app.get('/api/asistencias/qr/stream', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();
  res.write(`data: ${JSON.stringify({ tipo: 'conectado' })}\n\n`);
  sseAsistenciaClientes.add(res);
  req.on('close', () => sseAsistenciaClientes.delete(res));
});

app.get('/api/asistencias/qr/estado', async (req, res) => {
  const codigo = String(req.query.codigo || '').trim();
  const qrUid = String(req.query.qr_uid || '').trim();
  try {
    const q = qrUid
      ? await db.query('SELECT qr_uid, codigo_reserva, id_obra, asiento, fecha_asistencia FROM asistencias WHERE qr_uid = $1 LIMIT 1', [qrUid])
      : (codigo
        ? await db.query('SELECT qr_uid, codigo_reserva, id_obra, asiento, fecha_asistencia FROM asistencias WHERE codigo_reserva = $1', [codigo])
        : await db.query('SELECT qr_uid, codigo_reserva, id_obra, asiento, fecha_asistencia FROM asistencias ORDER BY fecha_asistencia DESC LIMIT 200'));
    return res.json({ ok: true, asistencias: q.rows });
  } catch {
    const filtradas = asistenciasQrMemoria.filter(a =>
      (!qrUid && !codigo) || (qrUid && a.qr_uid === qrUid) || (codigo && a.codigo_reserva === codigo)
    );
    return res.json({ ok: true, asistencias: filtradas });
  }
});

/* Registro de boletos QR únicos por entrada/butaca */
app.post('/api/boletos-qr', async (req, res, next) => {
  try {
    const boletos = Array.isArray(req.body?.boletos) ? req.body.boletos : [req.body];
    const insertados = [];
    for (const b of boletos) {
      if (!b || !b.qr_uid || !b.codigo_reserva || !b.id_obra || !b.token_integridad) continue;
      try {
        const r = await db.query(
          `INSERT INTO boletos_qr (qr_uid, codigo_reserva, id_obra, id_usuario, usuario_nombre, usuario_email, asiento, funcion_texto, token_integridad)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
           ON CONFLICT (qr_uid) DO NOTHING
           RETURNING id_boleto_qr, qr_uid`,
          [
            String(b.qr_uid),
            String(b.codigo_reserva),
            Number(b.id_obra),
            b.id_usuario ? Number(b.id_usuario) : null,
            String(b.usuario_nombre || 'Espectador'),
            String(b.usuario_email || ''),
            String(b.asiento || 'General'),
            String(b.funcion_texto || ''),
            String(b.token_integridad)
          ]
        );
        if (r.rows[0]) insertados.push(r.rows[0]);
      } catch {
        insertados.push({ qr_uid: String(b.qr_uid), memoria: true });
      }
    }
    return res.status(201).json({ ok: true, insertados });
  } catch (err) {
    next(err);
  }
});

/* Ruta de verificación de asistencia por código QR único de cada boleto */
app.post('/api/asistencias/qr', async (req, res, next) => {
  try {
    const { id_usuario, id_obra, codigo_reserva, asiento, qr_uid, usuario_nombre, obra_titulo } = req.body || {};
    if (!id_obra || !codigo_reserva) {
      return res.status(400).json({ error: 'id_obra y codigo_reserva son obligatorios' });
    }
    const asientoNorm = String(asiento || 'General');
    const qrUidNorm = String(qr_uid || '');
    const codigoNorm = String(codigo_reserva);
    const idObraNum = Number(id_obra);
    const eventoVivo = {
      tipo: 'asistencia_verificada',
      qr_uid: qrUidNorm,
      codigo_reserva: codigoNorm,
      id_obra: idObraNum,
      asiento: asientoNorm,
      usuario_nombre: String(usuario_nombre || 'Espectador'),
      obra_titulo: String(obra_titulo || ''),
      fecha_asistencia: new Date().toISOString()
    };

    try {
      const qExistente = qrUidNorm
        ? await db.query(
            'SELECT id_asistencia, fecha_asistencia FROM asistencias WHERE id_obra = $1 AND (qr_uid = $2 OR (codigo_reserva = $3 AND asiento = $4)) LIMIT 1',
            [idObraNum, qrUidNorm, codigoNorm, asientoNorm]
          )
        : await db.query(
            'SELECT id_asistencia, fecha_asistencia FROM asistencias WHERE id_obra = $1 AND codigo_reserva = $2 AND asiento = $3 LIMIT 1',
            [idObraNum, codigoNorm, asientoNorm]
          );
      if (qExistente.rows.length > 0) {
        emitirAsistenciaEnDirecto(eventoVivo);
        return res.json({ ok: true, yaRegistrada: true, id_asistencia: qExistente.rows[0].id_asistencia });
      }
      const insertRes = await db.query(
        `INSERT INTO asistencias (id_usuario, id_obra, codigo_reserva, qr_uid, asiento, metodo_verificacion, verificado_por)
         VALUES ($1, $2, $3, $4, $5, 'escaneo_qr_sala', 'Verificador QR Primer Acto')
         RETURNING id_asistencia, fecha_asistencia`,
        [Number(id_usuario) || 1, idObraNum, codigoNorm, qrUidNorm, asientoNorm]
      );
      if (qrUidNorm) {
        await db.query(
          'UPDATE boletos_qr SET asistencia_verificada = TRUE, fecha_verificacion = CURRENT_TIMESTAMP WHERE qr_uid = $1',
          [qrUidNorm]
        ).catch(() => {});
      }
      emitirAsistenciaEnDirecto(eventoVivo);
      return res.status(201).json({ ok: true, yaRegistrada: false, registro: insertRes.rows[0] });
    } catch {
      const yaMem = asistenciasQrMemoria.find(a =>
        a.id_obra === idObraNum && ((qrUidNorm && a.qr_uid === qrUidNorm) || (a.codigo_reserva === codigoNorm && a.asiento === asientoNorm))
      );
      if (!yaMem) asistenciasQrMemoria.push({ id_asistencia: asistenciasQrMemoria.length + 1, ...eventoVivo });
      emitirAsistenciaEnDirecto(eventoVivo);
      return res.status(yaMem ? 200 : 201).json({ ok: true, yaRegistrada: Boolean(yaMem), registro: eventoVivo, memoria: true });
    }
  } catch (err) {
    next(err);
  }
});

const WEB_ROOT = path.resolve(__dirname, '../..');
app.use(express.static(WEB_ROOT));

/* Activación de membresía mediante QR (con verificación de monto) */
app.get('/api/membresias/qr/estado', (req, res) => {
  const email = String(req.query.email || '').trim().toLowerCase();
  const idUsuario = req.query.id_usuario ? Number(req.query.id_usuario) : null;
  const filtradas = membresiasQrMemoria.filter(m =>
    (!email && !idUsuario) ||
    (idUsuario && Number(m.id_usuario) === idUsuario) ||
    (email && String(m.email || '').toLowerCase() === email)
  );
  return res.json({ ok: true, membresias: filtradas });
});

app.post('/api/membresias/qr', (req, res) => {
  const { mem_uid, id_plan, plan, monto, id_usuario, usuario, email } = req.body || {};
  if (!mem_uid || !id_plan || !plan || !monto) {
    return res.status(400).json({ error: 'mem_uid, id_plan, plan y monto son obligatorios' });
  }
  const evento = {
    tipo: 'membresia_activada',
    mem_uid: String(mem_uid),
    id_plan: Number(id_plan),
    plan: String(plan),
    monto: Number(monto),
    id_usuario: Number(id_usuario) || 0,
    usuario: String(usuario || 'Espectador'),
    email: String(email || ''),
    fecha_activacion: new Date().toISOString()
  };
  const ya = membresiasQrMemoria.find(m => m.mem_uid === evento.mem_uid);
  if (!ya) membresiasQrMemoria.push(evento);
  emitirAsistenciaEnDirecto(evento);
  return res.status(ya ? 200 : 201).json({ ok: true, yaActivada: Boolean(ya), registro: evento });
});

/* Servicio estático de la página de verificación QR para acceso desde web externa/túnel */
const SRC_ROOT = path.resolve(__dirname, '..');
let publicTunnelUrl = process.env.QR_PUBLIC_URL || '';

app.use('/src', express.static(SRC_ROOT));
app.get('/verificar-asistencia.html', (req, res) => {
  res.sendFile(path.join(SRC_ROOT, 'verificar-asistencia.html'));
});
app.get('/qr.js', (req, res) => {
  res.sendFile(path.join(SRC_ROOT, 'qr.js'));
});
app.use('/assets', express.static(path.join(SRC_ROOT, 'assets')));

app.get('/api/qr-public-url', (req, res) => {
  res.json({ ok: true, publicUrl: publicTunnelUrl });
});
app.post('/api/qr-public-url', (req, res) => {
  const url = String((req.body && req.body.publicUrl) || '').trim().replace(/\/+$/, '');
  if (url) publicTunnelUrl = url;
  res.json({ ok: true, publicUrl: publicTunnelUrl });
});

app.use((req, res) => {
  res.status(404).json({ error: `Ruta no encontrada: ${req.method} ${req.originalUrl}`, status: 404 });
});

const esErrorConexion = (err) =>
  ['ECONNREFUSED','ENOTFOUND','ETIMEDOUT','ECONNRESET'].includes(err.code) ||
  /^(08|57P|53)/.test(String(err.code)) ||
  /timeout exceeded|Connection terminated/i.test(err.message || '');

app.use((err, req, res, next) => {
  if (err instanceof ApiError) {
    const cuerpo = { error: err.message, status: err.status };
    if (err.detalles) cuerpo.detalles = err.detalles;
    return res.status(err.status).json(cuerpo);
  }
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'JSON inválido', status: 400 });
  if (err.type === 'entity.too.large')    return res.status(413).json({ error: 'Cuerpo demasiado grande', status: 413 });
  if (esErrorConexion(err)) {
    console.error('[503] BD no disponible:', err.message);
    return res.status(503).json({ error: 'Base de datos no disponible. Intenta nuevamente.', status: 503 });
  }
  console.error('[500]', err);
  res.status(500).json({ error: 'Error interno del servidor', status: 500 });
});

if (require.main === module) {
  if (!process.env.JWT_SECRET) {
    console.warn('⚠  JWT_SECRET no definido: usando clave de desarrollo. Defínelo en backend/.env');
  }
  const servidor = app.listen(PORT, '0.0.0.0', async () => {
    console.log('═══════════════════════════════════════════════');
    console.log(` Teatro UCB API v${VERSION} → http://localhost:${PORT}/api`);
    console.log(` CORS: ${origenesPermitidos().join(', ')}`);
    try {
      const { base } = await db.verificarConexion();
      console.log(` ✅ PostgreSQL conectado (base: ${base})`);
    } catch (err) {
      console.error(` ✗ PostgreSQL NO responde: ${err.message}`);
      console.error('   Revisa backend/.env y ejecuta: npm run seed');
    }
    console.log('═══════════════════════════════════════════════');
  });
  const apagar = () => { servidor.close(() => db.cerrar().finally(() => process.exit(0))); };
  process.on('SIGINT',  apagar);
  process.on('SIGTERM', apagar);
}

module.exports = app;
