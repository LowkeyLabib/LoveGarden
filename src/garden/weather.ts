import {CYCLE,DAY,EPOCH} from '../lib/clock.mjs';

export const weatherKinds = ['clear','breeze','clouds','mist'] as const;
export type WeatherKind = typeof weatherKinds[number];
const smooth = (value:number) => {
 const x = Math.min(1,Math.max(0,value));
 return x*x*(3-2*x);
};

export function gardenWeather(now:number,epoch=EPOCH) {
 const cycle = Math.floor((now-epoch)/CYCLE);
 const phase = now - epoch - cycle*CYCLE;
 // Choose a shared pattern from the garden day index. Keep the transitions gradual.
 const roll = ((Math.imul(cycle ^ 0x79356cfb,0x45d9f3b) >>> 8) & 0xffff)/65536;
 if(roll<.09) return {kind:'mist' as const,intensity:smooth((phase-(CYCLE-230000))/110000)*(1-smooth((phase-(CYCLE-105000))/105000))};
 const intensity = smooth((phase-70000)/155000)*(1-smooth((phase-(DAY+245000))/155000));
 if(roll<.29) return {kind:'clouds' as const,intensity};
 if(roll<.54) return {kind:'breeze' as const,intensity};
 return {kind:'clear' as const,intensity:0};
}
