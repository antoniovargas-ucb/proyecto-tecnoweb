/* Programa: src/react-widgets.js | Utilidad: Motor inteligente de TalkIA conectado en vivo a la base de datos y navegación de Primer Acto. */
(function (global) {
  'use strict';

  function norm(str) {
    return String(str || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim();
  }

  function irA(pantalla, extraFn) {
    if (typeof global.navegarAPantalla === 'function') {
      global.navegarAPantalla(pantalla);
    }
    if (typeof extraFn === 'function') extraFn();
  }

  function obtenerObras() {
    if (typeof global.obtenerObrasDb === 'function') return global.obtenerObrasDb() || [];
    return Array.isArray(global.OBRAS) ? global.OBRAS : [];
  }

  function obtenerReservas() {
    return typeof global.obtenerTablaReservas === 'function' ? (global.obtenerTablaReservas() || []) : [];
  }

  function obtenerFunciones() {
    return Array.isArray(global.FUNCIONES_CALENDARIO) ? global.FUNCIONES_CALENDARIO : [];
  }

  function obtenerResenas() {
    return typeof global.obtenerTablaResenas === 'function' ? (global.obtenerTablaResenas() || []) : [];
  }

  function obtenerUsuarios() {
    return typeof global.obtenerTablaUsuarios === 'function' ? (global.obtenerTablaUsuarios() || []) : [];
  }

  function calcularAforoObra(idObra) {
    const reservas = obtenerReservas().filter(r => Number(r.id_obra) === Number(idObra) && r.estado !== 'cancelada');
    const ocupadas = new Set(reservas.map(r => r.butaca).filter(Boolean)).size;
    const total = 48;
    const asistencias = reservas.filter(r => Boolean(r.asistio)).length;
    return { ocupadas, disponibles: Math.max(0, total - ocupadas), total, asistencias };
  }

  function buscarObraEnConsulta(qNorm, obras) {
    const tokens = qNorm.split(/\s+/).filter(w => w.length >= 4);
    let mejor = null;
    let mejorScore = 0;

    for (const o of obras) {
      const tit = norm(o.titulo);
      const dir = norm(o.director);
      const dram = norm(o.dramaturgo);
      if (tit && qNorm.includes(tit)) return o;

      let score = 0;
      for (const t of tokens) {
        if (tit.includes(t)) score += 3;
        if (dir.includes(t) || dram.includes(t)) score += 2;
      }
      if (score > mejorScore) {
        mejorScore = score;
        mejor = o;
      }
    }
    return mejorScore >= 3 ? mejor : null;
  }

  function responderDetalleObra(obra) {
    const aforo = calcularAforoObra(obra.id_obra);
    const fn = obtenerFunciones().find(f => Number(f.id_obra) === Number(obra.id_obra));
    const resenas = obtenerResenas().filter(r => Number(r.id_obra) === Number(obra.id_obra));
    const promedio = resenas.length
      ? (resenas.reduce((acc, r) => acc + Number(r.calificacion || 5), 0) / resenas.length).toFixed(1)
      : (obra.calificacion || '4.8');

    const lineas = [
      `**${obra.titulo}** (${obra.categoriaNombre || obra.categoria || 'Teatro'})`,
      `• Dirección: **${obra.director || 'Elenco UCB'}**`,
      `• Duración: ${obra.duracion_min || 90} min · Valoración: ★ ${promedio}/5 (${resenas.length} reseñas)`,
      `• Aforo en vivo: **${aforo.disponibles} disponibles** de ${aforo.total} butacas (${aforo.ocupadas} ocupadas)`
    ];
    if (fn) {
      lineas.push(`• Próxima función: ${fn.fecha_texto || fn.fecha} · ${fn.horario_texto || fn.hora}`);
    }

    return {
      text: lineas.join('\n'),
      actions: [
        {
          label: '🪑 Ver / Reservar Butaca',
          primary: true,
          onClick: () => {
            irA('catalogo', () => {
              if (typeof global.seleccionarObraParaAccion === 'function') {
                global.seleccionarObraParaAccion(obra.id_obra);
              }
            });
          }
        },
        {
          label: '📅 Ver en Calendario',
          onClick: () => irA('calendario')
        }
      ],
      suggestions: [
        { label: '🎭 Otras obras', prompt: '¿Qué otras obras están en cartelera?' },
        { label: '🎟️ Mis boletos', prompt: '¿Cuáles son mis boletos y reservas?' },
        { label: '⭐ Mejor valoradas', prompt: '¿Cuál es la obra mejor valorada?' }
      ]
    };
  }

  function construirRespuestaTalkIA(consulta) {
    const q = norm(consulta);
    const usr = global.usuarioActual;
    const saludoNombre = usr && usr.nombre ? usr.nombre.split('—')[0].trim() : '';
    const obras = obtenerObras();
    const reservas = obtenerReservas();
    const funciones = obtenerFunciones();

    // 1. Coincidencia directa con una obra o director específico
    const obraMatch = buscarObraEnConsulta(q, obras);
    if (obraMatch) {
      return responderDetalleObra(obraMatch);
    }

    // 2. Saludos
    if (/\b(hola|buenos|buenas|saludos|que tal|hey)\b/.test(q)) {
      return {
        text: `¡Hola${saludoNombre ? ' **' + saludoNombre + '**' : ''}! Soy TalkIA. Actualmente hay **${obras.length} obras** registradas, **${funciones.length} funciones** en calendario y **${reservas.length} reservas** activas en la base de datos. ¿Qué deseas consultar?`,
        suggestions: [
          { label: '🎭 Cartelera', prompt: '¿Qué obras están en cartelera?' },
          { label: '🎟️ Mis boletos', prompt: '¿Cuáles son mis boletos y reservas?' },
          { label: '📅 Próximas funciones', prompt: '¿Cuáles son los próximos horarios?' },
          { label: '📊 Resumen en vivo', prompt: 'Dame las estadísticas de la plataforma' }
        ]
      };
    }

    // 3. Mis boletos / reservas personales
    if (q.includes('mis boleto') || q.includes('mi boleto') || q.includes('mis reserva') || q.includes('mi reserva') || q.includes('compre') || q.includes('tengo entrada')) {
      if (!usr) {
        return {
          text: 'Aún no has iniciado sesión. Ingresa con tu cuenta para que pueda consultar tus boletos, códigos QR y asistencias registradas en la base de datos.',
          actions: [
            {
              label: '🔐 Iniciar Sesión',
              primary: true,
              onClick: () => { if (typeof global.abrirModalLogin === 'function') global.abrirModalLogin(); }
            }
          ],
          suggestions: [
            { label: '🎭 Ver Cartelera', prompt: '¿Qué obras están en cartelera?' },
            { label: '💳 Ver Membresías', prompt: '¿Cuáles son los precios de membresía?' }
          ]
        };
      }
      const em = norm(usr.email);
      const idU = Number(usr.id_usuario);
      const mios = reservas.filter(r =>
        (idU && (Number(r.id_usuario) === idU || Number(r.id_usuario_asistente) === idU)) ||
        (em && (norm(r.usuario_email) === em || norm(r.asistente_email) === em))
      );
      if (mios.length === 0) {
        return {
          text: `**${saludoNombre}**, todavía no tienes boletos registrados a tu nombre. Puedes reservar una butaca desde el Catálogo o el Calendario.`,
          actions: [
            { label: '🎭 Explorar Catálogo', primary: true, onClick: () => irA('catalogo') },
            { label: '📅 Ver Calendario', onClick: () => irA('calendario') }
          ]
        };
      }
      const resumen = mios.slice(0, 4).map(r => {
        const estado = r.asistio ? '✓ Asistió' : 'Pendiente QR';
        return `• **${r.obra || 'Obra'}** · Butaca **${r.butaca}** (${estado})`;
      }).join('\n');
      return {
        text: `Tienes **${mios.length} boleto(s)** registrados:\n${resumen}${mios.length > 4 ? `\n...y ${mios.length - 4} más.` : ''}`,
        actions: [
          { label: '🎟️ Abrir Mis Boletos', primary: true, onClick: () => irA('boletos') },
          { label: '📅 Ver en Calendario', onClick: () => irA('calendario') }
        ],
        suggestions: [
          { label: '📱 ¿Cómo validar QR?', prompt: '¿Cómo verifico mi entrada QR?' },
          { label: '🎭 Reservar otra obra', prompt: '¿Qué obras están en cartelera?' }
        ]
      };
    }

    // 4. Filtro por género teatral
    const generos = [
      { key: 'drama', label: 'Drama' },
      { key: 'comedia', label: 'Comedia' },
      { key: 'musical', label: 'Musical' },
      { key: 'stand-up', alt: 'stand up', label: 'Stand-Up' },
      { key: 'clasico', label: 'Clásico' }
    ];
    const genHit = generos.find(g => q.includes(g.key) || (g.alt && q.includes(g.alt)));
    if (genHit) {
      const filtradas = obras.filter(o => norm(o.categoria || o.categoriaNombre).includes(genHit.key));
      const lista = filtradas.slice(0, 4).map(o => {
        const af = calcularAforoObra(o.id_obra);
        return `• **${o.titulo}** · Dir. ${o.director || 'UCB'} (${af.disponibles} libres)`;
      }).join('\n');
      return {
        text: filtradas.length
          ? `Obras de **${genHit.label}** (${filtradas.length} disponibles):\n${lista}`
          : `No encontré obras activas en el género ${genHit.label}.`,
        actions: [
          {
            label: `🎭 Filtrar ${genHit.label} en Catálogo`,
            primary: true,
            onClick: () => irA('catalogo', () => {
              if (typeof global.filtrarPorCategoria === 'function') global.filtrarPorCategoria(genHit.key);
            })
          }
        ],
        suggestions: [
          { label: '📅 Ver Horarios', prompt: '¿Cuáles son los próximos horarios?' },
          { label: '⭐ Mejor valoradas', prompt: '¿Cuál es la obra mejor valorada?' }
        ]
      };
    }

    // 5. Recomendación / mejor valorada
    if (q.includes('recomend') || q.includes('mejor') || q.includes('valorad') || q.includes('top') || q.includes('ranking')) {
      const resenas = obtenerResenas();
      const conPuntaje = obras.map(o => {
        const rs = resenas.filter(r => Number(r.id_obra) === Number(o.id_obra));
        const prom = rs.length ? rs.reduce((a, b) => a + Number(b.calificacion || 5), 0) / rs.length : Number(o.calificacion || 4.7);
        return { obra: o, prom, total: rs.length };
      }).sort((a, b) => b.prom - a.prom);

      const top = conPuntaje.slice(0, 3).map((item, idx) =>
        `${idx + 1}. **${item.obra.titulo}** · ★ ${item.prom.toFixed(1)}/5 (${item.obra.categoriaNombre || item.obra.categoria})`
      ).join('\n');

      return {
        text: `Top obras mejor valoradas por la comunidad:\n${top}`,
        actions: conPuntaje[0] ? [
          {
            label: `🪑 Ver "${conPuntaje[0].obra.titulo}"`,
            primary: true,
            onClick: () => irA('catalogo', () => {
              if (typeof global.seleccionarObraParaAccion === 'function') global.seleccionarObraParaAccion(conPuntaje[0].obra.id_obra);
            })
          },
          { label: '🎭 Todo el Catálogo', onClick: () => irA('catalogo') }
        ] : []
      };
    }

    // 6. Estadísticas / Aforo en vivo de la BD
    if (q.includes('estadistica') || q.includes('resumen') || q.includes('aforo') || q.includes('cuantas') || q.includes('base de datos')) {
      const usuarios = obtenerUsuarios();
      const asistencias = reservas.filter(r => Boolean(r.asistio)).length;
      return {
        text: `Estado en vivo de la base de datos de **Primer Acto**:\n• Obras registradas: **${obras.length}**\n• Funciones programadas: **${funciones.length}**\n• Reservas de butacas: **${reservas.length}** (**${asistencias}** asistencias QR confirmadas)\n• Usuarios registrados: **${usuarios.length}**`,
        actions: [
          { label: '🎭 Ir al Catálogo', primary: true, onClick: () => irA('catalogo') },
          { label: '📅 Ir al Calendario', onClick: () => irA('calendario') }
        ]
      };
    }

    // 7. Horarios / Calendario
    if (q.includes('horario') || q.includes('funcion') || q.includes('calendario') || q.includes('cuando') || q.includes('fecha')) {
      const prox = funciones.slice(0, 4).map(f => `• **${f.titulo}**: ${f.fecha_texto || f.fecha} · ${f.horario_texto || f.hora}`).join('\n');
      return {
        text: prox
          ? `Próximas funciones programadas (${funciones.length} en total):\n${prox}`
          : 'Consulta las fechas y horarios disponibles en la pestaña Calendario.',
        actions: [
          { label: '📅 Abrir Calendario', primary: true, onClick: () => irA('calendario') }
        ],
        suggestions: [
          { label: '🎟️ Mis boletos', prompt: '¿Cuáles son mis boletos y reservas?' },
          { label: '🎭 Cartelera completa', prompt: '¿Qué obras están en cartelera?' }
        ]
      };
    }

    // 8. Cartelera general
    if (q.includes('cartelera') || q.includes('obra') || q.includes('catalogo')) {
      const top = obras.slice(0, 4).map(o => {
        const af = calcularAforoObra(o.id_obra);
        return `• **${o.titulo}** (${o.categoriaNombre || o.categoria}) · ${af.disponibles} butacas libres`;
      }).join('\n');
      return {
        text: top
          ? `Tenemos **${obras.length} obras** en cartelera. Destacadas:\n${top}`
          : 'Puedes explorar todas las obras disponibles en la pestaña Catálogo.',
        actions: [
          { label: '🎭 Ver Catálogo Completo', primary: true, onClick: () => irA('catalogo') }
        ],
        suggestions: [
          { label: '😄 Comedias', prompt: 'Muéstrame obras de comedia' },
          { label: '🎭 Dramas', prompt: 'Muéstrame obras de drama' },
          { label: '⭐ Mejor valoradas', prompt: '¿Cuál es la obra mejor valorada?' }
        ]
      };
    }

    // 9. Membresías y precios
    if (q.includes('membres') || q.includes('precio') || q.includes('plan') || q.includes('pago') || q.includes('costo')) {
      const esUcb = usr && norm(usr.email).endsWith('@ucb.edu.bo');
      return {
        text: `Planes vigentes en Primer Acto:\n• **Platea Estudiantil**: 129 BOB / mes (exclusivo @ucb.edu.bo)\n• **Plan Anual**: 549 BOB / año\n• **Pase Función PPV**: 69 BOB / 24 hrs${esUcb ? '\n\nTu correo **@ucb.edu.bo** califica para **Platea Estudiantil** y **50% de descuento** en butacas.' : ''}`,
        actions: [
          { label: '💳 Ver Membresías', primary: true, onClick: () => irA('membresias') }
        ],
        suggestions: [
          { label: '🪑 ¿Cómo reservo?', prompt: '¿Cómo funciona la reserva de butacas?' },
          { label: '📱 Ayuda QR', prompt: '¿Cómo verifico mi entrada QR?' }
        ]
      };
    }

    // 10. Verificación QR
    if (q.includes('qr') || q.includes('verificar') || q.includes('asist')) {
      return {
        text: 'Cada boleto en **Mis boletos** genera un QR único. Al escanearlo en puerta, ingresas el lugar de tu butaca (ej. `Fila A - Asiento 1`) para marcar tu asistencia como **✓ Asistió** en tiempo real.',
        actions: [
          { label: '🎟️ Ir a Mis Boletos', primary: true, onClick: () => irA('boletos') }
        ]
      };
    }

    // 11. Reservas y butacas
    if (q.includes('reserva') || q.includes('butaca') || q.includes('asiento') || q.includes('invit')) {
      return {
        text: 'Cada usuario puede adquirir **1 butaca propia** por obra e invitar hasta **2 usuarios más** (máximo 3 plazas). Los boletos llegan directo a la cuenta de cada invitado registrado; los estudiantes UCB tienen **50% de descuento**.',
        actions: [
          { label: '🪑 Elegir Obra y Butaca', primary: true, onClick: () => irA('catalogo') }
        ]
      };
    }

    // Fallback inteligente
    return {
      text: `Soy TalkIA${saludoNombre ? ', ' + saludoNombre : ''}. No encontré esa consulta exacta, pero puedo buscar cualquier **obra por título o género**, revisar tu **aforo en vivo**, mostrar **tus boletos** o abrir **calendario y membresías**.`,
      actions: [
        { label: '🎭 Catálogo', primary: true, onClick: () => irA('catalogo') },
        { label: '📅 Calendario', onClick: () => irA('calendario') }
      ],
      suggestions: [
        { label: '🎭 Cartelera', prompt: '¿Qué obras están en cartelera?' },
        { label: '⭐ Recomendación', prompt: '¿Cuál es la obra mejor valorada?' },
        { label: '📊 Estadísticas BD', prompt: 'Dame las estadísticas de la plataforma' }
      ]
    };
  }

  function conectarTalkIA() {
    if (global.TeatroChatBox && typeof global.TeatroChatBox.setHandler === 'function') {
      global.TeatroChatBox.setHandler(async (prompt) => construirRespuestaTalkIA(prompt));
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', conectarTalkIA);
  } else {
    conectarTalkIA();
  }
})(window);
