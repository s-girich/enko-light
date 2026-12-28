const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const P=require('../src/panel.js'),F=require('../src/field.js');
test('corner arrows originate beyond each frame corner and point toward the center',()=>{
 for(const [w,h] of [[1920,1080],[1080,1920],[1920,1920]])for(let i=0;i<4;i++){
  const s=P.corner({...F.defaults,widthPx:w,heightPx:h},i),a=s.rotation*Math.PI/180;
  assert.ok(s.originX<0||s.originX>100);assert.ok(s.originY<0||s.originY>100);
  assert.equal(Math.sign(Math.cos(a)),Math.sign(50-s.originX));assert.equal(Math.sign(Math.sin(a)),Math.sign(50-s.originY));
 }
 assert.deepEqual(P.corners.map(c=>c[0]),['↘','↙','↗','↖']);assert.ok(F.defaults.originX>100&&F.defaults.originY<0);
});
test('macros preserve independent timing and legacy settings until edited',()=>{
 const s={...F.defaults,speed:1.7,duration:12,width:1.4,divergence:.8,coreWidth:1.3};
 for(const m of Object.values(P.macros)){const next=m.write(s,.4);assert.equal(next.speed,s.speed);assert.equal(next.duration,s.duration);assert.equal(next.width,s.width);assert.equal(next.divergence,s.divergence);assert.ok(Math.abs(m.read(next)-.4)<1e-12);}
 assert.ok(P.sections.find(([name])=>name==="Анимация")[1].includes('speed'));assert.ok(P.sections.find(([name])=>name==="Анимация")[1].includes('motionIntensity'));
 assert.ok(P.sections.some(([,k])=>k.includes('duration')));
 const still={...s,motionIntensity:0};assert.deepEqual(F.motion(still,0).descriptors,F.motion(still,2).descriptors);
});
test('motion groups scale members proportionally and restore defaults from zero',()=>{
 const keys=P.motionGroups.motionShape,m=P.macros.motionShape;
 const legacy={...F.defaults,countMotion:.8,thicknessMotion:.2,movement:.4};
 const half=m.write(legacy,.4);assert.ok(Math.abs(half.countMotion-.4)<1e-12);assert.ok(Math.abs(half.thicknessMotion-.1)<1e-12);assert.ok(Math.abs(half.movement-.2)<1e-12);
 const zero=m.write(legacy,0);for(const k of keys)assert.equal(zero[k],0);
 const back=m.write(zero,m.read(F.defaults));for(const k of keys)assert.ok(Math.abs(back[k]-F.defaults[k])<1e-12);
 const all=Object.values(P.motionGroups).flat();assert.equal(new Set(all).size,all.length);
 for(const k of all)assert.ok(k in F.defaults,k);
});
test('glow drives penumbra and bloom and keeps the default look',()=>{
 const g=P.macros.glow,d=g.write(F.defaults,F.defaults.penumbra);
 assert.ok(Math.abs(d.bloom-F.defaults.bloom)<.0005);assert.equal(g.write(F.defaults,1).bloom,1);assert.equal(g.write(F.defaults,0).bloom,0);
});
test('moving the source aims the rays at the canvas centre',()=>{
 for(const [x,y] of [[10,10],[90,20],[30,85]]){const s=P.aim({...F.defaults,originX:x,originY:y}),a=s.rotation*Math.PI/180;
  assert.equal(Math.sign(Math.cos(a)),Math.sign(50-x));assert.equal(Math.sign(Math.sin(a)),Math.sign(50-y));}
 const centre={...F.defaults,originX:50,originY:50,rotation:33};assert.equal(P.aim(centre).rotation,33);
});
async function boot(){
 const all=[];
 class El{constructor(tag='div'){this.tagName=tag;this.children=[];this.style={setProperty(){}};this.dataset={};this.attributes={};this.value='';this.hidden=false;const cls=new Set();this.classList={add:c=>cls.add(c),toggle:(c,on)=>on?cls.add(c):cls.delete(c),contains:c=>cls.has(c)};all.push(this);}
 append(...els){for(const e of els){if(e.parentElement)e.parentElement.children=e.parentElement.children.filter(x=>x!==e);this.children.push(e);e.parentElement=this;}}prepend(...els){this.append(...els);this.children=[...els,...this.children.filter(x=>!els.includes(x))];}replaceChildren(...els){this.children=[];this.append(...els);}add(e){this.append(e);}setAttribute(k,v){this.attributes[k]=v;}get options(){return this.children.flatMap(e=>e.tagName==='option'?[e]:e.options);}querySelector(q){return this.options.find(e=>q===`[value="${e.value}"]`)||null;}getBoundingClientRect(){return {width:960,height:600,left:0,top:0};}scrollIntoView(){}focus(){}addEventListener(){} }
 const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');for(const m of html.matchAll(/<(\w+)\b[^>]*\bid="([^"]+)"[^>]*>/g)){const e=new El(m[1]);e.id=m[2];}
 const get=id=>all.find(e=>e.id===id)||null;
 for(const [id,vals] of [['exportKind',['png','mp4','svg','webm']],['format',['1920,1080','3840,2160','1920,1920','1080,1920','custom']]]){for(const value of vals){const e=new El('option');e.value=value;get(id).append(e);}get(id).value=vals[0];}
 const stage=new El(),size=new El();
 const c={console,Element:El,Option:function(label,value){const e=new El('option');e.textContent=label;e.value=value;return e;},performance:{now:()=>0},localStorage:{getItem:()=>null,setItem(){}},ResizeObserver:class{observe(){}},requestAnimationFrame(){},crypto:{getRandomValues:a=>a.fill(123)},document:{getElementById:get,createElement:t=>new El(t),querySelector:s=>s==='.stage'?stage:s==='.size-row'?size:null,querySelectorAll:s=>s==='[data-corner]'?all.filter(e=>e.dataset.corner!==undefined):all.filter(e=>['button','input','select'].includes(e.tagName)),addEventListener(){},fonts:{load:async()=>{}}},LightExport:{},LightRenderer:class{async init(canvas){this.canvas=canvas;this.engine={backend:'webgl2',exactAvailable:true};return this;}}};
 c.window=c;vm.createContext(c);for(const f of ['grid','traced','field','panel','app'])await vm.runInContext(fs.readFileSync(path.join(__dirname,'../src/'+f+'.js'),'utf8'),c);
 return {c,get,all};
}
test('compact panel initializes and toggles mode, export, macros and saved presets without a browser',async()=>{
 const {c,get,all}=await boot();assert.ok(c.LightStudio);assert.equal(get('status').textContent ?? '','');
 assert.equal(get('gridControls').hidden,true);get('tab-grid').onclick();assert.equal(get('gridControls').hidden,false);
 get('exportKind').value='svg';get('exportKind').onchange();assert.equal(get('printOptions').hidden,false);
 get('tab-light').onclick();assert.equal(get('exportKind').value,'png');
 assert.equal(get('tab-next'),null);assert.equal(get('stripeControls'),null);
 const rays=JSON.stringify(c.LightStudio.rays());get('tab-traced').onclick();
 assert.equal(get('traceControls').hidden,false);assert.equal(get('exportKind').querySelector('[value="svg"]').disabled,false);
 get('traceSpacing').value='1.8';get('traceSpacing').oninput();assert.equal(c.LightStudio.state.mode,'traced');
 get('tab-light').onclick();get('tab-traced').onclick();assert.equal(c.LightStudio.state.traceSpacing,1.8);assert.equal(JSON.stringify(c.LightStudio.rays()),rays);
 get('edges').value='.7';get('edges').oninput();assert.equal(c.LightStudio.state.softness,.7);assert.ok(Math.abs(c.LightStudio.state.sharpness-.3)<1e-12);
 get('presetName').value='Проверка';get('savePreset').onclick();assert.equal(get('saved').value,'saved:Проверка');assert.equal(get('deletePreset').hidden,false);
 get('saved').value='';get('saved').onchange();assert.equal(c.LightStudio.state.baseColor,'#003e94');assert.equal(c.LightStudio.state.softness,.47);
 get('saved').value='saved:Проверка';get('saved').onchange();assert.equal(c.LightStudio.state.softness,.7);assert.equal(c.LightStudio.state.mode,'traced');assert.equal(c.LightStudio.state.traceSpacing,1.8);
 const corner=all.find(e=>e.dataset.corner===0);corner.onclick();assert.equal(c.LightStudio.state.originX,-6);assert.equal(c.LightStudio.state.originY,-6);
});

