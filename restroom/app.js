(function(){
const $=id=>document.getElementById(id);
const KINDS={toilet:{color:"#0a84ff",label:"화장실"},rest:{color:"#30d158",label:"휴게소"},gas:{color:"#ff9f0a",label:"주유소"}};
let ps,map,me,pos=null,prev=null,heading=null,places=[],lastSearch=null,aheadOnly=true,markers=[],seq=0;

const rad=d=>d*Math.PI/180;
function dist(a,b){const x=rad(b.lng-a.lng)*Math.cos(rad((a.lat+b.lat)/2)),y=rad(b.lat-a.lat);return Math.hypot(x,y)*6371000}
function bearing(a,b){const y=Math.sin(rad(b.lng-a.lng))*Math.cos(rad(b.lat));
  const x=Math.cos(rad(a.lat))*Math.sin(rad(b.lat))-Math.sin(rad(a.lat))*Math.cos(rad(b.lat))*Math.cos(rad(b.lng-a.lng));
  return (Math.atan2(y,x)*180/Math.PI+360)%360}
const diff=(a,b)=>((a-b+540)%360)-180;
const status=t=>$("status").textContent=t;

function loadSdk(){return new Promise((ok,no)=>{
  if(!window.KAKAO_JS_KEY) return no(new Error("지도 키가 아직 설정되지 않았습니다"));
  const s=document.createElement("script");
  s.src="https://dapi.kakao.com/v2/maps/sdk.js?libraries=services&autoload=false&appkey="+encodeURIComponent(window.KAKAO_JS_KEY);
  s.onload=()=>kakao.maps.load(ok); s.onerror=()=>no(new Error("지도를 불러오지 못했습니다"));
  document.head.appendChild(s)})}

function query(word,radius,kind,keep){return new Promise(done=>{
  ps.keywordSearch(word,(data,st)=>{
    if(st===kakao.maps.services.Status.ERROR) return done(null);
    done(st===kakao.maps.services.Status.OK?data.filter(keep).map(d=>({id:d.id,name:d.place_name,lat:+d.y,lng:+d.x,kind})):[]);
  },{location:new kakao.maps.LatLng(pos.lat,pos.lng),radius,sort:kakao.maps.services.SortBy.DISTANCE})})}

async function search(){
  const mine=++seq; lastSearch={...pos,t:Date.now()};
  const cat=(d,w)=>(d.category_name||"").includes(w);
  const res=await Promise.all([
    query("개방화장실",5000,"toilet",d=>cat(d,"화장실")),
    query("공중화장실",5000,"toilet",d=>cat(d,"화장실")),
    query("화장실",3000,"toilet",d=>cat(d,"화장실")),
    query("휴게소",20000,"rest",d=>cat(d,"휴게소")&&!/쉼터/.test(d.place_name.replace("졸음쉼터",""))),
    query("졸음쉼터",20000,"rest",d=>d.place_name.includes("졸음쉼터")),
    query("주유소",5000,"gas",d=>d.category_group_code==="OL7")]);
  if(mine!==seq) return;
  if(res.every(r=>r===null)){lastSearch=null;status("검색 실패 - 잠시 후 다시 시도합니다");return}
  const seen=new Map(); res.forEach(r=>(r||[]).forEach(p=>seen.has(p.id)||seen.set(p.id,p)));
  places=[...seen.values()]; render();
}

function render(){
  if(!pos) return;
  let list=places.map(p=>({...p,d:dist(pos,p),rel:heading===null?null:diff(bearing(pos,p),heading)}));
  if(aheadOnly&&heading!==null) list=list.filter(p=>p.d<150||Math.abs(p.rel)<=80);
  list.sort((a,b)=>a.d-b.d);
  // 화장실이 멀어도 휴게소·주유소에 밀려 사라지지 않게 종류별로 추립니다
  const n={toilet:0,rest:0,gas:0},max={toilet:5,rest:2,gas:3};
  list=list.filter(p=>n[p.kind]++<max[p.kind]);
  const ul=$("list"); ul.textContent="";
  for(const p of list){
    const li=document.createElement("li"),a=document.createElement("a");
    a.href="https://map.kakao.com/link/to/"+encodeURIComponent(p.name.replace(/,/g," "))+","+p.lat+","+p.lng;
    a.style.borderColor=KINDS[p.kind].color;
    const ar=document.createElement("div");ar.className="arrow";
    ar.textContent=p.rel===null?"•":"⬆";if(p.rel!==null)ar.style.transform="rotate("+p.rel+"deg)";
    const t=document.createElement("div"),nm=document.createElement("div"),sb=document.createElement("div");
    nm.className="name";nm.textContent=p.name;sb.className="sub";sb.textContent=KINDS[p.kind].label;t.append(nm,sb);
    const d=document.createElement("div");d.className="dist";d.textContent=p.d<1000?Math.round(p.d/10)*10+"m":(p.d/1000).toFixed(1)+"km";
    a.append(ar,t,d);li.append(a);ul.append(li);
  }
  if(!list.length){const li=document.createElement("li");li.textContent=aheadOnly?"앞쪽에 찾은 곳이 없습니다. '전체'로 바꿔 보세요.":"주변에 찾은 곳이 없습니다.";ul.append(li)}
  markers.forEach(m=>m.setMap(null));
  markers=list.map(p=>new kakao.maps.CustomOverlay({map,position:new kakao.maps.LatLng(p.lat,p.lng),
    content:'<div style="width:16px;height:16px;border-radius:50%;border:2px solid #fff;background:'+KINDS[p.kind].color+'"></div>'}));
  status((heading===null?"움직이면 방향을 잡습니다":aheadOnly?"가는 방향 앞쪽":"주변 전체")+" · "+list.length+"곳");
}

function onPos(g){
  const c=g.coords; pos={lat:c.latitude,lng:c.longitude};
  if(c.speed>1.5&&c.heading>=0){heading=c.heading;prev=pos}
  else if(!prev) prev=pos;
  else if(dist(prev,pos)>Math.max(25,c.accuracy)){heading=bearing(prev,pos);prev=pos}
  const ll=new kakao.maps.LatLng(pos.lat,pos.lng);
  map.setCenter(ll);
  if(!me) me=new kakao.maps.Marker({map,position:ll}); else me.setPosition(ll);
  if(!lastSearch||(dist(lastSearch,pos)>200&&Date.now()-lastSearch.t>10000)) search(); else render();
}

async function wake(){try{await navigator.wakeLock.request("screen")}catch(e){}}
document.addEventListener("visibilitychange",()=>{if(!document.hidden&&map){wake();lastSearch=null}});

$("mode").onclick=()=>{aheadOnly=!aheadOnly;$("mode").textContent=aheadOnly?"앞쪽만":"전체";render()};
$("start").onclick=async()=>{
  $("start").disabled=true;status("불러오는 중…");wake();
  try{await loadSdk()}catch(e){status(e.message);$("start").disabled=false;return}
  $("start").style.display="none";
  ps=new kakao.maps.services.Places();
  map=new kakao.maps.Map($("map"),{center:new kakao.maps.LatLng(37.5665,126.978),level:5});
  status("위치를 확인하는 중…");
  // 확인용: ?test=위도,경도 로 열면 그 위치에서 검색 결과를 확인할 수 있음
  const t=(new URLSearchParams(location.search).get("test")||"").split(",").map(Number);
  if(t.length===2&&t.every(Number.isFinite)) return onPos({coords:{latitude:t[0],longitude:t[1],accuracy:10}});
  navigator.geolocation.watchPosition(onPos,e=>status(e.code===1?"설정에서 위치 권한을 허용해 주세요":"위치를 찾지 못했습니다"),
    {enableHighAccuracy:true,maximumAge:2000,timeout:20000});
};
})();
