
'use strict';
const {seq,shuffle,pick,dateKey,offset,toDate,streak,catalog,questions,ids,types,categories,taskTime,stage,choiceOrder,baseId,itemType,unitIds,lesson,checkpoint,schedule,due,defaults,doneCount,firstOpen,restore}=Koto;
const $=selector=>document.querySelector(selector), app=$('#app'), panel=$('#panel');
const html=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const icon=(name,size=20,extra='')=>`<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" class="ic ${extra}" aria-hidden="true">${ICONS[name]||''}</svg>`;
const art=(i,extra='')=>`<span aria-hidden="true" class="art art-${i} ${extra}"></span>`;
const jp=s=>`<span lang="ja">${html(s)}</span>`;
const monthday=(date,opts={month:'short',day:'numeric'})=>date.toLocaleDateString('en-US',opts);
const saved=id=>state.saved.includes(id);
const ib=(action,label,ic,cls='',val='',size=20)=>`<button class="ib ${cls}" data-act="${action}" data-val="${html(val)}" type="button" aria-label="${html(label)}" title="${html(label)}">${icon(ic,size)}</button>`;
const book=id=>`<button class="ib book" aria-pressed="${saved(id)}" aria-label="${saved(id)?'Remove bookmark':'Bookmark'}" title="${saved(id)?'Remove bookmark':'Bookmark'}" data-act="bookmark" data-val="${id}">${icon('Bookmark',21)}</button>`;
const audio=(txt,label='Listen in Japanese',cls='')=>`<button class="ib audio ${cls}" data-act="audio" data-val="${html(txt)}" aria-label="${label}" title="${label}">${icon('Volume2',20)}</button>`;
const button=(label,act,val='',cls='btn',ic='')=>`<button type="button" class="${cls}" data-act="${act}" data-val="${html(val)}">${ic?icon(ic,18):''}${html(label)}</button>`;
const lineProgress=(percent,cls='')=>`<div class="meter ${cls}"><div style="width:${Math.min(100,Math.max(0,percent))}%"></div></div>`;
const options=(arr,v)=>arr.map(([id,name])=>`<option value="${html(id)}" ${id==v?'selected':''}>${html(name)}</option>`).join('');
const duration=secs=>`${Math.floor(secs/60)}:${String(secs%60).padStart(2,'0')}`;
const percentage=(a,b)=>b?Math.round(100*a/b)+'%':'—';
const pages=[['today','Today','Sun'],['plan','Study plan','Map'],['practice','Practice','Layers'],['progress','Progress','ChartNoAxesColumn']];
const key='koto.n3.v1:'+location.pathname.replace(/index\.html$/,'');
let timerToast,available=true, offlineReady=false, cacheIssue=false, nextDue=Infinity;
function toast(message,time=3400){
  const el=$('#notice');clearTimeout(timerToast);
  el.textContent=message;el.hidden=false;
  if(panel.open)panel.append(el);else document.body.append(el);
  timerToast=setTimeout(()=>{el.hidden=true},time);
}
function loadState(){
  try{
    const x=JSON.parse(localStorage.getItem(key));
    if(x?.version===1)return {...defaults(),...x};
  }catch{available=false}
  return defaults();
}
let state=loadState();
function save(){
  try{localStorage.setItem(key,JSON.stringify(state));available=true}
  catch{available=false;toast('Storage unavailable. Export a backup before leaving.',6000)}
}
const log=()=>state.log[dateKey()]??={seconds:0,actions:0,lessons:0};
function action(){log().actions++;save()}
function setDay(d){
  state.day=Math.max(0,Math.min(89,d));state.daySet=dateKey();save();
}
function rollDay(){
  if(doneCount(state,state.day)===5&&state.daySet<dateKey()&&state.day<89){
    const next=seq(90).find(i=>i>state.day&&doneCount(state,i)<5);
    if(next!==undefined)setDay(next);
  }
}
let route='',week=Math.floor(state.day/7), viewDate=dateKey(), focus=null, result=null, lastActive=0,lastTick=0;
let libraryMode='All', libraryQuery='', librarySize=30, onlySaved=false;
let activeRun=null, flipped=false, pendingImport=null;
let currentSpeech=null,record=null,micId=0,clip=null,activeStream=null;
const active=()=>state.sessions[activeRun];
const dayKey=(d,t)=>d+'-'+t;
const ongoing=(d,t)=>state.sessions[dayKey(d,t)];
const blocks=d=>[
  ['15 words · 1 kanji',WORDS[d][0]],
  [GRAMMAR[d][0],GRAMMAR[d][1]],
  [READING[d][0],''],
  [SCENES[d][0],''],
  ['Respond & shadow','']
];
function header(){
  return `<header><div class="wrap head-in">
    <a class="logo" href="#today" aria-label="Koto home"><img alt="" width="45" height="45" src="./assets/crane.png">Koto</a>
    <nav aria-label="Main">${pages.map(([id,name,ic])=>`<a href="#${id}" ${route===id||id==='practice'&&route==='library'?'aria-current="page"':''}>${icon(ic,20)}${name}</a>`).join('')}</nav>
    <div class="head-fns">
      <button class="flame" data-act="streak" title="Study streak">${icon('Flame',21)}<span>${streak(state.log)} day${streak(state.log)===1?'':'s'}</span></button>
      <span class="separator"></span>${ib('settings','Settings','Settings','', '',22)}
    </div>
  </div></header>`;
}
function showPanel(title,body,cls=''){
  if(!panel.open)focus=document.activeElement;
  if($('#notice')?.closest('dialog'))document.body.append($('#notice'));
  panel.className=cls;
  panel.innerHTML=`<div class="panel-head"><h2 id="panelTitle">${html(title)}</h2>${ib('close','Close','X')}</div><div class="panel-body">${body}</div>`;
  if(!panel.open)panel.showModal();panel.scrollTop=0;
  document.body.classList.add('no-scroll');
}
function closePanel(){
  if($('#notice')?.closest('dialog'))document.body.append($('#notice'));
  if(panel.open)panel.close();
  document.body.classList.remove('no-scroll');
  if(focus?.isConnected)focus.focus({preventScroll:true});focus=null;
}
panel.addEventListener('cancel',e=>{e.preventDefault();closePanel()});
panel.addEventListener('click',e=>{
  if(e.target!==panel)return;
  const r=panel.getBoundingClientRect();
  if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)closePanel();
});
function weekStrip(){
  const now=new Date(),begin=offset(-((now.getDay()+6)%7)),end=offset(6,begin);
  const summary=begin.getMonth()===end.getMonth()?monthday(begin)+' – '+end.getDate():monthday(begin)+' – '+monthday(end);
  return `<section class="weekbox card">
      <div class="split"><h3>This week</h3><button class="softlink" data-act="weekstats">${icon('CalendarDays',16)}${summary}</button></div>
      <div class="weekdays">${seq(7).map(i=>{
        const day=offset(i,begin),key=dateKey(day),today=key===dateKey(),has=state.log[key]?.actions;
        return `<button class="weekday ${today?'current':''} ${has?'studied':''}" data-act="daystats" data-val="${key}" aria-label="${monthday(day,{weekday:'long',month:'long',day:'numeric'})}${has?', studied':''}" ${today?'aria-current="date"':''}><span>${['M','T','W','T','F','S','S'][i]}</span><b>${day.getDate()}</b></button>`
      }).join('')}</div>
      <div class="split goalrow"><span>${icon('Clock',16)} Study time</span><button data-act="settings" class="softlink"><strong>${Math.floor((state.log[dateKey()]?.seconds||0)/60)}</strong> / ${state.goal} min today</button></div>
      ${lineProgress((state.log[dateKey()]?.seconds||0)/(state.goal*0.6))}
    </section>`;
}
function spotlight(d){
  const k=KANJI[d];
  return `<section class="spot card"><div class="split"><h3>Kanji of the day</h3>${book('k'+d)}</div>
    <button class="feature-kanji" data-act="detail" data-val="k${d}">${jp(k[0])}<strong>${html(k[1])}</strong></button>
    <div class="example"><button data-act="detail" data-val="k${d}">${jp(k[4])} <small lang="ja">${k[5]}</small></button>${audio(k[5],'Hear '+k[4])}</div>
    <button class="text-link" data-act="detail" data-val="k${d}">View readings</button></section>`;
}
function lessonList(d,small=false){
  const info=blocks(d);
  return `<div class="lessons ${small?'mini':''}">${types.map((title,i)=>{
    const k=dayKey(d,i),done=state.done[k],hold=state.sessions[k];
    return `<button class="lesson" data-act="lesson" data-val="${k}">
      ${art(i)}<span class="lessonname"><b>${title}</b><span ${i===1?'lang="ja"':''}>${hold?(done?'Reviewing · ':'In progress · '):''}${html(info[i][0])}</span></span>
      <span class="length">${done?`<span class="completed">${icon('CircleCheck',19)} Done</span>`:`${icon('Clock',15)} ${taskTime[i]} min`}</span>${icon('ChevronRight',18)}
    </button>`;
  }).join('')}</div>`;
}
function todayPage(){
  rollDay();
  const d=state.day,n=doneCount(state,d), all=n===5,ready=due(state).length, h=new Date().getHours();
  nextDue=Object.values(state.cards).reduce((min,c)=>c.due>Date.now()?Math.min(min,c.due):min,Infinity);
  const greet=h>=4&&h<=10?'おはよう':h>=17||h<4?'こんばんは':'こんにちは';
  const cname=state.name.trim();
  const buttonTitle=all?(d===89?'View progress':'Start next day'):n>0||seq(5).some(i=>ongoing(d,i))?'Continue studying':'Start studying';
  return `<section class="hero">
    <div class="hero-inner">
      <div class="kicker"><span class="jflag"></span> JLPT N3 <i></i> Day ${d+1} of 90</div>
      <h1 lang="ja" class="${cname?'withname':''}">${greet}${cname?'、'+html(cname):''}<em>。</em></h1>
      <div class="hero-topic">${html(WORDS[d][0])}<span>·</span>${5-n} lesson${n===4?'':'s'} ${n===0?'today':'left'}</div>
      <button class="btn accent start" data-act="start">${icon(all?'Check':'Play',17,all?'':'fill')}${buttonTitle}</button>
    </div>
  </section>
  <div class="dash">
    <div class="today-col">
      ${ready?`<button class="review-call" data-act="due">${icon('RefreshCcw',21)}<b>${ready} ${ready===1?'card':'cards'} due for review</b>${icon('ChevronRight',17)}</button>`:''}
      <div class="split lessons-head"><h2>Today’s lessons</h2><span class="mini-progress"><b>${n} / 5</b> completed ${lineProgress(n*20)}</span></div>
      ${lessonList(d)}
      ${(d%7===6||d===89)?checkpointCall(Math.floor(d/7)):''}
    </div>
    <aside>${weekStrip()}${spotlight(d)}</aside>
  </div>`;
}


