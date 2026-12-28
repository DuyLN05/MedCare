"use strict";
const el=id=>document.getElementById(id);
// The admin page is served without a bundler and only loads same-origin resources.
const paths = {
  mail: "M3 4.5h18v15H3z M3 6l9 7 9-7",
  lock: "M5 10h14a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1M7 10V7a5 5 0 0 1 10 0v3m-5 4v3",
  eye: "M2 12q10-16 20 0-10 16-20 0ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0",
  eyeOff: "M3 3l18 18M9 5q8-2 13 7l-3 4M6 6q-3 3-4 6 6 10 15 6M10 10a3 3 0 0 0 4 4",
  arrowRight: "M4 12h16m-7-7 7 7-7 7", arrowLeft: "M20 12H4m7-7-7 7 7 7",
  right: "m9 5 7 7-7 7", left: "m15 5-7 7 7 7", down: "m5 9 7 7 7-7",
  doctors: "M4 3v6a5 5 0 0 0 10 0V3M4 4h2m6 0h2M9 14v1a5 5 0 0 0 10 0v-2m2-2a2 2 0 1 1-4 0 2 2 0 1 1 4 0",
  calendar: "M5 5h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V7q0-2 2-2ZM7 3v4m10-4v4M3 10h18M8 14h1m3 0h1m3 0h1M8 17h1m3 0h1",
  wallet: "M20 8H5a2 2 0 0 1 0-4h13v4M3 6v12q0 2 2 2h15V8M21 12h-5a2 2 0 0 0 0 4h5z",
  external: "M13 4h7v7m0-7L10 14m-1-9H5a1 1 0 0 0-1 1v13a1 1 0 0 0 1 1h13a1 1 0 0 0 1-1v-4",
  logout: "M10 4H5q-2 0-2 2v12q0 2 2 2h5M9 12h12m-5-5 5 5-5 5",
  home: "M3 10l9-8 9 8v10H15v-7H9v7H3z",
  plus: "M5 12h14M12 5v14", close:"m6 6 12 12M18 6 6 18",
  search: "M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0Zm-2 5 6 6",
  filter: "M3 5h18l-7 8v6l-4 2v-8z",
  list: "M8 6h13M8 12h13M8 18h13M3 6h.5M3 12h.5M3 18h.5",
  grid: "M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z",
  edit: "m4 15-1 6 6-1L21 8q1-1 0-2l-3-3q-1-1-2 0ZM13 6l5 5",
  trash: "M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7",
  alert: "M10.4 4a1.8 1.8 0 0 1 3.2 0l8 14q1 2-1.5 2H4q-2.6 0-1.5-2ZM12 9v4m0 3v.2",
  check: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM8 12l3 3 5-6",
  clock: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM12 7v5l3 2",
  settings: "M3 7h4m4 0h10M3 17h10m4 0h4M11 7a2 2 0 1 1-4 0 2 2 0 1 1 4 0M17 17a2 2 0 1 1-4 0 2 2 0 1 1 4 0",
  save: "M4 3h13l4 4v14H3V3ZM8 3v6h8V3M7 21v-8h10v8",
  refresh: "M20 10a8 8 0 0 0-14-4l-2 3m0-6v6h6m-6 5a8 8 0 0 0 14 4l2-3m0 6v-6h-6",
  receipt: "M5 21V3l3 2 4-2 4 2 3-2v18l-3-2-4 2-4-2ZM9 10h6m-6 4h4",
  return: "M8 4 3 9l5 5M3 9h12a5 5 0 1 1 0 10h-4",
  history: "M3 4v6h6M3 10a9 9 0 1 1 1 7M12 7v5l4 2",
  info: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM12 11v5m0-9v.2",
  upload: "M12 16V3m-6 6 6-6 6 6M4 15v5h16v-5",
};
function icon(name) {
  const ns="http://www.w3.org/2000/svg";
  const svg=document.createElementNS(ns,"svg"), path=document.createElementNS(ns,"path");
  svg.setAttribute("viewBox","0 0 24 24");
  svg.setAttribute("aria-hidden","true");
  svg.classList.add("icon");
  path.setAttribute("d",paths[name]);
  svg.append(path);
  return svg;
}
document.querySelectorAll("[data-icon]").forEach(item=>item.append(icon(item.dataset.icon)));

