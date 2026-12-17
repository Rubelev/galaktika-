const fs=require('fs');
const DG=require(process.argv[2]);
const csv=fs.readFileSync(process.argv[3],'utf8').replace(/^\uFEFF/,'').split(/\r?\n/);
const head=csv[0].split(',');
let n=0, bad=[], blocked=0, maxRel=0;
for(let i=1;i<csv.length;i++){
  if(!csv[i].trim()) continue;
  const p=csv[i].split(','); const o={}; head.forEach((h,j)=>o[h]=p[j]);
  const cls=o.cls, dir=parseFloat(o.dir_deg)*Math.PI/180;
  const sh=DG.ship(cls,{engineLevel:parseInt(o.engine),techLevel:parseInt(o.tech)});
  const wRaw=DG.windAlong(Math.cos(dir), Math.sin(dir));
  const wEff=Math.abs(wRaw);
  const a0=DG.a0(sh, wEff);
  const isBlocked = wEff <= DG.WIND_MAG*0.02;
  const t = isBlocked ? 1e12 : DG.timeForDistance(parseFloat(o.dist_km), sh, wEff);
  const wDecl=parseFloat(o.w_eff_km_s), aDecl=parseFloat(o.a0_m_s2), tDecl=parseFloat(o.t_pred_s);
  if (Math.abs(wRaw - wDecl) > 0.02) bad.push(['w', o.run_id, wRaw, wDecl]);
  if (Math.abs(a0 - aDecl) > Math.abs(aDecl)*0.002) bad.push(['a0', o.run_id, a0, aDecl]);
  if (Math.abs(t - tDecl) > Math.max(tDecl*0.002, 1)) bad.push(['t', o.run_id, t, tDecl]);
      else maxRel = Math.max(maxRel, Math.abs(t-tDecl)/tDecl);
  n++;
}
console.log('строк:', n, '| расхождений:', bad.length, '| макс. отн. расхождение t:', maxRel.toExponential(2));
console.log('первые:', JSON.stringify(bad.slice(0,8)));