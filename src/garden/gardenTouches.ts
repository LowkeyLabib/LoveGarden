import type {CharacterPose,Person} from './characters.ts';

type Position={x:number;y:number};
type BenchPartner=Position&{person:Person;seated:boolean;approaching:boolean;seat:Position};

// The first partner leaves the center as the other reaches their end of the bench.
export function benchScoot(first:BenchPartner,second:BenchPartner){
 if(!first.seated||second.seated)return 0;
 const distance=Math.hypot(second.x-second.seat.x,second.y-second.seat.y);
 const room=second.approaching?Math.max(0,Math.min(1,(distance-3)/15)):1;
 return (first.person==='labib'?1:-1)*5*room;
}

export class PassingWave {
 private apartSince:number|null=null;
 private ready=false;
 private next=0;
 private encounters=0;
 private wave?:{person:Person;at:number};
 private readonly chance:(now:number)=>number;
 constructor(chance:(now:number)=>number){this.chance=chance;}

 reset(){this.apartSince=null;this.ready=false;this.wave=undefined;}

 step(now:number,pair:CharacterPose[],available:boolean){
  if(!available){this.reset();return;}
  const [first,second]=pair;
  const gap=Math.hypot(first.x-second.x,first.y-second.y);
  if(gap>75){
   this.apartSince??=now;
   if(now-this.apartSince>=6000)this.ready=true;
  }else this.apartSince=null;
  if(this.ready&&gap<39&&pair.some(p=>p.pose==='walk')){
   this.ready=false;
   if(now>=this.next){
    this.encounters++;
    if(this.chance(now)<.55){
     const walking=pair.filter(p=>p.pose==='walk');
     this.wave={person:walking[this.encounters%walking.length].person,at:now};
     this.next=now+90_000;
    }
   }
  }
  const wave=this.wave;
  if(!wave)return;
  const elapsed=now-wave.at;
  if(elapsed>=860){this.wave=undefined;return;}
  const actor=first.person===wave.person?first:second;
  const partner=actor===first?second:first;
  actor.touch={pose:'passing-wave',frame:[0,1,2,1,3][Math.floor(elapsed/172)]};
  actor.direction=`${partner.y<actor.y?'n':'s'}${partner.x<actor.x?'w':'e'}`;
 }
}

export class DedicationMoves {
 private started:number|null=null;
 private tiltAt:number|null=null;
 private tilted=false;

 reset(){this.started=null;this.tiltAt=null;this.tilted=false;}

 step(now:number,playing:boolean,pair:CharacterPose[]){
  if(!playing){this.started=null;this.tiltAt=null;return;}
  this.started??=now;
  const elapsed=now-this.started;
  const [labib,mehezad]=pair;
  const beat=(elapsed+120)%620;
  if(labib.pose==='sit'&&elapsed>=480&&beat<360){
   labib.touch={pose:'shoe-tap',frame:[0,1,2,1,3,0][Math.floor(beat/60)]};
  }
  if(!this.tilted&&mehezad.pose==='sit'&&elapsed>=1150){
   this.tiltAt=now;
   this.tilted=true;
  }
  if(this.tiltAt!==null&&mehezad.pose==='sit'){
   const glance=now-this.tiltAt;
   if(glance<1440)mehezad.touch={pose:'speaker-tilt',frame:glance<160?0:glance<340?1:glance<1240?2:3};
  }
 }
}

type Pixel=[x:number,y:number,width:number,height:number,color:number];
export const rainUmbrella:Pixel[]=[
 [9,-33,1,20,0xa99583],[-5,-33,29,3,0x564863],[-2,-36,23,4,0x564863],[2,-39,15,4,0x564863],
 [5,-40,8,2,0x9c83aa],[1,-36,7,3,0x9c83aa],
 [15,-36,1,1,0xe99eb8],[17,-36,1,1,0xf4b6cb],[15,-35,3,1,0xf4b6cb],[16,-34,1,1,0xe99eb8],
];