const weekDays=w=>seq(Math.min(7,90-w*7),w*7);
const checkpointName=w=>w===-1?'N3 practice test':`Week ${w+1} check`;
function checkpointCall(w){
  const past=state.history.find(h=>h.title===checkpointName(w)),resuming=state.sessions['test'+w];
  return `<button data-act="testInfo" data-val="${w}" class="checkpoint card">${art(5)}<span><b>${checkpointName(w)}</b><small>${past?'Last score '+past.yes+'/'+past.n+' · ':''}${resuming?'Resume test':'15 questions · 15 min'}</small></span>${icon('ChevronRight',20)}</button>`;
}
const pageHead=(title,copy='',right='')=>`<div class="pagehead split"><div><h1>${html(title)}</h1>${copy?`<p>${html(copy)}</p>`:''}</div>${right}</div>`;
const totalDays=()=>seq(90).filter(d=>doneCount(state,d)===5).length;
function planPage(){
  const dates=weekDays(week);
  return `${pageHead('Study plan',totalDays()+' of 90 days complete',button('Current day','curr','','btn white','Target'))}
    <div class="plan-layout"><div class="plan-left">
    <div class="card choose-week">${seq(13).map(i=>{
      const days=weekDays(i),n=days.filter(d=>doneCount(state,d)===5).length;
      return `<button data-act="week" data-val="${i}" class="${week===i?'selected':''}">
       <span>Week ${i+1}</span><small>${n===days.length?icon('CircleCheck',16):'Days '+(days[0]+1)+'–'+(days.at(-1)+1)}</small></button>`;
    }).join('')}</div>
    <label class="mobile-week">Choose week<select id="week-picker">${options(seq(13).map(i=>[i,'Week '+(i+1)+'  ·  Days '+(i*7+1)+'–'+Math.min(90,(i+1)*7)]),week)}</select></label></div>
    <section><div class="split week-title"><h2>Week ${week+1}</h2><div>${week?ib('week','Previous week','ChevronLeft','',week-1):''}${week<12?ib('week','Next week','ChevronRight','',week+1):''}</div></div>
    <div class="card plan-list">${dates.map(d=>{
      const g=GRAMMAR[d],n=doneCount(state,d),curr=state.day===d;
      return `<button class="planday ${curr?'current':''}" data-act="day" data-val="${d}">
        <span class="day-no">${n===5?icon('Check',23):String(d+1).padStart(2,'0')}</span>
        <span class="lessonname"><b>${html(WORDS[d][0])}${curr?'<span class="current-label">Current</span>':''}</b><span>${stage(d)} · ${jp(g[0])}</span></span>
        <span class="plancount">${n}/5</span>${icon('ChevronRight',18)}</button>`;
    }).join('')}</div>
    ${checkpointCall(week)}</section></div>`;
}
function dayPanel(d){
  showPanel('Day '+(d+1)+' · '+WORDS[d][0],`<p class="subtle">${stage(d)} · ${doneCount(state,d)} of 5 complete</p>
   ${lessonList(d,true)}
   ${d!==state.day?button('Make this my current day','setDay',d,'btn accent full','CalendarDays'):button('Open today','setDay',d,'btn accent full','Sun')}`);
}
const supportedReplies=()=>Object.keys(state.replies).filter(id=>state.replies[id]===0);
function practicePage(){
  const count=due(state).length, missed=Object.keys(state.errors).length, stars=state.saved.length;
  const tile=(i,act,title,sub,extra='')=>`<button class="card prac" data-act="${act}" data-val="${extra}">${icon(i,23)}<span><b>${title}</b><small>${html(sub)}</small></span>${icon('ChevronRight',18)}</button>`;
  const paused=state.sessions.drill;
  return `${pageHead('Practice','Choose a drill or take a timed check.',button('Library','library','','btn white','Search'))}
  ${paused?`<button class="review-call" data-act="resume" data-val="drill">${icon('Play',18)}<b>Resume ${html(paused.title)} · ${paused.at+1}/${paused.items.length}</b>${icon('ChevronRight',17)}</button>`:''}
  ${supportedReplies().length?`<button class="review-call" data-act="repeatReplies">${icon('Mic',18)}<b>Retry speaking without hints · ${supportedReplies().length}</b>${icon('ChevronRight',17)}</button>`:''}
  <div class="practicegrid">
   ${tile('RefreshCcw','due','Spaced review',count?count+(count===1?' card due':' cards due'):'Review your schedule')}
   ${tile('NotebookPen','mistakes','Mistake review',missed+' to retry')}
   ${tile('Bookmark','saved','Bookmarks',stars+' saved items')}
  </div>
  <div class="practicecols"><div>
   <h2>Skill drills</h2>
   <div class="lessons">${['Vocabulary','Grammar','Reading','Listening','Speaking','Kanji readings'].map((t,i)=>
    `<button class="lesson" data-act="drill" data-val="${i}">${art(i)}<span class="lessonname"><b>${t}</b><span>${['Recall, recognition or Japanese production','Fill the gap in a sentence','Read for details and inference','Catch the key information','Respond, record and shadow','Read compounds in kana'][i]}</span></span>${icon('ChevronRight',18)}</button>`).join('')}</div>
   </div><div class="exam-col">
   <h2>Timed practice</h2>
   ${checkpointCall(-1)}${checkpointCall(Math.floor(state.day/7))}
   <section class="card note"><h3>Official N3 practice</h3>
   <p>Use an official workbook to check your pacing. For extra listening, try the Japan Foundation’s recorded conversations.</p>
   <a href="https://www.jlpt.jp/e/samples/sampleindex.html" target="_blank" rel="noopener" class="text-link">JLPT workbooks ${icon('ExternalLink',15)}</a>
   <a href="https://www.irodori.jpf.go.jp/en/pre-intermediate/pdf.html" target="_blank" rel="noopener" class="text-link">Irodori audio ${icon('ExternalLink',15)}</a>
   </section></div></div>`;
}
const scopeRows=()=>[[0,'Current day'],[1,'Through my current day'],[2,'Days 1–20 · N4 foundations'],[3,'Days 21–60 · Bridge to N3'],[4,'Days 61–90 · N3 practice'],[5,'All 90 days']];
function drillPanel(i){
  const name=[...types,'Kanji readings'][i];
  showPanel(name,`<label>Study range<select id="scope">${options(scopeRows(),1)}</select></label>
  ${i===0?`<label>Practice mode<select id="drill-mode">${options([['F','Recall with flashcards'],['v','Choose the meaning'],['e','Find the Japanese word'],['h','Choose the reading']], 'v')}</select></label>`:''}
  <label>Maximum items<select id="size">${options([1,3,5,10,15,20,30].map(n=>[n,n+' item'+(n===1?'':'s')]),[0,5].includes(i)?10:3)}</select></label>
  <p class="subtle">Each drill samples available items without repeats. Daily lesson completion is tracked separately.</p>
  ${button('Start practice','goDrill',i,'btn accent full','Play')}`);
}
function goDrill(i){
  const from=+$('#scope').value,limit=+$('#size').value;
  const days=[ [state.day],seq(state.day+1),seq(20),seq(40,20),seq(30,60),seq(90)][from];
  const keys=i===0?days.flatMap(unitIds).map(v=>$('#drill-mode').value==='F'?'F'+v:$('#drill-mode').value+v.slice(1)).filter(Koto.validItem):days.map(d=>'vgrlsk'[i]+d);
  if(!keys.length){toast('No matching cards here. Choose a wider range.');return}
  createRun('drill',[...types,'Kanji readings'][i],pick(keys,limit));
}
function libraryPage(){
  return `${pageHead('Study library','Search Japanese, kana or English.',button(onlySaved?'All items':'Bookmarks','toggleSaved','','btn white','Bookmark'))}
   <div class="filters"><label class="search">${icon('Search',20)}<input id="search" type="search" aria-label="Search library" autocomplete="off" placeholder="Search terms and lessons" value="${html(libraryQuery)}"></label>
   <select id="libmode" aria-label="Category">${options(['All',...categories].map(x=>[x,x==='All'?'All skills':x]),libraryMode)}</select></div>
   <div id="items">${filteredLibrary()}</div>`;
}
function libraryIds(){
  const str=libraryQuery.toLowerCase().trim().normalize('NFKC');
  return (onlySaved?state.saved:ids).filter(k=>{
    const x=catalog[k];return (libraryMode==='All'||categories[x.kind]===libraryMode)&&(!str||[x.term,x.sense,x.say,x.sub].join(' ').toLowerCase().normalize('NFKC').includes(str));
  });
}
function filteredLibrary(){
  const all=libraryIds(),cardCount=all.filter(k=>catalog[k].kind<=2).length;
  return `<div class="split libtop"><p>${onlySaved?'Bookmarks · ':''}${all.length.toLocaleString()} result${all.length===1?'':'s'}</p>${cardCount?button('Study '+Math.min(cardCount,20)+(cardCount===1?' card':' cards'),'libStudy','','text-link','Layers'):''}</div>
    ${all.length?`<div class="card liblist">${all.slice(0,librarySize).map(id=>{
      const x=catalog[id];
      return `<div class="librow"><button data-act="detail" data-val="${id}"><span><b ${x.kind<3?'lang="ja"':''}>${html(x.term)}</b> ${x.kind===0&&x.say!==x.term?`<span lang="ja">${html(x.say)}</span>`:''}</span><span>${html(x.sense)}</span><small>${categories[x.kind]} · Day ${x.d+1}</small></button>${book(id)}</div>`;
    }).join('')}</div>${all.length>librarySize?button('Load more','more','','btn white center'):''}`:
    blank(onlySaved?'No matches in your bookmarks':'No results',onlySaved?'Tap the bookmark icon on a card to keep it here, or adjust your search.':'Try a shorter word or switch the skill filter.')}`;
}
function blank(title,copy){return `<div class="card blank">${art(5)}<h3>${html(title)}</h3><p>${html(copy)}</p></div>`}
function detail(id){
  const x=catalog[id],d=x.d;
  showPanel(categories[x.kind]+' · Day '+(d+1),`
   <div class="split detailtop"><h2 ${x.kind<3?'lang="ja"':''}>${html(x.term)}</h2><div>${audio(x.say)}${book(id)}</div></div>
   ${x.kind===0?`<p class="v-read">${jp(x.say)}</p><h3>${html(x.sense)}</h3><p>${html(x.sub)}</p>`:x.kind===1?kanjiInfo(d):x.kind===2?grammarInfo(d):x.kind===3?`<p class="jptext" lang="ja">${html(x.sub)}</p>`:x.kind===4?`<p class="jptext" lang="ja">${html(SCENES[d][1])}</p>`:`<p>${html(x.sense)}</p><p class="jptext" lang="ja">${html(x.say)}</p>`}
   ${button(x.kind<3?'Practice card':'Start exercise','single',id,'btn accent full','Play')}`);
}


