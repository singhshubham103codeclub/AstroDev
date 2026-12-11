/* Interaction layer for the original Stitch HTML. No new visual sections. */
import { previewRequest } from '../../apps/web/src/lib/preview-api';
import { fetchHoroscope } from '../../apps/web/src/services/astrology.service';
import { submitSupportTicket } from '../../apps/web/src/services/sanctuary.service';
import { matchCityPreset, CITY_PRESETS } from '../../apps/web/src/services/cities';
import { calculateJanamKundli, calculateKundliMatching, calculateLoveCompatibility, calculateDailyPanchang, ZODIAC_SIGNS } from '@astrodev/utils';

const page=document.body.dataset.stitchPage;
const $=<T extends HTMLElement=HTMLElement>(s:string, root:ParentNode=document)=>root.querySelector<T>(s);
const $$=<T extends HTMLElement=HTMLElement>(s:string,root:ParentNode=document)=>Array.from(root.querySelectorAll<T>(s));
const text=(e:Element|null|undefined)=>e?.textContent?.replace(/\s+/g,' ').trim()||'';
const label=(e:Element|null|undefined)=>text(e).toLowerCase();
const btn=(re:RegExp,root:ParentNode=document)=>$$<HTMLButtonElement>('button',root).find(e=>re.test(text(e)));
const val=(s:string)=>($<HTMLInputElement|HTMLTextAreaElement|HTMLSelectElement>(s)?.value||'').trim();
const set=(s:string,v:string)=>{let e=$(s);if(e)e.textContent=v};
const go=(url:string)=>{location.href=url};
const getToken=()=>sessionStorage.getItem('astrodev_web_access_token');
const query=new URLSearchParams(location.search);
const money=(n:number)=>'₹'+(n/100).toLocaleString('en-IN',{maximumFractionDigits:2});
const error=(e:unknown)=>alert(e instanceof Error?e.message:String(e));
const api=async(path:string,body?:unknown,method?:string):Promise<any>=>{
 const result=await previewRequest(path,{token:getToken(),method:method??(body===undefined?'GET':'POST'),...(body!==undefined?{body:JSON.stringify(body)}:{})});
 return result.data;
};
const needLogin=()=>{if(getToken())return true;go('/login/?next='+encodeURIComponent(location.pathname+location.search));return false;};
const birth=(name:string,date:string,time:string,city:string,gender='OTHER')=>{
 const c=matchCityPreset(city);
 if(!c)throw Error('Choose a supported birth city, such as Varanasi, New Delhi, Mumbai, Bengaluru, Lucknow or Jaipur.');
 if(!name||!date||!time)throw Error('Enter your name, birth date and time.');
 return {label:'Self',fullName:name,birthDate:date,birthTime:time,birthPlace:city,gender:gender.toUpperCase(),latitude:c.latitude,longitude:c.longitude,timezoneOffsetMinutes:c.timezoneOffsetMinutes};
};
const parseDate=(s:string)=>{
 if(/^\d{4}-\d{2}-\d{2}$/.test(s))return s;
 const m=s.match(/^(\d{1,2})\s*\/\s*(\d{1,2})\s*\/\s*(\d{4})$/);
 if(m)return m[3]+'-'+m[2].padStart(2,'0')+'-'+m[1].padStart(2,'0');
 throw Error('Use birth date DD / MM / YYYY.');
};
const parseTime=(s:string)=>{
 const m=s.match(/(\d{1,2}):(\d{2})\s*(AM|PM)?/i);
 if(!m)throw Error('Enter a valid birth time.');
 let h=Number(m[1]);if(m[3]){h=h%12+(m[3].toUpperCase()==='PM'?12:0);}
 return String(h).padStart(2,'0')+':'+m[2];
};
function click(el:HTMLElement|undefined|null,handler:(event:Event)=>unknown){
 if(!el)return;
 el.addEventListener('click',e=>{e.preventDefault();e.stopImmediatePropagation();Promise.resolve(handler(e)).catch(error);},true);
}
function submit(el:HTMLElement|null,handler:()=>unknown){
 el?.addEventListener('submit',e=>{e.preventDefault();e.stopImmediatePropagation();Promise.resolve(handler()).catch(error);},true);
}
function activate(el:HTMLElement,handler:()=>unknown){
 el.tabIndex=el.tabIndex<0?0:el.tabIndex;el.setAttribute('role','button');click(el,handler);
 el.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();Promise.resolve(handler()).catch(error);}});
}
function replaceText(root:ParentNode,oldText:string,newText:string){
 const e=$$<HTMLElement>('span,p,strong,div,h1,h2,h3,td',root).find(a=>a.children.length===0&&text(a)===oldText);
 if(e)e.textContent=newText;
}
function fieldValue(root:ParentNode,key:string,value:string){
 const e=$$('span,div,p',root).find(x=>!x.children.length&&text(x)===key);
 if(!e?.nextElementSibling)return;const sibling=e.nextElementSibling;const textNodes=Array.from(sibling.childNodes).filter(n=>n.nodeType===3&&n.textContent?.trim());
 if(sibling.children.length&&textNodes.length){textNodes[0]!.textContent=' '+value;for(const n of textNodes.slice(1))n.textContent='';}
 else sibling.textContent=value;
}
function writeLeaf(root:ParentNode,match:RegExp,value:string){
 const e=$$<HTMLElement>('span,p,strong,div,h1,h2,h3,td',root).find(a=>!a.children.length&&match.test(text(a)));
 if(e)e.textContent=value;
}
const pageTitle=(re:RegExp)=>$$('h1,h2,h3,h4').find(el=>re.test(text(el)));
function selected(group:HTMLElement[],active:HTMLElement,activeClasses?:string,otherClasses?:string){
 for(const b of group){b.setAttribute('aria-selected',String(b===active));}
 if(activeClasses&&otherClasses){for(const b of group)b.className=b===active?activeClasses:otherClasses;}
 else {
  group.forEach(b=>{b.classList.toggle('ring-2',b===active);b.classList.toggle('ring-primary',b===active);});
 }
}
async function refreshBalance(){
 if(!getToken())return;
 try{
  const u=await api('/auth/me');
  for(const a of $$<HTMLAnchorElement>('header a'))if(text(a)==='Sign In'){a.textContent='Demo';a.href='/dashboard/';}
  for(const e of $$('header span,header div'))if(!e.children.length&&text(e)==='₹0')e.textContent=money(u.walletBalancePaise);
  return u;
 }catch{return;}
}
void refreshBalance();
for(const x of $$<HTMLElement>('header [title*="Wallet"],header [title*="Balance"]'))activate(x,()=>go('/wallet/'));
for(const a of $$<HTMLElement>('header span,header div'))if(!a.children.length&&text(a)==='₹0'){const parent=a.parentElement;if(parent&&parent.querySelector('.material-symbols-outlined'))activate(parent,()=>go('/wallet/'));}
for(const el of $$<HTMLElement>('[data-stitch-action]'))activate(el,()=>{
 switch(el.dataset.stitchAction){case 'home':go('/');break;case'logout':sessionStorage.removeItem('astrodev_web_access_token');go('/');break;case'unavailable':alert('The mobile app is not available in this private web preview.');break;}
});

