"use strict";
const el = id => document.getElementById(id);
const labels = { patients:"Tài khoản bệnh nhân", doctors:"Tài khoản bác sĩ", profiles:"Hồ sơ bác sĩ", specialties:"Chuyên khoa" };
const names = {name:"Họ và tên",identifier:"Email hoặc số điện thoại",password:"Mật khẩu",profile:"Hồ sơ bác sĩ",title:"Học hàm, học vị",years:"Số năm kinh nghiệm",bio:"Giới thiệu",specialty:"Chuyên khoa"};
let kind = "patients", records = {};
const dialog = document.querySelector("dialog");
function button(title, action) {
  const node = document.createElement("button");
  node.type = "button"; node.textContent = title; node.onclick = action;
  return node;
}
async function api(endpoint,method="GET",body={}) {
  const response = await fetch("/admin/"+endpoint, method === "GET" ? {} : {
    method, headers:{"Content-Type":"application/json"}, body:JSON.stringify(body)
  });
  const result = await response.json();
  if (!response.ok) {
    if (response.status === 401) showLogin();
    throw new Error(result.error);
  }
  return result;
}
function showLogin() {
  dialog.close(); el("workspace").hidden = el("logout").hidden = true;
  el("login").hidden = false; records = {}; el("rows").replaceChildren();el("search").value="";
}
async function refresh() {
  const entries = await Promise.all(Object.keys(labels).map(async key => [key,await api(key)]));
  records = Object.fromEntries(entries);
  el("login").hidden = true; el("workspace").hidden = el("logout").hidden = false;
  draw();
}
function draw() {
  document.querySelector("nav").replaceChildren(...Object.entries(labels).map(([key,title]) => {
    const tab = button(title,() => { kind=key; el("search").value=""; el("message").textContent=""; draw(); });
    tab.setAttribute("aria-pressed",String(key === kind)); return tab;
  }));
  el("heading").textContent = labels[kind];
  drawRows();
}
function normalize(value){return value.trim().toLocaleLowerCase("vi").normalize("NFD").replace(/\p{M}/gu,"").replaceAll("đ","d")}
function drawRows(){
  const query=normalize(el("search").value);
  el("rows").replaceChildren();
  let count=0;
  for (const row of records[kind]) {
    const line = document.createElement("div"), info = document.createElement("div"), detail = document.createElement("small");
    line.className="row"; info.textContent=row.name;
    const profile = records.profiles.find(p => p.id === row.profile);
    const specialty = records.specialties.find(s => s.id === row.specialty);
    detail.textContent=[row.identifier,profile?.name,row.title,specialty?.name,row.years != null && row.years+" năm",row.bio].filter(Boolean).join(" · ");
    if(!normalize(row.name+" "+detail.textContent).includes(query))continue;
    count++;
    info.append(detail);
    const actions=document.createElement("div"); actions.className="actions";
    actions.append(button("Sửa",()=>edit(row)),button("Xóa",()=>edit(row,true)));
    line.append(info,actions); el("rows").append(line);
  }
  el("count").textContent=count+" kết quả";
  if(!count)el("rows").textContent=query?"Không tìm thấy kết quả phù hợp.":"Danh mục chưa có dữ liệu.";
}
el("search").oninput=drawRows;
function edit(row,remove=false) {
  el("fields").replaceChildren(); el("problem").textContent="";
  dialog.querySelector("h2").textContent = remove ? "Xóa “"+row.name+"”?" : (row ? "Sửa " : "Thêm ")+labels[kind].toLowerCase();
  const account = kind === "patients" || kind === "doctors";
  const keys = account ? ["name","identifier",...(!row?["password"]:[]),...(kind==="doctors"?["profile"]:[])] :
    kind === "profiles" ? ["name","title","specialty","years","bio"] : ["name"];
  for (const key of remove ? [] : keys) {
    const label = document.createElement("label");
    label.textContent = kind==="specialties" && key==="name" ? "Tên chuyên khoa" : names[key];
    const options = key==="specialty" ? records.specialties : key==="profile" ? records.profiles.filter(p=>!records.doctors.some(d=>d.profile===p.id && d.id!==row?.id)) : null;
    const input = document.createElement(options ? "select" : key==="bio" ? "textarea" : "input");
    if (options) {
      input.add(new Option("Chọn "+names[key].toLowerCase(),""));
      for (const opt of options) input.add(new Option(opt.name,opt.id));
    }
    if (key==="years") {input.type="number"; input.min="0"; input.max="80";}
    if (key==="password") {input.type="password";input.minLength=8;input.maxLength=128;input.autocomplete="new-password";}
    input.name=key; input.value=row?.[key]??""; input.required=key!=="bio";
    label.append(input); el("fields").append(label);
  }
  el("submit").textContent=remove?"Xóa":"Lưu";
  el("submit").classList.toggle("danger",remove);
  el("editor").onsubmit=async event=>{
    event.preventDefault(); el("submit").disabled=true;
    try {
      await api(kind+(row?"/"+encodeURIComponent(row.id):""),remove?"DELETE":row?"PUT":"POST",Object.fromEntries(new FormData(event.target)));
      dialog.close(); await refresh(); el("message").textContent=remove?"Đã xóa.":"Đã lưu.";
    } catch(error) {(dialog.open ? el("problem") : el("message")).textContent=error.message;}
    finally {el("submit").disabled=false;}
  };
  dialog.showModal();
}
el("cancel").onclick=()=>dialog.close();
el("add").onclick=()=>edit();
el("credentials").onsubmit=async event=>{
  event.preventDefault();
  try {await api("login","POST",Object.fromEntries(new FormData(event.target))); event.target.reset(); await refresh(); el("message").textContent="";}
  catch(error){el("message").textContent=error.message;}
};
el("logout").onclick=async()=>{
  try {await api("logout","POST");showLogin();el("message").textContent="";}
  catch(error){el("message").textContent=error.message;}
};
api("patients").then(refresh).catch(error=>{if(error.message!=="Vui lòng đăng nhập quản trị.") el("message").textContent=error.message;});