function statsRow(title,value,caption=''){
  return `<div class="metric"><small>${html(title)}</small><strong>${html(value)}</strong><small>${html(caption)}</small></div>`;
}
function progressPage(){
  const reports=Object.values(state.log),days=totalDays(), nLearned=Object.keys(state.cards).filter(k=>k.startsWith('v')).length;
  const secs=reports.reduce((s,x)=>s+x.seconds,0);
  const pending=Object.keys(state.errors).length;
  const responses=Object.values(state.replies), solo=responses.filter(Boolean).length;
  const detailStats=state.stats.slice(0,5).map((v,i)=>({title:categories[i],yes:v[0],n:v[1],i})).sort((a,b)=>(a.n?a.yes/a.n:2)-(b.n?b.yes/b.n:2));
  return `${pageHead('Progress','Your activity on this device.',button('Backup','settings','','btn white','Download'))}
    <div class="card metrics">
     ${statsRow('Days complete',days+' / 90',Object.keys(state.done).length+' of 450 lessons')}
     ${statsRow('Time studied',Math.floor(secs/3600)+'h '+Math.floor(secs%3600/60)+'m',reports.filter(x=>x.actions).length+' active days')}
     ${statsRow('Words reviewed',nLearned.toLocaleString(),'1,350 in the course')}
     ${statsRow('Current streak',streak(state.log)+(streak(state.log)===1?' day':' days'),due(state).length+(due(state).length===1?' card due':' cards due'))}
    </div>
    <div class="practicecols progress">
     <div><section class="card padded">
      <div class="split"><h2>90-day journey</h2>${button('Study plan','go','plan','text-link')}</div>
      <div class="heat">${seq(90).map(d=>{
        const n=doneCount(state,d);
        return `<button title="Day ${d+1} · ${n}/5" aria-label="Day ${d+1}, ${n} of 5 complete" data-act="day" data-val="${d}" class="${n===5?'finished':n?'some':''} ${d===state.day?'this':''}">${d+1}</button>`;
      }).join('')}</div>
      <div class="legend"><span>Not started</span><span>In progress</span><span>Complete</span></div>
     </section>
     <section class="card padded"><h2>Test history</h2>
      ${state.history.length?state.history.slice(0,20).map(h=>`<div class="report split"><span>${html(h.title)}<small>${monthday(toDate(h.day))} · ${h.help} assisted</small></span><b>${h.yes} / ${h.n}</b></div>`).join(''):`<p>Take a timed check to see your first result here.</p>`}
      ${button('Choose a test','go','practice','text-link','Timer')}</section>
     </div><div>
     <section class="card padded"><h2>Quiz accuracy</h2>
      ${detailStats.map(s=>`<div class="skill"><div class="split"><b>${s.title}</b><span>${s.yes} / ${s.n} · ${percentage(s.yes,s.n)}</span></div>${lineProgress(s.n?s.yes*100/s.n:0)}</div>`).join('')}
      <p class="subtle">Includes unassisted answers and test timeouts. Flashcard ratings, speaking and listening with the transcript are excluded.</p>
      ${pending?button('Retry '+pending+' missed items','mistakes','','btn accent full','RefreshCcw'):button('Practice a skill','go','practice','btn white full','Layers')}
     </section>
     <section class="card padded"><h2>Speaking confidence</h2>
      <div class="skill"><div class="split"><b>Replied unaided</b><span>${solo} / ${responses.length} tried</span></div>${lineProgress(solo*100/(responses.length||1))}</div>
      <p class="subtle">Your latest self-rating for each situation. Try answering without reading the sample, then change one detail and try again.</p>
      ${supportedReplies().length?button('Retry with no hints · '+supportedReplies().length,'repeatReplies','','btn white full','Mic'):button('Practice speaking','drill',4,'btn white full','Mic')}
     </section>${weekStrip()}</div></div>`;
}
function weekStats(key){
  const single=!!key,dates=single?[key]:seq(7).map(i=>dateKey(offset(i-((new Date().getDay()+6)%7))));
  showPanel(single?monthday(toDate(key),{weekday:'long',month:'long',day:'numeric'}):'This week',dates.map(date=>{
    const x=state.log[date]||{seconds:0,lessons:0,actions:0};
    return `<div class="report"><div class="split"><b>${monthday(toDate(date),{weekday:'short',day:'numeric',month:'short'})}</b><span>${Math.floor(x.seconds/60)} min · ${x.lessons} lesson${x.lessons===1?'':'s'}</span></div>${lineProgress(x.seconds/(state.goal*.6))}</div>`;
  }).join('')+`<p>Study time counts active time in lessons and drills. Submit an answer, rate a card or finish speaking to log a streak day.</p>${button('View progress','go','progress','btn white full')}`);
}
function statusText(){
  return offlineReady?'Lessons cached for offline use':cacheIssue?'Cache unavailable here. Use HTTPS or localhost and try again.':'Checking offline cache…';
}
function settings(){
  showPanel('Settings',`
  <div class="field"><label for="prefName">Name in greeting</label><input id="prefName" type="text" maxlength="16" placeholder="Optional" autocomplete="off" value="${html(state.name)}"></div>
  <div class="pair"><label>Daily goal<select id="goal">${options([15,30,45,60,75,90,120].map(n=>[n,n+' min']),state.goal)}</select></label>
   <label>Speech speed<select id="speed">${speedOptions()}</select></label></div>
  <button class="text-link" data-act="audio" data-val="こんにちは。今日も日本語を練習しましょう。">${icon('Volume2',18)} Test Japanese voice</button>
  <p class="subtle">Speech uses your device’s Japanese voice. Install one for offline audio. Recordings stay in memory until you leave the exercise.</p>
  <div class="setting-part"><h3>Installation & offline use</h3>
    <p class="status" data-status>${statusText()}</p>
    <p>Open this address in Safari. Choose Share, then Add to Home Screen. Turn on Open as Web App and tap Add. Open the icon online once and check this status before going offline.</p>
    ${button('Check offline cache','cache','','text-link','RefreshCcw')}
  </div>
  <div class="setting-part"><h3>Progress backup</h3>
    <p>Progress stays in this browser or installed app. Export before clearing site data, switching devices or changing web addresses. Backups exclude recordings and unfinished exercise screens.</p>
    <div class="pair">${button('Export','export','','btn white','Download')}${button('Import','import','','btn white','Upload')}</div>
  </div>
  <div class="setting-part"><h3>About the course</h3>
    <p>Days 1–20 build N4 foundations. Days 21–60 bridge to intermediate Japanese. Days 61–90 focus on N3 practice. To move ahead, open Study plan and choose a day. Aim to add native listening and a conversation partner each week.</p>
    <p>All exercises are original learning material. Difficulty is approximate. Practice results do not predict an official JLPT score.</p>
  </div>
  ${button('Done','close','','btn accent full')}`);
}
function speedOptions(){
  return options([0.7,0.8,0.9,1,1.1].map(n=>[n,n.toFixed(1)+'×']),state.speed);
}
function exportProgress(){
  save();
  const url=URL.createObjectURL(new Blob([JSON.stringify({...state,sessions:{}},null,2)],{type:'application/json'}));
  const link=document.createElement('a');link.href=url;link.download='koto-'+dateKey()+'.json';
  document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
}
$('#importFile').addEventListener('change',async e=>{
  const file=e.target.files[0];e.target.value='';if(!file)return;
  try{
    if(file.size>4e6)throw Error();
    pendingImport=restore(await file.text());
    showPanel('Replace this progress?',`<p>This backup contains ${Object.keys(pendingImport.done).length} completed lessons and ${pendingImport.saved.length} bookmarks. Importing replaces your progress on this device, including unfinished sessions.</p>
    ${button('Import backup','acceptImport','','btn accent full')}${button('Cancel','settings','','btn white full')}`);
  }catch{pendingImport=null;toast('Cannot import this file. Choose a valid Koto JSON backup.')}
});
function reviewPanel(){
  const list=due(state);
  if(list.length){createRun('drill','Spaced review',list.slice(0,30).map(k=>'F'+k));return}
  const next=Object.values(state.cards).sort((a,b)=>a.due-b.due)[0];
  showPanel('Spaced review',`${art(5,'standalone')}<h3>${next?'All caught up':'No cards due yet'}</h3>
   <p>${next?'Your next review is due '+new Date(next.due).toLocaleString('en-US',{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})+'.':'Rate a flashcard to add it to your review schedule. Start with your daily vocabulary.'}</p>
   <p class="subtle">“Again” schedules a card in ten minutes. Hard, Good and Easy increase the gap between reviews. A missed quiz brings a learned word back sooner.</p>
   ${next?button('Study early','early','','btn accent full'):button('Study vocabulary','lesson',dayKey(state.day,0),'btn accent full')}`);
}
function testInfo(w){
  if(state.sessions['test'+w]){resume('test'+w);return}
  showPanel(checkpointName(w),`<p>Answer 15 questions in 15 minutes using ${w===-1?'days 61–90':'week '+(w+1)}. You’ll get 6 vocabulary and kanji, 3 grammar, 3 reading, and 3 listening questions.</p>
    <p>Check your audio first. Opening a transcript marks that question as assisted. The timer keeps running if you leave. Missed questions go into your review list.</p>
    <p class="subtle">This is an original short practice set. Your raw score counts unassisted correct answers only.</p>
    ${button('Check Japanese audio','audio','日本語の音声が聞こえますか。','text-link','Volume2')}
    ${button('Start 15-minute test','test',w,'btn accent full','Timer')}`);
}


