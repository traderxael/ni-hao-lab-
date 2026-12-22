// Pruebas del Tutor IA (plan por tiempo, sesión cronometrada, recordatorios, ICS).
// Corre con: node --test tests/   (DOM simulado con vm, sin dependencias)
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');

function mkEl(id) {
  const el = {
    id: id || '', children: [], style: {}, dataset: {}, hidden: false, value: '',
    textContent: '', _innerHTML: '',
    classList: {
      _s: new Set(),
      add(c) { this._s.add(c); },
      remove(c) { this._s.delete(c); },
      toggle(c, f) { if (f === undefined) f = !this._s.has(c); if (f) this._s.add(c); else this._s.delete(c); return f; },
      contains(c) { return this._s.has(c); }
    },
    setAttribute() {}, getAttribute() { return null; },
    appendChild(c) { this.children.push(c); return c; },
    removeChild() {}, remove() {},
    addEventListener() {}, removeEventListener() {},
    querySelector() { return mkEl(); },
    querySelectorAll() { return []; },
    focus() {}, click() {}, setPointerCapture() {},
    getBoundingClientRect() { return { left: 0, top: 0, width: 300, height: 300 }; },
    showModal() {}, close() {},
    getContext() {
      return {
        setTransform() {}, clearRect() {}, fillText() {}, stroke() {}, fill() {},
        beginPath() {}, moveTo() {}, lineTo() {}, setLineDash() {}, arc() {}, closePath() {},
        save() {}, restore() {}, translate() {}, scale() {}, drawImage() {}, fillRect() {},
        getImageData(x, y, w, h) { return { data: new Uint8ClampedArray(w * h * 4) }; }
      };
    }
  };
  Object.defineProperty(el, 'innerHTML', {
    get() { return this._innerHTML; },
    set(v) { this._innerHTML = String(v); }
  });
  return el;
}

function construirSandbox(timers) {
  const elementos = {};
  const sandbox = {
    console,
    URLSearchParams, Blob, Uint8ClampedArray,
    setTimeout(fn, ms) { const id = setTimeout(fn, ms); timers.add(id); return id; },
    clearTimeout(id) { timers.delete(id); clearTimeout(id); },
    setInterval(fn, ms) { const id = setInterval(fn, ms); timers.add(id); return id; },
    clearInterval(id) { timers.delete(id); clearInterval(id); },
    __notifs: []
  };
  sandbox.window = sandbox;
  sandbox.document = {
    getElementById(id) { return elementos[id] || (elementos[id] = mkEl(id)); },
    createElement(tag) { return mkEl('dyn-' + tag); },
    querySelectorAll() { return []; },
    querySelector() { return mkEl(); },
    addEventListener() {}, removeEventListener() {},
    documentElement: mkEl('html'),
    body: mkEl('body'),
    hidden: false,
    activeElement: { tagName: 'BODY', id: '' }
  };
  sandbox.localStorage = {
    _d: {},
    getItem(k) { return Object.prototype.hasOwnProperty.call(this._d, k) ? this._d[k] : null; },
    setItem(k, v) { this._d[k] = String(v); },
    removeItem(k) { delete this._d[k]; }
  };
  sandbox.navigator = { userAgent: 'node-test', platform: 'linux', maxTouchPoints: 0 };
  sandbox.location = { protocol: 'http:', host: '127.0.0.1', search: '', href: 'http://127.0.0.1/', reload() {} };
  sandbox.matchMedia = () => ({ matches: false, addEventListener() {}, addListener() {} });
  sandbox.addEventListener = () => {};
  sandbox.Notification = function (t, o) { sandbox.__notifs.push({ t, o }); };
  sandbox.Notification.permission = 'default';
  vm.createContext(sandbox);
  return sandbox;
}

const sleep = ms => new Promise(r => setTimeout(r, ms));

