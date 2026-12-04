import {useCallback,useEffect,useRef,useState} from "react";
import {ActivityIndicator,AppState,Platform,ScrollView,StatusBar,useWindowDimensions,View} from "react-native";
import {SafeAreaView} from "react-native-safe-area-context";
import {ArrowRight,CalendarCheck2,CalendarDays,Check,ChevronLeft,ChevronRight,Clock3,Hospital,LogOut,RefreshCw,UserRound} from "lucide-react-native";
import {useAccount} from "./session";
import {useApi} from "./api";
import {dayLong,dayText,Doctor,DoctorVisit,getDoctor,keyOfDay,VisitResult,WorkingHour} from "./model";
import {Avatar,Badge,Brand,Button,C,Chip,Dialog,Empty,Field,Problem,ReadingControl,T,Tap,panel,row} from "./ui";
import {useReading} from "./reading";

const teal="#126C65",mint="#E3F4EF",navy="#173F55";
const tabs=[{key:"visits",title:"Lịch khám",icon:CalendarDays},{key:"hours",title:"Khung giờ",icon:Clock3},{key:"account",title:"Tài khoản",icon:UserRound}] as const;
type Tab=typeof tabs[number]["key"];
const filters=["Hôm nay","Sắp tới","Đã khám","Tất cả"] as const;
type Filter=typeof filters[number];
const upcoming=(v:DoctorVisit)=>v.status==="confirmed"&&Date.parse(v.date+"T"+v.time+":00+07:00")>=Date.now();
function VisitBadge({visit}:{visit:DoctorVisit}){
 const done=visit.status==="completed",cancelled=visit.status==="cancelled";
 return <Badge label={done?"Đã khám":cancelled?"Đã hủy":"Đã xác nhận"} color={done?teal:cancelled?C.muted:C.deep} bg={done?mint:cancelled?C.bg:C.pale}/>;
}
function DoctorProfile({doctor:d}:{doctor:Doctor}){
 return <View style={[panel,{padding:20,gap:15}]}><View style={[row,{gap:13}]}><Avatar doctor={d} size={64}/><View style={{flex:1}}><T size={18} bold={700}>{d.title}. {d.name}</T><T size={14} color={teal}>{d.specialty}</T></View></View><View style={[row,{gap:10}]}><Hospital color={C.muted} size={19}/><T size={14} color={C.muted} style={{flex:1}}>{d.clinic}</T></View></View>
}
function VisitDialog({visit,onClose,onSaved}:{visit:DoctorVisit;onClose:()=>void;onSaved:(v:DoctorVisit[])=>void}){
 const api=useApi(),[summary,setSummary]=useState(""),[rx,setRx]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState(""),[result,setResult]=useState<VisitResult|null>(null),[retry,setRetry]=useState(0);
 const writing=useRef(false);
 const completed=visit.status==="completed",canWrite=visit.status==="confirmed" && visit.date<=keyOfDay();
 useEffect(()=>{if(!completed)return;let active=true;setError("");api<VisitResult>("doctor/appointments/"+visit.id+"/result").then(r=>{if(active)setResult(r)}).catch(e=>{if(active)setError(e.message)});return()=>{active=false}},[api,visit.id,completed,retry]);
 async function save(){if(writing.current)return;if(!summary.trim()){setError("Vui lòng nhập kết quả khám.");return}writing.current=true;setBusy(true);setError("");try{const list=await api<DoctorVisit[]>("doctor/appointments/"+visit.id+"/result","PUT",{summary:summary.trim(),prescription:rx.trim()});onSaved(list);onClose()}catch(e){setError((e as Error).message)}finally{writing.current=false;setBusy(false)}}
 return <Dialog title="Chi tiết buổi khám" onClose={()=>{if(!busy)onClose()}}><VisitBadge visit={visit}/><T size={21} bold={700}>{visit.patientName}</T><View style={[row,{gap:8}]}><CalendarDays size={19} color={teal}/><T color={C.muted}>{visit.time} · {dayText(visit.date,true)}</T></View>
 {canWrite&&<><Field label="Kết quả khám" multiline maxLength={2500} value={summary} onChangeText={setSummary} editable={!busy} style={{minHeight:96,textAlignVertical:"top"}}/><Field label="Đơn thuốc (nếu có)" multiline maxLength={2000} value={rx} onChangeText={setRx} editable={!busy} style={{minHeight:82,textAlignVertical:"top"}}/><T size={13} color={C.muted}>Sau khi hoàn tất, người khám có thể nhận kết quả trong sổ y bạ.</T></>}
 {visit.status==="confirmed"&&!canWrite&&<T color={C.muted}>Bạn có thể ghi kết quả từ ngày {dayText(visit.date,true)}.</T>}
 {completed&&(result?<View style={{gap:8}}><T bold={700}>Kết quả đã trả</T><T>{result.summary}</T>{!!result.prescription&&<><T bold={700}>Đơn thuốc</T><T>{result.prescription}</T></>}</View>:!error&&<ActivityIndicator color={teal}/>)}
 <Problem message={error}/>{completed&&error&&<Button label="Tải lại kết quả" variant="outline" onPress={()=>setRetry(n=>n+1)}/>}
 {canWrite&&<Button label={busy?"Đang lưu…":"Hoàn tất và trả kết quả"} icon={Check} disabled={busy} onPress={save}/>}</Dialog>
}
function DayHours({date}:{date:string}){
 const api=useApi(),[hours,setHours]=useState<WorkingHour[]>([]),[error,setError]=useState(""),[busy,setBusy]=useState(""),[loading,setLoading]=useState(true),[attempt,setAttempt]=useState(0),[notice,setNotice]=useState("");
 const pending=useRef(false);
 useEffect(()=>{let live=true;setLoading(true);api<WorkingHour[]>("doctor/hours?date="+date).then(h=>{if(live)setHours(h)}).catch(e=>{if(live)setError(e.message)}).finally(()=>{if(live)setLoading(false)});return()=>{live=false}},[date,api,attempt]);
 async function toggle(h:WorkingHour){if(pending.current)return;pending.current=true;setBusy(h.time);setError("");setNotice("");const open=h.state==="closed";try{setHours(await api<WorkingHour[]>("doctor/hours","PUT",{date,time:h.time,open}));setNotice(h.time+(open?" đã mở nhận lịch.":" đã ngừng nhận lịch."))}catch(e){setError((e as Error).message);setAttempt(n=>n+1)}finally{pending.current=false;setBusy("")}}
 return <View style={{gap:14}}><Problem message={error}/>{!!error&&<Button variant="outline" label="Tải lại khung giờ" onPress={()=>{setError("");setAttempt(n=>n+1)}}/>}{loading?<ActivityIndicator color={teal}/>:<View style={{flexDirection:"row",gap:10,flexWrap:"wrap"}}>{hours.map(h=>{
 const label=h.state==="booked"?"Đã có lịch":h.past?"Đã qua":h.state==="closed"?"Đã đóng":"Đang mở",enabled=!h.past&&h.state!=="booked";
 return <Tap key={h.time} label={h.time+" · "+label} disabled={!enabled||!!busy} onPress={()=>toggle(h)} style={{flexGrow:1,flexBasis:125,borderRadius:12,padding:13,borderWidth:1,borderColor:h.state==="open"&&enabled?"#A1CFC4":C.border,backgroundColor:h.state==="open"&&enabled?mint:C.bg,gap:2}}><T bold={700} size={19}>{h.time}</T><T size={13} color={enabled?teal:C.muted}>{busy===h.time?"Đang lưu…":label}</T></Tap>})}</View>}{!!notice&&<View accessibilityLiveRegion="polite"><T color={teal}>{notice}</T></View>}</View>
}
function HoursPage(){
 const [offset,setOffset]=useState(0),date=keyOfDay(offset);
 return <View style={[panel,{padding:19,gap:18}]}><T size={16} color={C.muted}>Chạm một giờ còn trống để đóng hoặc mở nhận lịch.</T><View style={[row,{gap:8,flexWrap:"wrap",justifyContent:"space-between"}]}><Tap label="Ngày trước" disabled={offset===0} onPress={()=>setOffset(n=>n-1)} style={{alignItems:"center",backgroundColor:C.bg,borderRadius:10}}><ChevronLeft color={C.deep}/></Tap><View style={{flex:1,alignItems:"center"}}><T size={17} bold={700} style={{textAlign:"center"}}>{dayLong(date)}</T><T size={13} color={C.muted}>{dayText(date,true)}</T></View><Tap label="Ngày sau" disabled={offset>=30} onPress={()=>setOffset(n=>n+1)} style={{alignItems:"center",backgroundColor:C.bg,borderRadius:10}}><ChevronRight color={C.deep}/></Tap></View><DayHours key={date} date={date}/></View>
}
export function DoctorWorkspace(){
 const {session,signOut}=useAccount(),api=useApi(),{width}=useWindowDimensions(),{large}=useReading();
 const doctor=getDoctor(session.doctorId!),wide=width>=(large?1050:900),roomy=width>=(large?1370:1160);
 const [tab,setTab]=useState<Tab>("visits"),[filter,setFilter]=useState<Filter>("Sắp tới"),[visits,setVisits]=useState<DoctorVisit[]>([]),[selected,setSelected]=useState<DoctorVisit|null>(null),[loading,setLoading]=useState(true),[error,setError]=useState(""),[loaded,setLoaded]=useState(false);
 const sequence=useRef(0);
 const refresh=useCallback(async()=>{const seq=++sequence.current;setLoading(true);try{const list=await api<DoctorVisit[]>("doctor/appointments");if(seq===sequence.current){setVisits(list);setLoaded(true);setError("")}}catch(e){if(seq===sequence.current)setError((e as Error).message)}finally{if(seq===sequence.current)setLoading(false)}},[api]);
 useEffect(()=>{if(tab!=="visits")return;void refresh();const timer=setInterval(()=>{if(AppState.currentState==="active"||(Platform.OS==="web"&&!document.hidden))void refresh()},30000);const sub=AppState.addEventListener("change",s=>{if(s==="active")void refresh()});return()=>{clearInterval(timer);sub.remove();sequence.current++}},[refresh,tab]);
 const scroll=useRef<React.ComponentRef<typeof ScrollView>>(null);
 function go(key:Tab){setTab(key);setSelected(null);scroll.current?.scrollTo({y:0,animated:false})}
 function update(list:DoctorVisit[]){sequence.current++;setVisits(list);setLoaded(true);setLoading(false);setError("")}
 const today=keyOfDay(),next=visits.find(upcoming);
 const counts={"Hôm nay":visits.filter(v=>v.date===today&&v.status!=="cancelled").length,"Sắp tới":visits.filter(upcoming).length,"Đã khám":visits.filter(v=>v.status==="completed").length,"Tất cả":visits.length};
 const filtered=visits.filter(v=>filter==="Tất cả"||(filter==="Sắp tới"?upcoming(v):filter==="Đã khám"?v.status==="completed":v.date===today&&v.status!=="cancelled"));
 if(filter==="Đã khám"||filter==="Tất cả")filtered.reverse();
 const logout=()=>{void signOut().catch(()=>setError("Chưa thể đăng xuất. Vui lòng thử lại."))};
 function navigation(t:typeof tabs[number]){const active=t.key===tab;return <Tap key={t.key} label={t.title} selected={active} onPress={()=>go(t.key)} style={[wide?row:{alignItems:"center"}, {gap:wide?11:3,padding:wide?12:6,flex:wide?undefined:1,minHeight:wide?54:72,borderRadius:12,backgroundColor:active?mint:"transparent",justifyContent:wide?"flex-start":"center"}]}><t.icon color={active?teal:C.muted} size={wide?23:26}/><T bold={active?700:500} size={15} color={active?teal:C.muted}>{t.title}</T></Tap>}
 return <SafeAreaView style={{flex:1,backgroundColor:"white"}}><StatusBar barStyle="dark-content"/><View style={[row,{borderBottomWidth:1,borderColor:C.border,justifyContent:"space-between",paddingHorizontal:wide?28:12,minHeight:70,gap:8,flexWrap:"wrap"}]}><View style={[row,{gap:wide?18:8}]}><Brand small={!wide}/>{(wide||width>=370)&&<Badge label="Phòng khám" color={teal} bg={mint}/>}</View><ReadingControl compact={!wide}/></View>
 <View style={{flex:1,flexDirection:"row",backgroundColor:C.bg}}>{wide&&<View style={{width:220,padding:16,backgroundColor:"white",borderRightWidth:1,borderColor:C.border,gap:6}}>{tabs.map(navigation)}<View style={{flex:1}}/><Button label="Đăng xuất" icon={LogOut} variant="outline" onPress={logout}/></View>}
 <View style={{flex:1,minWidth:0}}><ScrollView ref={scroll} keyboardShouldPersistTaps="handled" contentContainerStyle={{padding:wide?28:15,alignItems:"center",paddingBottom:28}}><View style={{width:"100%",maxWidth:1250,gap:18}}>
 <View style={[row,{justifyContent:"space-between",gap:8,flexWrap:"wrap"}]}><View style={{flex:1,minWidth:180,gap:2}}><T heading bold={700} size={wide?30:25}>{tab==="visits"?"Lịch khám của tôi":tab==="hours"?"Khung giờ nhận khám":"Tài khoản bác sĩ"}</T><T color={C.muted} size={14}>{tab==="account"?"Thông tin bác sĩ phụ trách":doctor.title+". "+doctor.name+" · "+doctor.specialty}</T></View>{tab==="visits"&&<Tap label="Làm mới lịch khám" onPress={refresh} style={[row,{gap:7,justifyContent:"center",paddingHorizontal:10,borderRadius:10,backgroundColor:"white",borderWidth:1,borderColor:C.border}]}><RefreshCw size={20} color={teal}/>{wide&&<T size={13} color={teal}>Làm mới</T>}</Tap>}</View>
 <Problem message={error}/>
 {tab==="account"?<><DoctorProfile doctor={doctor}/><View style={[panel,{padding:18,gap:6}]}><T bold={700}>Email đăng nhập</T><T>{session.email}</T></View><Button label="Đăng xuất tài khoản" variant="outline" icon={LogOut} onPress={logout}/></>:tab==="hours"?<HoursPage/>:<>
 {next&&<View style={{borderRadius:16,padding:wide?22:17,backgroundColor:navy,gap:10}}><View style={[row,{gap:8}]}><CalendarCheck2 size={20} color="#BEEFE4"/><T color="#CEF6ED" size={14} bold={700}>Lịch hẹn gần nhất</T></View><T bold={700} size={wide?25:21} color="white">{next.patientName}</T><View style={[row,{gap:12,justifyContent:"space-between",flexWrap:"wrap"}]}><T color="white">{next.time} · {dayLong(next.date)}</T><Button label="Xem lịch hẹn" variant="white" icon={ArrowRight} onPress={()=>setSelected(next)}/></View></View>}
 <View style={{flexDirection:roomy?"row":"column",gap:18,alignItems:"stretch"}}><View style={{flex:roomy?1:undefined,minWidth:0,gap:12}}><View style={[row,{gap:7,flexWrap:"wrap"}]}>{filters.map(f=><Chip key={f} label={f+(loaded?" ("+counts[f]+")":"")} selected={filter===f} onPress={()=>setFilter(f)}/>)}</View>{loading&&!loaded?<ActivityIndicator color={teal}/>:loaded&&!filtered.length?<Empty icon={CalendarDays} title="Chưa có lịch khám trong mục này" body="Lịch của người bệnh sẽ xuất hiện khi họ đặt khám với bạn."/>:null}
 {filtered.map((v,i)=><View key={v.id} style={{gap:7}}>{filtered[i-1]?.date!==v.date&&<T bold={700} size={16}>{dayLong(v.date)} · {v.date.slice(0,4)}</T>}<Tap label={v.time+" · "+v.patientName+" · "+dayText(v.date,true)} onPress={()=>setSelected(v)} style={[panel,row,{padding:14,gap:12}]}><View style={{padding:8,borderRadius:9,backgroundColor:mint}}><T bold={700} color={teal}>{v.time}</T></View><View style={{flex:1,minWidth:0,gap:5}}><T size={17} bold={700}>{v.patientName}</T><VisitBadge visit={v}/></View><ChevronRight size={18} color={C.muted}/></Tap></View>)}</View>
 {roomy&&<View style={{width:300,gap:12}}><DoctorProfile doctor={doctor}/><Button label="Quản lý khung giờ" icon={Clock3} variant="outline" onPress={()=>go("hours")}/></View>}</View></>}
 </View></ScrollView>{!wide&&<View style={[row,{backgroundColor:"white",borderTopWidth:1,borderColor:C.border,padding:4,alignItems:"stretch"}]}>{tabs.map(navigation)}</View>}</View></View>
 {selected&&<VisitDialog visit={selected} onClose={()=>setSelected(null)} onSaved={update}/>}</SafeAreaView>
}
