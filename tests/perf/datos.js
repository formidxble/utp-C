// Datos SINTÉTICOS con el volumen de la Hoja real a diciembre 2026 (3.708 bloques, 884 ausencias, 780 eventos, 151 funcionarios).
// RESERVAS / AUSENCIAS permiten simular crecimiento (p. ej. AUSENCIAS=1700 node tests/perf/medir.js).
// No contienen datos del colegio: nombres, cursos y horarios se inventan con un generador determinista (misma semilla = mismos datos).
// Uso: const datos = require('./datos')({ fecha: '2026-12-09' })  →  { semanas: [...], eventos: [...], ... }
module.exports = function generar(opt = {}) {
  let s = opt.semilla || 20261208; const rnd = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
  const pick = a => a[Math.floor(rnd() * a.length)], p2 = n => String(n).padStart(2, '0');
  const iso = d => d.getUTCFullYear() + '-' + p2(d.getUTCMonth() + 1) + '-' + p2(d.getUTCDate());
  const pd = x => { const [y, m, d] = x.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)); };
  const add = (x, n) => { const d = pd(x); d.setUTCDate(d.getUTCDate() + n); return iso(d); };
  const dow = x => ((pd(x).getUTCDay() + 6) % 7) + 1;
  // día medido: el próximo día hábil real (así la medición no necesita fijar el reloj de la página, que la distorsiona)
  const FECHA = opt.fecha || (() => { const d = new Date(); let f = d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()); while (dow(f) > 5) f = add(f, 1); return f; })();
  const NOM = ['Paula', 'Javiera', 'Camila', 'Constanza', 'Francisca', 'Valentina', 'Daniela', 'Carolina', 'Andrea', 'Macarena', 'Isabel', 'Romina', 'Luis', 'Pedro', 'Jorge', 'Cristián', 'Felipe', 'Rodrigo', 'Matías', 'Claudio', 'Patricio', 'Sebastián'];
  const APE = ['González', 'Muñoz', 'Rojas', 'Díaz', 'Pérez', 'Soto', 'Contreras', 'Silva', 'Martínez', 'Sepúlveda', 'Morales', 'Rodríguez', 'López', 'Fuentes', 'Hernández', 'Torres', 'Araya', 'Flores', 'Espinoza', 'Valenzuela', 'Castillo', 'Tapia', 'Reyes', 'Gutiérrez', 'Castro', 'Pizarro', 'Álvarez', 'Vásquez', 'Sánchez', 'Fernández'];
  const out = { semanas: [], eventos: [], ausencias: [], funcionarios: [], cursos: [], espacios: [], bloques: [], matriz: [], cumpleanos: [], proyectos: [], tareas: [], reservas: [], suspensiones: [], solicitudes: [] };
  // semanas lectivas (como generarSemanas de logic.js)
  { let d = '2026-03-02', n = 0; while (n < 42) { const rec = d >= '2026-06-22' && d <= '2026-07-03'; if (!rec) n++; out.semanas.push({ id: 'W' + d, inicio: d, fin: add(d, 4), tipo: rec ? 'RECESO' : 'LECTIVA', semestre: d < '2026-06-22' ? '1' : '2', etiqueta: rec ? 'Receso de invierno' : '' }); d = add(d, 7); } }
  // espacios
  for (let i = 1; i <= 60; i++) out.espacios.push({ id: 'S' + i, nombre: (i <= 40 ? 'Sala ' : i <= 48 ? 'Aula de recursos ' : 'Espacio ') + i, edificio: pick(['ED_MATRIZ', 'ED_CICLO_MENOR', 'ED_PIE', 'ED_COMUNES']), tipo: i <= 40 ? 'Sala de clases' : 'Otro', capacidad: '40', encargado: '', reservable: i > 40 ? 'SI' : 'NO', orden: String(i), ubicacion: '' });
  // cursos: 40 (párvulo a IV medio)
  const NIV = [['PK', 'Ed. Parvularia'], ['K', 'Ed. Parvularia'], ...[1, 2, 3, 4].map(n => [n + '° BÁSICO', '1° Ciclo Básico']), ...[5, 6, 7, 8].map(n => [n + '° BÁSICO', '2° Ciclo Básico']), ...['I', 'II', 'III', 'IV'].map(n => [n + '° MEDIO', 'Enseñanza Media'])];
  let orden = 0; for (const [n, ciclo] of NIV) for (const l of ['A', 'B', 'C']) { if (out.cursos.length >= 40) break; out.cursos.push({ id: `${n} ${l}`, orden: String(++orden), ciclo, jornada: 'MANANA', sala_id: 'S' + orden, profesor_jefe: '', equipo_pie: '', profesor_jefe_id: '', equipo_pie_ids: '' }); }
  // funcionarios: 100 docentes, 20 PIE, 6 convivencia, 25 asistentes (151)
  let fid = 0; const nuevo = (estamento, departamento, cargo, extra = {}) => { const id = 'F' + (++fid); const a1 = pick(APE), a2 = pick(APE), n1 = pick(NOM), n2 = pick(NOM);
    out.funcionarios.push({ id, nombre: estamento === 'Docente' ? `${a1} ${a2} ${n1} ${n2}` : `${n1} ${a1} ${a2}`, estamento, departamento, cargo, jefatura: '', horas_contrato: '44', horas_lectivas: '28', horas_no_lectivas: '16', email: `persona${fid}@colegio.test`, cubre_ciclos: '', ...extra }); return id; };
  const docentes = [], pie = [];
  for (let i = 0; i < 100; i++) docentes.push(nuevo('Docente', pick(['Lenguaje', 'Matemática', 'Ciencias', 'Historia', 'Inglés', 'Ed. Física', 'Artes']), 'Docente de aula'));
  for (let i = 0; i < 20; i++) pie.push(nuevo('PIE', 'PIE', 'Educadora diferencial'));
  for (let i = 0; i < 6; i++) nuevo('Convivencia', 'Convivencia', 'Inspector/a', { cubre_ciclos: pick(['Enseñanza Media', '2° Ciclo Básico', '1° Ciclo Básico,2° Ciclo Básico']) });
  for (let i = 0; i < 25; i++) nuevo('Asistente', 'Asistentes', 'Asistente de la educación');
  // bloques: 8 horas diarias por curso (M1..M7 + T1) asignadas a docentes sin choques; PIE en co-docencia y aula de recursos; no lectivas.
  const HOR = [['08:00', '08:45'], ['08:45', '09:30'], ['09:45', '10:30'], ['10:30', '11:15'], ['11:30', '12:15'], ['12:15', '13:00'], ['13:00', '13:45'], ['14:00', '14:45']];
  const ocup = new Set(), libre = (f, d, h) => !ocup.has(f + '|' + d + '|' + h); let bid = 0;
  const bloque = (func_id, dia, h, tipo, curso_id, detalle, sala_id) => { if (func_id) ocup.add(func_id + '|' + dia + '|' + h); out.bloques.push({ id: 'B' + (++bid), func_id, dia: String(dia), ini: HOR[h][0], fin: HOR[h][1], tipo, curso_id, detalle, sala_id }); };
  const MAT = ['Lenguaje', 'Matemática', 'Ciencias', 'Historia', 'Inglés', 'Ed. Física', 'Artes', 'Música', 'Tecnología', 'Orientación'];
  for (const c of out.cursos) for (let d = 1; d <= 5; d++) for (let h = 0; h < 8; h += 2) { // tramos de 2 horas con el mismo docente
    let f; for (let k = 0; k < 40; k++) { const x = pick(docentes); if (libre(x, d, h) && libre(x, d, h + 1)) { f = x; break; } }
    const m = pick(MAT); for (const hh of [h, h + 1]) bloque(f || '', d, hh, 'CLASE', c.id, `${c.id} · ${m}`, c.sala_id);
  }
  for (const f of pie) for (let d = 1; d <= 5; d++) for (let h = 0; h < 7; h++) { if (rnd() < 0.15) continue; const c = pick(out.cursos); if (rnd() < 0.7) bloque(f, d, h, 'CODOC', c.id, `${c.id} · Co-docencia`, c.sala_id); else bloque(f, d, h, 'AULAREC', c.id, 'Aula de recursos', 'S' + (41 + Math.floor(rnd() * 8))); }
  for (const c of out.cursos) { const ids = pie.filter(() => rnd() < 0.08).slice(0, 3); c.equipo_pie_ids = ids.join(','); c.profesor_jefe_id = pick(docentes); }
  for (const f of docentes) for (let d = 1; d <= 5 && out.bloques.length < 3708; d++) for (let h = 0; h < 8; h++) if (libre(f, d, h) && rnd() < 0.9) bloque(f, d, h, 'NOLECT', '', 'Preparación de la enseñanza', '');
  // matriz fija
  for (let i = 1; i <= 80; i++) out.matriz.push({ id: 'M' + i, categoria: pick(['TALLER_ACLE', 'REFORZAMIENTO', 'REUNION_FIJA', 'USO_ESPACIO']), dia: String(1 + (i % 5)), ini: '15:45', fin: '17:15', titulo: 'Actividad fija ' + i, grupo: '', sala_id: 'S' + (41 + (i % 20)), participantes: '', participantes_ids: i % 4 === 0 ? pick(docentes) : '' });
  // días hábiles del año
  const habiles = []; for (let d = '2026-03-02'; d <= '2026-12-18'; d = add(d, 1)) if (dow(d) <= 5) habiles.push(d);
  // eventos: ≈800
  for (let i = 1; i <= 780; i++) { const f = pick(habiles), h = 8 + Math.floor(rnd() * 9); out.eventos.push({ id: 'EV' + i, fecha: f, titulo: pick(['Reunión de apoderados', 'Ensayo SIMCE', 'Salida pedagógica', 'Consejo de profesores', 'Acto cívico', 'Jornada de reflexión', 'Visita de la red']) + ' ' + i, hora: rnd() < 0.6 ? `${p2(h)}:00-${p2(h + 1)}:30` : '', mensual: rnd() < 0.5 ? 'SI' : 'NO', seccion: pick(['ESTUDIANTES', 'FUNCIONARIOS', 'EXTERNAS']), especial: rnd() < 0.1 ? 'SI' : 'NO', detalle: rnd() < 0.2 ? '08:00 | 2° MEDIO A | Ingreso | Gimnasio\n09:00 | 2° MEDIO B | Prueba | Sala 12' : '', jornada: h >= 14 ? 'TARDE' : 'MANANA', area: pick(['UTP', 'PIE', 'Convivencia', 'Direccion']), cursos: '', espacio_id: rnd() < 0.3 ? 'S' + (41 + Math.floor(rnd() * 20)) : '', responsable: rnd() < 0.3 ? pick(docentes) : '', origen: 'SIG-UTP' }); }
  // ausencias: 884 (874 + 10 el día medido) (licencias de varios días y administrativos), con reemplazos asignados en parte
  const TIP = ['LICENCIA', 'ADMINISTRATIVO', 'ADMIN_MEDIO', 'SALIDA_CAMPEONATO', 'CAPACITACION', 'PERMISO'];
  const conCob = (func_id, fecha, hasta, prob) => { const c = {}; for (let f = fecha; f <= hasta; f = add(f, 1)) { const d = dow(f); if (d > 5) continue; for (const b of out.bloques) if (b.func_id === func_id && +b.dia === d && b.tipo === 'CLASE' && rnd() < prob) c[f + '|' + b.id] = pick(pie); } return Object.keys(c).length ? JSON.stringify(c) : ''; };
  for (let i = 1, N = (+process.env.AUSENCIAS || 884) - 10; i <= N; i++) { const f = pick(habiles), tipo = pick(TIP), largo = tipo === 'LICENCIA' ? Math.floor(rnd() * 6) : 0, hasta = add(f, largo), func_id = rnd() < 0.85 ? pick(docentes) : pick(pie);
    out.ausencias.push({ id: 'AU' + i, fecha: f, hasta: largo ? hasta : '', func_id, nombre: out.funcionarios.find(x => x.id === func_id).nombre, tipo, jornada: rnd() < 0.8 ? 'AMBAS' : pick(['MANANA', 'TARDE']), nota: '', cobertura: f < FECHA ? conCob(func_id, f, hasta, 0.7) : '' }); }
  // «Hoy con varias ausencias»: 10 docentes ausentes el día medido, sin cubrir
  const hoyAus = docentes.filter(f => out.bloques.some(b => b.func_id === f && +b.dia === dow(FECHA) && b.tipo === 'CLASE')).slice(0, 10);
  hoyAus.forEach((func_id, i) => out.ausencias.push({ id: 'AUH' + i, fecha: FECHA, hasta: '', func_id, nombre: out.funcionarios.find(x => x.id === func_id).nombre, tipo: pick(TIP), jornada: 'AMBAS', nota: '', cobertura: '' }));
  // reservas (la Hoja real aún no tiene; se puede simular con RESERVAS=n)
  for (let i = 1; i <= (+process.env.RESERVAS || 0); i++) { const h = 8 + Math.floor(rnd() * 8); out.reservas.push({ id: 'R' + i, fecha: pick(habiles), ini: `${p2(h)}:00`, fin: `${p2(h)}:45`, espacio_id: 'S' + (41 + Math.floor(rnd() * 20)), curso_id: pick(out.cursos).id, grupo: '', func_id: pick(docentes), responsable: '', asignatura: pick(MAT), actividad: 'Clase', recursos: '', lugar_original: '', origen: 'SIG-UTP' }); }
  for (let i = 1; i <= 150; i++) out.cumpleanos.push({ id: 'C' + i, nombre: out.funcionarios[i % out.funcionarios.length].nombre, dia: String(1 + (i % 28)), mes: String(1 + (i % 12)), func_id: '' });
  for (let i = 1; i <= 40; i++) out.suspensiones.push({ id: 'SU' + i, fecha: pick(habiles), hasta: '', cursos: pick(out.cursos).id, jornada: 'AMBAS', motivo: 'Salida' });
  for (let i = 1; i <= 12; i++) out.proyectos.push({ id: 'P' + i, area: pick(['Gestión Pedagógica', 'Liderazgo', 'Convivencia', 'Gestión de Recursos']), nombre: 'Proyecto ' + i, responsable: pick(docentes), estado: 'EN_CURSO', doc_url: '', orden: String(i) });
  for (let i = 1; i <= 120; i++) { const a = pick(habiles); out.tareas.push({ id: 'T' + i, proyecto_id: 'P' + (1 + (i % 12)), titulo: 'Tarea ' + i, responsable: pick(docentes), inicio: a, fin: add(a, 14), hito: i % 10 ? 'NO' : 'SI', estado: pick(['PENDIENTE', 'EN_CURSO', 'HECHA']), duracion_min: '', agendada: '', evento_id: '', nota: '' }); }
  out.hoyAusentes = hoyAus; out.docente = docentes[60]; out.fecha = FECHA;
  return out;
};
