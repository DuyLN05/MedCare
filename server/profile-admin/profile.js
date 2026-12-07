"use strict";
const el=id=>document.getElementById(id);
let token="", profiles=[], editing=null, deleting=null, image, previewUrl="";
const editor=el("editor"), confirmDelete=el("confirm");
const pageSize=12;
let page=0;
function logout() {
  el("transactions").replaceChildren();el("ledger").replaceChildren();el("financeMessage").textContent="";switchPage(false);el("specialtyFilter").value="";page=0;el("coverageFilter").value="all";el("coverageSpec").value="";coverage=null;coverageVersion++;
  token=""; profiles=[]; editing=deleting=null;
  editor.close(); confirmDelete.close(); el("cards").replaceChildren(); el("login").reset();
  el("search").value=""; el("notice").textContent="";
  el("gate").hidden=false; el("workspace").hidden=el("logout").hidden=true;
}
async function api(path,method="GET",data) {
  const response=await fetch("/api/admin/"+path,{method,cache:"no-store",
    headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify(data)});
  const result=await response.json();
  if (!response.ok) {
    if (response.status===401 && token) logout();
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
function switchPage(staff){
  el("financeArea").hidden=true;el("financeTab").setAttribute("aria-pressed","false");
  el("directory").hidden=staff; el("staffArea").hidden=!staff;
  el("doctorsTab").setAttribute("aria-pressed",String(!staff));
  el("staffTab").setAttribute("aria-pressed",String(staff));
}
el("staffTab").onclick=()=>switchPage(true);
el("doctorsTab").onclick=()=>switchPage(false);
function filterDoctors(){page=0;render()}
el("specialtyFilter").onchange=filterDoctors;
el("prev").onclick=()=>{page--;render();el("directory").scrollIntoView()};
el("next").onclick=()=>{page++;render();el("directory").scrollIntoView()};
function searchText(value){return value.trim().toLocaleLowerCase("vi").normalize("NFD").replace(/\p{M}/gu,"").replaceAll("đ","d")}
function render() {
  const query=searchText(el("search").value);
  const matches=profiles.filter(d=>(!el("specialtyFilter").value||d.specialty===el("specialtyFilter").value)&&searchText(d.name+" "+d.specialty).includes(query));
  el("count").textContent=matches.length+" bác sĩ";
  const pages=Math.ceil(matches.length/pageSize);
  page=Math.max(0,Math.min(page,pages-1));
  el("pager").hidden=pages<2;el("prev").disabled=page===0;el("next").disabled=page>=pages-1;
  el("pageInfo").textContent="Trang "+(page+1)+" / "+pages;
  el("cards").replaceChildren(...matches.slice(page*pageSize,(page+1)*pageSize).map(d=>{
    const card=node("article"), identity=node("div","","identity"), info=node("div"), actions=node("div","","actions");
    info.append(node("small",d.title),node("h3",d.name));
    identity.append(portrait(d,d.imagePath),info);
    const edit=node("button","Sửa hồ sơ","edit"), erase=node("button","Xóa","erase");
    edit.onclick=()=>openEditor(d); erase.onclick=()=>{
      deleting=d; el("deleteProblem").textContent=""; el("confirmText").textContent="Xóa hồ sơ của "+d.title+". "+d.name+" khỏi danh sách bác sĩ?";
      confirmDelete.showModal();
    };
    actions.append(edit,erase); card.append(identity,node("span",d.specialty,"badge"),node("small",d.years+" năm kinh nghiệm"),actions); return card;
  }));
  if (!matches.length) el("cards").append(node("p","Không tìm thấy bác sĩ."));
}
async function load() {
  const data=await api("profiles");
  profiles=data.profiles;
  const filter=el("specialtyFilter"),selected=filter.value;
  filter.replaceChildren(new Option("Tất cả chuyên khoa",""),...data.specialties.map(v=>new Option(v,v)));
  filter.value=data.specialties.includes(selected)?selected:"";
  for(const [id,values] of [["title",data.titles],["specialty",data.specialties]])
    el(id).replaceChildren(...values.map(v=>new Option(v,v)));
  const coverageSpec=el("coverageSpec"),previousSpec=coverageSpec.value;
  coverageSpec.replaceChildren(new Option("Tất cả chuyên khoa",""),...data.specialties.map(v=>new Option(v,v)));coverageSpec.value=previousSpec;
  el("ruleSpec").replaceChildren(...data.specialties.map(v=>new Option(v,v)));
  el("ruleDay").replaceChildren(...["Chủ nhật","Thứ hai","Thứ ba","Thứ tư","Thứ năm","Thứ sáu","Thứ bảy"].map((v,i)=>new Option(v,i)));
  rules=await api("staffing"); showRule(); render();
  el("rosterDate").value=new Date(Date.now()+7*3600000).toISOString().slice(0,10);await loadCoverage();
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
  el("problem").textContent=""; preview(); editor.showModal();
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
el("profile").onsubmit=async event=>{
  event.preventDefault(); if(el("save").disabled)return;
  const data={version:editing?.version??0,years:Number(el("years").value)};
  for(const key of ["name","title","bio","specialty"]) data[key]=el(key).value;
  el("save").disabled=true;
  try {
    data.image=el("file").files[0]?await jpeg(el("file").files[0]):image;
    await api("profiles"+(editing?"/"+editing.id:""),editing?"PUT":"POST",data);
    editor.close(); el("search").value=""; await load(); el("notice").textContent="Đã lưu hồ sơ của "+data.name+".";
  }catch(error){(editor.open?el("problem"):el("notice")).textContent=error.message;}
  finally{el("save").disabled=false;}
};
el("delete").onclick=async()=>{
  el("delete").disabled=true;
  try {await api("profiles/"+deleting.id,"DELETE",{version:deleting.version}); confirmDelete.close(); await load(); el("notice").textContent="Đã xóa hồ sơ.";}
  catch(error){(confirmDelete.open?el("deleteProblem"):el("notice")).textContent=error.message;}
  finally{el("delete").disabled=false;}
};
el("login").onsubmit=async event=>{
  event.preventDefault();
  try {
    const result=await api("login","POST",{email:el("email").value,password:el("password").value});
    await openWorkspace(result);
  }catch(error){el("notice").textContent=error.message;}
};
el("add").onclick=()=>openEditor(null); el("search").oninput=filterDoctors;
el("close").onclick=el("cancel").onclick=()=>editor.close();
editor.onclose=clearPreview; el("keep").onclick=()=>confirmDelete.close();
el("logout").onclick=async()=>{try{await api("logout","POST");}finally{logout();}};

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
  try{rules=await api("staffing","PUT",rule);showRule();await loadCoverage();el("ruleMessage").textContent="Đã lưu định mức."}catch(err){el("ruleMessage").textContent=err.message}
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
  el("ruleMin").focus();el("ruleMin").select();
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
      adjust.setAttribute("aria-label","Chỉnh định mức "+specialty+" · "+shiftLabels[c.shift]);adjust.onclick=()=>editShiftRule(c);
      line.append(detail,node("span",c.count+"/"+c.minimum+" bác sĩ",c.count<c.minimum?"short":"enough"),adjust);section.append(line);
    }
    elements.push(section);
  }
  el("rosterCoverage").replaceChildren(...elements);
  if(!elements.length)el("rosterCoverage").textContent="Không có ca phù hợp trong ngày này.";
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
    token=result.token; el("password").value=""; await load();
    el("gate").hidden=true; el("workspace").hidden=el("logout").hidden=false; el("notice").textContent="";
}
const loginCode=new URLSearchParams(location.hash.slice(1)).get("code");
if (loginCode) {
  history.replaceState(null,"",location.pathname+location.search);
  el("gate").hidden=true;
  api("exchange","POST",{code:loginCode}).then(openWorkspace).catch(error=>{
    logout(); el("notice").textContent=error.message;
  });
}

