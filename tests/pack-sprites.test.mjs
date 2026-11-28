import test from 'node:test';
import assert from 'node:assert/strict';
import {navGlyphSvg,PACK_SHAPES,PACK_COLORS} from '../js/ui/pixel-icon.js';
function face(svg){
 const content=svg.split('<g class="sprite-stack-face">')[1];
 assert.ok(content,'stacked face retained');
 const grid=Array.from({length:32},()=>Array(32).fill(null));
 for(const [,x,y,w,c] of content.matchAll(/<rect x="(\d+)" y="(\d+)" width="(\d+)" height="1" fill="([^"]+)"\/>/g)){
  for(let i=+x;i<+x+ +w;i++)grid[+y][i]=c;
 }
 return grid;
}
test('all six pack styles use distinct connected silhouettes with clean sides',()=>{
 const silhouettes=[];
 for(const shape of PACK_SHAPES){
  const grid=face(navGlyphSvg('pack',{shape,color:PACK_COLORS[0]}));
  silhouettes.push(grid.map(row=>row.map(Boolean).map(Number).join('')).join('/'));
  const coords=grid.flatMap((row,y)=>row.flatMap((v,x)=>v?[[x,y]]:[]));
  assert.ok(coords.length>200);
  const visited=new Set(),queue=[coords[0]];
  while(queue.length){const [x,y]=queue.pop(),key=x+','+y;if(visited.has(key)||!grid[y]?.[x])continue;visited.add(key);queue.push([x+1,y],[x-1,y],[x,y+1],[x,y-1]);}
  assert.equal(visited.size,coords.length,shape+' has no detached side pieces');
  for(const row of grid.slice(12,26)){
   const indices=row.flatMap((v,x)=>v?[x]:[]);
   if(indices.length)assert.equal(indices.length,indices.at(-1)-indices[0]+1,shape+' body has no side gaps');
  }
  assert.notEqual(navGlyphSvg('pack',{shape,color:PACK_COLORS[0]}),navGlyphSvg('pack',{shape,color:PACK_COLORS[1]}));
 }
 assert.equal(new Set(silhouettes).size,PACK_SHAPES.length);
});
