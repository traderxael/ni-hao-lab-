// ===== 🤖 Tutor IA de NiHao Lab =====
// Motor adaptativo 100% local (sin APIs ni claves): diagnostica tus puntos
// débiles, genera un plan diario de ejercicios con duración elegida por ti,
// ejecuta la sesión con cronómetro y te recuerda practicar cada día.

const TIPOS_TUTOR = ['quiz', 'escucha', 'pinyin', 'tono'];
const ETI_QIPO = { quiz: '✅ Quiz', escucha: '🔊 Escucha', pinyin: '⌨️ Pinyin', tono: '🔔 Tonos' };
const SKILLS_TUTOR = [
  { id: 'quiz', emoji: '✅', nombre: 'Quiz · lectura' },
  { id: 'escucha', emoji: '🔊', nombre: 'Escucha · oído' },
  { id: 'pinyin', emoji: '⌨️', nombre: 'Pinyin · escritura' },
  { id: 'tonos', emoji: '🔔', nombre: 'Tonos · oído' },
  { id: 'escribe', emoji: '✍️', nombre: 'Trazos · hànzì' },
  { id: 'pronuncia', emoji: '🎤', nombre: 'Pronuncia · voz' },
];
const MINUTOS_OPCIONES = [5, 10, 15, 20];
const DIAS_SEMANA = [
  { n: 1, c: 'L' }, { n: 2, c: 'M' }, { n: 3, c: 'X' }, { n: 4, c: 'J' },
  { n: 5, c: 'V' }, { n: 6, c: 'S' }, { n: 0, c: 'D' },
];

// ===== Diagnóstico adaptativo =====
function skillStats() {
  return SKILLS_TUTOR.map(s => {
    const acc = precision(s.id);
    const played = (S.games[s.id] || {}).played || 0;
    return { ...s, acc, played };
  });
}
function skillDebil() {
  const conDatos = skillStats().filter(s => s.played >= 5 && s.acc !== null);
  if (!conDatos.length) return null;
  return conDatos.reduce((min, s) => (s.acc < min.acc ? s : min), conDatos[0]);
}
function pesosTipos() {
  // La habilidad más floja recibe más ejercicios en el plan
  const accs = { quiz: precision('quiz'), escucha: precision('escucha'), pinyin: precision('pinyin'), tono: precision('tonos') };
  const pesos = {};
  Object.keys(accs).forEach(k => {
    const a = accs[k];
    pesos[k] = a === null ? 1 : 1 + Math.max(0, 0.75 - a) * 3;
  });
  return pesos;
}
function elegirTipos(n, pesos) {
  const claves = TIPOS_TUTOR;
  const total = claves.reduce((a, k) => a + pesos[k], 0);
  const tipos = [];
  for (let i = 0; i < n; i++) {
    let r = Math.random() * total;
    let elegido = claves[0];
    for (const k of claves) { r -= pesos[k]; if (r <= 0) { elegido = k; break; } }
    tipos.push(elegido);
  }
  return tipos;
}
function elegirPalabrasPlan(n, focusDebiles) {
  const base = pool();
  let elegidas = [];
  const ya = new Set();
  const add = lista => lista.forEach(w => { if (!ya.has(w.hanzi) && elegidas.length < n) { ya.add(w.hanzi); elegidas.push(w); } });
  if (focusDebiles) add(weakWords(base, Math.max(n * 2, 12)));
  const hoy = Date.now();
  add(base.filter(w => { const e = cajaEntry(w.hanzi); return e && e.due <= hoy; })); // debidas SRS
  add(srsPick(base, n * 2)); // débiles/falladas primero, luego inéditas (srsScore)
  return elegidas.slice(0, n);
}

