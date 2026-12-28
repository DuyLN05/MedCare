import {RosterEntry} from "./roster";
import {useCallback,useEffect,useRef,useState} from "react";
import {ActivityIndicator,ScrollView,useWindowDimensions,View} from "react-native";
import {CalendarDays,ChevronDown,ChevronUp,Clock3,LogOut,RefreshCw,UsersRound} from "lucide-react-native";
import {SafeAreaView} from "react-native-safe-area-context";
import {useApi} from "./api";
import {useAccount} from "./session";
import {useDirectory} from "./directory";
import {Appointment,money,paymentLabels,WorkingHour,appointmentLabel,dayText,dayLong,folded,keyOfDay,queueText} from "./model";
import {Avatar,Brand,Button,C,Dialog,Field,Problem,ReadingControl,T,Tap,panel,row} from "./ui";
import {useReading} from "./reading";
import {SlotPicker} from "./slot-picker";

type Visit=Pick<Appointment,"id"|"doctor"|"patientName"|"payment"|"date"|"time"|"queueNumber"|"status"|"proposal"|"affected"|"urgent">&{lastResponse?:{id:number;status:string;date:string;time:string};contact:string|null;closed:number;canAbsent:boolean};
type Schedule={visits:Visit[];hours:WorkingHour[]};
const tabs=["Hôm nay","Chờ xác nhận","Chờ phản hồi","Cần xử lý","Chờ thanh toán","Tất cả","Khung giờ"] as const;
const teal="#145F58",mint="#E7F3EE";

