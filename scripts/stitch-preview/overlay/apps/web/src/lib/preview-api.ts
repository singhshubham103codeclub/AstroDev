/**
 * Explicit Sites-only frontend simulation. Not authentication, real booking,
 * payment processing, provider delivery, or a production database.
 * Do not use real personal or payment data here.
 */
import { UserRole, type AuthUserSummary, type ApiPaginationMeta, type PublicReviewSummary, type PlatformConfigResponse } from '@astrodev/types';
import { calculateJanamKundli } from '@astrodev/utils';
import { ApiClientError } from './api';
import { FALLBACK_ASTROLOGER, FALLBACK_SERVICES } from '@/services/astrology.service';

// This flag is enabled only by the private static Sites build.
export const IS_PREVIEW = process.env.NEXT_PUBLIC_ASTRODEV_PREVIEW === '1';

// Simulation accepts heterogeneous route fixtures at this one adapter boundary.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>;
type State = {
  user: AuthUserSummary | null;
  otpRequested: boolean;
  bookings: Row[];
  sessions: Row[];
  profiles: Row[];
  reports: Row[];
  transactions: Row[];
  payments: Row[];
  notices: Row[];
  reviews: Row[];
};
const KEY='astrodev_sites_preview_v1';
const now=()=>new Date().toISOString();
const id=(prefix:string)=>prefix+'_'+crypto.randomUUID();
const initial=():State=>({user:null,otpRequested:false,bookings:[],sessions:[],profiles:[],reports:[],transactions:[],payments:[],notices:[],reviews:[]});
function read():State {
  try { return JSON.parse(localStorage.getItem(KEY)||'null') ?? initial(); } catch { return initial(); }
}
function write(state:State) {localStorage.setItem(KEY,JSON.stringify(state));}
function fail(message:string,status=400):never {throw new ApiClientError(status,'PREVIEW',message);}
function account(s:State,token?:string|null):AuthUserSummary {
  if(token!=='sites-demo-session'||!s.user) fail('Please sign in to the private preview.',401);
  return s.user!;
}
function credit(s:State,amount:number,type:string,description:string){
  if(!s.user) return;
  s.user.walletBalancePaise+=amount;
  s.transactions.unshift({id:id('tx'),amountPaise:amount,type,balanceAfterPaise:s.user.walletBalancePaise,description,createdAt:now()});
}
function paginate(rows:Row[],q:URLSearchParams) {
  const page=Math.max(1,Number(q.get('page')||1)),limit=Math.max(1,Math.min(100,Number(q.get('limit')||15)));
  return {data:rows.slice((page-1)*limit,page*limit),meta:{page,limit,total:rows.length,totalPages:Math.max(1,Math.ceil(rows.length/limit))}};
}
export async function previewRequest(path:string,options:RequestInit & {token?:string|null}):Promise<{data:unknown;meta?:ApiPaginationMeta & {summary?:PublicReviewSummary}}>{
  if(typeof window==='undefined') fail('Preview is available in the browser only.',503);
  const [pathname,search='']=path.split('?');
  const q=new URLSearchParams(search);
  const method=options.method||'GET';
  const b:Row=typeof options.body==='string'?JSON.parse(options.body):{};
  if (method === 'GET' && pathname === '/platform/config') {
    return { data: {
      maintenanceMode: false, maintenanceBanner: '', minRechargeInr: 199, freeTrialEnabled: true,
      rechargePacks: [199, 499, 999, 1999, 4999].map(amountInr => ({
        amountInr, bonusPaise: 0, featured: amountInr === 499, tag: 'Preview credits',
      })),
      activePromos: [],
    } satisfies PlatformConfigResponse };
  }
  const s=read();
  const out=(data:unknown)=>{write(s);return {data};};
  const auth=()=>account(s,options.token);
  if(pathname==='/auth/otp/request'){
    s.otpRequested=true;
    return out({sent:true,devOtpPreview:'123456'});
  }
  if(pathname==='/auth/otp/verify'||pathname==='/auth/login'||pathname==='/auth/register'||pathname==='/auth/demo'){
    if(pathname==='/auth/otp/verify'&&(!s.otpRequested||b.code!=='123456')) fail('Use the private preview code 123456 after requesting it.');
    // Never store entered email, mobile or password. Only a fictional demo profile.
    if(!s.user) {
      s.user={id:'preview-seeker',fullName:'Demo Seeker',email:'demo@example.test',phone:null,role:UserRole.CUSTOMER,walletBalancePaise:100000,isFirstChatFreeUsed:false,preferredLanguage:'en'};
      s.notices=[{id:'welcome',title:'Welcome to AstroDev',body:'This is your private simulated account. No real transactions are made.',createdAt:now(),readAt:null,isRead:false}];
      s.transactions=[{id:'opening',type:'RECHARGE_CREDIT',amountPaise:100000,balanceAfterPaise:100000,description:'Preview opening balance (not real money)',createdAt:now()}];
    }
    s.otpRequested=false;
    return out({accessToken:'sites-demo-session',user:s.user});
  }
  if(pathname==='/auth/me') return out(auth());
  if(pathname==='/auth/logout') return out({success:true});
  if(pathname==='/astrologers/primary') return out(FALLBACK_ASTROLOGER);
  if(pathname==='/services') return out(FALLBACK_SERVICES.filter(r=>!q.get('category')||r.category===q.get('category')));
  if(pathname?.endsWith('/slots')){
    const date=q.get('date')||now().slice(0,10);
    return out({slots:Array.from({length:18},(_,i)=>{
      const hour=9+Math.floor(i/2),min=i%2?'30':'00';
      const iso=new Date(date+'T'+String(hour).padStart(2,'0')+':'+min+':00+05:30').toISOString();
      return {slotStartIso:iso,labelIst:hour+':'+min+' IST',available:Date.parse(iso)>Date.now()&&!s.bookings.some(x=>x.scheduledStartAt===iso&&x.status==='CONFIRMED')};
    })});
  }
  if(pathname==='/reviews'){
    if(method==='GET') {
      // This isolated preview has no moderation service. Submitted feedback stays private.
      const page = paginate([],q);
      const summary = {totalCount:0, verifiedCount:0, averageRating:null,
        ratingHistogram:[5,4,3,2,1].map(stars=>({stars,count:0,percentage:0}))};
      return {...page,meta:{...page.meta,summary}};
    }
    const u=auth();
    if(s.reviews.some(x=>x.bookingId&&x.bookingId===b.bookingId)) fail('A review has already been saved for this session.');
    const r={id:id('review'),...b,isVerified:false,isPublished:false,moderationStatus:'FLAGGED',createdAt:now(),user:{fullName:u.fullName}};
    s.reviews.unshift(r); return out(r);
  }
  // Existing deterministic services use their original local calculation fallbacks.
  if(pathname==='/astrology/kundli/saved'){
    auth(); const calculation=calculateJanamKundli({birthDate:b.birthDate,birthTime:b.birthTime,latitude:b.latitude,longitude:b.longitude,timezoneOffsetMinutes:b.timezoneOffsetMinutes});
    const report={id:id('kundli'),subjectName:b.fullName,createdAt:now(),calculation,input:b};s.reports.unshift(report);
    return out({reportId:report.id,calculation});
  }
  if(pathname==='/astrology/pooja'){
    auth(); const service=FALLBACK_SERVICES.find(x=>x.id===b.serviceId||x.slug===b.serviceId);
    if(!service) fail('Select a valid offering.');
    if(s.user!.walletBalancePaise<service!.pricePaise) fail('Insufficient simulated wallet balance. Add demo credits first.');
    credit(s,-service!.pricePaise,'POOJA_DEBIT','Simulated pooja booking');
    return out({id:id('pooja'),...b,amountPaise:service!.pricePaise,status:'CONFIRMED',createdAt:now(),service});
  }
  if(pathname==='/users/me'){
    const u=auth(); if(method==='PATCH'){if(b.fullName)u.fullName=b.fullName;if(b.preferredLanguage)u.preferredLanguage=b.preferredLanguage;}
    return out(u);
  }
  if(pathname==='/users/me/birth-profiles'){
    auth(); if(method==='POST'){const row={id:id('profile'),...b};s.profiles.unshift(row);return out(row);}
    return out(s.profiles);
  }
  if(pathname?.startsWith('/users/me/birth-profiles/')&&method==='DELETE'){auth();s.profiles=s.profiles.filter(x=>x.id!==pathname.split('/').pop());return out({success:true});}
  if(pathname==='/users/me/kundli-reports'){auth();return out(s.reports);}
  if(pathname?.startsWith('/users/me/kundli-reports/')){auth();const report=s.reports.find(x=>x.id===pathname.split('/').pop());if(!report)fail('Saved report not found.',404);return out(report);}
  if(pathname==='/users/me/notifications'){auth();return out(s.notices);}
  if(pathname?.includes('/notifications/')&&pathname.endsWith('/read')){auth();const row=s.notices.find(x=>x.id===pathname.split('/')[4]);if(row){row.readAt=now();row.isRead=true;}return out(row);}
  if(pathname==='/wallet'){const u=auth();return out({id:'preview-wallet',balancePaise:u.walletBalancePaise,availablePaise:u.walletBalancePaise,lockedPaise:0,recentTransactions:s.transactions.slice(0,10)});}
  if(pathname==='/wallet/transactions'){auth();return paginate(s.transactions,q);}
  if(pathname==='/payments/recharge/initiate'){
    auth();const amount=Number(b.amountInr)*100;if(!Number.isFinite(amount)||amount<100||amount>10000000)fail('Invalid simulated recharge amount.');
    const p={id:id('pay'),gatewayOrderId:id('demo_order'),provider:'Preview (no real charge)',amountPaise:amount,bonusPaise:b.promoCode==='VEDIC150'&&amount===49900?15000:0,verified:false,metadata:{checkoutConfig:{mode:'preview',devSignatureHint:'demo-only',sampleGatewayPaymentId:'demo-payment'}}};s.payments.unshift(p);return out(p);
  }
  if(pathname==='/payments/recharge/verify'){
    auth();const p=s.payments.find(x=>x.id===b.paymentId&&x.gatewayOrderId===b.gatewayOrderId);if(!p||b.gatewaySignature!=='demo-only')fail('Invalid preview checkout.');
    if(!p!.verified){credit(s,p!.amountPaise+p!.bonusPaise,'RECHARGE_CREDIT','Simulated recharge');p!.verified=true;}return out({wallet:{balancePaise:s.user!.walletBalancePaise}});
  }
  if(pathname==='/bookings'){
    const u=auth(); if(method==='GET')return paginate(s.bookings,q);
    const service=FALLBACK_SERVICES.find(x=>x.id===b.serviceId||x.slug===b.serviceId);
    if(!service)fail('Choose a valid consultation.');
    const bookingId=id('booking'),sid=id('session'),free=b.format==='CHAT'&&b.isInstant&&!u.isFirstChatFreeUsed;
    const rate=service!.ratePerMinPaise??2100;
    if(!free&&u.walletBalancePaise<rate*5)fail('Add simulated credits to reserve this consultation.');
    if(!b.isInstant&&s.bookings.some(x=>x.scheduledStartAt===b.slotStartIso&&x.status==='CONFIRMED'))fail('That time slot is already reserved.');
    const row={id:bookingId,bookingCode:'DEMO-'+bookingId.slice(-8).toUpperCase(),format:b.format,topic:b.topic,status:'CONFIRMED',scheduledStartAt:b.slotStartIso||now(),estimatedPaise:free?0:rate*5,isInstant:b.isInstant,isFreeTrial:free,service,astrologer:FALLBACK_ASTROLOGER,user:u,birthProfile:b.birthDetails||s.profiles.find(x=>x.id===b.birthProfileId)||null,session:{id:sid,status:'WAITING'},idempotencyKey:b.idempotencyKey};
    s.bookings.unshift(row);
    s.sessions.unshift({id:sid,status:'WAITING',ratePaisePerMin:rate,startedAt:null,billedSeconds:0,totalChargedPaise:0,remediesJson:[],summaryNote:null,messages:[{id:id('msg'),senderRole:'ASTROLOGER',content:'Namaste! This is a simulated conversation. No live astrologer is connected.',createdAt:now()}],astrologer:FALLBACK_ASTROLOGER,booking:row});
    return out(row);
  }
  if(pathname?.startsWith('/bookings/')){
    auth();const parts=pathname.split('/');const row=s.bookings.find(x=>x.id===parts[2]);if(!row)fail('Booking not found.',404);
    if(parts[3]==='reschedule'){row!.scheduledStartAt=b.newSlotStartIso;row!.status='RESCHEDULED';}
    if(parts[3]==='cancel'){row!.status='CANCELLED';row!.session.status='CANCELLED';}
    return out(row);
  }
  if(pathname?.startsWith('/consultations/')){
    auth();const parts=pathname.split('/'),session=s.sessions.find(x=>x.id===parts[2]||x.booking.id===parts[2]);
    if(!session)fail('No saved preview session. Create a booking first.',404);
    const row=s.bookings.find(x=>x.id===session!.booking.id);
    if(parts[3]==='start'&&session!.status==='WAITING'){session!.status='ACTIVE';session!.startedAt=now();if(row){row.status='IN_PROGRESS';row.session.status='ACTIVE';}}
    if(parts[3]==='messages'){if(session!.status==='COMPLETED')fail('Session already completed.');session!.messages.push({id:id('msg'),senderRole:'CUSTOMER',content:String(b.content).slice(0,2000),createdAt:now()});return out(session!.messages.at(-1));}
    if(parts[3]==='end'&&session!.status!=='COMPLETED'){const seconds=Math.max(0,Math.floor((Date.now()-Date.parse(session!.startedAt||now()))/1000));session!.billedSeconds=seconds;session!.totalChargedPaise=Math.min(s.user!.walletBalancePaise, Math.ceil(Math.max(0,seconds-(row?.isFreeTrial?300:0))/60)*session!.ratePaisePerMin);if(session!.totalChargedPaise)credit(s,-session!.totalChargedPaise,'CONSULTATION_DEBIT','Simulated consultation');session!.status='COMPLETED';session!.summaryNote='Private demonstration completed. No real consultation took place.';if(row){row.status='COMPLETED';row.session={id:session!.id,status:'COMPLETED',billedSeconds:seconds,totalChargedPaise:session!.totalChargedPaise};if(row.isFreeTrial)s.user!.isFirstChatFreeUsed=true;}}
    if(parts[3]==='media-token')return out({isConfigured:false,provider:'Simulated preview — no live media'});
    return out(session);
  }
  fail('This service is not connected in the private frontend preview.',503);
}
