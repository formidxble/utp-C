// Reservas de espacios: paneles según el rol de quien entra.
//  · docente:   Reservar · Mis reservas
//  · encargado: lo anterior + Mi espacio (Hoy · Semana · Pendientes · Equipos) de los espacios a su cargo
//  · editor:    los paneles de SIG-UTP + Reservas (reservar, gestionar todos los espacios y ver todas)
//  · admin:     lo anterior + reglas de reserva
//  · lector:    los paneles de SIG-UTP + Reservas (solo ver todas)
// Ocultar un panel no protege nada: cada acción la autoriza el servidor (Code.gs) y las reglas son las de reservas-reglas.js.
import './reservas-reglas.js';
import * as S from './store.js';
import * as L from './logic.js';
import { esc, ic, modal, cerrarModal, campos, leerForm, toast, $ } from './ui.js';

const RR = globalThis.ReglasReservas;
const { all, get } = S;
const st = { esp: '', lunes: '', jor: 'M', sel: null, disp: null, clave: '', cargando: '', error: '', tab: '', gTab: 'hoy', gEsp: '', gLunes: '', fEsp: '', fEst: 'VIGENTES', fDesde: '', yo: '' };
let pedir = () => { }, timer = null;
export function init(o) { pedir = o.pedir; }

const nc = n => L.nombreCorto(n);
const hoy = () => L.hoy();
const habil = f => L.proximoHabil(f);
const reservables = () => all('espacios').filter(RR.reservable).sort((a, b) => (RR.esRecurso(a) - RR.esRecurso(b)) || String(a.nombre).localeCompare(String(b.nombre), 'es', { numeric: true }));
const recursosMoviles = () => reservables().filter(RR.esRecurso);
const nomEsp = id => (get('espacios', id) || {}).nombre || id || '—';
const estadoDe = r => RR.estadoDe(r);
const vigente = r => !!RR.OCUPAN[estadoDe(r)];
const K_EST = { ACTIVA: 'green', ESPERA: 'amber', ANULACION_PEDIDA: 'amber', ANULADA: 'gray', RECHAZADA: 'pink' };
const tagEst = r => `<span class="tag ${K_EST[estadoDe(r)]}">${esc(RR.ESTADOS[estadoDe(r)])}</span>`;
const modTxt = r => (r.bloques ? r.bloques.replace(/,/g, '–').replace(/^(\w+)–.*–(\w+)$/, '$1–$2') + ' · ' : '') + `${r.ini}–${r.fin}`;
const fechaR = f => `${L.DIAS[L.dow(f)]} ${L.fechaCorta(f)}`;
const recTxt = s => RR.recursos(s).map(x => `${nomEsp(x.id)}${x.n > 1 ? ' ×' + x.n : ''}`).join(', ');
/** Ficha de quien usa la app: la de su cuenta (nube) o, en modo local o sin ficha, la elegida en el selector. */
const yo = () => S.estado.funcId || st.yo;
const espaciosGestion = () => reservables().filter(e => S.gestiona(e.id));
const funcOpts = () => all('funcionarios').slice().sort((a, b) => L.porApellido(a.nombre, b.nombre)).map(f => [f.id, nc(f.nombre)]);

