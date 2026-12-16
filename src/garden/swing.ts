// The garden swing: a fixed A-frame whose two-seat bench rocks on its chains.
//
// Its art is baked at a run of seat angles (tools/garden-preview/swing.py): the empty swing in
// garden-swing.png and the swing with the couple on it in the live-swing contact sheet. Every
// viewer picks the frame for the same angle at the same shared time, so the seat moves alike on
// both phones, and the riders, baked onto the seat, can never drift from it.
import type {GardenState} from '../lib/types';
import {humanScale} from './positions.ts';
import {decorationPoint} from './world.ts';

/** Seat angles the art is baked at, in degrees (swing.py ANGLES). */
export const swingAngles={first:-10.5,step:1.5,count:15};
export const swingSheet={url:'/art/garden/garden-swing.png',w:100,h:110,anchorX:50,anchorY:84,scale:humanScale};
/** One full swing forward and back. */
export const swingPeriodMs=3200;
/** A light rock in the breeze while nobody sits on it. */
export const idleSwing=1.6;
/** How far the seat swings while the two of them ride it. */
export const rideSwing=9;
/** How long sitting down onto the seat (or getting up) takes. */
export const swingSettleMs=660;
/** Time to swing up to full height once seated, and to slow down before getting off. */
export const swingRiseMs=2600,swingSlowMs=4200;
/** A ride of "Swing together": the walk over, the ride itself, then back to their day. */
export const swingTogetherMs=45_000;
/** How long the "Swing together" button stays near the swing once tapped. */
export const swingPromptMs=6000;

/** A ride on one swing: riding from `from`, slowing down from `until`. */
export type SwingRide={from:number;until:number};

const clamp=(t:number)=>Math.max(0,Math.min(1,t));
const smooth=(t:number)=>{t=clamp(t);return t*t*(3-2*t);};

/** How far the seat swings now, in degrees either side of hanging straight down. */
export function swingAmplitude(now:number,ride?:SwingRide){
 if(!ride)return idleSwing;
 if(now<ride.from)return 0;
 const rise=(at:number)=>rideSwing*smooth((at-ride.from)/swingRiseMs);
 if(now<=ride.until)return rise(now);
 // Slowing down: they stop swinging their legs, the seat settles, and once they are off it the
 // breeze takes over again.
 const after=now-ride.until;
 return rise(ride.until)*Math.exp(-after/1400)+idleSwing*smooth((after-swingSlowMs-600)/4000);
}

export function swingAngle(now:number,ride?:SwingRide,reduced=false){
 if(reduced)return 0;
 return swingAmplitude(now,ride)*Math.sin(now/swingPeriodMs*Math.PI*2);
}

/** The baked frame nearest a seat angle. */
export function swingFrame(angle:number){
 const index=Math.round((angle-swingAngles.first)/swingAngles.step);
 return Math.max(0,Math.min(swingAngles.count-1,index));
}

/** A point given in the swing's own units (swing.py: x along the seat, y out in front of it),
 * as a ground offset from the swing's anchor: the art is drawn at humanScale, at the garden's
 * one view, where one unit is this many tiles. */
const tile=.8165*humanScale/16;
const ground=(x:number,y:number)=>({u:y*tile,v:x*tile});
/** Where each of them stands, in front of their half of the seat, as they sit down or get up:
 * the first frame of the baked sit-down (swing.py GAP and RIDER_Y). */
export const swingSeat={labib:ground(8.5,9.5),mehezad:ground(-8.5,9.5)};
/** Where each of them walks up to the swing from, a little in front of their seat. */
export const swingApproach={labib:ground(8.5,28),mehezad:ground(-8.5,28)};
/** What they walk round: the A-frames at each side and the seat's back (swing.py). The seat's
 * front is open, so they can step up to it. */
export const swingFootprint=[
 {...ground(25.5,0),halfU:.68,halfV:.2},{...ground(-25.5,0),halfU:.68,halfV:.2},
 {...ground(0,-9.4),halfU:.1,halfV:.86},
];

/** The swing the two of them were asked to ride together, while that ride lasts. */
export function swingTogether(state:Pick<GardenState,'swingTogether'|'decorations'>,now:number){
 const ride=state.swingTogether;
 if(!ride||now<ride.at||now>=ride.at+swingTogetherMs)return undefined;
 const swing=state.decorations.find(d=>d.inventory_id===ride.decoration&&d.catalog_id==='garden-swing'&&decorationPoint(d));
 return swing&&{at:ride.at,swing};
}
