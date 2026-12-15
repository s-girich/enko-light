const test=require('node:test'),assert=require('node:assert/strict'),F=require('../src/field.js');
test('ray descriptors are repeatable and independent of color and rotation',()=>{const a=F.rays(F.defaults);assert.deepEqual(a,F.rays({...F.defaults,baseColor:'#3456ff',rotation:45}));assert.notDeepEqual(a,F.rays({...F.defaults,seed:12}));assert.equal(a.length,F.defaults.count);});
test('clock closes seamlessly for arbitrary speed and duration',()=>{const s={...F.defaults,speed:1.7,duration:13};const a=F.loop(s,0),b=F.loop(s,a.duration);assert.deepEqual(a,b);const left=F.loop(s,a.duration-1e-5),right=F.loop(s,1e-5);assert.ok(Math.abs(left.engineTime-right.engineTime)<.0001);});
test('all hues produce finite gamut-mapped multicolor palettes',()=>{for(const baseColor of ['#ff3300','#0033ff','#00ff55','#ee00ff','#000000','#ffffff']){const p=F.palette({...F.defaults,baseColor});assert.equal(p.length,5);assert.ok(p.flat().every(x=>Number.isFinite(x)&&x>=0&&x<=1));if(!['#000000','#ffffff'].includes(baseColor))assert.ok(p[4].reduce((a,b)=>a+b)>p[0].reduce((a,b)=>a+b));}assert.notDeepEqual(F.palette(F.defaults),F.palette({...F.defaults,baseColor:'#0044ff'}));});
test('import sanitation rejects invalid types and clamps resource limits',()=>{const s=F.clean({count:1000,widthPx:Infinity,heightPx:999999,baseColor:'url(example)',originX:NaN,seed:-9,animate:'yes'});assert.equal(s.count,24);assert.equal(s.widthPx,1920);assert.equal(s.heightPx,8192);assert.equal(s.baseColor,F.defaults.baseColor);assert.equal(s.seed,1);assert.equal(s.animate,true);assert.deepEqual(F.clean(JSON.parse(JSON.stringify(F.defaults))),F.defaults);});

test('light backgrounds get a dark ink ramp, dark backgrounds a glow ramp',()=>{const sum=c=>c.reduce((a,b)=>a+b);const ink=F.inkPalette({...F.defaults,background:'#ffffff'}),glow=F.palette({...F.defaults,background:'#242424'});assert.ok(ink.flat().every(x=>Number.isFinite(x)&&x>=0&&x<=1));assert.ok(sum(ink[4])<sum(ink[0]));assert.ok(sum(glow[4])>sum(glow[0]));assert.ok(sum(ink[4])<1.5);assert.deepEqual(F.palette({...F.defaults,background:'#ffffff'}),F.palette(F.defaults));assert.deepEqual(F.inkPalette(F.defaults),F.palette(F.defaults));});

test('visible rays keep moving forward and hand off at zero weight', () => {
  for (const count of [1, 6, 24]) {
    const s = { ...F.defaults, count, duration: 11, speed: 1.7 };
    const cycle = F.cycle(s);
    const first = F.motion(s, 0).descriptors;
    assert.equal(first.length, count * 2);
    let previous = first;
    const totals = [];
    for (let j = 1; j <= 240; j++) {
      const current = F.motion(s, cycle * j / 240).descriptors;
      current.forEach((ray, i) => {
        assert.ok(ray.width > 0 && ray.weight >= 0);
        if (ray.angle < previous[i].angle) {
          assert.ok(Math.max(ray.weight, previous[i].weight) < 0.002);
        } else {
          assert.ok(ray.angle > previous[i].angle);
        }
      });
      totals.push(current.reduce((sum, ray) => sum + ray.width * ray.weight, 0));
      previous = current;
    }
    assert.deepEqual(F.motion(s, cycle).descriptors, first);
    if (count === 6) assert.ok(Math.max(...totals) < 1.12 * Math.min(...totals));
  }
});
