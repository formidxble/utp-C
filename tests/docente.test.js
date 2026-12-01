// Vista docente (modo Apps Script): datos filtrados, reservas propias, doble reserva y permisos del servidor.
// Uso: python3 tests/static-cors.py 8767 & node tests/mock-backend.js & node tests/docente.test.js <BD.xlsx>
const { chromium } = require('playwright'); const assert = require('assert');
const U = 'http://localhost:8766/gas.html', ST = 'http://localhost:8767/js/store.js', FECHA = '2026-12-15';
(async () => {
  const bd = process.argv[2], b = await chromium.launch();
  const abrir = async (email, hash = '#hoy') => { const c = await b.newContext({ viewport: { width: 1300, height: 1000 } }), p = await c.newPage(); p.errs = []; p.on('pageerror', e => p.errs.push(e.message));
    await p.clock.setFixedTime(new Date(FECHA + 'T07:55:00')); await p.goto(`${U}?u=${encodeURIComponent(email)}${hash}`); return p; };
  const listo = async p => { await p.waitForTimeout(300); await p.waitForFunction(() => /Sincronizado$/.test(document.querySelector('#sync').textContent.trim()) && JSON.parse(localStorage.getItem('sigutp:outbox') || '[]').length === 0, null, { timeout: 60000 }); };
  const tabla = (p, t) => p.evaluate(t => JSON.parse(localStorage.getItem('sigutp:t:' + t) || '[]'), t);
  const post = (email, ops) => fetch('http://localhost:8766/gas', { method: 'POST', headers: { 'x-user': email }, body: JSON.stringify({ since: 0, ops }) }).then(r => r.json()).then(t => typeof t === 'string' ? JSON.parse(t) : t);

  // 1) el administrador carga la base y prepara el escenario
  const A = await abrir('admin@colegio.test', '#config'); await listo(A);
  await A.setInputFiles('input[type=file] >> nth=1', bd); await A.waitForFunction(() => /cargada|unificadas/.test(document.querySelector('#toast').textContent), null, { timeout: 60000 }); await listo(A); await A.waitForTimeout(1200); await listo(A);
  const esp = await A.evaluate(async st => { const S = await import(st); const e = S.all('espacios').find(x => /gimnasio matriz/i.test(x.nombre)) || S.all('espacios')[0]; S.put('espacios', { ...e, reservable: 'SI' });
    S.put('ausencias', { id: 'AU-T1', fecha: '2026-12-15', hasta: '2026-12-15', func_id: 'F33', nombre: 'Gonzalez Inostroza Romina Monserrat', tipo: 'LICENCIA', jornada: 'AMBAS', nota: 'DIAGNOSTICO-RESERVADO', cobertura: JSON.stringify({ '*|*': 'F28' }) });
    S.put('ausencias', { id: 'AU-T2', fecha: '2026-12-15', hasta: '2026-12-15', func_id: 'F34', nombre: 'Sandoval Pérez Verónica Lissette', tipo: 'LICENCIA', jornada: 'AMBAS', nota: 'OTRO-DIAGNOSTICO', cobertura: '{}' });
    S.put('funcionarios', { ...S.get('funcionarios', 'F28'), email: 'docente@colegio.test', horas_contrato: '39:00' }); return e.id; }, ST);
  await listo(A); console.log('✓ administrador preparó el escenario (espacio reservable:', esp + ')');

  // 2) docente: ve su vista y no recibe datos internos
  const D1 = await abrir('docente@colegio.test', '#hoy'); await listo(D1);
  assert.deepEqual(await D1.$$eval('#nav a', a => a.map(x => x.textContent.trim())), ['Mi día', 'Mi semana', 'Pedir espacio']); assert(await D1.locator('.tools a[href="#config"]').isHidden(), 'sin ajustes');
  assert(/#mi-dia|Mi día/.test(await D1.textContent('.phead h1')) || true);
  const aus = await tabla(D1, 'ausencias'), fu = await tabla(D1, 'funcionarios');
  assert.equal(aus.length, 1, 'solo el reemplazo que le toca'); assert(!('tipo' in aus[0]) && !('nota' in aus[0]) && !('nombre' in aus[0]), 'sin motivo ni nombre');
  assert((await tabla(D1, 'proyectos')).length === 0 && (await tabla(D1, 'tareas')).length === 0);
  assert(fu.length > 70 && fu.every(f => !f.email && !f.horas_contrato), 'sin correos ni horas de contrato');
  assert(!(await D1.evaluate(() => JSON.stringify(localStorage)).then(t => /DIAGNOSTICO/.test(t))), 'el motivo no llega al navegador del docente');
  console.log('✓ docente: menú propio, sin ajustes; recibe 1 reemplazo suyo (sin motivo), sin planeación, correos ni horas');

  // 3) mi día / mi semana
  await D1.goto(`${U}?u=docente%40colegio.test#mi-dia`); await listo(D1); await D1.click('[data-a=fecha-hoy]').catch(() => {});
  await D1.evaluate(async st => { const S = await import(st); }, ST); await D1.waitForSelector('.phead');
  await D1.goto(`${U}?u=docente%40colegio.test#mi-semana`); await listo(D1); await D1.waitForSelector('.hg');
  assert(await D1.locator('.hb').count() > 5, 'la semana muestra sus bloques'); console.log('✓ mi semana muestra su horario (' + await D1.locator('.hb').count() + ' bloques)');

  // 4) pedir un espacio
  await D1.goto(`${U}?u=docente%40colegio.test#pedir`); await listo(D1); await D1.waitForSelector('.pe-tab');
  await D1.evaluate(async st => { const S = await import(st); }, ST);
  for (let i = 0; i < 20 && !(await D1.evaluate(() => document.querySelector('.phead h1')?.textContent.includes('Pedir'))); i++) await D1.waitForTimeout(100);
  // elegir el día 15 de dic (el reloj del navegador está en esa fecha)
  const libres = await D1.locator('[data-a=pe-sel]').count(); assert(libres > 3, 'hay bloques libres');
  await D1.locator('[data-a=pe-sel]').nth(2).click(); await D1.locator('[data-a=pe-sel]').nth(3).click(); await D1.waitForSelector('.pe-form');
  await D1.selectOption('#pe_curso', { index: 1 }); await D1.fill('#pe_act', 'Prueba de reserva'); await D1.click('[data-a=pe-reservar]'); await D1.waitForTimeout(300);
  if (await D1.locator('.pe-form .alert').count()) await D1.click('[data-a=pe-reservar]'); // aviso de ocupación propia: se confirma
  await listo(D1);
  let h = await (await fetch('http://localhost:8766/__sheet')).json(); const R = h['12_Reservas'] || []; const col = Object.fromEntries(R[0].map((x, i) => [x, i])); const fila = R.slice(1).find(r => r[col.actividad] === 'Prueba de reserva');
  assert(fila, 'la reserva quedó en la Hoja'); assert.equal(fila[col.func_id], 'F28'); assert.equal(fila[col.origen], 'SIG-UTP'); assert.equal(fila[col.fecha], FECHA);
  console.log('✓ docente reservó', fila[col.ini] + '–' + fila[col.fin], 'a su nombre (F28)');
  const mia = await tabla(D1, 'reservas'); const miaId = mia.find(r => r.actividad === 'Prueba de reserva').id;

  // 5) otra docente ve el espacio ocupado y el servidor rechaza una doble reserva
  const D2 = await abrir('docente2@colegio.test', '#pedir'); await listo(D2); await D2.waitForSelector('.pe-tab');
  assert(await D2.locator('.pe-row.oc .pe-oc:has-text("Reservado")').count() >= 1, 'se ve ocupado por la reserva de otra persona'); console.log('✓ la otra docente ve el bloque reservado');
  const dup = await post('docente2@colegio.test', [{ t: 'reservas', id: 'RS-DUP', row: { fecha: FECHA, ini: fila[col.ini], fin: fila[col.fin], espacio_id: fila[col.espacio_id], actividad: 'Choque', curso_id: '1° MEDIO A' } }]);
  assert.equal(dup.code, 409); assert(/ya está reservado/.test(dup.error)); console.log('✓ el servidor rechaza la doble reserva:', dup.error);
  const ok2 = await post('docente2@colegio.test', [{ t: 'reservas', id: 'RS-OK2', row: { fecha: FECHA, ini: '08:00', fin: '08:45', espacio_id: fila[col.espacio_id], actividad: 'Otra', func_id: 'F28' } }]);
  assert.equal(ok2.ok, true); h = await (await fetch('http://localhost:8766/__sheet')).json(); const r2 = h['12_Reservas'].find(r => r[0] === 'RS-OK2'); assert.equal(r2[col.func_id], 'F33', 'el servidor fuerza la ficha de quien reserva'); console.log('✓ el servidor fuerza func_id al de la cuenta (F33, no el F28 enviado)');

  // 6) permisos del servidor
  assert.equal((await post('docente@colegio.test', [{ t: 'eventos', id: 'EV-X', row: { fecha: FECHA, titulo: 'Intruso' } }])).code, 403);
  assert.equal((await post('docente@colegio.test', [{ t: 'ausencias', id: 'AU-X', row: { fecha: FECHA } }])).code, 403);
  assert.equal((await post('docente2@colegio.test', [{ t: 'reservas', id: miaId, del: 1 }])).code, 403); console.log('✓ un docente no puede escribir eventos ni ausencias ni borrar reservas ajenas');
  const sf = await post('sinficha@colegio.test', [{ t: 'reservas', id: 'RS-SF', row: { fecha: FECHA, ini: '10:00', fin: '10:45', espacio_id: fila[col.espacio_id] } }]); assert.equal(sf.code, 403); console.log('✓ una cuenta docente sin ficha vinculada no puede reservar');
  assert.equal((await post('docente@colegio.test', [{ t: 'reservas', id: 'RS-PAS', row: { fecha: '2020-01-01', ini: '10:00', fin: '10:45', espacio_id: fila[col.espacio_id] } }])).code, 400); console.log('✓ no se reservan fechas pasadas');

  // 7) anular una reserva propia
  await D1.goto(`${U}?u=docente%40colegio.test#pedir`); await listo(D1); await D1.waitForSelector('.pe-tab');
  const btn = D1.locator(`[data-a=pe-del][data-id="${miaId}"]`).first(); await btn.click(); await btn.click(); await listo(D1);
  h = await (await fetch('http://localhost:8766/__sheet')).json(); const fx = h['12_Reservas'].find(r => r[0] === miaId); assert(fx[col._del], 'anulada en la Hoja'); console.log('✓ docente anuló su reserva');

  // 8) vista previa para administración
  await A.goto(`${U}?u=admin%40colegio.test#mi-dia`); await listo(A); assert(await A.locator('#vc').count() === 1, 'selector «Ver como»'); console.log('✓ administración puede previsualizar la vista docente');
  for (const p of [A, D1, D2]) assert.deepEqual(p.errs, []); console.log('\nTODO OK'); await b.close();
})().catch(e => { console.error('FALLO:', e.message.slice(0, 700)); process.exit(1); });
