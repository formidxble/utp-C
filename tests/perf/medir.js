// Medición de velocidad de SIG-UTP con datos sintéticos de volumen real (tests/perf/datos.js), en computador y en teléfono.
// Uso: node tests/perf/medir.js [salida.json]       (levanta sus propios servidores en :8775 y :8776; requiere Playwright)
// Mide: carga inicial, «Hoy» con 10 ausencias, asignar un reemplazo, Semana, Calendario, Horarios, vista docente
// y la sincronización con la Hoja (simulador de Apps Script: tiempo, bytes y celdas leídas/escritas por petición).
const { chromium, devices } = require('playwright'), { spawn } = require('child_process'), fs = require('fs'), path = require('path'), os = require('os');
const ROOT = path.join(__dirname, '..', '..'), ST = 'http://localhost:8775', MK = 'http://localhost:8776', CID = 'test-client.apps.googleusercontent.com';
const datos = require('./datos')(), FECHA = datos.fecha, REP = +process.env.REP || 5;
const TABLAS = ['semanas', 'eventos', 'ausencias', 'funcionarios', 'cursos', 'espacios', 'bloques', 'matriz', 'cumpleanos', 'proyectos', 'tareas', 'reservas', 'suspensiones', 'solicitudes'];
const med = a => { const s = a.slice().sort((x, y) => x - y); return Math.round(s[Math.floor(s.length / 2)]); };
const jwt = email => ['x', Buffer.from(JSON.stringify({ aud: CID, iss: 'https://accounts.google.com', email, email_verified: 'true', exp: Math.floor(Date.now() / 1000) + 3600 })).toString('base64url'), 'ok'].join('.');
const PERFILES = { computador: { viewport: { width: 1440, height: 1000 }, cpu: 1 }, telefono: { ...devices['Pixel 7'], cpu: 4 } }; // teléfono: Pixel 7 con CPU 4× más lenta (gama media)

// Instrumentación dentro de la página: escrituras a localStorage (tiempo y bytes), redibujos de #view y tareas largas.
const INSTR = () => {
  const m = window.__m = { ls: { n: 0, ms: 0, kb: 0 }, renders: 0, primer: 0, largas: 0 };
  const set = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { const t = performance.now(); try { return set.call(this, k, v); } finally { m.ls.n++; m.ls.ms += performance.now() - t; m.ls.kb += String(v).length / 1024; } };
  new MutationObserver(() => { const v = document.getElementById('view'); if (v && !v.__obs) { v.__obs = 1; new MutationObserver(r => { if (r.some(x => x.target === v)) { m.renders++; if (!m.primer && v.querySelector('.phead')) m.primer = performance.now(); } }).observe(v, { childList: true }); } }).observe(document, { childList: true, subtree: true });
  try { new PerformanceObserver(l => { for (const e of l.getEntries()) m.largas += e.duration; }).observe({ type: 'longtask', buffered: true }); } catch { }
};
const SEMBRAR = ([d, yo]) => { if (localStorage.getItem('sigutp:t:bloques')) return; for (const t in d) localStorage.setItem('sigutp:t:' + t, JSON.stringify(d[t])); localStorage.setItem('sigutp:mig-nota', '1'); if (yo) localStorage.setItem('sigutp:yo', JSON.stringify(yo)); };
// Navega dentro de la app y mide cuánto tarda en dibujarse la vista (hashchange → render síncrono).
const vista = (p, h, listo) => p.evaluate(async ([h, listo]) => { const v = document.getElementById('view'); if (location.hash === h) { location.hash = '#config'; await new Promise(r => setTimeout(r, 30)); }
  const n0 = window.__m.renders, t0 = performance.now(); location.hash = h; for (let i = 0; i < 400 && !(window.__m.renders > n0 && v.querySelector(listo)); i++) await new Promise(r => setTimeout(r, 0)); return performance.now() - t0; }, [h, listo]);
const clic = (p, sel) => p.evaluate(async sel => { const el = document.querySelector(sel); const t0 = performance.now(); el.click(); await new Promise(r => requestAnimationFrame(() => setTimeout(r, 0))); return performance.now() - t0; }, sel);

async function contexto(b, perfil, extra = {}) {
  const { cpu, ...opc } = PERFILES[perfil], ctx = await b.newContext({ ...opc, ...extra }), p = await ctx.newPage(), errs = [];
  p.on('pageerror', e => errs.push(e.message)); p.errs = errs;
  if (cpu > 1) { const s = await ctx.newCDPSession(p); await s.send('Emulation.setCPUThrottlingRate', { rate: cpu }); }
  await p.addInitScript(INSTR); // sin p.clock: el reloj falso de Playwright agrega ~0,6 s a la carga y distorsiona las mediciones
  return p;
}

