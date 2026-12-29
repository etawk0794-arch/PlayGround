(() => {
  'use strict';
  const canvas = document.getElementById('universe');
  const ctx = canvas.getContext('2d');
  const stage = document.getElementById('stageWrap');
  const $ = (id) => document.getElementById(id);
  const G = 0.12;
  const names = { planet: ['Kepler', 'Aurelia', 'Vesper', 'Nerine', 'Calypso', 'Orion'], moon: ['Selene', 'Luna', 'Tethys', 'Nix'], star: ['Aster', 'Helios', 'Nova'], blackhole: ['Singularity', 'Umbra'], asteroid: ['Cinder', 'Rook', 'Pallas'] };
  const palette = { planet: ['#69b9c9', '#8e74c8', '#d98e67', '#5a9c7d', '#72a9db'], moon: ['#a4a9b5', '#c4aa8d', '#8e99a7'], star: ['#ffcc7b', '#f18b60', '#d9e7ff'], blackhole: ['#8c72bc'], asteroid: ['#af8770', '#91857e'] };
  let bodies = [], selected = null, tool = 'select', paused = false, simTime = 0, speedIndex = 0, showOrbits = true, showChart = false;
  const speeds = [1, 2, 5, 10, 25, 50, 100];
  let camera = { x: 0, y: 0, zoom: 1 }, width = 0, height = 0, dpr = 1, stars = [], pointer = null, drag = null, lastFrame = performance.now(), toastTimer;
  let bodySequence = 0;

  function body(type, name, x, y, mass, radius, color, extra = {}) {
    return { id: ++bodySequence, type, name, x, y, vx: 0, vy: 0, mass, radius, color, temp: extra.temp ?? (type === 'star' ? 5800 : type === 'blackhole' ? 900 : 288), water: extra.water ?? 35, atmo: extra.atmo ?? 0.6, trails: [], angle: Math.random() * Math.PI * 2, ...extra };
  }
  function setScene(scene) {
    bodies = []; simTime = 0; camera = { x: 0, y: 0, zoom: 1 }; selected = null; bodySequence = 0;
    if (scene === 'solar') {
      const sun = body('star', 'Sol', 0, 0, 100000, 22, '#ffc46f', { temp: 5778 }); bodies.push(sun);
      const venus = body('planet', 'Venus', 105, 0, 0.82, 6, '#d99368', { temp: 737, water: 0, atmo: 92 }); venus.vy = Math.sqrt(G * sun.mass / 105); bodies.push(venus);
      const earth = body('planet', 'Earth', 170, 0, 1, 8, '#59a9be', { temp: 288, water: 71, atmo: 1 }); earth.vy = Math.sqrt(G * sun.mass / 170); bodies.push(earth);
      const moon = body('moon', 'Moon', 183, 0, 0.0123, 3.1, '#aeb2bb', { temp: 220, water: 0, atmo: 0 }); moon.vy = earth.vy + Math.sqrt(G * earth.mass / 13); bodies.push(moon);
      const mars = body('planet', 'Mars', 245, 0, 0.107, 6.4, '#c76e53', { temp: 210, water: 8, atmo: 0.01 }); mars.vy = Math.sqrt(G * sun.mass / 245); bodies.push(mars);
      const jupiter = body('planet', 'Jupiter', 335, 0, 28, 17, '#d7ad82', { temp: 165, water: 0, atmo: 180, ring: true }); jupiter.vy = Math.sqrt(G * sun.mass / 335); bodies.push(jupiter);
      selected = earth;
    } else if (scene === 'earth-moon') {
      const earth = body('planet', 'Earth', 0, 0, 1, 19, '#59a9be', { temp: 288, water: 71, atmo: 1 }); bodies.push(earth);
      const moon = body('moon', 'Moon', 93, 0, 0.0123, 7, '#aeb2bb', { temp: 220, water: 0, atmo: 0 }); moon.vy = Math.sqrt(G * earth.mass / 93); bodies.push(moon); selected = earth;
    } else if (scene === 'binary') {
      const a = body('star', 'Aster A', -90, 0, 54000, 18, '#ffd27f', { temp: 6200 });
      const b = body('star', 'Aster B', 90, 0, 44000, 15, '#ff9c6d', { temp: 4900 });
      const v = Math.sqrt(G * (a.mass + b.mass) / 180) * 0.5; a.vy = -v; b.vy = v; bodies.push(a, b);
      const p = body('planet', 'Tandem', 0, 225, 1.8, 8, '#64b9c0'); p.vx = Math.sqrt(G * (a.mass + b.mass) / 225) * 0.72; bodies.push(p); selected = a;
    } else if (scene === 'asteroids') {
      const sun = body('star', 'Sol', 0, 0, 100000, 20, '#ffc46f', { temp: 5778 }); bodies.push(sun);
      for (let i = 0; i < 36; i++) { const a = Math.random() * Math.PI * 2, r = 130 + Math.random() * 175; const b = body('asteroid', `Rock ${String(i + 1).padStart(2, '0')}`, Math.cos(a) * r, Math.sin(a) * r, 0.003 + Math.random() * 0.015, 1.6 + Math.random() * 2.4, palette.asteroid[i % 2][0]); const v = Math.sqrt(G * sun.mass / r); b.vx = -Math.sin(a) * v; b.vy = Math.cos(a) * v; bodies.push(b); }
      selected = bodies[4];
    } else if (scene === 'collision') {
      const a = body('planet', 'Theia', -150, -30, 0.8, 12, '#d47b5d', { temp: 420 }); a.vx = 10;
      const b = body('planet', 'Proto-Earth', 115, 15, 1, 15, '#5eabc1', { temp: 290, water: 55 }); b.vx = -7; bodies.push(a, b); selected = b;
    }
    paused = false; speedIndex = 0;
    camera.x = 0; camera.y = 0; camera.zoom = 1;
    $('presetSelect').value = scene;
    $('sceneName').textContent = scene === 'solar' ? 'SOL SYSTEM' : scene.toUpperCase().replace('-', ' ');
    $('stageSceneName').textContent = ({ solar: 'The Solar System', binary: 'Aster Binary', 'earth-moon': 'Earth & Moon', asteroids: 'Asteroid Field', collision: 'Impact Experiment' })[scene];
    $('sceneState').textContent = 'LIVE SIMULATION';
    updateSelection(); updateCounts(); toast(`Loaded ${$('stageSceneName').textContent}`); updateChart();
  }
  function resize() {
    const rect = stage.getBoundingClientRect(); width = rect.width; height = rect.height; dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * dpr); canvas.height = Math.round(height * dpr); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    let seed = 19371; const rand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    stars = Array.from({ length: Math.floor(width * height / 2000) + 100 }, () => ({ x: rand() * width, y: rand() * height, r: rand() * 1.15 + 0.15, a: rand() * 0.6 + 0.12, tw: rand() * 4 + 1 }));
  }
  function worldToScreen(x, y) { return { x: width / 2 + camera.x + x * camera.zoom, y: height / 2 + camera.y + y * camera.zoom }; }
  function screenToWorld(x, y) { return { x: (x - width / 2 - camera.x) / camera.zoom, y: (y - height / 2 - camera.y) / camera.zoom }; }
  function visualRadius(b) { return Math.max(b.type === 'asteroid' ? 1.5 : 2.2, b.radius * camera.zoom); }
  function drawBackground(now) {
    ctx.clearRect(0, 0, width, height);
    const nebula = ctx.createRadialGradient(width * .51, height * .47, 10, width * .51, height * .47, Math.max(width, height) * .72);
    nebula.addColorStop(0, '#111827'); nebula.addColorStop(.42, '#0c111d'); nebula.addColorStop(1, '#070a11'); ctx.fillStyle = nebula; ctx.fillRect(0, 0, width, height);
    const glow = ctx.createRadialGradient(width * .77, height * .22, 0, width * .77, height * .22, width * .38); glow.addColorStop(0, '#28214512'); glow.addColorStop(1, '#11152300'); ctx.fillStyle = glow; ctx.fillRect(0, 0, width, height);
    for (const s of stars) { const twinkle = .77 + Math.sin(now / 900 + s.tw) * .2; ctx.globalAlpha = s.a * twinkle; ctx.fillStyle = '#dce8f7'; ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2); ctx.fill(); }
    ctx.globalAlpha = 1;
    // Extremely subtle coordinate dust / crosshair at system origin
    const origin = worldToScreen(0, 0); ctx.strokeStyle = '#8fa0b308'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(origin.x - 8, origin.y); ctx.lineTo(origin.x + 8, origin.y); ctx.moveTo(origin.x, origin.y - 8); ctx.lineTo(origin.x, origin.y + 8); ctx.stroke();
  }
  function drawOrbits() {
    if (!showOrbits) return;
    ctx.save(); ctx.lineWidth = 1;
    for (const b of bodies) {
      if (b.type === 'star' || b.trails.length < 2) continue;
      ctx.beginPath();
      for (let i = 0; i < b.trails.length; i++) { const p = worldToScreen(b.trails[i].x, b.trails[i].y); i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y); }
      ctx.strokeStyle = b === selected ? `${b.color}64` : `${b.color}36`; ctx.stroke();
    }
    ctx.restore();
  }
  function drawBody(b, now) {
    const p = worldToScreen(b.x, b.y), r = visualRadius(b); b.angle += .002;
    ctx.save();
    if (b.type === 'blackhole') {
      const halo = ctx.createRadialGradient(p.x, p.y, r * .8, p.x, p.y, r * 2.8); halo.addColorStop(0, '#bb8dff48'); halo.addColorStop(.55, '#a875e533'); halo.addColorStop(1, '#7959c200'); ctx.fillStyle = halo; ctx.beginPath(); ctx.arc(p.x, p.y, r * 2.8, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#e0b0ff9a'; ctx.lineWidth = Math.max(1, r * .16); ctx.beginPath(); ctx.ellipse(p.x, p.y, r * 1.65, r * .5, -.28, 0, Math.PI * 2); ctx.stroke();
      const g = ctx.createRadialGradient(p.x - r * .2, p.y - r * .2, 0, p.x, p.y, r); g.addColorStop(0, '#030309'); g.addColorStop(.72, '#080711'); g.addColorStop(1, '#402657'); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.fill();
    } else {
      if (b.type === 'star') { const aura = ctx.createRadialGradient(p.x, p.y, r * .2, p.x, p.y, r * 3); aura.addColorStop(0, `${b.color}58`); aura.addColorStop(.3, `${b.color}23`); aura.addColorStop(1, `${b.color}00`); ctx.fillStyle = aura; ctx.beginPath(); ctx.arc(p.x, p.y, r * 3, 0, Math.PI * 2); ctx.fill(); }
      else if (b.atmo > .2) { const ag = ctx.createRadialGradient(p.x, p.y, r * .65, p.x, p.y, r * 1.65); ag.addColorStop(0, `${b.color}00`); ag.addColorStop(.72, `${b.color}00`); ag.addColorStop(1, `${b.color}35`); ctx.fillStyle = ag; ctx.beginPath(); ctx.arc(p.x, p.y, r * 1.65, 0, Math.PI * 2); ctx.fill(); }
      if (b.ring) { ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(-.25); ctx.strokeStyle = '#dec6a26b'; ctx.lineWidth = Math.max(2, r * .38); ctx.beginPath(); ctx.ellipse(0, 0, r * 1.8, r * .6, 0, Math.PI * 1.05, Math.PI * 1.95); ctx.stroke(); ctx.restore(); }
      const g = ctx.createRadialGradient(p.x - r * .36, p.y - r * .4, r * .04, p.x + r * .12, p.y + r * .12, r * 1.35);
      if (b.type === 'star') { g.addColorStop(0, '#fff7d6'); g.addColorStop(.24, b.color); g.addColorStop(.78, '#e58a48'); g.addColorStop(1, '#743a37'); }
      else { g.addColorStop(0, lighten(b.color, .8)); g.addColorStop(.28, b.color); g.addColorStop(.8, darken(b.color, .52)); g.addColorStop(1, '#090d15'); }
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.fill();
      if (b.type === 'planet' && b.water > 10 && r > 5) { ctx.globalAlpha = Math.min(.38, b.water / 240); ctx.fillStyle = '#63d2db'; ctx.beginPath(); ctx.ellipse(p.x + r * .16, p.y - r * .12, r * .28, r * .17, -.6, 0, Math.PI * 2); ctx.fill(); ctx.globalAlpha = 1; }
      if (b.type !== 'star' && r > 5) { ctx.fillStyle = '#07101c5a'; ctx.beginPath(); ctx.ellipse(p.x + r * .48, p.y + r * .1, r * .36, r * .86, -.15, -Math.PI / 2, Math.PI / 2); ctx.fill(); }
      if (b.ring) { ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(-.25); ctx.strokeStyle = '#eedbb8a3'; ctx.lineWidth = Math.max(1, r * .3); ctx.beginPath(); ctx.ellipse(0, 0, r * 1.8, r * .6, 0, -.05, Math.PI + .05); ctx.stroke(); ctx.restore(); }
    }
    if (b === selected) {
      ctx.strokeStyle = '#8ae5d8'; ctx.globalAlpha = .68 + Math.sin(now / 230) * .18; ctx.lineWidth = 1; ctx.setLineDash([3, 4]); ctx.beginPath(); ctx.arc(p.x, p.y, r + 6, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1;
      ctx.strokeStyle = '#b8fff533'; ctx.beginPath(); ctx.arc(p.x, p.y, r + 10, 0, Math.PI * 2); ctx.stroke();
    }
    if (r > 2.7 && (b === selected || r > 8 || camera.zoom > 1.4)) { ctx.font = '10px "DM Mono", monospace'; ctx.textAlign = 'center'; ctx.fillStyle = b === selected ? '#d9f1ee' : '#aab4c3'; ctx.globalAlpha = b === selected ? .88 : .66; ctx.fillText(b.name, p.x, p.y + r + 17); }
    ctx.restore();
  }
  function lighten(hex, amount) { return shade(hex, amount); }
  function darken(hex, amount) { return shade(hex, -amount); }
  function shade(hex, amount) { const c = hex.replace('#', ''); let [r, g, b] = [parseInt(c.slice(0, 2), 16), parseInt(c.slice(2, 4), 16), parseInt(c.slice(4, 6), 16)]; [r, g, b] = [r, g, b].map(v => Math.max(0, Math.min(255, Math.round(v + (amount >= 0 ? 255 - v : v) * amount)))); return `rgb(${r},${g},${b})`; }
  function drawEffects(now) {
    effects = effects.filter(e => now - e.t < e.life);
    for (const e of effects) { const age = (now - e.t) / e.life, p = worldToScreen(e.x, e.y); ctx.globalAlpha = 1 - age; ctx.strokeStyle = e.color; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(p.x, p.y, (8 + age * 45) * camera.zoom, 0, Math.PI * 2); ctx.stroke(); }
    ctx.globalAlpha = 1;
  }
  let effects = [];
  function frame(now) {
    const realDt = Math.min(.05, (now - lastFrame) / 1000); lastFrame = now;
    if (!paused && bodies.length) {
      const simulationSeconds = realDt * (speeds[speedIndex] * 8);
      const steps = Math.max(1, Math.ceil(simulationSeconds / .045)); const dt = simulationSeconds / steps;
      for (let i = 0; i < steps; i++) physics(dt);
      simTime += simulationSeconds; updateDynamicReadouts();
    }
    drawBackground(now); drawOrbits(); for (const b of bodies.slice().sort((a, b) => (a.type === 'star' ? -1 : 0) - (b.type === 'star' ? -1 : 0))) drawBody(b, now); drawEffects(now);
    if (drag && drag.kind === 'throw') { const p = worldToScreen(drag.body.x, drag.body.y); ctx.strokeStyle = '#75e2d5a8'; ctx.lineWidth = 1.5; ctx.setLineDash([4, 4]); ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(pointer.x, pointer.y); ctx.stroke(); ctx.setLineDash([]); }
    requestAnimationFrame(frame);
  }
  function physics(dt) {
    const n = bodies.length, ax = new Float64Array(n), ay = new Float64Array(n);
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      const a = bodies[i], b = bodies[j], dx = b.x - a.x, dy = b.y - a.y, d2 = dx * dx + dy * dy + 36, inv = 1 / Math.sqrt(d2), force = G / d2;
      ax[i] += dx * inv * force * b.mass; ay[i] += dy * inv * force * b.mass;
      ax[j] -= dx * inv * force * a.mass; ay[j] -= dy * inv * force * a.mass;
    }
    for (let i = 0; i < n; i++) { const b = bodies[i]; if (drag?.body === b && drag.kind === 'throw') continue; b.vx += ax[i] * dt; b.vy += ay[i] * dt; b.x += b.vx * dt; b.y += b.vy * dt; }
    for (let i = bodies.length - 1; i >= 0; i--) for (let j = i - 1; j >= 0; j--) {
      const a = bodies[i], b = bodies[j], dist = Math.hypot(a.x - b.x, a.y - b.y);
      if (dist < Math.max(5, (a.radius + b.radius) * .72) && a.type !== 'blackhole' && b.type !== 'blackhole') { collide(a, b); break; }
    }
    for (const b of bodies) { if (Math.random() < .24) { b.trails.push({ x: b.x, y: b.y }); if (b.trails.length > 150) b.trails.shift(); } }
  }
  function collide(a, b) {
    const keep = a.mass >= b.mass ? a : b, gone = keep === a ? b : a, total = a.mass + b.mass;
    keep.vx = (a.vx * a.mass + b.vx * b.mass) / total; keep.vy = (a.vy * a.mass + b.vy * b.mass) / total;
    keep.x = (a.x * a.mass + b.x * b.mass) / total; keep.y = (a.y * a.mass + b.y * b.mass) / total;
    keep.mass = total; keep.radius = Math.sqrt(a.radius * a.radius + b.radius * b.radius); keep.temp = Math.round((a.temp * a.mass + b.temp * b.mass) / total + 420); keep.name = `${keep.name} + ${gone.name}`; keep.color = '#e98c62';
    keep.trails = []; bodies.splice(bodies.indexOf(gone), 1); effects.push({ x: keep.x, y: keep.y, t: performance.now(), life: 800, color: '#ffb670' });
    if (selected === gone) selected = keep; updateSelection(); updateCounts(); toast('Impact — bodies merged');
  }
  function updateCounts() { $('bodyCount').textContent = `${String(bodies.length).padStart(2, '0')} BODIES`; }
  function updateDynamicReadouts() {
    $('elapsedTime').textContent = `${(simTime / (60 * 60 * 24 * 365) * 120).toFixed(1)} YEARS`;
    $('simDate').textContent = `DAY ${String(Math.floor(simTime / 10) + 1).padStart(3, '0')}`;
    if (selected && bodies.includes(selected)) updateStats();
  }
  function updateStats() {
    if (!selected) return;
    const star = bodies.filter(b => b.type === 'star').sort((a, b) => b.mass - a.mass)[0];
    const dist = star ? Math.hypot(selected.x - star.x, selected.y - star.y) : 0;
    const speed = Math.hypot(selected.vx, selected.vy);
    $('orbitalSpeed').innerHTML = `${(speed * 3.6).toFixed(1)} <small>km/s</small>`;
    $('distanceValue').innerHTML = `${(dist / 170).toFixed(2)} <small>AU</small>`;
    $('scaleReadout').innerHTML = `${(1 / camera.zoom).toFixed(2)} AU <em>/ 240 px</em>`;
  }
  function updateSelection() {
    if (selected && !bodies.includes(selected)) selected = null;
    const b = selected, empty = !b;
    $('emptyInspector').classList.toggle('hidden', !empty);
    document.querySelectorAll('.property-row,.object-stats').forEach(el => el.classList.toggle('hidden', empty));
    $('selectedName').textContent = b ? b.name : 'No body selected'; $('selectedType').textContent = b ? b.type.toUpperCase() : '—';
    $('selectedOrb').style.background = b ? `radial-gradient(circle at 30% 28%,${lighten(b.color,.7)},${b.color} 48%,#101722 100%)` : 'transparent';
    $('massInput').value = b ? Math.min(100, Math.max(1, b.mass)) : 1;
    $('radiusInput').value = b ? Math.min(38, Math.max(3, b.radius)) : 3;
    $('tempInput').value = b ? Math.min(1200, Math.max(30, b.temp)) : 30;
    $('waterInput').value = b ? b.water : 0; $('atmoInput').value = b ? Math.min(100, b.atmo) : 0;
    updatePropertyLabels(); if (b) updateStats(); updateChart();
  }
  function updatePropertyLabels() {
    if (!selected) return;
    $('massValue').textContent = `${selected.mass.toFixed(selected.mass < 10 ? 2 : 0)} M⊕`;
    $('radiusValue').textContent = `${(selected.radius / (selected.type === 'star' ? 22 : 8)).toFixed(2)} R⊕`;
    $('tempValue').textContent = `${Math.round(selected.temp)} K`;
    $('waterValue').textContent = `${Math.round(selected.water)}%`;
    $('atmoValue').textContent = `${selected.atmo.toFixed(2)} atm`;
    [['massInput', selected.mass / 100], ['radiusInput', selected.radius / 38], ['tempInput', selected.temp / 1200], ['waterInput', selected.water / 100], ['atmoInput', selected.atmo / 100]].forEach(([id, p]) => { const el = $(id); el.style.background = `linear-gradient(90deg,#5bcfc3 0%,#5bcfc3 ${Math.max(0,Math.min(100,p*100))}%,#2b3442 ${Math.max(0,Math.min(100,p*100))}%,#2b3442 100%)`; });
  }
  function updateChart() {
    if (!showChart) return;
    const chart = $('chartContent'), sorted = bodies.slice().sort((a, b) => b.mass - a.mass).slice(0, 6), max = Math.log10(Math.max(1, sorted[0]?.mass || 1) + 1);
    chart.innerHTML = sorted.map(b => `<div class="chart-row"><span>${escapeHtml(b.name.length > 8 ? b.name.slice(0,8) : b.name)}</span><div class="chart-bar"><i style="width:${Math.max(5,Math.log10(b.mass+1)/max*100)}%;background:${b.color}"></i></div><b>${b.mass < 10 ? b.mass.toFixed(2) : b.mass.toFixed(0)}</b></div>`).join('') || '<span class="field-label">No objects in scene</span>';
  }
  function escapeHtml(s) { return s.replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
  function toast(message) { const t = $('toast'); t.textContent = message; t.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 1900); }
  function setTool(next) { tool = next; document.querySelectorAll('.tool-button[data-tool]').forEach(b => b.classList.toggle('active', b.dataset.tool === next)); $('addHint').classList.toggle('hidden', next !== 'add'); canvas.style.cursor = next === 'add' ? 'copy' : next === 'force' ? 'grab' : next === 'laser' ? 'crosshair' : 'crosshair'; }
  function pick(x, y) { const w = screenToWorld(x, y); return bodies.slice().sort((a,b) => visualRadius(b) - visualRadius(a)).find(b => Math.hypot(b.x-w.x,b.y-w.y) < Math.max(visualRadius(b)+7, 9)); }
  function randomName(type) { const opts = names[type] || names.planet; return opts[Math.floor(Math.random() * opts.length)] + (bodies.filter(b => b.type === type).length > 0 ? ` ${bodies.filter(b => b.type === type).length + 1}` : ''); }
  function addBody(type, position) {
    const w = position || screenToWorld(width * .55, height * .47), defs = { planet: [1, 8, '#62aebc'], moon: [.012, 3.5, '#a6aab2'], star: [42000, 18, '#ffbd69'], blackhole: [85000, 13, '#886db6'] };
    const [mass, radius, color] = defs[type] || defs.planet, b = body(type, randomName(type), w.x, w.y, mass, radius, color, { temp: type === 'star' ? 5200 : 288, water: type === 'planet' ? 35 : 0, atmo: type === 'planet' ? .8 : 0 });
    const attractor = bodies.filter(o => o.type === 'star' || o.type === 'planet').sort((a, c) => Math.hypot(a.x-w.x,a.y-w.y)-Math.hypot(c.x-w.x,c.y-w.y))[0];
    if (attractor && type !== 'star' && type !== 'blackhole') { const dx = w.x - attractor.x, dy = w.y - attractor.y, r = Math.max(32, Math.hypot(dx,dy)), v = Math.sqrt(G * attractor.mass / r); b.vx = -dy/r*v; b.vy = dx/r*v; }
    bodies.push(b); selected = b; updateSelection(); updateCounts(); toast(`${b.name} added to system`); return b;
  }
  function explode(b) {
    if (!b || b.type === 'star') { if (b?.type === 'star') { b.temp = 120000; b.mass *= .72; b.radius *= 1.5; b.color = '#d9eaff'; effects.push({x:b.x,y:b.y,t:performance.now(),life:1300,color:'#acd8ff'}); toast(`${b.name} went supernova`); }
      else toast('Select a body to trigger an explosion'); return; }
    const n = Math.min(12, Math.max(5, Math.round(b.mass * 5))), replacements = [];
    for (let i = 0; i < n; i++) { const a = Math.PI * 2 * i / n + Math.random() * .2, speed = 3 + Math.random() * 5; const f = body('asteroid', `${b.name} debris`, b.x + Math.cos(a) * b.radius, b.y + Math.sin(a) * b.radius, b.mass / n, Math.max(1.7, b.radius / Math.sqrt(n)), i % 2 ? '#c17f67' : '#e5b47b'); f.vx = b.vx + Math.cos(a) * speed; f.vy = b.vy + Math.sin(a) * speed; replacements.push(f); }
    effects.push({x:b.x,y:b.y,t:performance.now(),life:900,color:'#ffb76b'}); bodies.splice(bodies.indexOf(b),1,...replacements); selected = replacements[0]; updateSelection(); updateCounts(); toast('Impact detonation — debris field created');
  }
  function laser(b) { if (!b) { toast('Aim the laser at a body'); return; } b.temp += b.type === 'star' ? 18000 : 450; b.color = b.type === 'star' ? '#f5f0ff' : '#ef744e'; effects.push({x:b.x,y:b.y,t:performance.now(),life:550,color:'#6de7ff'}); selected = b; updateSelection(); toast(`${b.name} heated by laser`); }
  function updateZoom(value, anchorX = width / 2, anchorY = height / 2) { const before = screenToWorld(anchorX, anchorY); camera.zoom = Math.max(.35, Math.min(3.2, value)); const after = worldToScreen(before.x, before.y); camera.x += anchorX - after.x; camera.y += anchorY - after.y; $('zoomValue').textContent = `${Math.round(camera.zoom * 100)}%`; updateStats(); }
  function pointerDown(e) {
    const r = canvas.getBoundingClientRect(), x = e.clientX-r.left, y=e.clientY-r.top; pointer={x,y}; const found=pick(x,y);
    if (tool === 'add') { addBody(window.pendingBodyType || 'planet', screenToWorld(x,y)); window.pendingBodyType='planet'; setTool('select'); return; }
    if (tool === 'laser') { laser(found); return; }
    if (tool === 'explode') { explode(found || selected); return; }
    if (tool === 'force') { if(found){selected=found; updateSelection(); drag={kind:'throw',body:found,startX:x,startY:y}; canvas.setPointerCapture(e.pointerId);} else drag={kind:'pan',startX:x,startY:y,camX:camera.x,camY:camera.y}; return; }
    if (found) { selected=found; updateSelection(); drag={kind:'throw',body:found,startX:x,startY:y}; canvas.setPointerCapture(e.pointerId); }
    else drag={kind:'pan',startX:x,startY:y,camX:camera.x,camY:camera.y};
  }
  function pointerMove(e) {
    const r=canvas.getBoundingClientRect(), x=e.clientX-r.left,y=e.clientY-r.top; pointer={x,y};
    if(drag?.kind==='pan'){camera.x=drag.camX+(x-drag.startX);camera.y=drag.camY+(y-drag.startY);}
    else if(drag?.kind==='throw'){const p=worldToScreen(drag.body.x,drag.body.y);if(Math.hypot(x-drag.startX,y-drag.startY)>4){drag.moved=true;} }
    const found=pick(x,y), tip=$('objectTooltip');
    if(found&&!drag&&!(['add','laser','explode'].includes(tool))){tip.style.display='block';tip.style.left=`${Math.min(width-140,x+13)}px`;tip.style.top=`${Math.max(7,y-28)}px`;tip.textContent=`${found.name}  ·  ${found.mass.toFixed(found.mass<10?2:0)} M⊕`;canvas.style.cursor='pointer';}
    else {tip.style.display='none';if(!drag)canvas.style.cursor=tool==='add'?'copy':'crosshair';}
  }
  function pointerUp(e) {
    if(drag?.kind==='throw'&&drag.moved){const r=canvas.getBoundingClientRect(),x=e.clientX-r.left,y=e.clientY-r.top,dx=x-drag.startX,dy=y-drag.startY;drag.body.vx+=dx*.075/camera.zoom;drag.body.vy+=dy*.075/camera.zoom;drag.body.trails=[];toast(`${drag.body.name} velocity changed`);}
    drag=null;
  }
  canvas.addEventListener('pointerdown',pointerDown);canvas.addEventListener('pointermove',pointerMove);canvas.addEventListener('pointerup',pointerUp);canvas.addEventListener('pointercancel',pointerUp);
  canvas.addEventListener('wheel',e=>{e.preventDefault();updateZoom(camera.zoom*(e.deltaY<0?1.12:.89),e.offsetX,e.offsetY);},{passive:false});
  document.querySelectorAll('.tool-button[data-tool]').forEach(btn=>btn.addEventListener('click',()=>setTool(btn.dataset.tool)));
  $('playPause').addEventListener('click',togglePause); function togglePause(){paused=!paused;$('playPause').textContent=paused?'▶':'Ⅱ';$('runState').textContent=paused?'PAUSED':'RUNNING';$('sceneState').textContent=paused?'SIMULATION PAUSED':'LIVE SIMULATION';$('timeStatus').classList.toggle('paused',paused);}
  $('stepBack').addEventListener('click',()=>{simTime=Math.max(0,simTime-1);});$('stepForward').addEventListener('click',()=>{if(paused)physics(.1);else toast('Pause time to step through the simulation');});
  $('speedButton').addEventListener('click',()=>{speedIndex=(speedIndex+1)%speeds.length;updateSpeed();});
  function updateSpeed(){const s=speeds[speedIndex];$('speedButton').textContent=`${s}×`;$('speedCaption').textContent=s===1?'REAL TIME':s<25?'FAST FORWARD':'EXTREME';$('timeSlider').value=String(Math.round(speedIndex/(speeds.length-1)*100));$('timeSlider').style.background=`linear-gradient(90deg,#50cfc3 ${speedIndex/(speeds.length-1)*100}%,#343e4c ${speedIndex/(speeds.length-1)*100}%)`;}
  $('timeSlider').addEventListener('input',e=>{speedIndex=Math.round(Number(e.target.value)/100*(speeds.length-1));updateSpeed();});
  $('zoomIn').addEventListener('click',()=>updateZoom(camera.zoom*1.2));$('zoomOut').addEventListener('click',()=>updateZoom(camera.zoom/1.2));
  $('centerView').addEventListener('click',()=>{camera.x=0;camera.y=0;camera.zoom=1;$('zoomValue').textContent='100%';toast('System centered');});
  $('chartToggle').addEventListener('click',()=>{showChart=!showChart;$('chartCard').classList.toggle('hidden',!showChart);$('chartToggle').classList.toggle('active',showChart);updateChart();});$('closeChart').addEventListener('click',()=>{$('chartCard').classList.add('hidden');$('chartToggle').classList.remove('active');showChart=false;});
  $('orbitToggle').addEventListener('click',e=>{showOrbits=!showOrbits;e.currentTarget.classList.toggle('active',showOrbits);if(!showOrbits)bodies.forEach(b=>b.trails=[]);});
  $('presetSelect').addEventListener('change',e=>setScene(e.target.value));$('resetBtn').addEventListener('click',()=>setScene($('presetSelect').value));
  document.querySelectorAll('.body-chip').forEach(btn=>btn.addEventListener('click',()=>{window.pendingBodyType=btn.dataset.body;setTool('add');toast(`Click in space to place a ${btn.dataset.body}`);}));
  $('addCustom').addEventListener('click',()=>{window.pendingBodyType='planet';setTool('add');toast('Click in space to place a custom planet');});$('moreBodies').addEventListener('click',()=>{window.pendingBodyType='planet';setTool('add');toast('Choose a body type, then click in space');});
  $('deleteBody').addEventListener('click',()=>{if(!selected)return;const name=selected.name;bodies=bodies.filter(b=>b!==selected);selected=bodies.find(b=>b.type==='star')||bodies[0]||null;updateSelection();updateCounts();toast(`${name} removed from system`);});
  const config={mass:['mass',v=>Number(v),v=>`${v.toFixed(v<10?2:0)} M⊕`],radius:['radius',v=>Number(v),v=>`${(v/(selected?.type==='star'?22:8)).toFixed(2)} R⊕`],temp:['temp',v=>Number(v),v=>`${Math.round(v)} K`],water:['water',v=>Number(v),v=>`${v}%`],atmo:['atmo',v=>Number(v)/20,v=>`${(v/20).toFixed(2)} atm`]};
  for(const [key,[prop,convert,format]] of Object.entries(config)){const el=$(`${key}Input`);el.addEventListener('input',()=>{if(!selected)return;let val=Number(el.value);if(key==='mass')val=Math.max(.003,val);if(key==='radius')val=Math.max(1.5,val);selected[prop]=convert(val);$(`${key}Value`).textContent=format(val);if(key==='radius')selected.radius=val;updatePropertyLabels();updateChart();});}
  $('saveBtn').addEventListener('click',()=>{const data={scene:$('presetSelect').value,simTime,bodies:bodies.map(({id,trails,...b})=>b)};const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'});const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='orrery-scene.json';a.click();URL.revokeObjectURL(url);toast('Scene exported as orrery-scene.json');});
  $('helpBtn').addEventListener('click',()=> $('modalBackdrop').classList.remove('hidden'));$('modalClose').addEventListener('click',()=> $('modalBackdrop').classList.add('hidden'));$('gotIt').addEventListener('click',()=> $('modalBackdrop').classList.add('hidden'));$('modalBackdrop').addEventListener('click',e=>{if(e.target===$('modalBackdrop'))$('modalBackdrop').classList.add('hidden');});
  $('mobilePanelBtn').addEventListener('click',()=>{$('inspector').classList.toggle('open');$('mobileOverlay').classList.toggle('show');});$('mobileOverlay').addEventListener('click',()=>{$('inspector').classList.remove('open');$('mobileOverlay').classList.remove('show');});
  $('sceneMenu').addEventListener('click',()=>{const scene=$('presetSelect').value;const payload=JSON.stringify({scene,bodies:bodies.map(({id,trails,...b})=>b)},null,2);navigator.clipboard?.writeText(payload).then(()=>toast('Scene data copied to clipboard')).catch(()=>toast('Use SAVE SCENE to export a copy'));});
  window.addEventListener('keydown',e=>{if(e.target.matches('input,select,textarea'))return;const key=e.key.toLowerCase();if(key===' '){e.preventDefault();togglePause();}else if(key==='v')setTool('select');else if(key==='a'){window.pendingBodyType='planet';setTool('add');}else if(key==='f')setTool('force');else if(key==='l')setTool('laser');else if(key==='x')setTool('explode');else if(key==='escape'){setTool('select');$('modalBackdrop').classList.add('hidden');$('inspector').classList.remove('open');$('mobileOverlay').classList.remove('show');}else if(key==='+'||key==='=')updateZoom(camera.zoom*1.15);else if(key==='-')updateZoom(camera.zoom/1.15);});
  window.addEventListener('resize',resize);
  resize();setScene('solar');updateSpeed();$('timeStatus').classList.remove('paused');requestAnimationFrame(frame);
})();
