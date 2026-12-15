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
test('lit lanes produce deterministic finite polygons in palette colours',()=>{
 const a=build(),b=build();assert.ok(a.paths.length>10);assert.deepEqual(a.paths,b.paths);
 // Most strokes use exact palette colours; the rest blend two of them near a boundary.
 assert.ok(a.paths.filter(p=>a.palette.fills.includes(p.fill)).length>=a.paths.length*.75);
 for(const p of a.paths){assert.ok(p.points.length>=4);assert.ok(p.points.flat().every(Number.isFinite));assert.match(p.fill,/^#[0-9a-f]{6}$/);assert.ok(p.opacity>=0&&p.opacity<=1);}
 const stricter=build({...settings,traceThreshold:.7}),area=r=>r.paths.reduce((n,p)=>n+p.width,0);
 assert.ok(stricter.paths.length<a.paths.length||area(stricter)<area(a));
});
test('normalized paths survive export scaling and SVG contains only editable solid geometry',()=>{
 const {paths}=build(),large=build({...settings,widthPx:2400,heightPx:1600});assert.deepEqual(paths,large.paths);
 const svg=T.svg(settings,paths);assert.match(svg,/viewBox="0 0 1200 800"/);assert.match(svg,new RegExp(`fill="${settings.background}"`));assert.equal((svg.match(/<path /g)||[]).length,paths.length);assert.doesNotMatch(svg,/<image|filter|gradient/);
 assert.doesNotMatch(T.svg({...settings,transparent:true},paths),/<rect/);
 assert.match(T.svg(settings,[{fill:'#ffffff',opacity:.35,points:[[0,0],[1,0],[1,1],[0,1]]}]),/opacity="0.35000"/);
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
 assert.equal(s.mode,'traced');assert.equal(s.traceColors,10);assert.equal(s.traceSpacing,1.1);
 assert.deepEqual(F.clean(JSON.parse(JSON.stringify(s))),s);
 const old=F.clean({...s,mode:'next',traceSpacing:1.8});assert.equal(old.mode,'traced');assert.equal(old.traceSpacing,1.8);
});
// A straight run along +x: light v at each point, lane direction (1, 0) so points are local.
function run(values){return values.map((v,i)=>({u:i/(values.length-1)*.4,x:.1+i/(values.length-1)*.4,y:.5,v,half:.004*(.25+.75*v),color:[1,.8,.7],alpha:1}));}
const lane={id:1,dx:1,dy:0};
// End cuts are the only edges that cross the stroke's centre line (y = .5).
function caps(points){return points.map((a,j)=>[a,points[(j+1)%points.length]]).filter(([a,b])=>(a[1]-.5)*(b[1]-.5)<0);}
test('both ends keep the angled full-width cut',()=>{
 const s={...settings,traceSwell:0},palette=T.makePalette(s,F.palette(s)),p=T.stroke(run(Array(41).fill(.8)),.004,.01,s,palette,lane);
 const edges=caps(p.points);assert.equal(edges.length,2);
 for(const [a,b] of edges)assert.ok(Math.abs(Math.abs((a[0]-b[0])/(a[1]-b[1]))-.625)<1e-8);
 const [[a,b],[c,d]]=edges;assert.ok(Math.abs((b[0]-a[0])*(d[1]-c[1])-(b[1]-a[1])*(d[0]-c[0]))<1e-10);
 const width=Math.max(...p.points.map(q=>q[1]))-Math.min(...p.points.map(q=>q[1]));
 assert.ok(edges.every(([a,b])=>Math.abs(Math.abs(a[1]-b[1])-width)<1e-9));assert.ok(Math.abs(p.width-width)<1e-12);
});
test('ends are not narrowed when the light fades toward them',()=>{
 const s={...settings,traceSwell:0},palette=T.makePalette(s,F.palette(s));
 const fading=run(Array.from({length:41},(_,i)=>.15+.75*Math.sin(Math.PI*i/40))),p=T.stroke(fading,.004,.01,s,palette,lane);
 const edges=caps(p.points),span=([a,b])=>Math.abs(a[1]-b[1]);assert.equal(edges.length,2);
 // Each cut spans the full local width: the edge just inside each cut is as wide as the cut.
 const halfAt=x=>Math.max(...p.points.filter(q=>Math.abs(q[0]-x)<.011).map(q=>Math.abs(q[1]-.5)));
 const xs=p.points.map(q=>q[0]),lo=Math.min(...xs),hi=Math.max(...xs);
 assert.ok(Math.abs(2*halfAt(lo+.02)-span(edges[0]))<1e-9||Math.abs(2*halfAt(lo+.02)-span(edges[1]))<1e-9);
 assert.ok(Math.abs(2*halfAt(hi-.02)-span(edges[0]))<1e-9||Math.abs(2*halfAt(hi-.02)-span(edges[1]))<1e-9);
 assert.ok(span(edges[0])>p.width*.5&&span(edges[1])>p.width*.5);
});
// Vertical canvas with a source above it and Gaussian beams at the given angles.
const tall=1920/1080,top=[.25,-.06*tall];
function beams(list){return {aspect:tall,diagonal:Math.hypot(1,tall),origin:top,sample:(x,y)=>{const a=Math.atan2(y-top[1],x-top[0]),r=Math.hypot(x-top[0],y-top[1]);
 return [.6,1,.7,Math.min(1,list.reduce((n,[angle,width,gain])=>n+gain*Math.exp(-(((a-angle)/width)**2)),0)*Math.exp(-r*.8))];}};}
const tallSettings={...settings,widthPx:1080,heightPx:1920,originX:25,originY:-6};
const three=()=>beams([[1,.1,1],[1.5,.08,.8],[2,.12,.6]]),one=()=>beams([[1.4,.15,1]]);
const run3=(patch={},model=three())=>{const s={...tallSettings,...patch},palette=T.makePalette(s,F.palette(s));return {model,s,paths:T.geometry(s,model,palette)};};
const polar=p=>{const c=p.points.reduce((n,q)=>[n[0]+q[0],n[1]+q[1]],[0,0]).map(v=>v/p.points.length);return Math.atan2(c[1]-top[1],c[0]-top[0]);};
test('analysis finds each beam as its own group and keeps one smooth beam whole',()=>{
 const {model}=run3(),found=model.structure.bundles.map(b=>b.angle);
 assert.equal(found.length,3);[1,1.5,2].forEach((a,i)=>assert.ok(Math.abs(found[i]-a)<.05,found.join()));
 assert.equal(run3({},one()).model.structure.bundles.length,1);
});
test('beams are separated by an empty wedge that grows with separation',()=>{
 const wedge=sep=>{const {model,s,paths}=run3({traceSeparation:sep,traceCharacter:0}),[b0,b1]=model.structure.bundles,border=(b0.right+b1.left)/2;
  let min=Infinity;for(const p of paths)for(const [x,y] of p.points){const r=Math.hypot(x-top[0],y-top[1]),a=Math.atan2(y-top[1],x-top[0]);min=Math.min(min,r*Math.abs(a-border));}
  return {min,pitch:model.structure.pitch,half:T.widthUnit(tall)*s.traceWidth*.5};};
 const wide=wedge(1),narrow=wedge(0);assert.ok(wide.min>=2*wide.pitch-wide.half-1e-3);assert.ok(narrow.min<wide.min);
});
test('lines gather toward the core of their group',()=>{
 const spread=g=>{const {paths}=run3({traceGather:g,traceCharacter:0,traceSilhouette:0},one());return paths.reduce((n,p)=>n+Math.abs(polar(p)-1.4),0)/paths.length;};
 assert.ok(spread(1)<spread(0)*.9);
});
test('silhouette shortens edge lines and keeps the core',()=>{
 const length=(sil,test)=>run3({traceSilhouette:sil,traceCharacter:0},one()).paths.filter(p=>test(p.edge)).reduce((n,p)=>{let m=0;for(const a of p.points)for(const b of p.points)m=Math.max(m,Math.hypot(a[0]-b[0],a[1]-b[1]));return n+m;},0);
 assert.ok(length(1,e=>e>.6)<length(0,e=>e>.6)*.8);
 assert.ok(length(1,e=>e<.2)>length(0,e=>e<.2)*.8);
});
test('strokes in a group are straight rays from the source',()=>{
 const {paths,s}=run3({traceCharacter:0}),half=T.widthUnit(tall)*s.traceWidth*.5;assert.ok(paths.length>10);
 for(const p of paths){const a=polar(p),d=[Math.cos(a),Math.sin(a)];
  for(const [x,y] of p.points)assert.ok(Math.abs((x-top[0])*d[1]-(y-top[1])*d[0])<=half*1.1+1e-6);}
});
test('animated frames share one structure measured over the loop',()=>{
 const refs=[three(),beams([[1.02,.1,1],[1.5,.08,.8],[1.98,.12,.6]])],s={...tallSettings},palette=T.makePalette(s,F.palette(s));
 const a={...refs[0],references:refs,phase:0},b={...refs[1],references:refs,phase:.5};
 T.geometry(s,a,palette);T.geometry(s,b,palette);
 assert.equal(T.analyze(s,a),T.analyze(s,b));assert.equal(T.analyze(s,a).bundles.length,3);
 // Same structure, different light: strokes still follow each frame's own light.
 assert.notDeepEqual(T.geometry(s,a,palette).map(p=>p.width),T.geometry(s,b,palette).map(p=>p.width));
});
test('animated gaps stay ordered through the loop, including seeks and the wrap',()=>{
 const refs=Array.from({length:8},(_,i)=>beams([[1+.04*Math.sin(i*Math.PI/4),.1,1],[1.5,.08,.8],[2,.12,.6]]));
 const palette=T.makePalette(tallSettings,F.palette(tallSettings));
 const frame=phase=>T.geometry(tallSettings,{...refs[0],references:refs,phase},palette);
 const first=frame(0);
 assert.ok(first.length>10);
 let prev=first,travel=0;
 for(let i=1;i<=240;i++){
  const next=frame(i/240);
  assert.equal(next.length,first.length);
  next.forEach((p,j)=>{
   const prior=prev[j];
   assert.equal(p.lane,prior.lane);
   assert.equal(p.points.length,prior.points.length);
   assert.match(p.fill,/^#[0-9a-f]{6}$/);
   assert.ok(p.opacity>=0 && p.opacity<=1);
   p.points.forEach(([x,y],k)=>{
    const [a,b]=prior.points[k];
    travel=Math.max(travel,1080*Math.hypot(x-a,y-b));
   });
  });
  prev=next;
 }
 assert.ok(travel>0 && travel<1.5,travel);
 assert.deepEqual(prev,first);
 const middle=frame(.42);
 frame(.93);
 assert.deepEqual(frame(.42),middle);
});
test('analysis is reused when only drawing controls change',()=>{
 const model=three(),s={...tallSettings},palette=T.makePalette(s,F.palette(s));T.geometry(s,model,palette);const first=model.structure;
 T.geometry({...s,traceWidth:.6,traceSilhouette:1,traceCharacter:1,traceSeparation:.9},model,palette);assert.equal(model.structure,first);
 T.geometry({...s,traceScale:.9},model,palette);assert.notEqual(model.structure,first);
});
// Light falling off with distance from a source at the left edge, brighter in the upper half.
const falloff={aspect:2/3,diagonal:Math.hypot(1,2/3),origin:[-.05,1/3],sample:(x,y)=>[1,.85,.75,Math.min(1,Math.exp(-1.6*Math.hypot(x+.05,y-1/3))*(y<1/3?1:.45))]};
test('strokes are segments: density sets how much of each line is drawn, concentration favours bright light',()=>{
 const s={...settings,widthPx:1200,heightPx:800,traceSilhouette:0},palette=T.makePalette(s,F.palette(s));
 const total=paths=>paths.reduce((n,p)=>{let m=0;for(const a of p.points)for(const c of p.points)m=Math.max(m,Math.hypot(a[0]-c[0],a[1]-c[1]));return n+m;},0);
 const flat={...falloff,sample:()=>[1,.85,.75,.8]};
 const dense=T.geometry({...s,traceDensity:1,traceConcentration:0},flat,palette),sparse=T.geometry({...s,traceDensity:.4,traceConcentration:0},flat,palette);
 // Even flat light is drawn as separate segments, several per line.
 assert.ok(sparse.length>new Set(sparse.map(p=>p.lane)).size*1.5);
 assert.ok(total(sparse)<total(dense)*.6);
 const mean=a=>a.reduce((n,v)=>n+v,0)/a.length,lengths=(paths,top)=>paths.filter(p=>(p.points.reduce((n,q)=>n+q[1],0)/p.points.length<1/3)===top).map(p=>total([p]));
 const focused=T.geometry({...s,traceConcentration:1},falloff,palette),even=T.geometry({...s,traceConcentration:0},falloff,palette);
 const ratio=x=>mean(lengths(x,true))/mean(lengths(x,false));assert.ok(ratio(focused)>ratio(even));
 assert.equal(T.geometry({...s,traceDensity:0},flat,palette).length,0);
});
test('concentration decides which segments exist, not only how long they are',()=>{
 const s={...settings,widthPx:1200,heightPx:800,traceSilhouette:0},palette=T.makePalette(s,F.palette(s));
 const dim=paths=>paths.filter(p=>p.points.reduce((n,q)=>n+q[1],0)/p.points.length>=1/3),bright=paths=>paths.filter(p=>p.points.reduce((n,q)=>n+q[1],0)/p.points.length<1/3);
 const even=T.geometry({...s,traceConcentration:0},falloff,palette),focused=T.geometry({...s,traceConcentration:1},falloff,palette);
 // Whole segments disappear in dim light; bright structure keeps most of its segments.
 assert.ok(dim(focused).length<dim(even).length*.6);
 assert.ok(bright(focused).length>bright(even).length*.6);
 // Every surviving segment is still a full stroke with angled cuts, not a sliver.
 assert.ok(focused.every(p=>p.points.length>=4));
});
test('Combo mode survives preset sanitation and draws strokes over a given image',()=>{
 const ctx=vm.createContext({});ctx.window=ctx;
 for(const name of ['grid','traced','field'])vm.runInContext(fs.readFileSync(path.join(__dirname,'../src',name+'.js'),'utf8'),ctx);
 assert.equal(ctx.LightField.clean({mode:'combo'}).mode,'combo');assert.equal(ctx.LightField.clean({mode:'bogus'}).mode,'light');
 const calls=[],ctx2={setTransform(){},clearRect(){},fillRect:()=>calls.push('background'),drawImage:()=>calls.push('under'),beginPath(){},moveTo(){},lineTo(){},closePath(){},fill:()=>calls.push('stroke')};
 const canvas={width:0,height:0,getContext:()=>ctx2},paths=[{fill:'#fff',points:[[0,0],[1,0],[1,1]]}];
 T.draw(canvas,settings,paths,10,10,false,{});assert.deepEqual(calls,['under','stroke']);
 calls.length=0;T.draw(canvas,settings,paths,10,10,false);assert.deepEqual(calls,['background','stroke']);
});
test('thickness: zero variation is uniform; higher variation follows the structure within a bounded range',()=>{
 const s={...settings,widthPx:1200,heightPx:800,traceSwell:0,traceSilhouette:0},palette=T.makePalette(s,F.palette(s));
 const side=(paths,top)=>paths.filter(p=>(p.points.reduce((n,q)=>n+q[1],0)/p.points.length<1/3)===top).map(p=>p.width);
 const mean=a=>a.reduce((n,v)=>n+v,0)/a.length;
 const even=T.geometry({...s,traceWidthVariation:0},falloff,palette).map(p=>p.width);
 assert.ok(Math.max(...even)-Math.min(...even)<1e-12);
 const varied=T.geometry({...s,traceWidthVariation:1},falloff,palette),w=varied.map(p=>p.width);
 assert.ok(mean(side(varied,true))>mean(side(varied,false))*1.2);
 assert.ok(Math.min(...w)>=Math.max(...even)*.3-1e-12);
 const half=T.geometry({...s,traceWidthVariation:.5},falloff,palette);
 const spread=p=>Math.max(...p.map(q=>q.width))/Math.min(...p.map(q=>q.width));assert.ok(spread(half)<spread(varied));
});
test('swell thickens the middle; ends stay cut across at least 0.35 of it',()=>{
 const s={...settings,traceSwell:1},palette=T.makePalette(s,F.palette(s)),p=T.stroke(run(Array(41).fill(.8)),.004,.01,s,palette,lane);
 const edges=caps(p.points),span=([a,b])=>Math.abs(a[1]-b[1]);assert.equal(edges.length,2);
 for(const e of edges){assert.ok(span(e)>=p.width*.35-1e-9);assert.ok(span(e)<p.width*.5);}
 const flat=T.stroke(run(Array(41).fill(.8)),.004,.01,{...s,traceSwell:0},palette,lane);assert.ok(Math.abs(p.width-flat.width)<1e-9);
});
test('stroke width is independent of spacing',()=>{
 const s={...settings,traceBend:0,traceCharacter:0},model={aspect:2/3,diagonal:Math.hypot(1,2/3),origin:[-.05,-.05],sample:()=>[1,1,1,1]};
 const palette=T.makePalette(s,F.palette(s)),w=sp=>Math.max(...T.geometry({...s,traceSpacing:sp},model,palette).map(p=>p.width));
 assert.equal(T.widthUnit(.5),.019);assert.ok(Math.abs(w(2)-w(10))<1e-12);
 assert.ok(T.geometry({...s,traceSpacing:10},model,palette).length<T.geometry({...s,traceSpacing:2},model,palette).length/2);
});
test('fixed nib settings and character migration survive preset round trips',()=>{
 const ctx=vm.createContext({});ctx.window=ctx;
 for(const name of ['grid','traced','field'])vm.runInContext(fs.readFileSync(path.join(__dirname,'../src',name+'.js'),'utf8'),ctx);
 const F=ctx.LightField,old=F.clean({mode:'traced',traceFlow:.2,traceTaper:1,traceSourceSuppression:0,traceLightInfluence:.9,traceGaps:.8});
 assert.equal(old.traceFlow,1);assert.equal(old.traceTaper,.25);assert.equal(old.traceSourceSuppression,1);assert.equal(old.traceLightInfluence,.9);assert.equal(old.traceGaps,.8);assert.equal(old.traceLegacy,true);
 assert.deepEqual(F.clean(JSON.parse(JSON.stringify(old))),old);
 const changed=F.clean({...old,traceLegacy:false,traceCharacter:1});assert.equal(changed.traceGaps,.65);assert.ok(changed.traceCoherence>old.traceCoherence);
 const shown=T.visibleSpecs.map(s=>s[0]);for(const key of ['traceFlow','traceTaper','traceSourceSuppression','traceLightInfluence','traceCoherence','traceGaps','traceProminence'])assert.ok(!shown.includes(key));assert.ok(shown.includes('traceCharacter'));for(const key of ['traceScale','traceSeparation','traceGather','traceSilhouette'])assert.ok(shown.includes(key));
});
test('strokes fade out independently and return at a different length even under steady light',()=>{
 const s={...tallSettings,motionIntensity:.85},palette=T.makePalette(s,F.palette(s));
 const references=[three(),three()],frame=phase=>T.geometry(s,{...references[0],references,phase},palette);
 const first=frame(0);
 const span=p=>{
  const radii=p.points.map(([x,y])=>Math.hypot(x-top[0],y-top[1]));
  return Math.max(...radii)-Math.min(...radii);
 };
 const stats=first.map(()=>({min:Infinity,max:0,hidden:false}));
 let previous=first;
 for(let i=1;i<=240;i++){
  const paths=frame(i/240);
  assert.ok(paths.some(p=>p.opacity>.75));
  assert.ok(paths.some(p=>p.opacity<.25));
  paths.forEach((p,j)=>{
   const a=stats[j],prior=previous[j];
   assert.ok(Math.abs(p.opacity-prior.opacity)<.13);
   if(p.opacity===0)a.hidden=true;
   if(p.opacity>.75){a.min=Math.min(a.min,span(p));a.max=Math.max(a.max,span(p));}
   if(Math.max(p.opacity,prior.opacity)>.01)
    assert.ok(Math.abs(span(prior)-span(p))<.01*span(prior),JSON.stringify([i,j,p.opacity,prior.opacity,span(p),span(prior)]));
  });
  previous=paths;
 }
 assert.deepEqual(previous,first);
 assert.ok(stats.every(a=>a.hidden));
 assert.ok(stats.filter(a=>a.min<.75*a.max).length>stats.length*.6);
 const seek=frame(.31);
 frame(.79);
 assert.deepEqual(frame(.31),seek);
});