// ===== Plan del día =====
function generarPlanTutor(opts) {
  opts = opts || {};
  const min = opts.minutos || S.tutor.minutos || 10;
  const focusDebiles = opts.focusDebiles !== undefined ? !!opts.focusDebiles : !!S.tutor.focusDebiles;
  const nEjer = Math.max(6, Math.round(min * 60 / 48)); // ~48 s por ejercicio
  const palabras = elegirPalabrasPlan(nEjer, focusDebiles);
  if (!palabras.length) return null;
  const tipos = elegirTipos(palabras.length, pesosTipos());
  const plan = {
    fecha: diaLocal(), minutos: min, focusDebiles,
    palabras: palabras.map(w => w.hanzi), tipos,
    creada: Date.now(), hecha: false
  };
  S.tutor.minutos = min;
  S.tutor.focusDebiles = focusDebiles;
  S.tutor.plan = plan;
  save();
  return plan;
}
function planDeHoy() {
  const p = S.tutor.plan;
  return (p && p.fecha === diaLocal() && Array.isArray(p.palabras) && p.palabras.length) ? p : null;
}
function palabrasDelPlan(plan) {
  return (plan.palabras || []).map(h => VOCAB.find(w => w.hanzi === h)).filter(Boolean);
}

// ===== Mensajes del coach (a partir de tus datos reales) =====
function mensajeCoach() {
  const partes = [];
  const goal = Math.max(1, Number(S.goal) || 50);
  const xpHoy = Number(S.xpByDay[diaLocal()] || 0);
  if (xpHoy >= goal) partes.push(`✅ Meta de hoy cumplida (${xpHoy} XP). Una sesión extra nunca viene mal 🐼`);
  else partes.push(`🎯 Te faltan ${goal - xpHoy} XP para tu meta de hoy.`);
  const deb = repasoDebido();
  if (deb > 0) partes.push(`🧠 ${deb} palabra${deb > 1 ? 's' : ''} toca${deb > 1 ? 'n' : ''} repasar hoy (repaso espaciado).`);
  const sd = skillDebil();
  if (sd) partes.push(`📉 Tu punto más flojo: ${sd.nombre} (${Math.round(sd.acc * 100)}%). El plan le da más ejercicios.`);
  if (S.racha > 0) partes.push(`🔥 Racha de ${S.racha} día${S.racha > 1 ? 's' : ''}.`);
  return partes.join(' · ');
}
function consejoTutor() {
  const sd = skillDebil();
  const deb = weakWords(pool(), 3);
  if (sd && sd.played >= 5) return `💡 Consejo del tutor: refuerza ${sd.nombre} (${Math.round(sd.acc * 100)}% de acierto).`;
  if (deb.length) return `💡 Consejo del tutor: tus palabras más falladas son ${deb.map(w => w.hanzi).join(', ')}.`;
  return '💡 Consejo del tutor: la constancia diaria vence a las maratones. Poco y cada día.';
}

// ===== Sesión con cronómetro (reutiliza el motor de lecciones) =====
function empezarSesionTutor() {
  let plan = planDeHoy();
  if (!plan || plan.hecha) plan = generarPlanTutor({}) || plan;
  const palabras = plan ? palabrasDelPlan(plan) : [];
  if (!palabras.length) { toastLogro('😅 No hay palabras disponibles con este filtro'); return; }
  lec = {
    unit: 'diaria', level: 0, tutor: true, plan,
    planMinutos: plan.minutos,
    queue: palabras.map((w, i) => ({ type: plan.tipos[i % plan.tipos.length], word: w })),
    idx: 0, hearts: corazonesInicio(), ok: 0,
    xpInicio: S.xp, tInicio: Date.now(), tLimite: plan.minutos * 60000, tTimer: null
  };
  showView('leccion');
  pintarLeccion();
  iniciarTimerTutor();
}
function iniciarTimerTutor() {
  if (!lec || !lec.tutor) return;
  clearInterval(lec.tTimer);
  pintarTimerTutor();
  lec.tTimer = setInterval(() => {
    if (!lec || !lec.tutor) { clearInterval(lec.tTimer); return; }
    const rest = lec.tLimite - (Date.now() - lec.tInicio);
    if (rest <= 0) { clearInterval(lec.tTimer); lec.tTimer = null; finLeccion(true, 'tiempo'); return; }
    pintarTimerTutor();
  }, 500);
}
function pintarTimerTutor() {
  const el = document.getElementById('lec-timer');
  if (!el || !lec || !lec.tutor) return;
  const rest = Math.max(0, lec.tLimite - (Date.now() - lec.tInicio));
  const m = Math.floor(rest / 60000), s = Math.floor(rest % 60000 / 1000);
  el.textContent = '⏱️ ' + m + ':' + String(s).padStart(2, '0');
  el.classList.toggle('warn', rest < 60000);
}

