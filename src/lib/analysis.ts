import type { AnswerRecord } from "./types.ts";
export interface WeakRubric { name: string; axis: string; rate: number; count: number; }
/** 채점 항목별 득점률이 낮은 순. 표본 1회 이상, 최대 5개. */
export function weakRubrics(answers: AnswerRecord[], limit=5): WeakRubric[] {
  const map = new Map<string,{name:string;axis:string;score:number;max:number;count:number}>();
  for (const a of answers) for (const i of a.grade?.items ?? []) {
    const k = `${i.axis}:${i.name}`; const cur = map.get(k) ?? {name:i.name,axis:i.axis,score:0,max:0,count:0};
    cur.score+=i.score; cur.max+=i.maxScore; cur.count++; map.set(k,cur);
  }
  return [...map.values()].filter(v=>v.max>0).map(v=>({name:v.name,axis:v.axis,rate:Math.round(v.score/v.max*100),count:v.count}))
    .sort((a,b)=>a.rate-b.rate || b.count-a.count).slice(0,limit);
}
export function axisRates(answers: AnswerRecord[]): {law:number|null; ai:number|null} {
  const sums={law:[0,0],ai:[0,0]} as Record<string,[number,number]>;
  for (const a of answers) for (const i of a.grade?.items ?? []) { sums[i.axis][0]+=i.score; sums[i.axis][1]+=i.maxScore; }
  const r=(k:string)=>sums[k][1]>0?Math.round(sums[k][0]/sums[k][1]*100):null;
  return {law:r("law"), ai:r("ai")};
}
export function reorderIds(ids: string[], activeId: string, overId: string): string[] {
  const from=ids.indexOf(activeId), to=ids.indexOf(overId);
  if (from<0||to<0||from===to) return ids;
  const next=[...ids]; const [moved]=next.splice(from,1); next.splice(to,0,moved); return next;
}
export function applyQueueOrder<T extends {id:string}>(tasks:T[], order?:string[]):T[] {
  if (!order?.length) return tasks;
  const rank=new Map(order.map((id,i)=>[id,i]));
  return [...tasks].sort((a,b)=>(rank.get(a.id)??999)-(rank.get(b.id)??999));
}
