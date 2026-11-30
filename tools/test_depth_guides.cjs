// Oblique guides must vanish where a closer opaque basement blocks the ray.
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const context=vm.createContext({});
vm.runInContext(fs.readFileSync(path.join(__dirname,'../docs/depth-guides.js'),'utf8'),context);
const guides=vm.runInContext('DepthGuides',context);
function draw(front,top=[8.5,3.5,8],bottom=[8.5,16.5,-5]){
  const width=20,height=20,output=new Uint8Array(width*height);
  let img;
  const scratch={canvas:{width:0,height:0},createImageData:(w,h)=>({width:w,height:h,data:new Uint8ClampedArray(w*h*4)}),putImageData:v=>{img=v;}};
  const ctx={drawImage(_surface,_x,_y,w,h,left,first){
    for(let y=0;y<h;y++)for(let x=0;x<w;x++)output[(first+y)*width+left+x]=img.data[4*(y*w+x)+3];
  }};
  guides.draw(ctx,scratch,top,bottom,width,height,1,(pos,z)=>z>=front(pos)?1:0);
  return output;
}
const foot=16*20+8;
assert.equal(draw(()=>-Infinity)[foot],255);
const hidden=draw(()=>0);
assert.ok(hidden[3*20+8]>0);
assert.equal(hidden[foot],0);
assert.ok(hidden.subarray(13*20).every(a=>a===0));
assert.ok(draw(()=>20).every(a=>a===0));
assert.equal(draw(()=>-6,[8.5,16.5,8],[8.5,16.5,-5])[foot],255);
assert.ok(draw(()=>0,[8.5,16.5,8],[8.5,16.5,-5]).every(a=>a===0));
