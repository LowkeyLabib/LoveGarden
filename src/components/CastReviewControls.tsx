import {useState} from 'react';
import {castNames,castReviews,reviewClips,reviewFacings,type CastReview,type ReviewFacing} from '../garden/castReview';
import {castReviewStart} from '../migration/preview';
import type {ViewBridge} from '../migration/PhaserGarden';

const facingNames:Record<ReviewFacing,string>={se:'Southeast',sw:'Southwest',nw:'Northwest',ne:'Northeast'};

export function CastReviewControls({actor,bridge}:{actor:CastReview;bridge:ViewBridge}){
 const clips=reviewClips[actor];
 const [clipId,setClipId]=useState(castReviewStart?.id??clips[0].id);
 const [facing,setFacing]=useState<ReviewFacing>(castReviewStart?.facing??'se');
 const [playing,setPlaying]=useState(true);
 const clip=clips.find(item=>item.id===clipId)??clips[0];
 return <section className="cast-review-tools" aria-label="Character preview">
  <nav aria-label="Choose a character preview">
   {castReviews.map(name=><a key={name} aria-current={actor===name?'page':undefined} href={`/?readonly=1&light=day&castReview=${name}`}>{castNames[name]}</a>)}
  </nav>
  <div className="cast-review-playback">
   <label>Activity<select value={clipId} onChange={event=>{
    const id=event.currentTarget.value;
    setClipId(id);
    bridge.scene?.selectCastClip(id,facing);
   }}>
    {clips.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
   </select></label>
   {clip.directions&&<label>Facing<select value={facing} onChange={event=>{
    const next=event.currentTarget.value as ReviewFacing;
    setFacing(next);
    bridge.scene?.selectCastClip(clipId,next);
   }}>
    {reviewFacings.map(dir=><option value={dir} key={dir}>{facingNames[dir]}</option>)}
   </select></label>}
   <button onClick={()=>{setPlaying(!playing);bridge.scene?.playCastClip(!playing);}}>{playing?'Pause':'Play'}</button>
   <button onClick={()=>bridge.scene?.replayCastClip()}>Replay</button>
  </div>
 </section>;
}
