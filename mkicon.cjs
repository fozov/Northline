const zlib=require('zlib'),fs=require('fs');const S=1024;const px=Buffer.alloc(S*(S*4+1));
for(let y=0;y<S;y++){px[y*(S*4+1)]=0;for(let x=0;x<S;x++){const o=y*(S*4+1)+1+x*4;
// rounded square background
const r=220,cx=Math.max(Math.abs(x-S/2)-(S/2-r-40),0),cy=Math.max(Math.abs(y-S/2)-(S/2-r-40),0);const inBg=Math.hypot(cx,cy)<=r;
// pill
const pw=330,ph=120,px0=Math.max(Math.abs(x-S/2)-(pw-ph/2),0),py0=Math.abs(y-S/2+20);const inPill=Math.hypot(px0,py0)<=ph/2;
let c=[0,0,0,0];if(inBg){const t=y/S;c=[Math.round(142-60*t),Math.round(162-70*t),255,255];}
if(inPill)c=[8,8,10,255];
// eyes
for(const ex of [-70,70]){if(Math.hypot((x-S/2-ex)/1,(y-S/2+20)/1.6)<=18)c=[255,255,255,255];}
px.set(c,o);}}
const crc=(b)=>{let c,t=[];for(let n=0;n<256;n++){c=n;for(let k=0;k<8;k++)c=c&1?0xedb88320^(c>>>1):c>>>1;t[n]=c>>>0;}let r=-1;for(const x of b)r=t[(r^x)&255]^(r>>>8);return (r^-1)>>>0;};
const ch=(t,d)=>{const l=Buffer.alloc(4);l.writeUInt32BE(d.length);const td=Buffer.concat([Buffer.from(t),d]);const c=Buffer.alloc(4);c.writeUInt32BE(crc(td));return Buffer.concat([l,td,c]);};
const ih=Buffer.alloc(13);ih.writeUInt32BE(S,0);ih.writeUInt32BE(S,4);ih[8]=8;ih[9]=6;
fs.writeFileSync('app-icon.png',Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),ch('IHDR',ih),ch('IDAT',zlib.deflateSync(px)),ch('IEND',Buffer.alloc(0))]));
