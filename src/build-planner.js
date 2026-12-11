/* Build recommendation engine. Editorial mechanic weights, not performance statistics.
 * Data: data/build-rules.json, verified hero pools and recipe graph in data/game.json.
 * This file is bundled before app.js. Functions read game state only at call time.
 */
const BUILD_ROLES = [
 ['hp','armor','regen','mres','control'],
 ['dmg','crit','proc','spell','target'],
 ['area','aoe','proc','spell','control'],
 ['team','heal','mana','mregen','cd'],
 ['control','cd','cast','mana','team']
];
const BUILD_BOOT_NAMES = new Set(['power treads','phase boots','arcane boots','tranquil boots','boots of travel','boots of travel 2','force boots','boots of bearing','treads of ermacor','slippers of the abyss','sabatons of mordiggian'].map(s=>s.replace(/[^a-z0-9]/g,'')));
const BUILD_TEAM_AURAS=new Set(['guardiangreaves','vladmirsoffering','pipeofinsight','crimsonguard','ristulsdevotion','arcanistsarmor','assaultcuirass','bootsofbearing','telescope']);
const BUILD_INTERMEDIATE = new Set(['enchantedquiver','fairystrinket','keenoptic','peltoftheoldwolf','quickeningcharm','vambrace']);
function plannerRules(){return D.buildRules||{heroes:{},souvenirs:{},items:{},labels:{}}}
function featureLabel(key){return plannerRules().labels[key]||key}
function addWeights(weights,features,values,mult=1){
 for(let j=0;j<features.length;j++)weights[features[j]]=(weights[features[j]]||0)+(values[j]||1)*mult;
}
function affixFeatures(label,profile){
 // An affix reinforces an actual play pattern, not a promise of multiplicative stacking.
 const n=String(label).toLowerCase(),out=[];
 if(/перезаряд|заряд|повторн|срабатыван/.test(n))out.push('cd');
 if(/мана|маны|мане/.test(n))out.push('mana','mregen');
 if(/восстановлен.*здоров|регенерац|лечен/.test(n))out.push('heal','regen','hp');
 if(/брон|сопротивлен|барьер/.test(n))out.push('armor','hp');
 if(/скорост.*атак|число атак|доп.*атак/.test(n))out.push('as','proc');
 if(/урон.*атак|критическ|проруб/.test(n))out.push('dmg','crit');
 else if(/урон/.test(n))out.push(profile.style==='attack'?'dmg':'spell');
 if(/дальност/.test(n))out.push('cast','range');
 if(/радиус|область/.test(n))out.push('area','control');
 if(/передвижен/.test(n))out.push('move');
 if(/вампиризм/.test(n))out.push(profile.style==='attack'?'life':'slife');
 if(/силы|к силе/.test(n))out.push('str');
 if(/ловкости|к ловкости/.test(n))out.push('agi');
 if(/интеллект/.test(n))out.push('int');
 return [...new Set(out)];
}
function buildContext(h,pr,p=player(h.id)){
 const rules=plannerRules(),hero=rules.heroes[h.id]||{features:[],targets:[]},main=rules.souvenirs[p.souvenir],weights={};
 const core=main?.features?.length>0;
 addWeights(weights,hero.features,[6,5,4,3,2,1.5],core?.45:1);
 if(core)addWeights(weights,main.features,[11,8,6,4,2.5,1.5]);
 const extras=(p.extraSouvenirs||[]).filter(id=>id!==p.souvenir&&rules.souvenirs[id]);
 for(let id of extras)addWeights(weights,rules.souvenirs[id].features,[3.8,2.8,2,1.2,1.0],Math.min(1,2/Math.max(1,extras.length)));
 const slot=st.heroes.indexOf(h.id),role=slot>=0?st.roles[slot]:undefined;
 if(BUILD_ROLES[role])addWeights(weights,BUILD_ROLES[role],[2.3,1.9,1.5,1.1,.8]);
 addWeights(weights,['hp','move','status'],[1.4,1.2,.8]);
 if((weights.spell||0)>0)weights.magic=Math.min(3,(weights.spell||0)*.30);
 if(h.primaryAttr==='str')addWeights(weights,['str'],[1.8]);
 if(h.primaryAttr==='agi')addWeights(weights,['agi','as'],[1.8,.6]);
 if(h.primaryAttr==='int')addWeights(weights,['int','mana'],[1.8,.6]);
 if(h.primaryAttr==='universal')addWeights(weights,['attr'],[2]);
 const teamOwned=new Set();
 for(let id of st.heroes.slice(0,st.count)){if(id===h.id||!st.players[id])continue;for(let [k,got] of Object.entries(st.players[id].owned||{}))if(got&&k.startsWith('n:'))teamOwned.add(norm(k.slice(2)));}
 let affixes=0,focusAffixes=0;
 for(let [key,got] of Object.entries(p.affixes||{})){
  if(!got)continue;
  const parts=key.split('|');let label='',strength=0;
  if(parts[0]===h.id&&parts.length>=3){
   label=parts.slice(2).join('|');
   const ability=parts[1];
   if(norm(ability)===norm(pr.focus.name)){strength=1.0;focusAffixes++;}
   else strength=.45;
  }else if(parts[0]==='souvenir'){
   const s=SM.get(parts[1]),a=s?.augments?.[Number(parts[2])];
   if(a&&[p.souvenir,...extras].includes(parts[1])){label=a.name;strength=parts[1]===p.souvenir?.9:.45;}
  }
  if(!label)continue;
  const f=affixFeatures(label,pr);if(!f.length)continue;
  affixes++;
  for(let tag of f)weights[tag]=(weights[tag]||0)+strength/f.length;
 }
 const activeSouvenirs=[p.souvenir,...extras].map(id=>SM.get(id)).filter(Boolean);
 const noMana=activeSouvenirs.some(s=>s.name==='Nothl Spear');
 if(noMana){weights.mana=-9;weights.mregen=-9;weights.regen=Math.max(weights.regen||0,11);weights.hp=Math.max(weights.hp||0,8);}
 if(activeSouvenirs.some(s=>s.name==="Gorgon's Gem")){weights.mana=Math.max(weights.mana||0,12);weights.int=Math.max(weights.int||0,10);}
 // Prefer the selected role/ability, but do not penalize a hero for being melee except attack-range items.
 const rank=Object.entries(weights).filter(([,v])=>v>0).sort((a,b)=>b[1]-a[1]).map(([k])=>k);
 return {h,pr,p,weights,rank,heroTargets:(hero.targets||[]).map(norm),souvenirTargets:(main?.targets||[]).map(norm),extraTargets:extras.flatMap(id=>rules.souvenirs[id].targets||[]).map(norm),hasCore:core,noMana,affixes,focusAffixes,role,teamOwned};
}
function traitsFor(i,h){
 const n=norm(i.name),tags=(plannerRules().items[n]||[]).slice();
 if(h.attackType==='melee'&&!['pentaedgedsword','broomhandle'].includes(n))return tags.filter(t=>t!=='range');
 if(h.attackType==='ranged'&&n==='pentaedgedsword')return tags.filter(t=>t!=='range');
 return tags;
}
function matchingTraits(i,ctx,limit=3){
 const tags=traitsFor(i,ctx.h);
 return tags.filter(t=>(ctx.weights[t]||0)>0).sort((a,b)=>ctx.weights[b]-ctx.weights[a]).slice(0,limit);
}
function directFit(i,ctx){
 const tags=traitsFor(i,ctx.h);let values=tags.map(t=>ctx.weights[t]||0).filter(v=>v>0).sort((a,b)=>b-a);
 let score=(values[0]||0)*4.8+(values[1]||0)*2.5+(values[2]||0)*1.25+(values[3]||0)*.45;
 if(ctx.noMana&&tags.some(t=>t==='mana'||t==='mregen')){
  score-=tags.every(t=>t==='mana'||t==='mregen')?50:14;
 }
 if(norm(i.name)==='maskofmadness'&&(ctx.weights.cd||0)>8)score-=20; // silence is costly for active spell builds.
 if(norm(i.name)==='hydrabreath'||norm(i.name)==='hydrasbreath')score-=10; // discrepancy in the source effect, not a safe first priority.
 if(ctx.h.attackType==='melee'&&['dragonlance','ballista','enchantedquiver','hurricanepike'].includes(norm(i.name)))score-=24;
 return Math.max(-25,score);
}
function isRelic(i){return !!i.antique&&!BUILD_INTERMEDIATE.has(norm(i.name))}
function recipeHas(item,name,seen=new Set()){
 if(!item||seen.has(item.name))return false;
 const key=norm(name),next=new Set(seen).add(item.name);
 return (item.recipes||[]).some(r=>r.parts.some(part=>norm(part.name)===key||recipeHas(lookupItem(part.name),name,next)));
}
function otherOwnedBoot(i,p){
 const n=norm(i.name);
 if(!BUILD_BOOT_NAMES.has(n))return false;
 return Object.entries(p.owned||{}).some(([key,got])=>got&&key.startsWith('n:')&&BUILD_BOOT_NAMES.has(norm(key.slice(2)))&&norm(key.slice(2))!==n&&!recipeHas(i,key.slice(2))&&!recipeHas(lookupItem(key.slice(2)),i.name));
}
function isCovered(i,p){
 if(p.owned[invKey(i)])return true;
 // Existing saves are purchased flags, not exact inventory counts. Only avoid clearly redundant lower footwear.
 if(BUILD_BOOT_NAMES.has(norm(i.name))||norm(i.name)==='bootsofspeed'){
  return Object.entries(p.owned||{}).some(([k,v])=>v&&k.startsWith('n:')&&recipeHas(lookupItem(k.slice(2)),i.name));
 }
 return false;
}
function targetRank(i,ctx){
 const n=norm(i.name);
 let score=directFit(i,ctx);
 let priority=ctx.souvenirTargets.indexOf(n);
 if(priority>=0)score+=37-priority*7;
 let hp=ctx.heroTargets.indexOf(n);
 if(hp>=0)score+=ctx.hasCore?6:16-hp*4;
 if(ctx.extraTargets.includes(n))score+=7;
 // Generic Aghanim upgrades have no verified per-souvenir effect in the snapshot; preserve as an alternate.
 if(n==='aghanimsscepter'||n==='aghanimsshard'){
  let recommended=ctx.pr.p[4].split('|').map(norm).includes(n);
  score+=(recommended?8:0);
 }
 if(isRelic(i))score+=5;
 if(BUILD_TEAM_AURAS.has(n)&&ctx.teamOwned.has(n))score-=16;
 if(otherOwnedBoot(i,ctx.p))score-=38;
 if(BUILD_BOOT_NAMES.has(n)&&!isRelic(i))score-=7;
 // Make progress matter, but not so much that a mistaken purchase dictates the build.
 if(i.recipes?.length&&i.cost>0&&!isCovered(i,ctx.p)){
  const remain=remainingCost(i,ctx.p);
  if(Number.isFinite(remain))score+=Math.min(27,Math.max(0,(i.cost-remain)/i.cost)*31);
 }
 if(i.cost<=shopCap(st.round)&&i.cost>0&&i.cost<=ctx.p.gold)score+=3;
 return score;
}
function itemRank(i,h,pr){return targetRank(i,buildContext(h,pr,player(h.id)))}
function queue(h,pr,ctx=buildContext(h,pr,player(h.id))){
 return [...CATALOG.values()].filter(i=>permitted(h,i)&&i.cost>0&&(i.recipes?.length||D.items.some(d=>d.name===i.name))&&!(BUILD_INTERMEDIATE.has(norm(i.name))))
  .map(i=>({i,score:targetRank(i,ctx)})).filter(x=>x.score>=15)
  .sort((a,b)=>b.score-a.score||a.i.cost-b.i.cost||a.i.name.localeCompare(b.i.name)).map(x=>x.i);
}
function rankNextTargets(h,pr,p,cap,ctx=buildContext(h,pr,p)){
 const q=queue(h,pr,ctx).filter(i=>!isCovered(i,p)&&!otherOwnedBoot(i,p));
 if(!q.length)return [];
 const out=[q[0]],main=q[0];
 // Immediate attainable upgrade: prefer the current recipe path; otherwise an independently useful item.
 const near=q.find(i=>i!==main&&i.cost<=cap&&recipeHas(main,i.name))||
  q.find(i=>i!==main&&i.cost<=cap&&(!p.gold||fullPrice(i.cost,p)<=p.gold))||
  q.find(i=>i!==main&&i.cost<=cap);
 if(near)out.push(near);
 let alternate=q.find(i=>!out.includes(i)&&!out.some(t=>recipeHas(t,i.name)||recipeHas(i,t.name))&&isRelic(i))||
  q.find(i=>!out.includes(i)&&!out.some(t=>recipeHas(t,i.name)||recipeHas(i,t.name)));
 if(alternate)out.push(alternate);
 while(out.length<3&&out.length<q.length){let it=q.find(i=>!out.includes(i));if(!it)break;out.push(it)}
 return out;
}
function shoppingCandidates(h,pr,p,cap,ctx=buildContext(h,pr,p)){
 const q=queue(h,pr,ctx).filter(i=>!isCovered(i,p)),base=heroBase(h),rows=new Map();
 const fit=(i)=>directFit(i,ctx);
 const candidates=rankNextTargets(h,pr,p,cap,ctx),mainNames=new Set(candidates.map(i=>i.name));
 function add(i,score,reason,path=[],cost=i?.cost,target=null){
  if(!i||!Number.isFinite(cost)||cost<=0||cost>cap||!permitted(h,i)||isCovered(i,p))return;
  if(otherOwnedBoot(i,p))score-=38;
  if(ctx.noMana&&traitsFor(i,h).every(t=>['mana','mregen'].includes(t)))score-=32;
  const direct=fit(i); let row=rows.get(i.name);
  if(!row){row={...i,cost,score,why:reason,paths:[],targetName:target?.name||'',owned:false};rows.set(i.name,row)}
  if(score>row.score){row.score=score;row.why=reason;row.cost=cost;row.targetName=target?.name||'';row.bestPath=path}
  if(path.length&&!row.paths.some(x=>x.join(' → ')===path.join(' → ')))row.paths.push(path);
 }
 function remRecipe(r,p){return (r.recipe||0)+(r.parts||[]).reduce((sum,part)=>sum+(lookupItem(part.name)?remainingCost(lookupItem(part.name),p):part.cost||0),0)}
 function walk(item,target,score,path=[],seen=new Set()){
  if(!item||seen.has(item.name)||isCovered(item,p)||path.length>6)return;
  const next=new Set(seen).add(item.name);
  let recipes=(item.recipes||[]).slice().sort((a,b)=>remRecipe(a,p)-remRecipe(b,p));
  const best=recipes.length?remRecipe(recipes[0],p):0;
  for(const r of recipes){
   const penalty=Math.min(10,Math.max(0,remRecipe(r,p)-best)/500);
   for(const part of r.parts||[]){
    const m=lookupItem(part.name);if(!m)continue;
    const chain=[...path,item.name],route=[...chain].reverse();
    const direct=fit(m),invest=remainingCost(item,p)<item.cost?7:0;
    const stage=st.round<=3&&m.cost<=1000?4:0;
    // Reward a useful component now, not just the expensive final target.
    const value=score*.42+direct*.80+invest+stage-penalty-(chain.length-1)*3;
    add(m,value,mainNames.has(target.name)?'Компонент маршрута':'Другая ветка сборки',route,part.cost,target);
    walk(m,target,score-3-penalty,chain,next);
   }
  }
 }
 for(const [idx,t] of q.entries()){
  const score=targetRank(t,ctx),direct=fit(t),main=mainNames.has(t.name);
  const immediate=st.round<=3&&t.cost<=1200?10:0;
  add(t,score*.50+direct*.62+immediate+(main?5:0),main?'Основной маршрут':'Готовая альтернатива',[],t.cost,t);
  // Early components are useful even for final relics above the shop cap.
  walk(t,t,score+(main?12:0)-Math.min(12,idx*.25));
 }
 // Preserve the entire verified base pool as fallback. Score actual attributes, not the previous four template lists.
 for(const name of base){
  const i=CATALOG.get(name);if(i)add(i,fit(i)*.88+14,'Самостоятельный бюджетный вариант',[],i.cost,null);
 }
 for(const row of rows.values()){
  if(row.bestPath?.length)row.paths=[row.bestPath,...row.paths.filter(x=>x.join(' → ')!==row.bestPath.join(' → '))];
  else if(row.targetName){const idx=row.paths.findIndex(x=>x[x.length-1]===row.targetName);if(idx>0)row.paths.unshift(...row.paths.splice(idx,1));}
  if(!row.targetName&&row.paths.length){row.targetName=row.paths[0][row.paths[0].length-1];}
 }
 return [...rows.values()].sort((a,b)=>b.score-a.score||a.cost-b.cost||a.name.localeCompare(b.name));
}
function itemWhy(i,pr){
 let h=pr.h||HM.get(st.heroes[st.active]); if(!h)return i.text||'Проверьте эффект предмета в игре.';
 const ctx=pr.buildContext||buildContext(h,pr,player(h.id)),traits=matchingTraits(i,ctx,3).map(featureLabel);
 let reason=traits.length?'Полезные для маршрута свойства: '+traits.join(', ')+'.':'Альтернативный предмет из пула героя; сравните фактический эффект и примочку.';
 if(i.targetName&&norm(i.targetName)!==norm(i.name))reason+=' Это часть пути к '+i.targetName+'.';
 if(norm(i.name)==='aghanimsscepter'||norm(i.name)==='aghanimsshard')reason+=' Конкретное улучшение способности этим предметом в снимке не подтверждено: проверьте подсказку в клиенте.';
 if(otherOwnedBoot(i,ctx.p))reason+=' Уже есть другая обувь: не дублируйте её без причины.';
 if(BUILD_TEAM_AURAS.has(norm(i.name))&&ctx.teamOwned.has(norm(i.name)))reason+=' У союзника уже отмечен этот командный предмет: согласуйте покупку.';
 return reason;
}
function plannerSummary(h,pr,p,cap,ctx,rows){
 const route=rankNextTargets(h,pr,p,cap,ctx);
 const primary=ctx.rank.slice(0,4).map(featureLabel).join(' · ');
 const main=SM.get(p.souvenir);
 const source=main?'Под сувенир '+main.name:'Базовый план '+h.name;
 const role=ctx.role>=0?R[ctx.role]:'роль не выбрана';
 const routeCards=route.map((i,j)=>{
  let ownedCost=remainingCost(i,p),advanced=ctx.p.owned&&i.cost>ownedCost;
  let parts=rows.filter(m=>m.targetName===i.name||(m.paths||[]).some(x=>x[x.length-1]===i.name)).slice(0,3);
  let tag=j===0?'Главная цель':j===1&&i.cost<=cap?'Ближайшее улучшение':'Другой путь';
  const props=matchingTraits(i,ctx,3).map(featureLabel).join(' · ');
  return '<div class="planner-route"><div class="cardline">'+icon(i.icon,i.name,'item')+'<div class="grow"><div class="planner-tag">'+esc(tag)+(isRelic(i)?' · реликвия':'')+'</div><b>'+esc(i.name)+'</b><p class="micro muted">'+esc(props||'Проверяй эффект в игре')+'</p><small>'+esc((Number.isFinite(ownedCost)?ownedCost:i.cost).toLocaleString('ru-RU'))+' ◈'+(advanced?' осталось по отметкам':' цель по цене')+(i.cost>cap?' · ещё не входит в потолок лавки':'')+'</small></div></div>'+(parts.length?'<div class="planner-parts"><span>Ищи сейчас:</span>'+parts.map(m=>'<span>'+icon(m.icon,m.name,'tiny')+' '+esc(m.name)+'</span>').join('')+'</div>':'')+'</div>';
 });
 const nearVisible=route[1]&&route[1].cost<=cap; const visibleCount=nearVisible?2:1; const routes=routeCards.slice(0,visibleCount).join('')+(routeCards.length>visibleCount?'<details class="planner-alts space"><summary>Другие целевые ветки ('+(routeCards.length-visibleCount)+')</summary>'+routeCards.slice(visibleCount).join('')+'</details>':'');
 return '<div class="planner-box space"><div class="planner-kicker">ПЛАН СБОРКИ · '+esc(role)+'</div><h4>'+esc(source)+'</h4><p class="micro planner-priority">'+esc(primary)+'</p>'+(main?'<details class="planner-souvenir"><summary class="micro">Эффект выбранного сувенира</summary><p class="micro muted">'+esc(main.text)+'</p></details>':'<p class="micro muted">Сувенир ещё не отмечен: показываем маршрут героя и роли.</p>')+(ctx.affixes?'<p class="micro muted">Учтено отмеченных примочек с распознанными механиками: '+ctx.affixes+'.</p>':'')+'<div class="planner-routes">'+routes+'</div><p class="micro muted">Цели подбираются по механикам, не по винрейту. Покупайте из того, что реально выпало; ранние компоненты ведут к этим или другим подходящим целям.</p></div>';
}