test('Tutor IA · planes, sesión cronometrada, recordatorios e ICS', async () => {
  const timers = new Set();
  const sb = construirSandbox(timers);
  const fallos = [];
  const A = (c, m) => { if (!c) fallos.push(m); console.log((c ? '  ok · ' : '  FAIL · ') + m); };

  const fuentes = ['vocab.js', 'cultura.js', 'store.js', 'app.js', 'tutor.js']
    .map(f => fs.readFileSync(path.join(root, f), 'utf8'));
  // Puente: expone los bindings léxicos (let/const) del ámbito del script
  const puente = '\n;globalThis.__X = {' +
    ' get S() { return S; }, set S(v) { S = v; },' +
    ' get lec() { return lec; }, set lec(v) { lec = v; },' +
    ' VOCAB, UNIDADES, TIPOS_TUTOR };';
  vm.runInContext(fuentes.join('\n;\n') + puente, sb, { filename: 'nihao-lab.js' });

  const X = sb.__X;

  // ---------- 1. Store: sección tutor normalizada ----------
  A(X.S.tutor && typeof X.S.tutor === 'object', 'store trae la sección tutor');
  A(Array.isArray(X.S.tutor.recordatorio.dias) && X.S.tutor.recordatorio.dias.length === 7, 'recordatorio con 7 días por defecto');
  A(Array.isArray(X.S.tutor.historial) && X.S.tutor.historial.length === 0, 'historial vacío al inicio');
  const viejo = JSON.parse(JSON.stringify(X.S));
  delete viejo.tutor;
  const normalizado = sb.normalizarStore(viejo);
  A(normalizado.tutor && normalizado.tutor.minutos === 10, 'guardado antiguo se normaliza con tutor por defecto');

  // ---------- 2. Planes por duración ----------
  const esperado = m => Math.max(6, Math.round(m * 60 / 48));
  [5, 10, 15, 20].forEach(m => {
    const p = sb.generarPlanTutor({ minutos: m });
    A(!!p, `plan de ${m} min generado`);
    A(p.palabras.length === esperado(m), `plan ${m} min → ${esperado(m)} ejercicios (obtuvo ${p.palabras.length})`);
    A(p.tipos.length === p.palabras.length, `plan ${m} min: tipos alineados`);
    A(p.tipos.every(t => X.TIPOS_TUTOR.includes(t)), `plan ${m} min: tipos válidos`);
    A(new Set(p.palabras).size === p.palabras.length, `plan ${m} min: sin palabras duplicadas`);
    A(sb.palabrasDelPlan(p).length === p.palabras.length, `plan ${m} min: palabras resolvibles en VOCAB`);
  });

  // ---------- 3. Plan enfocado en débiles ----------
  const alvo = X.VOCAB[0].hanzi;
  X.S.words[alvo] = { ok: 0, fail: 9, last: Date.now(), box: 1, due: 0 };
  const pf = sb.generarPlanTutor({ minutos: 5, focusDebiles: true });
  A(pf.palabras.includes(alvo), `focus débiles incluye la palabra más fallada (${alvo})`);

  // ---------- 4. Adaptativo: habilidad floja pesa más ----------
  X.S.games.quiz = { best: 0, played: 100, ok: 100 };
  X.S.games.tonos = { best: 0, played: 100, ok: 30 };
  const pesos = sb.pesosTipos();
  A(pesos.tono > pesos.quiz, 'la habilidad floja (tonos) pesa más que la fuerte (quiz)');
  A(sb.skillDebil() && sb.skillDebil().id === 'tonos', 'skillDebil detecta tonos');
  A(sb.mensajeCoach().length > 10, 'mensajeCoach devuelve diagnóstico');
  A(sb.consejoTutor().length > 10, 'consejoTutor devuelve consejo');

  // ---------- 5. Sesión completa (10 min, todo correcto) ----------
  sb.generarPlanTutor({ minutos: 10, focusDebiles: false });
  const xpAntes = X.S.xp;
  sb.empezarSesionTutor();
  A(X.lec && X.lec.tutor === true, 'empezarSesionTutor crea sesión con modo tutor');
  A(X.lec.queue.length === 13, 'sesión de 10 min tiene 13 ejercicios');
  A(X.lec.hearts === 3, 'arranca con 3 corazones');
  A(X.lec.tLimite === 10 * 60000, 'límite temporal = 10 min');
  const nQ = X.lec.queue.length;
  for (let i = 0; i < nQ; i++) sb.responderLeccion(true, null);
  await sleep(1900); // finLeccion se programa a +1500 ms
  A(X.S.tutor.sesiones === 1, 'sesión registrada en el historial');
  const h1 = X.S.tutor.historial[0];
  A(h1 && h1.pass === true && h1.pct === 100 && h1.ok === nQ && h1.total === nQ, 'historial: sesión completa 100%');
  A(X.S.tutor.plan && X.S.tutor.plan.hecha === true, 'el plan del día queda completado');
  A(!!X.S.achv.tutor1, 'logro 🤖 Tutor personal desbloqueado');
  const bonusEsperado = 10 + 10 + 15; // base + minutos + 3 estrellas
  A(X.S.xp - xpAntes === nQ * 10 + bonusEsperado, `XP: ${nQ * 10} por aciertos + ${bonusEsperado} bonus (obtuvo ${X.S.xp - xpAntes})`);

  // ---------- 6. Sesión que termina por tiempo ----------
  sb.empezarSesionTutor(); // plan hecho → genera uno nuevo
  A(X.lec && X.lec.tutor === true && !X.lec.fin, 'nueva sesión creada');
  X.lec.tLimite = 800; // tLimite es una DURACIÓN en ms: rest = tLimite - transcurrido
  await sleep(1700);
  A(X.S.tutor.sesiones === 2, 'segunda sesión registrada');
  A(X.S.tutor.historial[0].motivo === 'tiempo', 'historial marca motivo "tiempo"');
  A(X.lec && X.lec.fin === true, 'sesión marcada como finalizada');

  // ---------- 7. Salir de una sesión del tutor ----------
  sb.empezarSesionTutor();
  sb.salirLeccion();
  A(X.lec === null, 'salirLeccion limpia la sesión');

  // ---------- 7b. Sesión fallida (sin corazones): no completa el plan ni da bonus ----------
  sb.confirm = () => true;
  sb.setMinutosTutor(15);
  A(sb.planDeHoy() && sb.planDeHoy().minutos === 15 && sb.planDeHoy().hecha === false,
    'cambiar a 15 min regenera el plan aunque el anterior estuviera completado');
  A(sb.planDeHoy().palabras.length === esperado(15), 'el plan de 15 min trae sus ejercicios');
  delete X.S.achv.tutor10;
  const sesAntes = X.S.tutor.sesiones, xpF = X.S.xp;
  sb.empezarSesionTutor();
  for (let i = 0; i < 3; i++) sb.responderLeccion(false, null);
  await sleep(1900);
  const hf = X.S.tutor.historial[0];
  A(X.S.tutor.sesiones === sesAntes + 1 && hf.pass === false, 'sesión fallida registrada como corta');
  A(X.S.tutor.plan.hecha === false, 'el plan NO queda completado tras fallar');
  A(X.S.xp === xpF, `sin bonus de XP al fallar (obtuvo ${X.S.xp - xpF})`);
  A(typeof hf.seg === 'number' && hf.seg < 60 && hf.dur === 0, 'duración real en segundos, sin redondear a 1 min');
  A(sb.fmtDuracion(25) === '25 s' && sb.fmtDuracion(90) === '1 min 30 s', 'fmtDuracion formatea bien');
  sb.salirLeccion();

  // ---------- 8. Sesión rápida clásica intacta ----------
  sb.empezarSesion();
  A(X.lec && X.lec.unit === 'diaria' && !X.lec.tutor, 'empezarSesion rápida sigue funcionando');
  sb.salirLeccion();
  A(X.lec === null, 'salirLeccion de la sesión rápida limpia');

  // ---------- 9. Recordatorios ----------
  sb.__notifs.length = 0;
  sb.Notification.permission = 'granted';
  const r = X.S.tutor.recordatorio;
  r.on = true; r.hora = '00:00'; r.ultimoAviso = null; r.dias = [0, 1, 2, 3, 4, 5, 6];
  X.S.xpByDay = {};
  A(sb.recordatorioActivoAhora() === true, 'recordatorio activo a las 00:00');
  sb.chequearRecordatorio(false);
  A(sb.__notifs.length === 1, 'se dispara 1 notificación');
  sb.chequearRecordatorio(false);
  A(sb.__notifs.length === 1, 'no repite el aviso el mismo día');
  X.S.xpByDay[sb.diaLocal()] = 99999;
  r.ultimoAviso = null;
  sb.chequearRecordatorio(false);
  A(sb.__notifs.length === 1, 'con la meta cumplida no molesta');
  sb.chequearRecordatorio(true);
  A(sb.__notifs.length === 2, 'forzado sí avisa (botón de prueba)');
  const otroDia = (new Date().getDay() + 1) % 7;
  r.dias = [otroDia];
  r.ultimoAviso = null;
  A(sb.recordatorioActivoAhora() === false, 'día no seleccionado → inactivo');
  sb.chequearRecordatorio(false);
  A(sb.__notifs.length === 2, 'no avisa en días no seleccionados');
  r.dias = [new Date().getDay()];
  A(sb.recordatorioActivoAhora() === true, 'día seleccionado → activo');
  sb.Notification.permission = 'denied';
  r.ultimoAviso = null;
  sb.chequearRecordatorio(false);
  A(sb.__notifs.length === 2, 'permiso denegado → sin notificaciones');
  sb.Notification.permission = 'granted';

  // ---------- 10. Archivo .ics ----------
  r.dias = [0, 1, 2, 3, 4, 5, 6];
  const ics = sb.construirICS();
  A(ics.startsWith('BEGIN:VCALENDAR') && ics.includes('END:VCALENDAR'), 'ICS: estructura VCALENDAR');
  A(ics.includes('RRULE:FREQ=DAILY'), 'ICS: recurrencia diaria con 7 días');
  A(/DTSTART:\d{8}T\d{4}00/.test(ics), 'ICS: DTSTART flotante válido');
  A(ics.includes('BEGIN:VALARM') && ics.includes('TRIGGER:-PT0M'), 'ICS: alarma incluida');
  A(ics.includes('UID:nihao-lab-'), 'ICS: UID único');
  r.dias = [1, 2, 3, 4, 5];
  const ics2 = sb.construirICS();
  A(ics2.includes('RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR'), 'ICS: BYDAY laborable');
  r.dias = [0, 1, 2, 3, 4, 5, 6];

  // ---------- 11. Render de la vista ----------
  sb.renderTutor();
  const html = sb.document.getElementById('tutor-wrap').innerHTML;
  A(html.length > 800, 'renderTutor produce contenido (' + html.length + ' chars)');
  A(html.includes('Tu plan de hoy'), 'vista: tarjeta del plan');
  A(html.includes('Recordatorios'), 'vista: tarjeta de recordatorios');
  A(html.includes('Diagnóstico del tutor'), 'vista: diagnóstico');
  A(html.includes('Historial del tutor'), 'vista: historial');
  A(html.includes('5 min') && html.includes('20 min'), 'vista: opciones 5–20 min');
  A(html.includes('type="time"'), 'vista: selector de hora');
  A(html.includes('t-hist-row'), 'vista: filas del historial');

  // ---------- 12. Navegación ----------
  let ok = true;
  try { sb.showView('tutor'); sb.showView('menu'); sb.showView('ruta'); sb.showView('quiz'); }
  catch (e) { ok = false; console.error(e); }
  A(ok, 'showView funciona con la nueva vista y las existentes');

  timers.forEach(id => { clearTimeout(id); clearInterval(id); });
  if (fallos.length) throw new Error(fallos.length + ' fallo(s): ' + fallos.join(' | '));
  console.log('  · ' + 'Todas las assertions pasaron');
});