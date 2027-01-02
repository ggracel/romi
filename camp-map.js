/* Zemljevid kampanje: prave ceste med vasmi. Podatki v camp-geo.js, stanje (stars, chSel, cur, lvOpen ...) v camp.html. */
"use strict";
const CM=(()=>{
const D=window.CAMP_GEO,CC=window.CAMP_CC;
const lerp=(a,b,t)=>a+(b-a)*t,dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const rng=s0=>{let s=(s0*7919+1047293)%2147483647;const f=()=>{s=(s*16807)%2147483647;return s/2147483647;};f();f();f();return f;};
const dec=a=>{const o=[];let x=0,y=0;for(let i=0;i<a.length;i+=2){x+=a[i];y+=a[i+1];o.push([x,y]);}return o;};
const IC={well:'<path d="M14 30h36v24H14zM10 30h44M18 30V14h28v16M14 14l18-8 18 8"/>',church:'<path d="M32 6v10M27 11h10M20 58V30l12-12 12 12v28M12 58V40l8-6M52 58V40l-8-6M8 58h48M28 58v-9a4 4 0 0 1 8 0v9"/>',bridge:'<path d="M4 34h56M8 34v14M56 34v14M8 48c6-14 18-14 24 0c6-14 18-14 24 0"/>',wheat:'<path d="M32 58V14M32 24c-6-2-8-8-8-12 6 2 8 6 8 12zM32 24c6-2 8-8 8-12-6 2-8 6-8 12zM32 40c-6-2-8-8-8-12 6 2 8 6 8 12zM32 40c6-2 8-8 8-12-6 2-8 6-8 12z"/>',mill:'<circle cx="32" cy="32" r="18"/><circle cx="32" cy="32" r="4"/><path d="M32 14v36M14 32h36M19 19l26 26M45 19 19 45"/>',kozolec:'<path d="M8 20h48M12 20v38M52 20v38M8 20l24-12 24 12M12 32h40M12 46h40"/>',train:'<path d="M16 10h32v34H16zM16 28h32M32 10v18M22 54l6-10M42 54l-6-10M12 56h40M23 36h2M39 36h2"/>',castle:'<path d="M10 58V22h8v6h6v-6h16v6h6v-6h8v36M6 58h52M28 58V46a4 4 0 0 1 8 0v12M32 22V8l10 4-10 4"/>',grape:'<path d="M32 16V6M32 10c6-4 12-3 15 0-4 4-10 5-15 2"/><circle cx="22" cy="24" r="6"/><circle cx="34" cy="24" r="6"/><circle cx="46" cy="24" r="6"/><circle cx="28" cy="36" r="6"/><circle cx="40" cy="36" r="6"/><circle cx="34" cy="48" r="6"/>',cup:'<path d="M14 20h28v20a10 10 0 0 1-10 10h-8a10 10 0 0 1-10-10zM42 24h6a6 6 0 0 1 0 14h-6M12 58h32"/>',fire:'<path d="M32 6c4 12 16 16 16 32a16 16 0 0 1-32 0c0-8 6-10 8-18 4 4 6 6 8 10 2-8 2-16 0-24z"/>',drop:'<path d="M32 8c10 14 16 22 16 31a16 16 0 0 1-32 0c0-9 6-17 16-31z"/>',cave:'<path d="M6 56C8 28 20 12 32 12s24 16 26 44M22 56c0-14 4-22 10-22s10 8 10 22M4 56h56"/>',home:'<path d="M10 30 32 12l22 18M16 27v29h32V27M28 56V42h8v14"/>',hall:'<path d="M10 24 32 10l22 14zM14 24v28M26 24v28M38 24v28M50 24v28M8 56h48"/>',pool:'<path d="M6 42c8-6 12 6 20 0s12 6 20 0 8 2 12 0M6 54c8-6 12 6 20 0s12 6 20 0 8 2 12 0M22 34V14a5 5 0 0 1 10 0M42 34V14a5 5 0 0 1 10 0M22 24h20"/>',bee:'<path d="M12 24h40v30H12zM8 24 32 10l24 14M12 34h40M12 44h40M26 50h12"/>'};
const ic=n=>`<svg viewBox="0 0 64 64" aria-hidden="true">${IC[n]}</svg>`;
const STAR='M12 1.8l3.1 6.6 7.2.9-5.3 5 1.4 7.1L12 17.9l-6.4 3.5L7 14.3l-5.3-5 7.2-.9z',CROWN='M2 15 1 4l6 4 5-7 5 7 6-4-1 11z';
const VS=[
 {k:'ambrus',lab:'1',nm:'Ambrus',ven:'Gostilna pri Markcu',ic:'church',lm:[['Cerkev sv. Jerneja','church',-45,-14],['Gasilski dom','fire',-133,-172],['Sv. Lucija','church',-619,381]]},
 {k:'zagradec',lab:'2',nm:'Zagradec',ven:'Gostilna pri Joži',ic:'bridge',lm:[['Župnijska cerkev','church',73,-147],['Kavarna pri Joži','cup',-285,296],['Most čez Krko','bridge',-95,-75],['Kapelica na polju','home',102,338]]},
 {k:'marinca',lab:'3',nm:'Marinča vas',ven:'Gostišče na vasi',ic:'wheat',lm:[['Cerkev sv. Jakoba','church',-1011,212],['Most čez Krko','bridge',-50,-120]]},
 {k:'krka',lab:'4',nm:'Krka',ven:'Pri starem mlinu',ic:'mill',lm:[['Izvir Krke','drop',-560,800],['Krška jama','cave',-635,863],['Jama Poltarica','cave',-937,539],['Cerkev sv. Kozme in Damijana','church',-156,-107],['Skedenj na Krki','home',380,63],['Šola','hall',458,75]]},
 {k:'muljava',lab:'5',nm:'Muljava',ven:'Bar pri Lili',ic:'kozolec',lm:[['Jurčičeva domačija','home',-127,56],['Bar pri Lili','cup',-101,-151],['Cerkev Marije Vnebovzete','church',252,-115],['Gasilski dom','fire',-97,284]]},
 {k:'ivancna',lab:'6',nm:'Ivančna Gorica',ven:'Rezidenca na Partizanski',ic:'train',lm:[['Železniška postaja','train',-153,-113],['Cerkev sv. Jožefa','church',253,-256],['Zadružni dom','cup',-11,-142],['Stadion','pool',-575,-95]]},
 {k:'visnja',lab:'7A',nm:'Višnja Gora',ven:'Zlati polž',ic:'castle',lm:[['Stari grad','castle',-20,-440],['Cerkev sv. Ane','church',-5,11],['Kopališče','pool',573,-358],['Železniška postaja','train',-146,282],['Spomenik kranjski čebeli','bee',31,-148]]},
 {k:'bic',lab:'7B',nm:'Bič',ven:'Gostilna pr’ Mimi',ic:'grape',lm:[['Cerkev sv. Martina','church',6,-81],['Bistro','cup',-20,-427]]},
 {k:'polica',lab:'8A',nm:'Polica',ven:'Pri studencu sv. Lucije',ic:'well',lm:[['Cerkev sv. Jakoba','church',-58,97],['Gasilski dom','fire',-294,-11],['Šola','hall',-536,-435]]}];
const VB={};VS.forEach((v,i)=>{v.i=i;VB[v.k]=v;v.lm=v.lm.map(l=>({n:l[0],ic:l[1],p:[CC[v.k][0]+l[2],CC[v.k][1]-l[3]]}));});
const PREV={zagradec:'ambrus',marinca:'zagradec',krka:'marinca',muljava:'krka',ivancna:'muljava',visnja:'ivancna',bic:'ivancna',polica:'visnja'};
/* pot: polilinija z dolžinami in mesti miz na njej */
function path(ps,pts){const L=[0];for(let i=1;i<ps.length;i++)L.push(L[i-1]+dist(ps[i-1],ps[i]));const P={ps,L,len:L[L.length-1]};
  P.at=s=>{s=clamp(s,0,P.len);let i=1;while(i<L.length-1&&L[i]<s)i++;const a=ps[i-1],b=ps[i],t=(s-L[i-1])/((L[i]-L[i-1])||1);return[lerp(a[0],b[0],t),lerp(a[1],b[1],t)];};
  P.cut=(a,b)=>{const o=[P.at(a)];for(let i=0;i<ps.length;i++)if(L[i]>a&&L[i]<b)o.push(ps[i]);o.push(P.at(b));return o;};
  if(pts){let from=0;P.s=pts.map(q=>{let bd=1e18,bs=from;for(let i=1;i<ps.length;i++){if(L[i]<from)continue;const a=ps[i-1],b=ps[i],l=(L[i]-L[i-1])||1,t=clamp(((q[0]-a[0])*(b[0]-a[0])+(q[1]-a[1])*(b[1]-a[1]))/(l*l),0,1),s=L[i-1]+t*l;if(s<from-.5)continue;const d=dist(q,[lerp(a[0],b[0],t),lerp(a[1],b[1],t)]);if(d<bd-1){bd=d;bs=s;}if(d<3&&bd<3)break;}from=bs;return bs;});}
  else P.s=Array.from({length:10},(_,i)=>P.len*i/9);
  P.t=P.s.map(P.at);return P;}
const pd=(ps,r=1)=>'M'+ps.map(p=>p[0].toFixed(r)+' '+p[1].toFixed(r)).join('L');
const bbox=(ps,m=0)=>{const x=ps.map(p=>p[0]),y=ps.map(p=>p[1]);return[Math.min(...x)-m,Math.min(...y)-m,Math.max(...x)+m,Math.max(...y)+m];};
const GEO={v:{},l:{}};for(const k in D.v){const o=D.v[k];GEO.v[k]={c:o.c,r:path(dec(o.r),o.q),b:o.b.map(g=>g.map(dec)),s:o.s.map(dec),t:o.t.map(dec),w:o.w.map(dec)};}for(const k in D.l)GEO.l[k]=path(dec(D.l[k]));
['forest','mw','ma','te','un','rail','riv','str'].forEach(k=>GEO[k]=D[k].map(dec));

/* ---------- povezava s kampanjo ---------- */
let CH={},LT=[],pre=0,lift=[];                 // CH: ključ vasi -> poglavje, LT: mize na zemljevidu
const kOpen=k=>!!CH[k]&&chOpen(CH[k].n)&&!lift.includes(CH[k].n);
const keyOf=c=>{const x=DATA.ch[c-1],v=x&&VS.find(v=>v.nm===x.place);return v?v.k:'';};
const tPos=t=>GEO.v[t.k].r.t[t.j],byN=n=>LT.find(t=>t.n===n);
let W=0,H=0,T0=90,B0=700,cam={x:0,y:0,z:.1},U=[],far=false;
const CY=()=>(T0+B0)/2,FH=()=>Math.max(120,B0-T0);
const scr=p=>[(p[0]-cam.x)*cam.z+W/2,(p[1]-cam.y)*cam.z+CY()];
/* ---------- A: pravi zemljevid (canvas, metri) ---------- */
const A=(()=>{const P2=(ls,cl)=>{const p=new Path2D();ls.forEach(l=>{l.forEach((q,i)=>i?p.lineTo(q[0],q[1]):p.moveTo(q[0],q[1]));if(cl)p.closePath();});return p;};
 const L={forest:P2(GEO.forest,1)};['mw','ma','te','un','rail','riv','str'].forEach(k=>L[k]=P2(GEO[k]));
 const V={};VS.forEach(v=>{const g=GEO.v[v.k];V[v.k]={s:P2(g.s),t:P2(g.t),w:P2(g.w,1),b:g.b.map(x=>P2(x,1)),lit:g.b.map(()=>0)};});
 const vill={};VS.forEach(v=>{const g=GEO.v[v.k];const b=bbox([...g.r.ps],130);vill[v.k]={c:[(b[0]+b[2])/2,(b[1]+b[3])/2],fit:b,anc:[(b[0]+b[2])/2,(b[1]+b[3])/2]};});
 const side={ambrus:'',zagradec:'',marinca:'l',krka:'l',muljava:'l',ivancna:'',visnja:'l',bic:'',polica:''};
 const all=VS.flatMap(v=>GEO.v[v.k].r.t);const b=bbox(all,500);
 let cv,cx,dpr;
 function size(){cv=$('#cv');dpr=Math.min(2,devicePixelRatio||1);cv.width=W*dpr;cv.height=H*dpr;cx=cv.getContext('2d');}
 /* če premikanje ne teče gladko, med gibanjem riše mehkeje, ko obstane, pa spet ostro */
 function sharp(on){const d=on?Math.min(2,devicePixelRatio||1):1;if(d!==dpr){dpr=d;cv.width=W*d;cv.height=H*d;}}
 function draw(){const z=cam.z;cx.setTransform(dpr,0,0,dpr,0,0);cx.fillStyle='#0c1f23';cx.fillRect(0,0,W,H);
  cx.setTransform(dpr*z,0,0,dpr*z,dpr*(W/2-cam.x*z),dpr*(CY()-cam.y*z));cx.lineCap='round';cx.lineJoin='round';
  const px=1/z,st=(p,c,w,m)=>{cx.strokeStyle=c;cx.lineWidth=Math.max(w*px,m||0);cx.stroke(p);};
  VS.forEach(v=>{if(!kOpen(v.k))return;const c=vill[v.k].c,R=3100;const g=cx.createRadialGradient(c[0],c[1],0,c[0],c[1],R);g.addColorStop(0,'rgba(76,150,146,.44)');g.addColorStop(.5,'rgba(50,110,110,.15)');g.addColorStop(1,'rgba(50,110,110,0)');cx.fillStyle=g;cx.fillRect(c[0]-R,c[1]-R,2*R,2*R);});
  cx.fillStyle='rgba(22,68,61,.66)';cx.fill(L.forest,'evenodd');cx.strokeStyle='rgba(95,160,142,.17)';cx.lineWidth=px;cx.stroke(L.forest);
  st(L.str,'#1d5261',1,4);st(L.riv,'rgba(54,140,170,.28)',7,46);st(L.riv,'#2f87a3',2.2,20);
  if(z>.05)st(L.un,'#2a494d',1,5);st(L.te,'#35595c',1.2,8);st(L.ma,'#4a6f70',1.7,10);st(L.mw,'#0a191c',4.5,26);st(L.mw,'#587879',2.6,18);
  cx.setLineDash([9*px,7*px]);st(L.rail,'#7d9391',1.3,3);cx.setLineDash([]);
  const near=clamp((z-.1)/.14,0,1);
  if(near>0){cx.globalAlpha=near;VS.forEach(v=>{const q=vill[v.k],g=V[v.k];const sx=(q.c[0]-cam.x)*z+W/2,sy=(q.c[1]-cam.y)*z+CY();if(Math.abs(sx-W/2)>W/2+1300*z||Math.abs(sy-H/2)>H/2+1300*z)return;
    cx.fillStyle='#2a7f9b';cx.fill(g.w);cx.setLineDash([5*px,6*px]);st(g.t,'rgba(150,178,164,.34)',1.1);cx.setLineDash([]);st(g.s,'#0b1c1f',4,11);st(g.s,'#517679',2,6.5);
    cx.save();cx.translate(3.5,5);cx.fillStyle='rgba(3,12,14,.6)';g.b.forEach(p=>cx.fill(p));cx.restore();
    cx.fillStyle='#4b7073';g.b.forEach(p=>cx.fill(p));cx.strokeStyle='rgba(150,190,188,.35)';cx.lineWidth=.9;if(z>.3)g.b.forEach(p=>cx.stroke(p));
    g.b.forEach((p,i)=>{const a=g.lit[i];if(a>0){cx.globalAlpha=near*a;cx.fillStyle='#eebd62';cx.fill(p);cx.globalAlpha=near*a*.35;cx.strokeStyle='#ffd98a';cx.lineWidth=7;cx.stroke(p);cx.globalAlpha=near;}});});cx.globalAlpha=1;}
  if(z<.12)edge();
  const ln=(ps,c,w,m)=>{cx.beginPath();ps.forEach((p,i)=>i?cx.lineTo(p[0],p[1]):cx.moveTo(p[0],p[1]));cx.strokeStyle=c;cx.lineWidth=Math.max(w*px,m||0);cx.stroke();};
  for(const k in PREV){const l=GEO.l[k];const op=kOpen(k);ln(l.ps,'rgba(5,16,18,.75)',op?8:5,0);if(op){ln(l.ps,'rgba(70,190,197,'+lerp(.25,.1,near)+')',11);ln(l.ps,near>.5?'rgba(70,160,166,.75)':'#46BEC5',3.2);}else{cx.setLineDash([1*px,8*px]);ln(l.ps,'rgba(205,222,218,.6)',2.6);cx.setLineDash([]);}}
  VS.forEach(v=>{const r=GEO.v[v.k].r,op=kOpen(v.k);ln(r.ps,'rgba(5,16,18,.85)',lerp(6,13,near),0);if(near>0&&op){cx.setLineDash([1*px,11*px]);ln(r.ps,'rgba(238,246,240,'+.85*near+')',3.6);cx.setLineDash([]);}
   const s=D_.lit[v.k]||0;if(s>0){const c=r.cut(0,s);ln(c,'rgba(70,190,197,.26)',lerp(10,20,near));ln(c,'#55d0d6',lerp(3.6,6.5,near));}});}
 const BX=19000,BY=16000;const edge=()=>{const q=(x0,y0,x1,y1,rx,ry,rw,rh)=>{const g=cx.createLinearGradient(x0,y0,x1,y1);g.addColorStop(0,'rgba(8,21,23,1)');g.addColorStop(.25,'rgba(8,21,23,.86)');g.addColorStop(1,'rgba(8,21,23,0)');cx.fillStyle=g;cx.fillRect(rx,ry,rw,rh);};const f=7500;q(-BX,0,-BX+f,0,-BX-60000,-60000,60000+f,120000);q(BX,0,BX-f,0,BX-f,-60000,60000+f,120000);q(0,-BY,0,-BY+4500,-60000,-BY-60000,120000,64500);q(0,BY,0,BY-4500,-60000,BY-4500,120000,64500);};
 const D_={lit:{}};
 return Object.assign(D_,{id:'A',vill,side,med:'ring',b,zmax:1.7,far:.15,sharp,path:k=>GEO.v[k].r,link:k=>GEO.l[k],fogR:900,size,draw,build(){size();},
  bset(k,i,a){V[k].lit[i]=a;},soon:[[-11300,-5300],[12500,500]],lms:true,nud:{marinca:[-7,4],zagradec:[14,10],krka:[0,-4],ivancna:[0,-6],bic:[6,8]}});})();

/* ---------- karta vasi ---------- */
const TINT={ambrus:['#1b4a45','#0d2a2b'],zagradec:['#17485a','#0b2733'],marinca:['#49461f','#1e2716'],krka:['#123f63','#0a2438'],muljava:['#5a3a22','#26201a'],ivancna:['#2c4453','#12242d'],visnja:['#413a5c','#1b1d33'],bic:['#5a2a3c','#261721'],polica:['#2c5232','#12291d']};
const xfOf=k=>{const g=GEO.v[k];let be=null;for(let d=-90;d<=90;d+=5){const u=d*Math.PI/180,cu=Math.cos(u),su=Math.sin(u),ro=p=>[p[0]*cu-p[1]*su,p[0]*su+p[1]*cu],bb=bbox(g.r.ps.map(ro)),s=Math.min(396/(bb[2]-bb[0]),462/(bb[3]-bb[1]));if(!be||s>be.s*(Math.abs(d)<Math.abs(be.d)?.97:1.03))be={d,s,ro,bb};}
 const{s,ro,bb,d:rot}=be,ox=(bb[0]+bb[2])/2,oy=(bb[1]+bb[3])/2;return{f:p=>{const q=ro(p);return[280+(q[0]-ox)*s,372+(q[1]-oy)*s];},s,mx:g.c[0],my:g.c[1],rot};};
 function face(v){const g=GEO.v[v.k],{f,s,mx,my,rot}=xfOf(v.k),P=path(g.r.ps.map(f),g.r.t.map(f)),R=1300,nr=l=>l.some(p=>Math.abs(p[0]-mx)<R&&Math.abs(p[1]-my)<R),
   ds=(ls,cl)=>ls.filter(nr).map(l=>pd(l.map(f))+(cl?'Z':'')).join(''),clip=`cl${v.k}`;const[t1,t2]=TINT[v.k];
  const corner=`<text x="50" y="76" font-size="${String(v.lab).length>1?36:46}" font-weight="800" fill="#f4dca0" text-anchor="middle" letter-spacing="-1">${v.lab}</text>`;
  const ci=(x,y,r)=>`<g transform="translate(${x} ${y}) rotate(${r}) scale(.6) translate(-32 -32)" fill="none" stroke="#f0c35a" stroke-width="4" stroke-linecap="round" stroke-linejoin="round">${IC[v.ic]}</g>`;
  return `<svg width="560" height="800" viewBox="0 0 560 800" font-family="Poppins,sans-serif"><defs><linearGradient id="g${v.k}" x1="0" y1="0" x2=".5" y2="1"><stop offset="0" stop-color="${t1}"/><stop offset="1" stop-color="${t2}"/></linearGradient><radialGradient id="r${v.k}" cx=".5" cy=".46" r=".62"><stop offset="0" stop-color="#fff" stop-opacity=".1"/><stop offset="1" stop-color="#000" stop-opacity=".25"/></radialGradient><clipPath id="${clip}"><path d="M110 24H450Q464 24 464 38V86Q464 100 478 100H522Q536 100 536 114V636Q536 650 522 650H38Q24 650 24 636V114Q24 100 38 100H82Q96 100 96 86V38Q96 24 110 24Z"/></clipPath></defs>
   <rect width="560" height="800" fill="url(#g${v.k})"/><rect width="560" height="800" fill="url(#r${v.k})"/>
   <g clip-path="url(#${clip})"><rect x="24" y="24" width="512" height="626" fill="#06181b" opacity=".5"/>
    <g fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="${ds(GEO.str)}" stroke="#3f92ad" stroke-width="2.5" opacity=".8"/><path d="${ds(GEO.riv)}" stroke="#2c7f9d" stroke-width="${Math.max(9,34*s)}" opacity=".5"/><path d="${ds(GEO.riv)}" stroke="#62bbd4" stroke-width="3.4"/>
    <path d="${ds(GEO.un)+ds(g.t)}" stroke="#d9c48c" stroke-width="1" opacity=".3"/><path d="${ds(g.s)}" stroke="#e5cd90" stroke-width="1.7" opacity=".5"/><path d="${ds(GEO.ma)+ds(GEO.te)}" stroke="#ecd59a" stroke-width="3.2" opacity=".62"/><path d="${ds(GEO.mw)}" stroke="#ecd59a" stroke-width="7" opacity=".36"/><path d="${ds(GEO.rail)}" stroke="#ecd59a" stroke-width="2.4" stroke-dasharray="8 6" opacity=".6"/></g>
    <path d="${g.b.map(x=>ds(x,1)).join('')}" fill="#d9c48c" opacity=".42"/>
    <g fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="${pd(P.ps)}" stroke="#061517" stroke-width="13" opacity=".8"/><path d="${pd(P.ps)}" stroke="#f3ead0" stroke-width="3" stroke-dasharray=".1 9" opacity=".8"/></g></g>
   <g fill="none" stroke="#f0c35a"><path d="M110 24H450Q464 24 464 38V86Q464 100 478 100H522Q536 100 536 114V636Q536 650 522 650H38Q24 650 24 636V114Q24 100 38 100H82Q96 100 96 86V38Q96 24 110 24Z" stroke-width="2.5"/><rect x="11" y="11" width="538" height="778" rx="25" stroke-width="1.5" opacity=".6"/></g>
   <g transform="translate(506 704) rotate(${rot})"><circle r="19" fill="#0a2024" stroke="#f0c35a" stroke-opacity=".5"/><path d="M0-13 6 8 0 4-6 8z" fill="#f0c35a"/></g>${corner}${ci(510,58,0)}<g class="cn"><text x="280" y="712" font-size="${v.nm.length>12?42:48}" font-weight="700" fill="#fdf3d4" text-anchor="middle">${esc(v.nm)}</text><text x="280" y="753" font-size="22" font-weight="600" font-family="Inter,sans-serif" fill="#dccb9b" text-anchor="middle">${esc(CH[v.k]?CH[v.k].venue:v.ven)}</text></g></svg>`;}
 function back(id){return `<svg width="560" height="800" viewBox="0 0 560 800"><defs><pattern id="lt${id}" width="56" height="56" patternUnits="userSpaceOnUse"><rect width="56" height="56" fill="#0f3339"/><path d="M28 0 56 28 28 56 0 28Z" fill="#15454c" stroke="#8f7a3f" stroke-width="1.3"/><path d="M28 15 41 28 28 41 15 28Z" fill="#0c2a2f" stroke="#bfa055" stroke-width="1"/><circle cx="28" cy="28" r="3" fill="#d7b661"/></pattern></defs><rect width="560" height="800" fill="#0a2529"/><rect x="30" y="30" width="500" height="740" rx="16" fill="url(#lt${id})" stroke="#d7b661" stroke-width="3"/><rect x="11" y="11" width="538" height="778" rx="25" fill="none" stroke="#d7b661" stroke-width="1.5" opacity=".6"/><path d="M280 250 400 400 280 550 160 400Z" fill="#0a2529" stroke="#d7b661" stroke-width="3"/><path d="M280 274 381 400 280 526 179 400Z" fill="none" stroke="#d7b661" stroke-width="1.2"/><path d="M308 348c-7-9-29-9-32 9-5 27-7 63-13 88M253 387h46" fill="none" stroke="#f0c35a" stroke-width="13" stroke-linecap="round"/></svg>`;}
/* ---------- prekrivna plast ---------- */
const ov=$('#ov'),N={},M={},F={},LK={},FB={},SOON=[],LMS=[];let tok=null,tokP=null,tokA=0;
const mk=(c,h)=>{const e=document.createElement('div');e.className=c;e.innerHTML=h;ov.append(e);return e;};
const nsc=()=>clamp(cam.z/.44,mob()?.8:.62,1.15),msc=()=>mob()?.8:clamp(FH()/620,.86,1);
const tf=(e,p,s=1)=>{e.style.transform=`translate3d(${p[0].toFixed(1)}px,${p[1].toFixed(1)}px,0) scale(${s.toFixed(3)})`;};
function buildOv(){ov.innerHTML='';LMS.length=SOON.length=0;[N,M,F,LK,FB].forEach(o=>Object.keys(o).forEach(k=>delete o[k]));
 VS.forEach(v=>v.lm.forEach(l=>LMS.push({e:mk('lm off',`<span>${ic(l.ic)}${esc(l.n)}</span>`),l,k:v.k})));
 LT.forEach(t=>{N[t.n]=mk('nd',`<button class="tb" data-n="${t.n}"></button>`);});
 FR.forEach((f,i)=>{if(f.at<=NL&&byN(f.at))(FB[f.at]??={l:[],e:null}).l.push(i);});
 for(const n in FB){const l=FB[n].l;FB[n].e=mk('frs','<span>'+l.slice(0,3).map(i=>`<i style="background:${FR[i].c}" title="${esc(FR[i].n)}">${esc(FR[i].n[0])}</i>`).join('')+(l.length>3?`<i class="m">+${l.length-3}</i>`:'')+'</span>');}
 VS.forEach(v=>{const r=rng(v.i*97+31);let h='';for(let i=0;i<9;i++){const s=190+r()*210,a=i/8*6.283,d=i?120+r()*85:0;h+=`<i style="left:${(Math.cos(a)*d-s*.65)|0}px;top:${(Math.sin(a)*d*.8-s*.5)|0}px;width:${(s*1.3)|0}px;height:${s|0}px;--t:${(8+r()*7).toFixed(1)}s;--x:${((r()-.5)*60)|0}px;--y:${((r()-.5)*30)|0}px"></i>`;}
  F[v.k]=mk('fog',h);LK[v.k]=mk('lkm',`<span><b>${esc(v.nm)}</b><small>${PREV[v.k]?'Najprej končaj: '+esc(VB[PREV[v.k]].nm):''}</small></span>`);M[v.k]=mk('med',`<button data-c="${CH[v.k]?CH[v.k].n:''}"></button>`);});
 for(let i=0;i<2;i++)SOON.push([mk('fog',F.polica.innerHTML),mk('soon','<span>Kmalu</span>')]);
 tok=mk('',`<em><span><i></i><b>${esc(MEI)}</b></span></em>`);tok.id='tok';}
/* kje stojijo vrstica, plošča in gumbi: izmerjeno, da velja za vsako velikost zaslona */
function measure(){const c=$('#cmap').getBoundingClientRect(),R=e=>{const r=e.getBoundingClientRect();return r.width?[r.left-c.left,r.top-c.top,r.right-c.left,r.bottom-c.top]:null;};
 const d=$('.dock').getBoundingClientRect();document.body.style.setProperty('--db',Math.round(innerHeight-d.top+(mob()?10:14))+'px');
 const tops=$$('.top>*').map(R).filter(Boolean);U=[...tops,R($('.dock')),...$$('#mctl button').map(R),R($('#osm'))].filter(Boolean);
 T0=Math.max(...tops.map(r=>r[3]))+12;B0=d.top-c.top-(mob()?52:14);}
function size(){const c=$('#cmap');W=c.clientWidth;H=c.clientHeight;if(W<50)return false;A.size();measure();return true;}
const hit=(a,b,m=4)=>a[0]<b[2]+m&&a[2]>b[0]-m&&a[1]<b[3]+m&&a[3]>b[1]-m;
const sides={ambrus:'r',zagradec:'r',marinca:'l',krka:'l',muljava:'l',ivancna:'r',visnja:'l',bic:'r',polica:'r'};
let rT=0,slow=0,shT=0;
function pace(){const n=performance.now(),d=n-rT;rT=n;if(d>120)return;slow=clamp(slow+(d>25?1:-.5),0,12);if(slow>5||(slow>2&&shT)){A.sharp(false);clearTimeout(shT);shT=setTimeout(()=>{shT=0;rT=0;A.sharp(true);redraw();},170);}}
function render(){raf=0;if(!W)return;pace();const z=cam.z;far=z<A.far;ov.classList.toggle('far',far);A.draw();
 const s=nsc();LT.forEach(t=>{const p=scr(tPos(t));tf(N[t.n],p,s);const r=(t.boss?33:24)*s;N[t.n].classList.toggle('cov',!far&&U.some(u=>hit([p[0]-r,p[1]-r,p[0]+r,p[1]+r],u,0)));});
 for(const n in FB){const o=FB[n],p=scr(tPos(byN(+n)));tf(o.e,[p[0]+(o.x||0)*s,p[1]+(o.y||0)*s],s);const lk=byN(+n).k,lc=!kOpen(lk)&&scr(A.vill[lk].c),q=[p[0]+(o.x||0)*s,p[1]+(o.y||0)*s];o.e.classList.toggle('cov',!o.ok||N[n].classList.contains('cov')||!!(lc&&Math.abs(q[0]-lc[0])<165&&Math.abs(q[1]-lc[1])<58));}
 /* vasi od daleč: najprej krogci, potem napis na tisto stran, kjer je prostor */
 const ms=msc(),q=22*ms,pos={};
 if(far){VS.forEach(v=>{const p=scr(A.vill[v.k].anc),n=A.nud[v.k];if(n&&!mob()){p[0]+=n[0];p[1]+=n[1];}pos[v.k]=p;});
  for(let it=0;it<14;it++)VS.forEach((a,i)=>VS.slice(i+1).forEach(b=>{const A1=pos[a.k],B1=pos[b.k],d=dist(A1,B1)||1,o=2*q+8-d;if(o>0){const x=(B1[0]-A1[0])/d*o/2,y=(B1[1]-A1[1])/d*o/2;A1[0]-=x;A1[1]-=y;B1[0]+=x;B1[1]+=y;}}));if(far)VS.forEach(v=>{const p=pos[v.k];p[1]=Math.max(p[1],T0+q-4);});
  const rings=VS.map(v=>[v.k,[pos[v.k][0]-q,pos[v.k][1]-q,pos[v.k][0]+q,pos[v.k][1]+q]]),used=[],c=curT();
  [...VS].sort((a,b)=>(c&&c.k===b.k)-(c&&c.k===a.k)||kOpen(b.k)-kOpen(a.k)).forEach(v=>{const e=M[v.k],p=pos[v.k],w=(e.w??=e.querySelector('span').offsetWidth)*ms,h=(e.h??=e.querySelector('span').offsetHeight)*ms;let ok='',my=0;
   const s1=sides[v.k],s2=s1==='l'?'r':'l';for(const[sd,dy]of[[s1,0],[s2,0],[s1,9],[s1,-9],[s1,16],[s1,-16],[s2,9],[s2,-9],[s2,16],[s2,-16],['b',0],['t',0]]){const r=sd==='r'?[p[0]+q,p[1]-h/2,p[0]+q+w+4,p[1]+h/2]:sd==='l'?[p[0]-q-w-4,p[1]-h/2,p[0]-q,p[1]+h/2]:sd==='b'?[p[0]-w/2,p[1]+q,p[0]+w/2,p[1]+q+h+3]:[p[0]-w/2,p[1]-q-h-3,p[0]+w/2,p[1]-q];r[1]+=dy;r[3]+=dy;
    if(r[0]>4&&r[2]<W-4&&!U.some(u=>hit(r,u,2))&&!used.some(u=>hit(r,u,2))&&!rings.some(([k,u])=>k!==v.k&&hit(r,u,1))){ok=sd;my=dy/ms;used.push(r);break;}}
   if(e.dataset.s!==ok)e.dataset.s=ok;const q1=my.toFixed(1)+'px';if(e.my!==q1)e.querySelector('span').style.marginTop=e.my=q1;tf(e,p,ms);});rings.forEach(r=>used.push(r[1]));
  SOON.forEach(([f,l],i)=>{const p=scr(A.soon[i]);p[0]=clamp(p[0],52,W-52);l.w??=l.firstChild.offsetWidth;const r=[p[0]-l.w/2,p[1]-16,p[0]+l.w/2,p[1]+16];for(let k=0;k<30&&[...used,...U].some(u=>hit(r,u,3));k++){p[1]-=6;r[1]-=6;r[3]-=6;}l.classList.toggle('cov',[...used,...U].some(u=>hit(r,u,1)));tf(l,p);});}
 else SOON.forEach(([,l],i)=>{tf(l,scr(A.soon[i]));l.classList.remove('cov');});
 SOON.forEach(([f],i)=>{const p=scr(A.soon[i]);if(far)p[0]=clamp(p[0],60,W-60);tf(f,p,Math.max(z*3*.9,mob()?.16:.24));});
 VS.forEach(v=>{const c=scr(A.vill[v.k].c);tf(F[v.k],far?pos[v.k]:c,Math.max(z*3,mob()?.14:.2));tf(LK[v.k],c);const K=LK[v.k],lw=(K.w||=K.firstChild.offsetWidth)/2,lh=(K.h||=K.firstChild.offsetHeight)/2;K.style.visibility=!far&&U.some(u=>hit([c[0]-lw,c[1]-lh,c[0]+lw,c[1]+lh],u,0))?'hidden':'';});
 if(tokP)tf(tok,scr(tokP),s);LMS.forEach(o=>tf(o.e,scr(o.l.p)));}
let raf=0;const redraw=()=>{if(!raf)raf=requestAnimationFrame(render);};
/* oznaka igralca in soigralci se obrnejo tja, kjer ne pokrijejo nobene mize */
const curT=()=>byN(pre||cur());
const ANG=[0,40,-40,75,-75,110,-110,145,-145,180],pol=(p,a,d)=>[p[0]+Math.sin(a*Math.PI/180)*d,p[1]-Math.cos(a*Math.PI/180)*d];
function aim(p,d,r,skip,occ,angs){const s=nsc(),ns=LT.filter(t=>t.n!==skip).map(t=>[...scr(tPos(t)),(t.boss?34:25)*s]);let best=0,bv=-1e9;
 for(const a of angs){const q=pol(p,a,d),b=[q[0]-r,q[1]-r,q[0]+r,q[1]+r];let m=Math.min(...ns.map(n=>Math.hypot(n[0]-q[0],n[1]-q[1])-n[2]-r));if([...U,...occ].some(u=>hit(b,u,1)))m=Math.min(m,0)-20;if(m>=3)return[a,m];if(m>bv){bv=m;best=a;}}return[best,bv];}
const LO=[[0,0,0],[1,0,0]];for(const d of[18,30,42])for(const[x,y]of[[0,-1],[0,1],[1,0],[-1,0],[.7,-.7],[.7,.7],[-.7,-.7],[-.7,.7]])LO.push([x<0?1:0,x*d,y*d],[x<=0&&x>-1?1:0,x*d,y*d]);
function place(){if(!W)return;const s=nsc(),occ=[],c=curT();
 if(cam.z>=A.far){if(tokP){const d=(61+(c&&c.boss?9:0))*s,p=scr(tokP);tokA=aim(p,d,20*s,c?c.n:0,[],ANG)[0];tok.style.setProperty('--a',tokA+'deg');const q=pol(p,tokA,d);occ.push([q[0]-21*s,q[1]-24*s,q[0]+21*s,q[1]+22*s]);}
  for(const n in FB){const t=byN(+n),o=FB[n],w=(o.w??=o.e.firstChild.offsetWidth)*s,r=Math.max(w/2,12*s),d=(t.boss?34:25)*s+r+3*s,[a,m]=aim(scr(tPos(t)),d,r,t.n,occ,[90,-90,135,-135,45,-45,180,0]);const q=pol([0,0],a,d/s);o.x=q[0];o.y=q[1];o.ok=m>=0;const p=pol(scr(tPos(t)),a,d);if(o.ok)occ.push([p[0]-r,p[1]-12*s,p[0]+r,p[1]+12*s]);}}
 const on=cam.z>=(mob()?.24:.3);if(on)LT.forEach(t=>{const p=scr(tPos(t)),r=(t.boss?36:25)*s;occ.push([p[0]-r,p[1]-r,p[0]+r,p[1]+r]);});
 LMS.forEach(o=>{let ok=false;if(on&&kOpen(o.k)){const p=scr(o.l.p),w=(o.w??=o.e.firstChild.offsetWidth);for(const[l,ox,oy]of LO){const r=l?[p[0]+ox-w+9,p[1]+oy-13,p[0]+ox+13,p[1]+oy+13]:[p[0]+ox-13,p[1]+oy-13,p[0]+ox+w-5,p[1]+oy+13];if(r[0]>8&&r[2]<W-8&&!U.some(u=>hit(r,u))&&!occ.some(q=>hit(r,q))){o.e.classList.toggle('l',!!l);o.e.firstChild.style.margin=`${oy}px 0 0 ${ox}px`;occ.push(r);ok=true;break;}}}o.e.classList.toggle('off',!ok);});redraw();}
let stT;const settle=(t=140)=>{clearTimeout(stT);stT=setTimeout(place,t);};
/* ---------- kamera ---------- */
const zAll=()=>Math.min((W-(mob()?24:60))/(A.b[2]-A.b[0]),(FH()-16)/(A.b[3]-A.b[1]));
function clampCam(){cam.z=clamp(cam.z,zAll(),A.zmax);const b=A.b,hx=W/2/cam.z*.55,hy=FH()/2/cam.z*.55,cx=(b[0]+b[2])/2,cy=(b[1]+b[3])/2;const r=(v,a,c,h,m)=>a+h>c-h?m+clamp(v-m,-h*.4,h*.4)*(cam.z>zAll()*1.03?1:0):clamp(v,a+h,c-h);cam.x=r(cam.x,b[0],b[2],hx,cx);cam.y=r(cam.y,b[1],b[3],hy,cy);}
/* povečava, pri kateri se mize v vasi ne dotikajo; če vas potem ne gre cela na zaslon, gledamo mizo, ki je na vrsti */
function viewOf(k,n){const f=A.vill[k].fit,w=f[2]-f[0],h=f[3]-f[1],pad=mob()?12:130,ts=LT.filter(t=>t.k===k);let z=clamp(Math.min((W-2*pad)/w,FH()/h),A.far*1.02,A.zmax*.8);
 const ok=z=>{const s=clamp(z/.44,mob()?.8:.62,1.15);return ts.every((a,i)=>ts.slice(i+1).every(b=>dist(tPos(a),tPos(b))*z>=((a.boss?33:24)+(b.boss?33:24))*s+2));};while(!ok(z)&&z<A.zmax*.95)z*=1.03;
 let x=(f[0]+f[2])/2,y=(f[1]+f[3])/2;const c=curT(),t=byN(n)||(c&&c.k===k?c:ts.find(t=>!stars[t.n])||null),hx=(W/2-pad)/z,hy=FH()/2/z;
 if(t){const p=tPos(t);if(w/2>hx+1)x=clamp(p[0],f[0]+hx,f[2]-hx);if(h/2>hy+1)y=clamp(p[1],f[1]+hy,f[3]-hy);}return[x,y,z];}
let fl=0;function fly(x,y,z,ms=900){const a={...cam},id=++fl;cam={x,y,z};clampCam();const b={...cam};if(RM||!ms){redraw();place();return Promise.resolve();}cam=a;const hop=clamp(Math.hypot((b.x-a.x)*Math.min(a.z,b.z),(b.y-a.y)*Math.min(a.z,b.z))/W*.5-.1,0,1.1);ms*=1+hop*.5;LMS.forEach(o=>o.e.classList.add('off'));
 return new Promise(res=>{const t0=performance.now();const st=now=>{if(id!==fl)return res();const t=clamp((now-t0)/ms,0,1),e=t<.5?4*t*t*t:1-Math.pow(-2*t+2,3)/2;cam.z=Math.exp(lerp(Math.log(a.z),Math.log(b.z),e)-hop*Math.sin(Math.PI*e));const pe=Math.abs(b.z/a.z-1)>.05?(1/a.z-1/Math.exp(lerp(Math.log(a.z),Math.log(b.z),e)))/(1/a.z-1/b.z):e;cam.x=lerp(a.x,b.x,pe);cam.y=lerp(a.y,b.y,pe);if(t===1)cam=b;redraw();t<1?requestAnimationFrame(st):(settle(30),res());};requestAnimationFrame(st);});}
function pick(c){if(c!==chSel){chSel=c;route();dock();measure();}$('#prev').disabled=chSel<=1;$('#nextc').disabled=chSel>=NC;}
function go(c,ms,n){pick(c);const k=keyOf(c);return k?fly(...viewOf(k,n),ms):Promise.resolve();}
const focus=(n,ms)=>{const l=DATA.lv[n-1];return l?go(l.ch,ms,n):Promise.resolve();};
const goAll=ms=>{const b=A.b;return fly((b[0]+b[2])/2,(b[1]+b[3])/2,0,ms);};
function goMany(ks,ms){const f=ks.map(k=>A.vill[k].fit),b=[Math.min(...f.map(a=>a[0])),Math.min(...f.map(a=>a[1])),Math.max(...f.map(a=>a[2])),Math.max(...f.map(a=>a[3]))];return fly((b[0]+b[2])/2,(b[1]+b[3])/2,Math.min((W-(mob()?40:440))/(b[2]-b[0]),(FH()-60)/(b[3]-b[1])),ms);}
function zoomAt(f,px,py){fl++;const z0=cam.z;cam.z=clamp(z0*f,zAll(),A.zmax);const k=1/z0-1/cam.z;cam.x+=(px-W/2)*k;cam.y+=(py-CY())*k;clampCam();LMS.forEach(o=>o.e.classList.add('off'));tip.classList.remove('on');redraw();settle();}
function near(){if(cam.z<A.far)return;let b=0,d=1e18;VS.forEach(v=>{if(!CH[v.k])return;const q=dist(A.vill[v.k].c,[cam.x,cam.y]);if(q<d){d=q;b=CH[v.k].n;}});if(b)pick(b);}
/* ---------- izris stanja ---------- */
const sv=p=>`<svg viewBox="0 0 24 24" class="${p?'':'o'}"><path d="${STAR}"/></svg>`;
const cnt=k=>LT.filter(t=>t.k===k&&stars[t.n]&&t.n!==pre).length;
function ring(v,o,c){const d=c>=10,L=2*Math.PI*19;return `<svg class="rg" viewBox="0 0 44 44" aria-hidden="true"><circle cx="22" cy="22" r="21" fill="#081a1d"/><circle cx="22" cy="22" r="19" fill="${d?'#2f9aa3':o?'#16343a':'#142a2e'}" stroke="#48676b" stroke-width="3"/>${c?`<circle cx="22" cy="22" r="19" fill="none" stroke="${d?'#a8f0f3':'#f0c35a'}" stroke-width="3.5" stroke-dasharray="${L*c/10} ${L}" transform="rotate(-90 22 22)"/>`:''}${o?`<g transform="translate(22 22) scale(.36) translate(-32 -32)" fill="none" stroke="${d?'#04282c':'#fff'}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round">${IC[v.ic]}</g>`:'<path d="M17 21v-3a5 5 0 0 1 10 0v3M15 21h14v9H15z" fill="none" stroke="#a9c0c0" stroke-width="2" stroke-linejoin="round"/>'}</svg>`;}
function paint(inst){const c=pre?null:curT();
 LT.forEach(t=>{const b=N[t.n].firstChild,w=stars[t.n]||0,o=lvOpen(t.n);N[t.n].classList.toggle('hid',!kOpen(t.k));b.className='tb'+(t.boss?' boss':'')+(w?' done':'')+(c===t?' cur':'')+(!w&&!o?' lk':'');
  b.innerHTML=(t.boss?`<svg class="cr" viewBox="0 0 24 16"><path d="${CROWN}"/></svg>`:'')+t.n+(w?`<span class="st">${sv(1)+sv(w>1)+sv(w>2)}</span>`:'');b.setAttribute('aria-label',`Miza ${t.n}, ${t.t}${w?', zvezdice: '+w:!o?', zaklenjena':''}`);});
 VS.forEach(v=>{const o=kOpen(v.k),n=cnt(v.k),m=M[v.k],ct=curT();F[v.k].classList.toggle('gone',o);LK[v.k].classList.toggle('hid',o);m.className=`med${o?'':' lock'}${ct&&ct.k===v.k?' cur':''}`;m.w=m.h=m.my=undefined;
  m.firstChild.innerHTML=ring(v,o,n)+`<span><b>${esc(v.nm)}</b><small>${o?n+' od 10 miz':'Zaklenjeno'}</small></span>`;m.firstChild.setAttribute('aria-label',v.nm+(o?`, ${n} od 10 miz`:', zaklenjeno'));setLit(v.k,inst);});
 if(c&&(inst||!tokP))tokP=tPos(c);tok.classList.toggle('hid',!curT());tok.classList.toggle('bs',!!(curT()&&curT().boss));
 $('#starTot').textContent=Object.values(stars).reduce((a,b)=>a+b,0);$('#starMax').textContent=NL*3;redraw();}
function setLit(k,inst){const m=cnt(k),P=GEO.v[k].r,to=m?P.s[Math.min(m,9)]:0,from=A.lit[k]||0,all=()=>{for(let i=0;i<10;i++)A.bset(k,i,i<m?1:0);};if(inst||RM||from>=to){A.lit[k]=to;all();return;}
 const t0=performance.now(),g=gen;const st=now=>{if(g!==gen){return;}const t=clamp((now-t0)/950,0,1);A.lit[k]=lerp(from,to,t*t*(3-2*t));A.bset(k,m-1,t);redraw();if(t<1)requestAnimationFrame(st);};requestAnimationFrame(st);}
/* ---------- po zmagi ---------- */
let gen=0;const wait=ms=>new Promise(r=>setTimeout(r,RM?0:ms));
const pop=n=>{const e=N[n]&&N[n].firstChild;if(!e)return;e.classList.remove('pop');void e.offsetWidth;e.classList.add('pop');};
function tokGo(P,a,b,ms){if(RM){tokP=P.at(b);redraw();return Promise.resolve();}const g=gen;return new Promise(r=>{const t0=performance.now();const st=n=>{if(g!==gen)return r();const t=clamp((n-t0)/ms,0,1);tokP=P.at(lerp(a,b,t*t*(3-2*t)));redraw();t<1?requestAnimationFrame(st):r();};requestAnimationFrame(st);});}
async function advance(n){const g=gen,l=DATA.lv[n-1],t=byN(n),op=l.boss?opens(l.ch):[];if(!t)return;
 const r=N[n].firstChild.getBoundingClientRect();sparks(r.left+r.width/2,r.top+r.height/2,18,['#46BEC5','#f0c35a','#fff']);
 const P=GEO.v[t.k].r;pre=0;
 if(!l.boss){paint();await tokGo(P,P.s[t.j],P.s[t.j+1],950);if(g!==gen)return;const q=scr(tPos(byN(n+1)));if(mob()||q[0]<60||q[0]>W-60||q[1]<T0+30||q[1]>B0-30)await focus(n+1);if(g!==gen)return;pop(n+1);place();return;}
 if(!op.length){tokP=null;paint(true);focus(Math.min(NL,cur()));return;}
 tokP=tPos(t);paint();await wait(900);if(g!==gen)return;
 const c=await cards(op);if(g!==gen)return;
 if(op.length>1&&c)PREF=c;lift=[];tokP=null;paint(true);
 if(!c&&op.length>1){toast(openMsg(op));route();dock();measure();await goMany([t.k,...op.map(keyOf)],1300);return;}
 const k=c||op[0];route();dock();await go(k,1300);if(g===gen)pop(DATA.ch[k-1].from);}
/* ---------- karta nove vasi: pride s hrbtno stranjo, se obrne in pristane na zemljevidu ---------- */
let vcEnd=null;
function cards(op){const box=$('#vcs'),two=op.length>1;box.className='vcs'+(two?' two':'');
 box.innerHTML=`<div class="vhd"><small>${two?'Odprli sta se dve vasi':'Nova vas je odprta'}</small><b>${two?'Kam greš naprej?':esc(DATA.ch[op[0]-1].place)}</b></div><div class="vrow">${op.map((c,i)=>{const v={...VB[keyOf(c)],lab:lab(c)};return `<button class="vcard dn" data-c="${c}" style="--i:${i}" aria-label="${esc(v.nm)}"><span class="in"><span class="f">${face(v)}</span><span class="f bk">${back('v'+c)}</span></span></button>`;}).join('')}</div><div class="vft">${two?'<span>Klikni karto. Druga pot te počaka.</span>':`<button class="vgo" data-c="${op[0]}">Pojdi naprej</button>`}</div>`;
 void box.offsetWidth;box.classList.add('on');const cs=$$('.vcard',box);cs.forEach((e,i)=>setTimeout(()=>e.classList.remove('dn'),RM?0:750+i*220));
 return new Promise(res=>{let done=false;vcEnd=c=>{if(done)return;done=true;vcEnd=null;box.classList.add('out');const e=cs.find(e=>+e.dataset.c===c);
   if(e&&!RM){const r=e.getBoundingClientRect(),m=$('#cmap').getBoundingClientRect();e.animate([{transform:'none',opacity:1},{transform:`translate(${m.left+W/2-(r.left+r.width/2)}px,${m.top+CY()-(r.top+r.height/2)}px) scale(.12)`,opacity:0}],{duration:900,easing:'cubic-bezier(.5,0,.3,1)',fill:'forwards'});}
   res(c);setTimeout(()=>{if(!vcEnd){box.className='vcs';box.innerHTML='';}},RM?0:950);};
  box.onclick=ev=>{const b=ev.target.closest('[data-c]');if(b&&vcEnd)vcEnd(+b.dataset.c);};setTimeout(()=>{const b=$(two?'.vcard':'.vgo',box);if(b&&matchMedia('(hover:hover)').matches)b.focus({preventScroll:true});},RM?0:1500);});}
const closeCards=()=>{if(vcEnd)vcEnd(0);};
/* ---------- miška in prsti ---------- */
const cm=$('#cmap'),mp=new Map();let mv=0,dn=null,pin=0;const loc=e=>{const r=cm.getBoundingClientRect();return[e.clientX-r.left,e.clientY-r.top];};
cm.addEventListener('pointerdown',e=>{if(e.button>0)return;mp.set(e.pointerId,loc(e));if(mp.size===1){dn=loc(e);mv=0;}if(mp.size===2){const[a,b]=[...mp.values()];pin=dist(a,b)||1;mv=99;}});
cm.addEventListener('pointermove',e=>{const p=mp.get(e.pointerId);if(!p)return;const q=loc(e);mp.set(e.pointerId,q);if(mp.size===2){const[a,b]=[...mp.values()],d=dist(a,b)||1;zoomAt(d/pin,(a[0]+b[0])/2,(a[1]+b[1])/2);pin=d;return;}
 mv=Math.max(mv,dist(q,dn));if(mv>6){fl++;if(!cm.hasPointerCapture(e.pointerId))try{cm.setPointerCapture(e.pointerId);}catch(_){}cm.classList.add('drag');tip.classList.remove('on');cam.x-=(q[0]-p[0])/cam.z;cam.y-=(q[1]-p[1])/cam.z;clampCam();redraw();}});
const up=e=>{if(!mp.delete(e.pointerId))return;if(!mp.size){cm.classList.remove('drag');if(mv>6){near();settle(40);}}};cm.addEventListener('pointerup',up);cm.addEventListener('pointercancel',up);
let whT;cm.addEventListener('wheel',e=>{e.preventDefault();const d=e.deltaMode===1?e.deltaY*33:e.deltaY,p=loc(e);zoomAt(Math.exp(-clamp(d,-120,120)*(e.ctrlKey?.012:.0045)),p[0],p[1]);clearTimeout(whT);whT=setTimeout(near,200);},{passive:false});
cm.addEventListener('click',e=>{if(mv>6)return;const m=e.target.closest('.med button');if(m){if(m.dataset.c)go(+m.dataset.c);return;}const b=e.target.closest('.tb');if(!b)return;if(b.classList.contains('lk'))return toast('Najprej odigraj mizo '+lvPrev(+b.dataset.n)+'.');openSheet(+b.dataset.n);});
$('#mzi').onclick=()=>zoomAt(1.35,W/2,CY());$('#mzo').onclick=()=>zoomAt(1/1.35,W/2,CY());$('#mall').onclick=()=>goAll();$('#mme').onclick=()=>focus(Math.min(NL,cur()));
function resize(){const c=$('#cmap');if(!DATA||c.clientWidth<50||(c.clientWidth===W&&c.clientHeight===H))return;const f=far;size();LMS.forEach(o=>o.w=undefined);f?goAll(0):go(chSel,0);}
if(document.fonts&&document.fonts.ready)document.fonts.ready.then(()=>{LMS.forEach(o=>o.w=undefined);for(const n in FB)FB[n].w=undefined;VS.forEach(v=>{if(M[v.k])M[v.k].w=M[v.k].h=undefined;});if(DATA&&W){measure();place();}});
/* novi podatki iz igre; jw = pravkar zmagana miza */
function start(jw){gen++;fl++;if(vcEnd)vcEnd(0);CH={};DATA.ch.forEach(c=>{const k=keyOf(c.n);if(k)CH[k]=c;});
 LT=DATA.lv.filter(l=>keyOf(l.ch)).map(l=>({n:l.n,k:keyOf(l.ch),j:l.n-DATA.ch[l.ch-1].from,boss:!!l.boss,t:l.t}));
 const l=jw&&DATA.lv[jw-1];pre=jw||0;lift=l&&l.boss?opens(l.ch):[];tokP=null;A.lit={};ov.classList.add('inst');buildOv();size();const n=Math.min(NL,jw||cur());chSel=DATA.lv[n-1].ch;route();dock();measure();if(pre)tokP=tPos(byN(pre));paint(true);go(chSel,0,n);if(W){render();place();}void ov.offsetWidth;ov.classList.remove('inst');
 if(jw){const g=gen;setTimeout(()=>{if(g===gen)advance(jw);},700);}}
return{start,go,focus,resize,closeCards,moving:()=>mv>6&&mp.size>0,_:{A,LT:()=>LT,cam:()=>cam,render,place,goAll,cards,U:()=>U,GEO,VS,tPos,scr,nsc,far:()=>far}};
})();
parent.postMessage({t:'ready'},'*');
