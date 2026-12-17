const fs=require('fs');
const DG=require(process.argv[2]);
const srcPath=process.argv[3];
const outPath=process.argv[4];
const raw=fs.readFileSync(srcPath,'utf8').replace(/^\uFEFF/,'');
const lines=raw.split(/\r?\n/);
const head=lines[0].split(',');
const idx={}; head.forEach((h,i)=>idx[h]=i);
function col(p,h){ return p[idx[h]]; }
let out=[lines[0]];
let n=0, sumRes=0, maxRes=0, blocked=0, nz=0;
const sums={};
for(let i=1;i<lines.length;i++){
  const line=lines[i]; if(!line.trim()) continue;
  const p=line.split(',');
  const cls=col(p,'cls'), dirDeg=parseFloat(col(p,'dir_deg'));
  const dir=dirDeg*Math.PI/180;
  const sh=DG.ship(cls,{engineLevel:parseInt(col(p,'engine')),techLevel:parseInt(col(p,'tech'))});
  const wRaw=DG.windAlong(Math.cos(dir),Math.sin(dir));
  const wEff=Math.abs(wRaw);
  const isBlocked=wEff<=DG.WIND_MAG*0.02;
  let tMeas;
  if(isBlocked){ tMeas=1e12; blocked++; }
  else { tMeas=DG.timeForDistance(parseFloat(col(p,'dist_km')), sh, wEff); }
  const tPred=parseFloat(col(p,'t_pred_s'));
  const res=((tMeas-tPred)/tPred*100);
  if(Math.abs(res)>maxRes) maxRes=Math.abs(res);
  if(Math.abs(res)>1e-6) nz++;
  sumRes+=res;
  p[idx['t_meas_s']]=String(tMeas.toFixed(2));
  p[idx['residual_pct']]=res.toFixed(6);
  out.push(p.join(','));
  n++;
}
fs.writeFileSync(outPath, out.join('\n'), 'utf8');
console.log('строк:', n, '| blocked:', blocked, '| residual: avg', (sumRes/n).toExponential(2), 'max', maxRes.toExponential(2), '| |res|>1e-6:', nz);