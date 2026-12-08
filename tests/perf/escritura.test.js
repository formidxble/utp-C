// Code.gs escribe solo las filas cambiadas: la planilla debe quedar IDÉNTICA a la que deja la versión que reescribía la pestaña entera.
// Uso: node tests/perf/escritura.test.js <carpeta con la versión anterior del repositorio>   (p. ej. un `git worktree` de d5b5581)
// Corre la misma secuencia de cambios contra los dos Code.gs (simulador con los datos sintéticos) y compara celda por celda.
const { spawn } = require('child_process'), fs = require('fs'), path = require('path'), os = require('os'), assert = require('assert');
const CID = 'test-client.apps.googleusercontent.com', ROOT = path.join(__dirname, '..', '..'), VIEJO = process.argv[2];
const jwt = email => ['x', Buffer.from(JSON.stringify({ aud: CID, iss: 'https://accounts.google.com', email, email_verified: 'true', exp: Math.floor(Date.now() / 1000) + 3600 })).toString('base64url'), 'ok'].join('.');
const datos = require('./datos')({ fecha: '2026-12-09' });
(async () => {
  assert(VIEJO && fs.existsSync(path.join(VIEJO, 'apps-script/Code.gs')), 'indica la carpeta de la versión anterior');
  const dj = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'sigutp-esc-')), 'datos.json'); fs.writeFileSync(dj, JSON.stringify(datos));
  const correr = async (dir, puerto) => {
    // el simulador de ESTA versión, cargando el Code.gs de `dir`
    const mock = fs.readFileSync(path.join(ROOT, 'tests/mock-backend.js'), 'utf8').replace("path.join(ROOT, 'apps-script/Code.gs')", JSON.stringify(path.join(dir, 'apps-script/Code.gs')));
    const mf = path.join(ROOT, 'tests', `.mock-${puerto}.js`); fs.writeFileSync(mf, mock);
    const pr = spawn('node', [mf], { env: { ...process.env, PORT: String(puerto), DATOS: dj }, stdio: 'ignore' }); const U = 'http://localhost:' + puerto;
    try {
      for (let i = 0; i < 50; i++) { try { await fetch(U + '/__uso'); break; } catch { await new Promise(r => setTimeout(r, 100)); } }
      const api = async (email, ops, since = 1) => (await fetch(U + '/exec', { method: 'POST', body: JSON.stringify({ token: jwt(email), ops, since }) })).json();
      const res = [], a = datos.ausencias, bl = datos.bloques;
      // 1) un reemplazo (una fila)  2) filas seguidas y una fila nueva  3) borrar  4) textos que parecen fórmulas
      res.push(await api('admin@colegio.test', [{ t: 'ausencias', id: a[10].id, row: { ...a[10], cobertura: '{"x":"F3"}' } }]));
      res.push(await api('editor@colegio.test', [a[20], a[21], a[22]].map(r => ({ t: 'ausencias', id: r.id, row: { ...r, nota: 'seguidas' } })).concat([{ t: 'ausencias', id: 'AU-NUEVA', row: { id: 'AU-NUEVA', fecha: '2026-12-10', func_id: 'F2', tipo: 'PERMISO', jornada: 'AMBAS' } }])));
      res.push(await api('admin@colegio.test', [{ t: 'ausencias', id: a[30].id, del: 1 }, { t: 'eventos', id: datos.eventos[5].id, row: { ...datos.eventos[5], titulo: '=SUMA(A1)', detalle: '+56 9 1234', responsable: '@alguien' } }]));
      // 5) muchos cambios dispersos (más tramos que el límite): se escribe la tabla completa como antes
      res.push(await api('admin@colegio.test', bl.filter((_, i) => i % 50 === 0).map(b => ({ t: 'bloques', id: b.id, row: { ...b, detalle: b.detalle + ' (rev)' } }))));
      // 6) docente: reserva propia; 7) descarga completa
      res.push(await api('docente@colegio.test', [{ t: 'reservas', id: 'R-DOC', row: { id: 'R-DOC', fecha: '2099-01-05', ini: '08:00', fin: '09:00', espacio_id: 'S45' } }]));
      res.push(await api('admin@colegio.test', [], 0));
      return { res: JSON.parse(JSON.stringify(res).replace(/"rev":\d+/g, '"rev":0')), hoja: await (await fetch(U + '/__sheet')).json(), uso: await (await fetch(U + '/__uso')).json() };
    } finally { pr.kill(); fs.unlinkSync(mf); }
  };
  const v = await correr(VIEJO, 8781), n = await correr(ROOT, 8782);
  for (const h in v.hoja) assert.deepStrictEqual(n.hoja[h], v.hoja[h], 'pestaña distinta: ' + h);
  assert.deepStrictEqual(Object.keys(n.hoja).sort(), Object.keys(v.hoja).sort());
  assert.deepStrictEqual(n.res, v.res, 'respuestas distintas');
  console.log('✓ planilla idéntica celda por celda y mismas respuestas · celdas escritas: antes', v.uso.escritas, '→ ahora', n.uso.escritas);
})().catch(e => { console.error('✗', e.message.slice(0, 1500)); process.exit(1); });