// ============ navegación ============
/** Pestañas del hub «Reservas» para quienes también usan SIG-UTP (admin, editor, lector). */
function tabsHub() {
  const t = [];
  if (S.puedeReservar()) t.push(['reservar', 'Reservar'], ['mis', 'Mis reservas']);
  if (S.puedeGestionar()) t.push(['gestion', 'Gestión de espacios']);
  if (S.puedeEditar() || S.estado.rol === 'lector') t.push(['todas', 'Todas las reservas']);
  return t;
}
export function vHub(head) {
  const t = tabsHub(); if (!t.some(x => x[0] === st.tab)) st.tab = t[0][0];
  const pills = `<div class="pills scroll">${t.map(([k, n]) => `<button class="pill ${st.tab === k ? 'on' : ''}" data-a="rs-tab" data-v="${k}">${n}</button>`).join('')}</div>`;
  return ({ reservar: vReservar, mis: vMis, gestion: vGestion, todas: vTodas }[st.tab])(head, pills);
}
const selectorYo = () => S.estado.funcId ? '' : `<div class="card rs-yo"><label for="rs-yo"><b>¿A nombre de quién?</b> <span class="muted sm">${S.nube ? 'Tu cuenta no está asociada a una ficha de la nómina (columna email de Funcionarios).' : 'Modo local: elige a la persona.'}</span></label>
  <select id="rs-yo" data-c="rs-yo"><option value="">— Elige —</option>${funcOpts().map(([v, n]) => `<option value="${esc(v)}" ${v === st.yo ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></div>`;

// ============ RESERVAR ============
function cargar(forzar) {
  const clave = `${st.esp}|${st.lunes}|${yo()}`;
  if (!st.esp || (!forzar && (st.clave === clave || st.cargando === clave))) return;
  st.cargando = clave; st.error = '';
  S.llamarAccion('disponibilidad', { espacio_id: st.esp, desde: st.lunes, hasta: L.addDias(st.lunes, 4), ...(S.nube ? {} : { func_id: yo() }) })
    .then(d => { if (st.cargando !== clave) return; st.disp = d; st.clave = clave; })
    .catch(e => { if (st.cargando === clave) { st.error = e.message; st.clave = clave; st.disp = null; } })
    .finally(() => { if (st.cargando === clave) st.cargando = ''; pedir(true); });
}
/** Con la grilla abierta, la ocupación se refresca cada 45 s mientras la pestaña esté visible. */
function vigilar(activa) {
  clearInterval(timer); timer = null;
  if (activa) timer = setInterval(() => { if (!document.hidden && !$('#modal-root').firstChild) cargar(true); }, 45000);
}
export function salir() { vigilar(false); }

export function vReservar(head, pills) {
  const esp = reservables();
  if (!st.lunes) st.lunes = L.lunesDe(habil(hoy()));
  if (!esp.some(e => e.id === st.esp)) st.esp = esp.length ? esp[0].id : '';
  const titulo = head('Reservar', 'Elige el espacio, marca los módulos en la grilla y confirma');
  if (!esp.length) { vigilar(false); return titulo + (pills || '') + `<div class="empty card"><h2>Aún no hay espacios para reservar</h2><p>${S.esAdmin() ? 'En <b>Ajustes → Espacios</b> marca <b>Se puede reservar</b> en los espacios que entran al sistema.' : 'La Jefatura de UTP todavía no habilita espacios para reservar.'}</p></div>`; }
  cargar(); vigilar(true);
  const d = st.disp && st.clave === `${st.esp}|${st.lunes}|${yo()}` ? st.disp : null, e = get('espacios', st.esp) || {};
  const semana = `<div class="datenav"><button class="ibtn" data-a="rs-sem" data-n="-7" aria-label="Semana anterior">${ic('left')}</button><button class="pill" data-a="rs-sem" data-n="0">${L.fechaCorta(st.lunes)} – ${L.fechaCorta(L.addDias(st.lunes, 4))}</button><button class="ibtn" data-a="rs-sem" data-n="7" aria-label="Semana siguiente">${ic('right')}</button></div>`;
  const jor = `<div class="seg"><label><input type="radio" name="rs-jor" data-c="rs-jor" value="M" ${st.jor === 'M' ? 'checked' : ''}><span>Mañana</span></label><label><input type="radio" name="rs-jor" data-c="rs-jor" value="T" ${st.jor === 'T' ? 'checked' : ''}><span>Tarde</span></label></div>`;
  const info = [e.edificio && L.EDIFICIOS[e.edificio], RR.esRecurso(e) ? `${e.capacidad || 1} unidad${+e.capacidad === 1 ? '' : 'es'}` : e.capacidad && `Capacidad ${e.capacidad}`, e.limite_semanal && `Máximo ${e.limite_semanal} reserva${+e.limite_semanal === 1 ? '' : 's'} por semana`, (e.encargado_ids || e.encargado) && 'Encargado/a: ' + (e.encargado_ids ? RR.lista(e.encargado_ids).map(x => nc(x)).join(', ') : nc(e.encargado))].filter(Boolean).join(' · ');
  let cuerpo;
  if (!yo() && !S.estado.funcId) cuerpo = '<p class="muted">Elige arriba a nombre de quién vas a reservar.</p>';
  else if (st.error && !d) cuerpo = `<div class="alert pink">${ic('alert')}<div>${esc(st.error)} <button class="btn sm" data-a="rs-recargar">Reintentar</button></div></div>`;
  else if (!d) cuerpo = '<p class="muted rs-cargando">Cargando disponibilidad…</p>';
  else cuerpo = grilla(d);
  const sel = st.sel && st.sel.codes.length ? st.sel : null, B = sel && RR.BLOQUES.filter(b => sel.codes.includes(b.c));
  const barra = sel ? `<div class="rs-bar card"><div><b>${esc(nomEsp(st.esp))}</b> · ${fechaR(sel.fecha)} · ${sel.codes.length === 1 ? sel.codes[0] : sel.codes[0] + '–' + sel.codes[sel.codes.length - 1]} <span class="muted">(${B[0].i}–${B[B.length - 1].f})</span></div><span class="grow"></span><button class="btn" data-a="rs-limpiar">Quitar selección</button><button class="btn dark" data-a="rs-continuar">Continuar</button></div>` : '';
  return titulo + (pills || '') + selectorYo() +
    `<div class="pills scroll">${esp.map(x => `<button class="pill ${x.id === st.esp ? 'on' : ''}" data-a="rs-esp" data-v="${esc(x.id)}">${esc(x.nombre)}</button>`).join('')}</div>
    <div class="card nopad"><div class="tbar rs-tbar">${semana}${jor}<span class="grow"></span><button class="ibtn" data-a="rs-recargar" aria-label="Actualizar" title="Actualizar">${ic('cloud')}</button></div>
    ${info ? `<p class="muted sm rs-info">${esc(info)}</p>` : ''}<div class="scrollx">${cuerpo}</div>
    <div class="legend rs-ley"><span><i class="rs-c libre"></i>Libre</span><span><i class="rs-c elegido"></i>Tu selección</span><span><i class="rs-c propia"></i>Tu reserva</span><span><i class="rs-c ocupado"></i>Ocupado</span><span><i class="rs-c cerrado"></i>No disponible</span></div></div>${barra}`;
}
function grilla(d) {
  const filas = RR.BLOQUES.filter(b => b.j === st.jor), dias = d.dias;
  let g = `<div class="hg rs-g" style="grid-template-columns:62px repeat(${dias.length}, minmax(0,1fr))"><div class="hg-c"></div>${dias.map(x => `<div class="hg-d ${x.fecha === hoy() ? 'today' : ''}"><b>${L.DIAS[L.dow(x.fecha)]}</b><span>${L.fechaCorta(x.fecha)}</span></div>`).join('')}`;
  for (const r of filas) {
    g += `<div class="hg-b"><b>${r.c}</b><small>${r.i}<br>${r.f}</small></div>`;
    for (const x of dias) {
      const b = x.bloques.find(y => y.c === r.c), on = st.sel && st.sel.fecha === x.fecha && st.sel.codes.includes(r.c);
      if (x.motivo) { g += r === filas[0] ? `<div class="hg-cell rs-cerr" style="grid-row:span ${filas.length}"><span class="rs-mot">${esc(x.motivo)}</span></div>` : ''; continue; }
      const cls = on ? 'elegido' : b.estado, puede = b.estado === 'libre';
      const txt = on ? 'Seleccionado' : b.estado === 'libre' ? (b.quedan != null ? `Libre · quedan ${b.quedan}` : 'Libre') : b.estado === 'pasado' ? '—' : b.txt || 'Ocupado';
      g += `<div class="hg-cell"><button class="rs-m ${cls}" data-f="${x.fecha}" data-c="${r.c}" ${puede || on ? 'data-a="rs-sel"' : b.estado === 'propia' ? `data-a="rs-ver" data-id="${esc(b.id)}"` : 'disabled'} aria-pressed="${on}" title="${esc(`${r.c} ${r.i}–${r.f} · ${txt}`)}">${esc(txt)}</button></div>`;
    }
  }
  return g + '</div>';
}
/** Selección: módulos consecutivos de un mismo día; tocar otro día o un módulo no contiguo empieza de nuevo. */
function seleccionar(fecha, c) {
  const n = RR.BLOQUES.findIndex(b => b.c === c), s = st.sel;
  if (!s || s.fecha !== fecha) { st.sel = { fecha, codes: [c] }; return; }
  const idx = s.codes.map(x => RR.BLOQUES.findIndex(b => b.c === x)), lo = Math.min(...idx), hi = Math.max(...idx);
  if (s.codes.includes(c)) { if (n === lo || n === hi) s.codes = s.codes.filter(x => x !== c); else s.codes = RR.BLOQUES.slice(lo, n).map(b => b.c); }
  else if ((n === hi + 1 || n === lo - 1) && RR.BLOQUES[n].j === RR.BLOQUES[lo].j) s.codes = RR.BLOQUES.slice(Math.min(lo, n), Math.max(hi, n) + 1).map(b => b.c);
  else st.sel = { fecha, codes: [c] };
  if (!st.sel.codes.length) st.sel = null;
}
function mConfirmar() {
  const s = st.sel; if (!s) return;
  const e = get('espacios', st.esp) || {}, rec = RR.esRecurso(e), B = RR.BLOQUES.filter(b => s.codes.includes(b.c));
  const otro = S.gestiona(st.esp) && S.nube; // reservar a nombre de otra persona: encargados (sus espacios), admin y editor
  const cursos = all('cursos').slice().sort((a, b) => a.orden - b.orden).map(c => [c.id, c.id]);
  const fs = [
    ...(otro ? [{ k: 'func_id', label: 'A nombre de', type: 'select', options: funcOpts() }] : []),
    { k: 'curso_id', label: 'Curso', type: 'select', options: [['', '— Elige el curso —']].concat(cursos), req: 1, w: 'half' },
    { k: 'asignatura', label: 'Asignatura', w: 'half', max: 120 },
    { k: 'actividad', label: 'Actividad', ph: 'Ej.: Evaluación en plataforma, investigación…', max: 300 },
    ...(rec ? [{ k: 'cantidad', label: `Unidades de ${e.nombre}`, type: 'number', w: 'half', hint: `Hay ${e.capacidad || 1}` }] : [])
  ];
  const recs = rec ? [] : recursosMoviles();
  const extra = recs.length ? `<div class="fld"><label>Recursos (opcional)</label>${recs.map(x => `<label class="rs-rec"><span>${esc(x.nombre)}</span><input type="number" min="0" max="${esc(x.capacidad || 1)}" value="0" data-rec="${esc(x.id)}" aria-label="Unidades de ${esc(x.nombre)}"></label>`).join('')}<small>Si no quedan unidades en ese horario, la reserva queda en espera hasta que el encargado la confirme.</small></div>` : '';
  modal('Confirmar reserva', `<div class="rs-res"><b>${esc(e.nombre)}</b><br>${fechaR(s.fecha)} · ${s.codes.join(', ')} · ${B[0].i}–${B[B.length - 1].f}</div>
    <form class="form" data-form="rs-ok">${campos(fs, { func_id: yo(), cantidad: 1 })}${extra}</form><div id="rs-err"></div>`,
    `<span class="grow"></span><button class="btn" data-a="cerrar">Volver</button><button class="btn dark" data-a="rs-reservar">Reservar</button>`);
}
async function reservar(btn) {
  const f = $('[data-form=rs-ok]'), o = leerForm(f), s = st.sel; if (!s) return;
  if (!o.curso_id) { $('#f_curso_id').focus(); return toast('Elige el curso', 'err'); }
  const recursos = [...f.querySelectorAll('[data-rec]')].filter(i => +i.value > 0).map(i => `${i.dataset.rec}:${+i.value}`).join(',');
  const para = o.func_id && o.func_id !== S.estado.funcId;
  const datos = { espacio_id: st.esp, fecha: s.fecha, bloques: s.codes, curso_id: o.curso_id, asignatura: o.asignatura, actividad: o.actividad, recursos, cantidad: o.cantidad, func_id: S.nube ? o.func_id : yo() };
  btn.disabled = true; btn.textContent = 'Reservando…';
  try {
    const r = await S.llamarAccion(para ? 'reservarPara' : 'reservar', datos);
    cerrarModal(); st.sel = null; toast(r.aviso || (r.estado === 'ESPERA' ? 'Reserva en espera de confirmación' : 'Reserva confirmada'), r.estado === 'ESPERA' ? '' : 'ok'); cargar(true);
  } catch (e) {
    const box = $('#rs-err'); if (box) box.innerHTML = `<div class="alert pink">${ic('alert')}<div>${esc(e.message)}</div></div>`;
    btn.disabled = false; btn.textContent = 'Reservar';
    if (e.motivo === 'OCUPADO') cargar(true);
  }
  pedir();
}

// ============ MIS RESERVAS ============
const tarjeta = (r, botones) => `<div class="rs-it ${vigente(r) ? '' : 'off'}"><div class="rs-d"><b>${fechaR(r.fecha)}</b><small>${esc(modTxt(r))}</small></div>
  <div class="rs-x"><b>${esc(nomEsp(r.espacio_id))}</b> · ${esc(r.curso_id || r.grupo || '')}${r.asignatura ? ' · ' + esc(r.asignatura) : ''}${r.actividad ? `<br><span class="muted sm">${esc(r.actividad)}</span>` : ''}${r.recursos && !RR.esRecurso(get('espacios', r.espacio_id)) ? `<br><span class="muted sm">Recursos: ${esc(recTxt(r.recursos))}</span>` : ''}${r.nota ? `<br><span class="muted sm">Nota: ${esc(r.nota)}</span>` : ''}</div>
  <div class="rs-e">${tagEst(r)}${r.prestamo ? `<span class="tag ${r.prestamo === 'PRESTADO' ? 'blue' : 'gray'}">${r.prestamo === 'PRESTADO' ? 'Prestado' : 'Devuelto'}</span>` : ''}${botones || ''}</div></div>`;
export function vMis(head, pills) {
  vigilar(false);
  const me = yo(), mias = me ? all('reservas').filter(r => r.func_id === me) : [], h = hoy();
  const prox = mias.filter(r => r.fecha >= h && vigente(r)).sort((a, b) => a.fecha.localeCompare(b.fecha) || L.tmin(a.ini) - L.tmin(b.ini));
  const hist = mias.filter(r => !prox.includes(r)).sort((a, b) => b.fecha.localeCompare(a.fecha)).slice(0, 40);
  const btn = r => ['ACTIVA', 'ESPERA'].includes(estadoDe(r)) ? `<button class="btn sm" data-a="rs-anular-pedir" data-id="${esc(r.id)}">${estadoDe(r) === 'ESPERA' ? 'Anular' : 'Pedir anulación'}</button>` : '';
  return head('Mis reservas', me ? `${prox.length} próxima${prox.length === 1 ? '' : 's'}` : '', S.puedeReservar() ? `<a class="btn dark" href="#${S.soloReservas() ? 'reservar' : 'reservas'}" data-a="rs-tab" data-v="reservar">${ic('plus')} Nueva reserva</a>` : '') + (pills || '') + selectorYo() +
    `<div class="card"><h3>Próximas</h3>${prox.length ? prox.map(r => tarjeta(r, btn(r))).join('') : `<p class="muted">${me ? 'No tienes reservas próximas.' : 'Elige a la persona.'}</p>`}</div>
    ${hist.length ? `<div class="card"><h3>Anteriores y anuladas</h3>${hist.map(r => tarjeta(r)).join('')}</div>` : ''}`;
}

// ============ GESTIÓN DE ESPACIO (encargados; admin y editor: todos) ============
export function vGestion(head, pills) {
  vigilar(false);
  const esps = espaciosGestion(), ids = new Set(esps.map(e => e.id)), h = hoy();
  if (st.gEsp && !ids.has(st.gEsp)) st.gEsp = '';
  if (!st.gLunes) st.gLunes = L.lunesDe(habil(h));
  const de = r => ids.has(r.espacio_id) && (!st.gEsp || r.espacio_id === st.gEsp);
  const rs = all('reservas').filter(de), ord = (a, b) => a.fecha.localeCompare(b.fecha) || L.tmin(a.ini) - L.tmin(b.ini);
  const pend = rs.filter(r => r.fecha >= h && (estadoDe(r) === 'ESPERA' || estadoDe(r) === 'ANULACION_PEDIDA')).sort(ord);
  const conEquipo = r => RR.esRecurso(get('espacios', r.espacio_id)) || !!r.recursos;
  const tabs = [['hoy', 'Hoy'], ['semana', 'Semana'], ['pend', `Pendientes${pend.length ? ` <i>${pend.length}</i>` : ''}`], ['equipos', 'Equipos']];
  const botones = r => {
    const e = estadoDe(r), b = [];
    if (e === 'ESPERA') b.push(['rs-aprobar', 'Aprobar', 'dark'], ['rs-rechazar', 'Rechazar', '']);
    if (e === 'ANULACION_PEDIDA') b.push(['rs-anular', 'Confirmar anulación', 'dark'], ['rs-rechazar', 'Mantener', '']);
    if (e === 'ACTIVA' && r.fecha >= h) b.push(['rs-anular', 'Anular', '']);
    if (e === 'ACTIVA' && conEquipo(r)) { if (r.prestamo !== 'PRESTADO') b.push(['rs-prestar', 'Entregar', '']); if (r.prestamo === 'PRESTADO') b.push(['rs-devolver', 'Recibir devolución', 'dark']); }
    return b.map(([a, n, k]) => `<button class="btn sm ${k}" data-a="${a}" data-id="${esc(r.id)}">${n}</button>`).join('');
  };
  const quien = r => `<span class="muted sm rs-quien">${esc(nc(r.func_id) || r.responsable || '')}</span>`;
  const lista = l => l.length ? l.map(r => tarjeta(r, quien(r) + botones(r))).join('') : '<p class="muted">Sin reservas.</p>';
  let cuerpo;
  if (st.gTab === 'hoy') cuerpo = `<div class="card"><h3>${fechaR(h)}</h3>${lista(rs.filter(r => r.fecha === h).sort(ord))}</div>`;
  else if (st.gTab === 'semana') {
    const nav = `<div class="datenav"><button class="ibtn" data-a="rs-gsem" data-n="-7" aria-label="Semana anterior">${ic('left')}</button><button class="pill" data-a="rs-gsem" data-n="0">${L.fechaCorta(st.gLunes)} – ${L.fechaCorta(L.addDias(st.gLunes, 4))}</button><button class="ibtn" data-a="rs-gsem" data-n="7" aria-label="Semana siguiente">${ic('right')}</button></div>`;
    cuerpo = `<div class="card"><div class="ch">${nav}</div>${[0, 1, 2, 3, 4].map(i => { const f = L.addDias(st.gLunes, i), l = rs.filter(r => r.fecha === f).sort(ord); return `<h4>${fechaR(f)}</h4>${l.length ? l.map(r => tarjeta(r, quien(r) + botones(r))).join('') : '<p class="muted sm">Sin reservas.</p>'}`; }).join('')}</div>`;
  }
  else if (st.gTab === 'pend') cuerpo = `<div class="card"><h3>Por resolver</h3><p class="muted sm">Reservas en espera de aprobación y anulaciones pedidas por los docentes.</p>${lista(pend)}</div>`;
  else cuerpo = `<div class="card"><h3>Equipos de hoy</h3><p class="muted sm">Marca la entrega y la devolución de los recursos (carros de computadores, etc.).</p>${lista(rs.filter(r => r.fecha === h && conEquipo(r) && estadoDe(r) === 'ACTIVA').sort(ord))}
    <h4>Prestados sin devolver</h4>${lista(rs.filter(r => r.prestamo === 'PRESTADO' && r.fecha < h).sort(ord))}</div>`;
  const tit = S.soloReservas() ? 'Mi espacio' : 'Gestión de espacios';
  if (!esps.length) return head(tit, '') + (pills || '') + `<div class="empty card"><p>No tienes espacios reservables a cargo.</p></div>`;
  return head(tit, esps.length === 1 ? esc(esps[0].nombre) : `${esps.length} espacios`, `<a class="btn" href="#${S.soloReservas() ? 'reservar' : 'reservas'}" data-a="rs-tab" data-v="reservar">${ic('plus')} Reservar a nombre de alguien</a>`) + (pills || '') +
    (esps.length > 1 ? `<div class="pills scroll"><button class="pill ${!st.gEsp ? 'on' : ''}" data-a="rs-gesp" data-v="">Todos</button>${esps.map(e => `<button class="pill ${st.gEsp === e.id ? 'on' : ''}" data-a="rs-gesp" data-v="${esc(e.id)}">${esc(e.nombre)}</button>`).join('')}</div>` : '') +
    `<div class="pills">${tabs.map(([k, n]) => `<button class="pill ${st.gTab === k ? 'on' : ''}" data-a="rs-gtab" data-v="${k}">${n}</button>`).join('')}</div>${cuerpo}`;
}

// ============ TODAS LAS RESERVAS (UTP / Dirección) + reglas ============
const REGLAS = [['dias_max', 'Días hacia adelante que se puede reservar', 'number'], ['excepciones', 'Sin límite semanal (nombres o IDs, separados por coma)', 'personas'],
  ['aprobacion_previa', 'Espacios que requieren aprobación del encargado', 'espacios'], ['limite_compartido', 'Límite compartido (RECURSO>ESPACIO, separados por coma)', 'text']];
export function vTodas(head, pills) {
  vigilar(false);
  if (!st.fDesde) st.fDesde = L.addDias(hoy(), -7);
  const filtro = r => (!st.fEsp || r.espacio_id === st.fEsp) && r.fecha >= st.fDesde && (st.fEst === 'TODAS' || (st.fEst === 'VIGENTES' ? vigente(r) : estadoDe(r) === st.fEst));
  const rs = all('reservas').filter(filtro).sort((a, b) => a.fecha.localeCompare(b.fecha) || L.tmin(a.ini) - L.tmin(b.ini));
  const estOpts = [['VIGENTES', 'Vigentes'], ['TODAS', 'Todas']].concat(Object.entries(RR.ESTADOS));
  const espOpts = [['', 'Todos los espacios']].concat(all('espacios').filter(e => all('reservas').some(r => r.espacio_id === e.id) || RR.reservable(e)).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es', { numeric: true })).map(e => [e.id, e.nombre]));
  const sel = (c, opts, v) => `<select data-c="${c}">${opts.map(([k, n]) => `<option value="${esc(k)}" ${k === v ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>`;
  const tabla = `<div class="card nopad"><div class="tbar rs-fil">${sel('rs-fesp', espOpts, st.fEsp)}${sel('rs-fest', estOpts, st.fEst)}<label class="muted sm">Desde <input type="date" data-c="rs-fdesde" value="${esc(st.fDesde)}"></label><span class="grow"></span><span class="muted sm">${rs.length} reserva${rs.length === 1 ? '' : 's'}</span></div>
    <div class="scrollx"><table class="tbl"><thead><tr><th>Fecha</th><th>Horario</th><th>Espacio</th><th>Curso</th><th>Responsable</th><th>Actividad</th><th>Estado</th></tr></thead><tbody>${rs.slice(0, 400).map(r => `<tr><td>${fechaR(r.fecha)}</td><td>${esc(modTxt(r))}</td><td>${esc(nomEsp(r.espacio_id) || r.lugar_original)}</td><td>${esc(r.curso_id || r.grupo || '')}</td><td>${esc(nc(r.func_id) || r.responsable || '')}</td><td>${esc([r.asignatura, r.actividad].filter(Boolean).join(' · '))}</td><td>${tagEst(r)}</td></tr>`).join('') || '<tr><td colspan="7" class="muted">Sin reservas con estos filtros.</td></tr>'}</tbody></table></div></div>`;
  const reglas = Object.fromEntries(all('reglas').map(r => [r.id, r.valor || '']));
  const editarReglas = S.esAdmin() ? `<div class="card"><h3>Reglas de reserva</h3><p class="muted sm">Los espacios que se pueden reservar, su límite semanal y sus encargados se definen en <a href="#config" data-a="cfg" data-v="espacios">Ajustes → Espacios</a>. Las reglas las aplica el servidor en cada reserva.</p>
    <form class="form" data-form="rs-reglas">${REGLAS.map(([k, n, t]) => {
      const v = reglas[k] || (k === 'dias_max' ? '21' : '');
      if (t === 'espacios') return `<div class="fld"><label>${esc(n)}</label><div class="chips">${reservables().map(e => `<label class="chk-chip"><input type="checkbox" data-regla-esp="${esc(e.id)}" ${RR.lista(v).includes(e.id) ? 'checked' : ''}><span>${esc(e.nombre)}</span></label>`).join('') || '<span class="muted sm">No hay espacios reservables.</span>'}</div></div>`;
      if (t === 'personas') return campos([{ k, label: n, max: 1500, list: 'dl-func' }], { [k]: RR.lista(v).map(x => nc(x)).join(', ') });
      return campos([{ k, label: n, type: t === 'number' ? 'number' : 'text', w: t === 'number' ? 'half' : '' }], { [k]: v });
    }).join('')}</form><div class="row"><span class="grow"></span><button class="btn dark" data-a="rs-reglas">Guardar reglas</button></div></div>` : '';
  return head('Reservas', 'Todas las reservas de espacios') + (pills || '') + tabla + editarReglas;
}
function guardarReglas() {
  if (!S.esAdmin()) return;
  const f = $('[data-form=rs-reglas]'), o = leerForm(f), dias = parseInt(o.dias_max, 10);
  if (!(dias >= 0 && dias <= 366)) return toast('Los días deben estar entre 0 y 366', 'err');
  const exc = RR.lista(o.excepciones).map(n => L.idPersona(n)), malos = exc.filter(x => !L.esIdF(x));
  if (malos.length) return toast('No encontré en la nómina: ' + malos.join(', '), 'err');
  const comp = RR.lista(o.limite_compartido); if (comp.some(x => !/^[^>]+>[^>]+$/.test(x))) return toast('Límite compartido: usa RECURSO>ESPACIO', 'err');
  const val = { dias_max: String(dias), excepciones: exc.join(','), aprobacion_previa: [...f.querySelectorAll('[data-regla-esp]:checked')].map(i => i.dataset.reglaEsp).join(','), limite_compartido: comp.join(',') };
  for (const [k, n] of REGLAS) { const prev = get('reglas', k) || {}; if ((prev.valor || '') !== val[k] || !prev.id) S.put('reglas', { ...prev, id: k, valor: val[k], descripcion: prev.descripcion || n }); }
  toast('Reglas guardadas', 'ok');
}

// ============ acciones ============
async function cambiar(accion, id, extra, ok) {
  try { const r = await S.llamarAccion(accion, { id, ...(extra || {}) }); toast(ok || r.mensaje || 'Listo', 'ok'); }
  catch (e) { toast(e.message, 'err'); }
  pedir();
}
function confirmar(btn, accion) { // segundo toque para acciones que no se deshacen
  if (!btn.dataset.ok) { btn.dataset.ok = 1; const t = btn.textContent; btn.textContent = '¿Seguro? Toca de nuevo'; setTimeout(() => { if (btn.isConnected) { delete btn.dataset.ok; btn.textContent = t; } }, 3500); return; }
  cambiar(accion, btn.dataset.id);
}
function mVer(id) {
  const r = get('reservas', id);
  if (!r) return toast('Esta reserva es tuya: la verás en «Mis reservas» al sincronizar.');
  modal('Tu reserva', tarjeta(r), ['ACTIVA', 'ESPERA'].includes(estadoDe(r)) && r.fecha >= hoy() ? `<span class="grow"></span><button class="btn" data-a="rs-anular-pedir" data-id="${esc(r.id)}">${estadoDe(r) === 'ESPERA' ? 'Anular' : 'Pedir anulación'}</button>` : '');
}
export const ACCIONES = {
  'rs-tab': el => { st.tab = el.dataset.v; },
  'rs-esp': el => { if (st.esp !== el.dataset.v) { st.esp = el.dataset.v; st.sel = null; st.disp = null; } },
  'rs-sem': el => { const n = +el.dataset.n; st.lunes = n ? L.addDias(st.lunes, n) : L.lunesDe(habil(hoy())); st.sel = null; },
  'rs-recargar': () => cargar(true),
  'rs-sel': el => seleccionar(el.dataset.f, el.dataset.c),
  'rs-limpiar': () => { st.sel = null; },
  'rs-continuar': () => mConfirmar(),
  'rs-reservar': el => reservar(el),
  'rs-ver': el => mVer(el.dataset.id),
  'rs-anular-pedir': el => { cerrarModal(); cambiar('pedirAnulacion', el.dataset.id).then(() => cargar(true)); },
  'rs-aprobar': el => cambiar('aprobar', el.dataset.id),
  'rs-rechazar': el => confirmar(el, 'rechazar'),
  'rs-anular': el => confirmar(el, 'anular'),
  'rs-prestar': el => cambiar('marcarPrestamo', el.dataset.id, { valor: 'PRESTADO' }),
  'rs-devolver': el => cambiar('marcarPrestamo', el.dataset.id, { valor: 'DEVUELTO' }),
  'rs-gtab': el => { st.gTab = el.dataset.v; }, 'rs-gesp': el => { st.gEsp = el.dataset.v; },
  'rs-gsem': el => { const n = +el.dataset.n; st.gLunes = n ? L.addDias(st.gLunes, n) : L.lunesDe(habil(hoy())); },
  'rs-reglas': () => guardarReglas()
};
/** Cambios en selectores; devuelve true si hay que redibujar. */
export function cambio(el) {
  const c = el.dataset && el.dataset.c;
  if (c === 'rs-jor') { st.jor = el.value; return true; }
  if (c === 'rs-yo') { st.yo = el.value; st.disp = null; st.clave = ''; return true; }
  if (c === 'rs-fesp') { st.fEsp = el.value; return true; }
  if (c === 'rs-fest') { st.fEst = el.value; return true; }
  if (c === 'rs-fdesde') { st.fDesde = el.value || L.addDias(hoy(), -7); return true; }
  return false;
}
