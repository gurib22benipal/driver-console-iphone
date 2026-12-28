'use strict';
const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch (e) { return d; } };
const store = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { toast('Could not save on this phone'); } };

let jobs = load('bookings', []);
let cfg = Object.assign({name:'', voice:true, tone:true, popup:true, toneIndex:0, reminders:[60,30,10], theme:0}, load('settings', {}));
let view = 'home', editing = null, showDone = false;

const THEMES = [['Cyber Taxi','#ff8c00'],['Neon Cyan','#06b6d4'],['Emerald Luxury','#10b981'],['Sunset Blaze','#ff4d4d'],['Royal Velvet','#a855f7']];
const TONES = [['Chime',[880,1175]],['Soft bell',[660,660,660]],['Beeps',[1500,1500,1500]],['Loud alarm',[900,1300,1020,1420,1140,1540]]];
const CHOICES = [1440,720,300,180,120,60,30,10];

const day = t => new Date(t).toLocaleDateString('en-AU', {weekday:'short', day:'numeric', month:'short', year:'numeric'});
const clock = t => new Date(t).toLocaleTimeString('en-AU', {hour:'numeric', minute:'2-digit', hour12:true}).toLowerCase();
const pad = n => String(n).padStart(2, '0');
const localDate = t => { const d = new Date(t); return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`; };
const localTime = t => { const d = new Date(t); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };

function toast(text) { $('#toast').textContent = text; clearTimeout(toast.t); toast.t = setTimeout(() => $('#toast').textContent = '', 2500); }

/* Sound. iPhone only allows audio after the driver has touched the screen once. */
let audio;
function unlock() { const C = window.AudioContext || window.webkitAudioContext; if (!C) return; audio = audio || new C(); if (audio.state !== 'running') audio.resume(); }
document.addEventListener('touchend', unlock, {once:false, passive:true});
function playTone(i) {
  unlock(); if (!audio) return 0;
  const notes = TONES[i][1];
  notes.forEach((f, n) => {
    const o = audio.createOscillator(), g = audio.createGain(), at = audio.currentTime + n * 0.35;
    o.type = i === 3 ? 'square' : 'sine'; o.frequency.value = f;
    g.gain.setValueAtTime(0.6, at); g.gain.exponentialRampToValueAtTime(0.01, at + 0.33);
    o.connect(g).connect(audio.destination); o.start(at); o.stop(at + 0.34);
  });
  return notes.length * 350;
}
function speak(text) {
  if (!window.speechSynthesis) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text); u.lang = 'en-AU'; speechSynthesis.speak(u);
}
const spoken = j => `Attention ${cfg.name || 'driver'}. Pickup for ${j.name} at ${j.pickup}, ${clock(j.start)}.`;

/* Reminder while the app is open. */
let speakTimer;
function alertNow(j) {
  const wait = cfg.tone ? playTone(cfg.toneIndex) : 0;
  clearTimeout(speakTimer);
  if (cfg.voice) speakTimer = setTimeout(() => speak(spoken(j)), wait);
  if (!cfg.popup) return toast(`Pickup ${j.name} ${clock(j.start)}`);
  const p = $('#popup');
  p.innerHTML = `<div class="acc">PICKUP REMINDER</div><div style="font-size:48px;font-weight:700">${clock(j.start)}</div>
    <div>${day(j.start)}</div><div style="font-size:28px">${esc(j.name)}</div><div style="font-size:20px">${esc(j.pickup)}</div>
    <button class="pri" data-p="stop">Stop / OK</button><button data-p="map">Navigate</button><button data-p="say">Say it again</button>`;
  p.hidden = false;
  p.onclick = e => {
    const a = e.target.dataset.p;
    if (a === 'say') speak(spoken(j));
    if (a === 'map') openMap(j.pickup);
    if (a === 'stop' || a === 'map') { clearTimeout(speakTimer); window.speechSynthesis && speechSynthesis.cancel(); p.hidden = true; }
  };
}
function checkDue() {
  const now = Date.now(), fired = load('fired', {});
  for (const j of jobs) {
    if (j.done || j.muted || j.start <= now) continue;
    const due = cfg.reminders.filter(m => j.start - m * 60000 <= now && !fired[`${j.id}:${j.start}:${m}`]);
    if (due.length) { due.forEach(m => fired[`${j.id}:${j.start}:${m}`] = 1); store('fired', fired); alertNow(j); break; }
  }
}

/* Sharing and links */
function message(j) {
  return ['TAXI PICKUP BOOKING', 'Client: ' + j.name, 'Date: ' + day(j.start), 'Pickup time: ' + clock(j.start),
    'Mobile: ' + j.phone, 'Pickup: ' + j.pickup, 'Destination: ' + j.destination, 'Flight: ' + j.flight,
    'Airline: ' + j.airline, 'Note: ' + [j.terminal && 'Terminal ' + j.terminal, j.notes].filter(Boolean).join('. '),
    'Status: ' + (j.done ? 'Completed' : 'Upcoming')].join('\n');
}
const go = url => { location.href = url; };
const sms = (number, body) => go(`sms:${encodeURIComponent(number)}&body=${encodeURIComponent(body)}`);
const openMap = a => go('https://maps.apple.com/?sll=-27.4698,153.0251&q=' + encodeURIComponent(a + ', Australia'));
async function share(text) {
  if (navigator.share) { try { await navigator.share({text}); } catch (e) {} } else copy(text);
}
async function copy(text) { try { await navigator.clipboard.writeText(text); toast('Booking copied'); } catch (e) { toast('Could not copy'); } }

/* Calendar file, so the iPhone itself rings even when this app is closed. */
function calendar(j) {
  const stamp = t => new Date(t).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const text = v => String(v).replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/[,;]/g, '\\$&');
  const alarms = cfg.reminders.flatMap(m => ['BEGIN:VALARM', `TRIGGER:-PT${m}M`, 'ACTION:DISPLAY', 'DESCRIPTION:' + text('Pickup ' + j.name), 'END:VALARM']);
  const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Driver Console//EN', 'BEGIN:VEVENT', `UID:${j.id}@driverconsole`,
    'DTSTAMP:' + stamp(Date.now()), 'DTSTART:' + stamp(j.start), 'DTEND:' + stamp(j.start + 3600000),
    'SUMMARY:' + text('Pickup ' + j.name), 'LOCATION:' + text(j.pickup), 'DESCRIPTION:' + text(message(j)),
    ...alarms, 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
  download('pickup.ics', 'text/calendar', ics);
}
function download(name, type, data) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([data], {type})); a.download = name;
  document.body.append(a); a.click(); a.remove();
}

/* Screens */
function home() {
  const up = jobs.filter(j => !j.done).sort((a, b) => a.start - b.start);
  const done = jobs.filter(j => j.done).sort((a, b) => b.start - a.start);
  let last = '';
  const cards = (showDone ? done : up).map(j => {
    const head = day(j.start) !== last ? `<div class="day">${last = day(j.start)}</div>` : '';
    const badge = j.done ? 'COMPLETED' : j.start < Date.now() ? 'PASSED' : 'UPCOMING';
    const b = (act, label) => `<button data-act="${act}" data-id="${j.id}">${label}</button>`;
    return head + `<div class="card"><div class="row"><div><span class="badge">${badge}</span></div><div class="acc" style="text-align:right;font-size:20px">${clock(j.start)}</div></div>
      <div style="font-size:19px;font-weight:700">${esc(j.name)} ${esc(j.phone)}</div><div class="small">● ${esc(j.pickup)}</div><div>→ ${esc(j.destination)}</div>
      ${j.flight ? `<button data-act="flight" data-id="${j.id}" style="margin-top:8px">✈️ ${esc(j.flight)} ${esc(j.airline)} • Check status</button>` : ''}
      ${j.notes ? `<div class="small">Notes: ${esc(j.notes)}</div>` : ''}
      <div class="acts">${b('edit','✏️<br>Edit')}${b('copy','📋<br>Copy')}${b('share','📤<br>Share')}${b('map','📍<br>Map')}
      ${b('call','📞<br>Call')}${b('text','💬<br>Text client')}${b('mute', j.muted ? '🔕<br>Muted' : '🔔<br>Reminder')}${b('delete','🗑️<br>Delete')}</div>
      <div class="row" style="margin-top:8px">${b('driver','SMS to driver')}${b('cal','📅 Add to Calendar')}</div>
      <div class="row" style="margin-top:8px">${b('done', j.done ? 'Undo' : '✅ Done')}</div></div>`;
  }).join('');
  return `<div class="row head"><img src="icon-180.png" alt=""><div><div class="small acc">TAXI PICKUP • ${new Date().toLocaleDateString('en-AU',{weekday:'short',day:'numeric',month:'short'})}</div><h1>Driver Console</h1></div>
    <button data-act="settings" style="flex:none">⚙️ Settings</button></div>
    <div class="row" style="margin-top:12px"><button data-act="voice">${cfg.voice ? '🔊 Voice ON' : '🔇 Voice OFF'}</button><button data-act="contacts">👥 Contacts</button><button data-act="paste">📋 Paste SMS</button></div>
    <div class="row" style="margin-top:12px"><button data-act="up" class="${showDone ? '' : 'on'}"><b>${up.length}</b> UPCOMING</button><button data-act="completed" class="${showDone ? 'on' : ''}"><b>${done.length}</b> COMPLETED</button></div>
    ${cards || '<p class="small">No bookings here yet.</p>'}
    ${up.length ? '<div class="row"><button data-act="all">SMS all upcoming bookings to a driver</button></div>' : ''}
    ${CREDIT}
    <button class="pri fab" data-act="new">＋ New Pickup</button>`;
}
const CREDIT = '<p class="small" style="text-align:center;margin:26px 0 8px">Developed by <span class="acc">GuriB</span></p>';
const bar = (title, save) => `<div class="top row"><button data-act="home">‹ Back</button><h1>${title}</h1>${save ? '<button class="pri" data-act="save">Save</button>' : ''}</div>`;
const field = (id, label, value, type = 'text') => `<label for="${id}">${label}</label><input id="${id}" type="${type}" value="${esc(value)}">`;

function form() {
  const j = editing, start = j.start || new Date().setHours(new Date().getHours() + 1, 0, 0, 0);
  return bar(j.id ? 'Edit Pickup' : 'New Pickup', true) + `
    <label for="paste">PASTE CLIENT MESSAGE HERE</label><textarea id="paste" rows="3"></textarea>
    <div class="row" style="margin-top:8px"><button class="pri" data-act="clip">Paste and auto-fill</button></div><div id="msg" class="small acc"></div>
    ${field('name','CLIENT NAME',j.name)}
    <div class="row"><div>${field('date','PICKUP DATE',localDate(start),'date')}</div><div>${field('time','PICKUP TIME',localTime(start),'time')}</div></div>
    ${field('phone','MOBILE',j.phone,'tel')}
    ${field('pickup','PICKUP ADDRESS',j.pickup)}<button data-act="find" data-for="pickup">Find address</button><div id="found-pickup"></div>
    ${field('destination','DESTINATION',j.destination)}<button data-act="find" data-for="destination">Find address</button><div id="found-destination"></div>
    <div class="row"><div>${field('flight','FLIGHT NO.',j.flight)}</div><div>${field('terminal','TERMINAL',j.terminal)}</div></div>
    ${field('airline','AIRLINE',j.airline)}${field('price','PRICE ($, OPTIONAL)',j.price,'number')}
    <label for="notes">NOTES</label><textarea id="notes" rows="2">${esc(j.notes)}</textarea>
    <div class="row" style="margin-top:14px"><button class="pri" data-act="save">Save Booking</button></div>`;
}
function fill(text) {
  const f = BookingParser.parse(text);
  if (!f.pickup && !f.start && !f.phone) { $('#msg').textContent = 'Could not read a booking. Copy the whole message.'; return; }
  for (const k of ['name','phone','pickup','destination','flight','airline','price']) $('#' + k).value = f[k] ?? '';
  $('#terminal').value = ''; $('#notes').value = f.note || '';
  if (f.start) { $('#date').value = localDate(f.start); $('#time').value = localTime(f.start); }
  $('#msg').textContent = f.start ? 'Filled. Check, then tap Save.' : 'Filled, but check the date and time.';
}
function save() {
  const v = id => $('#' + id).value.trim();
  const start = new Date(`${v('date')}T${v('time')}`).getTime();
  if (!start) return toast('Choose the date and time');
  const j = Object.assign({}, editing, {id: editing.id || Date.now(), name: v('name') || 'Client', phone: v('phone'), pickup: v('pickup'),
    destination: v('destination'), flight: v('flight'), terminal: v('terminal'), airline: v('airline'), price: v('price'), notes: v('notes'), start});
  jobs = jobs.filter(x => x.id !== j.id).concat(j);
  store('bookings', jobs); view = 'home'; showDone = !!j.done; render(); toast('Booking saved');
}
const blank = () => ({name:'', phone:'', pickup:'', destination:'', flight:'', terminal:'', airline:'', price:'', notes:''});

function contacts() {
  const seen = new Map();
  [...jobs].sort((a, b) => b.start - a.start).forEach(j => { const k = j.phone || j.name; if (!seen.has(k)) seen.set(k, j); });
  const list = [...seen.values()].sort((a, b) => a.name.localeCompare(b.name));
  return bar('Contacts') + (list.map(j => `<div class="card"><b>${esc(j.name)} ${esc(j.phone)}</b><div class="small">${esc(j.pickup)} → ${esc(j.destination)}</div>
    <div class="row" style="margin-top:8px"><button data-act="again" data-id="${j.id}">Book again</button><button data-act="text" data-id="${j.id}">Text</button></div></div>`).join('')
    || '<p class="small">Clients appear here after you save a booking.</p>');
}
function settings() {
  const check = (k, label) => `<div class="row card"><div>${label}</div><input type="checkbox" data-set="${k}" ${cfg[k] ? 'checked' : ''} aria-label="${label}"></div>`;
  return bar('Settings') + `<label>REMINDER TIMES (BEFORE PICKUP)</label><div class="acts">${CHOICES.map(m =>
      `<button data-act="time" data-v="${m}" class="${cfg.reminders.includes(m) ? 'on' : ''}">${m >= 60 ? m / 60 + ' h' : m + ' min'}</button>`).join('')}</div>
    <label>HOW TO REMIND ME (WHILE APP IS OPEN)</label>${check('voice','Voice reminder')}${check('tone','Tone alert')}${check('popup','Pop-up on screen')}
    <label>TONE</label><div class="acts">${TONES.map((t, i) => `<button data-act="tone" data-v="${i}" class="${cfg.toneIndex === i ? 'on' : ''}">${t[0]}</button>`).join('')}</div>
    <label for="myname">YOUR NAME</label><input id="myname" data-set="name" value="${esc(cfg.name)}">
    <div class="row" style="margin-top:12px"><button class="pri" data-act="test">Test my reminder</button></div>
    <label>THEMES</label>${THEMES.map((t, i) => `<div class="row"><button data-act="theme" data-v="${i}" class="${cfg.theme === i ? 'on' : ''}" style="margin-bottom:6px;color:${t[1]}">● ${t[0]}</button></div>`).join('')}
    <label>BACKUP</label><div class="row"><button data-act="backup">Save backup</button><button data-act="restore">Restore backup</button></div>
    <input type="file" id="file" accept=".json,application/json" hidden>${CREDIT}`;
}
function render() {
  document.documentElement.style.setProperty('--a', (THEMES[cfg.theme] || THEMES[0])[1]);
  $('#app').innerHTML = {home, form, contacts, settings}[view]();
}

document.addEventListener('click', async e => {
  const b = e.target.closest('[data-act]'); if (!b) return;
  unlock();
  const act = b.dataset.act, v = +b.dataset.v, j = jobs.find(x => x.id === +b.dataset.id);
  const openForm = data => { editing = data; view = 'form'; render(); scrollTo(0, 0); };
  const persist = () => { store('bookings', jobs); render(); };
  const persistCfg = () => { store('settings', cfg); render(); };
  if (act === 'home' || act === 'settings' || act === 'contacts') { view = act; render(); scrollTo(0, 0); }
  else if (act === 'new') openForm(blank());
  else if (act === 'paste' || act === 'clip') {
    // Read the clipboard before redrawing: iPhone requires it to follow the tap directly.
    const reading = navigator.clipboard?.readText ? navigator.clipboard.readText() : Promise.reject();
    if (act === 'paste') openForm(blank());
    try { const text = await reading; if (text.trim()) { $('#paste').value = text; fill(text); } else $('#msg').textContent = 'Nothing copied yet.'; }
    catch (err) { $('#msg').textContent = 'Press and hold in the box, then choose Paste.'; }
  }
  else if (act === 'save') save();
  else if (act === 'find') {
    const id = b.dataset.for, out = $('#found-' + id), q = $('#' + id).value.trim();
    if (!q) return; out.textContent = 'Searching...';
    try {
      const url = 'https://nominatim.openstreetmap.org/search?format=json&countrycodes=au&limit=5&viewbox=152.6,-26.9,153.5,-28.0&q=' + encodeURIComponent(q);
      const found = await (await fetch(url)).json();
      out.innerHTML = found.length ? found.map(f => `<div class="row"><button data-act="pick" data-for="${id}">${esc(f.display_name)}</button></div>`).join('') : 'No match, typed address will be kept';
    } catch (err) { out.textContent = 'Address search needs mobile data'; }
  }
  else if (act === 'pick') { $('#' + b.dataset.for).value = b.textContent; $('#found-' + b.dataset.for).textContent = ''; }
  else if (act === 'up' || act === 'completed') { showDone = act === 'completed'; render(); }
  else if (act === 'voice') { cfg.voice = !cfg.voice; persistCfg(); if (cfg.voice) speak('Voice reminders on.'); else window.speechSynthesis && speechSynthesis.cancel(); }
  else if (act === 'time') { cfg.reminders = cfg.reminders.includes(v) ? cfg.reminders.filter(x => x !== v) : [...cfg.reminders, v]; persistCfg(); }
  else if (act === 'tone') { cfg.toneIndex = v; persistCfg(); playTone(v); }
  else if (act === 'theme') { cfg.theme = v; persistCfg(); }
  else if (act === 'test') alertNow({name:'Test client', pickup:'Brisbane Airport', start: Date.now() + 900000});
  else if (act === 'all') sms('', jobs.filter(x => !x.done).sort((a, b) => a.start - b.start).map(message).join('\n\n'));
  else if (act === 'backup') download('driver-console-backup.json', 'application/json', JSON.stringify({bookings: jobs, settings: cfg}));
  else if (act === 'restore') $('#file').click();
  else if (!j) return;
  else if (act === 'edit') openForm({...j});
  else if (act === 'again') openForm({...j, id: undefined, start: undefined, done: false, notes: '', flight: '', airline: '', terminal: ''});
  else if (act === 'copy') copy(message(j));
  else if (act === 'share') share(message(j));
  else if (act === 'map') openMap(j.pickup);
  else if (act === 'call') go('tel:' + j.phone.replace(/\s/g, ''));
  else if (act === 'text') sms(j.phone, `Hi ${j.name}, ${cfg.name || 'your driver'} here. I'm on my way.`);
  else if (act === 'driver') sms('', message(j));
  else if (act === 'cal') calendar(j);
  else if (act === 'flight') go('https://www.google.com/search?q=' + encodeURIComponent(j.flight + ' flight status'));
  else if (act === 'mute') { j.muted = !j.muted; persist(); }
  else if (act === 'done') { j.done = !j.done; persist(); }
  else if (act === 'delete' && confirm(`Delete booking for ${j.name}?`)) { jobs = jobs.filter(x => x !== j); persist(); }
});
document.addEventListener('input', e => {
  if (e.target.id === 'paste' && e.target.value.length > 15) fill(e.target.value);
  if (e.target.dataset.set === 'name') { cfg.name = e.target.value.trim(); store('settings', cfg); }
});
document.addEventListener('change', async e => {
  const k = e.target.dataset.set;
  if (k && k !== 'name') { cfg[k] = e.target.checked; store('settings', cfg); }
  if (e.target.id === 'file' && e.target.files[0]) {
    try {
      const data = JSON.parse(await e.target.files[0].text());
      if (!Array.isArray(data.bookings)) throw 0;
      const clean = data.bookings.filter(x => x && Number.isFinite(x.id) && Number.isFinite(x.start))
        .map(x => ({...blank(), ...x, name: String(x.name || 'Client'), phone: String(x.phone || '')}));
      jobs = jobs.filter(a => !clean.some(b => b.id === a.id)).concat(clean);
      store('bookings', jobs); view = 'home'; render(); toast('Backup restored');
    } catch (err) { toast('That file is not a backup'); }
  }
});

render();
checkDue();
setInterval(checkDue, 15000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) checkDue(); });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
