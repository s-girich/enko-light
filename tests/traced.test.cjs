const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const T=require('../src/traced.js'),F=require('../src/field.js');
const defaults=Object.fromEntries(T.specs.map(([k,,,,,v])=>[k,v]));
const settings={...F.defaults,...defaults,widthPx:1200,heightPx:800,originX:105,originY:-5,rotation:140,count:2,spread:30,motionIntensity:0};
function field(s,black=false){
 const width=180,height=120,data=new Uint8Array(width*height*4),rays=F.rays(s),palette=F.palette(s);
 for(let y=0;y<height;y++)for(let x=0;x<width;x++){
  const px=(x+.5)/width,py=(1-(y+.5)/height)*s.heightPx/s.widthPx,dx=px-s.originX/100,dy=py-s.originY/100*s.heightPx/s.widthPx,a=Math.atan2(dy,dx)-s.rotation*Math.PI/180;
  const value=black?0:Math.max(...rays.map(r=>Math.exp(-.5*(Math.atan2(Math.sin(a-r.angle),Math.cos(a-r.angle))/(r.width*.75))**2)));
  const color=palette[Math.min(4,Math.floor(value*5))],i=(y*width+x)*4;
  for(let c=0;c<3;c++)data[i+c]=color[c]*255;
  data[i+3]=value*255;
 }
 return {width,height,data};
}
function build(s= settings,black=false){const model=T.reconstruct(s,field(s,black),F.motion(s,0)),palette=T.makePalette(s,F.palette(s));return {model,palette,paths:T.geometry(s,model,palette)};}
test('empty source emits no strokes despite nonempty ray descriptors',()=>{assert.equal(build(settings,true).paths.length,0);});
test('source-supported streams produce deterministic finite long polygons and limited colors',()=>{
 const a=build(),b=build();assert.ok(a.paths.length>10);assert.deepEqual(a.paths,b.paths);assert.equal(a.model.streams.length,2);
 assert.ok(new Set(a.paths.map(p=>p.fill)).size<=settings.traceColors);
 for(const p of a.paths){assert.ok(p.points.length>=6);assert.ok(p.points.flat().every(Number.isFinite));assert.ok(a.palette.fills.includes(p.fill));}
 const stricter=build({...settings,traceThreshold:.7});assert.ok(stricter.paths.length<a.paths.length);
});
test('normalized paths survive export scaling and SVG contains only editable solid geometry',()=>{
 const {paths}=build(),large=build({...settings,widthPx:2400,heightPx:1600});assert.deepEqual(paths,large.paths);
 const svg=T.svg(settings,paths);assert.match(svg,/viewBox="0 0 1200 800"/);assert.match(svg,new RegExp(`fill="${settings.background}"`));assert.equal((svg.match(/<path /g)||[]).length,paths.length);assert.doesNotMatch(svg,/<image|filter|gradient/);
 assert.doesNotMatch(T.svg({...settings,transparent:true},paths),/<rect/);
});
test('stroke color controls preserve geometry and exact background',()=>{
 const base=build(),s={...settings,traceSaturation:0,traceContrast:1.5},changed=build(s);
 assert.deepEqual(base.paths.map(p=>p.points),changed.paths.map(p=>p.points));assert.notDeepEqual(base.palette.fills,changed.palette.fills);
 assert.match(T.svg(s,changed.paths),new RegExp(`fill="${settings.background}"`));
});
test('browser script order preserves the new mode and sanitized controls in presets',()=>{
 const context=vm.createContext({});context.window=context;
 for(const name of ['grid','traced','field'])vm.runInContext(fs.readFileSync(path.join(__dirname,'../src',name+'.js'),'utf8'),context);
 const F=context.LightField,s=F.clean({...F.defaults,mode:'traced',traceColors:100,traceSpacing:NaN});
 assert.equal(s.mode,'traced');assert.equal(s.traceColors,10);assert.equal(s.traceSpacing,3.8);
 assert.deepEqual(F.clean(JSON.parse(JSON.stringify(s))),s);
 const old=F.clean({...s,mode:'next',traceSpacing:1.8});assert.equal(old.mode,'traced');assert.equal(old.traceSpacing,1.8);
});
test('end profile cuts across full width instead of collapsing corners',()=>{
 const s={...settings,widthPx:1200,heightPx:1200,traceFlow:0};
 const model={aspect:1,diagonal:Math.SQRT2,origin:[-.1,.5],sample:()=>[1,1,1,1],streams:[{id:0,angle:0,extent:.001,width:.001,confidence:1,profile:Array(65).fill(.8),bounds:[-.001,.001]}]};
 const palette=T.makePalette(s,F.palette(s));
 const low=T.geometry({...s,traceTaper:.02},model,palette),high=T.geometry({...s,traceTaper:1},model,palette);
 assert.ok(high.length>0);assert.equal(low.length,high.length);
 for(const [i,p] of high.entries()){
  const caps=points=>points.map((a,j)=>[a,points[(j+1)%points.length]]).filter(([a,b])=>Math.abs(a[1]-b[1])>1e-7);
  const edges=caps(p.points),old=caps(low[i].points);assert.equal(edges.length,2);assert.equal(old.length,2);
  const slopes=edges.map(([a,b])=>Math.abs((a[0]-b[0])/(a[1]-b[1])));
  assert.ok(slopes.every(v=>Math.abs(v-.625)<1e-8));
  const [[a,b],[c,d]]=edges;assert.ok(Math.abs((b[0]-a[0])*(d[1]-c[1])-(b[1]-a[1])*(d[0]-c[0]))<1e-10);
  assert.deepEqual(low,high);
  const width=Math.max(...p.points.map(p=>p[1]))-Math.min(...p.points.map(p=>p[1]));
  assert.ok(edges.every(([a,b])=>Math.abs(Math.abs(a[1]-b[1])-width)<1e-9));
 }
});
function profile(value){return Array.from({length:161},(_,i)=>{const r=i/160,v=value(r);return {r,x:r,y:.5,value:v,local:v,shared:v,valid:true,color:[1,.7,.3],alpha:1};});}
test('uniform light is continuous and internal gaps follow source valleys and controls',()=>{
 const s={...settings,traceLightInfluence:1,traceCoherence:.65,traceProminence:1};
 assert.equal(T.intervals(s,profile(()=>.8),1,.01).length,1);
 const valley=profile(r=>r>.43&&r<.57?.16:.8);
 assert.equal(T.intervals({...s,traceGaps:0},valley,1,.01).length,1);
 const split=T.intervals({...s,traceGaps:1},valley,1,.01);assert.equal(split.length,2);
 assert.ok(split[0].at(-1).r<.45&&split[1][0].r>.55);
 assert.equal(T.intervals({...s,traceLightInfluence:0,traceGaps:1},valley,1,.01).length,1);
 const notch=profile(r=>Math.abs(r-.5)<.003?.16:.8);
 assert.equal(T.intervals({...s,traceGaps:.7},notch,1,.01).length,1);
});
test('coherence uses a shared boundary while retaining each lane position',()=>{
 const s={...settings,traceLightInfluence:1,traceGaps:.4};
 const profiles=[.56,.65,.57].map(end=>profile(r=>.08+.72/(1+Math.exp((r-end)*80))));
 for(let i=0;i<profiles.length;i++)for(let j=0;j<profiles[i].length;j++)profiles[i][j].shared=profiles.reduce((sum,p)=>sum+p[j].local,0)/3;
 const endings=coherence=>profiles.map(p=>T.intervals({...s,traceCoherence:coherence},p,1,.01)[0].at(-1).r);
 const range=a=>Math.max(...a)-Math.min(...a),independent=endings(0),shared=endings(1);
 assert.ok(range(shared)<range(independent));
 assert.notDeepEqual(shared,shared.map(()=>shared[0]));
});
test('segmentation changes reuse sampled trajectories and preset sanitation retains new controls',()=>{
 const {model}=build(),a=T.analyze(settings,model);
 const changed={...settings,traceLightInfluence:.9,traceCoherence:1,traceGaps:.8};
 assert.equal(T.analyze(changed,model),a);
 const context=vm.createContext({});context.window=context;
 for(const name of ['grid','traced','field'])vm.runInContext(fs.readFileSync(path.join(__dirname,'../src',name+'.js'),'utf8'),context);
 const F=context.LightField,s=F.clean({...F.defaults,...changed,traceLegacy:true,mode:'traced'});
 for(const key of ['traceLightInfluence','traceCoherence','traceGaps'])assert.equal(s[key],changed[key]);
 assert.deepEqual(F.clean(JSON.parse(JSON.stringify(s))),s);
});
test('multiscale analysis retains repeated bright and dim zones at low detail threshold',()=>{
 const s={...settings,traceThreshold:0,traceLightInfluence:1,traceGaps:1,traceProminence:1,traceLength:.18};
 const data=profile(r=>r>.08&&r<.27?.8:r>.39&&r<.58?.32:r>.70&&r<.91?.14:.018);
 const runs=T.intervals(s,data,1,.01);
 assert.equal(runs.length,3);assert.ok(runs[2].some(p=>p.value===.14));
 assert.ok(runs[0].at(-1).r<runs[1][0].r&&runs[1].at(-1).r<runs[2][0].r);
 const accent=T.intervals({...s,traceProminence:0},data,1,.01);
 const length=runs=>runs.reduce((n,r)=>n+r.at(-1).r-r[0].r,0);
 assert.ok(length(accent)<length(runs));assert.ok(accent.length>0);
});
test('source suppression thins crowded screen positions without moving sampled trajectories',()=>{
 const stroke=(id,y)=>({id,dx:1,dy:0,priority:1-id*.1,samples:Array.from({length:30},(_,i)=>({x:.01+i*.004,y,distance:Math.hypot(.01+i*.004,y),valid:true,value:.8,importance:.5}))});
 const analysis={pitch:.02,step:.005,strokes:[stroke(0,0),stroke(1,.004)]};
 const before=JSON.stringify(analysis.strokes);
 const s={...settings,traceProminence:1,traceWidth:.28};
 const base=T.densityMargins({...s,traceSourceSuppression:0},analysis,1),suppressed=T.densityMargins({...s,traceSourceSuppression:1},analysis,1);
 const kept=m=>[...m.values()].flat().filter(v=>v>=0).length;
 assert.deepEqual(base,suppressed);assert.ok(kept(suppressed)<60);assert.equal(JSON.stringify(analysis.strokes),before);
 const far={pitch:.02,step:.005,strokes:analysis.strokes.map(stroke=>({...stroke,samples:stroke.samples.map(p=>({...p,distance:2}))}))};
 assert.deepEqual([...T.densityMargins({...s,traceSourceSuppression:1},far,1).values()],[...T.densityMargins({...s,traceSourceSuppression:0},far,1).values()]);
});
test('extended spacing reduces candidate strokes and selection controls reuse their centerlines',()=>{
 const {model}=build(),dense=T.analyze({...settings,traceSpacing:4},model),sparse=T.analyze({...settings,traceSpacing:20},model);
 assert.ok(sparse.strokes.length<dense.strokes.length/2);
 assert.equal(T.analyze({...settings,traceSpacing:20,traceProminence:0,traceSourceSuppression:1},model),sparse);
 assert.equal(T.specs.find(x=>x[0]==='traceSpacing')[3],20);
});
test('fixed nib settings and character migration survive preset round trips',()=>{
 const ctx=vm.createContext({});ctx.window=ctx;
 for(const name of ['grid','traced','field'])vm.runInContext(fs.readFileSync(path.join(__dirname,'../src',name+'.js'),'utf8'),ctx);
 const F=ctx.LightField,old=F.clean({mode:'traced',traceFlow:.2,traceTaper:1,traceSourceSuppression:0,traceLightInfluence:.9,traceGaps:.8});
 assert.equal(old.traceFlow,1);assert.equal(old.traceTaper,.25);assert.equal(old.traceSourceSuppression,1);assert.equal(old.traceLightInfluence,.9);assert.equal(old.traceGaps,.8);assert.equal(old.traceLegacy,true);
 assert.deepEqual(F.clean(JSON.parse(JSON.stringify(old))),old);
 const changed=F.clean({...old,traceLegacy:false,traceCharacter:1});assert.equal(changed.traceGaps,.65);assert.ok(changed.traceCoherence>old.traceCoherence);
 const shown=T.visibleSpecs.map(s=>s[0]);for(const key of ['traceFlow','traceTaper','traceSourceSuppression','traceLightInfluence','traceCoherence','traceGaps','traceProminence'])assert.ok(!shown.includes(key));assert.ok(shown.includes('traceCharacter'));
});
test('isolated source strokes are never removed by a radial mask',()=>{
 const stroke={id:0,dx:1,dy:0,priority:0,samples:[0,.001,.1,1].map(x=>({x,y:0,distance:x,valid:true,value:.8,importance:.6}))};
 const result=T.densityMargins(settings,{pitch:.02,step:.01,strokes:[stroke]},1).get(0);assert.deepEqual(result,[1,1,1,1]);
});
test('spacing is independent of width and SVG preserves analytic segment opacity',()=>{
 assert.equal(T.widthUnit(.5),.019);
 const {paths}=build();assert.ok(paths.every(p=>p.opacity>=0&&p.opacity<=1));
 const svg=T.svg(settings,[{fill:'#ffffff',opacity:.35,points:[[0,0],[1,0],[1,1],[0,1]]}]);assert.match(svg,/opacity="0.35000"/);
 const data=profile(()=>.8),s={...settings,traceProminence:1,traceGaps:0};
 const a=T.intervals(s,data,1,.01,Array(data.length).fill(-.02)),b=T.intervals(s,data,1,.01,Array(data.length).fill(.04));
 assert.ok(a.length&&b.length);assert.ok(a[0].opacity<b[0].opacity);
});
test('changing spacing leaves the same isolated center stroke width unchanged',()=>{
 const s={...settings,widthPx:1000,heightPx:500,rotation:0,traceProminence:1};
 const model={aspect:.5,diagonal:Math.hypot(1,.5),origin:[-.1,.25],sample:()=>[1,1,1,1],streams:[{id:0,angle:0,extent:.001,width:.001,confidence:1,profile:Array(65).fill(1),bounds:[-.001,.001]}]};
 const palette=T.makePalette(s,F.palette(s));
 const a=T.geometry({...s,traceSpacing:3.8},model,palette),b=T.geometry({...s,traceSpacing:10},model,palette);
 assert.equal(a.length,1);assert.equal(b.length,1);
 const width=p=>Math.max(...p.points.map(p=>p[1]))-Math.min(...p.points.map(p=>p[1]));
 assert.ok(Math.abs(width(a[0])-width(b[0]))<1e-12);
});
