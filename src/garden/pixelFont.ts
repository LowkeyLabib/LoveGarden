/**
 * A small hand-drawn pixel font for writing wishes across the night sky. Each glyph is up to nine
 * rows: capitals and digits stand seven rows tall, lowercase letters sit on the same baseline
 * (row 6) and g, j, p, q and y hang two rows below it. '#' is a lit pixel.
 * Characters it does not draw (other scripts, emoji) are rasterised from the system font instead.
 */
export const GLYPH_ROWS=9;
const G=(rows:string)=>rows.split(' ');
const glyphs:Record<string,string[]>={
 A:G('.###. #...# #...# ##### #...# #...# #...#'),
 B:G('####. #...# #...# ####. #...# #...# ####.'),
 C:G('.###. #...# #.... #.... #.... #...# .###.'),
 D:G('####. #...# #...# #...# #...# #...# ####.'),
 E:G('##### #.... #.... ####. #.... #.... #####'),
 F:G('##### #.... #.... ####. #.... #.... #....'),
 G:G('.###. #...# #.... #.### #...# #...# .###.'),
 H:G('#...# #...# #...# ##### #...# #...# #...#'),
 I:G('### .#. .#. .#. .#. .#. ###'),
 J:G('..### ...#. ...#. ...#. ...#. #..#. .##..'),
 K:G('#...# #..#. #.#.. ##... #.#.. #..#. #...#'),
 L:G('#.... #.... #.... #.... #.... #.... #####'),
 M:G('#...# ##.## #.#.# #.#.# #...# #...# #...#'),
 N:G('#...# ##..# #.#.# #..## #...# #...# #...#'),
 O:G('.###. #...# #...# #...# #...# #...# .###.'),
 P:G('####. #...# #...# ####. #.... #.... #....'),
 Q:G('.###. #...# #...# #...# #.#.# #..#. .##.#'),
 R:G('####. #...# #...# ####. #.#.. #..#. #...#'),
 S:G('.#### #.... #.... .###. ....# ....# ####.'),
 T:G('##### ..#.. ..#.. ..#.. ..#.. ..#.. ..#..'),
 U:G('#...# #...# #...# #...# #...# #...# .###.'),
 V:G('#...# #...# #...# #...# #...# .#.#. ..#..'),
 W:G('#...# #...# #...# #.#.# #.#.# ##.## #...#'),
 X:G('#...# #...# .#.#. ..#.. .#.#. #...# #...#'),
 Y:G('#...# #...# .#.#. ..#.. ..#.. ..#.. ..#..'),
 Z:G('##### ....# ...#. ..#.. .#... #.... #####'),
 a:G('..... ..... .###. ....# .#### #...# .####'),
 b:G('#.... #.... ####. #...# #...# #...# ####.'),
 c:G('.... .... .### #... #... #... .###'),
 d:G('....# ....# .#### #...# #...# #...# .####'),
 e:G('..... ..... .###. #...# ##### #.... .###.'),
 f:G('..## .#.. #### .#.. .#.. .#.. .#..'),
 g:G('..... ..... .#### #...# #...# #...# .#### ....# .###.'),
 h:G('#.... #.... ####. #...# #...# #...# #...#'),
 i:G('# . # # # # #'),
 j:G('..# ... ..# ..# ..# ..# ..# #.# .#.'),
 k:G('#... #... #..# #.#. ##.. #.#. #..#'),
 l:G('#. #. #. #. #. #. .#'),
 m:G('..... ..... ##.#. #.#.# #.#.# #.#.# #.#.#'),
 n:G('..... ..... ####. #...# #...# #...# #...#'),
 o:G('..... ..... .###. #...# #...# #...# .###.'),
 p:G('..... ..... ####. #...# #...# #...# ####. #.... #....'),
 q:G('..... ..... .#### #...# #...# #...# .#### ....# ....#'),
 r:G('.... .... #.## ##.. #... #... #...'),
 s:G('..... ..... .#### #.... .###. ....# ####.'),
 t:G('.#.. .#.. #### .#.. .#.. .#.. ..##'),
 u:G('..... ..... #...# #...# #...# #...# .####'),
 v:G('..... ..... #...# #...# #...# .#.#. ..#..'),
 w:G('..... ..... #...# #.#.# #.#.# #.#.# .#.#.'),
 x:G('..... ..... #...# .#.#. ..#.. .#.#. #...#'),
 y:G('..... ..... #...# #...# #...# #...# .#### ....# .###.'),
 z:G('..... ..... ##### ...#. ..#.. .#... #####'),
 0:G('.###. #...# #..## #.#.# ##..# #...# .###.'),
 1:G('.#. ##. .#. .#. .#. .#. ###'),
 2:G('.###. #...# ....# ...#. ..#.. .#... #####'),
 3:G('####. ....# ....# .###. ....# ....# ####.'),
 4:G('...#. ..##. .#.#. #..#. ##### ...#. ...#.'),
 5:G('##### #.... ####. ....# ....# #...# .###.'),
 6:G('.###. #.... #.... ####. #...# #...# .###.'),
 7:G('##### ....# ...#. ..#.. .#... .#... .#...'),
 8:G('.###. #...# #...# .###. #...# #...# .###.'),
 9:G('.###. #...# #...# .#### ....# ....# .###.'),
 '.':G('. . . . . . #'),
 ',':G('.. .. .. .. .. .. .# #.'),
 '!':G('# # # # # . #'),
 '?':G('.###. #...# ....# ...#. ..#.. ..... ..#..'),
 "'":G('# #'),
 '’':G('# #'),
 '"':G('#.# #.#'),
 '-':G('... ... ... ###'),
 ':':G('. . # . . # .'),
 ';':G('.. .. .# .. .. .# #.'),
 '(':G('.# #. #. #. #. #. .#'),
 ')':G('#. .# .# .# .# .# #.'),
 '&':G('.##.. #..#. #.#.. .#... #.#.# #..#. .##.#'),
 '+':G('..... ..... ..#.. ..#.. ##### ..#.. ..#..'),
 '/':G('....# ...#. ...#. ..#.. .#... .#... #....'),
 '*':G('..... ..#.. #.#.# .###. #.#.# ..#..'),
 '<':G('... ..# .#. #.. .#. ..#'),
 '>':G('... #.. .#. ..# .#. #..'),
 '=':G('.... .... .... #### .... ####'),
 '♥':G('..... .#.#. ##### ##### .###. ..#..'),
 '❤':G('..... .#.#. ##### ##### .###. ..#..'),
};
/** "<3" is written as a heart. */
const ligatures:[string,string][]=[['<3','♥']];