const paymentStatus={paid:"Đã thanh toán",due:"Chưa thanh toán",processing:"Đang xử lý",failed:"Thất bại",expired:"Hết hạn",cancelled:"Đã hủy",refund_pending:"Chờ hoàn tiền",refunded:"Đã hoàn tiền",refund_submitted:"Đã gửi yêu cầu hoàn",refund_reconcile:"Cần đối soát"};
const dong=value=>value.toLocaleString("vi-VN")+" ₫";
async function loadFinance(){
  const session=token;
  try{
    const data=await api("payments");
    if(session!==token)return;
    const names=new Map(profiles.map(p=>[p.id,p.name]));
    el("netRevenue").textContent=dong(data.net);
    el("depositAmount").value=data.policy.amount;el("reviewHours").value=data.policy.reviewHours;
    el("transactionCount").textContent=data.rows.length+" giao dịch";
    el("transactions").replaceChildren(...data.rows.map(p=>{
      const line=node("article","","finance-row");
      const top=node("div","","finance-title"),meta=node("div","","finance-meta");
      top.append(node("strong",names.get(p.doctor)||p.doctor),node("strong",dong(p.amount),"finance-amount"));
      meta.append(node("span",p.time+" · "+p.date.split("-").reverse().join("/")),
        node("span","Mock Payment","finance-channel"),
        node("span",paymentStatus[p.state]||p.state,"finance-state "+p.state));
      line.append(top,meta,node("small","Mã giao dịch · "+p.ref,"finance-ref"));
      if(p.appointmentStatus==="pending")line.append(node("p","Lịch hẹn chờ trợ lý xác nhận"));
      line.append(node("small",p.patientName+" · "+p.appointment+" · "+new Date(p.created).toLocaleString("vi-VN")));
      if(p.state==="refund_pending"){
        const approve=node("button","Hoàn mô phỏng "+dong(p.refundAmount));
        approve.onclick=async()=>{
          approve.disabled=true;
          try{await api("payments/"+p.ref+"/refund","POST");await loadFinance()}
          catch(e){el("financeMessage").textContent=e.message;approve.disabled=false}
        };
        line.append(approve);
      }
      if(p.appointmentStatus==="completed" && p.state==="paid" && p.balance===null){
        const form=node("form"),fields={};
        for(const [key,label] of [["total","Tổng chi phí (VNĐ)"],["covered","BHYT đã xác minh chi trả (VNĐ)"],["verification","Mã xác minh quyền lợi BHYT"]]){
          const wrap=node("label",label),input=node("input");
          input.type=key==="verification"?"text":"number";input.required=key!=="verification" || !!p.insured;
          if(input.type==="number"){input.min=0;input.max=999999999}
          if(key==="covered")input.value="0";
          fields[key]=input;wrap.append(input);form.append(wrap);
        }
        const save=node("button","Quyết toán và tính tiền hoàn");form.append(save);
        form.onsubmit=async event=>{
          event.preventDefault();save.disabled=true;
          try{await api("payments/"+p.ref+"/settle","POST",{total:Number(fields.total.value),covered:Number(fields.covered.value),verification:fields.verification.value});await loadFinance()}
          catch(e){el("financeMessage").textContent=e.message;save.disabled=false}
        };
        line.append(form);
      }
      if(p.balance!==null)line.append(node("p","Còn phải trả sau đối trừ · "+dong(p.balance)));
      return line;
    }));
    if(!data.rows.length)el("transactions").textContent="Chưa có giao dịch.";
    el("ledger").replaceChildren(...data.events.map(e=>{
      const entry=node("div","","finance-event");
      entry.append(node("strong",paymentStatus[e.event]||e.event),node("span",new Date(e.created).toLocaleString("vi-VN")+" · "+e.actor),node("small",e.ref,"finance-ref"));
      return entry;
    }));
    if(!data.events.length)el("ledger").textContent="Chưa có hoạt động giao dịch.";
  }catch(e){el("financeMessage").textContent=e.message}
}
el("financeTab").onclick=()=>{
  switchPage(false);el("doctorsTab").setAttribute("aria-pressed","false");el("directory").hidden=true;
  el("financeArea").hidden=false;el("financeTab").setAttribute("aria-pressed","true");loadFinance();
};
el("reloadFinance").onclick=loadFinance;
el("depositPolicy").onsubmit=async e=>{
  e.preventDefault();
  try{
    await api("payments/policy","PUT",{amount:Number(el("depositAmount").value),reviewHours:Number(el("reviewHours").value)});
    await loadFinance();el("financeMessage").textContent="Đã lưu chính sách đặt cọc.";
  }catch(error){el("financeMessage").textContent=error.message}
};