function createRun(id,title,items,opts={}){
  if(!items.length){toast('Nothing to review yet.');return}
  if(id==='drill'&&state.sessions.drill&&activeRun!=='drill'&&state.sessions.drill.at>0){
    const old=state.sessions.drill;
    showPanel('Practice in progress',`<p>You have an unfinished ${html(old.title.toLowerCase())} drill. Your completed answers are already saved.</p>${button('Resume drill','resume','drill','btn white full')}${button('Start new drill','replaceDrill','','btn accent full')}`);
    $('[data-act="replaceDrill"]').onclick=()=>{delete state.sessions.drill;createRun(id,title,items,opts)};
    return;
  }
  state.sessions[id]={title,items,at:0,results:[],seeds:items.map(()=>Math.floor(Math.random()*24)),origin:route==='study'?'today':route,...opts};
  resume(id);
}
function startLesson(key){
  const [d,t]=key.split('-').map(Number);
  if(state.sessions[key])resume(key);
  else createRun(key,types[t],lesson(d,t),{d,t});
}
function resume(id){
  if(!state.sessions[id])return go('today');
  closePanel();stopMedia();activeRun=id;result=null;flipped=false;
  lastActive=lastTick=Date.now();save();
  if(route==='study')draw();else go('study');
}
const isDaily=s=>Number.isInteger(s.d);
const isTest=s=>!!s.end;
function leave(){
  const s=active()||result?.run;
  const dest=s?.origin||'today';
  stopMedia();save();activeRun=null;result=null;go(dest);
}
function runBar(s,isEnd=false){
  const label=isEnd?'Session complete':(isDaily(s)?'Day '+(s.d+1)+' · ':'')+s.title;
  const n=s.items.length;
  return `<div class="runbar"><div class="split">${ib('leave',isEnd?'Close results':'Save and exit','X','', '',23)}
    <strong>${html(label)}</strong><div class="runcount">${isTest(s)&&!isEnd?`<span id="time">${duration(Math.max(0,Math.ceil((s.end-Date.now())/1000)))}</span>`:(isEnd?'':(s.at+1)+' / '+n)}</div></div>
    ${lineProgress(isEnd?100:100*s.at/n)}</div>`;
}
function kanjiInfo(d){
  const [kanji,g,on,kun,ex,say,en]=KANJI[d];
  return `<h3 class="meaning">${html(g)}</h3><div class="readings"><div><small>On reading</small>${jp(on)}</div><div><small>Kun reading</small>${jp(kun)}</div></div>
    <div class="sample split"><div><div lang="ja">${ex} <span class="soft">${say}</span></div><p>${html(en)}</p></div>${audio(say)}</div>`;
}
function grammarInfo(d){
  const [,meaning,formation,tip,example,translation]=GRAMMAR[d];
  return `<h3 class="meaning">${html(meaning)}</h3><p class="formula">${html(formation)}</p><p>${html(tip)}</p>
    <div class="sample split"><div><div lang="ja">${html(example)}</div><p>${html(translation)}</p></div>${audio(example)}</div>`;
}
function exerciseTitle(type,id){
  return `<div class="split study-top"><span class="kicker">${html(type)}</span>${book(id)}</div>`;
}
function flashView(id){
  const x=catalog[id], prev=state.cards[id];
  return `${exerciseTitle([x.sub,'Kanji','Grammar'][x.kind],id)}
    <div class="memory ${x.kind===2?'pattern':''}">
      <div class="face"><h1 lang="ja">${html(x.term)}</h1>${x.kind===0?audio(x.say):''}</div>
      ${flipped?x.kind===0?`<p class="kana" lang="ja">${html(x.say)}</p><h2>${html(x.sense)}</h2>`:x.kind===1?kanjiInfo(x.d):grammarInfo(x.d):`<p class="recall">${x.kind===0?'Say the reading and meaning aloud.':x.kind===1?'Recall the meaning and a word that uses this kanji.':'Try using this pattern in a sentence.'}</p>`}
    </div>
    ${flipped?`<p class="rate-note">When should this come back?</p><div class="ratings">${['Again','Hard','Good','Easy'].map((label,g)=>{
      const gap=schedule(prev,g).gap;
      return `<button class="rating rate${g}" data-act="rate" data-val="${g}"><b>${label}</b><small>${gap?gap+' day'+(gap===1?'':'s'):'10 min'}</small></button>`}).join('')}</div>`:
    button('Show answer','flip','','btn accent full')}`;
}
function teachView(id){
  const x=catalog[id];
  return `${exerciseTitle('Grammar pattern',id)}<div class="teaching"><h1 lang="ja">${html(x.term)}</h1>
    ${grammarInfo(x.d)}</div>${button('Build the sentence','understood','','btn accent full')}`;
}