if(page==='17'){
 // Original service and life-topic tiles keep their exact card layout.
 const cards=$$('main .card-lift').filter(e=>e.tagName==='DIV');
 const topics=['Love & Relationships','Marriage & Kundli Matching','Career & Job Progression','Business & Wealth Accumulation','Health & Family Peace','Education & Studies'];
 cards.forEach(card=>{
  const txt=text(card),t=txt.toLowerCase();
  let url='';
  if(topics.some(topic=>txt.includes(topic))&&card.querySelector('button')){
   const topic=topics.find(topic=>txt.includes(topic))!;
   url=topic===topics[0]?'/love-guidance/':topic===topics[1]?'/kundli-matching/':'/book/?topic='+encodeURIComponent(topic);
   click(card.querySelector('button'),()=>go(url));
  }else if(t.includes('free kundli'))url='/free-kundli/';
  else if(t.includes('daily horoscope')||t.includes('planetary transit'))url='/horoscope/';
  else if(t.includes('kundli matching'))url='/kundli-matching/';
  else if(t.includes('tarot'))url='/tarot/';
  else if(t.includes('love calculator'))url='/love-calculator/';
  else if(t.includes('panchang'))url='/panchang/';
  else if(t.includes('pooja'))url='/pooja/';
  else if(t.includes('numerology')||t.includes('gemstone')||t.includes('vastu')||t.includes('lal kitab'))url='/calculator-detail/';
  if(url&&!card.querySelector('button'))activate(card,()=>go(url));
 });
}
if(page==='22'){
 // The original export presents 4-digit verification boxes and prototype state tabs.
 // Use only a fictional demo account; neither OTP nor Google credentials are transmitted.
 const boxes=$$('#card-state-b .grid.grid-cols-4 > div');
 let armed=false;
 const requestDemo=()=>{
  armed=true;
  const phone=$<HTMLInputElement>('#phone-input');if(phone)phone.value='00000 00000';
  (window as any).switchState?.('otp');
  const strong=$('#card-state-b strong');if(strong)strong.textContent='Demo number';
  boxes.forEach((box,i)=>{box.textContent=String(i+1);box.contentEditable='true';box.setAttribute('role','textbox');box.setAttribute('aria-label','Demo code digit '+(i+1));box.setAttribute('inputmode','numeric');});
  alert('Private preview: demo verification code 1234. No SMS or WhatsApp message is sent.');
 };
 click(btn(/^Get OTP/),requestDemo);
 click(btn(/Get via WhatsApp/),requestDemo);
 click($('#btn-verify-submit'),async()=>{
  if(!armed){requestDemo();return;}
  if(boxes.length===4&&boxes.map(text).join('')!=='1234'){alert('Use the demo code 1234.');return;}
  const r=await api('/auth/demo',{});sessionStorage.setItem('astrodev_web_access_token',r.accessToken);
  const next=query.get('next');go(next?.startsWith('/')&&!next.startsWith('//')?next:'/dashboard/');
 });
 click(btn(/Continue with Google/),async()=>{alert('This is a private frontend preview. Google sign-in is not connected; a fictional demo account will be used.');const r=await api('/auth/demo',{});sessionStorage.setItem('astrodev_web_access_token',r.accessToken);go('/dashboard/');});
}
if(page==='11'){
 const radios=$$<HTMLInputElement>('input[name=consultation_format]');
 const requested=query.get('format');if(requested){const selectedRadio=radios.find(x=>x.value===(requested==='AUDIO'?'call':requested.toLowerCase()));if(selectedRadio)selectedRadio.checked=true;}
 const topicButtons=$$('main button').filter(b=>/Career & Job Growth|Love & Relationships|Marriage & Kundli Matching|Business & Wealth|Health & Family|Education & Studies|General Life Guidance/.test(text(b))&&!text(b).includes('Pay'));
 let topic=query.get('topic')||'Career & Job Growth',instant=query.get('instant')!=='false',day=0,slot='17:00';
 const topicActive=topicButtons[0]?.className,topicInactive=topicButtons[1]?.className;
 topicButtons.forEach(b=>click(b,()=>{topic=text(b).replace(/\scheck$/,'');selected(topicButtons,b,topicActive,topicInactive);}));
 const schedule=$('#schedule-timing-selection');
 const modes=schedule?$$<HTMLElement>('div.relative.cursor-pointer',schedule).slice(0,2):[];
 const modeStyles=modes.map(el=>el.className);
 modes.forEach((el,i)=>activate(el,()=>{instant=i===0;modes.forEach((e,j)=>e.className=modeStyles[j===i?0:1]);}));
 const dates=schedule?$$<HTMLButtonElement>('button',schedule).filter(x=>x.querySelectorAll('span').length===3):[];
 const dateStyles=dates.map(x=>x.className);
 dates.forEach((b,i)=>click(b,()=>{day=i;instant=false;dates.forEach((d,j)=>d.className=dateStyles[i===j?0:1]);}));
 const times=schedule?$$<HTMLButtonElement>('button',schedule).filter(x=>/\d{2}:\d{2}\s*(AM|PM)/.test(text(x))&&!x.disabled):[];
 const timeActive=times[1]?.className,timeOther=times[0]?.className;
 times.forEach(b=>click(b,()=>{slot=parseTime(text(b));instant=false;selected(times,b,timeActive,timeOther);}));
 const create=async()=>{
  if(!needLogin())return;
  const format=radios.find(x=>x.checked)?.value||'chat', apiFormat=format==='call'?'AUDIO':format.toUpperCase();
  const unknown=$<HTMLInputElement>('main input[type=checkbox]')?.checked;
  const details=birth(val('#fullname'),parseDate(val('#dob')),unknown?'12:00':parseTime(val('#tob')),val('#pob'),val('input[name=gender]:checked'));
  const selectedDate=new Date();selectedDate.setDate(selectedDate.getDate()+day);
  const date=selectedDate.toISOString().slice(0,10);
  const res=await api('/bookings',{serviceId:format==='call'?'audio-consultation':format+'-consultation',format:apiFormat,topic,isInstant:instant,birthDetails:details,...(!instant?{slotStartIso:new Date(date+'T'+slot+':00+05:30').toISOString()}:{}),idempotencyKey:crypto.randomUUID()});
  if(!instant){alert('Demo consultation scheduled. No real appointment was made.');go('/dashboard/');return;}
  go('/consultation/session/'+(format==='chat'?'':'call/')+'?id='+encodeURIComponent(res.session.id));
 };
 click(btn(/Pay ₹.*Start Consultation/),create);
 click(btn(/^Start Chat Now/),create);
 submit($('main form'),create);
}
if(page==='13'){
 const form=$('#freeKundliForm');
 submit(form,async()=>{
  const details=birth(val('#fullName'),val('#birthDate'),$<HTMLInputElement>('#unknownTime')?.checked?'12:00':val('#birthTime'),val('#birthPlace'),val('input[name=gender]:checked'));
  if(getToken()){try{await api('/astrology/kundli/saved',details)}catch{/* local calculation remains available */}}
  sessionStorage.setItem('astrodev_stitch_kundli',JSON.stringify(details));go('/janam-kundli/');
 });
}
if(page==='7'){
 let input:any=null;
 try{input=JSON.parse(sessionStorage.getItem('astrodev_stitch_kundli')||'null')}catch{}
 if(query.has('report')&&getToken()){
  api('/users/me/kundli-reports/'+query.get('report')).then(r=>{input=r.input;renderReport();}).catch(error);
 } else renderReport();
 function renderReport(){
  if(!input)return;
  const chart=calculateJanamKundli(input);
  const moon=chart.planets.find(p=>p.planet==='Moon');const sun=chart.planets.find(p=>p.planet==='Sun');
  const panchang=calculateDailyPanchang(input.birthDate,input.birthPlace,input.latitude,input.longitude);
  for(const [k,v] of Object.entries({'Full Name':input.fullName,'Date & Time':input.birthDate+' '+input.birthTime,'Place of Birth':input.birthPlace,'Rashi (Moon Sign)':chart.moonSign,'Nakshatra & Pada':chart.nakshatra+' • Pada '+chart.nakshatraPada,'Lagna (Ascendant)':chart.ascendant.sign+' • '+chart.ascendant.degreeInSign.toFixed(2)+'°','Sun Sign (Surya)':chart.sunSign,'Tithi':panchang.tithi.paksha+' '+panchang.tithi.name,'Sunrise / Sunset':panchang.sunrise+' / '+panchang.sunset,'Ayanamsha':chart.ayanamsaName+' ('+chart.ayanamsaDegrees.toFixed(2)+'°)','Lagna':chart.ascendant.sign+' '+chart.ascendant.degreeInSign.toFixed(2)+'°','Moon Sign':chart.moonSign+' '+(moon?.degreeInSign.toFixed(2)||'')+'°','Sun Sign':chart.sunSign+' '+(sun?.degreeInSign.toFixed(2)||'')+'°'}))fieldValue(document,k,v);
  replaceText(document,'Rahul Sharma',input.fullName);
  writeLeaf(document,/14 Aug 1994, 04:25 PM/,input.birthDate+', '+input.birthTime+' • '+input.birthPlace);
  const rows=$$('main table tbody tr');
  rows.slice(0,9).forEach((row,i)=>{
   const p=chart.planets[i],cells=$$('td',row);if(!p||cells.length<5)return;
   if(cells[0])cells[0].textContent=p.planet+' ('+p.sanskritName+')';
   if(cells[1])cells[1].textContent=p.sign;
   if(cells[2])cells[2].textContent=p.degreeInSign.toFixed(2)+'°';
   if(cells[3])cells[3].textContent=String(p.house);
   if(cells[4])cells[4].textContent=p.nakshatra+' (P'+p.pada+')';
   if(cells[5])cells[5].textContent=p.isRetrograde?'Retrograde':'Direct';
  });
  const svg=$('main svg'); if(svg){
   const groups=Array.from(svg.querySelectorAll('g[text-anchor=middle]'));
   groups.slice(0,12).forEach((group,i)=>{
    const items=group.querySelectorAll('text');
    if(items.length>1)items[1].textContent=chart.planets.filter(p=>p.house===i+1).map(p=>p.sanskritName.slice(0,2)+(p.isRetrograde?'*':'')).join(' ')||'—';
   });
  }
 }
 click(btn(/Download PDF/),()=>window.print());
 click(btn(/Rotate to Navamsha/),()=>{const h=pageTitle(/Lagna Kundli/);if(h){const span=h.querySelector('span');if(span)span.textContent=span.textContent?.includes('D-1')?'(D-9 Navamsha)':'(D-1 Rashi)';}});
}
if(page==='19'){
 submit($('main form'),()=>{
  const a=birth(val('#boy-name'),val('#boy-dob'),val('#boy-tob'),val('#boy-place'),'MALE');
  const b=birth(val('#girl-name'),val('#girl-dob'),val('#girl-tob'),val('#girl-place'),'FEMALE');
  const result=calculateKundliMatching(a,b);
  const score=result.totalPoints;const card=$$('main span').find(e=>e.children.length===1&&/\d+\s*\/\s*36/.test(text(e)));
  if(card){const node=Array.from(card.childNodes).find(n=>n.nodeType===3);if(node)node.nodeValue=String(score)+' ';}
  writeLeaf(document,/\d+\.\d+% Auspicious/,(score/36*100).toFixed(1)+'% Compatibility');
  for(const e of $$('main span')){if(!e.children.length&&/^28\s*\/\s*36(?: Gunas)?$/.test(text(e)))e.textContent=score+' / 36'+(text(e).includes('Gunas')?' Gunas':'');else if(!e.children.length&&/^\d+(?:\.\d+)?% (Auspicious|Compatibility)$/.test(text(e)))e.textContent=(score/36*100).toFixed(1)+'% Compatibility';else if(!e.children.length&&text(e).startsWith('Recommendation:'))e.textContent='Recommendation: '+result.verdict;else if(!e.children.length&&text(e).includes('recommended 18 minimum cutoff'))e.textContent=score>=18?'Above recommended 18 minimum cutoff':'Below recommended 18 minimum cutoff';}
  const breakdown=$$('main div.grid.grid-cols-12.items-center').filter(row=>row.querySelector('.col-span-3 span')&&/^[1-8]\./.test(text(row.querySelector('.col-span-3 span'))));
  result.breakdown.forEach((item,i)=>{const row=breakdown[i];if(!row)return;const detail=row.querySelector('.col-span-4');if(detail)detail.textContent=item.boyValue+' & '+item.girlValue;const meter=row.querySelector<HTMLElement>('.h-2.rounded-full > div');if(meter)meter.style.width=(item.obtainedPoints/item.maxPoints*100)+'%';const scoreEl=row.querySelector('.col-span-2 span');if(scoreEl)scoreEl.textContent=item.obtainedPoints+' / '+item.maxPoints;const state=row.querySelector('.col-span-2 span:nth-child(2)');if(state)state.textContent=item.obtainedPoints===item.maxPoints?'Full':item.obtainedPoints===0?'None':'Partial';});
  pageTitle(/Ashtakoot 8-Row Breakdown/)?.scrollIntoView({behavior:'smooth',block:'start'});
 });
}
if(page==='3'){
 click($('#calc-button'),()=>{
  const r=calculateLoveCompatibility(val('#user-name'),val('#user-dob'),val('#partner-name'),val('#partner-dob'));
  const result=$('#result-computed')!;
  const score=$$('span,div',result).find(x=>x.children.length===0&&/^\d+%$/.test(text(x)));
  if(score)score.textContent=r.overallScore+'%';
  result.scrollIntoView({behavior:'smooth'});
 });
 click(btn(/Save Report/),()=>window.print());
 click(btn(/Calculate Again/),()=>{$('#user-name')?.scrollIntoView({behavior:'smooth'});$<HTMLInputElement>('#user-name')?.focus()});
}
if(page==='8'||page==='17'){
 const buttons=$$('main button').filter(b=>ZODIAC_SIGNS.some(z=>label(b).includes(z.split(' ')[0].toLowerCase()))&&/^[^\w]*\s*(Aries|Taurus|Gemini|Cancer|Leo|Virgo|Libra|Scorpio|Sagitt|Capri|Aquar|Pisces)/i.test(text(b)));
 let sign=query.get('sign')||'Libra', period:any=query.get('period')||'DAILY';
 const update=async()=>{
  const r=await fetchHoroscope(sign,period);const widget=page==='17'?$('#horoscope-widget'):document.querySelector('main');if(!widget)return;
  const heading=$$('h2,h3,h4,span',widget).find(x=>/Libra \(Tula\).*Today.s Transit|[A-Za-z]+ \([A-Za-z]+\).*Today.s Transit/i.test(text(x))&&text(x).length<110);
  if(heading)heading.textContent=r.sign+' • Today’s Transit';
  const desc=$$('p',widget).find(x=>text(x).length>140&&/Libra|transit|celestial|planetary/i.test(text(x)));
  if(desc)desc.textContent=r.prediction;
  const meters=$$<HTMLElement>('.meter-fill',widget);
  [r.loveScore,r.careerScore,r.healthScore,Math.round((r.loveScore+r.careerScore)/2)].forEach((v,i)=>{let m=meters[i];if(!m)return;m.style.width=v+'%';let l=$$('span',m.parentElement!.parentElement!).find(x=>/^\d+%$/.test(text(x)));if(l)l.textContent=v+'%';});
 };
 buttons.forEach(b=>b.addEventListener('click',()=>{const z=ZODIAC_SIGNS.find(z=>label(b).includes(z.split(' ')[0].toLowerCase())||label(b).includes(z.slice(0,5).toLowerCase()));if(z){sign=z;void update();}}));
 if(page==='8'){
  $$('main button').filter(b=>/^(Today|Tomorrow|Weekly|Monthly|Yearly 2026 Comprehensive)$/.test(text(b))).forEach(b=>click(b,()=>{period=label(b).startsWith('yearly')?'YEARLY':label(b)==='weekly'?'WEEKLY':label(b)==='monthly'?'MONTHLY':'DAILY';void update();}));
  if(query.has('sign')||query.has('period'))void update();
 }
}
if(page==='2'){
 let d=new Date(),i=0;
 const cities=[CITY_PRESETS[1],CITY_PRESETS[0],CITY_PRESETS[2]];
 const update=()=>{
  const city=cities[i]!,day=d.toISOString().slice(0,10);
  const result=calculateDailyPanchang(day,city.label,city.latitude,city.longitude);
  set('#dateDisplayLabel',d.toLocaleDateString('en-IN',{weekday:'short',day:'numeric',month:'short',year:'numeric'})+' • '+result.tithi.paksha+' '+result.tithi.name);
  for(const [k,v] of Object.entries({'Tithi (Lunar Day)':result.tithi.name,'Nakshatra (Lunar Mansion)':result.nakshatra.name,'Yoga (Solar-Lunar Angle)':result.yoga.name,'Karana (Half Tithi)':result.karana.name}))fieldValue(document,k,v);
  writeLeaf(document,/Valid till Sunset/, 'Valid till Sunset ('+result.sunset+' IST)');
 };
 click($('#prevDayBtn'),()=>{d.setDate(d.getDate()-1);update()});
 click($('#nextDayBtn'),()=>{d.setDate(d.getDate()+1);update()});
 click($('#todayResetBtn'),()=>{d=new Date();update()});
 click($('#locChangeBtn'),()=>{i=(i+1)%cities.length;const el=$$('#locChangeBtn').at(0)?.previousElementSibling?.querySelector('span:nth-child(2)');if(el)el.textContent=cities[i]!.label;update();});
 // Original night/day mode toggle and styling remain unchanged.
}
if(page==='4'){
 const refresh=async()=>{
  if(!getToken())return;
  const wallet=await api('/wallet');
  set('#currentBalanceDisplay',money(wallet.balancePaise));set('#approxMinsText',Math.floor(wallet.balancePaise/2100)+' mins');void refreshBalance();for(const el of $$('header span,header div'))if(!el.children.length&&/^₹[\d,]+$/.test(text(el)))el.textContent=money(wallet.balancePaise);
  const body=$('#passbookTableWrapper tbody');const sample=body?.querySelector('tr');if(!body||!sample)return;
  const tmpl=sample.cloneNode(true) as HTMLElement;body.replaceChildren();
  wallet.recentTransactions.forEach((tx:any)=>{
   const row=tmpl.cloneNode(true) as HTMLElement,cells=$$('td',row);
   if(cells[0])cells[0].textContent=new Date(tx.createdAt).toLocaleDateString('en-IN');
   if(cells[1])cells[1].textContent=tx.description;
   if(cells[2])cells[2].textContent='#'+tx.id.slice(-8);
   if(cells[3])cells[3].textContent=(tx.amountPaise<0?'- ': '+ ')+money(Math.abs(tx.amountPaise));
   if(cells[4])cells[4].textContent=money(tx.balanceAfterPaise);
   body.append(row);
  });
 };
 click($('#mainProceedPayBtn'),async()=>{
  if(!needLogin())return;
  const amount=Number(text($('#summaryRechargeAmount')).replace(/[^\d.]/g,''))||499;
  if(!confirm('Simulate ₹'+amount+' wallet recharge? No real payment will be processed.'))return;
  const order=await api('/payments/recharge/initiate',{amountInr:amount,promoCode:amount===499?'VEDIC150':''});
  await api('/payments/recharge/verify',{paymentId:order.id,gatewayOrderId:order.gatewayOrderId,gatewaySignature:'demo-only'});
  await refresh();alert('Demo wallet balance updated. No actual payment made.');
 });
 click(btn(/Configure Auto-Recharge/),()=>{localStorage.setItem('astrodev_stitch_autorecharge','true');alert('Simulated auto-recharge preference saved. No automatic payments are enabled.');});
 click(btn(/Statement PDF/),()=>window.print());for(const b of $$('button[title="Download Tax Invoice"]'))click(b,()=>window.print());
 void refresh().catch(error);
}
if(page==='9'||page==='call'){
 const sid=query.get('id');
 let session:any=null;
 if(sid&&getToken())void api('/consultations/'+sid).then(async s=>{session=s;if(s.status==='WAITING')session=await api('/consultations/'+sid+'/start',{});if(page==='9'){const area=$('#chatScrollArea');const marker=$('#typingIndicator');if(area){for(const message of session.messages||[]){const bubble=document.createElement('div');bubble.className=message.senderRole==='CUSTOMER'?'flex items-start justify-end gap-2.5 ml-auto max-w-[92%] sm:max-w-[80%]':'flex items-start gap-2.5 max-w-[92%] sm:max-w-[82%]';const content=document.createElement('div');content.className=message.senderRole==='CUSTOMER'?'bg-primary text-on-primary rounded-2xl rounded-tr-xs p-4 font-body-md text-body-md':'bg-surface-container-low text-on-surface rounded-2xl rounded-tl-xs p-4 font-body-md text-body-md';content.textContent=message.content;bubble.append(content);area.insertBefore(bubble,marker||null);}}const b=session.booking?.birthProfile;if(b){replaceText(document,'Rahul Sharma (Male)',b.fullName);replaceText(document,'14 Aug 1994',b.birthDate);replaceText(document,'04:25 PM (Accurate)',b.birthTime);}const u=await api('/auth/me');replaceText(document,'₹63.00',money(u.walletBalancePaise));} }).catch(error);
 if(page==='9'){
  // Keep the actual original conversation layout and chart modal; append user's demo messages.
  const scroll=$('#chatScrollArea'),typing=$('#typingIndicator');
  if(sid){for(const node of $$<HTMLElement>('#chatScrollArea > div'))if(node.id!=='typingIndicator')node.classList.add('hidden');if(typing)typing.classList.add('hidden');}
  submit($('#chatForm'),async()=>{
   const message=val('#chatInput');if(!message)return;
   if(!sid||!needLogin())return;
   await api('/consultations/'+sid+'/messages',{content:message});
   const bubble=document.createElement('div');bubble.className='flex items-start justify-end gap-2.5 ml-auto max-w-[92%] sm:max-w-[80%]';
   const content=document.createElement('div');content.className='bg-primary text-on-primary rounded-2xl rounded-tr-xs p-4 font-body-md text-body-md font-semibold leading-relaxed';content.textContent=message;
   bubble.append(content);scroll?.insertBefore(bubble,typing||null);$<HTMLInputElement>('#chatInput')!.value='';if(scroll)scroll.scrollTop=scroll.scrollHeight;
  });
  const tick=()=>{if(!session)return;const secs=Math.max(0,Math.floor((Date.now()-Date.parse(session.startedAt||new Date().toISOString()))/1000));set('#activeTimer',String(Math.floor(secs/60)).padStart(2,'0')+':'+String(secs%60).padStart(2,'0'));const amt=money(Math.ceil(Math.max(0,secs-(session.booking?.isFreeTrial?300:0))/60)*session.ratePaisePerMin);set('#activeCost',amt);set('#sidebarDuration',Math.floor(secs/60)+'m '+secs%60+'s running');set('#sidebarSubtotal',amt);};
  if(sid){tick();setInterval(tick,1000);}
  for(const a of $$<HTMLAnchorElement>('header nav a')){if(/Vedic Charts/.test(text(a)))click(a,()=>{(window as any).toggleKundliModal?.(true)});else if(/Prescriptions/.test(text(a)))click(a,()=>alert('No remedies are prescribed in this simulated consultation.'));else if(/Live Room/.test(text(a)))click(a,()=>$('#chatInput')?.focus());}
  click($('#endSessionBtn'),async()=>{if(sid&&getToken())await api('/consultations/'+sid+'/end',{});go('/consultation/session/completed/'+(sid?'?id='+encodeURIComponent(sid):''));});
  click($('button[title="Exit to Bookings"]'),()=>go('/dashboard/'));
  click(btn(/Add Money Instantly/),()=>go('/wallet/'));
 } else {
  for(const b of $$('button')){
   if(text(b)==='call_end')click(b,async()=>{if(sid&&getToken())await api('/consultations/'+sid+'/end',{});go('/consultation/session/completed/'+(sid?'?id='+encodeURIComponent(sid):''));});
   if(text(b)==='mic'||text(b)==='videocam')click(b,()=>{let old=b.dataset.muted==='true';b.dataset.muted=String(!old);b.setAttribute('aria-pressed',String(!old));b.textContent=old?(b.dataset.icon||text(b)):(b.dataset.icon=text(b))+'_off';});
   if(text(b).includes('Add ₹'))click(b,()=>go('/wallet/'));
  }
 }
}
if(page==='14'){
 const sid=query.get('id');let rating=5;
 $$('#star-rating-container button').forEach((b,i)=>b.addEventListener('click',()=>rating=i+1));
 if(sid&&getToken())void api('/consultations/'+sid).then(async session=>{
  replaceText(document,'₹294.00',money(session.totalChargedPaise));fieldValue(document,'Session Duration',Math.floor(session.billedSeconds/60)+' mins '+session.billedSeconds%60+' secs');fieldValue(document,'Session Identifier',session.booking?.bookingCode||session.id);fieldValue(document,'Session Timestamp',new Date(session.startedAt||Date.now()).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})+' IST');const u=await api('/auth/me');replaceText(document,'₹186.00',money(u.walletBalancePaise));
 }).catch(()=>{});
 click(btn(/Submit Review & Save to Vault/),async()=>{
  if(!needLogin())return;let s=sid?await api('/consultations/'+sid):null;
  await api('/reviews',{bookingId:s?.booking?.id,rating,topic:s?.booking?.topic||'General Guidance',comment:val('#review-notes')||'Private demonstration feedback.'});
  alert('Your demo review is saved.');go('/dashboard/');
 });
 click(btn(/Download Summary/),()=>window.print());
 click(btn(/Add Money/),()=>go('/wallet/'));click(btn(/Reserve Slot/),()=>go('/book/?instant=false'));
 click(btn(/View full transcript/),()=>go('/consultation/session/?id='+encodeURIComponent(sid||'')));
}
if(page==='1'){
 async function render(){
  if(!getToken())return;
  const u=await api('/auth/me'),rows=await api('/bookings');replaceText(document,'Rahul Verma',u.fullName);replaceText(document,'Rahul Verma',u.fullName);for(const el of $$('span,div'))if(!el.children.length&&/^(₹499(\.00)?)$/.test(text(el)))el.textContent=money(u.walletBalancePaise);writeLeaf(document,/^Total: 7$/,'Total: '+rows.length);
  const cards=$$('.booking-card'),sample=cards[0];if(!sample||!rows.length)return;
  const parent=sample.parentElement!,template=sample.cloneNode(true) as HTMLElement;
  cards.forEach(x=>x.remove());
  rows.forEach((r:any)=>{
   const card=template.cloneNode(true) as HTMLElement;card.dataset.bookingStatus=r.status;
   const title=card.querySelector('h3');if(title)title.textContent=r.service?.name+' ('+r.topic+')';
   const code=$$('span',card).find(x=>text(x).startsWith('#ASTRO'));if(code)code.textContent=r.bookingCode;
   const b=btn(/Join Video Room Now/,card);if(b){b.textContent=r.status==='COMPLETED'?'View Summary':'Join Consultation';click(b,()=>go('/consultation/session/'+(r.status==='COMPLETED'?'completed/':r.format==='CHAT'?'':'call/')+'?id='+encodeURIComponent(r.session?.id||r.id)));}
   const cancel=btn(/Cancel$/,card);if(cancel)click(cancel,async()=>{if(confirm('Cancel this simulated booking?')){await api('/bookings/'+r.id+'/cancel',{reason:'Demo cancellation'},'PATCH');location.reload();}});
   const re=btn(/Reschedule/,card);if(re)click(re,async()=>{const date=prompt('Enter a new date (YYYY-MM-DD), 5 PM IST');if(date){await api('/bookings/'+r.id+'/reschedule',{newSlotStartIso:new Date(date+'T17:00:00+05:30').toISOString()},'PATCH');location.reload();}});
   parent.append(card);
  });
  $$('.filter-tab').forEach(tab=>tab.addEventListener('click',()=>{const k=tab.dataset.tab;$$('.booking-card').forEach(c=>c.hidden=k==='completed'?c.dataset.bookingStatus!=='COMPLETED':k==='cancelled'?c.dataset.bookingStatus!=='CANCELLED':k==='upcoming'?['COMPLETED','CANCELLED'].includes(c.dataset.bookingStatus||''):false);}));
 }
 void render().catch(error);
 submit($('main form'),async()=>{if(!needLogin())return;const name=val('main form input[type=text]');if(name)await api('/users/me',{fullName:name,preferredLanguage:val('input[name=lang]:checked')==='hi'?'hi':'en'},'PATCH');alert('Demo account preferences saved.');});
 click(btn(/Book Your First Free Chat/),()=>go('/book/'));
 for(const b of $$('main button'))if(/Book Again/.test(text(b)))click(b,()=>go('/book/'));
}
if(page==='21'){
 let service='svc_maha_mrityunjaya';let date=new Date(Date.now()+86400000).toISOString().slice(0,10);
 const catalogs=['svc_maha_mrityunjaya','svc_rudrabhishek','svc_navagraha','svc_kaal_sarp'];
 const bookingButtons=$$('main button').filter(b=>text(b)==='Book Pooja'||text(b).startsWith('View Details'));bookingButtons.forEach((b,i)=>click(b,()=>{service=catalogs[Math.floor(i/2)]||catalogs[0];$('#booking-console')?.scrollIntoView({behavior:'smooth'});}));
 $$('#date-selector button').forEach((b,i)=>click(b,()=>{date=new Date(Date.now()+(i+1)*86400000).toISOString().slice(0,10);selected($$('#date-selector button'),b);}));
 submit($('main form'),async()=>{
  if(!needLogin())return;
  const sankalpName=val('input[placeholder="e.g. Rajesh Vardhan"]');
  if(!sankalpName)throw Error('Enter the sankalp name.');
  if(!confirm('Confirm this simulated Vedic Pooja booking? No real payment or ritual is scheduled.'))return;
  await api('/astrology/pooja',{serviceId:service,sankalpName,preferredDate:date,gotra:val('input[placeholder*="Bharadwaj"]')||null,specialIntention:val('input[placeholder*="Fast recovery"]')||null});alert('Demo Pooja booking created.');go('/dashboard/');
 });
}
if(page==='6'){
 click(btn(/Book This Service/),()=>go('/tarot-reading/'));
 for(const b of $$('main button'))if(/Chat About|Will my|Is now|Why am I|How can I|What energetic/.test(text(b)))click(b,()=>go('/book/?topic=Tarot%20Reading'));
}
if(page==='18'){
 submit($('#support-ticket-form'),async()=>{
  await submitSupportTicket({fullName:val('#user-full-name'),mobile:val('#user-mobile-no'),category:val('#issue-category-select'),bookingRef:val('#booking-id-input'),message:val('#ticket-message-area')});
  $('#ticket-success-banner')?.classList.remove('hidden');alert('Demo support ticket saved locally. No message was sent.');
 });
}
if(page==='12'){
 let stars=5;
 $$('#interactive-star-group button').forEach((x,i)=>x.addEventListener('click',()=>stars=i+1));
 click(btn(/^Submit Review/),async()=>{if(!needLogin())return;const comment=val('#review-textarea');if(!comment)throw Error('Please enter your review.');await api('/reviews',{rating:stars,topic:'General Guidance',comment});alert('Private preview review saved.');$<HTMLTextAreaElement>('#review-textarea')!.value='';});
}
if(page==='5')click(btn(/Download PDF/),()=>window.print());
if(page==='20'){
 click(btn(/^chat Chat Now/),()=>go('/book/?format=CHAT'));
 click(btn(/Start Free Chat/),()=>go('/book/?format=CHAT'));
 for(const b of $$('main button'))if(/Call Now|Call Acharya/.test(text(b)))click(b,()=>go('/book/?format=AUDIO'));else if(/Book Video Slot/.test(text(b)))click(b,()=>go('/book/?format=VIDEO&instant=false'));
}
document.addEventListener('click',e=>{
 const target=(e.target as Element).closest('button');if(!target)return;
 const t=text(target);
 if(target.dataset.stitchAction)return;
 if(/Chat @|Chat Free|Chat with Acharya|Discuss on Chat/.test(t)){e.preventDefault();go('/book/?format=CHAT');}
 else if(/Call @/.test(t)){e.preventDefault();go('/book/?format=AUDIO');}
});