function emptyState(symbol,title,text) {
  const box=node("div","","empty");
  box.append(icon(symbol),node("strong",title),node("p",text));
  return box;
}
let token="", profiles=[], editing=null, deleting=null, image, previewUrl="";
const editor=el("editor"), confirmDelete=el("confirm");
const pageSize=12;
let page=0;
function showDate(){
  const now=new Date();
  const zone={timeZone:"Asia/Ho_Chi_Minh"};
  const day=now.toLocaleDateString("vi-VN",{...zone,weekday:"long"});
  const formatted=day+", "+now.toLocaleDateString("vi-VN",{...zone,day:"2-digit",month:"2-digit",year:"numeric"});
  el("today").textContent=formatted.charAt(0).toUpperCase()+formatted.slice(1);
}
let toastTimer;
function notify(message,failed=false) {
  clearTimeout(toastTimer);
  el("notice").textContent=message;
  el("notice").classList.toggle("error",failed);
  toastTimer=setTimeout(()=>el("notice").textContent="",5000);
}
function selectView(id){
  for(const button of document.querySelectorAll(".switcher button")){
    const active=button.id===id;
    button.setAttribute("aria-pressed",String(active));
    el(button.getAttribute("aria-controls")).hidden=!active;
    if(active)el("currentView").textContent=button.textContent;
  }
  el("notice").textContent="";
  window.scrollTo(0,0);
  showDate();
  if(id==="financeTab")loadFinance();
  if(id==="staffTab")loadCoverage();
}
for(const button of document.querySelectorAll(".switcher button")) {
  button.onclick=()=>selectView(button.id);
}
function logout() {
  token=""; profiles=[]; editing=deleting=null;
  coverage=null; coverageVersion++; rules=[];
  financeVersion++; transactions=[]; page=0;
  editor.close(); confirmDelete.close();
  for(const id of ["cards","transactions","ledger","rosterCoverage","preview"])el(id).replaceChildren();
  for(const id of ["financeMessage","ruleMessage","loginError","notice","transactionCount"])el(id).textContent="";
  for(const id of ["netRevenue","totalPayments","pendingRefunds"])el(id).textContent="—";
  for(const id of ["login","profile","depositPolicy","staffing"])el(id).reset();
  for(const id of ["search","specialtyFilter","coverageSpec","paymentSearch","paymentState"])el(id).value="";
  el("coverageFilter").value="all";el("password").type="password";
  el("gate").hidden=false; el("workspace").hidden=el("logout").hidden=true;
  selectView("doctorsTab");
}
async function api(path,method="GET",data) {
  const session=token;
  const response=await fetch("/api/admin/"+path,{method,cache:"no-store",
    headers:{Authorization:"Bearer "+session,"Content-Type":"application/json"},body:JSON.stringify(data)});
  const result=await response.json();
  if(session && session!==token)throw new Error("Phiên quản trị đã kết thúc.");
  if (!response.ok) {
    if (response.status===401 && token) {
      logout();
      el("loginError").textContent="Phiên quản trị đã hết hạn. Vui lòng đăng nhập lại.";
    }
    throw new Error(result.error || "Không thể xử lý yêu cầu.");
  }
  return result;
}
function node(tag,text,cls) {
  const element=document.createElement(tag);
  if (text) element.textContent=text;
  if (cls) element.className=cls;
  return element;
}
function portrait(d,url) {
  const src=url || (d.photo ? "/admin/media/doctor-"+d.photo+".jpg" : "");
  if (!src) return node("span",d.name.trim().split(/\s+/).slice(-2).map(s=>s[0]).join("")||"BS","portrait");
  const img=node("img","","portrait"); img.src=src; img.alt="Ảnh "+d.name; img.loading="lazy"; return img;
}
function filterDoctors(){page=0;render()}
function resetDoctors(){
  el("specialtyFilter").value=el("search").value="";
  filterDoctors();
  el("search").focus();
}
function changeLayout(grid){
  el("listView").setAttribute("aria-pressed",String(!grid));
  el("gridView").setAttribute("aria-pressed",String(grid));
  el("directory").classList.toggle("grid",grid);
}
el("listView").onclick=()=>changeLayout(false);
el("gridView").onclick=()=>changeLayout(true);
el("specialtyFilter").onchange=filterDoctors;
el("prev").onclick=()=>{page--;render();el("directory").scrollIntoView()};
el("next").onclick=()=>{page++;render();el("directory").scrollIntoView()};
function searchText(value){return value.trim().toLocaleLowerCase("vi").normalize("NFD").replace(/\p{M}/gu,"").replaceAll("đ","d")}

