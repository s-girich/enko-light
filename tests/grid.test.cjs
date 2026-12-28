const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
function context(){
 const sandbox={console,Uint8Array,Uint8ClampedArray,Float32Array};sandbox.window=sandbox;
 sandbox.document={createElement(){return {width:0,height:0,getContext(){return {createImageData(w,h){return {data:new Uint8ClampedArray(w*h*4)};},putImageData(){}};}};}};
 vm.createContext(sandbox);
 for(const name of ['grid','field','renderer'])vm.runInContext(fs.readFileSync(path.join(__dirname,'../src/'+name+'.js'),'utf8'),sandbox);
 return sandbox;
}
test('Grid presets round-trip without changing authoritative geometry, motion or palette',()=>{
 const c=context(),F=c.LightField,s=F.clean({...F.defaults,mode:'grid',gridModule:'circle',gridSymbols:'ABC',gridSize:12,gridDensity:43,gridAlignTextRows:false,gridOrderedText:true,gridSolidAreas:false});
 for (const key of ['gridModule', 'gridSymbols', 'gridAlignTextRows', 'gridOrderedText', 'gridSolidAreas'])
  assert.equal(s[key], F.defaults[key], key);
 assert.deepEqual(F.clean(JSON.parse(JSON.stringify(s))),s);
 for(const fn of [x=>F.rays(x),x=>F.motion(x,2),x=>F.palette(x)]){
  const a=fn(s),b=fn({...s,mode:'light',gridSize:48,gridDensity:1,gridSymbols:'XYZ'});
  // motion.params carries UI state; only evaluated ray properties matter.
  if(a.descriptors){assert.deepEqual(a.descriptors,b.descriptors);assert.deepEqual(a.clock,b.clock);}else assert.deepEqual(a,b);
 }
 assert.equal(F.clean({gridSize:-1,gridDensity:999,gridModule:'bad'}).gridSize,4);
 assert.equal(F.clean({gridDensity:999}).gridDensity,100);
 assert.equal(F.clean({gridModule:'bad'}).gridModule,'text');
});
test('Light and Grid share an engine frame; only Grid reads a reduced map',()=>{
 const c=context(),F=c.LightField,r=new c.LightRenderer(),calls={engine:0,upload:0,read:0,mask:0},uniforms={};
 const gl={getUniformLocation(p,k){return k;},useProgram(){},bindVertexArray(){},viewport(...v){calls.viewport=v;},bindTexture(){},pixelStorei(){},texImage2D(){calls.upload++;},uniform1i(){},uniform1f(k,v){uniforms[k]=v;},uniform2f(){},uniform3fv(k,v){uniforms[k]=Array.from(v);},uniform4fv(k,v){uniforms[k]=Array.from(v);},uniform1fv(k,v){uniforms[k]=Array.from(v);},drawArrays(){},readPixels(x,y,w,h,f,t,data){calls.read++;calls.sample=[w,h];data.fill(128);}};
 c.LightEngine={VARIANTS:[{params:{}}],buildLightMask(x){return x;}};
 Object.assign(r,{gl,canvas:{width:960,height:540},raw:{},maxSize:8192,locs:{},engine:{resize(){},setSignMask(){calls.mask++;},setDebug(){},render(){calls.engine++;}}});
 r.gridView={render(canvas,s,map,w,h){assert.equal(map.data.length,map.width*map.height*4);canvas.width=w;canvas.height=h;}};
 const s=F.defaults;r.render(s,2,960,540);const geometry=uniforms['rayGeometry[0]'],palette=uniforms['palette[0]'];
 assert.equal(calls.read,0);assert.equal(calls.engine,1);assert.equal(r.outputCanvas,r.canvas);
 r.render({...s,mode:'grid'},2,960,540);
 assert.equal(calls.engine,1);assert.equal(calls.upload,1);assert.equal(calls.mask,1);assert.equal(calls.read,1);
 assert.deepEqual(calls.sample,[385,217]);
 r.render({...s,mode:'grid',widthPx:3840,heightPx:2160},2,960,540);
 assert.deepEqual(calls.sample,[385,217]);assert.deepEqual(uniforms['rayGeometry[0]'],geometry);assert.deepEqual(uniforms['palette[0]'],palette);
 assert.equal(r.outputCanvas,r.gridCanvas);assert.equal(uniforms.transparent,1);
 r.render({...s,mode:'grid',gridDensity:20},2,960,540);assert.equal(calls.engine,1);
 r.render(s,2,960,540);assert.equal(calls.read,3);assert.equal(calls.engine,1);assert.deepEqual(calls.viewport,[0,0,960,540]);assert.equal(uniforms.transparent,0);
 r.render(s,3,960,540);assert.equal(calls.engine,2);
});
test('Grid samples top/bottom orientation and uses the shared background and field color',()=>{
 const c=context(),draws=[],ctx={setTransform(){},clearRect(){},fillRect(){draws.push(['background',this.fillStyle]);},save(){},restore(){},translate(){},rotate(){},beginPath(){},arc(){},fill(){draws.push(['symbol',this.fillStyle]);}};
 const s={...c.LightField.defaults,mode:'grid',widthPx:64,heightPx:64,gridStepPercent:25,gridModule:'circle'};
 const view=c.GridView.create(),map={width:1,height:2,data:new Uint8Array([0,255,0,255,255,0,0,255])};
 view.render({getContext(){return ctx;}},s,map,64,64,false);
 assert.deepEqual(draws[0],['background',s.background]);assert.ok(draws.some(x=>x[1]==='rgb(255,0,0)'));assert.ok(draws.some(x=>x[1]==='rgb(0,255,0)'));
 const svg=view.svg(s,map);assert.ok(svg.includes('fill="'+s.background+'"'));assert.ok(svg.includes('<circle'));assert.ok(svg.includes('210mm'));
});

test('legacy Grid presets cannot overwrite shared ray or color settings',()=>{
 const c=context(),s=c.LightField.defaults;
 const imported=c.GridView.fromLegacy({symbols:'XYZ',gridSize:20,density:12,rotation:70,backgroundColor:'#000000',beamCount:99},s);
 assert.equal(imported.gridSymbols,'ЭНКО');assert.equal(imported.gridDensity,12);assert.equal(imported.gridRotation,70);
 assert.equal(imported.rotation,s.rotation);assert.equal(imported.density,s.density);assert.equal(imported.background,s.background);assert.equal(imported.count,s.count);
});

test('legacy pixel spacing uses the saved canvas size and scales with subsequent canvas edits', () => {
 const { GridView, LightField } = context();
 const original = LightField.clean({ mode: 'grid', widthPx: 3840, heightPx: 2160, gridSize: 20 });
 assert.ok(Math.abs(GridView.stepPixels(original) - 20) < 1e-9);
 const resized = LightField.clean({ ...original, widthPx: 1920, heightPx: 1080 });
 assert.ok(Math.abs(GridView.stepPixels(resized) - 10) < 1e-9);
 const portrait = LightField.clean({ ...resized, widthPx: 1080, heightPx: 1920 });
 assert.ok(Math.abs(GridView.stepPixels(portrait) - 10) < 1e-9);
});
