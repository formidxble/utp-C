// Vista docente: solicitar un día administrativo con material por bloque, y UTP lo aprueba (se registra la ausencia con el material).
// Uso: node tests/permisos.test.js <Base_Unificada.xlsx> [carpeta capturas]
const { chromium } = require('playwright'); const assert = require('assert');
(async () => {
  const [base, out] = process.argv.slice(2), U = 'http://localhost:8765';
  const b = await chromium.launch(), p = await (await b.newContext({ viewport: { width: 1280, height: 900 } })).newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.clock.setFixedTime(new Date('2026-11-10T07:55:00')); await p.goto(U + '/#config');
  await p.setInputFiles('input[type=file] >> nth=0', base); await p.waitForFunction(() => document.querySelector('#toast').textContent.includes('Base unificada cargada'), null, { timeout: 20000 });
  const fid = await p.evaluate(async () => { const S = await import('/js/store.js'); const c = {}; for (const b of S.all('bloques')) if (b.tipo === 'CLASE' && +b.dia === 3) c[b.func_id] = (c[b.func_id] || 0) + 1; return Object.entries(c).filter(([k]) => S.get('funcionarios', k)).sort((a, b) => b[1] - a[1])[0][0]; }); console.log('fid', fid);
  await p.goto(U + '/#permisos'); await p.selectOption('#vc', fid); await p.waitForTimeout(300);
  await p.fill('#sp_f', '2026-11-11'); await p.dispatchEvent('#sp_f', 'change'); await p.waitForTimeout(300);
  const n = await p.locator('.sp-b').count(); assert(n > 0, 'hay bloques para dejar material');
  await p.click('[data-a=sp-enviar]'); await p.waitForTimeout(200);
  assert(/Falta el material/.test(await p.textContent('#toast')), 'no deja enviar sin material');
  const ts = p.locator('.sp-b textarea');
  for (let i = 0; i < n; i++) await ts.nth(i).fill(i === 0 ? 'Guía págs. 34–36 https://drive.google.com/file/d/abc' : 'Actividad ' + (i + 1));
  if (out) await p.screenshot({ path: out + '/permisos.png', fullPage: true });
  await p.click('[data-a=sp-enviar]'); await p.waitForTimeout(300);
  assert(/enviada/.test(await p.textContent('#toast')), 'solicitud enviada');
  assert(await p.locator('text=Pendiente').count() > 0, 'aparece como pendiente');
  // UTP: aparece en Hoy y se aprueba
  await p.goto(U + '/#hoy'); await p.waitForTimeout(300);
  assert(await p.locator('.sol-card .sol-it').count() === 1, 'tarjeta de solicitudes en Hoy');
  await p.click('.sol-it'); await p.waitForTimeout(300);
  if (out) await p.screenshot({ path: out + '/sol-utp.png' });
  assert(await p.locator('.sol-b').count() === n, 'UTP ve el material de cada bloque');
  await p.click('[data-a=sol-aprobar]'); await p.waitForTimeout(300);
  const r = await p.evaluate(async fid => { const S = await import('/js/store.js'), L = await import('/js/logic.js'); const a = S.all('ausencias').find(a => a.func_id === fid && a.fecha === '2026-11-11'); const s = S.all('solicitudes')[0]; return { a, s, tr: a ? L.tramos(a, '2026-11-11').map(t => t.nota) : [] }; }, fid);
  assert(r.a && r.a.tipo === 'ADMINISTRATIVO', 'se registró la ausencia');
  assert.equal(r.s.estado, 'APROBADA'); assert.equal(r.s.aus_id, r.a.id);
  assert(r.tr.length === n && r.tr.every(x => /^Material:/.test(x)), 'cada tramo lleva su material como nota: ' + r.tr);
  await p.evaluate(() => { location.hash = '#hoy'; }); await p.click('[data-a=fecha][data-n="1"]'); await p.waitForTimeout(300);
  assert(await p.locator('.nota-t a[href*="drive.google.com"]').count() > 0, 'el enlace del material se ve en Hoy');
  if (out) await p.screenshot({ path: out + '/hoy-material.png', fullPage: true });
  assert.equal(errs.length, 0, errs.join('|')); console.log('✓ solicitud de administrativo con material y aprobación'); await b.close();
})().catch(e => { console.error('✗', e.message); process.exit(1); });
