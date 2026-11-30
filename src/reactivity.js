/* Programa: src/reactivity.js | Utilidad: Motor ligero de Reactividad Esencial (ref, computed, watch) para sincronizar reservas, butacas y vistas en tiempo real. */
(function (global) {
  'use strict';

  const CANAL_REACTIVO = 'teatro_reactividad_vivo';
  const STORAGE_RESERVAS = 'teatro_reservas_db';
  let activeEffect = null;

  function ref(initialValue) {
    let _value = initialValue;
    const subscribers = new Set();

    return {
      __isRef: true,
      get value() {
        if (activeEffect) subscribers.add(activeEffect);
        return _value;
      },
      set value(newValue) {
        if (Object.is(_value, newValue)) return;
        const oldValue = _value;
        _value = newValue;
        subscribers.forEach((fn) => fn(_value, oldValue));
      },
      _subscribe(fn) {
        subscribers.add(fn);
        return () => subscribers.delete(fn);
      },
    };
  }

  function computed(getter) {
    const out = ref(undefined);
    const runner = () => {
      const prev = activeEffect;
      activeEffect = runner;
      try {
        out.value = getter();
      } finally {
        activeEffect = prev;
      }
    };
    runner();
    return {
      __isRef: true,
      get value() {
        if (activeEffect) out._subscribe(activeEffect);
        return out.value;
      },
      _subscribe(fn) {
        return out._subscribe(fn);
      },
    };
  }

  function watch(source, callback, options = {}) {
    let oldVal;
    let initialized = false;

    const run = () => {
      const prev = activeEffect;
      activeEffect = run;
      let newVal;
      try {
        newVal = typeof source === 'function' ? source() : source.value;
      } finally {
        activeEffect = prev;
      }

      if (!initialized) {
        initialized = true;
        oldVal = newVal;
        if (options.immediate) callback(newVal, undefined);
      } else if (!Object.is(newVal, oldVal)) {
        const prevVal = oldVal;
        oldVal = newVal;
        callback(newVal, prevVal);
      }
    };

    run();
    if (source && typeof source._subscribe === 'function') {
      return source._subscribe(() => run());
    }
    return () => {};
  }

  function leerReservasSeguras() {
    try {
      const raw = global.localStorage.getItem(STORAGE_RESERVAS);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  const reservasRef = ref(leerReservasSeguras());
  const obraActivaIdRef = ref(null);
  const funcionActivaRef = ref('');
  const capacidadSalaRef = ref(60);

  const totalReservasComputed = computed(() => {
    const lista = reservasRef.value;
    return Array.isArray(lista) ? lista.length : 0;
  });

  const butacasOcupadasComputed = computed(() => {
    const lista = reservasRef.value || [];
    const idObra = obraActivaIdRef.value;
    const funcion = String(funcionActivaRef.value || '').trim();
    if (!idObra) return 0;

    return lista.filter((r) => {
      if (Number(r.id_obra) !== Number(idObra)) return false;
      if (funcion && String(r.funcion || '').trim() !== funcion) return false;
      return r.estado === 'confirmada' || r.confirmacion_asistencia === 'confirmada';
    }).length;
  });

  const butacasPendientesComputed = computed(() => {
    const lista = reservasRef.value || [];
    const idObra = obraActivaIdRef.value;
    const funcion = String(funcionActivaRef.value || '').trim();
    if (!idObra) return 0;

    return lista.filter((r) => {
      if (Number(r.id_obra) !== Number(idObra)) return false;
      if (funcion && String(r.funcion || '').trim() !== funcion) return false;
      return r.estado !== 'confirmada' && r.confirmacion_asistencia === 'pendiente';
    }).length;
  });

  const aforoDisponibleComputed = computed(() => {
    const total = Number(capacidadSalaRef.value || 60);
    return Math.max(0, total - butacasOcupadasComputed.value - butacasPendientesComputed.value);
  });

  function emitirCambioReactivo(detalle = {}) {
    try {
      if (typeof BroadcastChannel === 'function') {
        const ch = new BroadcastChannel(CANAL_REACTIVO);
        ch.postMessage({ tipo: 'estado_actualizado', ...detalle, ts: Date.now() });
        ch.close();
      }
    } catch {}
  }

  function sincronizarDesdeStorage(emitirBroadcast = false) {
    const actuales = leerReservasSeguras();
    reservasRef.value = [...actuales];
    if (emitirBroadcast) emitirCambioReactivo({ origen: 'reservas' });
  }

  function sincronizarContextoSala(idObra, funcion, capacidad) {
    if (idObra !== undefined) obraActivaIdRef.value = idObra;
    if (funcion !== undefined) funcionActivaRef.value = String(funcion || '');
    if (capacidad !== undefined && Number(capacidad) > 0) capacidadSalaRef.value = Number(capacidad);
  }

  try {
    if (typeof BroadcastChannel === 'function') {
      const ch = new BroadcastChannel(CANAL_REACTIVO);
      ch.onmessage = (ev) => {
        if (ev && ev.data && ev.data.tipo === 'estado_actualizado') {
          sincronizarDesdeStorage(false);
        }
      };
    }
  } catch {}

  global.addEventListener('storage', (ev) => {
    if (ev.key === STORAGE_RESERVAS) {
      sincronizarDesdeStorage(false);
    }
  });

  global.TeatroReactividad = {
    ref,
    computed,
    watch,
    reservasRef,
    obraActivaIdRef,
    funcionActivaRef,
    capacidadSalaRef,
    totalReservasComputed,
    butacasOcupadasComputed,
    butacasPendientesComputed,
    aforoDisponibleComputed,
    sincronizarDesdeStorage,
    sincronizarContextoSala,
  };
})(window);
