import {kittenArt} from './kitten';
import {scenery} from './world';
import {activities} from './littleMoments';
import shontuFrames from './shontuFrames.json';

const bench=scenery.find(p=>p.name==='bench')!;
export const castReviewCamera={x:bench.x-6,y:bench.y-14,zoom:2.2};

export const castReviews=['labib','mehezad','shontu','kitten','shared'] as const;
export type CastReview=typeof castReviews[number];
export const castNames:Record<CastReview,string>={labib:'Labib',mehezad:'Mehezad',shontu:'Shontu',kitten:'Kitten',shared:'Shared'};
export const reviewFacings=['se','sw','nw','ne'] as const;
export type ReviewFacing=typeof reviewFacings[number];
export type ReviewClip={id:string;name:string;duration:number;directions?:boolean};

const commonHuman:ReviewClip[]=[
 {id:'idle',name:'Resting and blinking',duration:4020,directions:true},
 {id:'walk',name:'Walking',duration:4300,directions:true},
 {id:'turn',name:'Turning to face the other person',duration:2900},
 {id:'seat',name:'Sit on the bench and stand up',duration:4200,directions:true},
 {id:'rain',name:'Sitting in the rain',duration:3800},
 {id:'wave',name:'Passing wave',duration:1700},
 {id:'boombox',name:'Listening to the boombox',duration:4200},
 {id:'shoe-tap',name:'Tapping a shoe to the music',duration:2100},
 {id:'speaker-tilt',name:'Tilting the boombox',duration:2200},
];
const labibExtra:ReviewClip[]=[
 {id:'plant',name:'Planting a seed',duration:3000},
 {id:'lookout',name:'Looking around',duration:2200},
 {id:'light',name:'Lighting the cigarette',duration:2200},
 {id:'smoke',name:'Smoking',duration:2900},
 {id:'surprised',name:'Surprised when caught',duration:2100},
 {id:'hurry',name:'Hurrying away',duration:3600,directions:true},
 {id:'embarrassed',name:'Embarrassed after being caught',duration:2400},
];
const mehezadExtra:ReviewClip[]=[
 {id:'water',name:'Watering a flower',duration:3000},
 {id:'scold',name:'Scolding',duration:1900},
 {id:'bonk',name:'Playful bonk',duration:1700},
 {id:'snatch',name:'Taking the cigarette',duration:1700},
 {id:'throw',name:'Throwing the cigarette away',duration:2100},
];

const labels:Record<string,string>={
 idle:'Standing',walk:'Walking',run:'Running',sit:'Sitting',belly:'Sleeping belly-up',side:'Sleeping on their side',
 curl:'Curled up asleep',loaf:'Loafing',groom:'Grooming',wash:'Washing a paw',crouch:'Crouching',stalk:'Stalking',
 pounce:'Pouncing',wiggle:'Getting ready to pounce',alert:'Alert',stretch:'Stretching',paw:'Reaching with a paw',
 flick:'Flicking their tail',held:'Being held',petted:'Being petted',pet:'Leaning into a pet',rub:'Rolling for a belly rub',
 carry:'Being carried',lap:'Resting on a lap',confused:'Looking confused',squirm:'Squirming',yawn:'Yawning',
 flop:'Flopping down','belly-peek':'Peeking while belly-up','curl-peek':'Peeking while curled up',
 'side-peek':'Peeking from their side','loaf-peek':'Peeking from a loaf',
};
const catClips=(actions:readonly string[])=>actions.map(id=>({
 id,name:labels[id]??id,duration:['walk','run','stalk','pounce'].includes(id)?3650:2880,directions:true,
}));

const sharedLabels:Record<keyof typeof activities,string>={
 hands:'Holding hands on a walk',hug:'Standing hug',shoulder:'Leaning on a shoulder',stars:'Watching the stars',
 flower:'Giving a flower',chase:'Playful chase',hair:'Brushing hair back',dance:'Dancing together',cuddle:'Cuddling on the bench',
 kiss:'A kiss',
};
const shared=[
 {id:'visit',name:'Claude’s full bench visit and embrace',duration:22540},
 ...(Object.keys(activities) as (keyof typeof activities)[]).map(id=>({id,name:sharedLabels[id],duration:activities[id][0]*1000})),
 {id:'music',name:'Listening to music together',duration:6300},
 {id:'smoke-scene',name:'Mehezad catches Labib smoking',duration:9700},
 {id:'pet-shontu',name:'Labib pets Shontu',duration:3800},
 {id:'lift-shontu',name:'Mehezad lifts Shontu',duration:3900},
 {id:'carry-shontu',name:'Labib carries Shontu',duration:4500},
 {id:'lap-shontu',name:'Shontu rests on Mehezad’s lap',duration:4700},
 {id:'cuddle-shontu',name:'Cuddling Shontu',duration:4000},
 {id:'rub-shontu',name:'Giving Shontu a belly rub',duration:3700},
 {id:'couple-shontu',name:'The couple sits with Shontu',duration:4600},
 {id:'pet-kitten',name:'Mehezad pets the kitten',duration:3700},
 {id:'carry-kitten',name:'Labib carries the kitten',duration:4500},
 {id:'cats-play',name:'Shontu and the kitten play',duration:5400},
 {id:'cats-nap',name:'Shontu and the kitten nap together',duration:4900},
];

export const reviewClips:Record<CastReview,ReviewClip[]>={
 labib:[...commonHuman,...labibExtra],mehezad:[...commonHuman,...mehezadExtra],
 shontu:catClips(shontuFrames),kitten:catClips(kittenArt),shared,
};
