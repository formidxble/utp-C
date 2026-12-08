// Verifica que las optimizaciones no cambian resultados: calcula candidatos, tramos, conflictos, usos y conteos para muchos días
// y tramos con los datos sintéticos, y compara con una referencia guardada.
// Uso: node tests/perf/equivalencia.js guardar <ref.json>   ·   node tests/perf/equivalencia.js comparar <ref.json>
// (requiere la app en http://localhost:8775: python3 -m http.server 8775)
const { chromium } = require('playwright'), fs = require('fs'), assert = require('assert');
const datos = require('./datos')({ fecha: '2026-12-09' }); // fecha fija: la referencia no depende del día
const TABLAS = ['semanas', 'eventos', 'ausencias', 'funcionarios', 'cursos', 'espacios', 'bloques', 'matriz', 'cumpleanos', 'proyectos', 'tareas', 'reservas', 'suspensiones', 'solicitudes'];
(async () => {
  const [modo, ref] = process.argv.slice(2), b = await chromium.launch(), p = await b.newPage(), errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.clock.setFixedTime(new Date(datos.fecha + 'T07:55:00')); await p.goto('http://localhost:8775/index.html#config');
  await p.evaluate(d => { localStorage.clear(); for (const t in d) localStorage.setItem('sigutp:t:' + t, JSON.stringify(d[t])); localStorage.setItem('sigutp:mig-nota', '1'); }, Object.fromEntries(TABLAS.map(t => [t, datos[t]])));
  await p.goto('http://localhost:8775/#hoy'); await p.waitForSelector('.aus');
  let out = await p.evaluate(async () => {
    const L = await import('/js/logic.js'), S = await import('/js/store.js'), o = {};
    const fechas = []; for (let f = '2026-03-02'; f <= '2026-12-18'; f = L.addDias(f, 9)) fechas.push(L.proximoHabil(f)); fechas.push('2026-12-09', '2026-12-12');
    const unidades = [...new Set(S.all('bloques').map(L.unidadBloque).filter(Boolean))].slice(0, 25).concat(['', 'E1·Física']);
    const fs = S.all('funcionarios').map(f => f.id).filter((_, i) => i % 7 === 0);
    const corrida = () => { const r = {};
      for (const f of fechas) {
        r['aus ' + f] = L.ausenciasDe(f).map(a => a.id); r['res ' + f] = (x => ({ ...x, aus: x.aus.map(a => a.id), sinAccion: x.sinAccion.map(a => a.id), todas: x.todas.map(a => a.id), eventos: x.eventos.map(e => e.id) }))(L.resumenDia(f));
        r['cnt ' + f] = L.conteoMes(f); r['susp ' + f] = L.suspensionesDe(f).map(x => x.id);
        for (const a of L.ausenciasDe(f)) { r['afe ' + f + a.id] = L.afectados(a, f).map(x => [x.b.id, x.key, x.cod, x.cubre]); r['tr ' + f + a.id] = L.tramos(a, f).map(t => [t.keys, t.cubre, t.parcial, t.codigo, t.nota]); r['cdp ' + a.id] = L.cursosDelPeriodo(a).map(c => [c.clave, c.tramos]); }
        for (const [i, j] of [['08:00', '09:30'], ['09:45', '11:15'], ['11:30', '13:00'], ['14:00', '15:30'], ['08:00', '08:45']]) {
          for (const u of unidades) r[`cand ${f} ${i} ${u}`] = L.candidatos(f, i, j, u).map(c => [c.id, c.grupo, c.tipo, c.liberado, c.pieCurso, c.donde, c.ensena, c.n]);
          r[`usos ${f} ${i}`] = L.usosDe(f, L.tmin(i), L.tmin(j)); const ex = (L.ausenciasDe(f)[0] || {}).id; r[`usosx ${f} ${i}`] = L.usosDe(f, L.tmin(i), L.tmin(j), { excluirAus: ex });
          for (const id of fs) r[`conf ${f} ${i} ${id}`] = L.conflictosPersona(id, f, i, j, { unidad: unidades[3], excluirAus: ex });
        }
      } return r; };
    o.r1 = corrida();
    // tras un cambio (asignar un reemplazo) los resultados deben reflejarlo de inmediato
    const a = L.ausenciasDe('2026-12-09').find(x => L.afectados(x, '2026-12-09').length), k = L.afectados(a, '2026-12-09')[0].key, c = L.cob(a); c[k] = 'F3';
    S.put('ausencias', { ...a, cobertura: JSON.stringify(c) }); o.r2 = corrida();
    const bl = S.all('bloques').find(b => b.tipo === 'NOLECT' && +b.dia === 3); S.put('bloques', { ...bl, tipo: 'CLASE', curso_id: '1° MEDIO A' }); S.del('ausencias', L.ausenciasDe('2026-12-09')[1].id); o.r3 = corrida();
    return o;
  });
  if (modo === 'guardar') { fs.writeFileSync(ref, JSON.stringify(out)); console.log('referencia guardada:', Object.keys(out.r1).length, 'consultas ×3'); }
  else { const r = JSON.parse(fs.readFileSync(ref, 'utf8')); let n = 0; out = JSON.parse(JSON.stringify(out)); // misma forma que la referencia guardada
    for (const c of ['r1', 'r2', 'r3']) for (const k in r[c]) { n++; assert.deepStrictEqual(out[c][k], r[c][k], `${c} · ${k}`); }
    assert.deepStrictEqual(Object.keys(out.r1).sort(), Object.keys(r.r1).sort()); console.log('✓ resultados idénticos en', n, 'consultas'); }
  assert.equal(errs.length, 0, errs.join(' | ')); await b.close();
})().catch(e => { console.error('✗', e.message.slice(0, 2000)); process.exit(1); });
