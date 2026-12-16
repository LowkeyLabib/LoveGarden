import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {CharacterTimeline} from '../src/garden/characterTimeline.ts';
import {
 idleSwing,rideSwing,swingAmplitude,swingAngle,swingAngles,swingFrame,swingRiseMs,swingTogether,swingTogetherMs,
} from '../src/garden/swing.ts';

const epoch=Date.parse('2026-01-01T00:00:00Z');
const swing={inventory_id:'swing',catalog_id:'garden-swing',slot:10};
const garden=extra=>({seeds:[],gifts:[],decorations:[swing],catalog:[],inventory:[],transactions:[],fashion:{variants:[],equipped:[]},
 balance:0,role:'GUEST',epoch,serverTime:epoch,angryMode:false,rainbowMode:false,noDataMode:false,...extra});

test('the swing art has one baked seat angle per frame, hanging straight in the middle',async()=>{
 assert.equal(swingFrame(0),(swingAngles.count-1)/2);
 assert.equal(swingFrame(-99),0);
 assert.equal(swingFrame(99),swingAngles.count-1);
 assert.equal(swingFrame(swingAngles.first+swingAngles.step*3),3);
 const sheet=JSON.parse(await readFile(new URL('../public/art/garden/cast/contact.json',import.meta.url),'utf8'))['live-swing'];
 assert.equal(sheet.anims.ride.length,swingAngles.count);
 assert.ok(sheet.anims.settle.length>1);
 // Every rider sheet has the swing, so their clothes stay on while they ride it.
 const outfits=JSON.parse(await readFile(new URL('../public/art/garden/outfits/outfits.json',import.meta.url),'utf8'));
 assert.ok(outfits.props.includes('contact-live-swing'));
 for(const [id,outfit] of Object.entries(outfits.outfits))assert.ok(outfit.sheets.includes('contact-live-swing'),id);
});

test('the seat rocks gently alone, swings up for a ride, and slows back down without a jolt',()=>{
 const ride={from:epoch+1000,until:epoch+30_000};
 assert.equal(swingAmplitude(epoch),idleSwing);
 assert.equal(swingAmplitude(epoch+500,ride),0);
 assert.equal(swingAmplitude(ride.from+swingRiseMs,ride),rideSwing);
 assert.ok(Math.abs(swingAngle(epoch+10_000,ride))<=rideSwing);
 assert.equal(swingAngle(epoch+10_000,ride,true),0);
 let previous=swingAmplitude(ride.from,ride),largest=0;
 for(let t=ride.from;t<ride.until+30_000;t+=20){
  const now=swingAmplitude(t,ride);
  largest=Math.max(largest,Math.abs(now-previous));
  previous=now;
 }
 assert.ok(largest<.2,`amplitude jumped by ${largest.toFixed(2)}°`);
 assert.ok(Math.abs(swingAmplitude(ride.until+30_000,ride)-idleSwing)<.01);
});

test('Swing together lasts its while, only on a placed garden swing',()=>{
 const at=epoch+60_000,state=garden({swingTogether:{decoration:'swing',at}});
 assert.equal(swingTogether(state,at-1),undefined);
 assert.equal(swingTogether(state,at)?.swing,swing);
 assert.equal(swingTogether(state,at+swingTogetherMs),undefined);
 assert.equal(swingTogether({...state,decorations:[]},at+1),undefined);
 assert.equal(swingTogether({...state,decorations:[{...swing,catalog_id:'bench'}]},at+1),undefined);
});

test('Swing together sends both of them to the swing, side by side, then back to their day',()=>{
 // An ordinary moment of their routine, well away from its own visits.
 const at=epoch+3_600_000+5_000,state=garden({swingTogether:{decoration:'swing',at}});
 for(const precise of [false,true]){
  const timeline=new CharacterTimeline(precise);
  let seated,last,largest=0;
  for(let t=at-2000;t<at+swingTogetherMs+12_000;t+=40){
   const pair=timeline.sample(state,t,false);
   if(!seated&&pair.every(p=>p.pose==='sit'&&p.swing?.key==='decor-swing'))seated={t,pair};
   if(last)for(let n=0;n<2;n++)largest=Math.max(largest,Math.hypot(pair[n].x-last[n].x,pair[n].y-last[n].y));
   last=pair;
  }
  assert.ok(seated,`both on the swing (precise ${precise})`);
  assert.ok(seated.t<at+25_000,`seated ${((seated.t-at)/1000).toFixed(1)}s after asking`);
  const [labib,mehezad]=seated.pair;
  assert.ok(labib.swingUntil>=at+swingTogetherMs-1000);
  assert.ok(Math.abs(labib.x-mehezad.x)>8&&Math.abs(labib.x-mehezad.x)<20,'side by side on the seat');
  assert.ok(last.every(p=>!p.swing),'off the swing once the ride is over');
  assert.ok(largest<15,`largest single-frame move was ${largest.toFixed(1)}px`);
 }
});

test('Swing together waits out Rain Mode',()=>{
 const at=epoch+3_600_000+5_000,state=garden({angryMode:true,swingTogether:{decoration:'swing',at}});
 const timeline=new CharacterTimeline(true);
 for(let t=at;t<at+swingTogetherMs;t+=500)assert.ok(timeline.sample(state,t,false).every(p=>!p.swing));
});
