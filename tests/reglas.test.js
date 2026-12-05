// Reglas de reemplazo: PIE del curso no queda "ocupada", no se sugieren docentes en no lectivo, rojo = curso sin clases o PIE del curso.
// Uso: node tests/reglas.test.js <Base_Unificada.xlsx>
const { chromium } = require('playwright'); const assert = require('assert');
(async () => {
  const [base] = process.argv.slice(2), U = 'http://localhost:8765';
  const b = await chromium.launch(), p = await (await b.newContext({ viewport: { width: 1440, height: 1000 } })).newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.clock.setFixedTime(new Date('2026-11-10T07:55:00')); await p.goto(U + '/#config');
  await p.setInputFiles('input[type=file] >> nth=0', base); await p.waitForFunction(() => document.querySelector('#toast').textContent.includes('Base unificada cargada'), null, { timeout: 20000 });
  const r = await p.evaluate(async () => {
    const L = await import('/js/logic.js'), S = await import('/js/store.js');
    const F = '2026-11-10', d = 2, fallas = [];
    let codoc = 0, revisados = 0;
    // 1) PIE en co-docencia con el curso: no aparece ocupada al cubrir ese mismo curso
    for (const x of S.all('bloques').filter(b => b.tipo === 'CODOC' && +b.dia === d)) {
      const u = L.unidadBloque(x); if (!u) continue; codoc++;
      const c = L.conflictosPersona(x.func_id, F, x.ini, x.fin, { unidad: u }).filter(k => !/ausente/i.test(k) && !/Ya cubre/.test(k));
      const otros = S.all('bloques').some(o => o !== x && o.func_id === x.func_id && +o.dia === d && o.ini < x.fin && o.fin > x.ini && !['NOLECT', 'AULAREC'].includes(o.tipo) && !(o.tipo === 'CODOC' && L.unidadBloque(o) === u));
      if (c.length && !otros) fallas.push('PIE ocupada en su curso: ' + x.func_id + ' ' + u + ' ' + c);
    }
    // 2) Candidatos: nadie que solo esté en horas no lectivas y no sea del curso/curso sin clases
    for (const x of S.all('bloques').filter(b => b.tipo === 'CLASE' && +b.dia === d).slice(0, 60)) {
      const u = L.unidadBloque(x); revisados++;
      for (const c of L.candidatos(F, x.ini, x.fin, u)) {
        if (c.grupo === 'DOC' && !c.liberado && !c.pieCurso) fallas.push('rojo sin motivo: ' + c.nombre + ' en ' + u);
        if (c.grupo === 'PIE_CURSO' && c.tipo === 'NOLECT') fallas.push('verde en no lectivo: ' + c.nombre);
      }
    }
    return { codoc, revisados, fallas: fallas.slice(0, 10), n: fallas.length };
  });
  console.log(JSON.stringify(r));
  assert(r.codoc > 0 && r.revisados > 0, 'hay datos para probar');
  assert.equal(r.n, 0, r.fallas.join(' | '));
  assert.equal(errs.length, 0, errs.join('|')); console.log('✓ reglas de candidatos y de ocupación de PIE'); await b.close();
})().catch(e => { console.error('✗', e.message); process.exit(1); });