async function local(b, perfil) {
  const r = {}, tab = Object.fromEntries(TABLAS.map(t => [t, datos[t]]));
  // 1) carga inicial (caché vacía cada vez) hasta ver «Hoy» con las ausencias
  const cargas = [], kb = [];
  for (let i = 0; i < 3; i++) {
    const p = await contexto(b, perfil); let bytes = 0; p.on('response', async x => { try { bytes += (await x.body()).length; } catch { } });
    await p.goto(ST + '/index.html#config'); await p.evaluate(SEMBRAR, [tab, '']); // datos ya guardados en el dispositivo (uso normal)
    await p.evaluate(() => sessionStorage.clear()); const t0 = Date.now(); await p.goto(ST + '/#hoy'); await p.waitForSelector('.aus', { timeout: 60000 });
    cargas.push(await p.evaluate(() => window.__m.primer)); kb.push(bytes / 1024); if (i === 2) { r.carga_largas_ms = Math.round(await p.evaluate(() => window.__m.largas)); r.errores = p.errs; }
    await p.context().close();
  }
  r.carga_inicial_ms = med(cargas); r.carga_kb = Math.round(kb[0]);
  const p = await contexto(b, perfil); await p.goto(ST + '/index.html#config'); await p.evaluate(SEMBRAR, [tab, datos.docente]); await p.goto(ST + '/#hoy'); await p.waitForSelector('.aus');
  const rep = async (f) => { const a = []; for (let i = 0; i < REP; i++) a.push(await f(i)); return med(a); };
  r.hoy_ms = await rep(() => vista(p, '#hoy', '.aus'));
  r.hoy_ausencias = await p.locator('.aus').count(); r.hoy_tramos = await p.locator('.afe').count();
  // 2) asignar un reemplazo (clic en un candidato → guardado → «Hoy» redibujado)
  const asig = [], lsMs = [], lsKb = [];
  for (let i = 0; i < REP; i++) {
    await p.evaluate(() => { window.__m.ls = { n: 0, ms: 0, kb: 0 }; });
    const t = await p.evaluate(async () => { const el = document.querySelector('.afe:not(.ok) .chip[data-a=cubrir]:not(.dark):not(.g-gris)'); if (!el) return -1; const v = document.getElementById('view'), n0 = window.__m.renders, t0 = performance.now(); el.click();
      if (document.querySelector('[data-a=conf-ok]')) document.querySelector('[data-a=conf-ok]').click();
      for (let k = 0; k < 400 && window.__m.renders === n0; k++) await new Promise(r => setTimeout(r, 0)); return performance.now() - t0; });
    if (t >= 0) { asig.push(t); const ls = await p.evaluate(() => window.__m.ls); lsMs.push(ls.ms); lsKb.push(ls.kb); }
  }
  r.asignar_ms = med(asig); r.asignar_localStorage_ms = med(lsMs); r.asignar_localStorage_kb = med(lsKb);
  r.mas_candidatos_ms = await rep(async () => { const t = await clic(p, '[data-a=mas-cand]'); await p.keyboard.press('Escape'); return t; });
  r.semana_ms = await rep(() => vista(p, '#semana', '.wk2, .phead'));
  r.calendario_ms = await rep(() => vista(p, '#calendario', '.phead'));
  r.horarios_ms = await rep(() => vista(p, '#horarios', '.phead'));
  await p.evaluate(() => { location.hash = '#horarios'; }); await p.waitForTimeout(100);
  if (await p.locator('[data-a=htab][data-v=sabana]').count()) r.horarios_sabana_ms = await rep(async () => { const t = await clic(p, '[data-a=htab][data-v=sabana]'); await clic(p, '[data-a=htab][data-v=curso]'); return t; });
  r.docente_mi_dia_ms = await rep(() => vista(p, '#mi-dia', '.phead'));
  r.docente_mi_semana_ms = await rep(() => vista(p, '#mi-semana', '.phead'));
  r.docente_pedir_ms = await rep(() => vista(p, '#pedir', '.phead'));
  r.errores = (r.errores || []).concat(p.errs); await p.context().close();
  return r;
}