function builder(s,id){
  const d=catalog[id].d, pieces=CHUNKS[d],g=GRAMMAR[d], a=s.assembly??={chosen:[],order:shuffle(seq(pieces.length)),tried:false,match:false};
  if(a.order.every((v,i)=>v===i))a.order.reverse();
  const phrase=(i,act,disabled=false)=>`<button ${disabled?'disabled':''} data-act="${act}" data-val="${i}" class="piece" lang="ja">${html(pieces[i])}</button>`;
  const full=a.chosen.length===pieces.length;
  return `${exerciseTitle('Build the sentence',id)}
    <h2 class="assemble-heading">${html(g[5])}</h2>
    <p class="subtle">Rebuild the model sentence from memory. Tap a placed phrase to remove it.</p>
    <div class="assembly ${a.match?'matches':''}">${a.chosen.length?a.chosen.map(i=>phrase(i,'removePiece',a.match)).join(''):'<span>Your sentence</span>'}</div>
    <div class="pieces">${a.order.map(i=>phrase(i,'placePiece',a.chosen.includes(i))).join('')}</div>
    ${a.tried?`<div class="feedback ${a.match?'right':'wrong'}"><b>${a.match?'You matched the example':'Compare your order'}</b>
     <div class="split"><p class="jptext" lang="ja">${g[4]}</p>${audio(g[4])}</div>
     ${a.match?'':'<p>Other word orders may also work. Try the model above to practice this pattern.</p>'}</div>`:''}
    ${a.match?button('Try a question','understood','','btn accent full'):
      `<div class="assemble-controls">${button('Clear','clearPieces','','btn white','RotateCcw')}<button class="btn accent" data-act="checkPieces" ${full?'':'disabled'}>Check order</button></div>
      ${a.tried?button('Continue to question','understood','','text-link center'):button('Show model','showModel','','text-link center')}`}`;
}
function arrange(act,value){
  const s=active(),a=s.assembly,id=baseId(s.items[s.at]),g=GRAMMAR[catalog[id].d],parts=CHUNKS[catalog[id].d];
  if(!a||a.match)return;
  if(act==='check'||act==='reveal'){
    a.tried=true;
    a.match=act==='check'&&a.chosen.map(i=>parts[i]).join('')===g[4];
    if(a.match)action();
  } else {
    a.tried=false;
    if(act==='add'&&!a.chosen.includes(+value))a.chosen.push(+value);
    if(act==='remove')a.chosen=a.chosen.filter(i=>i!==+value);
    if(act==='clear')a.chosen=[];
  }
  stopSpeech();save();render(false);
  if(a.tried)$('.feedback')?.scrollIntoView({block:'nearest'});
}
function relatedTerms(str){
  const list=ids.filter(id=>id.startsWith('v')&&catalog[id].term.length>1&&str.includes(catalog[id].term)).slice(0,14);
  if(!list.length)return '';
  return `<details class="termhelp"><summary>Words in this text · ${list.length}</summary>${list.map(id=>{
    const w=catalog[id];
    return `<div class="split context"><div><b lang="ja">${html(w.term)}</b> ${w.term!==w.say?`<small lang="ja">${html(w.say)}</small>`:''}<p>${html(w.sense)}</p></div><div>${audio(w.say)}${book(id)}</div></div>`;
  }).join('')}</details>`;
}

