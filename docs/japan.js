/* J-SHIS third meshes, JGD2000. Use a latitude-corrected local metric grid
   for equal-scale regional comparison; the overview uses its central latitude. */
const JapanAtlas = (() => {
  const missing = -32768;
  const kmDegree = Math.PI * 6371.0088 / 180;
  const cities = [
    ['札幌',141.338,43.077],['釧路',144.375,42.975],['青森',140.710,40.825],
    ['仙台',140.870,38.268],['新潟',139.040,37.920],['東京',139.749,35.687],
    ['富山',137.230,36.700],['名古屋',136.913,35.157],
    ['大阪',135.50,34.68],['広島',132.441,34.390],['高松',134.045,34.345],
    ['福岡',130.408,33.597],['鹿児島',130.561,31.586],['那覇',127.673,26.207],
    ['石垣',124.16,24.34]
  ];
  const tiles = new Map();
  let loading, bounds, rings;
  function readBundle() {
    if (globalThis.japanMeshBundle) return Promise.resolve();
    return new Promise((resolve,reject) => {
      const script = document.createElement('script');
      script.src = 'japan-data.js';
      script.onload = resolve;
      script.onerror = () => { script.remove(); reject(new Error('全国データを取得できませんでした。')); };
      document.head.append(script);
    });
  }
  async function unpack() {
    await readBundle();
    const bundle = globalThis.japanMeshBundle;
    const bytes = Uint8Array.from(atob(bundle.tiles), c => c.charCodeAt(0));
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
    const buffer = await new Response(stream).arrayBuffer();
    const tileBytes = 80 * 80 * 4;
    if (buffer.byteLength % (tileBytes + 2)) throw new Error('全国データの形式を確認してください。');
    const raw = new Uint8Array(buffer);
    for (let i = 0; i < raw.length; i += tileBytes + 2) {
      tiles.set(raw[i] + 100 * raw[i+1], new Int16Array(buffer, i+2, tileBytes/2));
    }
    bounds = bundle.bounds;
    rings = bundle.coast.map(points => {
      const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);
      return {points,bbox:[Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys)]};
    });
    delete globalThis.japanMeshBundle;
  }
  function load() {
    if (!loading) loading = unpack().catch(e => { loading = null; throw e; });
    return loading;
  }
  function model(center) {
    const overview = !center;
    const lon = center?.[0] ?? (bounds[0]+bounds[2])/2;
    const lat = center?.[1] ?? (bounds[1]+bounds[3])/2;
    const kx = kmDegree*Math.cos(lat*Math.PI/180);
    const project = ([x,y]) => [(x-lon)*kx,(y-lat)*kmDegree];
    const regionWidth=kantoModel.ne[0]-kantoModel.sw[0],regionHeight=kantoModel.ne[1]-kantoModel.sw[1];
    const width = overview ? (bounds[2]-bounds[0]+.5)*kx : regionWidth;
    const height = overview ? (bounds[3]-bounds[1]+.5)*kmDegree : regionHeight;
    const w=overview?Math.ceil(width/5)+1:Math.ceil(width)+1, h=overview?Math.ceil(height/5)+1:Math.ceil(height)+1;
    const west=lon-width/2/kx,east=lon+width/2/kx,south=lat-height/2/kmDegree,north=lat+height/2/kmDegree;
    const depth = new Int16Array(w*h).fill(missing), elevation = new Int16Array(w*h).fill(missing);
    for (let j=0;j<h;j++) {
      const gy=Math.floor((south+(north-south)*j/(h-1))*120),ty=Math.floor(gy/80);
      for (let i=0;i<w;i++) {
        const gx=Math.floor((west+(east-west)*i/(w-1)-100)*80),tx=Math.floor(gx/80);
        const tile=tiles.get(tx+100*ty);
        if (!tile) continue;
        const offset=2*((gy%80)*80+gx%80);
        if (tile[offset]===missing) continue;
        elevation[j*w+i]=tile[offset];
        depth[j*w+i]=Math.round(-tile[offset+1]/10);
      }
    }
    const coast=[];
    for (const {points,bbox} of rings) {
      if (bbox[0]>east||bbox[1]>north||bbox[2]<west||bbox[3]<south) continue;
      if (overview && (bbox[2]-bbox[0])*kx<3 && (bbox[3]-bbox[1])*kmDegree<3) continue;
      let segment=[];
      for (const p of points) {
        if (p[0]>=west && p[0]<=east && p[1]>=south && p[1]<=north) segment.push(project(p));
        else if(segment.length){if(segment.length>1)coast.push(segment);segment=[];}
      }
      if(segment.length>1)coast.push(segment);
    }
    const places=cities.filter(([,x,y])=>x>=west&&x<=east&&y>=south&&y<=north)
      .map(([name,x,y])=>[name,...project([x,y])]);
    return {w,h,ne:[width/2,height/2],sw:[-width/2,-height/2],depth,elevation,places,coast,
      wells:[],fault:[],national:true,overview,center:[lon,lat],kx,ky:kmDegree,missing};
  }
  function clampCenter(lon,lat) {
    return [Math.max(bounds[0],Math.min(bounds[2],lon)),Math.max(bounds[1],Math.min(bounds[3],lat))];
  }
  return {load, model, cities, clampCenter};
})();