test('shared light controls stay visible with only the active style settings', async () => {
  const { get, all } = await boot();
  for (const mode of ['grid', 'traced', 'combo', 'light']) {
    get('tab-' + mode).onclick();
    assert.equal(get('gridControls').hidden, mode !== 'grid');
    assert.equal(get('traceControls').hidden, !['traced', 'combo'].includes(mode));
    for (const section of get('controls').children) assert.equal(section.hidden, false);
  }
  assert.ok(!all.some(el => el.tagName === 'details'));
});

test('fixed settings have no control but still load from presets',async()=>{
 const {c,get}=await boot();
 for(const k of [...P.hiddenControls,'density','saturation','haze','gridModule','gridSymbols','gridAlignTextRows','gridOrderedText','gridSolidAreas'])assert.equal(get(k),null,k);
 for(const k of ['gridStepPercent','gridBaseSize','gridSizeVariation','gridSolidThreshold','traceSpacing','traceDensity','traceConcentration','traceSwell'])assert.ok(get(k),k);
 c.LightStudio.setState({...c.LightStudio.state,density:1.4,gridDensity:40,traceThreshold:.3});
 assert.equal(c.LightStudio.state.density,1.4);assert.equal(c.LightStudio.state.gridDensity,40);assert.equal(c.LightStudio.state.traceThreshold,.3);
});

