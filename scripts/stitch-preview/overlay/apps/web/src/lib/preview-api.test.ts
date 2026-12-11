import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { previewRequest } from './preview-api';

const token='sites-demo-session';
const post=(path:string,body:unknown={},authenticated=true)=>previewRequest(path,{method:'POST',token:authenticated?token:null,body:JSON.stringify(body)});
const get=(path:string)=>previewRequest(path,{token});
describe('Private Sites walkthrough',()=>{
  beforeEach(()=>{
    const values=new Map<string,string>();
    vi.stubGlobal('window',{});
    vi.stubGlobal('localStorage',{getItem:(k:string)=>values.get(k)??null,setItem:(k:string,v:string)=>values.set(k,v)});
  });
  afterEach(()=>vi.unstubAllGlobals());
  it('keeps anonymous access closed, then opens a fictional account via the demo OTP',async()=>{
    await expect(previewRequest('/auth/me',{})).rejects.toThrow('sign in');
    await post('/auth/otp/request',{identifier:'test@example.test'},false);
    await expect(post('/auth/otp/verify',{code:'000000'},false)).rejects.toThrow('123456');
    const r=await post('/auth/otp/verify',{code:'123456'},false);
    expect(r.data).toMatchObject({accessToken:token,user:{fullName:'Demo Seeker',walletBalancePaise:100000}});
  });
  it('supports an instant chat booking, messages, completion, review and booking history',async()=>{
    await post('/auth/demo',{},false);
    const r=await post('/bookings',{serviceId:'chat-consultation',format:'CHAT',topic:'General Life Guidance',isInstant:true});
    const booking=r.data as {id:string;session:{id:string}};
    const sid=booking.session.id;
    await post('/consultations/'+booking.id+'/start');
    await post('/consultations/'+sid+'/messages',{content:'Preview test'});
    expect((await get('/consultations/'+sid)).data).toMatchObject({status:'ACTIVE',messages:expect.arrayContaining([expect.objectContaining({content:'Preview test'})])});
    await post('/consultations/'+sid+'/end');
    expect((await get('/consultations/'+sid)).data).toMatchObject({status:'COMPLETED',totalChargedPaise:0});
    await post('/reviews',{bookingId:booking.id,rating:5,topic:'General Life Guidance',comment:'Preview feedback'});
    expect((await get('/bookings')).data).toEqual(expect.arrayContaining([expect.objectContaining({status:'COMPLETED'})]));
    await expect(post('/reviews',{bookingId:booking.id,rating:5})).rejects.toThrow('already');
  });
  it('simulates a recharge exactly once and maintains a wallet passbook',async()=>{
    await post('/auth/demo',{},false);
    const order=(await post('/payments/recharge/initiate',{amountInr:499,promoCode:'VEDIC150'})).data as {id:string;gatewayOrderId:string};
    const body={paymentId:order.id,gatewayOrderId:order.gatewayOrderId,gatewaySignature:'demo-only'};
    await post('/payments/recharge/verify',body);
    await post('/payments/recharge/verify',body);
    expect((await get('/wallet')).data).toMatchObject({balancePaise:164900});
    expect((await get('/wallet/transactions')).data).toHaveLength(2);
  });
  it('persists birth profiles and saved deterministic reports',async()=>{
    await post('/auth/demo',{},false);
    const input={fullName:'Demo Seeker',birthDate:'1994-08-14',birthTime:'16:25',latitude:25.3176,longitude:82.9739,timezoneOffsetMinutes:330};
    await post('/users/me/birth-profiles',input);
    expect((await get('/users/me/birth-profiles')).data).toHaveLength(1);
    const r=(await post('/astrology/kundli/saved',input)).data as {reportId:string};
    expect((await get('/users/me/kundli-reports/'+r.reportId)).data).toMatchObject({subjectName:'Demo Seeker',calculation:expect.objectContaining({planets:expect.any(Array)})});
  });
});