// ===== Registro de la sesión + resumen =====
function fmtDuracion(seg, minFallback) {
  if (seg === undefined || seg === null) return (minFallback || 0) + ' min';
  const m = Math.floor(seg / 60), s = seg % 60;
  return m ? (s ? `${m} min ${s} s` : `${m} min`) : `${s} s`;
}
function plural(n, uno, varios) { return n + ' ' + (n === 1 ? uno : varios); }
function registrarSesionTutor(pass, motivo) {
  const T = S.tutor;
  // Tiempo real en segundos (antes se redondeaba hacia arriba: 25 s contaban como 1 min)
  const durSeg = Math.max(0, Math.round((Date.now() - lec.tInicio) / 1000));
  const total = lec.queue.length, ok = lec.ok;
  const stars = !pass ? 0 : (lec.hearts === 3 ? 3 : 2);
  // Una sesión cortada por quedarse sin corazones no da bonus ni completa el plan
  const bonus = pass ? 10 + (T.minutos || 10) + stars * 5 : 0;
  T.sesiones = (T.sesiones || 0) + 1;
  if (T.segundosTotal === undefined) T.segundosTotal = (T.minutosTotal || 0) * 60; // migración
  T.segundosTotal += durSeg;
  T.minutosTotal = Math.floor(T.segundosTotal / 60);
  T.historial = T.historial || [];
  T.historial.unshift({
    ts: Date.now(), fecha: diaLocal(), ok, total,
    pct: total ? Math.round(ok / total * 100) : 0, dur: Math.floor(durSeg / 60), seg: durSeg, xp: bonus,
    pass: !!pass, motivo: motivo || null
  });
  T.historial = T.historial.slice(0, 12);
  if (pass && T.plan && T.plan.fecha === diaLocal()) T.plan.hecha = true;
  T.sesionesOk = (T.sesionesOk || 0) + (pass ? 1 : 0);
  save();
  if (bonus) addXP(bonus);
  if (pass) {
    addMonedas(6 + Math.round((T.minutos || 10) / 2) + stars * 2); confeti();
    maybeAchv('tutor1');
    if (T.sesionesOk >= 10) maybeAchv('tutor10');
  }
}
function pintarResumenTutor(pass, motivo) {
  const T = S.tutor;
  const minPlan = (lec && lec.planMinutos) || T.minutos || 10;
  registrarSesionTutor(pass, motivo); // suma el bonus ANTES de calcular el XP del resumen
  const h = T.historial && T.historial[0];
  const xpSesion = S.xp - (lec ? lec.xpInicio : S.xp);
  document.getElementById('lec-title').textContent = motivo === 'tiempo'
    ? `⏱️ ¡Tiempo cumplido! Sesión de ${minPlan} min`
    : pass ? `🤖 ¡Sesión del Tutor completada!` : '💔 ¡Sin corazones!';
  document.getElementById('lec-play').classList.add('hidden');
  document.getElementById('lec-input-wrap').classList.add('hidden');
  document.getElementById('lec-q').innerHTML =
    `<b>${pass ? '🎉' : '💪'}</b><br>` +
    `⏱️ ${h ? fmtDuracion(h.seg, h.dur) : minPlan + ' min'} · ✅ ${h ? h.ok : 0}/${h ? h.total : 0} (${h ? h.pct : 0}%) · ⭐ +${xpSesion} XP<br>` +
    `<small>${consejoTutor()}</small>`;
  document.getElementById('lec-opts').innerHTML =
    `<button class="btn primary" onclick="empezarSesionTutor()">▶ Otra sesión (${T.minutos || 10} min)</button>` +
    `<button class="btn ghost" onclick="showView('progreso')">📊 Progreso</button>` +
    `<button class="btn ghost" onclick="showView('tutor')">🤖 Tutor</button>`;
  document.getElementById('lec-feedback').textContent = '';
  actualizarMenu();
}

