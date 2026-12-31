/* Koto's study engine is deliberately independent of the DOM.
   Day and card indices are zero-based. Stable item IDs make compact, portable backups possible. */
'use strict';
const Koto = (() => {
  const count=90, DAY=86400000;
  const seq=(n,start=0)=>Array.from({length:n},(_,i)=>i+start);
  const shuffle=list=>{
    const out=[...list];
    for(let i=out.length-1;i>0;i--){
      const j=Math.floor(Math.random()*(i+1)); [out[i],out[j]]=[out[j],out[i]];
    }
    return out;
  };
  const pick=(arr,n=1)=>shuffle(arr).slice(0,n);
  const dateKey=(date=new Date())=>[date.getFullYear(),date.getMonth()+1,date.getDate()].map(n=>String(n).padStart(2,'0')).join('-');
  const offset=(n,date=new Date())=>new Date(date.getFullYear(),date.getMonth(),date.getDate()+n,12);
  const toDate=s=>new Date(s+'T12:00:00');
  const streak=(log,now=new Date())=>{
    let n=0, start=log[dateKey(now)]?.actions ? 0 : -1;
    while(log[dateKey(offset(start-n,now))]?.actions && n<10000)n++;
    return n;
  };
  const catalog={}, questions={};
  const types=['Vocabulary & kanji','Grammar','Reading','Listening','Speaking'];
  const taskTime=[20,15,15,10,15];
  const categories=['Vocabulary','Kanji','Grammar','Reading','Listening','Speaking'];
  const correct=new Set();
  const stage=d=> d<20?'N4 foundations':d<60?'Bridge to N3':'N3 practice';
  const choiceOrder=seed=>{
    const arr=[0,1,2,3];
    for(let i=3; i>0; i--){
      const j=seed%(i+1);seed=Math.floor(seed/(i+1));[arr[i],arr[j]]=[arr[j],arr[i]];
    }
    return arr;
  };
  const add=(id,d,kind,term,say,sense,sub='')=>catalog[id]={id,d,kind,term,say,sense,sub};
  const ask=(id,base,section,prompt,choices,why,passage='',sound='')=>{
    questions[id]={id,base,section,prompt,choices,why,passage,sound};
    correct.add(id);
  };
  for(const d of seq(count)){
    const [topic,words]=WORDS[d], k=KANJI[d], g=GRAMMAR[d], r=READING[d], l=SCENES[d];
    for(const i of seq(words.length)){
      const [word,say,sense]=words[i], id='v'+d+'-'+i;
      add(id,d,0,word,say,sense,topic);
      const pool=words.filter(w=>w[0]!==word);
      // Meaning alternatives come from the same topic. Exclude duplicate senses.
      // Options must remain stable across reloads of partially answered sessions.
      const offset=(i*5+d)%pool.length;
      const opts=(col)=>[words[i][col],...new Set([...pool.slice(offset),...pool.slice(0,offset)].map(a=>a[col]).filter(a=>a!==words[i][col]))].slice(0,4);
      const why=word+'（'+say+'） means “'+sense+'”.';
      ask(id,id,0,word,opts(2),why);
      if(/[一-龯々]/u.test(word)) ask('h'+d+'-'+i,id,1,word,opts(1),why);
      ask('e'+d+'-'+i,id,0,sense,opts(0),why);
    }
    add('k'+d,d,1,k[0],k[5],k[1],k[4]);
    const others=seq(90).map(x=>KANJI[x][5]).filter(t=>t!==k[5]);
    ask('k'+d,'k'+d,1,k[4],[k[5],...new Set([others[d%89],others[(d+20)%89],others[(d+40)%89],...others].slice(0,3))],k[4]+'（'+k[5]+'） means “'+k[6]+'”.');
    add('g'+d,d,2,g[0],g[4],g[1],g[2]);
    ask('g'+d,'g'+d,2,g[6],g[7],g[8]);
    add('r'+d,d,3,r[0],r[1],r[2],r[1]);
    ask('r'+d,'r'+d,3,r[2],r[3],r[4],r[1]);
    add('l'+d,d,4,l[0],l[1],l[2],l[1]);
    ask('l'+d,'l'+d,4,l[2],l[3],l[4],'',l[1]);
    add('s'+d,d,5,l[0],l[6],l[5],l[6]);
  }
  const ids=Object.keys(catalog);
  const validItem=key=>typeof key==='string' && (correct.has(key) || (/^F[vkg]/.test(key)&&!!catalog[key.slice(1)]) || (/^[BT]g/.test(key)&&!!catalog[key.slice(1)]) || (/^s\d+$/.test(key)&&!!catalog[key]));
  const baseId=key=>questions[key]?.base || key.replace(/^[FBT]/,'');
  const itemType=key=>key[0]==='F'?'card':key[0]==='T'?'teach':key[0]==='B'?'build':key[0]==='s'?'speak':'quiz';
  const unitIds=d=>seq(15).map(i=>'v'+d+'-'+i);
  function lesson(d,t){
    const v=unitIds(d);
    const tests=pick(v,5).map((x,i)=>i%2===0&&questions['h'+x.slice(1)]?'h'+x.slice(1):i===1?'e'+x.slice(1):x);
    return [[...v.map(id=>'F'+id),'Fk'+d,...tests],['Tg'+d,'Bg'+d,'g'+d],['r'+d],['l'+d],['s'+d]][t];
  }
  function checkpoint(week){
    const days=week===-1?seq(30,60):seq(Math.min(7,90-week*7),week*7);
    const block=(type,n)=>pick(days,n).map(i=>type+i);
    const vocab=pick(days.flatMap(unitIds),6).map((k,i)=>i%2&&questions['h'+k.slice(1)]?'h'+k.slice(1):k);
    return [...vocab,...block('g',3),...block('r',3),...block('l',3)];
  }
  // A transparent expanding-interval schedule. Ratings are local, independent of quiz scores.
  function schedule(previous,grade,now=Date.now()){
    const base=previous?.gap||0;
    const gap=grade===0?0:grade===1?Math.max(1,Math.round(base*1.2)):grade===2?Math.max(2,Math.round(base*2.4)):Math.max(4,Math.round(base*3.5));
    return {gap:Math.min(180,gap),due:now+(gap===0?600000:Math.min(180,gap)*DAY),count:(previous?.count||0)+1};
  }
  const due=(s,time=Date.now())=>Object.keys(s.cards).filter(k=>s.cards[k].due<=time).sort((a,b)=>s.cards[a].due-s.cards[b].due);
  const defaults=()=>({version:1,day:0,daySet:dateKey(),goal:75,speed:0.9,name:'',saved:[],replies:{},done:{},cards:{},errors:{},stats:categories.map(()=>[0,0]),log:{},history:[],sessions:{},lastReview:''});
  const doneCount=(s,d)=>seq(5).filter(t=>s.done[d+'-'+t]).length;
  const firstOpen=(s,d)=>seq(5).find(t=>!s.done[d+'-'+t])??0;
  const keyOk=k=>/^(?:[0-9]|[1-8][0-9])-[0-4]$/.test(k);
  const dateOk=k=>/^\d{4}-\d\d-\d\d$/.test(k)&&dateKey(toDate(k))===k;
  // Whitelist portable data and reject invalid backups before replacing anything.
  function restore(str){
    const x=JSON.parse(str),s=defaults();
    const test=ok=>{if(!ok)throw new Error('Invalid Koto backup')};
    const number=(n,max=1e15)=>Number.isSafeInteger(n)&&n>=0&&n<=max;
    const object=o=>o&&typeof o==='object'&&!Array.isArray(o);
    test(x?.version===1&&number(x.day,89)&&dateOk(x.daySet)&&[15,30,45,60,75,90,120].includes(x.goal));
    test([0.7,0.8,0.9,1,1.1].includes(x.speed)&&typeof x.name==='string'&&x.name.length<=40);
    for(const key of ['day','daySet','goal','speed','name'])s[key]=x[key];
    test(Array.isArray(x.saved)&&x.saved.every(k=>typeof k==='string'&&Object.hasOwn(catalog,k)));
    s.saved=[...new Set(x.saved)];
    if(x.replies!==undefined){
      test(object(x.replies));
      for(const [k,v] of Object.entries(x.replies)){
        test(/^s\d+$/.test(k)&&catalog[k]?.kind===5&&(v===0||v===1));
        s.replies[k]=v;
      }
    }
    for(const k of ['done','cards','errors','log'])test(object(x[k]));
    for(const [k,v] of Object.entries(x.done)){test(keyOk(k)&&dateOk(v));s.done[k]=v}
    for(const [k,v] of Object.entries(x.cards)){
      test(/^[vkg]/.test(k)&&catalog[k]&&object(v)&&number(v.gap,180)&&number(v.due)&&number(v.count));
      s.cards[k]={gap:v.gap,due:v.due,count:v.count};
    }
    for(const [k,v] of Object.entries(x.errors)){test(correct.has(k)&&number(v));s.errors[k]=v}
    for(const [k,v] of Object.entries(x.log)){
      test(dateOk(k)&&object(v)&&number(v.seconds)&&number(v.actions)&&number(v.lessons));
      s.log[k]={seconds:v.seconds,actions:v.actions,lessons:v.lessons};
    }
    test(Array.isArray(x.stats)&&x.stats.length===6&&x.stats.every(a=>Array.isArray(a)&&a.length===2&&a.every(v=>number(v))&&a[0]<=a[1]));
    s.stats=x.stats;
    test(Array.isArray(x.history)&&x.history.length<=300);
    s.history=x.history.map(h=>{
      test(typeof h.title==='string'&&h.title.length<=100&&dateOk(h.day)&&number(h.n,200)&&number(h.yes,h.n)&&number(h.help,h.n));
      return {title:h.title,day:h.day,n:h.n,yes:h.yes,help:h.help};
    });
    // A backup represents learning progress. Temporary exercise screens are not imported.
    return s;
  }
  return {seq,shuffle,pick,dateKey,offset,toDate,streak,catalog,questions,ids,types,categories,taskTime,stage,choiceOrder,validItem,baseId,itemType,unitIds,lesson,checkpoint,schedule,due,defaults,doneCount,firstOpen,restore};
})();