async function nube(b, perfil) {
  const r = {}, uso = async () => (await fetch(MK + '/__uso')).json();
  const sesion = async email => { const p = await contexto(b, perfil); let kb = 0; p.on('response', async x => { if (x.url().endsWith('/exec')) try { kb += (await x.body()).length / 1024; } catch { } }); p.kb = () => { const k = kb; kb = 0; return Math.round(k); };
    await p.addInitScript(t => { window.google = { accounts: { id: { initialize(o) { this.cb = o.callback; }, renderButton() { }, prompt() { this.cb({ credential: t }); }, disableAutoSelect() { } } } }; }, jwt(email)); return p; };
  const ok = p => p.waitForFunction(() => /Sincronizado$/.test(document.querySelector('#sync').textContent.trim()) && JSON.parse(localStorage.getItem('sigutp:outbox') || '[]').length === 0, null, { timeout: 120000 });
  const sync = async p => { await p.evaluate(() => { window.__m.renders = 0; window.__m.ls = { n: 0, ms: 0, kb: 0 }; }); await uso(); const t0 = Date.now(); const red = await p.evaluate(async () => { let n = 0; const o = new MutationObserver(() => n++); o.observe(document.getElementById('view'), { childList: true }); const S = await import('/js/store.js'); await S.sincronizar(); await new Promise(r => setTimeout(r, 100)); o.disconnect(); return n; }); await ok(p); const t = Date.now() - t0 - 100;
    return { ms: t, kb: p.kb(), redibujos: red, localStorage_kb: Math.round(await p.evaluate(() => window.__m.ls.kb)), celdas: await uso() }; };
  // 1) primera descarga completa (dispositivo nuevo)
  await uso(); const A = await sesion('admin@colegio.test'); const t0 = Date.now(); await A.goto(MK + '/#hoy'); await ok(A);
  r.primera_descarga = { ms: Date.now() - t0, kb: A.kb(), celdas: await uso() };
  // 2) sincronización de fondo sin cambios (cada 40 s y al volver a la pestaña)
  const sv = []; for (let i = 0; i < 3; i++) sv.push(await sync(A)); r.sync_sin_cambios = sv[2];
  // 3) asignar un reemplazo y subirlo
  await A.waitForSelector('.afe .chip[data-a=cubrir]'); await uso();
  await A.evaluate(() => { const el = document.querySelector('.afe:not(.ok) .chip[data-a=cubrir]:not(.dark):not(.g-gris)'); el.click(); const c = document.querySelector('[data-a=conf-ok]'); if (c) c.click(); });
  const t1 = Date.now(); await A.waitForTimeout(100); await ok(A); r.subir_reemplazo = { ms: Date.now() - t1, kb: A.kb(), celdas: await uso() };
  // 4) descarga completa periódica (cada 20 min al abrir, o tras una edición directa en la Hoja)
  await A.evaluate(() => localStorage.setItem('sigutp:rev', '0')); await A.evaluate(async () => { const S = await import('/js/store.js'); S.recargarTodo(); }); await A.waitForTimeout(50); await ok(A); await uso();
  const t2 = Date.now(); await A.evaluate(async () => { const S = await import('/js/store.js'); await S.recargarTodo(); }); await ok(A); r.descarga_completa = { ms: Date.now() - t2, kb: A.kb(), celdas: await uso() };
  // 5) docente (recibe solo lo suyo)
  await uso(); const D = await sesion('docente@colegio.test'); const t3 = Date.now(); await D.goto(MK + '/'); await ok(D); await D.waitForSelector('.phead');
  r.docente_primera_descarga = { ms: Date.now() - t3, kb: D.kb(), celdas: await uso() };
  r.errores = A.errs.concat(D.errs); await A.context().close(); await D.context().close();
  return r;
}

(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sigutp-perf-')), dj = path.join(tmp, 'datos.json'); fs.writeFileSync(dj, JSON.stringify(datos));
  const procs = [spawn('python3', ['-m', 'http.server', '8775'], { cwd: ROOT, stdio: 'ignore' }), spawn('node', [path.join(ROOT, 'tests/mock-backend.js')], { env: { ...process.env, PORT: '8776', DATOS: dj }, stdio: 'ignore' })];
  const fin = () => procs.forEach(x => x.kill()); process.on('exit', fin);
  for (let i = 0; i < 50; i++) { try { await fetch(ST + '/index.html'); await fetch(MK + '/__uso'); break; } catch { await new Promise(r => setTimeout(r, 200)); } }
  const b = await chromium.launch(), out = { fecha: new Date().toISOString(), volumen: Object.fromEntries(TABLAS.map(t => [t, datos[t].length])) };
  for (const perfil of (process.env.PERFIL ? [process.env.PERFIL] : Object.keys(PERFILES))) {
    out[perfil] = { local: process.env.SIN_LOCAL ? {} : await local(b, perfil) };
    if (!process.env.SIN_NUBE) out[perfil].nube = await nube(b, perfil);
    console.log(perfil, JSON.stringify(out[perfil], null, 1));
  }
  await b.close(); fin();
  if (process.argv[2]) fs.writeFileSync(process.argv[2], JSON.stringify(out, null, 1));
})().catch(e => { console.error('✗', e); process.exit(1); });
