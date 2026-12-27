import { scenes } from "../FestivalArt";
import { useLayoutEffect, useRef } from "react";
import type { GarlandMode, GarlandStyle } from "./Festive";

type Props = {
  width:number; height?:number; radius?:number;
  trackRef?: React.RefObject<HTMLElement|null>;
  mode:GarlandMode; styleMode?:GarlandStyle; beat?:number;
  position?:"bottom"|"top"; theme?:string;
  spacing?:number; speed?:number; color?:string; notch?:boolean; motion?:boolean;
};
const colors:Record<string,string[]> = {
  newyear:["#ff6657","#ffb441","#43e1ae","#60caff","#ba8dff"],
  maslenitsa:["#fbb03f","#ff684d","#ffe8a2"],
  feb23:["#9dc95d","#ffbf58","#fff3aa"], mar8:["#ff8ab8","#efd3ff","#ffcb89"],
  warm:["#ffae46","#ffe9a7","#ffe3ca"]
};

// Cache arc samples when geometry changes. Canvas only repaints light intensities at 24 fps.
export function Garland(props:Props){
  const element=useRef<HTMLCanvasElement>(null);
  const state=useRef(props);
  state.current=props;
  const {trackRef,width,height=32,mode,styleMode,radius=18,spacing=18,notch,position,motion=true,color,speed}=props;
  useLayoutEffect(()=>{
    const canvas=element.current;
    const ctx=canvas?.getContext("2d");
    if(!canvas||!ctx||mode==="off")return;
    const top=position==="top", wrap=!top && styleMode==="wrap";
    let w=width,h=height,points:number[][]=[],wire=new Path2D(),frame=0,last=0;
    function paint(now:number){
      const p=state.current;
      const t=motion?now*.001*(p.speed??100)/100:0;
      const scene=scenes[p.theme||""];
      const shades=colors[p.mode==="warm"?"warm":p.theme||"newyear"]||(scene?[scene[3],scene[4],"#fff2c6"]:colors.newyear);
      const c=ctx!;
      c.clearRect(-10,-10,w+20,h+20);
      c.strokeStyle="rgba(33,47,63,.76)"; c.lineWidth=1.15; c.stroke(wire);
      for(let i=0;i<points.length;i++){
        const [x,y,angle]=points[i],phase=t*2.7+i*.87;
        const v=!motion ? .88 : p.mode==="music" ? .38+.62*Math.min(1,p.beat||0):
          p.mode==="blink" ? .65+.32*Math.cos(t*3+i%2*Math.PI):
          p.mode==="chase" ? .28+.72*Math.pow((1+Math.cos(i*.75-t*5))/2,4):
          p.mode==="twinkle" ? .66+.33*Math.sin(t*(2+Math.cos(i*13))+i*3.1):
          p.mode==="warm" ? .89+.1*Math.sin(phase):.68+.31*Math.sin(phase);
        c.save();c.translate(x,y);c.rotate(angle);
        const hue=p.color||shades[i%shades.length];
        c.fillStyle="#3b4554"; c.fillRect(-1.3,-1.2,2.6,3);
        c.translate(0,3.8);
        c.globalAlpha=.16*v;c.fillStyle=hue;
        c.beginPath();c.arc(0,0,6.6,0,Math.PI*2);c.fill();
        c.globalAlpha=.26*v;c.beginPath();c.arc(0,0,4.2,0,Math.PI*2);c.fill();
        c.globalAlpha=.45+.55*v;
        c.beginPath();c.ellipse(0,0,2.15,2.8,0,0,Math.PI*2);c.fill();
        c.fillStyle="#fff";c.globalAlpha=.94*v;c.beginPath();c.arc(-.6,-.6,.92,0,Math.PI*2);c.fill();
        c.restore();
      }
    }
    function layout(width:number,height:number){
      w=Math.max(1,width);h=wrap?Math.max(1,height):12;
      const d=Math.min(2,window.devicePixelRatio||1);
      canvas!.width=Math.ceil((w+20)*d);canvas!.height=Math.ceil((h+20)*d);
      canvas!.style.width=(w+20)+"px";canvas!.style.height=(h+20)+"px";
      ctx!.setTransform(d,0,0,d,d*10,d*10);
      wire=new Path2D();points=[];
      if(wrap){
        const r=Math.min(w/2,h/2,radius);
        const path=document.createElementNS("http://www.w3.org/2000/svg","path");
        const outline=notch?
          `M0 1 H${w} V${h-r} Q${w} ${h} ${w-r} ${h} H${r} Q0 ${h} 0 ${h-r}Z`:
          `M${r} 0H${w-r}A${r} ${r} 0 0 1 ${w} ${r}V${h-r}A${r} ${r} 0 0 1 ${w-r} ${h}H${r}A${r} ${r} 0 0 1 0 ${h-r}V${r}A${r} ${r} 0 0 1 ${r} 0Z`;
        path.setAttribute("d",outline);
        wire=new Path2D(outline);
        const total=path.getTotalLength(),count=Math.max(5,Math.round(total/spacing));
        for(let i=0;i<count;i++){
          const distance=total*(i+.5)/count;
          const a=path.getPointAtLength(distance),b=path.getPointAtLength(distance+.4);
          if(notch && a.y<3)continue;
          points.push([a.x,a.y,Math.atan2(b.y-a.y,b.x-a.x)+Math.PI]);
        }
      }else{
        const pad=top?4:Math.min(radius*.9,w/5),span=w-2*pad;
        const count=Math.max(3,Math.round(span/spacing)),y=top?1:10;
        const scallops=Math.max(1,Math.round(span/105));
        const at=(u:number)=>y+(top?4:2.5)*Math.sin(Math.PI*scallops*u)**2;
        for(let j=0;j<=count*4;j++){
          const u=j/(count*4);
          wire.lineTo(pad+span*u,at(u));
          if(j%4===2)points.push([pad+span*u,at(u),Math.sin(u*scallops*Math.PI*2)*.14]);
        }
      }
      paint(performance.now());
    }
    const el=trackRef?.current;
    layout(el?.offsetWidth||width,el?.offsetHeight||height);
    const observer=new ResizeObserver(([entry])=>layout(entry.contentRect.width,entry.contentRect.height));
    if(el)observer.observe(el);
    const loop=(time:number)=>{
      if(time-last>=1000/24){last=time;paint(time)}
      frame=requestAnimationFrame(loop);
    };
    if(motion)frame=requestAnimationFrame(loop);
    return ()=>{observer.disconnect();cancelAnimationFrame(frame)};
  },[trackRef,width,height,mode,styleMode,radius,spacing,notch,position,motion,color,speed,props.theme]);
  return <canvas aria-hidden="true" ref={element} style={{pointerEvents:"none",position:"absolute",left:-10,zIndex:35,
    ...(position==="top"||styleMode==="wrap"?{top:-10}:{bottom:-10})}}/>;
}
