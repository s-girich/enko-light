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
 for(const m of Object.values(P.macros)){const next=m.write(s,.4);assert.equal(next.speed,s.speed);assert.equal(next.duration,s.duration);assert.equal(next.width,s.width);assert.equal(next.divergence,s.divergence);assert.equal(m.read(next),.4);}
 assert.ok(P.sections[2][1].includes('speed'));assert.ok(P.sections[2][1].includes('duration'));assert.ok(P.sections[2][1].includes('motionIntensity'));
 const still={...s,motionIntensity:0};assert.deepEqual(F.motion(still,0).descriptors,F.motion(still,2).descriptors);
});
async function boot(){
 const all=[];
 class El{constructor(tag='div'){this.tagName=tag;this.children=[];this.style={};this.dataset={};this.attributes={};this.value='';this.hidden=false;this.classList={add(){}};all.push(this);}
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
 const {c,get,all}=await boot();assert.ok(c.LightStudio);assert.equal(get('status').textContent,'Готово. Выберите направление света и настройте изображение.');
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
 get('saved').value='builtin:blue';get('saved').onchange();assert.equal(c.LightStudio.state.baseColor,'#286dff');
 get('saved').value='saved:Проверка';get('saved').onchange();assert.equal(c.LightStudio.state.softness,.7);assert.equal(c.LightStudio.state.mode,'traced');assert.equal(c.LightStudio.state.traceSpacing,1.8);
 const corner=all.find(e=>e.dataset.corner===0);corner.onclick();assert.equal(c.LightStudio.state.originX,-6);assert.equal(c.LightStudio.state.originY,-6);
});

test('paper and custom formats stay selected during unrelated edits',async()=>{
 const {c,get}=await boot();const format=get('format');
 format.value='print:A4';format.onchange();assert.equal(format.value,'print:A4');assert.equal(c.LightStudio.state.gridPrintWidth,210);
 get('speed').value='2';get('speed').oninput();assert.equal(format.value,'print:A4');
 c.LightStudio.setState(c.LightStudio.state);assert.equal(format.value,'print:A4');
 format.value='1920,1080';format.onchange();format.value='custom';format.onchange();
 get('speed').value='1';get('speed').oninput();assert.equal(format.value,'custom');
});

test('speed changes motion without shortening the loop; both colors accept HEX',async()=>{
 const a={...F.defaults,duration:8,speed:1},b={...a,speed:2.4};
 assert.equal(F.loop(b,2).duration,8);assert.notEqual(F.loop(a,2).phase,F.loop(b,2).phase);
 assert.deepEqual(F.loop(b,0),F.loop(b,8));
 const {c,get}=await boot();assert.equal(c.LightStudio.state.background,'#242424');
 get('speed').value='2.4';get('speed').oninput();assert.equal(get('timeline').max,8);
 get('hex').value='FF00AA';get('hex').onchange();assert.equal(get('baseColor').value,'#ff00aa');
 get('backgroundHex').value='#abc';get('backgroundHex').onchange();assert.equal(get('background').value,'#aabbcc');
});
