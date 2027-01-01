// Mapa en vivo. mapa.json: municipios y fronteras. partida.json: solo batallas de episodios ya publicados.
{
const $ = (id) => document.getElementById(id);
const PALETA = ['#ff6b5e', '#ffa53d', '#ffd84d', '#9bd84f', '#3cc98a', '#2cc4c9', '#4a9df8', '#7b78f2', '#c169e8', '#f26bb0'];
const FONDO = '#15101f', NEUTRO = '#2c2344';
const PROV = 'Álava,Albacete,Alicante,Almería,Ávila,Badajoz,Illes Balears,Barcelona,Burgos,Cáceres,Cádiz,Castellón,Ciudad Real,Córdoba,A Coruña,Cuenca,Girona,Granada,Guadalajara,Gipuzkoa,Huelva,Huesca,Jaén,León,Lleida,La Rioja,Lugo,Madrid,Málaga,Murcia,Navarra,Ourense,Asturias,Palencia,Las Palmas,Pontevedra,Salamanca,Santa Cruz de Tenerife,Cantabria,Segovia,Sevilla,Soria,Tarragona,Teruel,Toledo,Valencia,Valladolid,Bizkaia,Zamora,Zaragoza,Ceuta,Melilla'.split(',');
const num = (n) => String(n).replace(/\B(?=(\d{3})+$)/g, '.');
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const llano = (s) => s.normalize('NFD').replace(/[\u0300-\u036f·]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const guarda = (k, v) => { try { v === undefined ? 0 : localStorage.setItem(k, v); return localStorage.getItem(k); } catch { return null; } };
const quieto = matchMedia('(prefers-reduced-motion:reduce)').matches;

let M, arcos, lados, suelo, colores, partida, dueno, ver = 0, elegido = -1, cam, casa, ancho = 1, alto = 1, dpr = 1, cuantos = 10, tocando = null, enDirecto = true;
const lienzo = $('lienzo'), ctx = lienzo.getContext('2d'), base = document.createElement('canvas'), bctx = base.getContext('2d');
let camBase;

// ---------- datos ----------
async function traer(url, progreso) {
  const r = await fetch(url, { cache: progreso ? 'default' : 'no-store' });
  if (!r.ok) throw new Error(url + ' ' + r.status);
  if (!progreso || !r.body) return r.json();
  const l = r.body.getReader(), t = []; let n = 0;
  for (;;) { const { done, value } = await l.read(); if (done) break; t.push(value); n += value.length; progreso(n); }
  return JSON.parse(await new Blob(t).text());
}
function montar(d) {
  arcos = d.a.map((a) => { const p = new Float32Array(a.length); let x = 0, y = 0; for (let i = 0; i < a.length; i += 2) { x += a[i]; y += a[i + 1]; p[i] = x / d.e; p[i + 1] = y / d.e; } return p; });
  const trazar = (anillos, c) => {
    const p = new Path2D();
    for (const anillo of anillos) {
      let ini = true;
      for (const k of anillo) {
        const a = arcos[k < 0 ? ~k : k], n = a.length / 2;
        for (let i = ini ? 0 : 1; i < n; i++) {
          const j = 2 * (k < 0 ? n - 1 - i : i), x = a[j], y = a[j + 1];
          if (ini) { p.moveTo(x, y); ini = false; } else p.lineTo(x, y);
          if (c) { if (x < c[0]) c[0] = x; if (y < c[1]) c[1] = y; if (x > c[2]) c[2] = x; if (y > c[3]) c[3] = y; }
        }
      }
      p.closePath();
    }
    return p;
  };
  lados = arcos.map(() => [-1, -1]);
  M = d.m.map(([cod, nombre, pob, x, y, , , anillos], i) => {
    const caja = [Infinity, Infinity, -Infinity, -Infinity], trazo = trazar(anillos, caja);
    const mios = [...new Set(anillos.flat().map((k) => (k < 0 ? ~k : k)))];
    for (const k of mios) lados[k][lados[k][0] < 0 ? 0 : 1] = i;
    return { nombre, pob, prov: +cod.slice(0, 2) - 1, x: x / 10, y: y / 10, trazo, caja, arcos: mios, vecinos: new Set(), claves: [nombre, ...nombre.split('/')].map(llano) };
  });
  for (const [a, b] of lados) if (b >= 0) { M[a].vecinos.add(b); M[b].vecinos.add(a); }
  suelo = trazar(d.n.flat());
  const azar = (n) => { const s = Math.sin(n * 127.1 + 11.7) * 43758.5453; return s - Math.floor(s); };
  colores = new Array(M.length).fill(-1);
  M.forEach((m, i) => { const u = new Set([...m.vecinos].map((v) => colores[v])), l = PALETA.map((_, k) => k).filter((k) => !u.has(k)); colores[i] = l.length ? l[Math.floor(azar(i) * l.length)] : i % 10; });
}
// Reparto del mapa al acabar el episodio e.
function reparto(e) {
  const d = Int32Array.from(M, (_, i) => i);
  for (const [ep, , , g, caen] of partida.b) { if (ep > e) break; for (const c of caen) for (let i = 0; i < d.length; i++) if (d[i] === c) d[i] = g; }
  return d;
}
const imperios = () => { const t = new Map(); dueno.forEach((o, i) => { const q = t.get(o) ?? { id: o, tierras: [], pob: 0 }; q.tierras.push(i); q.pob += M[i].pob; t.set(o, q); }); return t; };

// ---------- mapa ----------
const cajaDe = (l) => l.reduce((b, i) => { const c = M[i].caja; return [Math.min(b[0], c[0]), Math.min(b[1], c[1]), Math.max(b[2], c[2]), Math.max(b[3], c[3])]; }, [Infinity, Infinity, -Infinity, -Infinity]);
const encuadrar = (b, mx, my, max = 1e3) => ({ x: (b[0] + b[2]) / 2, y: (b[1] + b[3]) / 2, s: Math.min((ancho - mx) / (b[2] - b[0]), (alto - my) / (b[3] - b[1]), max) });
const poner = (c, k) => c.setTransform(dpr * k.s, 0, 0, dpr * k.s, dpr * (ancho / 2 - k.x * k.s), dpr * (alto / 2 - k.y * k.s));
const lineas = (c, ks) => { c.beginPath(); for (const k of ks) { const a = arcos[k]; c.moveTo(a[0], a[1]); for (let i = 2; i < a.length; i += 2) c.lineTo(a[i], a[i + 1]); } };
const limite = (k) => lados[k][1] < 0 || dueno[lados[k][0]] !== dueno[lados[k][1]];
function tierras(l) {
  const c = bctx, s = camBase.s; poner(c, camBase); c.lineJoin = 'round'; c.lineWidth = 0.7 / s;
  const ks = new Set();
  for (const i of l) { c.fillStyle = c.strokeStyle = PALETA[colores[dueno[i]]]; c.fill(M[i].trazo); c.stroke(M[i].trazo); for (const k of M[i].arcos) ks.add(k); }
  lineas(c, [...ks].filter(limite)); c.strokeStyle = 'rgba(21,16,31,.8)'; c.lineWidth = Math.min(2.2, 0.35 + s * 0.09) / s; c.stroke();
}
function pintarBase() {
  camBase = { ...cam };
  bctx.setTransform(1, 0, 0, 1, 0, 0); bctx.fillStyle = FONDO; bctx.fillRect(0, 0, base.width, base.height);
  poner(bctx, camBase); bctx.fillStyle = NEUTRO; bctx.fill(suelo);
  const w = ancho / 2 / cam.s, h = alto / 2 / cam.s;
  tierras(M.map((_, i) => i).filter((i) => { const b = M[i].caja; return b[2] > cam.x - w && b[0] < cam.x + w && b[3] > cam.y - h && b[1] < cam.y + h; }));
}
// El fondo ya pintado, movido a la cámara actual, con la selección y los nombres encima.
function mostrar(moviendo) {
  const r = cam.s / camBase.s;
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = FONDO; ctx.fillRect(0, 0, lienzo.width, lienzo.height);
  ctx.setTransform(r, 0, 0, r, dpr * (ancho / 2 + (camBase.x - cam.x) * cam.s - ancho / 2 * r), dpr * (alto / 2 + (camBase.y - cam.y) * cam.s - alto / 2 * r));
  ctx.drawImage(base, 0, 0);
  if (elegido >= 0) {
    const o = dueno[elegido], ks = new Set(); dueno.forEach((v, i) => { if (v === o) for (const k of M[i].arcos) if (limite(k)) ks.add(k); });
    poner(ctx, cam); ctx.lineJoin = ctx.lineCap = 'round'; lineas(ctx, ks);
    ctx.strokeStyle = FONDO; ctx.lineWidth = 6 / cam.s; ctx.stroke(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 3 / cam.s; ctx.stroke();
    if (o !== elegido) { ctx.strokeStyle = '#ffc145'; ctx.lineWidth = 3 / cam.s; ctx.stroke(M[elegido].trazo); }
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (!moviendo && cam.s > casa.s * 2.5) {
    ctx.font = '700 13px Rubik,sans-serif'; ctx.textAlign = 'center'; ctx.lineJoin = 'round'; ctx.lineWidth = 3.5; ctx.strokeStyle = FONDO; ctx.fillStyle = '#fff3dc';
    M.forEach((m, i) => {
      const x = (m.x - cam.x) * cam.s + ancho / 2, y = (m.y - cam.y) * cam.s + alto / 2;
      if (x < 0 || y < 0 || x > ancho || y > alto || (dueno[i] !== i && i !== elegido)) return;
      const n = m.nombre.split('/')[0]; if (i !== elegido && ((m.caja[2] - m.caja[0]) * cam.s < 40 || ctx.measureText(n).width > (m.caja[2] - m.caja[0]) * cam.s)) return;
      ctx.strokeText(n, x, y + 4); ctx.fillText(n, x, y + 4);
    });
  }
}
let reposo;
const mover = () => { limitar(); mostrar(true); clearTimeout(reposo); reposo = setTimeout(() => { pintarBase(); mostrar(); }, 130); };
function limitar() { cam.s = Math.max(casa.s * 0.9, Math.min(90, cam.s)); const b = todo; cam.x = Math.max(b[0], Math.min(b[2], cam.x)); cam.y = Math.max(b[1], Math.min(b[3], cam.y)); }
let todo, vuelo = 0;
function volar(k) {
  cancelAnimationFrame(vuelo); clearTimeout(reposo);
  const a = { ...cam }, t0 = performance.now(), dura = quieto ? 1 : 600;
  const paso = (t) => {
    const p = Math.min(1, Math.max(0, (t - t0) / dura)), q = p < 0.5 ? 2 * p * p : 1 - 2 * (1 - p) ** 2, s = Math.exp(Math.log(a.s) + Math.log(k.s / a.s) * q);
    const m = Math.abs(k.s - a.s) < 1e-6 ? q : (1 / a.s - 1 / s) / (1 / a.s - 1 / k.s);
    cam = { x: a.x + (k.x - a.x) * m, y: a.y + (k.y - a.y) * m, s };
    if (p < 1) { mostrar(true); vuelo = requestAnimationFrame(paso); } else { cam = { ...k }; pintarBase(); mostrar(); }
  };
  vuelo = requestAnimationFrame(paso);
}
function medir() {
  const r = $('mapa').getBoundingClientRect(), estaba = cam && casa && Math.abs(cam.s / casa.s - 1) < 0.01;
  ancho = Math.max(1, r.width); alto = Math.max(1, r.height); dpr = Math.min(2, devicePixelRatio || 1);
  for (const c of [lienzo, base]) { c.width = Math.round(ancho * dpr); c.height = Math.round(alto * dpr); }
  casa = encuadrar(todo, 20, 64); casa.y -= 14 / casa.s;
  if (!cam || estaba) cam = { ...casa };
  pintarBase(); mostrar();
}
const acercar = (f, px = ancho / 2, py = alto / 2) => { cancelAnimationFrame(vuelo); const x = (px - ancho / 2) / cam.s + cam.x, y = (py - alto / 2) / cam.s + cam.y; cam.s = Math.max(casa.s * 0.9, Math.min(90, cam.s * f)); cam.x = x - (px - ancho / 2) / cam.s; cam.y = y - (py - alto / 2) / cam.s; mover(); };
const dedos = new Map();
const sitio = (e) => { const r = lienzo.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
lienzo.addEventListener('pointerdown', (e) => { if (!cam) return; cancelAnimationFrame(vuelo); lienzo.setPointerCapture(e.pointerId); dedos.set(e.pointerId, sitio(e)); tocando = dedos.size === 1 ? { p: sitio(e), t: e.timeStamp } : null; });
lienzo.addEventListener('pointermove', (e) => {
  const a = dedos.get(e.pointerId); if (!a) return;
  const b = sitio(e);
  if (tocando && Math.hypot(b[0] - tocando.p[0], b[1] - tocando.p[1]) > 8) tocando = null;
  if (dedos.size === 1) { if (tocando) return; cam.x -= (b[0] - a[0]) / cam.s; cam.y -= (b[1] - a[1]) / cam.s; dedos.set(e.pointerId, b); mover(); return; }
  const otro = [...dedos].find(([k]) => k !== e.pointerId)[1], d0 = Math.hypot(a[0] - otro[0], a[1] - otro[1]), d1 = Math.hypot(b[0] - otro[0], b[1] - otro[1]);
  cam.x -= (b[0] - a[0]) / 2 / cam.s; cam.y -= (b[1] - a[1]) / 2 / cam.s; dedos.set(e.pointerId, b);
  if (d0 > 5) acercar(d1 / d0, (b[0] + otro[0]) / 2, (b[1] + otro[1]) / 2);
});
const soltar = (e) => {
  dedos.delete(e.pointerId);
  if (e.type === 'pointerup' && tocando && e.timeStamp - tocando.t < 500) {
    const x = (tocando.p[0] - ancho / 2) / cam.s + cam.x, y = (tocando.p[1] - alto / 2) / cam.s + cam.y;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const i = M.findIndex((m) => x >= m.caja[0] && x <= m.caja[2] && y >= m.caja[1] && y <= m.caja[3] && ctx.isPointInPath(m.trazo, x, y));
    if (i >= 0) elegir(i, cam.s < casa.s * 3);
  }
  tocando = null;
};
lienzo.addEventListener('pointerup', soltar); lienzo.addEventListener('pointercancel', soltar);
lienzo.addEventListener('wheel', (e) => { if (!cam) return; e.preventDefault(); acercar(Math.exp(-e.deltaY * 0.0016), ...sitio(e)); }, { passive: false });
$('mas').onclick = () => cam && acercar(1.7); $('menos').onclick = () => cam && acercar(1 / 1.7); $('todo').onclick = () => cam && volar({ ...casa });

// ---------- textos ----------
const boton = (i) => `<button type="button" class="link" data-i="${i}">${esc(M[i].nombre)}</button>`;
const lista = (l) => l.length < 2 ? l.join('') : l.slice(0, -1).join(', ') + ' y ' + l.at(-1);
function historia(i) {
  const h = []; let o = i;
  for (const [ep, a, d, g, caen, tira] of partida.b) {
    if (ep > ver) break;
    if (o !== i) { if (caen.includes(o)) { o = g; h.push([ep, o === i ? 'Vuelve a mandar' : `Pasa a manos de ${boton(g)}`]); } continue; }
    if (caen.includes(i)) { o = g; h.push([ep, `Cae ante ${boton(g)}`]); } else if (g === i) {
      if (caen.length) h.push([ep, `Conquista ${lista(caen.map(boton))}`]);
      if (tira.length) h.push([ep, `Tira una muralla de ${lista(tira.map(boton))}`]);
    } else if (tira.includes(i)) h.push([ep, `${boton(g)} le tira una muralla, pero aguanta`]);
  }
  return h;
}
// Puesto final de un municipio caído, como en un battle royale: el primero en caer queda el último.
// Si cae más de una vez (porque lo devuelven a la partida), vale la última.
function puesto(i) {
  let vivos = M.length, p = 0;
  for (const [ep, , , , caen] of partida.b) { if (ep > ver) break; for (const c of caen) { if (c === i) p = vivos; vivos--; } }
  return p;
}
function ficha() {
  const f = $('ficha'); f.hidden = elegido < 0; if (elegido < 0) return;
  
  const m = M[elegido], o = dueno[elegido], vivo = o === elegido, h = historia(elegido), t = imperios().get(o);
  const cae = h.find((x) => x[1].startsWith('Cae')), prov = M.map((q, i) => i).filter((i) => M[i].prov === m.prov), quedan = prov.filter((i) => dueno[i] === i).length, top = vivo ? '' : `Top ${num(puesto(elegido))} de ${num(M.length)}`;
  let cerca = '';
  if (vivo) {
    const v = [...new Set(t.tierras.flatMap((i) => [...M[i].vecinos]).map((i) => dueno[i]))].filter((i) => i !== o).sort((a, b) => M[b].pob - M[a].pob);
    cerca = v.length ? `<p class="tenue">Tiene al lado a ${lista(v.slice(0, 6).map(boton))}${v.length > 6 ? ` y ${v.length - 6} más` : ''}.</p>` : '<p class="tenue">No tiene frontera por tierra: pelea con los que tiene al otro lado del mar.</p>';
    cerca = cerca.replace(/ y (<button[^>]*>[^<]*<\/button>) y (\d+ más)/, ', $1 y $2');
  }
  const muros = enDirecto && vivo ? partida.m[elegido] | 0 : 0;
  f.className = vivo ? '' : 'caido';
  $('veredicto').textContent = `${m.nombre.split('/')[0]}: ${vivo ? 'sigue en pie' : `cayó, ${top.toLowerCase()}`}`; $('veredicto').className = f.className;
  f.innerHTML = `<p class="ver">${vivo ? 'Sigue en pie' : `Cayó en el episodio ${cae[0]}`}</p><h2>${esc(m.nombre)}</h2><p class="tenue">${PROV[m.prov]}, ${num(m.pob)} habitantes</p>`
    + (vivo ? `<p>${t.tierras.length > 1 ? `Manda en ${t.tierras.length} municipios y ${num(t.pob)} habitantes.` : h.length ? 'De momento solo tiene su término.' : 'Todavía no ha peleado.'}${muros ? ' Le queda una muralla.' : ''}</p>` : `<p class="top">${top}</p><p>Ahora es de ${boton(o)}, que tiene ${t.tierras.length} municipios.</p>`)
    + cerca + `<p class="tenue">${m.prov > 49 ? '' : `En la provincia quedan en pie ${num(quedan)} de ${num(prov.length)}.`}</p>`
    + (h.length ? `<ol>${h.map(([e, x]) => `<li><span>Ep. ${e}</span><div>${x}</div></li>`).join('')}</ol>` : '');
}
function resto() {
  const t = [...imperios().values()].sort((a, b) => b.tierras.length - a.tierras.length || b.pob - a.pob);
  $('contador').textContent = `${num(t.length)} imperios en pie`;
  const ds = partida.b.filter((b) => b[0] === ver);
  $('ultimo').innerHTML = ds.length ? `<h2>${enDirecto ? 'Último episodio' : 'Episodio'}: el ${ver}</h2>` + ds.map(([, a, d, g, caen, tira]) => `<div class="duelo"><p>${caen.length ? `<b class="g">${boton(g)}</b> conquista <b class="p">${lista(caen.map(boton))}</b>` : `<b class="g">${boton(g)}</b> no puede con ${lista(tira.map(boton))}, pero le tira una muralla`}${caen.length && tira.length ? ` y tira una muralla de ${lista(tira.map(boton))}` : ''}</p></div>`).join('') : '<h2>Así empezó la partida</h2><p class="nota">Cada municipio, dueño de lo suyo.</p>';
  const grandes = ver ? t.slice(0, cuantos) : [];
  $('clasif').innerHTML = grandes.length ? `<h2>Clasificación</h2><p class="nota">Por municipios que controla cada imperio. En empate, va antes quien suma más habitantes.</p><ol>${grandes.map((q, i) => `<li><button type="button" data-i="${q.id}"><span class="n">${i + 1}</span><span>${esc(M[q.id].nombre)}<small>${PROV[M[q.id].prov]}, ${num(q.pob)} hab.</small></span><span class="t">${q.tierras.length}</span></button></li>`).join('')}</ol>${cuantos < 50 ? '<button id="masclas" type="button">Ver los 50 primeros</button>' : ''}` : '';
}
function estado() {
  if (!partida.hora) return;
  const d = new Date(partida.hora), dia = (x) => x.toLocaleDateString('es-ES', { timeZone: 'Europe/Madrid', day: 'numeric', month: 'long' });
  const cuando = dia(d) === dia(new Date()) ? 'hoy' : `el ${dia(d)}`;
  $('estado').textContent = `La partida va por el episodio ${partida.ep}, publicado ${cuando} a las ${d.toLocaleTimeString('es-ES', { timeZone: 'Europe/Madrid', hour: '2-digit', minute: '2-digit' })}.`;
}

// ---------- tiempo ----------
let marcha = 0;
function ir(e, todoElMapa) {
  const antes = dueno; ver = e; enDirecto = e === partida.ep; dueno = reparto(e);
  $('linea').value = e; $('directo').setAttribute('aria-pressed', enDirecto); $('cual').textContent = enDirecto ? 'Ahora' : `Ep. ${e}`; $('directo').title = enDirecto ? '' : 'Volver al último episodio';
  if (antes && !todoElMapa) { const l = []; dueno.forEach((o, i) => { if (o !== antes[i]) l.push(i); }); if (l.length > 400) pintarBase(); else if (l.length) { const v = new Set(l); for (const i of l) { dueno.forEach((o, j) => { if (o === dueno[i]) v.add(j); }); } tierras([...v]); } mostrar(); }
  resto(); ficha();
}
const parar = () => { clearInterval(marcha); marcha = 0; $('play').innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4l13 8-13 8z"/></svg>'; $('play').setAttribute('aria-label', 'Ver la partida desde el principio'); };
$('play').onclick = () => {
  if (!partida) return; if (marcha) return parar();
  if (enDirecto) { ir(0); if (elegido < 0) volar({ ...casa }); }
  $('play').innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 4h4v16H6zM14 4h4v16h-4z"/></svg>'; $('play').setAttribute('aria-label', 'Parar');
  marcha = setInterval(() => { ir(ver + 1); if (enDirecto) parar(); }, 220);
};
$('linea').oninput = (e) => { parar(); if (partida) ir(+e.target.value); };
$('directo').onclick = () => { parar(); if (partida && !enDirecto) ir(partida.ep); };

// ---------- buscar y elegir ----------
function elegir(i, acerca = true, sube) {
  elegido = i; guarda('lgc-pueblo', M[i].nombre + '|' + M[i].prov); ficha();
  const o = dueno[i], mio = []; dueno.forEach((v, j) => { if (v === o) mio.push(j); });
  if (acerca) volar(encuadrar(cajaDe(mio), ancho * 0.45, alto * 0.45, 26)); else mostrar();
  if (sube) scrollTo({ top: 0, behavior: quieto ? 'auto' : 'smooth' });
}
let halla = [], marca = 0;
const pintarLista = () => { $('lista').innerHTML = halla.length ? halla.map((i, k) => `<li role="option" data-b="${i}" aria-selected="${k === marca}">${esc(M[i].nombre)}<small>${PROV[M[i].prov]}</small></li>`).join('') : '<li class="nadie">No hay ningún municipio con ese nombre</li>'; };
const cerrar = () => { $('lista').hidden = true; $('buscar').setAttribute('aria-expanded', 'false'); };
$('buscar').addEventListener('input', () => {
  const q = llano($('buscar').value); if (!M || !dueno || !q) return cerrar();
  const nota = (m) => { let n = 9; for (const c of m.claves) n = Math.min(n, c === q ? 0 : c.startsWith(q) ? 1 : (' ' + c).includes(' ' + q) ? 2 : 9); return n; };
  halla = M.map((m, i) => [nota(m), -m.pob, i]).filter((x) => x[0] < 9).sort((a, b) => a[0] - b[0] || a[1] - b[1]).slice(0, 20).map((x) => x[2]); marca = 0;
  pintarLista(); $('lista').hidden = false; $('buscar').setAttribute('aria-expanded', 'true');
});
const escoger = (i) => { cerrar(); $('buscar').value = ''; $('buscar').blur(); elegir(i, true, true); };
$('buscar').addEventListener('keydown', (e) => {
  if (e.key === 'Escape') return cerrar(); if ($('lista').hidden || !halla.length) return;
  if (e.key === 'Enter') { e.preventDefault(); escoger(halla[marca]); }
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); marca = (marca + (e.key === 'ArrowDown' ? 1 : halla.length - 1)) % halla.length; pintarLista(); $('lista').children[marca].scrollIntoView({ block: 'nearest' }); }
});
$('lista').addEventListener('mousedown', (e) => e.preventDefault());
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-b]'); if (b) return escoger(+b.dataset.b);
  const i = e.target.closest('[data-i]'); if (i) return elegir(+i.dataset.i, true, true);
  if (e.target.id === 'masclas') { cuantos = 50; resto(); return; }
  if (!e.target.closest('.combo')) cerrar();
});

// ---------- arranque y directo ----------
async function mirar() {
  if (document.hidden) return;
  try {
    const p = await traer('partida.json'); if (p.ep === partida.ep) return estado();
    const seguia = enDirecto && !marcha; partida = p; $('linea').max = p.ep; estado();
    if (seguia) { ir(p.ep); $('contador').textContent = `Nuevo: episodio ${p.ep}`; setTimeout(resto, 6000); } else { enDirecto = false; ir(ver); }
  } catch { /* sin conexión: se vuelve a probar en un minuto */ }
}
(async () => {
  try {
    const [d, p] = await Promise.all([traer('mapa.json', (n) => { $('aviso').textContent = `Cargando el mapa… ${(n / 1e6).toFixed(1).replace('.', ',')} MB`; }), traer('partida.json')]);
    montar(d); partida = p; todo = cajaDe(M.map((_, i) => i)); $('linea').max = p.ep;
    dueno = reparto(p.ep); medir(); ir(p.ep, true); estado(); $('aviso').textContent = '';
    const mio = guarda('lgc-pueblo'); if (mio) { const i = M.findIndex((m) => m.nombre + '|' + m.prov === mio); if (i >= 0) elegir(i); }
    const ro = new ResizeObserver(medir); ro.observe($('mapa'));
    document.fonts?.ready.then(() => mostrar());
    setInterval(mirar, 60000); document.addEventListener('visibilitychange', mirar);
  } catch (e) { console.error(e); $('aviso').textContent = 'No se ha podido cargar el mapa. Vuelve a abrir la página.'; }
})();
}