function doctorCard(d) {
  const card=node("article"), identity=node("div","","identity"), info=node("div"), actions=node("div","","actions");
  const color=["blue","teal","violet","amber","rose","cyan"][specialties.indexOf(d.specialty)%6] || "blue";
  card.className=color;
  info.append(node("h3",d.name),node("small",d.title));
  identity.append(portrait(d,d.imagePath),info);
  const edit=node("button","Sửa hồ sơ","edit"),erase=node("button","","erase");
  edit.prepend(icon("edit"));
  edit.onclick=()=>openEditor(d);
  erase.append(icon("trash"));
  erase.title="Xóa hồ sơ "+d.name;
  erase.setAttribute("aria-label",erase.title);
  erase.onclick=()=>{
    deleting=d; el("deleteProblem").textContent="";
    el("confirmText").textContent="Xóa hồ sơ của "+d.title+". "+d.name+" khỏi danh sách bác sĩ?";
    confirmDelete.showModal();
  };
  actions.append(edit,erase);
  card.append(identity,node("span",d.specialty,"badge"),node("span",d.years+" năm kinh nghiệm","experience"),actions);
  return card;
}
let specialties=[];
function render() {
  const query=searchText(el("search").value);
  const matches=profiles.filter(d=>(!el("specialtyFilter").value||d.specialty===el("specialtyFilter").value)&&searchText(d.name+" "+d.specialty).includes(query));
  const pages=Math.ceil(matches.length/pageSize);
  page=Math.max(0,Math.min(page,pages-1));
  el("directorySummary").textContent=profiles.length+" bác sĩ thuộc "+new Set(profiles.map(d=>d.specialty)).size+" chuyên khoa";
  el("pager").hidden=pages<2;el("prev").disabled=page===0;el("next").disabled=page>=pages-1;
  el("pageInfo").textContent="Trang "+(page+1)+" / "+pages;
  const from=page*pageSize, to=Math.min(from+pageSize,matches.length);
  el("count").textContent=matches.length?"Hiển thị "+(from+1)+"–"+to+" trong "+matches.length+" bác sĩ":"0 bác sĩ";
  el("cards").replaceChildren(...matches.slice(from,to).map(doctorCard));
  if(!matches.length){
    const filtered=query || el("specialtyFilter").value;
    const empty=emptyState("search",filtered?"Không tìm thấy bác sĩ":"Chưa có hồ sơ bác sĩ",filtered?"Thử tên khác hoặc thay đổi chuyên khoa.":"Chọn Thêm bác sĩ để tạo hồ sơ đầu tiên.");
    if(filtered){
      const reset=node("button","Xóa bộ lọc");reset.onclick=resetDoctors;empty.append(reset);
    }
    el("cards").append(empty);
  }
}
async function loadProfiles() {
  const data=await api("profiles");
  profiles=data.profiles;specialties=data.specialties;
  const filter=el("specialtyFilter"),selected=filter.value;
  filter.replaceChildren(new Option("Tất cả chuyên khoa",""),...data.specialties.map(v=>new Option(v,v)));
  filter.value=data.specialties.includes(selected)?selected:"";
  for(const [id,values] of [["title",data.titles],["specialty",data.specialties]])
    el(id).replaceChildren(...values.map(v=>new Option(v,v)));
  render();
}
async function load() {
  await loadProfiles();
  const coverageSpec=el("coverageSpec"),previousSpec=coverageSpec.value;
  coverageSpec.replaceChildren(new Option("Tất cả chuyên khoa",""),...specialties.map(v=>new Option(v,v)));coverageSpec.value=previousSpec;
  el("ruleSpec").replaceChildren(...specialties.map(v=>new Option(v,v)));
  el("ruleDay").replaceChildren(...["Chủ nhật","Thứ hai","Thứ ba","Thứ tư","Thứ năm","Thứ sáu","Thứ bảy"].map((v,i)=>new Option(v,i)));
  rules=await api("staffing");
  el("rosterDate").value=new Date(Date.now()+7*3600000).toISOString().slice(0,10);el("ruleDay").value=new Date(el("rosterDate").value+"T12:00:00Z").getUTCDay();showRule();
}
function preview() {
  el("preview").replaceChildren(portrait(editing||{name:"",photo:0},previewUrl || (image===undefined && editing?.imagePath)));
  el("removePhoto").hidden=!(previewUrl || (image===undefined && editing?.imagePath));
}
function clearPreview() {
  if (previewUrl) URL.revokeObjectURL(previewUrl);
  previewUrl="";
}
function openEditor(d) {
  editing=d; image=undefined; clearPreview(); el("profile").reset();
  el("caption").textContent=d?"Sửa hồ sơ bác sĩ":"Thêm bác sĩ";
  if(d) for(const key of ["name","title","specialty","bio","years"]) el(key).value=d[key];
  else {el("years").value="0"; el("title").value="BS";}
  el("problem").textContent=""; preview(); editor.showModal(); el("name").focus();
}
async function jpeg(file) {
  const bitmap=await createImageBitmap(file);
  try {
    const scale=Math.min(1,720/Math.max(bitmap.width,bitmap.height));
    const canvas=document.createElement("canvas");
    canvas.width=Math.max(1,Math.round(bitmap.width*scale)); canvas.height=Math.max(1,Math.round(bitmap.height*scale));
    const ctx=canvas.getContext("2d"); ctx.fillStyle="#fff"; ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
    return canvas.toDataURL("image/jpeg",0.85).split(",")[1];
  }finally{bitmap.close();}
}
el("file").onchange=()=>{
  const file=el("file").files[0]; if(!file)return;
  if (!["image/png","image/jpeg","image/webp"].includes(file.type) || file.size>12*1024*1024) {
    el("problem").textContent="Chọn ảnh JPEG, PNG hoặc WebP tối đa 12 MB."; el("file").value=""; clearPreview(); image=undefined; preview(); return;
  }
  clearPreview(); previewUrl=URL.createObjectURL(file); image=undefined; el("problem").textContent=""; preview();
};
el("removePhoto").onclick=()=>{image=null; el("file").value=""; clearPreview(); preview();};
editor.oncancel=event=>{if(el("save").disabled)event.preventDefault()};
confirmDelete.oncancel=event=>{if(el("delete").disabled)event.preventDefault()};
el("profile").onsubmit=async event=>{
  event.preventDefault(); if(el("save").disabled)return;
  const data={version:editing?.version??0,years:Number(el("years").value)};
  for(const key of ["name","title","bio","specialty"]) data[key]=el(key).value;
  const controls=el("profile").querySelectorAll("button, input, select, textarea");
  controls.forEach(control=>control.disabled=true);
  try {
    data.image=el("file").files[0]?await jpeg(el("file").files[0]):image;
    await api("profiles"+(editing?"/"+editing.id:""),editing?"PUT":"POST",data);
    editor.close();
    if(!editing || (el("specialtyFilter").value && el("specialtyFilter").value!==data.specialty))
      el("specialtyFilter").value="";
    if(!editing || !searchText(data.name+" "+data.specialty).includes(searchText(el("search").value)))
      el("search").value="";
    await loadProfiles();
    notify("Đã lưu hồ sơ của "+data.name+".");
  }catch(error){if(editor.open)el("problem").textContent=error.message;else notify(error.message,true);}
  finally{controls.forEach(control=>control.disabled=false);}
};
el("delete").onclick=async()=>{
  el("keep").disabled=el("delete").disabled=true;
  try {await api("profiles/"+deleting.id,"DELETE",{version:deleting.version}); confirmDelete.close(); await loadProfiles(); notify("Đã xóa hồ sơ.");}
  catch(error){if(confirmDelete.open)el("deleteProblem").textContent=error.message;else notify(error.message,true);}
  finally{el("keep").disabled=el("delete").disabled=false;}
};
el("showPassword").onchange=()=>{
  el("password").type=el("showPassword").checked?"text":"password";
};
el("login").onsubmit=async event=>{
  event.preventDefault();
  if(el("signIn").disabled)return;
  el("signIn").disabled=true;
  el("loginError").textContent="";
  try {
    const result=await api("login","POST",{email:el("email").value,password:el("password").value});
    await openWorkspace(result);
  }catch(error){el("loginError").textContent=error.message;}
  finally{el("signIn").disabled=false;}
};
el("add").onclick=()=>openEditor(null); el("search").oninput=filterDoctors;
el("close").onclick=el("cancel").onclick=()=>editor.close();
editor.onclose=clearPreview; el("keep").onclick=()=>confirmDelete.close();
el("logout").onclick=async()=>{
  el("logout").disabled=true;
  try{await api("logout","POST");logout();}
  catch{logout();el("loginError").textContent="Đã đóng phiên trên máy. Không thể xác nhận đăng xuất với máy chủ.";}
  finally{el("logout").disabled=false;}
};