function audioBox(txt){
  return `<div class="player"><button aria-label="Play prompt" class="roundplay" data-act="audio" data-val="${html(txt)}">${icon('Play',18,'fill')}</button>
   <div class="bars" aria-hidden="true">${seq(46).map(i=>`<i style="height:${12+Math.abs(Math.sin(i*12)*Math.sin(1.5+i*.21))*85}%;animation-delay:-${i*.07}s"></i>`).join('')}</div>
   <select aria-label="Speech speed" id="speed">${speedOptions()}</select></div>`;
}
function quizView(s,k,id){
  const q=questions[k], x=catalog[id],answer=s.results[s.at], responded=!!answer;
  const isJp=k[0]!=='e', word=q.section===0||q.section===1, help=!!(s.help||answer?.help);
  const label=word?k[0]==='h'||k[0]==='k'?'Choose the reading':k[0]==='e'?'Choose the Japanese word':'Choose the meaning':q.section===2?'Fill the gap':q.section===3?'Reading comprehension':'Listening comprehension';
  const feedback=responded?`<div class="feedback ${answer.ok?'right':'wrong'}" role="status"><b>${icon(answer.ok?'CircleCheck':'Lightbulb',19)}${answer.ok?'Correct':'Review this answer'}${answer.help?' · Assisted':''}</b><p>${html(q.why)}</p>${q.sound?`<details><summary>Transcript</summary><p class="jptext" lang="ja">${html(q.sound)}</p></details>`:''}</div>`:'';
  return `${exerciseTitle(label,id)}
  ${q.passage?`<div class="paper"><h3>${html(x.term)}</h3><p lang="ja" class="jptext">${html(q.passage)}</p>${!isTest(s)?audio(q.passage,'Read passage aloud'):''}</div>`:''}
  ${q.sound?audioBox(q.sound)+(!responded?help?`<div class="paper"><p class="jptext" lang="ja">${html(q.sound)}</p><small>Assisted practice</small></div>`:button('Show transcript · assisted','transcript','','text-link hint','Eye'):''):''}
  <div class="question ${word?'word':''}"><h2 ${isJp?'lang="ja"':''}>${html(q.prompt)}</h2>${responded&&word?audio(x.say):''}</div>
  <div class="answers ${word?'short':''}">${choiceOrder(s.seeds[s.at]).map((idx,pos)=>{
    const className=responded?(idx===0?'correct':idx===answer.choice?'incorrect':'fade'):'';
    return `<button class="choice ${className}" data-act="answer" data-val="${idx}" ${responded?'disabled':''}><span class="opt">${String.fromCharCode(65+pos)}</span><span ${k[0]!=='v'?'lang="ja"':''}>${html(q.choices[idx])}</span>${responded&&(idx===0||idx===answer.choice)?icon(idx===0?'Check':'X',19):''}</button>`;
  }).join('')}</div>
  ${feedback}${responded&&(q.passage||q.sound)?relatedTerms(q.passage||q.sound):''}${responded?button(s.at===s.items.length-1?'Finish':'Next question','advance','','btn accent full'):''}`;
}
function speakingView(s,id){
  const [title,script,,,,cue,reply]=SCENES[catalog[id].d];
  return `${exerciseTitle('Speaking practice',id)}<h1 class="scene-title">${html(title)}</h1><p class="cue">${html(cue)}</p>
  ${audioBox(script)}<details class="talk-script"><summary>See Japanese prompt</summary><p class="jptext" lang="ja">${html(script)}</p></details>
  <div class="record-area">
    <button class="btn white" data-act="record" id="record">${icon('Mic',19)}Record reply</button><span id="recordTime"></span>
    <div id="playback"></div><small id="recordHint">You can also practice aloud without a microphone. Audio stays on this screen.</small>
  </div>
  <details class="model"><summary>Compare with a sample reply</summary>
    <div class="sample"><div class="split"><div lang="ja">${html(reply)}</div>${audio(reply,'Play sample reply')}</div>
    <p>Shadow the rhythm, then say it again with one detail changed. Check whether you answered the question and matched the level of politeness.</p></div>
  </details>
  <div class="speak-check">
    <b>How did your first try go?</b>
    <p class="subtle">If you needed help, this prompt will return in Practice.</p>
    <div>${button('I needed help','spoken','0','btn white')}${button('I replied unaided','spoken','1','btn accent')}</div>
  </div>`;
}
function studyPage(){
  if(result)return resultPage();
  const s=active(), k=s.items[s.at],id=baseId(k),typ=itemType(k);
  const core=typ==='card'?flashView(id):typ==='teach'?teachView(id):typ==='build'?builder(s,id):typ==='speak'?speakingView(s,id):quizView(s,k,id);
  return `<div class="run-wrap">${runBar(s)}<section class="exercise card">${core}</section>
    <p class="underhint">${isTest(s)?'The timer continues if you leave.':'Your place is saved on this device.'}</p></div>`;
}
function logAnswer(s,k,out){
  const id=baseId(k),q=questions[k];s.results[s.at]=out;
  if(q&&!out.help){
    const score=state.stats[q.section];score[1]++;
    if(out.ok){
      score[0]++;delete state.errors[k];
      if(q.section===2&&!state.cards[id])state.cards[id]=schedule(null,2);
    }
    else{
      state.errors[k]=(state.errors[k]||0)+1;
      if(q.section<=2)state.cards[id]=schedule(state.cards[id],0);
    }
  }
  action();
}
function answerItem(value){
  const s=active();if(!s||s.results[s.at])return;
  if(s.end&&s.end<=Date.now())return timeUp(s);
  const k=s.items[s.at];
  logAnswer(s,k,{choice:value,ok:value===0,help:!!s.help});
  stopSpeech();
  if(isTest(s)){advance();return}
  render(false);
  $('.feedback')?.scrollIntoView({block:'nearest'});$('.exercise .full')?.scrollIntoView({block:'nearest'});
}
function gradeCard(g){
  const s=active();if(!s||!flipped)return;
  const k=s.items[s.at],id=baseId(k);
  state.cards[id]=schedule(state.cards[id],g);
  logAnswer(s,k,{grade:g});advance();
}
function advance(){
  const s=active();if(!s)return;
  stopMedia();flipped=false;s.help=false;s.at++;
  if(s.at>=s.items.length){finishRun(s);return}
  save();draw();
}
function timeUp(s){
  stopMedia();
  while(s.at<s.items.length){
    if(!s.results[s.at]){
      const k=s.items[s.at];
      s.results[s.at]={choice:-1,ok:false};
      state.stats[questions[k].section][1]++;state.errors[k]=(state.errors[k]||0)+1;
    }
    s.at++;
  }
  s.expired=true;finishRun(s);
}
function tally(s){
  const quiz=s.results.filter(x=>x?.choice!==undefined);
  const yes=quiz.filter(x=>x.ok&&!x.help).length,help=quiz.filter(x=>x.help).length;
  return {title:s.title,day:dateKey(),yes,n:quiz.length,help};
}
function finishRun(s){
  if(isDaily(s)&&!state.done[activeRun]){
    state.done[activeRun]=dateKey();log().lessons++;
    if(s.d===state.day)state.daySet=dateKey();
  }
  const score=tally(s);
  if(isTest(s))state.history=[score,...state.history].slice(0,300);
  result={run:s,score,id:activeRun};delete state.sessions[activeRun];activeRun=null;save();draw();
}


