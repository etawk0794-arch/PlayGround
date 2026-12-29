(() => {
  const canvas = document.getElementById('universe');
  const ctx = canvas.getContext('2d');
  const $ = id => document.getElementById(id);
  const palette = { Sun:'#ffd578', Mercury:'#b9a895', Venus:'#edb881', Earth:'#73c6e8', Mars:'#df846c', Jupiter:'#d9ae82', Saturn:'#dfcc9c', Uranus:'#8bd7db', Neptune:'#759eea', Moon:'#b9c3cf' };
  const types = { star:'MAIN SEQUENCE STAR', planet:'TERRESTRIAL PLANET', gas:'GAS GIANT', blackhole:'BLACK HOLE', moon:'NATURAL SATELLITE' };
  const bodies = [];
  let selected = null, paused = false, timeLevel = 3, simYears = 0, zoom = 1, panX = 0, panY = 0;
  let trails = true, grid = false, viewMode = 'orbit', placing = false, atmosphere = true;
  let drag = null, lastFrame = performance.now(), fps = 60, toastTimer, lastInspectorUpdate = 0;
  let stars = [];
  const speeds = [0, 1/525600, 1/8760, 1/365, 30/365, 1, 100, 1000, 1000000];
  const timeLabels = ['Paused','1 min / sec','1 hour / sec','1 day / sec','30 days / sec','1 year / sec','100 years / sec','1,000 years / sec','1M years / sec'];
  const AU = 149597870.7, G = 39.4784176;

  function body(name, type, mass, radiusKm, temp, x, y, vx, vy, color, options={}) {
    return { id: crypto.randomUUID(), name, type, mass, radiusKm, temp, x, y, vx, vy, color, atmosphere:options.atmosphere ?? false, trail:[], age:0, alive:true };
  }
  function seedSystem() {
    bodies.length = 0;
    bodies.push(body('Sun','star',333000,696340,5500,0,0,0,0,'#ffd77d'));
    const planets = [
      ['Mercury',.0553,2439.7,167,.387,'#b7a999'],['Venus',.815,6051.8,464,.723,'#dfad77'],
      ['Earth',1,6371,15,1,'#68bde1'],['Mars',.107,3389.5,-65,1.524,'#db8267'],
      ['Jupiter',317.8,69911,-110,5.203,'#d7ad81'],['Saturn',95.2,58232,-140,9.54,'#ddc794'],
      ['Uranus',14.5,25362,-195,19.2,'#90d4d7'],['Neptune',17.1,24622,-200,30.05,'#739aea']
    ];
    for (const [name,m,r,t,d,c] of planets) {
      const a = name==='Earth' ? Math.PI/2 : Math.random()*Math.PI*2;
      const speed = Math.sqrt(G*(333000/333000)/d);
      bodies.push(body(name,'planet',m,r,t,d*Math.cos(a),d*Math.sin(a),-Math.sin(a)*speed,Math.cos(a)*speed,c,{atmosphere:['Earth','Venus','Jupiter','Saturn','Uranus','Neptune'].includes(name)}));
    }
    selected = bodies.find(b=>b.name==='Earth'); simYears=0; panX=0; panY=0; zoom=1;
    renderList(); updateInspector(); updateCount();
  }
  function resize() {
    const dpr=Math.min(devicePixelRatio||1,2), rect=canvas.getBoundingClientRect();
    canvas.width=Math.round(rect.width*dpr); canvas.height=Math.round(rect.height*dpr);
    ctx.setTransform(dpr,0,0,dpr,0,0);
    stars=Array.from({length:Math.max(180,Math.floor(rect.width*rect.height/4100))},()=>({x:Math.random()*rect.width,y:Math.random()*rect.height,r:Math.random()*1.15+.2,a:Math.random()*.58+.12,phase:Math.random()*7}));
  }
  function starfield(w,h,t) {
    const bg=ctx.createRadialGradient(w*.52,h*.48,5,w*.52,h*.48,Math.max(w,h)*.75); bg.addColorStop(0,'#101a2b');bg.addColorStop(.55,'#0a111d');bg.addColorStop(1,'#060a12');ctx.fillStyle=bg;ctx.fillRect(0,0,w,h);
    const neb=ctx.createRadialGradient(w*.51,h*.50,0,w*.51,h*.50,w*.34);neb.addColorStop(0,'rgba(70,102,154,.09)');neb.addColorStop(1,'rgba(30,52,90,0)');ctx.fillStyle=neb;ctx.fillRect(0,0,w,h);
    for(const s of stars){ctx.globalAlpha=s.a*(.78+.22*Math.sin(t*.001+s.phase));ctx.fillStyle=s.r>1?'#b9d6f1':'#dbe8fa';ctx.beginPath();ctx.arc(s.x,s.y,s.r,0,Math.PI*2);ctx.fill();}ctx.globalAlpha=1;
  }
  function getScale(){ return 82*zoom; }
  function worldToScreen(x,y){const sc=getScale();return {x:canvas.clientWidth/2+panX+x*sc,y:canvas.clientHeight/2-8+panY-y*sc};}
  function bodySize(b){if(b.type==='star')return 17;if(b.type==='blackhole')return 13;return Math.max(3,Math.min(11,3.8+Math.log10(Math.max(.05,b.radiusKm/6371)+1)*3.1));}
  function drawGrid(w,h){if(!grid)return;const sc=getScale(),center=worldToScreen(0,0);ctx.save();ctx.strokeStyle='rgba(141,178,218,.08)';ctx.lineWidth=1;for(let i=-12;i<=12;i++){ctx.beginPath();ctx.ellipse(center.x,center.y,Math.abs(i)*sc,Math.abs(i)*sc*.38,0,0,Math.PI*2);ctx.stroke();}ctx.restore();}
  function drawOrbit(b){if(!trails||b.type==='star')return;const r=Math.hypot(b.x,b.y);if(r<.05)return;const p=worldToScreen(0,0),sc=getScale();ctx.save();ctx.strokeStyle=b===selected?'rgba(130,213,238,.36)':'rgba(139,168,204,.13)';ctx.lineWidth=b===selected?1.2:.75;ctx.beginPath();ctx.ellipse(p.x,p.y,r*sc,r*sc*.38,0,0,Math.PI*2);ctx.stroke();if(b.trail.length>2){ctx.beginPath();b.trail.forEach((v,i)=>{const s=worldToScreen(v.x,v.y);i?ctx.lineTo(s.x,s.y):ctx.moveTo(s.x,s.y)});ctx.strokeStyle=b.color+'77';ctx.lineWidth=1.2;ctx.stroke();}ctx.restore();}
  function drawBody(b,t){const p=worldToScreen(b.x,b.y),r=bodySize(b);if(p.x < -40||p.x>canvas.clientWidth+40||p.y < -40||p.y>canvas.clientHeight+40)return;
    if(b.type==='star'){const glow=ctx.createRadialGradient(p.x,p.y,r*.2,p.x,p.y,r*3.4);glow.addColorStop(0,'rgba(255,215,120,.34)');glow.addColorStop(.3,'rgba(255,179,79,.14)');glow.addColorStop(1,'rgba(255,160,50,0)');ctx.fillStyle=glow;ctx.beginPath();ctx.arc(p.x,p.y,r*3.4,0,Math.PI*2);ctx.fill();}
    if(b.type==='blackhole'){ctx.fillStyle='rgba(161,110,255,.16)';ctx.beginPath();ctx.ellipse(p.x,p.y,r*2.2,r*.76,-.35,0,Math.PI*2);ctx.fill();ctx.strokeStyle='rgba(198,152,255,.65)';ctx.lineWidth=1.2;ctx.beginPath();ctx.ellipse(p.x,p.y,r*1.7,r*.55,-.35,0,Math.PI*2);ctx.stroke();}
    if(b===selected){ctx.strokeStyle='rgba(157,231,247,.72)';ctx.lineWidth=1;ctx.beginPath();ctx.arc(p.x,p.y,r+5+Math.sin(t*.004)*.8,0,Math.PI*2);ctx.stroke();ctx.strokeStyle='rgba(157,231,247,.18)';ctx.beginPath();ctx.arc(p.x,p.y,r+9,0,Math.PI*2);ctx.stroke();}
    const grad=ctx.createRadialGradient(p.x-r*.36,p.y-r*.4,r*.08,p.x,p.y,r);grad.addColorStop(0,lighten(b.color));grad.addColorStop(.52,b.color);grad.addColorStop(1,'#07101f');ctx.fillStyle=grad;ctx.beginPath();ctx.arc(p.x,p.y,r,0,Math.PI*2);ctx.fill();
    if(b.atmosphere&&r>4){ctx.strokeStyle=b.color+'69';ctx.lineWidth=2;ctx.beginPath();ctx.arc(p.x,p.y,r+1.5,0,Math.PI*2);ctx.stroke();}
    if(b.name==='Saturn'){ctx.strokeStyle='#d5c59c99';ctx.lineWidth=2.2;ctx.beginPath();ctx.ellipse(p.x,p.y,r*1.85,r*.55,-.25,0,Math.PI*2);ctx.stroke();}
    if(r>4||b===selected){ctx.font=`${b===selected?'600 ':'400 '}10px "DM Sans",sans-serif`;ctx.textAlign='center';ctx.fillStyle=b===selected?'#e7f5ff':'#8c9bb1';ctx.fillText(b.name,p.x,p.y+r+16);}
  }
  function lighten(hex){const n=parseInt(hex.slice(1),16);const r=Math.min(255,((n>>16)&255)+75),g=Math.min(255,((n>>8)&255)+75),b=Math.min(255,(n&255)+75);return `rgb(${r},${g},${b})`;}
  function render(now=0){const w=canvas.clientWidth,h=canvas.clientHeight;starfield(w,h,now);drawGrid(w,h);for(const b of bodies)drawOrbit(b);for(const b of bodies)drawBody(b,now);}
  function physics(dt){if(dt<=0)return;const active=bodies.filter(b=>b.alive);const steps=Math.min(80,Math.max(1,Math.ceil(dt/.004)));const h=Math.min(dt/steps,.004);
    for(let step=0;step<steps;step++){
      const ax=new Map(),ay=new Map();for(const b of active){ax.set(b,0);ay.set(b,0)}
      for(let i=0;i<active.length;i++)for(let j=i+1;j<active.length;j++){const a=active[i],b=active[j],dx=b.x-a.x,dy=b.y-a.y,d2=dx*dx+dy*dy+.00004,d=Math.sqrt(d2);const ma=a.mass/333000,mb=b.mass/333000;const f=G/(d2*d);ax.set(a,ax.get(a)+f*mb*dx);ay.set(a,ay.get(a)+f*mb*dy);ax.set(b,ax.get(b)-f*ma*dx);ay.set(b,ay.get(b)-f*ma*dy);}
      for(const b of active){if(b.type==='star'&&b.name==='Sun')continue;b.vx+=ax.get(b)*h;b.vy+=ay.get(b)*h;b.x+=b.vx*h;b.y+=b.vy*h;b.age+=h;if(step===steps-1&&(Math.random()<.12)){b.trail.push({x:b.x,y:b.y});if(b.trail.length>100)b.trail.shift();}}
    }
    // Merge close bodies into a visible impact event, but preserve the central star.
    for(let i=active.length-1;i>=0;i--)for(let j=i-1;j>=0;j--){const a=active[i],b=active[j];if(!a.alive||!b.alive||a.name==='Sun'||b.name==='Sun')continue;if(Math.hypot(a.x-b.x,a.y-b.y)<(bodySize(a)+bodySize(b))/(getScale()*1.8)){const keeper=a.mass>=b.mass?a:b,other=keeper===a?b:a;keeper.mass+=other.mass;keeper.radiusKm=Math.cbrt(keeper.radiusKm**3+other.radiusKm**3);keeper.temp=Math.round((keeper.temp+other.temp)/2+90);other.alive=false;const p=worldToScreen(keeper.x,keeper.y);impactBurst(p.x,p.y);if(selected===other)selected=keeper;showToast(`${other.name} collided with ${keeper.name}`);renderList();updateCount();}}
    simYears+=dt;
  }
  function impactBurst(x,y){const t0=performance.now();function frame(t){const age=(t-t0)/550;if(age>1)return;render(t);ctx.strokeStyle=`rgba(255,191,119,${1-age})`;ctx.lineWidth=2;ctx.beginPath();ctx.arc(x,y,5+age*35,0,Math.PI*2);ctx.stroke();requestAnimationFrame(frame);}requestAnimationFrame(frame);}
  function loop(now){const elapsed=Math.min(.05,(now-lastFrame)/1000);lastFrame=now;fps=fps*.92+.08/Math.max(.001,elapsed);if(!paused&&timeLevel>0){const dt=elapsed*speeds[timeLevel];physics(dt);updateDate();}if(now-lastInspectorUpdate>450){if(selected?.alive)updateInspector();lastInspectorUpdate=now;}render(now);if(now%600<20)$('fpsReadout').textContent=`${Math.round(fps)} FPS`;requestAnimationFrame(loop);}
  function renderList(filter=''){const list=$('objectList');list.innerHTML='';for(const b of bodies.filter(o=>o.alive&&o.name.toLowerCase().includes(filter.toLowerCase())).sort((a,b)=>{if(a.type==='star')return -1;if(b.type==='star')return 1;return Math.hypot(a.x,a.y)-Math.hypot(b.x,b.y)})){const btn=document.createElement('button');btn.className='object-item'+(selected===b?' active':'');btn.innerHTML=`<span class="mini-planet" style="background:${b.color};color:${b.color}"></span><span>${b.name}</span><small>${b.type==='star'?'STAR':b.type==='blackhole'?'BH':b.type==='gas'?'GAS':'PLANET'}</small>`;btn.onclick=()=>select(b);list.append(btn);}}
  function updateCount(){$('bodyCount').textContent=bodies.filter(b=>b.alive).length;}
  function select(b){if(!b)return;selected=b;renderList($('searchInput').value);updateInspector();}
  function updateInspector(){if(!selected)return;const b=selected,rEarth=b.radiusKm/6371,dist=Math.hypot(b.x,b.y),vel=Math.hypot(b.vx,b.vy)*4.74047;const isStar=b.type==='star';$('objectName').textContent=b.name;$('objectType').textContent=types[b.type]||types.planet;$('typeDot').style.background=b.color;$('typeDot').style.boxShadow=`0 0 7px ${b.color}`;
    $('massValue').innerHTML=`${formatMass(b.mass)} <em>${isStar?'M☉':'M⊕'}</em>`;$('radiusValue').innerHTML=`${Math.round(b.radiusKm).toLocaleString()} <em>km</em>`;$('tempValue').innerHTML=`${Math.round(b.temp)} <em>°C</em>`;
    $('distanceValue').textContent=isStar?'—':`${dist.toFixed(2)} AU`;$('velocityValue').textContent=isStar?'—':`${vel.toFixed(1)} km/s`;$('periodValue').textContent=isStar?'—':`${Math.round(Math.sqrt(Math.max(.001,dist**3))*365).toLocaleString()} days`;
    $('massRange').value=Math.min(10,Math.max(.2,b.mass));$('massRangeLabel').textContent=`${b.mass.toFixed(1)}× Earth`;$('temperatureRange').value=Math.max(-200,Math.min(800,b.temp));$('temperatureRangeLabel').textContent=`${Math.round(b.temp)}°C`;
    $('atmosphereToggle').classList.toggle('on',b.atmosphere);$('massRange').disabled=isStar||b.type==='blackhole';$('previewPlanet').style.background=`radial-gradient(circle at 34% 30%,${lighten(b.color)} 0,${b.color} 47%,#091424 94%)`;$('previewPlanet').style.boxShadow=`inset -12px -5px 19px rgba(0,0,0,.65),0 0 27px ${b.color}60`;$('previewGlow').style.background=`radial-gradient(circle,${b.color}48,${b.color}10 53%,transparent 73%)`;
  }
  function formatMass(m){if(m>=1000)return (m/333000).toFixed(2);return m<.1?m.toFixed(3):m<10?m.toFixed(2):Math.round(m).toLocaleString();}
  function updateDate(){const date=new Date(Date.UTC(2025,0,1)+simYears*365.25*86400000);const opts={month:'short',day:'2-digit',year:'numeric',timeZone:'UTC'};const text=date.toLocaleDateString('en-US',opts).toUpperCase().replace(',','');$('simDate').textContent=text;$('dateValue').innerHTML=`${text.slice(0,6)} <em>${date.getUTCFullYear()}</em>`;}
  function showToast(text){const el=$('toast');el.textContent=text;el.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.classList.remove('show'),2100);}
  function addBody(kind){const specs={planet:['New Planet','planet',1,6371,20,'#69c8e8'],gas:['Gas Giant','gas',80,55000,-100,'#e1ba86'],star:['New Star','star',80000,400000,4200,'#ffc978'],blackhole:['Black Hole','blackhole',180000,12000,500,'#a891ff']};const [base,type,mass,radius,temp,color]=specs[kind];let n=1,name=base;while(bodies.some(b=>b.name===name)){n++;name=`${base} ${n}`;}const primary=bodies.find(b=>b.name==='Sun')||bodies[0];const dist=2.0+Math.random()*2.2,a=Math.random()*Math.PI*2;const mSolar=primary.mass/333000, speed=Math.sqrt(G*mSolar/dist);const obj=body(name,type,mass,radius,temp,primary.x+dist*Math.cos(a),primary.y+dist*Math.sin(a),primary.vx-Math.sin(a)*speed,primary.vy+Math.cos(a)*speed,color,{atmosphere:type==='planet'||type==='gas'});bodies.push(obj);select(obj);updateCount();showToast(`${name} added to your universe`);}
  function supernova(){if(!selected||selected.type!=='star'){showToast('Select a star to trigger a supernova');return;}const p=worldToScreen(selected.x,selected.y);impactBurst(p.x,p.y);selected.temp=12000;selected.mass*=.55;selected.radiusKm*=.18;selected.color='#fff0c4';selected.name=selected.name==='Sun'?'Supernova remnant':selected.name+' remnant';showToast('Supernova! Stellar material expanding...');renderList();updateInspector();}
  function impact(){if(!selected)return;const angle=Math.random()*Math.PI*2,d=Math.hypot(selected.x,selected.y),r=d+.06;const ast=body('Impactor','planet',.007,900,-35,selected.x+Math.cos(angle)*.14,selected.y+Math.sin(angle)*.14,-Math.sin(angle)*7,Math.cos(angle)*7,'#c7aa91');bodies.push(ast);ast.x=selected.x+Math.cos(angle)*.15;ast.y=selected.y+Math.sin(angle)*.15;ast.vx=selected.vx-Math.cos(angle)*1.3;ast.vy=selected.vy-Math.sin(angle)*1.3;renderList();updateCount();showToast('Asteroid impact trajectory plotted');}
  function fitSystem(){const max=Math.max(...bodies.filter(b=>b.alive).map(b=>Math.hypot(b.x,b.y)),1);zoom=Math.min(1,Math.max(.12,(canvas.clientWidth-450)/(max*2.25*82)));panX=0;panY=0;showToast('System overview');}
  canvas.addEventListener('pointerdown',e=>{canvas.setPointerCapture(e.pointerId);if(placing){const rect=canvas.getBoundingClientRect(),wx=(e.clientX-rect.left-canvas.clientWidth/2-panX)/getScale(),wy=-(e.clientY-rect.top-canvas.clientHeight/2+8-panY)/getScale();const selectedBefore=selected;addBody('planet');const nb=selected;nb.x=wx;nb.y=wy;nb.vx=selectedBefore?.vx||0;nb.vy=selectedBefore?.vy||0;placing=false;canvas.classList.remove('placing-cursor');return;}const rect=canvas.getBoundingClientRect(),x=e.clientX-rect.left,y=e.clientY-rect.top;let hit=null,dist=30;for(const b of bodies){const p=worldToScreen(b.x,b.y),d=Math.hypot(p.x-x,p.y-y);if(d<bodySize(b)+11&&d<dist){dist=d;hit=b;}}if(hit){select(hit);drag={x:e.clientX,y:e.clientY,panX,panY,moved:false};}else drag={x:e.clientX,y:e.clientY,panX,panY,moved:false};});
  canvas.addEventListener('pointermove',e=>{if(!drag)return;const dx=e.clientX-drag.x,dy=e.clientY-drag.y;if(Math.abs(dx)+Math.abs(dy)>4)drag.moved=true;if(drag.moved){panX=drag.panX+dx;panY=drag.panY+dy;}});canvas.addEventListener('pointerup',()=>drag=null);
  canvas.addEventListener('wheel',e=>{e.preventDefault();zoom=Math.max(.12,Math.min(4,zoom*(e.deltaY>0?.9:1.1)));},{passive:false});
  document.querySelectorAll('.add-card').forEach(btn=>btn.addEventListener('click',()=>addBody(btn.dataset.add)));
  $('playBtn').onclick=()=>{paused=!paused;$('playBtn').textContent=paused?'▶':'Ⅱ';$('playBtn').title=paused?'Play':'Pause';};
  $('timeRange').addEventListener('input',e=>{timeLevel=Number(e.target.value);paused=timeLevel===0;$('playBtn').textContent=paused?'▶':'Ⅱ';$('timeValue').textContent=timeLabels[timeLevel];});
  $('stepBtn').onclick=()=>{physics(1/365);updateDate();};$('rewindBtn').onclick=()=>{simYears=0;bodies.forEach(b=>b.trail=[]);updateDate();showToast('Simulation date reset');};
  $('trailBtn').onclick=e=>{trails=!trails;e.currentTarget.classList.toggle('active',trails);};$('gridBtn').onclick=e=>{grid=!grid;e.currentTarget.classList.toggle('active',grid);};
  document.querySelectorAll('.view-btn[data-view]').forEach(btn=>btn.onclick=()=>{document.querySelectorAll('.view-btn[data-view]').forEach(b=>b.classList.remove('active'));btn.classList.add('active');viewMode=btn.dataset.view;if(viewMode==='system')fitSystem();else if(viewMode==='orbit'){zoom=1;panX=0;panY=0;}else showToast('Climate view: select a world to adjust its atmosphere');});
  $('massRange').addEventListener('input',e=>{if(selected){selected.mass=Number(e.target.value);$('massRangeLabel').textContent=`${selected.mass.toFixed(1)}× Earth`;$('massValue').innerHTML=`${selected.mass.toFixed(2)} <em>M⊕</em>`;}});
  $('temperatureRange').addEventListener('input',e=>{if(selected){selected.temp=Number(e.target.value);$('temperatureRangeLabel').textContent=`${selected.temp}°C`;$('tempValue').innerHTML=`${selected.temp} <em>°C</em>`;}});
  $('atmosphereToggle').onclick=()=>{if(selected){selected.atmosphere=!selected.atmosphere;updateInspector();showToast(selected.atmosphere?'Atmosphere enabled':'Atmosphere removed');}};
  $('impactBtn').onclick=impact;$('explodeBtn').onclick=supernova;$('randomBtn').onclick=()=>addBody(['planet','gas','star','blackhole'][Math.floor(Math.random()*4)]);
  $('deleteBtn').onclick=()=>{if(!selected)return;if(selected.name==='Sun'&&bodies.filter(b=>b.alive).length>1){showToast('The central star cannot be removed');return;}const old=selected;old.alive=false;selected=bodies.find(b=>b.alive);renderList();updateCount();updateInspector();showToast(`${old.name} removed`);};
  $('searchInput').addEventListener('input',e=>renderList(e.target.value));$('resetBtn').onclick=()=>{seedSystem();showToast('Solar system restored');};
  $('saveBtn').onclick=()=>{const data={date:new Date().toISOString(),simYears,bodies:bodies.filter(b=>b.alive).map(({name,type,mass,radiusKm,temp,x,y,vx,vy,color,atmosphere})=>({name,type,mass,radiusKm,temp,x,y,vx,vy,color,atmosphere}))};const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));a.download='orrery-scene.json';a.click();URL.revokeObjectURL(a.href);showToast('Scene downloaded');};
  $('helpBtn').onclick=()=> $('helpModal').classList.remove('hidden');$('closeHelp').onclick=$('gotItBtn').onclick=()=> $('helpModal').classList.add('hidden');$('chartBtn').onclick=()=>{const bars=$('chartBars');bars.innerHTML='';const max=Math.max(...bodies.filter(b=>b.alive).map(b=>Math.hypot(b.x,b.y)),1);bodies.filter(b=>b.alive&&b.type!=='star').sort((a,b)=>Math.hypot(a.x,a.y)-Math.hypot(b.x,b.y)).forEach(b=>{const d=Math.hypot(b.x,b.y);bars.insertAdjacentHTML('beforeend',`<div class="chart-row"><span>${b.name}</span><div class="chart-track"><div class="chart-fill" style="width:${Math.max(1,d/max*100)}%"></div></div><em>${d.toFixed(2)} AU</em></div>`)});$('chartModal').classList.remove('hidden');};$('closeChart').onclick=$('chartDone').onclick=()=> $('chartModal').classList.add('hidden');
  window.addEventListener('keydown',e=>{if(e.code==='Space'&&document.activeElement.tagName!=='INPUT'){e.preventDefault();$('playBtn').click();}if(e.key.toLowerCase()==='r'&&document.activeElement.tagName!=='INPUT')$('randomBtn').click();if(e.key.toLowerCase()==='x'&&document.activeElement.tagName!=='INPUT')supernova();if(e.key==='Escape'){placing=false;canvas.classList.remove('placing-cursor');document.querySelectorAll('.modal').forEach(m=>m.classList.add('hidden'));}});
  window.addEventListener('resize',resize);
  seedSystem();resize();$('timeRange').value=timeLevel;$('timeValue').textContent=timeLabels[timeLevel];requestAnimationFrame(loop);
})();