// ===== Recordatorios (notificaciones + calendario .ics) =====
function notifDisponible() { return 'Notification' in window; }
async function pedirPermisoNotif() {
  if (!notifDisponible()) return 'unsupported';
  if (Notification.permission === 'granted') return 'granted';
  if (Notification.permission === 'denied') return 'denied';
  try { return await Notification.requestPermission(); }
  catch (e) { return Notification.permission; }
}
async function mostrarNotificacion(titulo, cuerpo, tag) {
  const opts = {
    body: cuerpo, tag: tag || 'nihao-recordatorio',
    icon: 'icons/icon-192.png', badge: 'icons/icon-192.png',
    data: { url: './' }
  };
  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(titulo, opts);
        return true;
      }
    }
  } catch (e) { /* seguimos con el fallback */ }
  try { new Notification(titulo, opts); return true; } catch (e) { return false; }
}
function mensajeRecordatorio() {
  const goal = Math.max(1, Number(S.goal) || 50);
  const xpHoy = Number(S.xpByDay[diaLocal()] || 0);
  const deb = repasoDebido();
  if (deb > 0) return `🐼 ${deb} palabra${deb > 1 ? 's' : ''} te esperan + tu meta de ${goal} XP. ¡${S.tutor.minutos || 10} min y listo!`;
  if (xpHoy < goal) return `🐼 Mantén tu racha 🔥${S.racha}: te faltan ${goal - xpHoy} XP para la meta de hoy.`;
  return `🐼 ¡Meta cumplida! Una sesión extra de chino nunca viene mal 🔥${S.racha}`;
}
function recordatorioActivoAhora() {
  const r = S.tutor.recordatorio;
  if (!r.on) return false;
  const ahora = new Date();
  if (!r.dias.includes(ahora.getDay())) return false;
  const parts = String(r.hora || '20:00').split(':');
  const mins = ahora.getHours() * 60 + ahora.getMinutes();
  return mins >= (parseInt(parts[0], 10) || 0) * 60 + (parseInt(parts[1], 10) || 0);
}
function chequearRecordatorio(forzar) {
  try {
    const r = S.tutor.recordatorio;
    if (!r.on || !notifDisponible() || Notification.permission !== 'granted') return;
    const hoy = diaLocal();
    if (!forzar) {
      if (r.ultimoAviso === hoy) return;
      const goal = Math.max(1, Number(S.goal) || 50);
      if (Number(S.xpByDay[hoy] || 0) >= goal) return; // meta cumplida: no molestar
      if (!recordatorioActivoAhora()) return;
    }
    mostrarNotificacion('🐼 NiHao Lab · tu chino de hoy te espera', mensajeRecordatorio());
    r.ultimoAviso = hoy;
    save();
  } catch (e) { /* recordatorios son un extra: nunca rompen la app */ }
}
async function toggleRecordatorio() {
  const r = S.tutor.recordatorio;
  if (r.on) {
    r.on = false; save(); renderTutor();
    toastLogro('🔕 Recordatorio desactivado');
    return;
  }
  const perm = await pedirPermisoNotif();
  if (perm !== 'granted') {
    r.on = false; save(); renderTutor();
    if (perm === 'unsupported') toastLogro('😅 Tu navegador no soporta notificaciones web. Usa el botón 📅 calendario (.ics)');
    else if (perm === 'denied') toastLogro('🔕 Notificaciones bloqueadas en el navegador. Como alternativa: 📅 añadir a calendario (.ics)');
    else toastLogro('🔔 Permiso de notificaciones no concedido');
    return;
  }
  r.on = true; save();
  renderTutor();
  toastLogro('🔔 Recordatorio activo todos los días a las ' + r.hora);
  try {
    if ('serviceWorker' in navigator && navigator.serviceWorker.ready) {
      const reg = await navigator.serviceWorker.ready;
      if (reg.periodicSync) {
        const q = await navigator.permissions.query({ name: 'periodic-background-sync' });
        if (q.state === 'granted') {
          await reg.periodicSync.register('nihao-recordatorio', { minInterval: 12 * 3600 * 1000 });
        }
      }
    }
  } catch (e) { /* sync en segundo plano: opcional, silencioso */ }
}
function cambiarHoraRecordatorio(v) {
  if (!/^\d{2}:\d{2}$/.test(v || '')) return;
  S.tutor.recordatorio.hora = v;
  save();
  toastLogro('⏰ Recordatorio a las ' + v);
}
function toggleDiaRecordatorio(n) {
  const r = S.tutor.recordatorio;
  const i = r.dias.indexOf(n);
  if (i >= 0) {
    if (r.dias.length === 1) { toastLogro('😅 Deja al menos un día activo'); return; }
    r.dias.splice(i, 1);
  } else r.dias.push(n);
  save();
  renderTutor();
}
async function probarRecordatorio() {
  const perm = await pedirPermisoNotif();
  if (perm !== 'granted') { toastLogro('🔕 Activa primero los recordatorios (permiso denegado)'); return; }
  const ok = await mostrarNotificacion('🐼 NiHao Lab · así suena tu recordatorio', mensajeRecordatorio(), 'nihao-test');
  if (!ok) toastLogro('😅 No se pudo mostrar la notificación de prueba');
}

