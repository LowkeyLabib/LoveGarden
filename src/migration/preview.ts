import {castReviews,reviewClips,reviewFacings} from '../garden/castReview';
import {weatherKinds} from '../garden/weather';
import type {Decoration,GardenState} from '../lib/types';

const params=new URLSearchParams(location.search);
// Local development and explicit review links use a separate anonymous session.
export const readOnly=import.meta.env.DEV || import.meta.env.VITE_READONLY_PREVIEW==='1' || params.get('readonly')==='1';
export const castReview=readOnly?castReviews.find(actor=>actor===params.get('castReview')):undefined;
export const castReviewStart=castReview&&{
 id:reviewClips[castReview].find(clip=>clip.id===params.get('activity'))?.id??reviewClips[castReview][0].id,
 facing:reviewFacings.find(facing=>facing===params.get('facing'))??reviewFacings[0],
};
export const routinePreview=readOnly&&params.get('cast')==='1';
export const dryRoutinePreview=routinePreview&&params.get('weather')==='clear';
export const environmentReview=(readOnly||params.get('environment')==='1'||import.meta.env.VITE_ENVIRONMENT_REVIEW==='1')&&params.get('cast')!=='1';
const light=params.get('light');
export const previewLight=readOnly&&(light==='day'||light==='night')?light:null;
export const previewWeather=readOnly?weatherKinds.find(kind=>kind===params.get('weather')):undefined;
/** Review links can show the two manual moods without changing the shared garden. */
export const previewMood=readOnly&&(params.get('weather')==='rain'||params.get('weather')==='rainbow')?params.get('weather') as 'rain'|'rainbow':undefined;
/** Review links can play a pretend song for this many seconds, to watch the boombox trip there and back. */
export const previewBoombox=readOnly?Number(params.get('boombox'))||0:0;
/** Review links can set out sample decorations on the ground, e.g. decor=fountain@3,4;butterfly@6,3 (u,v). */
export const previewDecorations:Decoration[]=readOnly?(params.get('decor')??'').split(';').filter(Boolean).map((entry,i)=>{
 const [id,at='']=entry.split('@'),[u,v]=at.split(',').map(Number);
 return {inventory_id:'preview-'+i,catalog_id:id,slot:-1,placement_u:u,placement_v:v};
}).filter(d=>Number.isFinite(d.placement_u)&&Number.isFinite(d.placement_v)):[];
/** Review links can dress the pair, e.g. wear=fashion/labib/matching-hoodies,fashion/mehezad/cozy-hoodie. */
const worn=readOnly?(params.get('wear')??'').split(',').filter(id=>/^fashion\/(labib|mehezad)\//.test(id)):[];
export const previewFashion:GardenState['fashion']|undefined=worn.length?{
 variants:worn.map(id=>({catalog_id:id,character:id.split('/')[1].toUpperCase(),slot:'outfit',sprite_ref:id})),
 equipped:worn.map(id=>({catalog_id:id,character:id.split('/')[1].toUpperCase(),slot:'outfit'})),
} as unknown as GardenState['fashion']:undefined;
/** Review links can call the shooting star at once and make a wish on it, without keeping the wish: wish=1. */
export const previewWish=readOnly&&params.get('wish')==='1';
/** Review links can try "Swing together" on a sample swing without saving anything: swing=1. */
export const previewSwing=readOnly&&params.get('swing')==='1';
