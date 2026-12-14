/**
 * Faithful Stitch export overlay. The client's HTML is the visual source of truth:
 * compile each original Tailwind theme, retain original markup and CSS, localize assets,
 * and add behavior through data attributes rather than rebuilding the screen.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';
import crypto from 'node:crypto';
import { load } from 'cheerio';
import postcss from 'postcss';
import tailwind from 'tailwindcss';
import forms from '@tailwindcss/forms';
import containerQueries from '@tailwindcss/container-queries';
import {build} from 'esbuild';

const root = path.resolve('docs/design-reference/stitch_migrated_copy_of_single_astrologer_platform_design_system');
const out=path.resolve('dist'), assets=path.join(out,'_stitch');
const routeMap = {
  '17':'','20':'astrologer','15':'services','11':'book','8':'horoscope','2':'panchang','13':'free-kundli',
  '7':'janam-kundli','19':'kundli-matching','3':'love-calculator','10':'calculators','6':'tarot',
  '16':'love-guidance','21':'pooja','4':'wallet','12':'reviews','18':'help','5':'terms','22':'login',
  '1':'dashboard','9':'consultation/session','14':'consultation/session/completed',
  'call':'consultation/session/call',
};
const refFile = n=>path.join(root,n==='call'?'astrodev_live_call_video_consultation_suite_1':'index.html_'+n,'code.html');
const clean = s => s.replace(/\s+/g,' ').trim();
const norm = s => clean(s).toLowerCase();
const hash = s => crypto.createHash('sha256').update(s).digest('hex').slice(0,16);
await fs.mkdir(assets,{recursive:true});
await fs.mkdir(path.join(assets,'images'),{recursive:true});
await fs.copyFile('apps/web/src/app/fonts/epilogue-latin.woff2',path.join(assets,'epilogue.woff2'));
await fs.copyFile('apps/web/src/app/fonts/plus-jakarta-sans-latin.woff2',path.join(assets,'jakarta.woff2'));
const iconCss = `@font-face{font-family:Epilogue;src:url('/_stitch/epilogue.woff2') format('woff2');font-weight:100 900;font-display:swap}
@font-face{font-family:'Plus Jakarta Sans';src:url('/_stitch/jakarta.woff2') format('woff2');font-weight:200 800;font-display:swap}
@font-face{font-family:'Material Symbols Outlined';src:url('/fonts/material-symbols-outlined.woff2') format('woff2');font-weight:100 700;font-display:block}
.material-symbols-outlined{font-family:'Material Symbols Outlined';font-weight:normal;font-style:normal;font-size:24px;line-height:1;letter-spacing:normal;text-transform:none;display:inline-block;white-space:nowrap;word-wrap:normal;direction:ltr;-webkit-font-feature-settings:'liga';font-feature-settings:'liga';-webkit-font-smoothing:antialiased}
@media print{header,footer,button,nav{display:none!important}main{padding-top:0!important}}
/* Responsive adaptations only; preserve Stitch desktop layout >=1366px. */
@media(min-width:1280px) and (max-width:1365px){body[data-stitch-page] [data-mobile-header]{padding-left:1.5rem;padding-right:1.5rem;gap:.75rem}body[data-stitch-page] [data-mobile-header] nav{gap:.95rem}body[data-stitch-page] [data-mobile-header]>div:last-child{gap:.5rem}}
@media(max-width:639px){body[data-stitch-page] {max-width:100%;overflow-x:hidden;}body[data-stitch-page] main{min-width:0}body[data-stitch-page] header>div{min-width:0}body[data-stitch-page] header>div>div{min-width:0}body[data-stitch-page] header img[alt="AstroDev Brand Logo"]{max-width:48px;height:auto}body[data-stitch-page] header [data-stitch-action=home]{gap:.35rem}body[data-stitch-page] header [data-stitch-action=home] span{font-size:16px}body[data-stitch-page] header .shrink-0,body[data-stitch-page] header .flex-shrink-0{flex-shrink:1}body[data-stitch-page] [data-mobile-header]>div:last-child{flex-wrap:wrap;gap:.25rem;max-width:100%}body[data-stitch-page] [data-mobile-header]>div:last-child>button,body[data-stitch-page] [data-mobile-header]>div:last-child>div.rounded-full,body[data-stitch-page] [data-mobile-header]>div:last-child>a[data-path="login"]{padding:.25rem .45rem;font-size:.75rem;line-height:1rem}body[data-stitch-page] [data-mobile-header] a.h-11{height:2rem;padding-left:.65rem;padding-right:.65rem;font-size:.75rem;white-space:nowrap}body[data-stitch-page] [data-mobile-header]>div:last-child>div.pl-1{padding-left:0}body[data-stitch-page] table{min-width:0}body[data-stitch-page="1"]>aside{position:static;width:100%;height:auto}body[data-stitch-page="1"]>div.pl-64{padding-left:0}body[data-stitch-page] [data-mobile-hidden]{display:none!important}body[data-stitch-page] .stitch-mobile-nav{display:block}body[data-stitch-page] [data-mobile-header]{flex-wrap:wrap;height:auto;min-height:5rem;padding:0.75rem 1rem;gap:.5rem;}body[data-stitch-page] header nav{display:flex!important;order:3;flex:1 0 100%;overflow-x:auto;white-space:nowrap;gap:.65rem;flex-wrap:nowrap;padding-bottom:.25rem;}body[data-stitch-page] main.pt-\\[112px\\]{padding-top:11.75rem;}}
[data-stitch-action]{cursor:pointer} [data-stitch-action]:focus-visible{outline:2px solid var(--stitch-primary,#f7ee7a);outline-offset:2px}
`;
await fs.writeFile(path.join(assets,'fonts.css'),iconCss);

function dest(label,context='',page=''){
 let t=norm(label), c=norm(context);
 if(!t) return null;
 if(t==='home'||t==='temple_hindu home'||t==='home home'||t.includes('astrodevvedic sanctuary')) return '/';
 if(t.includes('order history'))return '/dashboard/#bookings-panel';
 if(t.includes('family profiles')||t.includes('account settings'))return '/dashboard/#settings-panel';
 if(t.includes('kundli & horoscope'))return '/free-kundli/';
 if(t.includes('consultations')&&!t.includes('verified')&&!t.includes('voice')&&!t.includes('video')&&t.length<30)return '/book/';
 if(t.includes('+ recharge'))return '/wallet/';
 if(t==='consultations'||t==='consultation'||t.includes('first chat free')||t.includes('start free chat')||t.includes('start chat')||t.includes('chat with astrologer')||t.includes('chat with acharya')||t.includes('discuss on chat')||t.includes('discuss with acharya')||t.includes('chat @')||t.includes('chat free')||t.includes('chat now')||t.includes('speak with pandit')||t.includes('ask this on chat')||t.includes('consult for')) return '/book/?format=CHAT&instant=true';
 if(t.includes('booking')&&(t.includes('view')||t.includes('my bookings')))return '/dashboard/';
 if(t.includes('video')&&(t.includes('book')||t.includes('schedule')||t.includes('session')||t.includes('slot')))return '/book/?format=VIDEO&instant=false';
 if(t.includes('instant voice consultation'))return '/book/?format=AUDIO';
 if(t.includes('call')&&(t.includes('book')||t.includes('call astrologer')||t.includes('instant voice')||t.includes('call @')||t.includes('call now')||t.includes('call acharya')))return '/book/?format=AUDIO';
 if(t==='horoscope'||t.includes('daily horoscope')||t.includes('read forecast')||t.includes('read full horoscope'))return '/horoscope/';
 if(t.includes('weekly predictions'))return '/horoscope/?period=WEEKLY';
 if(t.includes('monthly forecast'))return '/horoscope/?period=MONTHLY';
 if(t.includes('yearly 2026')||t.includes('2026 forecast'))return '/horoscope/?period=YEARLY';
 if(t==='free services'||t==='services'||t.includes('view all services'))return '/services/';
 if(t==='calculators'||t.includes('all 18 calculators')||t.includes('moon sign & nakshatra')||t.includes('compute numbers'))return '/calculators/';
 if(t==='panchang'||t.includes('shubh muhurat')||t.includes('today\'s almanac'))return '/panchang/';
 if(t==='about'||t.includes('about acharya'))return '/astrologer/';
 if(t==='reviews'||t.includes('reviews given'))return '/reviews/';
 if(t==='sign in'||t.includes('sign in')||t==='login')return '/login/';
 if(t.includes('free janam kundli')||t.includes('free kundli')||t.includes('generate kundli')||t.includes('my kundlis'))return '/free-kundli/';
 if(t.includes('kundli matching')||t.includes('match charts'))return '/kundli-matching/';
 if(t.includes('love & compatibility')||t.includes('calculate compatibility')||t.includes('love calculator'))return '/love-calculator/';
 if(t.includes('wallet')||t==='add'||t.includes('recharge add')||t.includes('add money'))return '/wallet/';
 if(t.includes('my account')||t.includes('dashboard'))return '/dashboard/';
 if(t.includes('pooja')||t.includes('hawan')||t.includes('specialized remedies')||t.includes('remedies & mantras'))return '/pooja/';
 if(t.includes('tarot'))return '/tarot/';
 if(t.includes('terms')||t.includes('privacy')||t.includes('governance'))return '/terms/';
 if(t.includes('support')||t.includes('help'))return '/help/';
 if(t.includes('love & relationship')||t.includes('love guidance')||t==='topics')return '/love-guidance/';
 if(t==='learn more arrow_forward'||t.includes('calculate now')||t==='calculate arrow_forward'){
  if(c.includes('tarot'))return '/tarot/';
  if(c.includes('panchang')||c.includes('muhurat'))return '/panchang/';
  if(c.includes('matching'))return '/kundli-matching/';
  if(c.includes('love'))return '/love-calculator/';
  if(c.includes('horoscope'))return '/horoscope/';
  if(c.includes('pooja'))return '/pooja/';
  if(c.includes('kundli')&&!c.includes('matching'))return '/free-kundli/';
  return '/calculator-detail/?tool='+encodeURIComponent(c.split(' ').slice(0,5).join(' '));
 }
 if(t.includes('view sample pdf'))return '/free-kundli/';
 return null;
}

const cssGroups = new Map(), generated=[];
for(const [n,route] of Object.entries(routeMap)){
 const raw=await fs.readFile(refFile(n),'utf8'), $=load(raw);
 const origScript=$('script').filter((_,e)=>$(e).text().includes('tailwind.config')).first();
 if(!origScript.length)throw Error('Missing config '+n);
 const ctx={tailwind:{}};
 vm.runInNewContext(origScript.text(),ctx,{timeout:1000});
 const config=JSON.parse(JSON.stringify(ctx.tailwind.config));
 const pluginSrc=$('script[src*="tailwindcss"]').attr('src')||'';
 // Preserve the two actual exported Stitch token sets and exact utility values.
 const groupKey=hash(JSON.stringify(config)+pluginSrc);
 if(!cssGroups.has(groupKey))cssGroups.set(groupKey,{config,pluginSrc,raws:[]});
 cssGroups.get(groupKey).raws.push(raw);
 $('script[src*="tailwindcss"]').remove();origScript.remove();
 $('link[href*="fonts.googleapis.com"],link[href*="fonts.gstatic.com"]').remove();
 $('head').append(`<link rel="stylesheet" href="/_stitch/fonts.css"><link rel="stylesheet" href="/_stitch/${groupKey}.css"><meta name="robots" content="noindex,nofollow"><script defer src="/_stitch/runtime.js"></script>`);
 $('body').attr('data-stitch-page',n);
 // Strip fixed-viewport snapshot capture artifacts (e.g. SnapDOM) so pages stay responsive and centered.
 $('#snapdom-sandbox,[data-snapdom-sandbox]').remove();
 const htmlStyle=$('html').attr('style');
 if(htmlStyle&&(/\b(width|height)\s*:/i.test(htmlStyle)||/\boverflow\s*:\s*hidden/i.test(htmlStyle)))$('html').removeAttr('style');
 $('img').each((_,el)=>{
  const src=$(el).attr('src')||'';
  if(src.startsWith('data:image/')){
   const [prefix,b64]=src.split(',',2);const ext=prefix.includes('svg')?'svg':prefix.includes('jpeg')?'jpg':'png';
   const bytes=Buffer.from(b64,'base64'), name=hash(bytes)+'.'+ext;
   generated.push(fs.writeFile(path.join(assets,'images',name),bytes));
   $(el).attr('src','/_stitch/images/'+name);
  } else if(src.includes('lh3.googleusercontent.com')){
   // Original URLs returned HTTP 403. Use the original included project images,
   // not fabricated/remote substitutes; keep every original crop and dimension.
   const alt=$(el).attr('alt')||'';
   $(el).attr('data-original-asset','unavailable');
   $(el).attr('src',alt.includes('Video Stream')?'/images/acharya-video-bg.png':alt.includes('Self View')?'/images/client-self-view.png':'/images/acharya-meditation-thumb.png');
  }
 });
 // Replace placeholder anchors only. Text and class names remain exactly as exported.
 $('a[href="#"]').each((_,el)=>{
  const label=clean($(el).text()), context=clean($(el).parent().parent().find('h2,h3,h4').first().text());
  if(norm(label).includes('logout')){$(el).attr('data-stitch-action','logout');return;}
  const to=dest(label,context,n); if(to)$(el).attr('href',to);
  else if(label.toLowerCase().includes('google play')||label.toLowerCase().includes('app store'))$(el).attr('data-stitch-action','unavailable');
 });
 // Original header logo is a non-link wrapper. Wire it up without changing markup.
 $('header img[alt="AstroDev Brand Logo"]').each((_,el)=>$(el).parent().attr({'data-stitch-action':'home',tabindex:'0',role:'link','aria-label':'AstroDev home'}));
 // Original header uses desktop spacing; restrict only existing elements for narrow devices.
 const headerRow=$('header').first().children('div').first();if(headerRow.length&&headerRow.hasClass('h-20'))headerRow.attr('data-mobile-header','');
 // Every originally-authored control keeps its markup; the bridge recognizes page-specific IDs/text.
 // Disable original prototype side effects where the bridge implements the actual action.
 if(n==='13')$('#freeKundliForm').removeAttr('onsubmit');
 if(n==='22')$('button[onclick="simulateGetOtp()"],button[onclick="simulateVerifyProcess()"]').removeAttr('onclick');
 if(n==='4')$('#mainProceedPayBtn').removeAttr('onclick');
 if(n==='4')$('input[placeholder*="Card Number"],input[placeholder="MM / YY"],input[placeholder="CVV"],input[placeholder="Name on Card"]').attr({'readonly':'readonly','autocomplete':'off','title':'Simulated preview only — do not enter real payment details'});
 if(n==='9'){
  // Keep the chart modal and quick prompt controls. Replace fake chat, time and end action with shared state.
  const script=$('script').filter((_,e)=>$(e).text().includes('Live Timer Simulation')).first();
  script.text(script.text().replace(/setInterval\(\(\) => \{[\s\S]*?\}, 1000\);/,'').replace(/const chatForm = document.getElementById\('chatForm'\);[\s\S]*?\n    \}/, '$&'));
 }
 if(n==='18')$('#support-ticket-form').removeAttr('onsubmit');
 if(n==='21')$('form').removeAttr('onsubmit');
 // Preserve all existing design sample text, except real-payment affordances are simulation-only.
 if(n==='4'){ $('input[type=password]').attr('readonly','readonly'); $('span').filter((_,e)=>clean($(e).text())==='Live Gateway Active'&&!$(e).children().length).text('Demo Gateway Active'); }
 const page=path.join(out,route);await fs.mkdir(page,{recursive:true});await fs.writeFile(path.join(page,'index.html'),$.html());
 if(n==='20'){await fs.mkdir(path.join(out,'about'),{recursive:true});await fs.writeFile(path.join(out,'about/index.html'),$.html());}
}
await Promise.all(generated);
// Include classes used by the original inline scripts and the interaction layer in the scanner.
const bridge=await fs.readFile('scripts/stitch/runtime.ts','utf8');
for(const [key,{config,pluginSrc,raws}] of cssGroups){
 const plugins=[];
 if(pluginSrc.includes('plugins=form'))plugins.push(forms);
 if(pluginSrc.includes('container-queries'))plugins.push(containerQueries);
 const css=await postcss([tailwind({...config,content:[...raws.map(raw=>({raw,extension:'html'})),{raw:bridge,extension:'ts'}],plugins})]).process('@tailwind base;@tailwind components;@tailwind utilities;', {from:undefined});
 await fs.writeFile(path.join(assets,key+'.css'),css.css);
}
await build({entryPoints:['scripts/stitch/runtime.ts'],outfile:path.join(assets,'runtime.js'),bundle:true,minify:true,format:'iife',platform:'browser',target:['es2020'],alias:{'@':path.resolve('apps/web/src')},define:{'process.env.NEXT_PUBLIC_ASTRODEV_PREVIEW':'"1"','process.env.NODE_ENV':'"production"','process.env.NEXT_PUBLIC_API_URL':'undefined','process.env.NEXT_PUBLIC_WS_URL':'undefined'}});
console.log('Stitch export overlay: 23 canonical screens + About alias; original theme CSS compiled into '+cssGroups.size+' groups.');
