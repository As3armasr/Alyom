// update-prices.js - نسخة كل الكروت أوتوماتيك
// بيشتغل من GitHub Actions كل يوم 9 الصبح
const FIREBASE_URL = "https://se3r-alyom-default-rtdb.firebaseio.com/prices.json";

function norm(s){
  return String(s||'').replace(/\(.*?\)/g,'').replace(/\[.*?\]/g,'')
    .replace(/مستهلك|جملة|كرتونة|كيلو|بيضاء|ابيض|أبيض|معبأ/g,'')
    .replace(/[أإآ]/g,'ا').replace(/ة/g,'ه').trim();
}
function find(list, name){
  const n = norm(name);
  if(!n) return null;
  let f = list.find(x => norm(x.name) === n);
  if(f) return f;
  f = list.find(x => norm(x.name).includes(n) || n.includes(norm(x.name)));
  return f || null;
}
function num(v){
  if(v==null) return null;
  let s = String(v).replace(/[^0-9.,-]/g,'').trim();
  if(!s) return null;
  // لو رقم زي 35.12 سيبه، لو 1,200 شيل الفاصلة
  if(s.includes('.') && s.includes(',')) s = s.replace(/,/g,'');
  else if(s.includes(',') && s.split(',')[1]?.length===3) s = s.replace(',','');
  else if(s.includes(',')) s = s.replace(',','.');
  let n = parseFloat(s);
  return isNaN(n) ? null : n;
}
function fmtRange(a,b){
  if(a==null) return null;
  if(b==null || b===a) return String(a);
  return a + ' - ' + b;
}

// محاولة سحب جدول من أي صفحة HTML فيها أسعار
async function fetchTable(url){
  try{
    const r = await fetch(url, {headers:{'User-Agent':'Mozilla/5.0'}});
    const html = await r.text();
    // طلع كل صفوف الجداول
    const rows = [];
    const trs = html.match(/<tr[^>]*>.*?<\/tr>/gis) || [];
    for(const tr of trs){
      const tds = [...tr.matchAll(/<t[dh][^>]*>(.*?)<\/t[dh]>/gis)].map(m=>m[1].replace(/<[^>]+>/g,'').replace(/&nbsp;/g,' ').trim());
      if(tds.length>=2) rows.push(tds);
    }
    return rows;
  }catch(e){ console.log('fetch fail', url, e.message); return []; }
}

async function main(){
  const res = await fetch(FIREBASE_URL);
  const data = await res.json();
  if(!data || !data.meta){ console.log('no data'); return; }
  const today = new Date().toISOString().slice(0,10);
  data.rows = data.rows || {}; data.rows2 = data.rows2 || {};
  let changed = false;

  // 1) دهب + دولار - من API مضمون
  try{
    const usdRes = await fetch('https://open.er-api.com/v6/latest/USD');
    const usdJ = await usdRes.json();
    const usd = usdJ.rates.EGP;
    const goldRes = await fetch('https://data-asg.goldprice.org/dbXRates/USD');
    const goldJ = await goldRes.json();
    const ounce = goldJ.items[0].currUSD;
    const g24 = ounce/31.1035*usd;
    const g21 = g24*21/24;
    const g18 = g24*18/24;
    if(data.meta.gold){
      data.main.gold = String(Math.round(g21));
      data.rows.gold = [String(Math.round(g24)), String(Math.round(g21)), String(Math.round(g18)), String(Math.round(g21*8))];
      console.log('auto gold', g21, 'usd', usd);
      changed = true;
    }
    if(data.meta.dollar){
      data.main.dollar = usd.toFixed(2);
      data.rows.dollar = [usd.toFixed(2), (usd*1.07).toFixed(2), (usd*0.266).toFixed(2), (usd*0.272).toFixed(2)];
      console.log('auto dollar', usd);
      changed = true;
    }
  }catch(e){ console.log('gold/dollar fail', e.message); }

  // 2) باقي الكروت - محاولة من المصادر العامة
  // المصادر دي اللي عندي، لو واحد فيهم قفل، السعر هيفضل زي امبارح ومش هيبوظ
  const SOURCES_URLS = {
    veg: [
      'https://www.cabinet.gov.eg/Arabic/Pages/Prices.aspx',
      'https://www.elobour.com.eg/'
    ],
    chicken: [
      'https://www.cabinet.gov.eg/Arabic/Pages/Prices.aspx'
    ],
    eggs: [
      'https://www.cabinet.gov.eg/Arabic/Pages/Prices.aspx'
    ],
    goods: [
      'https://www.cabinet.gov.eg/Arabic/Pages/Prices.aspx'
    ],
    iron: [
      'https://www.cabinet.gov.eg/Arabic/Pages/Prices.aspx'
    ],
    fuel: [
      'https://www.petroleum.gov.eg/'
    ]
  };

  for(const key of Object.keys(SOURCES_URLS)){
    if(!data.meta[key]) continue;
    const names = data.meta[key]?.rowNames || [];
    if(!names.length) continue;
    let allRows = [];
    for(const url of SOURCES_URLS[key]){
      const t = await fetchTable(url);
      allRows = allRows.concat(t);
      if(allRows.length>5) break;
    }
    // حول الجدول لقايمة {name, wholesale, consumer}
    const list = allRows.map(r=>{
      // العمود الأول الاسم، التاني السعر، التالت لو موجود مستهلك
      let n = num(r[1]);
      let n2 = r[2] ? num(r[2]) : null;
      return {name: r[0], wholesale: r[1], consumer: r[2] || r[1]};
    }).filter(x=>x.name && x.wholesale);

    names.forEach((nm, i)=>{
      const hit = find(list, nm);
      if(hit){
        data.rows[key] = data.rows[key] || [];
        data.rows[key][i] = hit.wholesale;
        if(['chicken','veg','eggs'].includes(key)){
          data.rows2[key] = data.rows2[key] || [];
          data.rows2[key][i] = hit.consumer;
        }
        console.log('auto', key, nm, '->', hit.wholesale);
        changed = true;
      } else {
        console.log('manual - مش لاقي', key, nm, '- هسيب سعر امبارح');
      }
    });
    if(data.meta[key]) data.meta[key].sourceUpdatedAt = today;
  }

  if(!changed){ console.log('مفيش تحديث النهارده - المصادر مقفولة، الأسعار هتفضل زي امبارح'); return; }
  data.updatedAt = new Date().toISOString();
  await fetch(FIREBASE_URL, {method:'PUT', body: JSON.stringify(data)});
  console.log('done - تم الحفظ');
}
main();
