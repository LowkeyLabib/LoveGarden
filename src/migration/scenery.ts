import type Phaser from 'phaser';
import propsAtlas from '../garden-preview/art/props.json';
import layout from '../garden-preview/art/layout.json';
import {benchSprite,benchSpriteUrl,groundUrl,moonReflectionUrl,propArt,standaloneArt,propsUrl,type PropFrame} from '../garden/gardenArt';

export type Sway = {image: Phaser.GameObjects.Image; x:number; y:number; amplitude:number; phase:number};

const treeVariants = {
 oak: ['oak0','oak1','oak2','oak3','oak4','oak5'],
 cherry: ['cherry0','cherry1','cherry2','cherry3'],
 willow: ['tree','tree2'],
} as const;

const groundFoliage = {
 pine: ['pine0','pine1','pine2','pine3','pine4','pine5','pine6','pine7','pine8','pine9'],
 bush: ['bush0','bush1','bush2','bush3','bush4','bush5'],
 hydrangea: ['hydrangea0','hydrangea1','hydrangea2','hydrangea3','hydrangea4'],
 reeds: ['reeds0','reeds1','reeds2'],
} as const;

export function preloadScenery(scene: Phaser.Scene) {
 scene.load.image('ground',groundUrl);
 scene.load.image('scene-plot','/art/garden/plot.png');
 for(const facing of [0,1,2,3])scene.load.image(`scene-bench-${facing}`,benchSpriteUrl(facing));
 scene.load.atlas('scenery',propsUrl,propsAtlas);
 for(const [name,art] of Object.entries(standaloneArt))
  if(art)scene.load.image(`scene-${name}`,art.url);
 scene.load.image('scene-moon-reflection',moonReflectionUrl);
}

export function sceneryImage(scene: Phaser.Scene, frame: PropFrame, x: number, y: number, depth: number, scale = 1) {
 const {pivot} = propsAtlas.frames[frame];
 return scene.add.image(Math.round(x),Math.round(y),'scenery',frame)
  .setOrigin(pivot.x,pivot.y).setDepth(depth).setScale(scale);
}

export function sceneryProp(scene: Phaser.Scene, name: string, x: number, y: number, depth: number, facing=0) {
 if(name==='bench')return scene.add.image(Math.round(x),Math.round(y),`scene-bench-${facing}`)
  .setOrigin(benchSprite.anchorX/benchSprite.w,benchSprite.anchorY/benchSprite.h).setScale(benchSprite.scale).setDepth(depth);
 const standalone=standaloneArt[name];
 if(standalone)return scene.add.image(Math.round(x),Math.round(y),`scene-${name}`)
  .setOrigin(standalone.anchorX/standalone.w,standalone.anchorY/standalone.h).setScale(standalone.scale).setDepth(depth);
 const art = propArt[name];
 if (art) return sceneryImage(scene,art.frame,x,y,depth,art.scale);
}

export function sceneryFoliage(scene: Phaser.Scene, name: string, x: number, y: number, index: number, sway:Sway[]) {
 const variants = groundFoliage[name as keyof typeof groundFoliage];
 if (variants) {
  const image=sceneryImage(scene,variants[index % variants.length],x,y,y,name === 'pine' ? 1.08 : 1);
  sway.push({image,x:image.x,y:image.y,amplitude:name==='reeds'?.9:.48,phase:index*.67});
  return image;
 }
 const trees = treeVariants[name as keyof typeof treeVariants];
 if (!trees) return;
 const tree = trees[index % trees.length];
 const trunk = layout.props.find(p => p.frame === `${tree}-trunk`)!;
 const base = layout.props.find(p => p.frame === `${tree}-base`)!;
 const scale = name === 'willow' ? 1.16 : 1.1;
 const canopy = layout.sway.filter(p => p.frame.startsWith(`${tree}-g`));
 const canopyX = x + (base.x - trunk.x) * scale;
 const canopyY = y + (base.y - trunk.y) * scale;
 const image = sceneryImage(scene,`${tree}-trunk`,x,y,y,scale);
 sceneryImage(scene,`${tree}-base`,canopyX,canopyY,y+.01,scale);
 for (const [i, p] of canopy.entries()) {
  const leaf=sceneryImage(scene,p.frame as PropFrame,canopyX,canopyY,y+.02+i*.001,scale);
  sway.push({image:leaf,x:leaf.x,y:leaf.y,amplitude:p.amp,phase:p.phase+index*.67});
 }
 return image;
}
