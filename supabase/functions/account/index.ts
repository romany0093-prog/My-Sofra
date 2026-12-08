// My Sofra – account edge function: sign-up, kitchen staff, WhatsApp OTP, password reset.
// Runs with the service role; every action re-checks its inputs. Deploy with verify_jwt = false
// (sign-up and reset are for signed-out users); signed-in actions check the bearer token here.
import { createClient } from 'npm:@supabase/supabase-js@2.45.4';
import postgres from 'npm:postgres@3.4.4';

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
const sql = postgres(Deno.env.get('SUPABASE_DB_URL')!, { max: 2, prepare: false });
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
class Fail extends Error { constructor(public code: string, public ar: string, public en: string) { super(code); } }
const need = (c: unknown, code: string, ar: string, en: string) => { if (!c) throw new Fail(code, ar, en); };
const email = (phone: string) => phone + '@users.mysofra.app';
const sha = async (s: string) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))).map((b) => b.toString(16).padStart(2, '0')).join('');
function normPhone(p: unknown) {
  let d = String(p ?? '').replace(/[٠-٩]/g, (c) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(c))).replace(/\D/g, '');
  if (d.startsWith('0020')) d = d.slice(2);
  if (d.startsWith('01') && d.length === 11) d = '2' + d;
  if (d.startsWith('1') && d.length === 10) d = '20' + d;
  return /^201[0125]\d{8}$/.test(d) ? d : null;
}
async function settings() { const [r] = await sql`select data from settings where id = 1`; return r?.data ?? {}; }
async function caller(req: Request) {
  const tok = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  const { data } = await admin.auth.getUser(tok); need(data?.user, 'AUTH', 'سجل دخول', 'Sign in');
  const [p] = await sql`select * from profiles where id = ${data.user!.id}`; need(p && p.status === 'active', 'AUTH', 'سجل دخول', 'Sign in'); return p;
}
async function createUser(phone: string, password: string) {
  const { data, error } = await admin.auth.admin.createUser({ email: email(phone), password, email_confirm: true });
  if (error) throw new Fail('AUTH_CREATE', 'تعذر إنشاء الحساب', 'Could not create the account');
  return data.user!.id;
}
async function checkNew(phone: string | null, username: string, password: string) {
  need(phone, 'PHONE', 'رقم موبايل مصري غير صحيح', 'Invalid Egyptian mobile number');
  need(/^[a-z0-9_.]{3,20}$/.test(username), 'USERNAME', 'اسم المستخدم من ٣ لـ ٢٠ حرف إنجليزي أو أرقام', 'Username: 3–20 letters/digits');
  need(password.length >= 8, 'PW', 'كلمة المرور ٨ أحرف على الأقل', 'Password must be at least 8 characters');
  const [a] = await sql`select 1 from profiles where phone = ${phone}`; need(!a, 'PHONE_TAKEN', 'رقم الموبايل مسجل قبل كده', 'Phone already registered');
  const [b] = await sql`select 1 from profiles where username = ${username}`; need(!b, 'USER_TAKEN', 'اسم المستخدم مستخدم', 'Username taken');
}
const notifyAdmins = (title: string, body: string, link: string) => sql`insert into notifs ("to", title, body, link) select id, ${title}, ${body}, ${link} from profiles where role = 'admin' and status = 'active'`;

