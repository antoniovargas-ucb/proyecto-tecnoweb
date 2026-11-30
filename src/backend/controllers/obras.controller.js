/* Programa: src/backend/controllers/obras.controller.js | Utilidad: Módulo componente de la plataforma Teatro UCB. */
'use strict';
const db = require('../config/database');
const { ApiError, asyncHandler, aBooleano, escaparLike } = require('../utils/http');

const COLS = `
  o.id_obra, o.id_categoria, o.titulo, o.slug, o.sinopsis, o.duracion_min,
  o.director, o.dramaturgo, o.anio_estreno, o.fecha_estreno,
  o.portada_url, o.portada_url AS poster_url, o.video_url, o.video_backup_url, o.trailer_url,
  o.es_destacada, o.visible, o.precio_base, o.veces_interpretada, o.veces_emitida, o.creado_en,
  c.nombre AS categoria, c.slug AS categoria_slug`;

const FROM = `
  FROM teatro.obras o
  JOIN teatro.categorias c ON c.id_categoria = o.id_categoria`;

exports.getObras = asyncHandler(async (req, res) => {
  const { categoria, titulo, estreno, ppv } = req.query;
  const condiciones = ['o.visible = TRUE'], params = [];
  const p = (v) => { params.push(v); return `$${params.length}`; };

  if (categoria && !['','todas','todos','0'].includes(categoria.trim().toLowerCase())) {
    const v = categoria.trim().toLowerCase();
    const ex = /^\d+$/.test(v)
      ? await db.query('SELECT 1 FROM teatro.categorias WHERE id_categoria = $1', [Number(v)])
      : await db.query('SELECT 1 FROM teatro.categorias WHERE LOWER(slug) = $1', [v]);
    if (ex.rowCount === 0) throw new ApiError(404, `La categoría '${categoria}' no existe`);
    condiciones.push(/^\d+$/.test(v) ? `o.id_categoria = ${p(Number(v))}` : `LOWER(c.slug) = ${p(v)}`);
  }
  if (titulo?.trim()) {
    condiciones.push(`o.titulo ILIKE ${p(`%${escaparLike(titulo.trim())}%`)} ESCAPE '\\'`);
  }
  if (estreno !== undefined) {
    const v = aBooleano(estreno);
    if (v === undefined) throw new ApiError(400, `'estreno' debe ser true o false`);
    condiciones.push(v ? `o.fecha_estreno IS NOT NULL` : `o.fecha_estreno IS NULL`);
  }
  if (ppv !== undefined) {
    const v = aBooleano(ppv);
    if (v === undefined) throw new ApiError(400, `'ppv' debe ser true o false`);
    condiciones.push(v ? `o.precio_base > 0` : `o.precio_base = 0`);
  }
  const where = condiciones.length ? `WHERE ${condiciones.join(' AND ')}` : '';
  const { rows } = await db.query(`SELECT ${COLS} ${FROM} ${where} ORDER BY o.id_obra ASC`, params);
  res.json(rows);
});

exports.getDestacadas = asyncHandler(async (req, res) => {
  const { rows } = await db.query(`SELECT ${COLS} ${FROM} WHERE o.visible = TRUE AND o.es_destacada = TRUE ORDER BY o.id_obra ASC`);
  res.json(rows);
});

exports.getObraPorId = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const num = /^\d+$/.test(id);
  const { rows } = await db.query(
    `SELECT ${COLS} ${FROM} WHERE ${num ? 'o.id_obra' : 'o.slug'} = $1`,
    [num ? Number(id) : id.toLowerCase()],
  );
  if (!rows.length) throw new ApiError(404, `La obra '${id}' no existe`);
  const elenco = await db.query(
    `SELECT id_elenco, nombre_actor AS actor, personaje, orden, foto_actor
       FROM teatro.elenco WHERE id_obra = $1 ORDER BY orden ASC, id_elenco ASC`,
    [rows[0].id_obra],
  );
  res.json({ ...rows[0], elenco: elenco.rows });
});
