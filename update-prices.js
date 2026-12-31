// update-prices.js
// بيشتغل من GitHub Actions كل يوم 9 الصبح
// بيحدث rows و rows2 للـ 3 كروت بس، ومش بيمسح ولا بيضيف بند
const FIREBASE_URL = "https://se3r-alyom-default-rtdb.firebaseio.com/prices.json";
const TWO = ['chicken','veg','eggs'];

function norm(s){
  return String(s||'').replace(/\(.*?\)/g,'').replace(/\[.*?\]/g,'')
    .replace(/مستهلك|جملة|كرتونة|كيلو|بيضاء|ابيض|أبيض/g,'')
    .replace(/[أإآ]/g,'ا').replace(/ة/g,'ه').trim();
}
function find(list, name){
  const n = norm(name);
  if(!n) return null;
  // تطابق كامل أولا، بعدين تطابق جزئي
  let f = list.find(x => norm(x.name) === n);
  if(f) return f;
  f = list.find(x => norm(x.name).includes(n) || n.includes(norm(x.name)));
  return f || null;
}

async function main(){
  const res = await fetch(FIREBASE_URL);
  const data = await res.json();
  if(!data || !data.meta) { console.log('no data'); return; }
  const today = new Date().toISOString().slice(0,10);

  // هنا حط قوائم المصادر الموثوقة اللي بتجيب منها
  // مثال: دي القوائم اللي هتتملا من سوق العبور / بورصة الدواجن / بوابة مجلس الوزراء
  // كل عنصر: {name:'طماطم', wholesale:'16.5 - 21.5', consumer:'20 - 25'}
  const SOURCES = {
    veg: [],
    chicken: [],
    eggs: []
  };
  // TODO: املا SOURCES من الـ API / سكربت السكرابينج بتاعك هنا
  // لو السورس فاضي، السكربت مش هيغير أي سعر

  let changed = false;
  for(const key of TWO){
    const names = data.meta[key]?.rowNames || [];
    if(!names.length) continue;
    data.rows = data.rows || {}; data.rows2 = data.rows2 || {};
    data.rows[key] = data.rows[key] || []; data.rows2[key] = data.rows2[key] || [];
    names.forEach((nm, i) => {
      const hit = find(SOURCES[key], nm);
      if(hit){
        data.rows[key][i] = hit.wholesale;
        data.rows2[key][i] = hit.consumer;
        changed = true;
        console.log('auto', key, nm, '->', hit.wholesale, '/', hit.consumer);
      } else {
        console.log('manual - not found', key, nm, '- سيب سعر الأدمن');
      }
    });
    if(data.meta[key]){ data.meta[key].sourceUpdatedAt = today; }
  }
  if(!changed){ console.log('مفيش تحديث - المصادر فاضية أو مفيش تطابق'); return; }
  data.updatedAt = new Date().toISOString();
  await fetch(FIREBASE_URL, {method:'PUT', body: JSON.stringify(data)});
  console.log('done');
}
main();