async function signup(f: any) {
  const phone = normPhone(f.phone), username = String(f.username || '').trim().toLowerCase(), password = String(f.password || '');
  await checkNew(phone, username, password);
  const role = f.role === 'chef' ? 'chef' : f.role === 'courier' ? 'courier' : 'customer';
  const name = String(f.name || '').trim(); need(name.length >= 3, 'REQ', 'اكتب اسمك', 'Enter your name');
  let area: any = null;
  if (role === 'chef') { [area] = await sql`select * from areas where id = ${String(f.area || '')}`; need(area, 'AREA', 'اختار المنطقة', 'Choose an area'); need(String(f.kitchenName || '').trim(), 'REQ', 'اكتب اسم المطبخ', 'Kitchen name required'); }
  if (role === 'courier') need(/^[23]\d{13}$/.test(String(f.nationalId || '')), 'NID', 'الرقم القومي ١٤ رقم', 'National ID: 14 digits');
  const id = await createUser(phone!, password);
  try {
    await sql.begin(async (t) => {
      await t`insert into profiles (id, role, name, username, phone, email, status, vehicle, areas)
        values (${id}, ${role}, ${name}, ${username}, ${phone}, ${f.email || null}, ${role === 'courier' ? 'pending' : 'active'}, ${role === 'courier' ? String(f.vehicle || 'motorcycle') : null}, ${role === 'courier' ? [].concat(f.areas || []).filter(Boolean) : []})`;
      if (role === 'courier') await t`insert into kyc (user_id, national_id) values (${id}, ${String(f.nationalId)})`;
      if (role === 'chef') {
        const [k] = await t`insert into kitchens (owner_id, name, type, gov, area, lat, lng, areas_served, cuisines, bio, status, phone, whatsapp, address, plan_id)
          values (${id}, ${t.json({ ar: f.kitchenName, en: f.kitchenNameEn || f.kitchenName })}, ${f.type === 'commercial' ? 'commercial' : 'home'}, ${area.gov}, ${area.id}, ${+f.lat || area.lat}, ${+f.lng || area.lng}, ${[area.id]},
            ${[].concat(f.cuisines || []).filter(Boolean)}, ${t.json({ ar: f.bio || '', en: '' })}, 'pending', ${phone}, ${normPhone(f.whatsapp) || phone}, ${t.json({ ar: f.address || '', en: '' })}, 'starter') returning id`;
        await t`update profiles set kitchen_id = ${k.id} where id = ${id}`;
      }
      await t`insert into audit (by, action, entity, data) values (${id}, 'register', ${'user:' + id}, ${t.json({ role })})`;
    });
  } catch (e) { await admin.auth.admin.deleteUser(id); throw e; }
  if (role === 'chef') await notifyAdmins('مطبخ جديد في انتظار المراجعة', String(f.kitchenName), '#/admin/kitchens');
  if (role === 'courier') await notifyAdmins('مندوب جديد في انتظار المراجعة', name, '#/admin/couriers');
  return { ok: true };
}
async function addStaff(req: Request, f: any) {
  const me = await caller(req); need(me.role === 'chef' && me.kitchen_id, 'FORBIDDEN', 'لصاحب المطبخ فقط', 'Owner only');
  const [k] = await sql`select plan_id from kitchens where id = ${me.kitchen_id}`; need(['growth', 'premium'].includes(k?.plan_id), 'PLAN', 'حسابات الموظفين متاحة في Growth و Premium', 'Staff accounts need Growth or Premium');
  const phone = normPhone(f.phone), username = String(f.username || '').trim().toLowerCase(), password = String(f.password || '');
  await checkNew(phone, username, password);
  const perms = [].concat(f.perms || ['orders']).filter((p: string) => ['orders', 'menu'].includes(p));
  const id = await createUser(phone!, password);
  try { await sql`insert into profiles (id, role, name, username, phone, phone_verified, status, kitchen_id, perms) values (${id}, 'staff', ${String(f.name || '').trim()}, ${username}, ${phone}, true, 'active', ${me.kitchen_id}, ${perms})`; }
  catch (e) { await admin.auth.admin.deleteUser(id); throw e; }
  await sql`insert into audit (by, action, entity, data) values (${me.id}, 'staff.add', ${'kitchen:' + me.kitchen_id}, ${sql.json({ user: id })})`;
  return { ok: true };
}
async function sendWhatsApp(phone: string, code: string) {
  const sid = Deno.env.get('TWILIO_ACCOUNT_SID'), tok = Deno.env.get('TWILIO_AUTH_TOKEN'), from = Deno.env.get('TWILIO_WHATSAPP_FROM');
  need(sid && tok && from, 'OTP_SETUP', 'خدمة الواتساب لسه مش متوصلة', 'WhatsApp sender is not configured');
  const body = new URLSearchParams({ From: 'whatsapp:' + from, To: 'whatsapp:+' + phone, Body: `كود التأكيد في My Sofra: ${code}\nمتشاركوش مع حد.` });
  const r = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, { method: 'POST', headers: { Authorization: 'Basic ' + btoa(sid + ':' + tok), 'Content-Type': 'application/x-www-form-urlencoded' }, body });
  need(r.ok, 'OTP_SEND', 'تعذر إرسال الكود، جرب تاني', 'Could not send the code, try again');
}
async function otpSend(f: any) {
  const phone = normPhone(f.phone); need(phone, 'PHONE', 'رقم غير صحيح', 'Invalid number');
  const recent = await sql`select at from otps where phone = ${phone} and at > now() - interval '10 minutes' order by at desc`;
  need(recent.length < 3, 'RATE', 'طلبت كود كتير، استنى ١٠ دقايق', 'Too many codes, wait 10 minutes');
  need(!recent[0] || Date.now() - new Date(recent[0].at).getTime() > 45e3, 'WAIT', 'استنى شوية قبل ما تطلب كود تاني', 'Please wait before requesting another code');
  const [u] = await sql`select 1 from profiles where phone = ${phone}`;
  const code = String(100000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 900000));
  await sql`insert into otps (phone, code_hash, purpose) values (${phone}, ${await sha(phone + ':' + code)}, ${f.purpose === 'reset' ? 'reset' : 'verify'})`;
  const s = await settings();
  if (s.otpMode === 'twilio') { if (u) await sendWhatsApp(phone!, code); return { ok: true }; }
  return { ok: true, demoCode: code };   // demo mode: the site shows the code on screen
}
async function otpCheck(phone: string, code: string) {
  const [o] = await sql`select ctid, * from otps where phone = ${phone} and at > now() - interval '10 minutes' order by at desc limit 1`;
  need(o, 'EXPIRED', 'الكود انتهى، اطلب كود جديد', 'Code expired, request a new one');
  await sql`update otps set tries = tries + 1 where ctid = ${o.ctid}`;
  need(o.tries < 5, 'TRIES', 'محاولات كتير، اطلب كود جديد', 'Too many attempts');
  need(o.code_hash === await sha(phone + ':' + String(code).trim()), 'BAD_CODE', 'الكود غلط', 'Wrong code');
  await sql`delete from otps where phone = ${phone}`;
}
async function otpVerify(f: any) {
  const phone = normPhone(f.phone); need(phone, 'PHONE', 'رقم غير صحيح', 'Invalid number');
  await otpCheck(phone!, f.code); await sql`update profiles set phone_verified = true where phone = ${phone}`; return { ok: true };
}
async function reset(f: any) {
  const phone = normPhone(f.phone); need(phone, 'PHONE', 'رقم غير صحيح', 'Invalid number');
  need(String(f.password || '').length >= 8, 'PW', 'كلمة المرور ٨ أحرف على الأقل', 'Min 8 characters');
  await otpCheck(phone!, f.code);
  const [u] = await sql`select id from profiles where phone = ${phone}`; need(u, 'NF', 'مفيش حساب بالرقم ده', 'No account with this number');
  const { error } = await admin.auth.admin.updateUserById(u.id, { password: String(f.password) }); need(!error, 'PW', 'تعذر تغيير كلمة المرور', 'Could not change the password');
  await sql`update profiles set phone_verified = true where id = ${u.id}`; return { ok: true };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  const out = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, 'Content-Type': 'application/json' } });
  try {
    const f = await req.json();
    switch (f.action) {
      case 'signup': return out(await signup(f));
      case 'staff': return out(await addStaff(req, f));
      case 'otp_send': return out(await otpSend(f));
      case 'otp_verify': return out(await otpVerify(f));
      case 'reset': return out(await reset(f));
      default: return out({ code: 'ACTION', ar: 'طلب غير معروف', en: 'Unknown action' }, 400);
    }
  } catch (e) {
    if (e instanceof Fail) return out({ code: e.code, ar: e.ar, en: e.en }, 400);
    console.error(e); return out({ code: 'SERVER', ar: 'حصلت مشكلة، جرب تاني', en: 'Something went wrong, try again' }, 500);
  }
});