function moveDay(days){
  const input=el("rosterDate");
  if(!input.value)input.value=new Date(Date.now()+7*3600000).toISOString().slice(0,10);
  if(days>0)input.stepUp();else input.stepDown();
  loadCoverage();
}
el("previousDay").onclick=()=>moveDay(-1);
el("nextDay").onclick=()=>moveDay(1);
let rules=[];
function showRule(){
  const r=rules.find(r=>r.specialty===el("ruleSpec").value && r.weekday===Number(el("ruleDay").value) && r.shift===el("ruleShift").value);
  el("ruleMin").value=r?.minimum??1;el("ruleTarget").value=r?.target??"";el("ruleActive").value=r?.active??1;
  el("ruleMessage").textContent="";
}
for(const id of ["ruleSpec","ruleDay","ruleShift"])el(id).onchange=showRule;
el("staffing").onsubmit=async e=>{
  e.preventDefault();
  const rule={specialty:el("ruleSpec").value,weekday:Number(el("ruleDay").value),shift:el("ruleShift").value,minimum:Number(el("ruleMin").value),
    target:el("ruleTarget").value?Number(el("ruleTarget").value):null,active:el("ruleActive").value==="1"};
  if(!window.confirm("Lưu định mức cho "+rule.specialty+" · "+el("ruleDay").selectedOptions[0].text+" · "+el("ruleShift").selectedOptions[0].text+"?"))return;
  const save=e.currentTarget.querySelector("button");
  save.disabled=true;
  try{
    rules=await api("staffing","PUT",rule);showRule();await loadCoverage();
    el("ruleMessage").classList.remove("error");el("ruleMessage").textContent="Đã lưu định mức.";
  }catch(err){el("ruleMessage").classList.add("error");el("ruleMessage").textContent=err.message}
  finally{save.disabled=false}
};