function resultPage(){
  const {run:s,score,id}=result,d=s.d,isDay=isDaily(s),complete=isDay&&doneCount(state,d)===5;
  const next=isDay&&!complete?firstOpen(state,d):null;
  const incorrect=s.items.filter((k,i)=>questions[k]&&!s.results[i].ok);
  const count=s.results.filter(x=>Number.isInteger(x.grade)).length;
  const speech=s.items.filter(id=>id.startsWith('s')), repeat=speech.filter(id=>state.replies[id]===0).length;
  const details=s.items.map((k,i)=>{
    const q=questions[k],a=s.results[i];if(!q||(!isTest(s)&&a.ok&&!a.help))return '';
    const label=a.help?'Assisted':a.choice<0?'Unanswered':a.ok?'Correct':'Missed';
    return `<details class="explanation"><summary><span class="${a.ok&&!a.help?'green':'red'}">${label}</span> ${html(q.prompt)}</summary>
     ${q.sound||q.passage?`<p lang="ja">${html(q.sound||q.passage)}</p>`:''}
     ${!a.ok&&a.choice>=0?`<p>Your answer · ${html(q.choices[a.choice])}</p>`:''}
     <b>${html(q.choices[0])}</b><p>${html(q.why)}</p>${audio(catalog[q.base].say)}</details>`;
  }).join('');
  return `<div class="run-wrap">${runBar(s,true)}<section class="card exercise result">
      ${art(5,'standalone')}
      <h1>${s.expired?'Time’s up':complete?'Day '+(d+1)+' complete':isTest(s)?'Test complete':isDay?'Lesson complete':'Practice complete'}</h1>
      ${score.n?isTest(s)?`<h2>${score.yes} / ${score.n} correct without help</h2>`:score.help===score.n?`<h2>Assisted practice · ${s.results.filter(a=>a.ok).length} / ${score.n} correct</h2>`:`<h2>${score.yes} / ${score.n-score.help} unassisted</h2>`:''}
      ${score.help?`<p>${score.help} answered with the transcript. Assisted answers don’t count toward quiz accuracy.</p>`:''}
      ${count?`<p>${count} ${count===1?'card':'cards'} scheduled for review.</p>`:''}
      ${speech.length?`<h2>${speech.length===1?(repeat?'Saved for speaking review':'You replied unaided'):(speech.length-repeat)+' / '+speech.length+' replies unaided'}</h2><p>${repeat?'You can revisit the prompts you needed help with in Practice.':'Try your reply with a conversation partner this week.'}</p>`:''}
      ${isDay?`<p>Day ${d+1} · ${doneCount(state,d)} of 5 lessons complete</p>${lineProgress(20*doneCount(state,d))}`:''}
      ${next!==null?button('Next · '+types[next],'lesson',dayKey(d,next),'btn accent full','Play'):complete&&(d%7===6||d===89)?button('Weekly check','testInfo',Math.floor(d/7),'btn accent full','Timer'):
      complete&&d<89?button('Open day '+(d+2),'setDay',d+1,'btn accent full','CalendarDays'):''}
      ${incorrect.length?button('Retry missed questions','retry','','btn white full','RefreshCcw'):''}
      ${button('Done','leave','','btn '+(next===null&&!complete?'accent':'white')+' full')}
      ${details?`<section class="breakdown"><h3>Answer review</h3>${details}</section>`:''}
    </section></div>`;
}
// Audio only uses the browser's speech and media APIs. No recording is sent to a server.
function stopSpeech(){
  if(currentSpeech){currentSpeech=null;window.speechSynthesis?.cancel()}
  document.querySelectorAll('.playing').forEach(el=>el.classList.remove('playing'));
}
function speechProblem(txt){
  stopSpeech();
  if(active()?.items[active()?.at]?.[0]==='l'){
    toast('Japanese voice unavailable. Install a Japanese system voice or use the transcript.',6000);
    return;
  }
  toast('A Japanese system voice is needed. Try installing one in your device’s speech settings.',5500);
}
function speak(txt,btn){
  if(record?.state==='recording'){toast('Stop recording before playing audio.');return}
  const repeat=btn.classList.contains('playing');stopSpeech();if(repeat)return;
  $('#playback audio')?.pause();
  if(!window.speechSynthesis||!window.SpeechSynthesisUtterance)return speechProblem(txt);
  const synth=window.speechSynthesis;
  const voices=synth.getVoices().filter(v=>/^ja(?:[-_]|$)/i.test(v.lang));
  const voice=voices.find(v=>v.localService)||voices[0];
  if(!voice&&synth.getVoices().length)return speechProblem(txt);
  const utter=new SpeechSynthesisUtterance(txt);
  utter.rate=state.speed;utter.lang='ja-JP';if(voice)utter.voice=voice;
  currentSpeech=utter;
  btn.classList.add('playing');
  const done=()=>{if(currentSpeech===utter){currentSpeech=null;btn.classList.remove('playing')}};
  utter.onend=done;utter.onerror=()=>{if(currentSpeech===utter)speechProblem(txt)};
  try{synth.speak(utter)}catch{speechProblem(txt)}
  setTimeout(()=>{if(currentSpeech===utter&&!synth.speaking&&!synth.pending)speechProblem(txt)},3000);
}
function cleanupMic(){
  ++micId;
  if(record?.state==='recording')record.stop();
  activeStream?.getTracks().forEach(t=>t.stop());record=null;activeStream=null;
  if(clip){URL.revokeObjectURL(clip);clip=null}
}
function stopMedia(){stopSpeech();cleanupMic()}
async function toggleRecord(){
  if(record?.state==='recording'){record.stop();return}
  if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder){
    $('#recordHint').textContent='Recording needs a compatible browser on HTTPS or localhost. You can still practice aloud.';
    return;
  }
  stopMedia();
  const marker=micId,btn=$('#record'),timer=$('#recordTime'),hint=$('#recordHint');
  $('#playback').innerHTML='';btn.disabled=true;
  try{
    const stream=await navigator.mediaDevices.getUserMedia({audio:true,video:false});
    if(marker!==micId){stream.getTracks().forEach(t=>t.stop());return}
    activeStream=stream;
    const buffer=[],rec=new MediaRecorder(stream);
    record=rec;
    const started=Date.now();
    const tick=setInterval(()=>{
      if(marker!==micId||rec.state!=='recording'){clearInterval(tick);return}
      const elapsed=Math.floor((Date.now()-started)/1000);
      timer.textContent=duration(elapsed);
      if(elapsed>=120)rec.stop();
    },250);
    rec.ondataavailable=e=>{if(e.data.size)buffer.push(e.data)};
    rec.onstop=()=>{
      clearInterval(tick);stream.getTracks().forEach(t=>t.stop());
      if(marker!==micId)return;
      if(buffer.length){
        const blob=new Blob(buffer,{type:rec.mimeType||buffer[0].type});
        clip=URL.createObjectURL(blob);
        $('#playback').innerHTML=`<audio controls playsinline src="${clip}"></audio><a class="text-link" href="${clip}" download="koto-reply.${blob.type.includes('mp4')?'m4a':'webm'}">Save recording ${icon('Download',15)}</a>`;
        $('#playback audio').onplay=stopSpeech;
        hint.textContent='Listen back before leaving. Only saved copies are kept.';
      }else hint.textContent='No audio received. Try a longer reply.';
      btn.innerHTML=icon('Mic',19)+' Record again';btn.className='btn white';
      record=null;activeStream=null;
    };
    rec.onerror=()=>{hint.textContent='Recording interrupted. Try again.';stream.getTracks().forEach(t=>t.stop())};
    rec.start();btn.className='btn accent';btn.innerHTML=icon('Square',16,'fill')+' Stop recording';
    hint.textContent='Recording on this device · 2 min limit';timer.textContent='0:00';
  }catch{
    if(marker===micId){cleanupMic();hint.textContent='Microphone unavailable. Allow access in your browser or practice aloud without recording.'}
  }finally{btn.disabled=false}
}
async function checkCache(force=false){
  try{
    if(!('serviceWorker' in navigator)||!window.isSecureContext)throw Error();
    const reg=await navigator.serviceWorker.register('./sw.js',{scope:'./'});
    if(force)await reg.update().catch(()=>{});
    const ready=await Promise.race([navigator.serviceWorker.ready,new Promise((_,reject)=>setTimeout(reject,18000))]);
    const pipe=new MessageChannel();
    const result=await new Promise((resolve,reject)=>{
      const timeout=setTimeout(reject,4200);
      pipe.port1.onmessage=e=>{clearTimeout(timeout);resolve(e.data)};
      ready.active.postMessage('CHECK',[pipe.port2]);
    });
    offlineReady=result.ready;cacheIssue=!offlineReady;
  }catch{cacheIssue=true}
  document.querySelectorAll('[data-status]').forEach(el=>el.textContent=statusText());
  if(force)toast(statusText());
}
function go(page){
  closePanel();
  if(location.hash==='#'+page){render(true);return}
  location.hash=page;
}
function draw(){render(true)}
function render(top=false){
  const page=location.hash.slice(1);
  const allowed=['today','plan','practice','progress','library','study'];
  route=allowed.includes(page)?page:'today';
  if(route==='study'&&!active()&&!result){
    const last=sessionStorageSafeGet();
    if(last&&Object.hasOwn(state.sessions,last))activeRun=last;
    else{route='today';history.replaceState(null,'','#today')}
  }
  if(route==='study'&&active()?.end&&active().end<=Date.now())return timeUp(active());
  const body=({today:todayPage,plan:planPage,practice:practicePage,progress:progressPage,library:libraryPage,study:studyPage})[route]();
  const inLesson=route==='study';
  document.title=(inLesson?result?'Results':active().title:pages.find(p=>p[0]===route)?.[1]||'Study library')+' · Koto';
  app.innerHTML=(inLesson?'':header())+`<main id="main" tabindex="-1" class="${inLesson?'in-lesson':'wrap page '+route}">${!available?'<p class="alert">Browser storage is unavailable. Export progress before closing.</p>':''}${body}</main>`;
  if(top){window.scrollTo(0,0);$('#main').focus({preventScroll:true})}
  try{if(activeRun)sessionStorage.setItem(key+'.run',activeRun);else sessionStorage.removeItem(key+'.run')}catch{}
  if(!inLesson)week=route==='plan'?week:Math.floor(state.day/7);
}
function sessionStorageSafeGet(){try{return sessionStorage.getItem(key+'.run')}catch{return null}}
window.addEventListener('hashchange',()=>{
  closePanel();stopMedia();flipped=false;
  if(location.hash!=='#study'){activeRun=null;result=null}
  lastActive=lastTick=Date.now();draw();
});
function openLibrary(only=false){
  onlySaved=only;libraryMode='All';libraryQuery='';librarySize=30;go('library');
}
function toggleBook(id){
  const on=!saved(id);
  if(on)state.saved.push(id);else state.saved=state.saved.filter(k=>k!==id);
  save();
  if(route==='library')$('#items').innerHTML=filteredLibrary();
  document.querySelectorAll('[data-act="bookmark"]').forEach(el=>{
    if(el.dataset.val!==id)return;
    el.setAttribute('aria-pressed',String(on));el.title=on?'Remove bookmark':'Bookmark';el.setAttribute('aria-label',el.title);
  });
  toast(on?'Saved to bookmarks':'Removed from bookmarks',1800);
}


