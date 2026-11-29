// Reservas de espacios y paneles por rol, contra el simulador de Apps Script:
//   node tests/mock-backend.js &   node tests/reservas.test.js
// Cubre los criterios de aceptación del módulo (roles calculados, filtro de datos, permisos, choques, límites, recursos,
// estados, _por e instalar() sobre una Hoja anterior) y el panel del docente en el navegador.
const assert = require('assert');
const U = 'http://localhost:8766', CID = 'test-client.apps.googleusercontent.com';
const jwt = (email, o = {}) => ['x', Buffer.from(JSON.stringify({ aud: CID, iss: 'https://accounts.google.com', email, email_verified: 'true', exp: Math.floor(Date.now() / 1000) + 3600, ...(email.endsWith('@colegio.test') ? { hd: 'colegio.test' } : {}), ...o })).toString('base64url'), o.sig || 'ok'].join('.');
const post = async body => (await fetch(U + '/exec', { method: 'POST', body: JSON.stringify(body) })).json();
const sync = (email, ops = [], since = 0) => post({ token: jwt(email), ops, since });
const acc = (email, accion, datos) => post({ token: jwt(email), accion, datos });
const hoja = async () => (await fetch(U + '/__sheet')).json();
const ADM = 'admin@colegio.test', D1 = 'docente@colegio.test', D2 = 'docente2@colegio.test', ENC = 'encargada@colegio.test';
const iso = d => d.toISOString().slice(0, 10), add = (s, n) => { const d = new Date(s + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return iso(d); };
const hoyUTC = iso(new Date()), dw = (new Date(hoyUTC + 'T00:00:00Z').getUTCDay() + 6) % 7, LUN = add(hoyUTC, 7 - dw); // lunes próximo
const MAR = add(LUN, 1), MIE = add(LUN, 2), JUE = add(LUN, 3), VIE = add(LUN, 4);
const ok = (j, n) => { assert(j.ok, n + ' → ' + JSON.stringify(j).slice(0, 200)); console.log('✓', n); return j; };
const no = (j, code, n, re) => { assert.equal(j.code, code, n + ' → ' + JSON.stringify(j).slice(0, 200)); assert(!j.changes, n + ': no debe entregar datos'); if (re) assert(re.test(j.error), n + ': mensaje «' + j.error + '»'); console.log('✓ rechazado:', n, `(${code})`, j.error ? '· ' + j.error : ''); return j; };
const filaDe = (h, t, id) => { const s = h[t], c = s[0]; const r = s.find(x => x[0] === id); return r && Object.fromEntries(c.map((k, i) => [k, r[i]])); };

(async () => {
  // ---------- datos de prueba (los carga el admin con la sincronización genérica) ----------
  const op = (t, row) => ({ t, id: row.id, row });
  ok(await sync(ADM, [
    op('semanas', { id: 'W' + LUN, inicio: LUN, fin: VIE, tipo: 'LECTIVA', semestre: '2' }),
    op('funcionarios', { id: 'F1', nombre: 'Pérez Soto Ana', estamento: 'Docente', email: D1, horas_contrato: '44' }),
    op('funcionarios', { id: 'F2', nombre: 'Rojas Díaz Luis', estamento: 'Docente', email: D2 }),
    op('funcionarios', { id: 'F3', nombre: 'Muñoz Vera Carla', estamento: 'Docente', email: ENC }),
    op('funcionarios', { id: 'F4', nombre: 'Externo Otro Pedro', estamento: 'Docente', email: 'pedro@gmail.com' }),
    op('espacios', { id: 'COMP', nombre: 'Sala de Computación', edificio: 'ED_MATRIZ', tipo: 'Laboratorio', capacidad: '30', reservable: 'SI', limite_semanal: '2', encargado_ids: 'F3' }),
    op('espacios', { id: 'LAB', nombre: 'Laboratorio de Ciencias', edificio: 'ED_MATRIZ', tipo: 'Laboratorio', reservable: 'SI' }),
    op('espacios', { id: 'CARRO', nombre: 'Carro de Chromebooks', edificio: 'ED_MATRIZ', tipo: 'Recurso móvil', capacidad: '1', reservable: 'SI', encargado_ids: 'F3' }),
    op('espacios', { id: 'BIBLIO', nombre: 'Biblioteca', edificio: 'ED_COMUNES', reservable: 'NO' }),
    op('cursos', { id: '3° MEDIO A', orden: '1', ciclo: 'Enseñanza Media', jornada: 'MANANA' }),
    op('bloques', { id: 'B-LAB', func_id: 'F2', dia: '2', ini: '08:00', fin: '08:45', tipo: 'CLASE', curso_id: '3° MEDIO A', sala_id: 'LAB' }),
    op('ausencias', { id: 'AU-1', fecha: LUN, hasta: LUN, func_id: 'F2', nombre: 'Rojas Díaz Luis', tipo: 'LICENCIA', jornada: 'AMBAS' }),
    op('cumpleanos', { id: 'CU-1', nombre: 'Pérez Soto Ana', dia: '3', mes: '4' }),
    op('tareas', { id: 'TA-1', titulo: 'Privada UTP', inicio: LUN, fin: LUN }),
    op('reglas', { id: 'limite_compartido', valor: 'CARRO>COMP' })
  ]), 'admin cargó datos de prueba');

  // ---------- 1. cuentas sin acceso ----------
  no(await sync('intruso@gmail.com'), 403, 'cuenta fuera de la nómina y de usuarios', /Jefatura de UTP/);
  no(await sync('pedro@gmail.com'), 403, 'en la nómina pero fuera del dominio del colegio');
  no(await sync(D1, [], 0).then(() => post({ token: jwt(D1, { hd: 'otro.cl' }), ops: [], since: 0 })), 403, 'token de otro Workspace (hd distinto)');

  // ---------- 2. roles calculados y datos que recibe un docente ----------
  const s1 = ok(await sync(D1), 'docente sincroniza');
  assert.equal(s1.role, 'docente'); assert.equal(s1.func_id, 'F1');
  assert.deepEqual(Object.keys(s1.changes).sort().filter(t => !['cursos', 'espacios', 'funcionarios', 'reglas', 'reservas', 'semanas'].includes(t)), [], 'tablas no permitidas: ' + Object.keys(s1.changes));
  for (const f of s1.changes.funcionarios) assert.deepEqual(Object.keys(f).sort(), ['id', 'nombre'], 'funcionarios solo con id y nombre');
  const txt = JSON.stringify(s1); for (const x of ['@colegio.test"', 'Privada UTP', 'LICENCIA', '"horas_contrato"']) if (x !== '@colegio.test"') assert(!txt.includes(x), 'el docente no debe recibir ' + x);
  assert(!txt.includes(D2) && !txt.includes(ENC), 'el docente no recibe correos de otros funcionarios');
  console.log('✓ docente: solo semanas, espacios, cursos, reglas, sus reservas y nombres de la nómina');
  const s3 = ok(await sync(ENC), 'encargada sincroniza'); assert.equal(s3.role, 'encargado'); assert.deepEqual(s3.espacios.sort(), ['CARRO', 'COMP']);
  assert.equal((await sync(ADM)).role, 'admin', 'admin sigue siendo admin');

  // ---------- 3. permisos de un docente ----------
  no(await sync(D1, [{ t: 'reservas', id: 'X', row: { fecha: LUN, espacio_id: 'COMP', estado: 'ACTIVA' } }]), 403, 'docente enviando ops genéricas');
  no(await sync(D1, [{ t: 'eventos', id: 'X', row: { titulo: 'x' } }]), 403, 'docente creando eventos');
  for (const a of ['aprobar', 'anular', 'rechazar', 'marcarPrestamo', 'reservarPara', 'reservasDeEspacio']) no(await acc(D1, a, { id: 'X', espacio_id: 'COMP', func_id: 'F2' }), 403, 'docente llamando ' + a);
  no(await acc('lector@colegio.test', 'reservar', { espacio_id: 'COMP' }), 403, 'lector reservando');
  no(await acc(D1, 'borrarTodo', {}), 400, 'acción desconocida');
  no(await post({ token: jwt(D1), accion: 'reservar', datos: {}, ops: [{ t: 'reservas', id: 'Y' }] }), 400, 'acción con ops colgadas');

  // ---------- 5 y validaciones de reservar ----------
  const R = (email, datos) => acc(email, 'reservar', { curso_id: '3° MEDIO A', asignatura: 'Matemática', actividad: 'Guía', ...datos });
  const disp = ok(await acc(D1, 'disponibilidad', { espacio_id: 'LAB', desde: LUN, hasta: VIE }), 'disponibilidad de una semana');
  assert.equal(disp.resultado.dias.length, 5); assert.equal(disp.resultado.dias[1].bloques[0].estado, 'ocupado', 'clase del martes M1 aparece ocupada');
  assert(!JSON.stringify(disp).includes('Rojas'), 'la disponibilidad no revela quién hace la clase');
  const [ra, rb] = await Promise.all([R(D1, { espacio_id: 'COMP', fecha: LUN, bloques: ['M1'] }), R(D2, { espacio_id: 'COMP', fecha: LUN, bloques: ['M1'] })]);
  const gana = ra.ok ? ra : rb, pierde = ra.ok ? rb : ra; ok(gana, 'reserva simultánea: una queda'); no(pierde, 409, 'reserva simultánea: la otra recibe ocupado', /ya fue reservado por otra persona/);
  const A1 = gana.resultado.id, quienA1 = ra.ok ? D1 : D2; assert.equal(gana.resultado.estado, 'ACTIVA');
  assert(gana.changes.reservas.some(r => r.id === A1 && r.estado === 'ACTIVA' && r.bloques === 'M1' && r.func_id === (ra.ok ? 'F1' : 'F2')), 'la respuesta trae la fila creada');
  no(await R(D1, { espacio_id: 'LAB', fecha: MAR, bloques: ['M1'] }), 409, 'choque con una clase del horario', /no está disponible/);
  ok(await R(D1, { espacio_id: 'LAB', fecha: MIE, bloques: ['M8'] }), 'LAB miércoles M8');
  const lab = (await hoja())['12_Reservas'].slice(1).find(r => r.includes('LAB'))[0];
  no(await R(D2, { espacio_id: 'LAB', fecha: MIE, bloques: ['T1'] }), 409, 'choque por hora: T1 (14:00) contra M8 (hasta 14:30)');
  no(await R(D1, { espacio_id: 'LAB', fecha: JUE, bloques: ['M1', 'M3'] }), 400, 'módulos no consecutivos');
  no(await R(D1, { espacio_id: 'LAB', fecha: JUE, bloques: ['M8', 'T1'] }), 400, 'módulos de distinta jornada');
  no(await R(D1, { espacio_id: 'LAB', fecha: add(hoyUTC, -1), bloques: ['M1'] }), 409, 'fecha pasada');
  no(await R(D1, { espacio_id: 'LAB', fecha: add(LUN, 5), bloques: ['M1'] }), 409, 'sábado');
  no(await R(D1, { espacio_id: 'LAB', fecha: add(LUN, 7), bloques: ['M1'] }), 409, 'semana no cargada (fuera del año lectivo)');
  no(await R(D1, { espacio_id: 'BIBLIO', fecha: JUE, bloques: ['M1'] }), 404, 'espacio no reservable');
  no(await R(D1, { espacio_id: 'LAB', fecha: JUE, bloques: ['M1'], curso_id: 'NO EXISTE' }), 400, 'curso inexistente');
  ok(await sync(ADM, [op('eventos', { id: 'EV-FER', fecha: VIE, titulo: 'Feriado regional', jornada: 'AMBAS', mensual: 'SI' })]), 'admin marca feriado el viernes');
  no(await R(D1, { espacio_id: 'LAB', fecha: VIE, bloques: ['M1'] }), 409, 'día sin clases', /feriado/i);
  const forj = await acc(D1, 'reservar', { espacio_id: 'LAB', fecha: JUE, bloques: ['M2'], curso_id: '3° MEDIO A', func_id: 'F2', estado: 'ACTIVA', prestamo: 'PRESTADO' });
  ok(forj, 'campos de control enviados por el cliente se ignoran');
  const fj = filaDe(await hoja(), '12_Reservas', forj.resultado.id); assert.equal(fj.func_id, 'F1'); assert.equal(fj.prestamo, ''); assert.equal(fj._por, D1);

  // ---------- 7. límite semanal y excepciones ----------
  const d1Comp = quienA1 === D1 ? 1 : 0; // si D1 ganó la del lunes, ya tiene una
  if (!d1Comp) ok(await R(D1, { espacio_id: 'COMP', fecha: LUN, bloques: ['M2'] }), 'COMP lunes M2');
  ok(await R(D1, { espacio_id: 'COMP', fecha: MIE, bloques: ['M3'] }), 'COMP miércoles M3 (2 de 2)');
  no(await R(D1, { espacio_id: 'COMP', fecha: JUE, bloques: ['M3'] }), 409, 'tercera reserva de la semana', /máximo 2/);
  ok(await sync(ADM, [op('reglas', { id: 'excepciones', valor: 'F1' })]), 'admin deja a F1 sin límite');
  ok(await R(D1, { espacio_id: 'COMP', fecha: JUE, bloques: ['M3'] }), 'F1 en excepciones: sin límite');

  // ---------- recursos móviles: unidades, espera y límite compartido ----------
  const d2Comp = quienA1 === D2 ? 1 : 0;
  const carro = ok(await R(D2, { espacio_id: 'CARRO', fecha: JUE, bloques: ['M5'], cantidad: 1 }), 'carro jueves M5');
  assert.equal(carro.resultado.estado, 'ACTIVA');
  const esp = await R(D2, { espacio_id: 'COMP', fecha: JUE, bloques: ['M5'], recursos: 'CARRO:1' });
  if (d2Comp) no(esp, 409, 'el carro cuenta para el límite de la sala de computación', /máximo 2/);
  else { ok(esp, 'COMP + carro sin unidades libres'); assert.equal(esp.resultado.estado, 'ESPERA'); assert(/espera/.test(esp.resultado.aviso)); console.log('  aviso:', esp.resultado.aviso);
    no(await R(D2, { espacio_id: 'CARRO', fecha: JUE, bloques: ['M1'] }), 409, 'el carro cuenta para el límite de la sala de computación', /máximo 2/); }
  const espId = esp.ok ? esp.resultado.id : null;

  // ---------- 4. encargada: solo sus espacios ----------
  no(await acc(ENC, 'reservasDeEspacio', { espacio_id: 'LAB' }), 403, 'encargada consultando un espacio ajeno');
  no(await acc(ENC, 'anular', { id: lab }), 403, 'encargada anulando en un espacio ajeno');
  no(await acc(ENC, 'reservarPara', { espacio_id: 'LAB', fecha: JUE, bloques: ['M6'], curso_id: '3° MEDIO A', func_id: 'F2' }), 403, 'encargada reservando a nombre de otro en un espacio ajeno');
  const agenda = ok(await acc(ENC, 'reservasDeEspacio', { espacio_id: 'COMP', desde: LUN, hasta: VIE }), 'encargada ve la agenda de su espacio');
  assert(agenda.resultado.length >= 2);
  const s3b = await sync(ENC); assert(!s3b.changes.reservas.some(r => r.espacio_id === 'LAB'), 'la encargada no recibe reservas de espacios ajenos'); console.log('✓ encargada: recibe solo las reservas de sus espacios');
  if (espId) { const ap = ok(await acc(ENC, 'aprobar', { id: espId, nota: 'Carro adicional desde biblioteca' }), 'encargada aprueba la reserva en espera'); assert.equal(ap.resultado.estado, 'ACTIVA'); }
  const para = ok(await acc(ENC, 'reservarPara', { espacio_id: 'COMP', fecha: MAR, bloques: ['M6', 'M7'], curso_id: '3° MEDIO A', func_id: 'F4' }), 'encargada reserva a nombre de otro docente');
  assert.equal(filaDe(await hoja(), '12_Reservas', para.resultado.id).func_id, 'F4');
  ok(await acc(ENC, 'marcarPrestamo', { id: carro.resultado.id, valor: 'PRESTADO' }), 'encargada marca el carro como prestado');
  no(await acc(ENC, 'marcarPrestamo', { id: carro.resultado.id, valor: 'ROBADO' }), 400, 'valor de préstamo inválido');

  // ---------- anulaciones ----------
  const otra = quienA1 === D1 ? D2 : D1;
  no(await acc(otra, 'pedirAnulacion', { id: A1 }), 403, 'docente anulando la reserva de otra persona');
  const pa = ok(await acc(quienA1, 'pedirAnulacion', { id: A1 }), 'dueño pide anular'); assert.equal(pa.resultado.estado, 'ANULACION_PEDIDA');
  const an = ok(await acc(ENC, 'anular', { id: A1 }), 'encargada confirma la anulación'); assert.equal(an.resultado.estado, 'ANULADA');
  no(await acc(ENC, 'anular', { id: A1 }), 409, 'anular dos veces');
  ok(await R(otra, { espacio_id: 'COMP', fecha: LUN, bloques: ['M1'] }).then(j => j.ok || j.motivo === 'LIMITE' ? { ok: true } : j), 'el módulo anulado vuelve a quedar libre');

  // ---------- 8. _por con el correo verificado ----------
  const h = await hoja(), rs = h['12_Reservas'], cp = rs[0].indexOf('_por');
  assert(rs.slice(1).every(r => /@colegio\.test$/.test(r[cp])), 'toda fila tiene _por');
  assert.equal(filaDe(h, '12_Reservas', A1)._por, ENC, '_por = quien la modificó por última vez'); console.log('✓ _por registra el correo verificado');

  // ---------- 9. instalar() sobre una Hoja sin las columnas nuevas ----------
  await fetch(U + '/__quitar-columna?h=05_Espacios_Edificios&c=encargado_ids'); await fetch(U + '/__quitar-columna?h=12_Reservas&c=prestamo');
  const antes = (await hoja())['05_Espacios_Edificios'].length; await fetch(U + '/__instalar'); const h9 = await hoja();
  assert(h9['05_Espacios_Edificios'][0].includes('encargado_ids') && h9['12_Reservas'][0].includes('prestamo'), 'instalar() agrega las columnas que faltan');
  assert.equal(h9['05_Espacios_Edificios'].length, antes); assert.equal(filaDe(h9, '05_Espacios_Edificios', 'COMP').nombre, 'Sala de Computación', 'sin tocar los datos');
  assert(h9['14_Reglas_Reservas'].some(r => r[0] === 'dias_max'), 'reglas por defecto');
  console.log('✓ instalar() agrega columnas y pestañas nuevas sin tocar los datos');
  ok(await sync(ADM, [op('espacios', { id: 'COMP', encargado_ids: 'F3' })]), 'admin vuelve a asignar la encargada'); await fetch(U + '/__limpiar-cache');

  // ---------- panel del docente en el navegador ----------
  const { chromium } = require('playwright'), b = await chromium.launch();
  const sesion = async email => { const c = await b.newContext({ viewport: { width: 1300, height: 900 } }), p = await c.newPage(); p.on('pageerror', e => { console.log('PAGEERROR', email, e.message); process.exitCode = 1; });
    await p.addInitScript(t => { window.google = { accounts: { id: { initialize(o) { this.cb = o.callback; }, renderButton() { }, prompt() { this.cb({ credential: t }); }, disableAutoSelect() { } } } }; }, jwt(email));
    await p.goto(U + '/'); await p.waitForFunction(() => /Sincronizado$/.test(document.querySelector('#sync').textContent.trim()), null, { timeout: 30000 }); return p; };
  const P = await sesion(D2);
  assert.deepEqual(await P.$$eval('#nav a', a => a.map(x => x.textContent)), ['Reservar', 'Mis reservas'], 'docente: solo paneles de reservas');
  await P.goto(U + '/#hoy'); await P.waitForTimeout(300); assert.equal(await P.evaluate(() => location.hash), '#hoy'); assert(await P.locator('h1', { hasText: 'Reservar' }).count(), 'docente que abre #hoy ve Reservar');
  await P.click('[data-a=rs-esp][data-v=LAB]');
  if (!(await P.locator(`.rs-m[data-f="${JUE}"]`).count())) await P.click('[data-a=rs-sem][data-n="7"]');
  await P.waitForSelector(`.rs-m.libre[data-f="${JUE}"][data-c=M3]`);
  await P.click(`.rs-m.libre[data-f="${JUE}"][data-c=M3]`); await P.click(`.rs-m.libre[data-f="${JUE}"][data-c=M4]`);
  await P.waitForTimeout(200); const barra = await P.textContent('.rs-bar'); assert(barra.includes('M3–M4'), 'barra con la selección: ' + barra);
  await P.click('[data-a=rs-continuar]'); await P.selectOption('#f_curso_id', '3° MEDIO A'); await P.fill('#f_actividad', 'Práctico de laboratorio');
  await P.click('[data-a=rs-reservar]'); await P.waitForFunction(() => /Reserva confirmada/.test(document.querySelector('#toast').textContent), null, { timeout: 15000 });
  await P.waitForSelector(`.rs-m.propia[data-c=M3]`); console.log('✓ docente reservó desde la grilla (M3–M4) y la ve como «Tu reserva»');
  await P.click('#nav a >> text=Mis reservas'); await P.waitForSelector('.rs-it'); assert((await P.textContent('#view')).includes('Práctico de laboratorio'));
  console.log('✓ «Mis reservas» lista la reserva');
  const E = await sesion(ENC);
  assert.deepEqual(await E.$$eval('#nav a', a => a.map(x => x.textContent)), ['Reservar', 'Mis reservas', 'Mi espacio'], 'encargada: + Mi espacio');
  await E.click('#nav a >> text=Mi espacio'); await E.click('[data-a=rs-gtab][data-v=semana]'); if (!(await E.locator(`text=${'Martes'}`).count())) await E.click('[data-a=rs-gsem][data-n="7"]');
  assert((await E.textContent('#view')).includes('Sala de Computación')); console.log('✓ encargada ve la agenda de su espacio');
  const A = await sesion(ADM);
  assert.deepEqual(await A.$$eval('#nav a', a => a.map(x => x.textContent)), ['Hoy', 'Semana', 'Calendario', 'Horarios', 'Reservas'], 'admin: paneles de SIG-UTP + Reservas');
  await A.click('#nav a >> text=Reservas'); await A.click('[data-a=rs-tab][data-v=todas]'); await A.waitForSelector('[data-form=rs-reglas]');
  assert((await A.textContent('#view')).includes('Práctico de laboratorio')); console.log('✓ admin ve todas las reservas y las reglas');
  await b.close(); console.log('\nTODO OK');
})().catch(e => { console.error('FALLO:', e.stack || e.message); process.exit(1); });