let coverage=null,coverageVersion=0;
const shiftLabels={am:"Sáng",pm:"Chiều",evening:"Tối · trực bệnh viện",night:"Đêm · trực bệnh viện"};
function setCounts(total,short,enough){
  el("totalCount").textContent=total;el("shortCount").textContent=short;el("enoughCount").textContent=enough;
}
function editShiftRule(cell){
  el("ruleSpec").value=cell.specialty;
  el("ruleDay").value=new Date(el("rosterDate").value+"T12:00:00Z").getUTCDay();
  el("ruleShift").value=cell.shift;showRule();
  el("staffing").scrollIntoView({block:"nearest"});el("ruleMin").focus();el("ruleMin").select();
}
function renderCoverage(){
  if(!coverage)return;
  const {cells,team}=coverage,short=cells.filter(c=>c.count<c.minimum).length;
  setCounts(cells.length,short,cells.length-short);
  const groups=new Map(),names=new Map(team.map(d=>[d.id,d.name]));
  for(const cell of cells){
    const level=cell.count<cell.minimum?"short":"enough";
    if(el("coverageSpec").value&&cell.specialty!==el("coverageSpec").value)continue;
    if(el("coverageFilter").value!=="all"&&level!==el("coverageFilter").value)continue;
    if(!groups.has(cell.specialty))groups.set(cell.specialty,[]);
    groups.get(cell.specialty).push(cell);
  }
  const previous=new Set([...el("rosterCoverage").querySelectorAll("details[open]")].map(d=>d.dataset.specialty));
  const elements=[];
  for(const [specialty,group] of groups){
    const section=node("details","","coverage-group"),summary=node("summary");
    section.dataset.specialty=specialty;section.open=previous.size?previous.has(specialty):!elements.length;
    const missing=group.filter(c=>c.count<c.minimum).length;
    summary.append(node("strong",specialty),node("span",missing?missing+" ca thiếu":"Đủ nhân lực",missing?"short":"enough"));section.append(summary);
    for(const c of group){
      const line=node("div","","coverage-row"),detail=node("div"),adjust=node("button","Chỉnh","adjust");
      detail.append(node("strong",shiftLabels[c.shift]));
      if(c.members.length)detail.append(node("small",c.members.map(id=>names.get(id)).filter(Boolean).join(", ")));
      adjust.prepend(icon("edit"));
      adjust.setAttribute("aria-label","Chỉnh định mức "+specialty+" · "+shiftLabels[c.shift]);adjust.onclick=()=>editShiftRule(c);
      line.append(detail,node("span",c.count+"/"+c.minimum+" bác sĩ",c.count<c.minimum?"short":"enough"),adjust);section.append(line);
    }
    elements.push(section);
  }
  el("rosterCoverage").replaceChildren(...elements);
  if(!elements.length)el("rosterCoverage").append(emptyState("calendar","Không có ca phù hợp","Thử bộ lọc khác hoặc chọn ngày mới."));
}
async function loadCoverage(){
  const date=el("rosterDate").value,version=++coverageVersion;
  coverage=null;setCounts("—","—","—");
  if(!date){el("rosterCoverage").textContent="Chọn ngày để xem lịch trực.";return}
  el("rosterCoverage").textContent="Đang tải lịch trực…";
  try{
    const data=await api("roster?days=1&date="+encodeURIComponent(date));
    if(version!==coverageVersion)return;
    coverage=data;renderCoverage();
  }catch(error){if(version===coverageVersion)el("rosterCoverage").textContent=error.message}
}
el("rosterDate").onchange=loadCoverage;
el("coverageFilter").onchange=el("coverageSpec").onchange=renderCoverage;