const actions={
  placePiece:v=>arrange('add',v),removePiece:v=>arrange('remove',v),clearPieces:()=>arrange('clear'),
  checkPieces:()=>arrange('check'),showModel:()=>arrange('reveal'),
  go,close:closePanel,settings,detail,leave,resume,lesson:startLesson,record:toggleRecord,bookmark:toggleBook,
  streak:()=>weekStats(),daystats:weekStats,weekstats:()=>weekStats(),
  start:()=>{
    const d=state.day;
    if(doneCount(state,d)===5){
      if(d===89)return go('progress');
      setDay(d+1);return draw();
    }
    const held=seq(5).find(i=>ongoing(d,i)&&!state.done[dayKey(d,i)]);
    startLesson(dayKey(d,held??firstOpen(state,d)));
  },
  curr:()=>{week=Math.floor(state.day/7);draw();$('.planday.current')?.scrollIntoView({block:'nearest'})},
  week:v=>{week=Number(v);render(false)},
  day:v=>dayPanel(+v),
  setDay:v=>{setDay(+v);go('today')},
  due:reviewPanel,
  early:()=>createRun('drill','Early review',pick(Object.keys(state.cards),20).map(k=>'F'+k)),
  mistakes:()=>{
    const missed=Object.keys(state.errors).sort((a,b)=>state.errors[b]-state.errors[a]);
    if(!missed.length)return showPanel('Mistake review',`${art(5,'standalone')}<h3>No mistakes waiting</h3><p>Missed quiz questions appear here. Answer one correctly without hints to clear it.</p>${button('Try a timed check','testInfo',-1,'btn accent full')}`);
    createRun('drill','Mistake review',missed.slice(0,20));
  },
  saved:()=>openLibrary(true),library:()=>openLibrary(),toggleSaved:()=>openLibrary(!onlySaved),
  more:()=>{librarySize+=30;$('#items').innerHTML=filteredLibrary()},
  libStudy:()=>createRun('drill','Library review',pick(libraryIds().filter(k=>catalog[k].kind<=2),20).map(k=>'F'+k)),
  single:id=>createRun('drill',categories[catalog[id].kind],[(catalog[id].kind<=2?'F':'')+id]),
  drill:v=>drillPanel(+v),goDrill:v=>goDrill(+v),testInfo:v=>testInfo(+v),
  test:v=>createRun('test'+v,checkpointName(+v),checkpoint(+v),{end:Date.now()+900000}),
  flip:()=>{flipped=true;render(false);$('.ratings')?.scrollIntoView({block:'nearest'})},
  rate:v=>gradeCard(+v),audio:speak,
  transcript:()=>{active().help=true;save();stopSpeech();render(false)},
  understood:()=>{action();advance()},
  spoken:v=>{
    const s=active(), id=s?.items[s.at];
    if(!id||!id.startsWith('s'))return;
    state.replies[id]=Number(v)===1?1:0;
    action();advance();
  },
  repeatReplies:()=>createRun('drill','Speaking review',pick(supportedReplies(),5)),
  answer:v=>answerItem(+v),advance,
  retry:()=>{
    const s=result.run, keys=s.items.filter((k,i)=>questions[k]&&!s.results[i].ok);
    createRun('drill','Second try',shuffle(keys),{origin:s.origin});
  },
  cache:()=>checkCache(true),export:exportProgress,import:()=>$('#importFile').click(),
  acceptImport:()=>{
    if(!pendingImport)return;
    state=pendingImport;pendingImport=null;activeRun=null;result=null;
    save();week=Math.floor(state.day/7);go('progress');toast('Progress imported.');
  }
};
document.addEventListener('click',e=>{
  const b=e.target.closest('[data-act]');
  if(b&&!b.disabled&&Object.hasOwn(actions,b.dataset.act))actions[b.dataset.act](b.dataset.val,b);
  else if(e.target.closest('a.skip')){e.preventDefault();$('#main').focus()}
});
document.addEventListener('input',e=>{
  if(e.target.id==='search'){libraryQuery=e.target.value;librarySize=30;$('#items').innerHTML=filteredLibrary()}
  if(e.target.id==='prefName'){state.name=e.target.value.trim().slice(0,16);save();if(route==='today')render(false)}
});
document.addEventListener('change',e=>{
  switch(e.target.id){
    case 'week-picker':actions.week(e.target.value);break;
    case 'goal':case 'speed':
      state[e.target.id]=+e.target.value;save();
      if(e.target.id==='goal'&&['today','progress'].includes(route))render(false);break;
    case 'libmode':libraryMode=e.target.value;librarySize=30;$('#items').innerHTML=filteredLibrary();break;
  }
});
function tick(){
  const now=Date.now(),s=active(),delta=Math.floor((now-lastTick)/1000);
  if(route==='today'&&now>=nextDue&&!panel.open&&!document.hidden)render(false);
  if(dateKey()!==viewDate&&route!=='study'&&!panel.open){
    viewDate=dateKey();if(route==='today'||route==='progress')render(false);
  }
  if(route==='study'&&s&&s.end){
    if(now>=s.end){timeUp(s);return}
    const el=$('#time');if(el)el.textContent=duration(Math.ceil((s.end-now)/1000));
  }
  if(delta<1)return;
  if(!document.hidden&&route==='study'&&s&&delta<10&&(now-lastActive<120000||currentSpeech||record)){
    log().seconds+=delta;
    if(log().seconds%5===0)save();
  }
  lastTick+=delta*1000;
}
for(const evt of ['pointerdown','scroll','keydown','touchstart'])document.addEventListener(evt,()=>{lastActive=Date.now()},{passive:true});
document.addEventListener('visibilitychange',()=>{
  if(document.hidden){save();stopSpeech();if(record?.state==='recording')record.stop()}
  else{lastActive=lastTick=Date.now();tick()}
});
window.addEventListener('pagehide',()=>{save();stopMedia()});
document.addEventListener('keydown',e=>{
  if(route!=='study'||!active()||panel.open||e.repeat||/INPUT|SELECT|BUTTON|AUDIO|SUMMARY/.test(e.target.tagName))return;
  if(e.key==='Escape')leave();
  if(e.key===' '||e.key==='Enter'){e.preventDefault();$('.exercise .full')?.click()}
  if(/^[1-4]$/.test(e.key))document.querySelectorAll('.choice,.rating')[Number(e.key)-1]?.click();
});
window.speechSynthesis?.getVoices();
lastActive=lastTick=Date.now();
setInterval(tick,500);
render();
checkCache();