test('editing either canvas dimension updates the format automatically', async () => {
  const { c, get } = await boot();
  const format = get('format');
  format.value = '3840,2160';
  format.onchange();
  const width = get('widthPx');
  width.value = '2100';
  width.oninput();
  width.onblur();
  assert.equal(format.value, 'custom');
  assert.equal(c.LightStudio.state.widthPx, 2100);
  assert.equal(c.LightStudio.state.heightPx, 2160);
  width.value = '3840';
  width.oninput();
  width.onblur();
  assert.equal(format.value, '3840,2160');
});

test('speed is real: it shortens the seamless loop; both colors accept HEX',async()=>{
 const a={...F.defaults,duration:8,speed:1},b={...a,speed:2};
 assert.equal(F.loop(b,2).duration,4);assert.equal(F.cycle(b),4);assert.ok(Math.abs(F.loop(b,1).phase-F.loop(a,2).phase)<1e-12);
 assert.deepEqual(F.loop(b,0),F.loop(b,4));
 const {c,get}=await boot();assert.equal(c.LightStudio.state.background,'#122a4b');
 get('speed').value='2';get('speed').oninput();assert.equal(get('timeline').max,4);
 get('hex').value='FF00AA';get('hex').onchange();assert.equal(get('baseColor').value,'#ff00aa');
 get('backgroundHex').value='#abc';get('backgroundHex').onchange();assert.equal(get('background').value,'#aabbcc');
});
test('off-frame depth slides the source along the corner diagonal', () => {
  const P = require('../src/panel.js'), F = require('../src/field.js'), m = P.macros.originDepth;
  const s = { ...F.defaults, originX: 106, originY: -6 };
  assert.equal(m.read(s), 6);
  const n = m.write(s, 20);
  assert.equal(n.originX, 120); assert.equal(n.originY, -20); assert.equal(n.rotation, s.rotation);
  assert.equal(m.read(n), 20);
  const low = m.write({ ...s, originX: -6, originY: 106 }, 10);
  assert.equal(low.originX, -10); assert.equal(low.originY, 110);
});
