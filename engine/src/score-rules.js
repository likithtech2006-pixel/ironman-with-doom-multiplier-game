export const points={raider:100,wing:200,archer:100,blade:100,spear:100,bike:200,warden:200,fighter:300,capital:1500,doom:5000}
export const qualifies=(rows,score)=>rows.length<500||score>rows[499].score
export function total(counts){
 return Object.entries(counts).reduce((n,[type,count])=>n+points[type]*count,0)
}
