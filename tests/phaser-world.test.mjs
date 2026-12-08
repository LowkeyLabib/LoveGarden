import test from 'node:test';
import assert from 'node:assert/strict';
import {worldObjects} from '../src/migration/worldObjects.ts';
import {spots,retiredSpots,clearingBlocked,decorSlots,availablePondSpots,hidingPlaces} from '../src/garden/world.ts';
import {EPOCH} from '../src/lib/clock.mjs';

test('Phaser uses saved slots, existing growth and pond occlusion',()=>{
 const slot=decorSlots.findIndex(b=>b.capacity>=2);
 const decorations=[{inventory_id:'pond',catalog_id:'koi-pond',slot}];
 const lily=availablePondSpots(decorations).find(p=>p.pondSlot===slot);
 const state={decorations,seeds:[{id:'lily',spot:lily.id,flower_type:'moon-lily',watered_at:new Date(EPOCH).toISOString()}],
  gifts:[{id:'box',kind:'box',location:0}],epoch:EPOCH};
 const view=worldObjects(state,EPOCH+301000);
 const flower=view.find(p=>p.name==='flower-moon-lily-3');
 assert.equal(flower.x,lily.x);assert.equal(flower.y,lily.y);assert.ok(flower.depth>decorSlots[slot].y);
 assert.equal(view.filter(p=>p.name==='marker').length,spots.length);
 assert.equal(view.find(p=>p.key==='gift-box').x,hidingPlaces[0].x);
 assert.ok(!worldObjects({...state,decorations:[]},EPOCH).some(p=>p.key===flower.key));
});

test('outer land renders grass until decorated, preserving already planted flowers',()=>{
 const saved={id:'legacy',spot:15,flower_type:'rose',watered_at:null,opened_at:null};
 const state={seeds:[saved],decorations:[],gifts:[],epoch:EPOCH};
 const sprites=worldObjects(state,EPOCH);
 assert.equal(spots.length,15);
 assert.equal(retiredSpots.length,24);
 assert.equal(sprites.filter(s=>s.name==='marker').length,15);
 assert.equal(sprites.find(s=>s.key==='bed-15').name,'flower-rose-0');
 assert.ok(clearingBlocked(28,new Map([[15,saved]])));
 assert.equal(clearingBlocked(29,new Map([[15,saved]])),false);
 assert.ok(!worldObjects({...state,seeds:[{...saved,removed_at:new Date(EPOCH).toISOString()}]},EPOCH).some(s=>s.key==='bed-15'));
});
