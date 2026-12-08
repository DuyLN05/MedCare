import {useEffect,useRef,useState} from "react";
import {ActivityIndicator,Pressable,View} from "react-native";
import {CalendarDays,ChevronLeft,ChevronRight,CalendarX2,ClipboardCheck,Clock3} from "lucide-react-native";
import {Avatar,Button,C,Chip,Dialog,Field,Problem,T,panel,row} from "./ui";
import {useDirectory} from "./directory";
import {ApiFailure} from "./session";
import {useApi} from "./api";
import {dayText,keyOfDay} from "./model";

const shiftName={am:"Sáng",pm:"Chiều",evening:"Tối",night:"Đêm"};
const dutyHours={evening:"17:00–22:00",night:"22:00–06:00 hôm sau"};
const shiftHours={am:"08:00–11:00",pm:"13:30–16:30",...dutyHours};
type Shift=keyof typeof shiftName;
type Person={id:string;name:string;specialty?:string};
type Cell={versions:Record<string,number>;removable:boolean;ended:boolean;date:string;shift:Shift;specialty:string;members:string[];count:number;minimum:number};
const kinds={work:"Đăng ký làm việc",leave:"Xin nghỉ",urgent:"Bận đột xuất",swap:"Đổi ca với đồng nghiệp"};
const selectableKinds=["work","urgent","swap"] as const;
const states:Record<string,string>={pending:"Chờ duyệt",approved:"Đã duyệt",rejected:"Từ chối",adjust:"Cần điều chỉnh",removed:"Đã gỡ",cancelled:"Đã hủy",coordination:"Cần điều phối",ready:"Dự kiến · chờ đủ nhân lực"};
type Request={sourceConsent:string|null;remaining:number;minimum:number;replacementName:string|null;returnDate:string|null;returnShift:Shift|null;id:number;doctor:string;date:string;shift:Shift;kind:keyof typeof kinds;status:string;reason:string;feedback:string;candidates:Person[];replacement:string|null;consent:string|null};
type Sheet={exchange:{doctor:string;date:string;shift:Shift}[];today:string;team:Person[];requests:Request[];cells:Cell[];colleagues:Person[];invitations:{id:number;date:string;shift:Shift;from:string;consent:string;coverActor:boolean;status:string;returnDate:string|null;returnShift:Shift|null}[]};
type Impact={date:string;shift:Shift;pending:number;confirmed:number;nearest:string|null;version:string};
type Mutation={impacts?:Impact[];method:string;body:Record<string,unknown>;label:string};
const nav={backgroundColor:"white",borderRadius:9,minHeight:44,minWidth:44,paddingHorizontal:10,alignItems:"center" as const,justifyContent:"center" as const};
const wrap=[row,{flexWrap:"wrap" as const,gap:6}];
function dateOffset(date:string,n:number){return new Date(Date.parse(date)+86400000*n).toISOString().slice(0,10)}
const pending=(r:Request)=>["pending","ready","coordination"].includes(r.status);
export function RosterEntry({assistant=false}:{assistant?:boolean}){
 const [visible,show]=useState<"calendar"|"approvals"|null>(null),api=useApi();
 const [alerts,setAlerts]=useState<{short:number;pending:number;updated:number;invitations:number}|null>(null);
 useEffect(()=>{
   if(visible)return;let live=true;
   const update=()=>api<NonNullable<typeof alerts>>((assistant?"assistant":"doctor")+"/roster/alerts").then(v=>{if(live)setAlerts(v)}).catch(()=>{if(live)setAlerts(null)});
   void update();const timer=setInterval(update,60000);return()=>{live=false;clearInterval(timer)}
 },[api,assistant,visible]);
 const title=assistant?"Điều phối lịch làm việc":"Đăng ký lịch làm việc";
 return <>{assistant?<View style={{gap:8}}>
   <Pressable accessibilityRole="button" accessibilityLabel="Duyệt lịch làm việc" onPress={()=>show("approvals")} style={{backgroundColor:"#155F56",padding:14,borderRadius:12,gap:7}}>
     <View style={[row,{gap:8}]}><ClipboardCheck color="white" size={20}/><T bold={700} color="white" style={{flex:1}}>Duyệt lịch làm việc</T><ChevronRight color="white" size={17}/></View>
     {alerts&&<T size={14} color="#D9F3E9">{alerts.pending} yêu cầu chờ xử lý</T>}
   </Pressable>
   <Pressable accessibilityRole="button" accessibilityLabel={title} onPress={()=>show("calendar")} style={{backgroundColor:"#F2F7F5",padding:14,borderRadius:12,gap:7}}>
     <View style={[row,{gap:8}]}><CalendarDays color="#145F58" size={20}/><T bold={700} color="#145F58" style={{flex:1}}>{title}</T><ChevronRight color="#145F58" size={17}/></View>
     {alerts&&<T size={14} color={alerts.short?"#824714":C.muted}>{alerts.short} ca thiếu nhân lực trong 7 ngày tới</T>}
     {!!alerts?.invitations&&<T size={14}>{alerts.invitations} đề xuất thay ca chờ phản hồi</T>}
   </Pressable>
 </View>:<Button label={title} icon={CalendarDays} variant="outline" onPress={()=>show("calendar")}/>}
 {!assistant&&alerts&&<View style={{gap:3}}>
 {alerts.short>0&&<T size={13} color="#91400E">{alerts.short} ca thiếu nhân lực trong 7 ngày tới</T>}
 {(alerts.pending>0||alerts.updated>0)&&<T size={13} color={C.muted}>{alerts.pending} yêu cầu chờ xử lý · {alerts.updated} đã có kết quả trong kỳ sắp tới</T>}
 {alerts.invitations>0&&<T size={13} bold={700}>{alerts.invitations} đề xuất thay ca chờ phản hồi</T>}
 </View>}
 {visible&&<Roster assistant={assistant} approvals={visible==="approvals"} title={visible==="approvals"?"Duyệt lịch làm việc":title} close={()=>show(null)}/>}</>;
}
function Roster({assistant,approvals,title,close}:{assistant:boolean;approvals:boolean;title:string;close:()=>void}){
 const api=useApi(),path=(assistant?"assistant":"doctor")+"/roster";
 const {getDoctor}=useDirectory();
 const [anchor,setAnchor]=useState(keyOfDay()),[period,setPeriod]=useState("Tuần"),[sheet,setSheet]=useState<Sheet|null>(null);
 const [spec,setSpec]=useState(""),[person,setPerson]=useState(""),[shift,setShift]=useState(""),[kind,setKind]=useState<keyof typeof kinds>("work");
 const [selection,select]=useState<string[]>([]),[reason,setReason]=useState(""),[replacement,setReplacement]=useState("");
 const [returnCell,setReturnCell]=useState("");
 const [focusDay,focus]=useState(keyOfDay());
 const [review,setReview]=useState<Request|null>(null),[feedback,setFeedback]=useState(""),[confirm,setConfirm]=useState<Mutation|null>(null);
 const [error,setError]=useState(""),[rev,refresh]=useState(0),[busy,setBusy]=useState(false),lock=useRef(false);
 const [loadError,setLoadError]=useState("");
 const [processed,setProcessed]=useState<number|null>(null);
 const [queueFilter,setQueueFilter]=useState<"all"|"work"|"changes">("all");
 const weekday=new Date(anchor).getUTCDay();
 const start=approvals?keyOfDay():period==="Tháng"?anchor.slice(0,7)+"-01":period==="Tuần"?dateOffset(anchor,-((weekday+6)%7)):anchor;
 const days=approvals?31:period==="Ngày"?1:period==="Tuần"?7:new Date(Date.UTC(Number(anchor.slice(0,4)),Number(anchor.slice(5,7)),0)).getUTCDate();
 useEffect(()=>{
   let live=true, latest=0;
   setSheet(null);setLoadError("");setError("");
   async function fetchSheet(){
     const request=++latest;
     try{
       const result=await api<Sheet>(path+"?date="+start+"&days="+days);
       if(live&&request===latest){setSheet(result);setLoadError("")}
     }catch(e){
       if(live&&request===latest)setLoadError(e instanceof ApiFailure&&e.status===404
         ?"Máy chủ chưa có chức năng lịch làm việc. Vui lòng liên hệ quản trị viên để cập nhật MedCare."
         :(e as Error).message);
     }
   }
   void fetchSheet();const timer=setInterval(fetchSheet,30000);
   return ()=>{live=false;clearInterval(timer)}
 },[api,path,start,days,rev]);
 function move(n:number){setAnchor(period==="Tháng"?new Date(Date.UTC(Number(anchor.slice(0,4)),Number(anchor.slice(5,7))-1+n,1)).toISOString().slice(0,10):dateOffset(anchor,n*days))}
 async function action(label:string,body:Record<string,unknown>,method="PUT"){
   if(lock.current)return;setError("");
   if(method==="POST"&&body.kind==="urgent"){
     lock.current=true;setBusy(true);
     try{const impacts=await api<Impact[]>(path+"/preview","POST",{cells:body.cells});
       setConfirm({label,method,impacts,body:{...body,impacts}});
     }catch(e){setError((e as Error).message)}finally{lock.current=false;setBusy(false)}
   }else setConfirm({label,body,method});
 }
 async function commit(){
   if(lock.current||!confirm)return;lock.current=true;setBusy(true);
   try{await api(path,confirm.method,confirm.body);if(approvals&&review)setProcessed(review.id);setConfirm(null);setReview(null);select([]);setReason("");setReplacement("");setError("");refresh(n=>n+1)}
   catch(e){setError((e as Error).message);setConfirm(null)}finally{lock.current=false;setBusy(false)}
 }
 const team=sheet?.team.filter(d=>(!spec||d.specialty===spec)&&(!person||d.id===person))??[];
 const cells=sheet?.cells.filter(c=>team.some(d=>d.specialty===c.specialty)&&(!shift||c.shift===shift))??[];
 const requests=sheet?.requests.filter(r=>team.some(d=>d.id===r.doctor)&&(!shift||shift===r.shift))??[];
 const range=Array.from({length:days},(_,i)=>dateOffset(start,i));
 const day=range.includes(focusDay)?focusDay:(range.includes(keyOfDay())?keyOfDay():start);
 const blanks=period==="Tháng"?(new Date(start).getUTCDay()+6)%7:0;
 const name=(id:string)=>sheet?.team.find(d=>d.id===id)?.name??id;
 if(confirm?.body.action==="approve"&&review?.kind==="work"){
   const doctor=getDoctor(review.doctor);
   const back=()=>{if(!lock.current)setConfirm(null)};
   return <Dialog title="Xác nhận duyệt ca" maxWidth={500} onClose={back} footer={
     <View style={{gap:8,borderTopWidth:1,borderColor:"#DAE6E2",paddingTop:12}}>
       <Problem message={error}/>
       <View style={[row,{gap:8,flexWrap:"wrap",justifyContent:"flex-end"}]}>
         <Button label="Quay lại" variant="outline" onPress={back} disabled={busy}/>
         <Button label={busy?"Đang duyệt…":"Xác nhận duyệt ca"} icon={ClipboardCheck} disabled={busy} onPress={commit} style={{backgroundColor:"#14675E",flexGrow:1}}/>
       </View>
     </View>}>
     <View style={{padding:16,gap:14,backgroundColor:"#EFF7F4",borderRadius:15,borderWidth:1,borderColor:"#D5E8DF"}}>
       <View style={[row,{gap:12}]}><Avatar doctor={doctor} size={48}/><View style={{flex:1,gap:2}}>
         <T bold={700} size={19}>{name(review.doctor)}</T><T size={14} color="#365F56">{doctor.specialty}</T>
       </View></View>
       <View style={{gap:9,borderTopWidth:1,borderColor:"#D2E4DC",paddingTop:12}}>
         <View style={[row,{gap:9}]}><CalendarDays size={18} color="#14675E"/><T bold={700}>{dayText(review.date,true)}</T></View>
         <View style={[row,{gap:9}]}><Clock3 size={18} color="#14675E"/><T style={{flex:1}}>Ca {shiftName[review.shift].toLowerCase()} · {shiftHours[review.shift]}</T></View>
       </View>
     </View>
     <T size={14} color={C.muted}>{review.shift==="evening"||review.shift==="night"?"Ca trực bệnh viện. ":""}Ca được công bố khi đủ định mức nhân lực.</T>
   </Dialog>;
 }
 if(confirm)return <Dialog title={confirm.label} onClose={()=>{if(!busy)setConfirm(null)}}><T>{review?dayText(review.date,true)+" · "+shiftName[review.shift]:confirm.method==="POST"?selection.length+" ca đã chọn":confirm.body.action==="remove"?"Ca sẽ mở cho bác sĩ khác đăng ký. Lịch hẹn hiện có của bác sĩ được đưa vào mục Cần xử lý.":"Xác nhận phản hồi cho đề xuất này."}</T>
 {confirm.method==="POST"&&selection.map(key=>{const [date,s]=key.split("|");return <T key={key}>{dayText(date,true)} · {shiftName[s as Shift]}</T>})}
 {confirm.impacts?.map(i=><T key={i.date+i.shift}>{dayText(i.date)} · {shiftName[i.shift]}: {i.pending} lịch chờ, {i.confirmed} lịch xác nhận{i.nearest?" · Gần nhất "+i.nearest:""}</T>)}
 {kind==="urgent"&&confirm.method==="POST"&&confirm.impacts?.some(i=>i.shift==="am"||i.shift==="pm")&&<T>Báo khẩn sẽ khóa lượt đặt mới và đưa lịch hẹn bị ảnh hưởng vào hàng cần xử lý.</T>}
 <Problem message={error}/><Button label="Xác nhận" disabled={busy} onPress={commit}/><Button label="Quay lại" disabled={busy} variant="outline" onPress={()=>setConfirm(null)}/></Dialog>;
 if(review)return <Dialog title={review.status==="removed"?"Gỡ ca làm việc":kinds[review.kind]} onClose={()=>setReview(null)}>
 <T bold={700}>{name(review.doctor)} · {dayText(review.date,true)} · {shiftName[review.shift]}</T><T>{states[review.status]}</T>
 {review.returnDate&&review.returnShift&&<T>Ca làm bù: {dayText(review.returnDate,true)} · {shiftName[review.returnShift]}</T>}
 {!!review.reason&&<T>{review.reason}</T>}{!!review.feedback&&<T>{review.feedback}</T>}
 {assistant&&review.kind!=="work"&&pending(review)&&<T bold={700}>Dự kiến sau khi nghỉ: {review.remaining}/{review.minimum} bác sĩ tối thiểu</T>}
 {!!review.replacement&&<T>Người thay ca: {review.replacementName??name(review.replacement)} · {review.consent==="accepted"?"Đã đồng ý":review.consent==="declined"?"Đã từ chối":"Chờ phản hồi"}</T>}
 {pending(review)&&assistant&&<>
 {review.kind==="leave"&&review.candidates.length>0&&<><T bold={700}>Đề xuất đổi ca hai chiều</T>
 <View style={wrap}>{review.candidates.map(d=><Chip key={d.id} label={d.name} selected={replacement===d.id} onPress={()=>setReplacement(d.id)}/>)}</View>
 {replacement!==""&&<View style={wrap}>{sheet?.exchange.filter(c=>c.doctor===replacement).map(c=><Button key={c.date+c.shift} label={"Đề xuất đổi với "+dayText(c.date)+" · "+shiftName[c.shift]} variant="outline" onPress={()=>action("Gửi đề xuất đổi ca",{id:review.id,action:"inviteSwap",replacement,returnDate:c.date,returnShift:c.shift})}/>)}</View>}</>}
 <Field label="Ý kiến xét duyệt" value={feedback} onChangeText={setFeedback} maxLength={500}/>
 {review.kind!=="work"&&<><T bold={700}>Bác sĩ có thể thay ca</T>{review.candidates.length===0&&<T>Chưa có bác sĩ phù hợp.</T>}
 {review.candidates.map(d=><Button key={d.id} label={"Mời "+d.name} variant="outline" onPress={()=>action("Gửi đề xuất thay ca",{id:review.id,action:"invite",replacement:d.id})}/>)}</>}
 <Button label="Duyệt và kiểm tra định mức" onPress={()=>action("Duyệt yêu cầu",{id:review.id,action:"approve"})}/>
 <Button label="Yêu cầu điều chỉnh" variant="outline" disabled={!feedback.trim()} onPress={()=>action("Yêu cầu điều chỉnh",{id:review.id,action:"adjust",feedback})}/>
 <Button label="Từ chối" variant="danger" disabled={!feedback.trim()} onPress={()=>action("Từ chối yêu cầu",{id:review.id,action:"rejected",feedback})}/></>}
 {pending(review)&&!assistant&&review.sourceConsent==="pending"&&<View style={wrap}><Button label="Đồng ý ca đổi lại" onPress={()=>action("Đồng ý ca đổi lại",{id:review.id,action:"accept-exchange"})}/><Button variant="outline" label="Từ chối ca đổi lại" onPress={()=>action("Từ chối ca đổi lại",{id:review.id,action:"decline-exchange"})}/></View>}
 {pending(review)&&!assistant&&<Button label="Hủy yêu cầu" variant="outline" onPress={()=>action("Hủy yêu cầu",{id:review.id,action:"cancel"})}/>}
 <Problem message={error}/></Dialog>;
 if(approvals){
   const queue=requests.filter(r=>pending(r)&&!cells.find(c=>c.date===r.date&&c.shift===r.shift&&c.specialty===team.find(d=>d.id===r.doctor)?.specialty)?.ended)
     .sort((a,b)=>Number(b.kind==="urgent")-Number(a.kind==="urgent")||a.date.localeCompare(b.date));
   const outcome=sheet?.requests.find(r=>r.id===processed);
   const filtered=queue.filter(r=>queueFilter==="all"||(queueFilter==="work"?r.kind==="work":r.kind!=="work"));
   const open=(r:Request)=>{setProcessed(null);setReview(r);setFeedback("");setReplacement("");setError("")};
   return <Dialog title={title} maxWidth={720} onClose={close}>
     <View style={[row,{justifyContent:"space-between",flexWrap:"wrap",gap:8}]}>
       <View><T bold={700}>Yêu cầu chờ xử lý{sheet?" · "+queue.length:""}</T><T size={14} color={C.muted}>{dayText(start)} – {dayText(dateOffset(start,days-1),true)}</T></View>
       <Button label="Làm mới yêu cầu" variant="outline" onPress={()=>refresh(n=>n+1)}/>
     </View>
     <Problem message={loadError||error}/>
     <View style={wrap}>{([["all","Tất cả yêu cầu"],["work","Đăng ký ca"],["changes","Thay đổi ca"]] as const).map(([value,label])=><Chip key={value} label={label} selected={queueFilter===value} onPress={()=>setQueueFilter(value)}/>)}</View>
     {!sheet&&!loadError&&<ActivityIndicator color="#14675E"/>}
     {outcome&&<View style={{backgroundColor:"#EDF6F3",padding:12,borderRadius:12}}><T bold={700}>{name(outcome.doctor)} · {states[outcome.status]}</T><T size={14}>{dayText(outcome.date,true)} · Ca {shiftName[outcome.shift].toLowerCase()}</T></View>}
     {sheet&&!loadError&&!filtered.length&&<T>{queue.length?"Không có yêu cầu trong bộ lọc này.":"Không có yêu cầu chờ xử lý."}</T>}
     {filtered.map(r=><View key={r.id} style={[panel,{padding:14,gap:10,borderLeftWidth:4,borderLeftColor:r.kind==="urgent"?"#BA6534":"#478C7B"}]}>
       <View style={[row,{gap:10}]}><Avatar doctor={getDoctor(r.doctor)} size={42}/><View style={{flex:1}}><T size={17} bold={700}>{name(r.doctor)}</T><T size={14} color={r.kind==="urgent"?"#97400E":C.muted}>{kinds[r.kind]} · {states[r.status]}</T></View></View>
       <View style={[row,{gap:7,backgroundColor:"#F1F6F3",padding:9,borderRadius:9}]}><CalendarDays size={17} color="#145F58"/><T style={{flex:1}}>{dayText(r.date,true)} · Ca {shiftName[r.shift].toLowerCase()} · {shiftHours[r.shift]}</T></View>
       <View style={wrap}>
         {r.kind==="work"&&r.status==="pending"&&<Button label="Duyệt ca" disabled={!!loadError} onPress={()=>{open(r);void action("Duyệt ca của "+name(r.doctor),{id:r.id,action:"approve"})}}/>}
         <Button label="Xem yêu cầu" variant="outline" disabled={!!loadError} onPress={()=>open(r)}/>
       </View>
     </View>)}
   </Dialog>;
 }
 return <Dialog title={title} maxWidth={800} onClose={close} footer={<View><Problem message={error}/>
 {!assistant&&selection.length>0&&<Button label={"Gửi yêu cầu · "+selection.length+" ca"} disabled={busy||!!loadError||!sheet||(kind!=="work"&&!reason.trim())||(kind==="swap"&&(!replacement||!returnCell||selection.length!==1))} onPress={()=>action("Gửi "+kinds[kind].toLowerCase(),{kind,reason,replacement,returnDate:returnCell.split("|")[0],returnShift:returnCell.split("|")[1],token:"roster-"+Date.now()+"-"+Math.random().toString(36).slice(2),cells:selection.map(key=>{const [date,shift]=key.split("|");return {date,shift}})},"POST")}/>}</View>}>
 <View style={{padding:15,gap:12,borderRadius:16,backgroundColor:"#EDF6F3",borderWidth:1,borderColor:"#D1E7DF"}}>
   <View style={[row,{justifyContent:"space-between",flexWrap:"wrap",gap:8}]}>
     <View style={[row,{gap:8,flexShrink:1}]}><CalendarDays size={21} color="#15665B"/><T bold={700} size={19} style={{flexShrink:1}}>{days===1?dayText(start,true):dayText(start)+" – "+dayText(dateOffset(start,days-1),true)}</T></View>
     <View style={[row,{padding:3,borderRadius:11,backgroundColor:"white",flexWrap:"wrap"}]}>{["Ngày","Tuần","Tháng"].map(v=>
       <Pressable key={v} accessibilityRole="button" accessibilityState={{selected:v===period}} onPress={()=>{setAnchor(day);setPeriod(v)}} style={{minHeight:44,justifyContent:"center",paddingHorizontal:12,borderRadius:8,backgroundColor:v===period?"#14675E":"white"}}><T size={14} bold={700} color={v===period?"white":C.muted}>{v}</T></Pressable>)}</View>
   </View>
   <View style={[row,{gap:6}]}>
     <Pressable accessibilityRole="button" accessibilityLabel="Trước" onPress={()=>move(-1)} style={nav}><ChevronLeft size={20} color="#15665B"/></Pressable>
     <Pressable accessibilityRole="button" onPress={()=>{setAnchor(keyOfDay());focus(keyOfDay())}} style={nav}><T size={14} bold={700} color="#15665B">Hôm nay</T></Pressable>
     <Pressable accessibilityRole="button" accessibilityLabel="Sau" onPress={()=>move(1)} style={nav}><ChevronRight size={20} color="#15665B"/></Pressable>
   </View>
 </View>
 {!!loadError?<View style={[panel,{padding:16,gap:8}]}>
   <View style={[row,{gap:8}]}><CalendarX2 size={20} color="#905124"/><T bold={700}>Chưa tải được lịch làm việc</T></View>
   <T size={14} color={C.muted}>{loadError}</T><Button label="Tải lại lịch" variant="outline" onPress={()=>refresh(n=>n+1)}/>
 </View>:!sheet&&<View style={[row,{padding:18,gap:10}]}><ActivityIndicator color="#14675E"/><T color={C.muted}>Đang tải lịch làm việc…</T></View>}
 {sheet&&<>
 {assistant&&<><T bold={700}>Lọc lịch điều phối</T><View style={wrap}>{["",...new Set(sheet.team.map(d=>d.specialty!))].map(v=><Chip key={v} label={v||"Mọi chuyên khoa"} selected={v===spec} onPress={()=>{setSpec(v);setPerson("")}}/>)}</View>
 <View style={wrap}>{[{id:"",name:"Mọi bác sĩ"},...sheet.team.filter(d=>!spec||spec===d.specialty)].map(d=><Chip key={d.id} label={d.name} selected={person===d.id} onPress={()=>setPerson(d.id)}/>)}</View>
 <View style={wrap}>{["",...Object.keys(shiftName)].map(v=><Chip key={v} label={shiftName[v as Shift]||"Mọi ca"} selected={shift===v} onPress={()=>setShift(v)}/>)}</View>
 <T>{team.length} bác sĩ phụ trách · {new Set(requests.filter(r=>r.kind==="work"&&r.status!=="cancelled").map(r=>r.doctor)).size} đã đăng ký</T>
 <T>{requests.filter(r=>r.kind==="work"&&pending(r)).length} đăng ký chờ duyệt · {requests.filter(r=>r.kind!=="work"&&pending(r)).length} yêu cầu thay đổi ca</T>
 <T>{cells.filter(c=>c.count>=c.minimum).length} ca đủ · {cells.filter(c=>c.count<c.minimum).length} ca thiếu nhân lực</T></>}
 {sheet.invitations.map(r=><View key={r.id} style={[panel,{padding:12,gap:6}]}><T>Lời mời thay ca · {r.from} · {dayText(r.date)} · {shiftName[r.shift]}</T>{r.returnDate&&r.returnShift&&<T>Ca đổi lại · {dayText(r.returnDate)} · {shiftName[r.returnShift]}</T>}{r.status==="approved"?<T>Đã công bố</T>:assistant?<Button label={r.coverActor?"Đã duyệt người thay":"Duyệt người thay trong phạm vi phụ trách"} disabled={r.coverActor} onPress={()=>action("Duyệt bác sĩ thay",{id:r.id,action:"cover"})}/>:r.consent==="pending"?<View style={wrap}>{["accepted","declined"].map(a=><Button key={a} label={a==="accepted"?"Đồng ý thay ca":"Từ chối thay ca"} onPress={()=>action("Phản hồi thay ca",{id:r.id,action:a})}/>)}</View>:<T>Đã phản hồi</T>}</View>)}
 {!assistant&&<><T bold={700}>Loại yêu cầu</T><View style={wrap}>{selectableKinds.map(k=><Chip key={k} label={kinds[k]} selected={kind===k} onPress={()=>{setKind(k);select([])}}/>)}</View>
 {kind!=="work"&&<Field label="Lý do" value={reason} onChangeText={setReason} maxLength={500}/>}
 {kind==="swap"&&<View style={wrap}>{sheet.colleagues.length===0&&<T>Chưa có đồng nghiệp cùng chuyên khoa.</T>}{sheet.colleagues.map(d=><Chip key={d.id} label={d.name} selected={replacement===d.id} onPress={()=>{setReplacement(d.id);setReturnCell("")}}/>)}</View>}</>}
 {!assistant&&kind==="swap"&&replacement!==""&&<><T bold={700}>Ca chính thức của đồng nghiệp để đổi lại</T><View style={wrap}>{sheet.exchange.filter(c=>c.doctor===replacement).map(c=><Chip key={c.date+c.shift} label={dayText(c.date)+" · "+shiftName[c.shift]} selected={returnCell===c.date+"|"+c.shift} onPress={()=>setReturnCell(c.date+"|"+c.shift)}/>)}</View>{!sheet.exchange.some(c=>c.doctor===replacement)&&<T>Đồng nghiệp chưa có lịch chính thức trong kỳ này.</T>}</>}
 {days>1&&<View style={[panel,{padding:10,gap:6}]}>
   <View style={row}>{["T2","T3","T4","T5","T6","T7","CN"].map(text=><View key={text} style={{flex:1,alignItems:"center"}}><T size={12} color={C.muted}>{text}</T></View>)}</View>
   <View style={[row,{flexWrap:"wrap"}]}>{Array.from({length:blanks},(_,i)=><View key={"blank"+i} style={{width:"14.28%"}}/>)}
   {range.map(date=>{const shortage=cells.some(c=>c.date===date&&c.count<c.minimum),chosen=selection.some(k=>k.startsWith(date+"|"));return <Pressable accessibilityRole="button" key={date} accessibilityLabel={"Xem ngày "+dayText(date,true)} accessibilityState={{selected:day===date}} onPress={()=>focus(date)} style={{width:"14.28%",minHeight:44,alignItems:"center",justifyContent:"center",gap:2,borderRadius:8,backgroundColor:day===date?"#14675E":chosen?"#EDF6F4":"transparent"}}>
   <T size={15} color={day===date?"white":C.ink} bold={day===date?700:500}>{Number(date.slice(-2))}</T><View style={{width:6,height:6,borderRadius:3,backgroundColor:chosen?"#70C9F5":shortage?"#DA984D":"#57A991"}}/></Pressable>})}</View>
 </View>}
 {[day].map(date=><View key={date} style={[panel,{padding:16,gap:12}]}><T size={17} bold={700}>Ca làm ngày {dayText(date)}</T>
 {cells.filter(c=>c.date===date).map(c=>{const key=date+"|"+c.shift,official=c.members.includes(team[0]?.id);
 const assignment=c.members.length?c.members.map(id=>getDoctor(id).name).join(", "):"Chưa phân công";
 const canSelect=kind==="work"?!official&&(c.members.length===0||c.count<c.minimum):official;
 return <View key={c.specialty+c.shift} style={{gap:3}}><T color={c.count<c.minimum?"#91400E":C.muted} size={14}>{shiftName[c.shift]} · Khoa {c.specialty} · {c.count}/{c.minimum} bác sĩ · {c.count<c.minimum?"Thiếu nhân lực":"Đủ nhân lực"}</T>
 {(c.shift==="evening"||c.shift==="night")&&<T size={14} color={C.muted}>Trực bệnh viện · {dutyHours[c.shift]}</T>}
 {assistant?<View style={{gap:6}}>{c.members.filter(id=>team.some(d=>d.id===id)).map(id=><View key={id} style={wrap}><T>{name(id)}</T>{c.removable&&<Button variant="outline" label={"Gỡ ca của "+name(id)} onPress={()=>action("Gỡ ca "+shiftName[c.shift].toLowerCase()+" ngày "+dayText(date)+" của "+name(id),{action:"remove",doctor:id,date,shift:c.shift,version:c.versions[id]??0})}/>}</View>)}{!c.members.some(id=>team.some(d=>d.id===id))&&<T size={14}>{c.members.length===0?"Ca trống":"Chưa có phân công trong bộ lọc"}</T>}</View>:canSelect&&!c.ended?<Chip label={shiftName[c.shift]+" · "+assignment} selected={selection.includes(key)} onPress={()=>{if(c.ended||date>dateOffset(sheet.today,30)){setError("Chọn ca trong 30 ngày tới.");return}select(old=>old.includes(key)?old.filter(k=>k!==key):kind==="swap"?[key]:[...old,key])}}/>:<T size={14}>{assignment}{c.ended?" · Đã kết thúc":""}</T>}</View>})}</View>)}
 {requests.length>0&&<T bold={700}>Yêu cầu trong kỳ</T>}{requests.map(r=><Button key={r.id} label={dayText(r.date)+" · "+shiftName[r.shift]+" · "+(assistant?name(r.doctor)+" · ":"")+(r.status==="removed"?"Gỡ ca":kinds[r.kind])+" · "+states[r.status]} variant={pending(r)?"soft":"outline"} onPress={()=>{setReview(r);setReplacement("");setFeedback("");setError("")}}/>)}
 </>}</Dialog>
}
