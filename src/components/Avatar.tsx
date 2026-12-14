// The masthead portrait: one idle frame from the character sheet.
const frames={labib:{x:0,y:0},mehezad:{x:192,y:616}} as const;

export function Avatar({person}:{person:'labib'|'mehezad'}){
 const f=frames[person];
 return <g transform="translate(31 51)" pointerEvents="none" aria-hidden="true" data-character={person} data-pose="idle">
  <svg x={-24} y={-49} width={48} height={56} viewBox={`${f.x} ${f.y} 48 56`} overflow="hidden"><image href="/art/characters.png" width={768} height={1344} style={{imageRendering:'pixelated'}}/></svg>
 </g>;
}
