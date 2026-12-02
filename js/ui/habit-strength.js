// Exponential habit memory. Skip records do not act as a completion or failure.
export function habitStrength(events=[],frequencyPerWeek=1){
 const f=Math.max(.01,Math.min(7,Number(frequencyPerWeek)||1));
 const memory=Math.pow(.5,Math.sqrt(f)/13);let score=0;
 for(const event of Array.isArray(events)?events:[]){
  if(event?.status==='skip')continue;
  if(event?.status!=='done'&&event?.status!=='missed')continue;
  score=score*memory+(event.status==='done'?1-memory:0);
 }
 return Math.max(0,Math.min(1,score));
}
export function habitFrequency(repeat){return ({daily:7,weekly:1,biweekly:.5,monthly:.25})[repeat]||1;}
