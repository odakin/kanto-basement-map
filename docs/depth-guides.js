/* Orthographic vertical guides. Projected endpoints share X; Z uses the
   same front-is-larger camera coordinate as the terrain and curtain buffers. */
const DepthGuides=(()=>{
  function draw(ctx,scratch,top,bottom,w,h,dpr,visibility,highlight=false){
    const x=top[0]*dpr,ay=top[1]*dpr,by=bottom[1]*dpr,dy=by-ay,r=(highlight?3.5:2.2)*dpr;
    const left=Math.max(0,Math.floor(x-r-1)),right=Math.min(w,Math.ceil(x+r+1));
    const first=Math.max(0,Math.floor(Math.min(ay,by-r)-1)),last=Math.min(h,Math.ceil(Math.max(ay,by+r)+1));
    if(right<=left||last<=first)return false;
    const width=right-left,height=last-first;
    if(scratch.canvas.width<width)scratch.canvas.width=width;
    if(scratch.canvas.height<height)scratch.canvas.height=height;
    const img=scratch.createImageData(width,height);
    let footVisible=false;
    for(let py=first;py<last;py++){
      const t=dy?(py+.5-ay)/dy:-1;
      const dash=t>=0&&t<=1&&Math.abs(py+.5-ay)/dpr%5<2;
      for(let px=left;px<right;px++){
        const dx=px+.5-x,pos=py*w+px;
        const dot=Math.min(1,Math.max(0,r+.5-Math.hypot(dx,py+.5-by)));
        let alpha=dot?dot*visibility(pos,bottom[2]):0;
        if(dot>.5&&alpha>.2)footVisible=true;
        if(dash){
          const line=Math.min(1,Math.max(0,(highlight?.95:.55)*dpr+.5-Math.abs(dx)));
          if(line)alpha=Math.max(alpha,line*visibility(pos,top[2]+t*(bottom[2]-top[2])));
        }
        if(!alpha)continue;
        const i=4*((py-first)*width+px-left);
        img.data[i]=highlight?150:165;img.data[i+1]=highlight?49:76;img.data[i+2]=highlight?43:65;img.data[i+3]=Math.round(255*alpha);
      }
    }
    scratch.putImageData(img,0,0);
    ctx.drawImage(scratch.canvas,0,0,width,height,left/dpr,first/dpr,width/dpr,height/dpr);
    return footVisible;
  }
  return {draw};
})();
