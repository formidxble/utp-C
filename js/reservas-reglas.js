/**
 * SIG-UTP · Reglas de reservas de espacios (archivo COMPARTIDO entre la app y Apps Script).
 *
 * Este mismo archivo se usa en dos lugares, para que las reglas de choque y de límites no tengan dos implementaciones:
 *  · En la app (navegador): js/app.js lo importa; en modo local valida las reservas igual que el servidor.
 *  · En Apps Script: se pega tal cual como un segundo archivo del proyecto, llamado `Reservas.gs`, junto a `Code.gs`.
 * Por eso no usa import/export ni el DOM: solo define `ReglasReservas` en el ámbito global.
 * Manda el servidor: en la nube, la app solo muestra lo que el servidor responde.
 *
 * Datos de entrada (D): { semanas, eventos, matriz, bloques, reservas, espacios, cursos, reglas }, arreglos de filas
 * (objetos con las columnas de la planilla, sin las filas eliminadas).
 * Una reserva es UNA fila con `ini`–`fin` y la lista de módulos consecutivos en `bloques` ("M3,M4").
 */
(function (G) {
  'use strict';
  var BLOQUES = [
    ['M1', '08:00', '08:45'], ['M2', '08:45', '09:30'], ['M3', '09:45', '10:30'], ['M4', '10:30', '11:15'],
    ['M5', '11:30', '12:15'], ['M6', '12:15', '13:00'], ['M7', '13:00', '13:45'], ['M8', '13:45', '14:30'],
    ['T1', '14:00', '14:45'], ['T2', '14:45', '15:30'], ['T3', '15:45', '16:30'], ['T4', '16:30', '17:15'],
    ['T5', '17:30', '18:15'], ['T6', '18:15', '19:00'], ['T7', '19:00', '19:45']
  ].map(function (x) { return { c: x[0], i: x[1], f: x[2], j: x[0].charAt(0), a: tmin(x[1]), b: tmin(x[2]) }; });
  var BLOQUE = {}; BLOQUES.forEach(function (b, n) { b.n = n; BLOQUE[b.c] = b; });
  var DIAS = ['', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];
  var ESTADOS = { ACTIVA: 'Confirmada', ESPERA: 'En espera', ANULACION_PEDIDA: 'Anulación pedida', ANULADA: 'Anulada', RECHAZADA: 'Rechazada' };
  var OCUPAN = { ACTIVA: 1, ESPERA: 1, ANULACION_PEDIDA: 1 }; // ocupan el horario
  var CUENTAN = { ACTIVA: 1, ESPERA: 1 }; // cuentan para el límite semanal
  var RE_SIN_CLASES = /\b(feriado|interferiado|vacaciones|receso|suspension de clases|sin clases)\b/;
  var MAX_DIAS_CONSULTA = 14;

  function tmin(s) { var m = /^(\d{1,2}):(\d{2})/.exec(String(s || '')); return m ? +m[1] * 60 + +m[2] : NaN; }
  function p2(n) { return (n < 10 ? '0' : '') + n; }
  function pd(s) { var p = String(s).split('-'); return new Date(Date.UTC(+p[0], +p[1] - 1, +p[2])); }
  function iso(d) { return d.getUTCFullYear() + '-' + p2(d.getUTCMonth() + 1) + '-' + p2(d.getUTCDate()); }
  function addDias(s, n) { var d = pd(s); d.setUTCDate(d.getUTCDate() + n); return iso(d); }
  function dow(s) { return ((pd(s).getUTCDay() + 6) % 7) + 1; } // 1 = lunes … 7 = domingo
  function lunesDe(s) { return addDias(s, 1 - dow(s)); }
  function esFecha(s) { return /^\d{4}-\d{2}-\d{2}$/.test(String(s || '')) && iso(pd(s)) === s; }
  function norm(s) { return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim(); }
  function lista(s) { return String(s || '').split(',').map(function (x) { return x.trim(); }).filter(Boolean); }
  function estadoDe(r) { return r.estado || 'ACTIVA'; } // las reservas importadas de la app anterior no traen estado
  function porId(arr) { var m = {}; (arr || []).forEach(function (r) { m[r.id] = r; }); return m; }
  function fechaTxt(f) { return DIAS[dow(f)] + ' ' + pd(f).getUTCDate(); }
  function err(code, motivo, error) { return { ok: false, code: code, motivo: motivo, error: error }; }
  function esRecurso(e) { return !!e && /recurso\s*m[oó]vil/i.test(e.tipo || ''); }
  function reservable(e) { return !!e && String(e.reservable || '').toUpperCase() === 'SI'; }
  function encargadosDe(e) { return lista(e && e.encargado_ids); }

  /** Recursos "ID:2,OTRO:1" → [{ id, n }]. */
  function recursos(s) {
    return lista(s).map(function (x) { var p = x.split(':'); return { id: p[0].trim(), n: Math.max(1, parseInt(p[1], 10) || 1) }; });
  }
  function recursosTxt(l) { return l.map(function (x) { return x.id + ':' + x.n; }).join(','); }

  /** Reglas generales (pestaña 14_Reglas_Reservas: id = clave, valor). */
  function reglas(D) {
    var v = {}; (D.reglas || []).forEach(function (r) { v[r.id] = r.valor; });
    var compartido = {}; lista(v.limite_compartido).forEach(function (x) { var p = x.split('>'); if (p[1]) compartido[p[0].trim()] = p[1].trim(); });
    return {
      dias_max: Math.max(0, parseInt(v.dias_max, 10) || 21),
      excepciones: lista(v.excepciones),
      aprobacion_previa: lista(v.aprobacion_previa),
      compartido: compartido // "CARRO-CB>SALA-COMP": las reservas del carro cuentan para el límite de la sala de computación
    };
  }

  /** '' si la fecha tiene clases; si no, el motivo (para mostrarlo tal cual). */
  function motivoSinClases(D, fecha) {
    var d = dow(fecha); if (d > 5) return 'Fin de semana';
    var w = null; (D.semanas || []).forEach(function (s) { if (s.inicio <= fecha && fecha <= (s.fin || addDias(s.inicio, 4))) w = s; });
    if (!w) return 'Fuera del año lectivo';
    if (String(w.tipo || '').toUpperCase() === 'RECESO') return w.etiqueta || 'Receso';
    var ev = (D.eventos || []).filter(function (e) { return e.fecha === fecha && RE_SIN_CLASES.test(norm(e.titulo)); })[0];
    return ev ? 'Sin clases: ' + ev.titulo : '';
  }

  function rangoEvento(e) { // mismo criterio que logic.js#rangoHoras
    var m = /(\d{1,2}:\d{2})\s*[-–a]\s*(\d{1,2}:\d{2})/.exec(e.hora || ''); if (m) return [tmin(m[1]), tmin(m[2])];
    var u = /(\d{1,2}:\d{2})/.exec(e.hora || ''); if (u) return [tmin(u[1]), tmin(u[1]) + 60];
    return e.jornada === 'MANANA' ? [480, 825] : e.jornada === 'TARDE' ? [840, 1140] : [480, 1140];
  }

  /**
   * Todo lo que ocupa un espacio en una fecha, comparado por HORA (no por número de módulo: M8 13:45–14:30 choca con
   * T1 14:00–14:45). Incluye clases de los horarios, actividades fijas, eventos del calendario con ese espacio y reservas.
   */
  function ocupantes(D, espacio_id, fecha, excluir) {
    var d = dow(fecha), out = [], hay = !motivoSinClases(D, fecha);
    if (hay) {
      (D.bloques || []).forEach(function (b) { if (b.sala_id === espacio_id && +b.dia === d && b.tipo === 'CLASE') out.push({ a: tmin(b.ini), b: tmin(b.fin), tipo: 'CLASE', txt: 'Clase' + (b.curso_id ? ' · ' + b.curso_id : '') }); });
      (D.matriz || []).forEach(function (m) { if (m.sala_id === espacio_id && +m.dia === d) out.push({ a: tmin(m.ini), b: tmin(m.fin), tipo: 'FIJO', txt: 'Uso fijo' }); });
    }
    (D.eventos || []).forEach(function (e) { if (e.fecha === fecha && e.espacio_id === espacio_id) { var r = rangoEvento(e); out.push({ a: r[0], b: r[1], tipo: 'EVENTO', txt: 'Actividad del colegio' }); } });
    (D.reservas || []).forEach(function (r) {
      if (r.fecha === fecha && r.espacio_id === espacio_id && OCUPAN[estadoDe(r)] && r.id !== excluir)
        out.push({ a: tmin(r.ini), b: tmin(r.fin), tipo: 'RESERVA', txt: 'Reservado' + (r.curso_id || r.grupo ? ' · ' + (r.curso_id || r.grupo) : ''), r: r });
    });
    return out.filter(function (o) { return o.a < o.b; });
  }

  /** Unidades de un recurso móvil en uso en un módulo (reservas confirmadas; las que están en espera no consumen). */
  function usoRecurso(D, recId, fecha, B, excluir) {
    var n = 0;
    (D.reservas || []).forEach(function (r) {
      var e = estadoDe(r); if (r.fecha !== fecha || r.id === excluir || !(e === 'ACTIVA' || e === 'ANULACION_PEDIDA')) return;
      if (!(tmin(r.ini) < B.b && tmin(r.fin) > B.a)) return;
      recursos(r.recursos).forEach(function (x) { if (x.id === recId) n += x.n; });
    });
    return n;
  }

  function pasado(fecha, B, ahora) { return fecha < ahora.fecha || (fecha === ahora.fecha && B.a <= ahora.min); }

  /**
   * Ocupación de un espacio módulo a módulo entre dos fechas (máx. 14 días, solo lunes a viernes).
   * ctx = { func_id, ahora: { fecha, min } }. Cada módulo: estado libre | ocupado | propia | pasado | cerrado | lleno.
   */
  function disponibilidad(D, espacio_id, desde, hasta, ctx) {
    var esp = porId(D.espacios)[espacio_id];
    if (!esp || !reservable(esp)) return err(404, 'ESPACIO', 'Ese espacio no existe o no se puede reservar.');
    if (!esFecha(desde) || !esFecha(hasta) || hasta < desde) return err(400, 'FECHA', 'Rango de fechas inválido.');
    if (addDias(desde, MAX_DIAS_CONSULTA - 1) < hasta) hasta = addDias(desde, MAX_DIAS_CONSULTA - 1);
    var R = reglas(D), limite = addDias(ctx.ahora.fecha, R.dias_max), rec = esRecurso(esp), cap = Math.max(1, parseInt(esp.capacidad, 10) || 1), dias = [];
    for (var f = desde; f <= hasta; f = addDias(f, 1)) {
      if (dow(f) > 5) continue;
      var motivo = motivoSinClases(D, f) || (f > limite ? 'Se puede reservar hasta ' + R.dias_max + ' días antes' : ''), occ = motivo ? [] : ocupantes(D, espacio_id, f);
      dias.push({
        fecha: f, motivo: motivo, bloques: BLOQUES.map(function (B) {
          var x = { c: B.c, i: B.i, f: B.f, estado: 'libre', txt: '' };
          if (motivo) { x.estado = 'cerrado'; return x; }
          var propias = occ.filter(function (o) { return o.r && o.r.func_id === ctx.func_id && o.a < B.b && o.b > B.a; });
          if (propias.length) { x.estado = 'propia'; x.id = propias[0].r.id; x.txt = 'Tu reserva' + (propias[0].r.curso_id ? ' · ' + propias[0].r.curso_id : ''); return x; }
          if (pasado(f, B, ctx.ahora)) { x.estado = 'pasado'; return x; }
          if (rec) {
            var usados = usoRecurso(D, espacio_id, f, B); x.quedan = Math.max(0, cap - usados);
            if (!x.quedan) { x.estado = 'lleno'; x.txt = 'Sin unidades libres'; }
            return x;
          }
          var o = occ.filter(function (o) { return o.a < B.b && o.b > B.a; })[0];
          if (o) { x.estado = 'ocupado'; x.txt = o.txt; }
          return x;
        })
      });
    }
    return { ok: true, espacio: { id: esp.id, nombre: esp.nombre, tipo: esp.tipo || '', capacidad: esp.capacidad || '', recurso: rec, limite_semanal: esp.limite_semanal || '' }, dias: dias, dias_max: R.dias_max };
  }

  /**
   * Valida una reserva nueva y arma su fila. ctx = { func_id, nombre, ahora: { fecha, min } }.
   * datos = { espacio_id, fecha, bloques: ['M3','M4'], curso_id, asignatura, actividad, recursos: 'CARRO-CB:1', cantidad }.
   * Devuelve { ok: true, fila, aviso } o { ok: false, code, motivo, error } con un mensaje para mostrar tal cual.
   */
  function validar(D, datos, ctx) {
    datos = datos || {};
    var E = porId(D.espacios), esp = E[datos.espacio_id], R = reglas(D), f = String(datos.fecha || '');
    if (!ctx.func_id) return err(403, 'SIN_FICHA', 'Tu cuenta no está asociada a un funcionario de la nómina.');
    // 1. espacio
    if (!esp || !reservable(esp)) return err(404, 'ESPACIO', 'Ese espacio no existe o no se puede reservar.');
    // 2. fecha
    if (!esFecha(f)) return err(400, 'FECHA', 'La fecha no es válida.');
    if (f < ctx.ahora.fecha) return err(409, 'PASADO', 'La fecha ya pasó.');
    var sc = motivoSinClases(D, f); if (sc) return err(409, 'SIN_CLASES', 'No se puede reservar el ' + fechaTxt(f) + ': ' + sc.charAt(0).toLowerCase() + sc.slice(1) + '.');
    if (f > addDias(ctx.ahora.fecha, R.dias_max)) return err(409, 'MUY_LEJOS', 'Solo se puede reservar hasta ' + R.dias_max + ' días hacia adelante.');
    // 3. módulos: existen, sin repetir, consecutivos y de la misma jornada
    var cods = (Array.isArray(datos.bloques) ? datos.bloques : lista(datos.bloques)).map(String), bs = [], vistos = {};
    for (var i = 0; i < cods.length; i++) {
      var B = BLOQUE[cods[i]]; if (!B) return err(400, 'BLOQUE', 'El módulo ' + cods[i] + ' no existe.');
      if (vistos[B.c]) return err(400, 'BLOQUE', 'El módulo ' + B.c + ' está repetido.'); vistos[B.c] = 1; bs.push(B);
    }
    if (!bs.length) return err(400, 'BLOQUE', 'Elige al menos un módulo.');
    if (bs.length > 8) return err(400, 'BLOQUE', 'Demasiados módulos en una sola reserva.');
    bs.sort(function (a, b) { return a.n - b.n; });
    for (var k = 1; k < bs.length; k++) {
      if (bs[k].j !== bs[0].j) return err(400, 'BLOQUE', 'Los módulos deben ser de la misma jornada.');
      if (bs[k].n !== bs[k - 1].n + 1) return err(400, 'BLOQUE', 'Los módulos deben ser consecutivos.');
    }
    if (pasado(f, bs[0], ctx.ahora)) return err(409, 'PASADO', 'El módulo ' + bs[0].c + ' de hoy ya comenzó.');
    var A = bs[0].a, Z = bs[bs.length - 1].b, rec = esRecurso(esp);
    // 5. curso
    var curso = String(datos.curso_id || '').trim();
    if (!curso || !porId(D.cursos)[curso]) return err(400, 'CURSO', 'Elige un curso válido.');
    // 4. choques (un recurso móvil no se ocupa: se cuentan unidades, punto 7)
    if (!rec) {
      var occ = ocupantes(D, esp.id, f);
      for (var q = 0; q < bs.length; q++) {
        var o = occ.filter(function (o) { return o.a < bs[q].b && o.b > bs[q].a; })[0];
        if (o) return err(409, 'OCUPADO', o.tipo === 'RESERVA'
          ? (o.r.func_id === ctx.func_id ? 'Ya tienes reservado el módulo ' + bs[q].c + ' del ' + fechaTxt(f) + '.' : 'El módulo ' + bs[q].c + ' del ' + fechaTxt(f) + ' ya fue reservado por otra persona.')
          : 'El módulo ' + bs[q].c + ' del ' + fechaTxt(f) + ' no está disponible (' + o.txt.charAt(0).toLowerCase() + o.txt.slice(1) + ').');
      }
    }
    // 6. límite semanal (por docente y espacio; un recurso puede contar para el límite de otro espacio)
    if (R.excepciones.indexOf(ctx.func_id) < 0) {
      var clave = R.compartido[esp.id] || esp.id, base = E[clave] || esp, max = parseInt(base.limite_semanal, 10);
      if (max > 0) {
        var l = lunesDe(f), v = addDias(l, 4), n = 0;
        (D.reservas || []).forEach(function (r) { if (r.func_id === ctx.func_id && r.fecha >= l && r.fecha <= v && CUENTAN[estadoDe(r)] && (R.compartido[r.espacio_id] || r.espacio_id) === clave) n++; });
        if (n >= max) return err(409, 'LIMITE', 'Ya tienes ' + n + ' reserva' + (n === 1 ? '' : 's') + ' de ' + base.nombre + ' esta semana (máximo ' + max + ').');
      }
    }
    // 7. recursos: si alguno no alcanza en algún módulo, la reserva completa queda en espera (no se rechaza)
    var pedidos = recursos(datos.recursos).filter(function (x) { return x.id !== esp.id; });
    if (rec) pedidos.unshift({ id: esp.id, n: Math.max(1, parseInt(datos.cantidad, 10) || 1) });
    var falta = '';
    for (var p = 0; p < pedidos.length; p++) {
      var re = E[pedidos[p].id]; if (!re || !esRecurso(re)) return err(400, 'RECURSO', 'El recurso ' + pedidos[p].id + ' no existe.');
      var cap = Math.max(1, parseInt(re.capacidad, 10) || 1);
      if (pedidos[p].n > cap) return err(400, 'RECURSO', 'Solo hay ' + cap + ' de ' + re.nombre + '.');
      for (var y = 0; y < bs.length && !falta; y++) if (usoRecurso(D, re.id, f, bs[y]) + pedidos[p].n > cap) falta = re.nombre;
    }
    // 8. estado inicial
    var espera = R.aprobacion_previa.indexOf(esp.id) >= 0;
    var aviso = falta ? 'No quedan unidades de ' + falta + ' en ese horario: la reserva queda en espera hasta que el encargado la confirme.'
      : espera ? 'Este espacio requiere aprobación del encargado: la reserva queda en espera.' : '';
    return {
      ok: true, aviso: aviso, fila: {
        fecha: f, ini: bs[0].i, fin: bs[bs.length - 1].f, bloques: bs.map(function (b) { return b.c; }).join(','), espacio_id: esp.id, curso_id: curso, grupo: '',
        func_id: ctx.func_id, responsable: ctx.nombre || '', asignatura: String(datos.asignatura || '').slice(0, 120), actividad: String(datos.actividad || '').slice(0, 300),
        recursos: recursosTxt(pedidos), estado: falta || espera ? 'ESPERA' : 'ACTIVA', prestamo: '', nota: '', origen: 'App', lugar_original: ''
      }
    };
  }

  /**
   * Cambio de estado de una reserva existente. quien = { dueno: bool, gestiona: bool }.
   * accion: pedirAnulacion | aprobar | rechazar | anular | marcarPrestamo (valor: PRESTADO | DEVUELTO | '').
   * Devuelve { ok: true, cambios, mensaje } o un error.
   */
  function transicion(r, accion, quien, valor) {
    var e = estadoDe(r);
    if (accion === 'pedirAnulacion') {
      if (!quien.dueno) return err(403, 'PERMISO', 'Solo puedes anular tus propias reservas.');
      if (e === 'ESPERA') return { ok: true, cambios: { estado: 'ANULADA' }, mensaje: 'Reserva anulada.' };
      if (e === 'ACTIVA') return { ok: true, cambios: { estado: 'ANULACION_PEDIDA' }, mensaje: 'Anulación pedida: el encargado la confirmará.' };
      return err(409, 'ESTADO', 'Esta reserva ya está ' + ESTADOS[e].toLowerCase() + '.');
    }
    if (!quien.gestiona) return err(403, 'PERMISO', 'No estás a cargo de este espacio.');
    if (accion === 'aprobar') { if (e !== 'ESPERA') return err(409, 'ESTADO', 'Solo se aprueban reservas en espera.'); return { ok: true, cambios: { estado: 'ACTIVA' }, mensaje: 'Reserva confirmada.' }; }
    if (accion === 'rechazar') {
      if (e === 'ESPERA') return { ok: true, cambios: { estado: 'RECHAZADA' }, mensaje: 'Reserva rechazada.' };
      if (e === 'ANULACION_PEDIDA') return { ok: true, cambios: { estado: 'ACTIVA' }, mensaje: 'Anulación rechazada: la reserva se mantiene.' };
      return err(409, 'ESTADO', 'Solo se rechazan reservas en espera o anulaciones pedidas.');
    }
    if (accion === 'anular') { if (!OCUPAN[e]) return err(409, 'ESTADO', 'Esta reserva ya está ' + ESTADOS[e].toLowerCase() + '.'); return { ok: true, cambios: { estado: 'ANULADA' }, mensaje: 'Reserva anulada.' }; }
    if (accion === 'marcarPrestamo') {
      if (['', 'PRESTADO', 'DEVUELTO'].indexOf(valor) < 0) return err(400, 'PRESTAMO', 'Valor de préstamo inválido.');
      if (e !== 'ACTIVA') return err(409, 'ESTADO', 'Solo se prestan equipos de reservas confirmadas.');
      return { ok: true, cambios: { prestamo: valor }, mensaje: valor === 'PRESTADO' ? 'Marcado como prestado.' : valor === 'DEVUELTO' ? 'Marcado como devuelto.' : 'Préstamo borrado.' };
    }
    return err(400, 'ACCION', 'Acción desconocida.');
  }

  G.ReglasReservas = {
    BLOQUES: BLOQUES, ESTADOS: ESTADOS, OCUPAN: OCUPAN, estadoDe: estadoDe, reglas: reglas, motivoSinClases: motivoSinClases, ocupantes: ocupantes,
    disponibilidad: disponibilidad, validar: validar, transicion: transicion, recursos: recursos, esRecurso: esRecurso, reservable: reservable,
    encargadosDe: encargadosDe, lunesDe: lunesDe, addDias: addDias, dow: dow, tmin: tmin, lista: lista
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
