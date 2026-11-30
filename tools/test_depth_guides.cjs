// Oblique guides must vanish where a closer opaque basement blocks the ray.
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const context=vm.createContext({});
vm.runInContext(fs.readFileSync(path.join(__dirname,'../docs/depth-guides.js'),'utf8'),context);
const guides=vm.runInContext('DepthGuides',context);
function draw(front,top=[8.5,3.5,8],bottom=[8.5,16.5,-5],highlight=false){
  const width=20,height=20,output=new Uint8Array(width*height),rgba=new Uint8Array(width*height*4);
  let img;
  const scratch={canvas:{width:0,height:0},createImageData:(w,h)=>({width:w,height:h,data:new Uint8ClampedArray(w*h*4)}),putImageData:v=>{img=v;}};
  const ctx={drawImage(_surface,_x,_y,w,h,left,first){
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
      const pos=(first+y)*width+left+x,i=4*(y*w+x);
      output[pos]=img.data[i+3];rgba.set(img.data.subarray(i,i+4),4*pos);
    }
  }};
  const visible=guides.draw(ctx,scratch,top,bottom,width,height,1,(pos,z)=>z>=front(pos)?1:0,highlight);
  return {pixels:output,footVisible:visible,rgbAt:pos=>rgba.slice(4*pos,4*pos+3)};
}
const foot=16*20+8;
const clear=draw(()=>-Infinity);
assert.equal(clear.pixels[foot],255);
assert.equal(clear.footVisible,true);
const stem=3*20+8,rim=foot+3;
assert.deepEqual([...clear.rgbAt(stem)],[165,76,65]);
assert.ok(clear.rgbAt(foot).every((v,i)=>v<clear.rgbAt(stem)[i]));
assert.ok(clear.pixels[rim]>0&&clear.pixels[rim]<clear.pixels[foot]);
assert.ok(clear.rgbAt(rim).every((v,i)=>v>clear.rgbAt(foot)[i]));
assert.equal(clear.pixels[rim+1],0);
const hidden=draw(()=>0);
assert.ok(hidden.pixels[3*20+8]>0);
assert.equal(hidden.pixels[foot],0);
assert.equal(hidden.pixels[rim],0);
assert.equal(hidden.footVisible,false);
assert.ok(hidden.pixels.subarray(13*20).every(a=>a===0));
assert.ok(draw(()=>20).pixels.every(a=>a===0));
assert.equal(draw(()=>-6,[8.5,16.5,8],[8.5,16.5,-5]).pixels[foot],255);
assert.ok(draw(()=>0,[8.5,16.5,8],[8.5,16.5,-5]).pixels.every(a=>a===0));

// Emphasis enlarges a visible foot but still respects the opaque basement.
const prominent=draw(()=>-Infinity,undefined,undefined,true);
assert.ok(prominent.pixels[foot+3]>clear.pixels[foot+3]);
assert.equal(prominent.footVisible,true);
const obscured=draw(()=>0,undefined,undefined,true);
assert.ok(obscured.pixels.subarray(13*20).every(a=>a===0));
assert.equal(obscured.footVisible,false);
