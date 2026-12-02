// Vista simplificada para docentes y asistentes: mi día, mi semana y pedir espacios.
// Los docentes reciben del servidor solo lo necesario (ver Code.gs) y solo pueden escribir sus propias reservas.
import * as S from './store.js';
import * as L from './logic.js';
import { esc, ic, toast } from './ui.js';

export function crear(c) {
  const { ui, head, navFecha, nc, materia, cursoCorto } = c, all = S.all, get = S.get;
  ui.pe = ui.pe || { esp: '', fecha: '', sel: [], form: {}, ok: '' };

  // ---------- quién soy ----------
  const miId = () => {
    if (S.estado.rol === 'docente') return S.estado.yo || '';
    if (ui.verComo) return ui.verComo;
    const em = String(S.estado.email || '').toLowerCase();
    return S.estado.yo || (em && (all('funcionarios').find(f => String(f.email || '').toLowerCase() === em) || {}).id) || '';
  };
  const selectorVerComo = () => S.esDocente() ? '' : `<div class="card sel flat dc-prev"><span class="tag blue">Vista previa</span><div class="fld grow"><label for="vc">Ver como</label><select id="vc" data-c="ver-como"><option value="">— Elige a una persona —</option>${all('funcionarios').slice().sort((a, b) => L.porApellido(a.nombre, b.nombre)).map(f => `<option value="${esc(f.id)}" ${f.id === miId() ? 'selected' : ''}>${esc(nc(f.nombre))}</option>`).join('')}</select></div><a class="btn" href="#hoy">Volver a la gestión</a></div>`;
  const sinFicha = () => `${selectorVerComo()}<div class="card empty"><h2>${S.esDocente() ? 'Tu cuenta aún no está vinculada' : 'Elige a una persona'}</h2><p>${S.esDocente() ? 'Pide a la Jefatura de UTP que agregue tu correo institucional a la nómina para ver tu horario y pedir espacios.' : 'Selecciona a quién quieres ver para previsualizar su vista.'}</p></div>`;

  // ---------- helpers ----------
  const misCursos = me => [...new Set(all('bloques').filter(b => b.func_id === me && b.tipo === 'CLASE' && b.curso_id).map(b => b.curso_id))];
  const porIni = (a, b) => L.tmin(a.ini) - L.tmin(b.ini);
  /** Une bloques seguidos iguales (2 horas de la misma clase = un solo tramo). */
  function tramos(bs) {
    const out = [];
    for (const b of bs.slice().sort(porIni)) {
      const t = out[out.length - 1];
      if (t && t.tipo === b.tipo && (t.curso_id || '') === (b.curso_id || '') && String(t.detalle || '').trim() === String(b.detalle || '').trim() && (t.sala_id || '') === (b.sala_id || '') && L.tmin(b.ini) <= L.tmin(t.fin) + 15) { t.fin = L.tmin(b.fin) > L.tmin(t.fin) ? b.fin : t.fin; continue; }
      out.push({ ...b });
    }
    return out;
  }
  const titulo = b => b.tipo === 'CLASE' ? `${b.curso_id ? cursoCorto(b.curso_id) + ' · ' : ''}${materia(b)}` : `${(L.TIPOS[b.tipo] || {}).n || b.tipo}${b.curso_id ? ' · ' + cursoCorto(b.curso_id) : ''}`;
  const hoyF = () => L.hoy();

  function actividadesDia(f, cursos) {
    const evs = L.eventosDe(f), mias = e => cursos.some(id => { const cu = get('cursos', id); return cu && L.eventoAfectaCurso(e, cu); });
    const lista = evs.map(e => ({ e, mia: mias(e) })).sort((x, y) => (y.mia ? 1 : 0) - (x.mia ? 1 : 0));
    return lista.length ? `<ul class="dc-ev">${lista.map(({ e, mia }) => `<li class="${L.esEspecial(e) ? 'esp' : ''} ${mia ? 'mia' : ''}"><b>${esc(e.hora || (e.jornada === 'TARDE' ? 'Tarde' : e.jornada === 'MANANA' ? 'Mañana' : 'Todo el día'))}</b> ${esc(e.titulo)}${mia ? ' <span class="tag blue">tus cursos</span>' : ''}${e.espacio_id ? `<small>${esc(L.nombreEspacio(e.espacio_id))}</small>` : ''}</li>`).join('')}</ul>` : '<p class="muted sm">Sin actividades registradas.</p>';
  }

  // ---------- MI DÍA ----------
  function vMiDia() {
    const me = miId(); if (!me) return head('Mi día', '', navFecha(1, 'Hoy')) + sinFicha();
    const f = ui.fecha, d = L.dow(f), w = L.semanaDe(f), p = get('funcionarios', me) || {}, cs = misCursos(me);
    const bs = tramos(all('bloques').filter(b => b.func_id === me && +b.dia === d && b.tipo !== 'COLACION'));
    const res = all('reservas').filter(r => r.fecha === f && r.func_id === me).sort(porIni);
    const cubre = []; for (const a of L.ausenciasDe(f)) for (const x of L.tramos(a, f)) if (L.idPersona(x.cubre) === me) cubre.push({ a, x });
    const sus = L.suspensionesDe(f).filter(x => String(x.cursos).split(',').some(k => cs.includes(k.trim())));
    const cum = L.cumplesEntre(f, f);
    return head(f === hoyF() ? 'Mi día' : L.DIAS[d], `${L.fechaLarga(f)} · ${esc(nc(p.nombre))}`, navFecha(1, f === hoyF() ? 'Hoy' : 'Ir a hoy')) + selectorVerComo() + (d > 5 ? '<div class="card empty"><p>Fin de semana.</p></div>' : `
      ${sus.length ? `<div class="alert blue">${ic('alert')}<div><b>Sin clases hoy:</b> ${sus.map(x => esc(String(x.cursos).split(',').filter(k => cs.includes(k.trim())).map(k => cursoCorto(k.trim())).join(', ') + (x.motivo ? ' (' + x.motivo + ')' : ''))).join(' · ')}</div></div>` : ''}
      ${cubre.length ? `<div class="card dc-cubre"><h3>Hoy cubres a otro docente</h3>${cubre.map(({ a, x }) => `<div class="md-it g-rojo"><b>${x.ini}–${x.fin}</b><div><strong>${esc(x.b.curso_id ? cursoCorto(x.b.curso_id) : x.b.detalle || '')} · ${esc(materia(x.b))}</strong><small>en lugar de ${esc(nc(a.func_id || a.nombre))} · ${esc(L.nombreEspacio(x.b.sala_id) || 'sala por definir')}</small>${x.nota ? `<small><b>Nota:</b> ${esc(x.nota)}</small>` : ''}</div></div>`).join('')}</div>` : ''}
      <div class="grid2w"><div class="card"><h3>Mi horario</h3>${bs.length ? bs.map(b => { const T = L.TIPOS[b.tipo] || {}, sin = b.tipo === 'CLASE' && L.cursoSinClases(b.curso_id, f, b.ini, b.fin); return `<div class="md-it ${T.k || ''} ${sin ? 'sin' : ''}"><b>${b.ini}–${b.fin}</b><div><strong>${esc(titulo(b))}</strong><small>${sin ? 'Curso sin clases · ' : ''}${esc(L.nombreEspacio(b.sala_id) || '')}</small></div></div>`; }).join('') : '<p class="muted">No tienes horas registradas este día.</p>'}
        ${res.length ? `<h4>Mis reservas de espacios</h4>${res.map(r => `<div class="md-it pink"><b>${r.ini}–${r.fin}</b><div><strong>${esc(L.nombreEspacio(r.espacio_id) || r.lugar_original)}</strong><small>${esc([r.curso_id && cursoCorto(r.curso_id), r.actividad || r.asignatura].filter(Boolean).join(' · '))}</small></div></div>`).join('')}` : ''}</div>
      <div class="col"><div class="card"><h3>Actividades del día</h3>${actividadesDia(f, cs)}${cum.length ? `<h4>🎂 Cumpleaños</h4><div class="chips">${cum.map(k => `<span class="chip cum">${esc(nc(k.func_id || k.nombre))}</span>`).join('')}</div>` : ''}</div>
        <div class="card"><h3>¿Necesitas un espacio?</h3><p class="muted sm">Sala de computación, gimnasio, biblioteca y más: elige el día y los bloques libres.</p><a class="btn dark wide" href="#pedir">${ic('pin')} Pedir espacio</a></div></div></div>`);
  }

  // ---------- MI SEMANA ----------
  function vMiSemana() {
    const me = miId(); if (!me) return head('Mi semana', '', navFecha(7, 'Semana actual')) + sinFicha();
    const l = c.lunes(), w = L.semanaDe(l), p = get('funcionarios', me) || {}, cs = misCursos(me), bs = all('bloques').filter(b => b.func_id === me && b.tipo !== 'COLACION');
    const usados = new Set(bs.map(b => L.bloqueDe(b.ini, b.fin))), rows = L.BLOQUES.filter(r => usados.has(r.c) || (r.c !== 'M8' && r.c !== 'T7'));
    const m = {}; for (const b of bs) { const k = L.bloqueDe(b.ini, b.fin); if (k) (m[k + '|' + b.dia] = m[k + '|' + b.dia] || []).push(b); }
    const res = all('reservas').filter(r => r.func_id === me);
    let g = `<div class="hg"><div class="hg-c"></div>${[1, 2, 3, 4, 5].map(d => `<div class="hg-d ${L.addDias(l, d - 1) === hoyF() ? 'today' : ''}"><b>${L.DIAS[d]}</b><span>${L.fechaCorta(L.addDias(l, d - 1))}</span></div>`).join('')}`;
    for (const r of rows) {
      g += `<div class="hg-b"><b>${r.c}</b><small>${r.i}<br>${r.f}</small></div>`;
      for (let d = 1; d <= 5; d++) {
        const f = L.addDias(l, d - 1), cel = (m[r.c + '|' + d] || []).sort((a, b) => (a.tipo === 'CLASE' ? 0 : 1) - (b.tipo === 'CLASE' ? 0 : 1));
        const rs = res.filter(x => x.fecha === f && L.tmin(x.ini) < r.b && L.tmin(x.fin) > r.a);
        g += `<div class="hg-cell">${cel.map(b => { const T = L.TIPOS[b.tipo] || L.TIPOS.GESTION, sin = b.tipo === 'CLASE' && L.cursoSinClases(b.curso_id, f, b.ini, b.fin);
          return `<div class="hb ${T.k} ${sin ? 'aus' : ''}" title="${esc(T.n + ' · ' + b.ini + '–' + b.fin)}"><b>${esc(b.curso_id ? cursoCorto(b.curso_id) : T.n)}</b><small>${esc(b.tipo === 'CLASE' ? materia(b) : b.detalle || '')}${sin ? ' · sin clases' : ''}</small></div>`; }).join('')}${rs.map(x => `<div class="hb pink mini"><b>Reserva</b><small>${esc(L.nombreEspacio(x.espacio_id) || x.lugar_original || '')}</small></div>`).join('')}</div>`;
      }
    }
    g += '</div>';
    const dias = [1, 2, 3, 4, 5].map(d => { const f = L.addDias(l, d - 1), ev = L.eventosDe(f); return `<div class="dc-dia"><h4>${L.DIAS[d]} ${L.fechaCorta(f)}</h4>${ev.length ? `<ul class="dc-ev">${ev.map(e => `<li class="${L.esEspecial(e) ? 'esp' : ''}"><b>${esc(e.hora || '')}</b> ${esc(e.titulo)}</li>`).join('')}</ul>` : '<p class="muted sm">—</p>'}</div>`; }).join('');
    return head('Mi semana', `${L.etiquetaSemana(w)} · ${L.fechaCorta(l)} al ${L.fechaCorta(L.addDias(l, 4))} · ${esc(nc(p.nombre))}`, navFecha(7, 'Semana actual')) + selectorVerComo() +
      `<div class="card nopad scrollx">${g}</div><div class="card"><h3>Actividades de la semana</h3><div class="dc-sem">${dias}</div></div>`;
  }

  // ---------- PEDIR ESPACIO ----------
  const bloqueDe = cod => L.BLOQUES.find(b => b.c === cod);
  function rangoSel() {
    const bl = ui.pe.sel.map(bloqueDe).filter(Boolean).sort((a, b) => a.a - b.a); if (!bl.length) return null;
    for (let i = 1; i < bl.length; i++) if (bl[i].a > bl[i - 1].b + 15) return { error: 'Los bloques elegidos no son seguidos: haz una reserva por tramo.' };
    return { ini: bl[0].i, fin: bl[bl.length - 1].f, bl };
  }
  function vPedir() {
    const me = miId(), esps = L.espaciosReservables(), f = ui.fecha, pe = ui.pe;
    if (pe.fecha !== f) { pe.fecha = f; pe.sel = []; pe.ok = ''; }
    if (!esps.some(e => e.id === pe.esp)) { pe.esp = (esps[0] || {}).id || ''; pe.sel = []; }
    if (!me) return head('Pedir espacio', '', navFecha(1, 'Hoy')) + sinFicha();
    const esp = get('espacios', pe.esp), pasada = f < hoyF(), finde = L.dow(f) > 5;
    const ocu = esp ? L.ocupacionEspacio(esp.id, f, { yo: me }) : [];
    const filas = L.BLOQUES.map(b => { const o = ocu.filter(x => x.a < b.b && x.b > b.a); return { b, o, libre: !o.length && !pasada && !finde, mia: o.some(x => x.mia) }; });
    const r = rangoSel(), sel = new Set(pe.sel), cs = misCursos(me), fm = pe.form || {};
    const form = r && !r.error ? `<div class="card pe-form"><h3>Datos de la reserva</h3><p><b>${esc(esp.nombre)}</b> · ${esc(L.DIAS[L.dow(f)])} ${L.fechaCorta(f)} · <b>${r.ini}–${r.fin}</b></p>
      <div class="fld"><label for="pe_curso">Curso</label><select id="pe_curso" data-pe="curso"><option value="">— Elige el curso —</option>${cs.length ? `<optgroup label="Mis cursos">${cs.map(k => `<option value="${esc(k)}" ${fm.curso === k ? 'selected' : ''}>${esc(k)}</option>`).join('')}</optgroup>` : ''}<optgroup label="Otros cursos">${c.cursosOrd().filter(k => !cs.includes(k.id)).map(k => `<option value="${esc(k.id)}" ${fm.curso === k.id ? 'selected' : ''}>${esc(k.id)}</option>`).join('')}</optgroup><option value="__grupo" ${fm.curso === '__grupo' ? 'selected' : ''}>Otro grupo (electivo, taller, reunión…)</option></select></div>
      ${fm.curso === '__grupo' ? `<div class="fld"><label for="pe_grupo">Grupo</label><input id="pe_grupo" data-inline="1" data-pe="grupo" maxlength="60" value="${esc(fm.grupo || '')}" placeholder="Ej.: Electivo 3, Taller de teatro"></div>` : ''}
      <div class="fld"><label for="pe_asig">Asignatura</label><input id="pe_asig" data-inline="1" data-pe="asig" maxlength="60" value="${esc(fm.asig || '')}" placeholder="Ej.: Lenguaje"></div>
      <div class="fld"><label for="pe_act">¿Qué van a hacer?</label><input id="pe_act" data-inline="1" data-pe="act" maxlength="120" value="${esc(fm.act || '')}" placeholder="Ej.: Elaboración de disertación"></div>
      <div class="fld"><label for="pe_rec">Recursos que necesitas (opcional)</label><input id="pe_rec" data-inline="1" data-pe="rec" maxlength="120" value="${esc(fm.rec || '')}" placeholder="Ej.: 20 Chromebooks, proyector"></div>
      ${pe.aviso ? `<div class="alert pink">${ic('alert')}<div><b>Estás ocupado/a en ese horario</b><ul class="ocup-l">${pe.aviso.map(x => `<li>${esc(x)}</li>`).join('')}</ul><small>Si quieres reservar igual, vuelve a pulsar el botón.</small></div></div>` : ''}
      <button class="btn dark wide" data-a="pe-reservar">${ic('check')} Reservar</button></div>` : (r && r.error ? `<div class="alert pink">${ic('alert')}<div>${esc(r.error)}</div></div>` : '');
    const mias = all('reservas').filter(x => x.func_id === me && x.fecha >= hoyF()).sort((a, b) => (a.fecha + a.ini).localeCompare(b.fecha + b.ini));
    return head('Pedir espacio', 'Elige el día, el espacio y los bloques que necesitas', navFecha(1, 'Hoy')) + selectorVerComo() +
      (esps.length ? `<div class="pills scroll">${esps.sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')).map(e => `<button class="pill ${e.id === pe.esp ? 'on' : ''}" data-a="pe-esp" data-v="${esc(e.id)}">${esc(e.nombre)}</button>`).join('')}</div>` : '<div class="card empty"><p>La Jefatura de UTP aún no habilitó espacios para pedir.</p></div>') +
      (esp ? `<div class="card nopad"><div class="pe-tab">${pasada ? '<p class="pe-nota">Esa fecha ya pasó.</p>' : finde ? '<p class="pe-nota">Elige un día de lunes a viernes.</p>' : ''}${filas.map(({ b, o, libre, mia }) => `<div class="pe-row ${sel.has(b.c) ? 'on' : ''} ${libre ? '' : 'oc'}"><span class="pe-b"><b>${b.c}</b> ${b.i}–${b.f}</span>${libre ? `<button class="pe-bt" data-a="pe-sel" data-c="${b.c}" aria-pressed="${sel.has(b.c)}">${sel.has(b.c) ? '✓ Elegido' : 'Libre · elegir'}</button>` : `<span class="pe-oc ${mia ? 'mia' : ''}">${esc(o.map(x => x.txt).join(' · ') || '—')}</span>${o.some(x => x.mia && x.id) ? `<button class="pe-bt anular" data-a="pe-del" data-id="${esc(o.find(x => x.mia && x.id).id)}">${ui.pe.conf === o.find(x => x.mia && x.id).id ? '¿Anular? Toca de nuevo' : 'Anular'}</button>` : ''}`}</div>`).join('')}</div></div>` : '') +
      form + `<div class="card"><h3>Mis reservas próximas</h3>${mias.length ? mias.map(x => `<div class="md-it pink"><b>${L.fechaCorta(x.fecha)} ${x.ini}–${x.fin}</b><div><strong>${esc(L.nombreEspacio(x.espacio_id) || x.lugar_original)}</strong><small>${esc([x.curso_id && cursoCorto(x.curso_id), x.grupo, x.actividad || x.asignatura].filter(Boolean).join(' · '))}</small></div><button class="btn sm" data-a="pe-del" data-id="${esc(x.id)}">${ui.pe.conf === x.id ? '¿Anular? Toca de nuevo' : 'Anular'}</button></div>`).join('') : '<p class="muted sm">No tienes reservas próximas.</p>'}</div>`;
  }

  // ---------- acciones ----------
  const acciones = {
    'pe-esp': el => { ui.pe.esp = el.dataset.v; ui.pe.sel = []; ui.pe.aviso = null; },
    'pe-sel': el => { const k = el.dataset.c, i = ui.pe.sel.indexOf(k); if (i >= 0) ui.pe.sel.splice(i, 1); else ui.pe.sel.push(k); ui.pe.aviso = null; },
    'pe-del': el => {
      const id = el.dataset.id; // confirmación en dos toques (la pantalla se redibuja entre ellos, por eso el estado vive en la vista)
      if (ui.pe.conf !== id) { ui.pe.conf = id; clearTimeout(ui.pe.tConf); ui.pe.tConf = setTimeout(() => { ui.pe.conf = ''; c.redibujar && c.redibujar(); }, 4000); return; }
      ui.pe.conf = ''; clearTimeout(ui.pe.tConf);
      const r = get('reservas', id); if (!r || (S.esDocente() && r.func_id !== S.estado.yo)) return; S.del('reservas', r.id); toast('Reserva anulada', 'ok');
    },
    'pe-reservar': () => {
      const me = miId(), pe = ui.pe, f = ui.fecha, r = rangoSel(), fm = pe.form || {};
      if (!me || !r || r.error) return;
      if (!fm.curso) return toast('Elige el curso', 'err'); if (fm.curso === '__grupo' && !String(fm.grupo || '').trim()) return toast('Escribe el nombre del grupo', 'err'); if (!String(fm.act || '').trim()) return toast('Cuéntanos qué van a hacer', 'err');
      const libre = L.choqueEspacio(pe.esp, f, r.ini, r.fin, { yo: me }); // nadie más puede haberlo tomado mientras tanto
      if (libre.length) { pe.sel = []; return toast('Ese horario ya no está libre: ' + libre[0], 'err'); }
      const mios = L.conflictosPersona(me, f, r.ini, r.fin), firma = mios.join('|');
      if (mios.length && pe.ok !== firma) { pe.ok = firma; pe.aviso = mios; return; }
      const p = get('funcionarios', me) || {};
      S.put('reservas', { id: 'RS-' + f + '-' + r.ini.replace(':', '') + '-' + pe.esp.slice(-8) + '-' + S.uid('').slice(1, 6), fecha: f, ini: r.ini, fin: r.fin, espacio_id: pe.esp, curso_id: fm.curso === '__grupo' ? '' : fm.curso, grupo: fm.curso === '__grupo' ? String(fm.grupo).trim() : '',
        func_id: me, responsable: p.nombre || '', asignatura: String(fm.asig || '').trim(), actividad: String(fm.act).trim(), recursos: String(fm.rec || '').trim(), lugar_original: '', origen: 'SIG-UTP' });
      pe.sel = []; pe.form = {}; pe.aviso = null; pe.ok = ''; toast('Reserva guardada', 'ok');
    }
  };
  /** Guarda lo escrito en el formulario para que no se pierda al redibujar (elegir bloques, etc.). */
  const alEscribir = el => { if (el.dataset && el.dataset.pe) { ui.pe.form = ui.pe.form || {}; ui.pe.form[el.dataset.pe] = el.value; ui.pe.aviso = null; return el.dataset.pe === 'curso'; } return false; };
  return { vistas: { 'mi-dia': vMiDia, 'mi-semana': vMiSemana, pedir: vPedir }, acciones, alEscribir, miId };
}
