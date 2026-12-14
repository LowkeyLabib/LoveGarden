import test from 'node:test';
import assert from 'node:assert/strict';
import {CastReviewSpace} from '../src/garden/castReviewSpace.ts';
import {groundPoint,iso} from '../src/garden/world.ts';

test('the review cast leaves rails, water, and bench footprints clear in daylight and rain',()=>{
 const space=new CastReviewSpace();
 space.sync({decorations:[],gifts:[],seeds:[],angryMode:true},0);
 for(const point of [[7,.5],[11,17.5],[19.5,11],[3,11],[7.4,14.5],[-3.6,16.2]]){
  assert.equal(space.clear(iso(...point),.26),false,JSON.stringify(point));
 }
 assert.equal(space.clear(iso(8.25,14.5),.26),true);
 assert.ok(space.benchApproach()>0);
});

test('moving a decoration checks the whole route again, including its space between frames',()=>{
 const space=new CastReviewSpace();
 const first=space.pass(108,'u',.56);
 assert.ok(first.length>0);
 const center=groundPoint(first.point.x,first.point.y);
 const state={decorations:[{catalog_id:'fairy-cottage',inventory_id:'cottage',slot:-1,
  placement_u:center.u+.42,placement_v:center.v}],gifts:[],seeds:[]};
 assert.equal(space.sync(state,0),true);
 assert.equal(space.sync(state,1),false);
 const next=space.pass(108,'u',.56);
 assert.ok(next.length>0);
 assert.notDeepEqual(next.point,first.point);
 for(let x=-next.length/2;x<=next.length/2;x+=.75){
  assert.equal(space.clear({x:next.point.x+x,y:next.point.y+x*.5},.55),true);
 }
});