// ----- Calendario (.ics) con recurrencia -----
function icsStamp(d) {
  const p = n => String(n).padStart(2, '0');
  return d.getUTCFullYear() + p(d.getUTCMonth() + 1) + p(d.getUTCDate()) + 'T' +
    p(d.getUTCHours()) + p(d.getUTCMinutes()) + p(d.getUTCSeconds()) + 'Z';
}
function construirICS() {
  const r = S.tutor.recordatorio;
  const parts = String(r.hora || '20:00').split(':');
  const h = parseInt(parts[0], 10) || 20, m = parseInt(parts[1], 10) || 0;
  const p = n => String(n).padStart(2, '0');
  const hoy = new Date();
  const dtStart = `${hoy.getFullYear()}${p(hoy.getMonth() + 1)}${p(hoy.getDate())}T${p(h)}${p(m)}00`;
  const ICS_DIA = { 0: 'SU', 1: 'MO', 2: 'TU', 3: 'WE', 4: 'TH', 5: 'FR', 6: 'SA' };
  const sel = r.dias.slice().sort((a, b) => a - b);
  const rrule = sel.length === 7 ? 'RRULE:FREQ=DAILY' : `RRULE:FREQ=WEEKLY;BYDAY=${sel.map(d => ICS_DIA[d]).join(',')}`;
  const desc = 'Abre NiHao Lab y haz tu plan del día con el Tutor IA. ' +
    (repasoDebido() > 0 ? `Hoy te esperan ${repasoDebido()} palabras de repaso.` : '');
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//NiHao Lab//Recordatorio//ES',
    'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'BEGIN:VEVENT',
    'UID:nihao-lab-' + Date.now() + '@nihao-lab',
    'DTSTAMP:' + icsStamp(new Date()),
    'DTSTART:' + dtStart,
    rrule,
    'SUMMARY:🐼 Chino en NiHao Lab',
    'DESCRIPTION:' + desc.replace(/([,;\\])/g, '\\$1').replace(/\n/g, '\\n'),
    'BEGIN:VALARM', 'TRIGGER:-PT0M', 'ACTION:DISPLAY',
    'DESCRIPTION:¡Es hora de tu chino! 🐼', 'END:VALARM',
    'END:VEVENT', 'END:VCALENDAR'
  ].join('\r\n') + '\r\n';
}
function descargarICS() {
  try {
    const blob = new Blob([construirICS()], { type: 'text/calendar;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'nihao-lab-recordatorio.ics';
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
    toastLogro('📅 Archivo .ics descargado: ábrelo para suscribir el recordatorio');
  } catch (e) { toastLogro('😅 No se pudo generar el .ics'); }
}

// ===== Render de la vista =====
function renderTutor() {
  const wrap = document.getElementById('tutor-wrap');
  if (!wrap) return;
  const T = S.tutor;
  const plan = planDeHoy();
  const sd = skillDebil();
  const deb = repasoDebido();
  const cc = contadores(VOCAB);
  const skills = skillStats();
  const goal = Math.max(1, Number(S.goal) || 50);
  const xpHoy = Number(S.xpByDay[diaLocal()] || 0);
  const r = T.recordatorio;
  const perm = notifDisponible() ? Notification.permission : 'unsupported';

  // Previsualización del plan
  let preview = '';
  if (plan) {
    const palabras = palabrasDelPlan(plan);
    const items = palabras.slice(0, 8).map((w, i) =>
      `<li><span class="t-ipo">${ETI_QIPO[plan.tipos[i % plan.tipos.length]] || plan.tipos[i]}</span> <b class="t-hz">${w.hanzi}</b> <small>${w.es}</small></li>`).join('');
    const resto = palabras.length > 8 ? `<li class="t-mas">… y ${palabras.length - 8} ejercicios más</li>` : '';
    preview = `<ol class="t-plan-list">${items}${resto}</ol>`;
  }

  const chipsMin = MINUTOS_OPCIONES.map(m =>
    `<button class="chip-f ${(plan && plan.minutos === m) || (!plan && T.minutos === m) ? 'active' : ''}" onclick="setMinutosTutor(${m})">${m} min</button>`).join('');
  const chipsDias = DIAS_SEMANA.map(d =>
    `<button class="chip-f ${r.dias.includes(d.n) ? 'active' : ''}" onclick="toggleDiaRecordatorio(${d.n})" aria-pressed="${r.dias.includes(d.n)}">${d.c}</button>`).join('');
  const barras = skills.map(s => {
    const pct = s.acc === null ? 0 : Math.round(s.acc * 100);
    const floja = sd && s.id === sd.id;
    return `<div class="t-skill ${floja ? 'floja' : ''}">
      <span class="t-skill-n">${s.emoji} ${s.nombre}</span>
      <span class="t-bar"><span style="width:${pct}%"></span></span>
      <b>${s.acc === null ? '—' : pct + '%'}</b>
      <small>${s.played} jugadas</small>
    </div>`;
  }).join('');
  const hist = (T.historial || []).slice(0, 6).map(h => {
    const d = new Date(h.ts);
    const fh = d.toLocaleDateString('es', { day: '2-digit', month: '2-digit' }) + ' ' + d.toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' });
    return `<div class="t-hist-row ${h.pass ? '' : 'fail'}">
      <span>${fh}</span><span>⏱️ ${fmtDuracion(h.seg, h.dur)}</span><span>✅ ${h.ok}/${h.total} (${h.pct}%)</span><span>+${h.xp} XP</span>
      <span>${h.motivo === 'tiempo' ? '⏱️ tiempo' : h.pass ? '🎉 completa' : '💔 corta'}</span>
    </div>`;
  }).join('') || '<p class="pg-empty">Aún no hay sesiones. ¡Crea tu plan y empieza hoy! 🐼</p>';

  const estadoPerm = perm === 'granted'
    ? '✅ Notificaciones permitidas en este navegador.'
    : perm === 'denied'
      ? '🔕 Notificaciones bloqueadas en el navegador: usa el botón 📅 (.ics) como recordatorio alternativo.'
      : perm === 'unsupported'
        ? '😅 Este navegador no soporta notificaciones web. Usa el botón 📅 (.ics).'
        : '🔔 Al activar el recordatorio se pedirá permiso de notificaciones.';

  wrap.innerHTML = `
    <div class="t-hero">
      <div class="t-hero-emoji" aria-hidden="true">🤖</div>
      <div class="t-hero-copy">
        <span class="t-kicker">TU TUTOR DE CHINO · 100% EN TU DISPOSITIVO</span>
        <h3>${mensajeCoach()}</h3>
        <div class="t-hero-stats">
          <span>🔥 racha ${S.racha}</span>
          <span>🎯 hoy ${xpHoy}/${goal} XP</span>
          <span>🧠 ${deb} debidas</span>
          <span>🤖 ${plural(T.sesiones || 0, 'sesión', 'sesiones')}</span>
          <span>⏱️ ${T.minutosTotal || 0} min practicados</span>
        </div>
      </div>
    </div>

    <div class="t-grid">
      <div class="pg-card t-card">
        <h3>📅 Tu plan de hoy ${plan && plan.hecha ? '<span class="t-badge">✅ completado</span>' : ''}</h3>
        <p class="subtitle">Elige cuánto tiempo tienes. El tutor genera ejercicios mezclando tus palabras débiles, las que tocan repasar y las nuevas — con más ${sd ? sd.nombre.toLowerCase() : 'de lo que más se te da mal'}.</p>
        <div class="t-chips">${chipsMin}</div>
        <label class="t-focus"><input type="checkbox" ${T.focusDebiles ? 'checked' : ''} onchange="toggleFocusDebiles(this.checked)"> 🎯 Centrar el plan en mis palabras débiles</label>
        ${preview || '<p class="pg-empty">Pulsa «Generar plan» para crear tu entrenamiento de hoy.</p>'}
        <div class="controls">
          <button class="btn primary" onclick="empezarSesionTutor()">▶️ Empezar${plan ? ' (' + plan.minutos + ' min)' : ''}</button>
          <button class="btn" onclick="regenerarPlan()">🔄 Generar plan</button>
          <button class="btn ghost" onclick="empezarSesion()">⚡ Sesión rápida (10 palabras)</button>
        </div>
      </div>

      <div class="pg-card t-card">
        <h3>⏰ Recordatorios</h3>
        <p class="subtitle">${estadoPerm}</p>
        <div class="t-rec-row">
          <button class="switch ${r.on ? 'on' : ''}" role="switch" aria-checked="${r.on}" onclick="toggleRecordatorio()" aria-label="Activar recordatorio diario"><span></span></button>
          <b>Avísame cada día a las</b>
          <input type="time" id="t-hora" value="${r.hora}" onchange="cambiarHoraRecordatorio(this.value)" aria-label="Hora del recordatorio">
        </div>
        <div class="t-chips">${chipsDias}</div>
        <p class="subtitle small-note">Los recordatorios avisan cuando abres la app o la tienes instalada. ¿Quieres el recordatorio garantizado en tu celular aunque no abras la app? Descarga el .ics y suscríbelo a tu calendario (Google Calendar, Apple, Outlook…). iOS: instala la PWA para recibir avisos (iOS 16.4+).</p>
        <div class="controls">
          <button class="btn" onclick="probarRecordatorio()">🔔 Probar notificación</button>
          <button class="btn ghost" onclick="descargarICS()">📅 Añadir a calendario (.ics)</button>
        </div>
      </div>

      <div class="pg-card t-card">
        <h3>📡 Diagnóstico del tutor</h3>
        ${barras}
        <p class="subtitle">${sd ? `📉 Más flojo: <b>${sd.nombre}</b> (${Math.round(sd.acc * 100)}%). Tu plan incluirá más ejercicios de ese tipo.` : '🐼 Juega un poco de cada juego y aquí aparecerá tu diagnóstico real.'}</p>
        <div class="t-chips">
          <span class="chip-f">✅ ${cc.dominada} dominadas</span>
          <span class="chip-f">📘 ${cc.aprendiendo} aprendiendo</span>
          <span class="chip-f">🎯 ${cc.debil} débiles</span>
          <span class="chip-f">⬜ ${cc.nueva} nuevas</span>
        </div>
        <div class="controls">
          <button class="btn ghost sm" onclick="showView('progreso')">📊 Ver progreso</button>
          <button class="btn ghost sm" onclick="mazoDebiles()">🎯 Fichas débiles</button>
        </div>
      </div>

      <div class="pg-card t-card">
        <h3>📈 Historial del tutor</h3>
        <div class="t-hist">${hist}</div>
      </div>
    </div>`;
}
function setMinutosTutor(m) {
  S.tutor.minutos = m;
  save();
  // Cambiar la duración siempre genera un plan nuevo con esa duración
  // (antes, si el plan figuraba como hecho, se seguía mostrando el de 10 min)
  const plan = planDeHoy();
  if (!plan || plan.minutos !== m || plan.hecha) generarPlanTutor({ minutos: m, focusDebiles: S.tutor.focusDebiles });
  renderTutor();
}
function toggleFocusDebiles(on) {
  S.tutor.focusDebiles = !!on;
  save();
  const plan = planDeHoy();
  if (plan && !plan.hecha) generarPlanTutor({ minutos: plan.minutos, focusDebiles: !!on });
  renderTutor();
}
function regenerarPlan() {
  const plan = generarPlanTutor({ minutos: S.tutor.minutos, focusDebiles: S.tutor.focusDebiles });
  renderTutor();
  if (plan) toastLogro('🔄 Nuevo plan generado: ' + plan.palabras.length + ' ejercicios · ' + plan.minutos + ' min');
}

// ===== Init: atajo ?juego=tutor (app.js corre antes de que este módulo exista) =====
(function tutorDesdeURL() {
  try {
    const j = new URLSearchParams(location.search).get('juego');
    if (j === 'tutor') showView('tutor');
  } catch (e) {}
})();

// ===== Init: chequeo periódico de recordatorios =====
(function initRecordatorios() {
  try { chequearRecordatorio(false); } catch (e) {}
  setInterval(() => { try { chequearRecordatorio(false); } catch (e) {} }, 60000);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) { try { chequearRecordatorio(false); } catch (e) {} }
  });
})();