export type Glyph={width:number;pixels:[number,number][]};
const cache=new Map<string,Glyph>();

/** Rasterise a character the font does not draw, from the system font, onto the same grid. */
function fallback(char:string):Glyph{
 if(typeof document==='undefined')return {width:3,pixels:[]};
 const canvas=document.createElement('canvas'),size=10;
 canvas.width=size*2;canvas.height=GLYPH_ROWS+4;
 const ctx=canvas.getContext('2d',{willReadFrequently:true});
 if(!ctx)return {width:3,pixels:[]};
 ctx.font=`bold ${size}px "Nunito", system-ui, sans-serif`;
 ctx.textBaseline='alphabetic';ctx.fillStyle='#fff';
 ctx.fillText(char,0,8);
 const width=Math.min(canvas.width,Math.max(1,Math.ceil(ctx.measureText(char).width)));
 const data=ctx.getImageData(0,0,width,canvas.height).data,pixels:[number,number][]=[];
 for(let y=0;y<canvas.height;y++)for(let x=0;x<width;x++)
  if(data[(y*width+x)*4+3]>110)pixels.push([x,y-1]);
 return {width,pixels};
}

export function glyph(char:string):Glyph{
 let found=cache.get(char);
 if(found)return found;
 const rows=glyphs[char];
 if(char===' ')found={width:3,pixels:[]};
 else if(rows){
  const pixels:[number,number][]=[];
  rows.forEach((row,y)=>[...row].forEach((c,x)=>{if(c==='#')pixels.push([x,y]);}));
  found={width:Math.max(...rows.map(r=>r.length)),pixels};
 }else found=fallback(char);
 cache.set(char,found);
 return found;
}

/** Split text into characters, turning "<3" into a heart and keeping emoji and accents whole. */
export function characters(text:string){
 let s=text;
 for(const [from,to] of ligatures)s=s.split(from).join(to);
 const Seg=(Intl as unknown as {Segmenter?:new(l?:string,o?:{granularity:string})=>{segment(t:string):Iterable<{segment:string}>}}).Segmenter;
 return Seg?[...new Seg(undefined,{granularity:'grapheme'}).segment(s)].map(p=>p.segment):[...s];
}

/** Width in font pixels of a run of characters with one pixel between letters. */
export function measure(chars:string[]){
 return chars.reduce((w,c,i)=>w+glyph(c).width+(i?1:0),0);
}
