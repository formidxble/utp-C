// Equipo PIE derivado del horario y PIE de electivos (3°/4° medio). Uso: node tests/pie.test.js <Base_Unificada.xlsx>
const { chromium } = require('playwright'); const assert = require('assert');
(async () => {
  const [base] = process.argv.slice(2), U = 'http://localhost:8765';
  const b = await chromium.launch(), p = await (await b.newContext({ viewport: { width: 1440, height: 1000 } })).newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.clock.setFixedTime(new Date('2026-11-10T07:55:00')); await p.goto(U + '/#config');
  await p.setInputFiles('input[type=file] >> nth=0', base); await p.waitForFunction(() => document.querySelector('#toast').textContent.includes('Base unificada cargada'), null, { timeout: 20000 });
  const r = await p.evaluate(async () => {
    const L = await import('/js/logic.js'), S = await import('/js/store.js'), nom = id => (S.get('funcionarios', id) || {}).nombre || id;
    const eq = id => L.equipoCurso(S.get('cursos', id)).map(nom);
    const c = L.candidatos('2026-11-10', '09:45', '10:30', '3° MEDIO A'); // martes: electivo 1
    return { eq1A: eq('1° BÁSICO A'), eq4B: eq('4° MEDIO B'), pieCurso: c.filter(x => x.grupo === 'PIE_CURSO').map(x => nom(x.id)), c1: L.candidatos('2026-11-10', '08:00', '08:45', '1° BÁSICO A').filter(x => x.grupo === 'PIE_CURSO').map(x => nom(x.id)) };
  });
  console.log(JSON.stringify(r));
  assert(r.eq1A.some(n => /Valenzuela/.test(n)), 'Carolina Valenzuela en el equipo de 1° Básico A');
  assert(r.eq4B.some(n => /Espinoza/.test(n)), 'quien acompaña electivos aparece en el equipo del curso');
  assert(r.pieCurso.some(n => /Espinoza/.test(n)) && r.pieCurso.some(n => /Tiznado/.test(n)), 'PIE de electivo (anotado en otro curso del nivel) aparece como PIE en el curso: ' + r.pieCurso);
  assert(r.c1.length > 0, '1° ciclo conserva su PIE en el curso');
  assert.equal(errs.length, 0, errs.join('|')); console.log('✓ equipo PIE derivado y PIE de electivos'); await b.close();
})().catch(e => { console.error('✗', e.message); process.exit(1); });
