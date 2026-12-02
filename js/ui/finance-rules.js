export function normalizeFinanceRule(rule={}){
 const match=String(rule.match||'').trim().slice(0,100);if(!match)return null;
 return {match,category:String(rule.category||'').trim().slice(0,60),type:['income','expense'].includes(rule.type)?rule.type:null,enabled:rule.enabled!==false};
}
export function applyFinanceRules(transaction,rules=[]){
 const hay=`${transaction?.title||''} ${transaction?.body||transaction?.notes||''}`.toLocaleLowerCase();
 const rule=(Array.isArray(rules)?rules:[]).map(normalizeFinanceRule).find(r=>r?.enabled&&hay.includes(r.match.toLocaleLowerCase()));
 return rule?{...transaction,...(rule.category?{category:rule.category}:{}),...(rule.type?{type:rule.type}:{})}:{...transaction};
}
export function budgetProgress(spent,budget){
 const total=Number(budget),value=Number(spent);if(!Number.isFinite(total)||total<=0)return {ratio:0,percent:0,status:'unset'};
 const ratio=Math.max(0,value)/total;return {ratio,percent:Math.min(100,ratio*100),status:ratio>1?'over':ratio>=.8?'near':'ok'};
}