async function openWorkspace(result) {
  token=result.token; el("password").value="";
  try {await load();}
  catch(error){logout();throw error}
  selectView("doctorsTab");
  el("gate").hidden=true; el("workspace").hidden=el("logout").hidden=false;
}
const loginCode=new URLSearchParams(location.hash.slice(1)).get("code");
if (loginCode) {
  history.replaceState(null,"",location.pathname+location.search);
  el("gate").hidden=true;el("opening").hidden=false;
  api("exchange","POST",{code:loginCode}).then(openWorkspace).catch(error=>{
    logout();el("loginError").textContent=error.message;
  }).finally(()=>{el("opening").hidden=true});
}

const paymentStatus={paid:"Đã thanh toán",due:"Chưa thanh toán",processing:"Đang xử lý",failed:"Thất bại",expired:"Hết hạn",cancelled:"Đã hủy",refund_pending:"Chờ hoàn tiền",refunded:"Đã hoàn tiền",refund_submitted:"Đã gửi yêu cầu hoàn",refund_reconcile:"Cần đối soát"};
const dong=value=>value.toLocaleString("vi-VN")+" ₫";
let transactions=[],financeVersion=0;
function financeMessage(message,failed=false){
  el("financeMessage").classList.toggle("error",failed);
  el("financeMessage").textContent=message;
}
async function submitFinance(button,path,data,success){
  if(button.disabled)return;
  button.disabled=true;
  try {
    await api(path,path==="payments/policy"?"PUT":"POST",data);
    await loadFinance(success);
  }catch(error){
    financeMessage(error.message,true);
    notify(error.message,true);
  }finally{button.disabled=false}
}
function settlement(p) {
  const form=node("form","","settlement"),fields={};
  form.append(node("h3","Quyết toán sau khám"));
  for(const [key,label] of [["total","Tổng chi phí (VNĐ)"],["covered","BHYT đã xác minh chi trả (VNĐ)"],["verification","Mã xác minh quyền lợi BHYT"]]){
    const wrap=node("label",label),input=node("input");
    input.type=key==="verification"?"text":"number";
    input.required=key!=="verification" || !!p.insured;
    if(input.type==="number"){input.min=0;input.max=999999999}
    if(key==="covered")input.value="0";
    fields[key]=input;wrap.append(input);form.append(wrap);
  }
  const save=node("button","Quyết toán và tính tiền hoàn","primary");
  form.append(save);
  form.onsubmit=event=>{
    event.preventDefault();
    submitFinance(save,"payments/"+p.ref+"/settle",{
      total:Number(fields.total.value),covered:Number(fields.covered.value),verification:fields.verification.value
    },"Đã quyết toán chi phí khám.");
  };
  return form;
}
function transactionRow(p,names){
  const line=node("article","","finance-row");
  const top=node("div","","finance-title"),meta=node("div","","finance-meta");
  top.append(node("strong",p.patientName),node("strong",dong(p.amount),"finance-amount"));
  meta.append(node("span",names.get(p.doctor)||p.doctor),node("span",p.time+" · "+p.date.split("-").reverse().join("/")),
    node("span",paymentStatus[p.state]||p.state,"finance-state "+p.state));
  line.append(top,meta,node("small","Mã giao dịch · "+p.ref,"finance-ref"));
  const details=node("details","","more");
  details.append(node("summary","Chi tiết giao dịch"),node("small","Mã lịch hẹn · "+p.appointment),
    node("small","Mock Payment · "+new Date(p.created).toLocaleString("vi-VN",{timeZone:"Asia/Ho_Chi_Minh"})));
  line.append(details);
  if(p.appointmentStatus==="pending")line.append(node("p","Lịch hẹn chờ trợ lý xác nhận"));
  if(p.state==="refund_pending"){
    const approve=node("button","Hoàn mô phỏng "+dong(p.refundAmount),"primary");
    approve.onclick=()=>submitFinance(approve,"payments/"+p.ref+"/refund",undefined,"Đã hoàn mô phỏng "+dong(p.refundAmount)+".");
    line.append(approve);
  }
  if(p.appointmentStatus==="completed" && p.state==="paid" && p.balance===null)line.append(settlement(p));
  if(p.balance!==null)line.append(node("p","Còn phải trả sau đối trừ · "+dong(p.balance)));
  if(p.state==="refunded")line.append(node("p","Đã hoàn mô phỏng · "+dong(p.refundAmount)));
  return line;
}
function filterTransactions(){
  const query=searchText(el("paymentSearch").value), state=el("paymentState").value;
  const container=el("transactions");
  let count=0;
  // Keep the settlement form and any unsaved amounts while filtering.
  transactions.forEach((p,index)=>{
    const matches=(!state || p.state===state) && p.search.includes(query);
    container.children[index].hidden=!matches;
    if(matches)count++;
  });
  el("transactionCount").textContent=transactions.length?count+" giao dịch":"";
  container.querySelector(".empty")?.remove();
  if(!count)container.append(transactions.length?
    emptyState("search","Không tìm thấy giao dịch","Thử từ khóa hoặc trạng thái khác."):
    emptyState("receipt","Chưa có giao dịch.","Các lần thanh toán mô phỏng sẽ xuất hiện ở đây."));
}
el("paymentSearch").oninput=el("paymentState").onchange=filterTransactions;
async function loadFinance(success=""){
  const version=++financeVersion;
  financeMessage("");
  el("reloadFinance").disabled=true;
  el("depositPolicy").querySelector("button").disabled=true;
  try{
    const data=await api("payments");
    if(version!==financeVersion)return;
    const names=new Map(profiles.map(p=>[p.id,p.name]));
    transactions=data.rows.map(p=>({...p,search:searchText([p.patientName,names.get(p.doctor),p.ref,p.appointment].join(" "))}));
    el("netRevenue").textContent=dong(data.net);
    el("totalPayments").textContent=transactions.length;
    el("pendingRefunds").textContent=transactions.filter(p=>p.state==="refund_pending").length;
    el("depositAmount").value=data.policy.amount;el("reviewHours").value=data.policy.reviewHours;
    el("paymentFilters").hidden=!transactions.length;
    const states=[...new Set(transactions.map(p=>p.state))], previous=el("paymentState").value;
    el("paymentState").replaceChildren(new Option("Tất cả trạng thái",""),...states.map(v=>new Option(paymentStatus[v]||v,v)));
    el("paymentState").value=states.includes(previous)?previous:"";
    el("transactions").replaceChildren(...transactions.map(p=>transactionRow(p,names)));
    filterTransactions();
    el("ledger").replaceChildren(...data.events.map(e=>{
      const entry=node("div","","finance-event");
      const label=e.event.startsWith("policy:")?"Cập nhật chính sách đặt cọc":paymentStatus[e.event]||e.event;
      entry.append(node("strong",label),node("span",new Date(e.created).toLocaleString("vi-VN",{timeZone:"Asia/Ho_Chi_Minh"})+" · "+e.actor),node("small",e.ref,"finance-ref"));
      return entry;
    }));
    if(!data.events.length)el("ledger").textContent="Chưa có hoạt động giao dịch.";
    if(success)financeMessage(success);
  }catch(e){
    if(version===financeVersion)financeMessage((success?success+" ":"")+"Chưa tải được giao dịch. "+e.message,true);
  }finally{
    if(version===financeVersion){
      el("reloadFinance").disabled=false;
      el("depositPolicy").querySelector("button").disabled=false;
    }
  }
}
el("reloadFinance").onclick=()=>loadFinance();
el("depositPolicy").onsubmit=e=>{
  e.preventDefault();
  submitFinance(e.currentTarget.querySelector("button"),"payments/policy",{
    amount:Number(el("depositAmount").value),reviewHours:Number(el("reviewHours").value)
  },"Đã lưu chính sách đặt cọc.");
};