function SchedulePanel({doctor}:{doctor:string}){
 const api=useApi();
 const [expanded,setExpanded]=useState<string|null>(null);
 const [payFilter,setPayFilter]=useState("Tất cả giao dịch");
 const [search,setSearch]=useState("");
 const [tab,setTab]=useState<typeof tabs[number]>("Hôm nay"),[offset,setOffset]=useState(0);
 const date=keyOfDay(offset),query="?doctor="+encodeURIComponent(doctor)+"&date="+date;
 const [data,setData]=useState<Schedule|null>(null),[error,setError]=useState("");
 const [busy,setBusy]=useState(false),guard=useRef(false),version=useRef(0);
 const [proposal,setProposal]=useState<Visit|null>(null);
 const [decline,setDecline]=useState<Visit|null>(null),[reason,setReason]=useState("");
 const refresh=useCallback(async()=>{
   if(guard.current)return;
   const current=++version.current;
   try{const next=await api<Schedule>("assistant/schedule"+query);
     if(current===version.current){setData(next);setError("")}
   }catch(e){if(current===version.current){setData(null);setError((e as Error).message)}}
 },[api,query]);
 useEffect(()=>{setData(null);void refresh();const timer=setInterval(refresh,30000);
   return ()=>{version.current++;clearInterval(timer)}},[refresh]);
 async function update(path:string,body:object={}){
   if(guard.current)return;
   guard.current=true;version.current++;setBusy(true);setError("");
   try{setData(await api<Schedule>("assistant/"+path+query,"PUT",body));if(path.endsWith("/propose"))setTab("Chờ phản hồi");setProposal(null);setDecline(null)}
   catch(e){setError((e as Error).message)}
   finally{guard.current=false;setBusy(false)}
 }
 const needsAttention=(v:Visit)=>v.payment?.cancelRequested || v.payment?.state==="refund_pending" || (!v.proposal && ["pending","awaiting_payment","confirmed"].includes(v.status) && (v.affected||v.closed||v.lastResponse?.status==="rejected"));
 const lists={"Hôm nay":data?.visits.filter(v=>v.date===keyOfDay()),"Chờ xác nhận":data?.visits.filter(v=>v.status==="pending" && !v.proposal),"Chờ phản hồi":data?.visits.filter(v=>v.proposal),"Cần xử lý":data?.visits.filter(needsAttention),"Chờ thanh toán":data?.visits.filter(v=>v.status==="awaiting_payment"),"Tất cả":data?.visits};
 const list=tab==="Khung giờ"?undefined:lists[tab];
 const queryText=folded(search.trim());
 const ticket=/^(?:stt\s*|so thu tu\s*)?(\d+)$/.exec(queryText);
 const filtered=list?.filter(v=>{
   if(tab!=="Tất cả" || payFilter==="Tất cả giao dịch")return true;
   const state=v.payment?.state;
   if(payFilter==="Đã thanh toán")return state==="paid";
   if(payFilter==="Hoàn tiền")return state==="refund_pending"||state==="refunded";
   return !state || ["due","processing","failed","expired","cancelled"].includes(state);
 });
 const visible=filtered?.filter(v=>ticket ? v.queueNumber===Number(ticket[1]) : folded(v.patientName+" "+v.id).includes(queryText))
   .sort((a,b)=>Number(!!b.urgent)-Number(!!a.urgent));
 return <View style={{gap:12}}>
   <View style={[panel,{padding:14,gap:12}]}>
     <View style={[row,{flexWrap:"wrap",justifyContent:"space-between",gap:8}]}>
       <View style={[row,{gap:8}]}><CalendarDays size={22} color={teal}/><T heading size={21} bold={700}>Lịch hẹn bệnh nhân</T></View>
       <Tap label="Làm mới lịch" disabled={busy} onPress={refresh} style={[row,{gap:6,paddingHorizontal:8}]}><RefreshCw size={16} color={teal}/><T color={teal} size={14}>Làm mới</T></Tap>
     </View>
     <View style={[row,{flexWrap:"wrap",gap:6}]}>{tabs.slice(0,4).map(t=><Tap key={t} label={t} selected={t===tab} onPress={()=>{setTab(t);if(t==="Chờ xác nhận"||t==="Chờ phản hồi")void refresh()}} style={{flexGrow:1,flexBasis:90,gap:2,padding:10,backgroundColor:t===tab?teal:"#F2F6F5",borderRadius:11}}>
       <T size={22} bold={700} color={t===tab?"white":teal}>{lists[t as keyof typeof lists]?.length??"—"}</T>
       <T size={14} color={t===tab?"white":C.muted}>{t}</T></Tap>)}</View>
     <View style={[row,{flexWrap:"wrap",gap:6}]}>{tabs.slice(4).map(t=><Tap key={t} label={t} selected={t===tab} onPress={()=>setTab(t)} style={{paddingHorizontal:12,backgroundColor:t===tab?mint:"white",borderWidth:1,borderColor:t===tab?teal:C.border,borderRadius:9}}><T size={14} bold={500} color={teal}>{t}</T></Tap>)}</View>
     {tab==="Tất cả" && <View style={[row,{gap:6,flexWrap:"wrap"}]}>{["Tất cả giao dịch","Đã thanh toán","Chưa thanh toán","Hoàn tiền"].map(label=><Button key={label} label={label} variant={label===payFilter?"soft":"outline"} onPress={()=>setPayFilter(label)}/>)}</View>}
     {list&&<Field accessibilityLabel="Tìm lịch hẹn" placeholder="Tên, số thứ tự hoặc mã hẹn" value={search} onChangeText={setSearch}/>}
   </View>
   {!data&&!error&&<ActivityIndicator color={teal}/>}
   {!proposal && !decline && <Problem message={error}/>}
   {tab==="Khung giờ" && <View style={[panel,{padding:16,gap:12}]}>
     <T bold={700}>{dayText(date,true)} · Giờ Việt Nam</T>
     <View style={[row,{gap:8}]}><Button label="Ngày trước" disabled={busy||offset===0} onPress={()=>setOffset(n=>n-1)}/><Button label="Ngày sau" disabled={busy||offset===30} onPress={()=>setOffset(n=>n+1)}/></View>
     <T>Mỗi lượt khám 30 phút, một người khám mỗi khung giờ.</T>
     <View style={[row,{gap:6,flexWrap:"wrap"}]}>{data?.hours.map(h=><Button key={h.time} variant="outline" disabled={busy||h.past||h.busy}
       label={h.time+" · "+(h.busy?"Bác sĩ bận":h.state==="closed"?"Mở lại":h.state==="booked"?"Đã có lịch · Đóng":"Đóng giờ")}
       onPress={()=>update("hours",{date,time:h.time,open:h.state==="closed"})}/>)}</View>
     {data&&!data.hours.length&&<T color={C.muted}>Bác sĩ chưa mở khung giờ khám trong ngày này.</T>}
   </View>}
   {tab!=="Khung giờ" && visible?.map(v=>{
     const expected={previousDate:v.date,previousTime:v.time};
     const path="appointments/"+v.id+"/",active=["pending","confirmed"].includes(v.status);
     const detail=expanded===v.id;
     return <View key={v.id} style={[panel,{padding:15,gap:9,borderLeftWidth:4,borderLeftColor:v.affected?"#C16D32":active?"#37887D":"#CBD9D6"}]}>
       <View style={[row,{gap:10,justifyContent:"space-between",flexWrap:"wrap"}]}>
         <T size={18} bold={700} style={{flexShrink:1}}>{v.patientName}</T>
         <View style={{backgroundColor:v.status==="pending"?"#FFF2DC":mint,borderRadius:8,paddingHorizontal:9,paddingVertical:4}}><T size={13} bold={700} color={v.status==="pending"?"#804A10":teal}>{appointmentLabel(v)}</T></View>
       </View>
       <View style={[row,{gap:6,flexWrap:"wrap"}]}>
         {!!v.queueNumber && <View style={{backgroundColor:mint,borderRadius:8,paddingHorizontal:9,paddingVertical:4}}>
           <T bold={700} color={teal}>STT {queueText(v)}</T>
         </View>}
         <Clock3 size={16} color={teal}/><T bold={700}>{v.time}</T><T size={14} color={C.muted}>· {dayText(v.date,true)}</T>
       </View>
       <T size={13} color={C.muted}>{v.payment?(v.payment.simulated?"Mô phỏng · ":"")+money(v.payment.amount)+" · "+paymentLabels[v.payment.state]+(v.payment.ref?" · "+v.payment.ref:""):"Chưa thu phí trực tuyến"}</T>
       {!v.proposal && v.affected && <T bold={700}>{v.urgent?"Khẩn · ":""}{v.status==="confirmed"?"Lịch bị ảnh hưởng, đang chờ đổi giờ":"Giờ bận · Cần xử lý"}</T>}
       {!!v.closed && active && <T bold={700}>Cần điều phối · Khung giờ đã đóng</T>}
       {v.lastResponse?.status==="alternative_requested" && v.status==="pending" && <T bold={700} color={teal}>Bệnh nhân đã chọn giờ mới · Chờ trợ lý xác nhận</T>}
       {v.lastResponse?.status==="rejected" && <T>Bệnh nhân đã từ chối giờ {v.lastResponse.time} · {dayText(v.lastResponse.date,true)}</T>}
       {v.proposal && <T>Chờ phản hồi · {v.proposal.time} · {dayText(v.proposal.date,true)}</T>}
       {v.status==="pending" && !v.proposal && v.payment?.deposit && v.payment.state==="due" && <T size={13}>Khi bạn xác nhận, bệnh nhân có 15 phút để đặt cọc. Hệ thống tự động chốt lịch khi nhận được tiền cọc.</T>}
       <View style={[row,{flexWrap:"wrap",gap:8}]}>
       {v.status==="pending" && !v.proposal && <><Button label="Xác nhận lịch" style={{backgroundColor:teal}} disabled={busy||!!v.closed||v.affected} onPress={()=>update(path+"confirm",expected)}/>
         <Button variant="outline" label="Từ chối lịch" disabled={busy} onPress={()=>{setDecline(v);setReason("");setError("")}}/></>}
       {v.payment?.cancelRequested && <Button label="Duyệt yêu cầu hủy lịch" disabled={busy} onPress={()=>update(path+"cancel",expected)}/>}
       {v.payment?.simulated && v.payment.state==="refund_pending" && <Button label={"Hoàn mô phỏng "+money(v.payment.refundAmount)} disabled={busy} onPress={()=>update(path+"refund",expected)}/>}
       {v.canAbsent && !v.payment?.cancelRequested && <Button variant="outline" label="Vắng mặt" disabled={busy} onPress={()=>update(path+"absent",expected)}/>}
       {active && !v.payment?.cancelRequested && <Button variant="outline" label={v.proposal?"Sửa đề nghị":"Đề nghị đổi giờ"} disabled={busy} onPress={()=>{setError("");setProposal(v)}}/>}
       <Tap label={(detail?"Ẩn":"Xem")+" chi tiết lịch "+v.patientName} onPress={()=>setExpanded(detail?null:v.id)} style={[row,{gap:5,paddingHorizontal:6}]}><T size={14} color={teal}>{detail?"Thu gọn":"Chi tiết"}</T>{detail?<ChevronUp size={16} color={teal}/>:<ChevronDown size={16} color={teal}/>}</Tap>
       </View>
       {detail&&<View style={{padding:12,gap:4,borderRadius:9,backgroundColor:"#F3F7F5"}}>{!!v.contact&&<T size={14}>Liên hệ · {v.contact}</T>}<T size={13} color={C.muted}>Mã hẹn {v.id}</T>{v.payment?.attempts?.map(p=><T key={p.ref} size={13}>{new Date(p.created).toLocaleString("vi-VN")} · {paymentLabels[p.state]} · {money(p.amount)} · {p.method} · {p.ref}</T>)}</View>}
     </View>
   })}
   {list && !visible?.length && <View style={[panel,{padding:24,gap:8,alignItems:"center"}]}><CalendarDays color={teal} size={26}/><T color={C.muted}>{queryText?"Không tìm thấy lịch hẹn phù hợp.":"Không có lịch hẹn trong mục này."}</T>{!!queryText&&<Button label="Xóa tìm kiếm" variant="soft" onPress={()=>setSearch("")}/>}</View>}
   {decline && <Dialog title="Từ chối lịch" onClose={()=>{if(!busy)setDecline(null)}}>
     <Field label="Lý do gửi bệnh nhân" editable={!busy} maxLength={500} value={reason} onChangeText={setReason}/><Problem message={error}/>
     <Button label="Xác nhận từ chối" disabled={busy||!reason.trim()} onPress={()=>update("appointments/"+decline.id+"/decline",{reason,previousDate:decline.date,previousTime:decline.time})}/>
   </Dialog>}
   {proposal && <Dialog title={proposal.proposal?"Sửa đề nghị đổi giờ":"Đề nghị đổi giờ"} onClose={()=>{if(!busy)setProposal(null)}}>
     <T>{proposal.patientName} · Lịch hiện tại {proposal.time} · {dayText(proposal.date,true)}</T>
     <SlotPicker doctor={doctor} initialDate={proposal.proposal?.date??proposal.date} existing={proposal.proposal} busy={busy}
       onSave={(date,time,reason)=>update("appointments/"+proposal.id+"/propose",{date,time,reason,previousDate:proposal.date,previousTime:proposal.time,previousProposalId:proposal.lastResponse?.id??null})}/>
     <Problem message={error}/>
   </Dialog>}
 </View>
}
export function AssistantWorkspace(){
 const api=useApi(),{signOut}=useAccount(),{getDoctor}=useDirectory();
 const {width}=useWindowDimensions(),{large}=useReading(),wide=width>=(large?1100:900);
 const [ids,setIds]=useState<string[]>([]),[doctor,setDoctor]=useState(""),[error,setError]=useState(""),[retry,setRetry]=useState(0);
 useEffect(()=>{let live=true;
   api<string[]>("assistant/doctors").then(rows=>{if(live){setIds(rows);setDoctor(rows[0]??"");setError(rows.length?"":"Chưa có bác sĩ trong khoa phụ trách.")}})
     .catch(e=>{if(live)setError(e.message)});
   return ()=>{live=false}
 },[api,retry]);
 return <SafeAreaView style={{flex:1,backgroundColor:"#F3F7F6"}}>
 <View style={[row,{flexWrap:"wrap",justifyContent:"space-between",paddingHorizontal:wide?28:14,paddingVertical:8,backgroundColor:"white",borderBottomWidth:1,borderColor:C.border}]}><Brand small={!wide}/><View style={[row,{gap:6}]}><ReadingControl compact={!wide}/><Tap label="Đăng xuất" onPress={()=>signOut().catch(e=>setError(e.message))} style={[row,{paddingHorizontal:8,gap:5}]}><LogOut size={19} color={C.muted}/>{wide&&<T size={14} color={C.muted}>Đăng xuất</T>}</Tap></View></View>
 <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{padding:wide?24:12,gap:16,width:"100%",maxWidth:1260,alignSelf:"center"}}>
   <View style={[row,{flexWrap:"wrap",justifyContent:"space-between",gap:8,borderBottomWidth:1,borderColor:"#CEDFD9",paddingBottom:12}]}><T heading size={wide?30:24} bold={700}>Trợ lý khoa</T><View style={[row,{gap:7}]}><CalendarDays size={16} color={teal}/><T color={C.muted} size={14}>{dayLong(keyOfDay())}</T></View></View>
   <View style={{flexDirection:wide?"row":"column",alignItems:wide?"flex-start":"stretch",gap:16}}>
   <View style={{width:wide?(large?355:300):"100%",gap:12}}>
   <View style={[panel,{padding:16,gap:10}]}><T size={18} bold={700}>Lịch làm việc</T><RosterEntry assistant/></View>
   <View style={[panel,{padding:14,gap:10}]}><View style={[row,{gap:8}]}><UsersRound size={18} color={teal}/><T bold={700}>Bác sĩ trong khoa phụ trách</T></View>
   {ids.map(id=>{const d=getDoctor(id);return <Tap key={id} label={d.name} selected={doctor===id} onPress={()=>setDoctor(id)} style={[row,{backgroundColor:doctor===id?mint:"white",gap:10,padding:8,borderRadius:12}]}><Avatar doctor={d} size={40}/><View style={{flex:1}}><T bold={700} size={15}>{d.name}</T><T size={13} color={C.muted}>{d.specialty}</T></View></Tap>})}</View>
   <Problem message={error}/>{!!error && <Button label="Tải lại phân công" onPress={()=>setRetry(n=>n+1)}/>}
   </View><View style={wide?{flex:1,minWidth:0}:{width:"100%"}}>{doctor && <SchedulePanel key={doctor} doctor={doctor}/>}</View></View>
 </ScrollView></SafeAreaView>
}
