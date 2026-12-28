import {RosterEntry} from "./roster";
import {ExamDialog} from "./exam-dialog";
import {printPrescription} from "./prescription-print";
import {DoctorCalendar} from "./doctor-calendar";
import {Profile,useDirectory} from "./directory";
import {useCallback,useEffect,useRef,useState} from "react";
import {ActivityIndicator,AppState,Platform,ScrollView,StatusBar,useWindowDimensions,View} from "react-native";
import {SafeAreaView} from "react-native-safe-area-context";
import {CalendarDays,Printer,Clock3,MessageCircle,MessageSquareText,NotebookPen,Stethoscope,Hospital,BriefcaseMedical,Mail,Phone,Pencil,LogOut,RefreshCw,UserRound} from "lucide-react-native";
import {useAccount} from "./session";
import {useApi} from "./api";
import {AppointmentChat,FloatingChat,chatVisitTime} from "./chat";
import {appointmentLabel,dayText,Doctor,DoctorVisit,doctors as catalog,keyOfDay,queueText,VisitResult} from "./model";
import {Avatar,Badge,Brand,Button,C,Chip,Dialog,Field,Problem,ReadingControl,T,Tap,panel,row} from "./ui";
import {useReading} from "./reading";

const teal="#126C65",mint="#E3F4EF";
const tabs=[{key:"visits",title:"Lịch khám",icon:CalendarDays},{key:"account",title:"Tài khoản",icon:UserRound}] as const;
type Tab=typeof tabs[number]["key"];
function VisitBadge({visit}:{visit:DoctorVisit}){
 const done=visit.status==="completed",cancelled=visit.status==="cancelled";
 return <Badge label={appointmentLabel(visit)} color={done?teal:cancelled?C.muted:C.deep} bg={done?mint:cancelled?C.bg:C.pale}/>;
}
function DoctorProfile({doctor:d}:{doctor:Doctor}){
 return <View style={[panel,{overflow:"hidden",borderRadius:20}]}>
   <View style={[row,{backgroundColor:"#15554F",padding:20,gap:14}]}>
     <View style={{padding:3,borderRadius:40,backgroundColor:"#CEE8DE"}}><Avatar doctor={d} size={58}/></View>
     <View style={{flex:1,minWidth:0,gap:4}}>
       <T size={22} bold={700} heading color="white">{d.title}. {d.name}</T>
       <T size={15} color="#C3ECE0">{d.specialty}</T>
     </View>
   </View>
   <View style={{padding:18,gap:16}}>
     <ProfileFact icon={Hospital} label="Nơi công tác" value={d.clinic}/>
     <ProfileFact icon={BriefcaseMedical} label="Kinh nghiệm" value={d.years+" năm kinh nghiệm"}/>
     {!!d.bio && <T>{d.bio}</T>}
     <RosterEntry/>
     <EditProfile doctor={d}/>
   </View>
 </View>
}
function ProfileFact({icon:Icon,label,value}:{icon:typeof Hospital;label:string;value:string}){
 return <View style={[row,{alignItems:"flex-start",gap:12}]}>
   <View style={{backgroundColor:mint,padding:9,borderRadius:12}}><Icon color={teal} size={18}/></View>
   <View style={{flex:1,minWidth:0,gap:2}}><T color={C.muted} size={13}>{label}</T><T bold={500}>{value}</T></View>
 </View>
}
const profileTitles = [...new Set(catalog.map(d=>d.title))];
const profileTitleLabels: Record<string,string> = {
  "BS": "Bác sĩ (BS)",
  "ThS.BS": "Thạc sĩ, Bác sĩ (ThS.BS)",
  "TS.BS": "Tiến sĩ, Bác sĩ (TS.BS)",
  "BS.CKI": "Bác sĩ chuyên khoa I (BS.CKI)",
  "BS.CKII": "Bác sĩ chuyên khoa II (BS.CKII)",
};
function EditProfile({doctor}:{doctor:Doctor}) {
 const api=useApi(), {update}=useDirectory();
 const [draft,setDraft]=useState<Profile|null>(null), [years,setYears]=useState("");
 const [busy,setBusy]=useState(false), [error,setError]=useState(""), [saved,setSaved]=useState(false);
 const pending=useRef(false);
 async function edit() {
   if (pending.current) return;
   pending.current=true; setBusy(true); setError(""); setSaved(false);
   try {
     const rows=await api<Profile[]>("doctor-profiles");
     const profile=rows.find(p=>p.id===doctor.id) ?? doctor;
     setDraft(profile); setYears(String(profile.years));
   } catch(e) {setError((e as Error).message);}
   finally {pending.current=false; setBusy(false);}
 }
 async function save() {
   if (!draft || pending.current) return;
   if (!draft.name.trim() || !/^\d{1,2}$/.test(years) || Number(years)>80) {
     setError("Nhập họ tên và số năm kinh nghiệm từ 0 đến 80."); return;
   }
   pending.current=true; setBusy(true); setError("");
   try {
     const {name,title,bio,version}=draft;
     update(await api<Profile>("doctor/profile","PUT",{name,title,bio,version,years:Number(years)}));
     setDraft(null); setSaved(true);
   } catch(e) {setError((e as Error).message);}
   finally {pending.current=false; setBusy(false);}
 }
 return <>
   <Button label="Chỉnh sửa hồ sơ cá nhân" icon={Pencil} style={{alignSelf:"stretch",backgroundColor:teal,borderRadius:12}} onPress={edit} disabled={busy}/>
   {!draft && <Problem message={error}/>}
   {saved && <T color={teal}>Đã lưu hồ sơ cá nhân.</T>}
   {draft && <Dialog title="Chỉnh sửa hồ sơ cá nhân" onClose={()=>{if (!pending.current) {setDraft(null);setError("");}}}>
     <Field label="Họ tên" maxLength={80} editable={!busy} value={draft.name} onChangeText={name=>setDraft({...draft,name})}/>
     <T bold={500}>Danh xưng chuyên môn</T>
     <View style={{gap:6}}>{profileTitles.map(title=>
       <Chip key={title} label={profileTitleLabels[title] ?? title} selected={draft.title===title} onPress={()=>{if(!busy)setDraft({...draft,title});}}/>
     )}</View>
     <Field label="Số năm kinh nghiệm" keyboardType="number-pad" maxLength={2} editable={!busy} value={years} onChangeText={setYears}/>
     <Field label="Giới thiệu bản thân" multiline maxLength={600} editable={!busy} value={draft.bio} onChangeText={bio=>setDraft({...draft,bio})}/>
     <Problem message={error}/>
     <Button label={busy?"Đang lưu…":"Lưu thay đổi"} onPress={save} disabled={busy}/>
   </Dialog>}
 </>;
}
function VisitDialog({visit,onClose,onSaved}:{visit:DoctorVisit;onClose:()=>void;onSaved:(v:DoctorVisit[])=>void}){
 const {getDoctor}=useDirectory();
 const api=useApi(),[busy,setBusy]=useState(false),[error,setError]=useState(""),[result,setResult]=useState<VisitResult|null>(null),[retry,setRetry]=useState(0);
 const writing=useRef(false);
 const [chat,setChat] = useState(false);
 const [noteDraft,setNoteDraft] = useState<{text:string;previous:string}|null>(null);
 async function persistNote() {
   if (!noteDraft) return;
   const list = await api<DoctorVisit[]>("doctor/appointments/"+visit.id+"/note","PUT",{
     note:noteDraft.text,previous:noteDraft.previous,
   });
   onSaved(list);
   setNoteDraft(null);
 }
 async function saveNote() {
   if (writing.current) return;
   writing.current=true; setBusy(true); setError("");
   try { await persistNote(); }
   catch(e) { setError((e as Error).message); }
   finally { writing.current=false; setBusy(false); }
 }
 const completed=visit.status==="completed",canWrite=visit.status==="in_progress" && visit.date<=keyOfDay();
 useEffect(()=>{if(!completed)return;let active=true;setError("");api<VisitResult>("doctor/appointments/"+visit.id+"/result").then(r=>{if(active)setResult(r)}).catch(e=>{if(active)setError(e.message)});return()=>{active=false}},[api,visit.id,completed,retry]);
 async function startVisit(){
   if(writing.current)return;
   writing.current=true;setBusy(true);setError("");
   try{await persistNote();onSaved(await api<DoctorVisit[]>("doctor/appointments/"+visit.id+"/start","PUT"))}
   catch(e){setError((e as Error).message)}finally{writing.current=false;setBusy(false)}
 }
 async function print(){
   if(!result?.prescription || writing.current)return;
   writing.current=true;setBusy(true);setError("");
   try{await printPrescription(visit,getDoctor(visit.doctor),result)}catch(e){setError((e as Error).message)}finally{writing.current=false;setBusy(false)}
 }
 if(canWrite)return <ExamDialog key={visit.id} visit={visit} onSaved={onSaved} onClose={onClose}/>;
 if (chat && visit.canChat) return <AppointmentChat key={visit.id} id={visit.id} role="doctor" recipient={visit.patientName} detail={chatVisitTime(visit)} close={()=>setChat(false)}/>;
 const canStart=visit.status==="confirmed" && visit.date===keyOfDay();
 const initials=visit.patientName.trim().split(/\s+/).filter((_,i,parts)=>i===0||i===parts.length-1).map(part=>part[0]).join("").toLocaleUpperCase("vi");
 const footer=(visit.canChat || canStart || completed) ? <View style={[row,{flexWrap:"wrap",gap:8,borderTopWidth:1,borderColor:"#DAE5E4",paddingTop:12,justifyContent:"flex-end"}]}>
   {!!visit.canChat && <Tap label="Nhắn tin với người bệnh" disabled={busy} onPress={()=>setChat(true)} style={[row,{gap:7,justifyContent:"center",paddingHorizontal:12,borderRadius:12,backgroundColor:"#EFF5F4"}]}>
     <MessageCircle size={17} color={teal}/><T bold={700} size={14} color={teal}>Nhắn tin</T>
   </Tap>}
   {(canStart || !!result?.prescription) && <Button label={canStart?"Bắt đầu khám":"Xuất / In đơn thuốc"} icon={canStart?Stethoscope:Printer} disabled={busy}
     onPress={canStart?startVisit:print} style={{backgroundColor:teal,borderRadius:12,flexGrow:1,minHeight:48}}/>}
   {completed && <Button label="Xong" variant="outline" disabled={busy} onPress={onClose} style={{minHeight:48,borderRadius:12}}/>}
 </View> : undefined;
 return <Dialog title={completed?"Kết quả buổi khám":"Chi tiết buổi khám"} maxWidth={610} footer={footer} onClose={()=>{if(!busy)onClose()}}>
   <View style={{backgroundColor:"#ECF6F3",borderWidth:1,borderColor:"#D5E8E2",borderRadius:16,padding:16,gap:12}}>
     <View style={[row,{gap:12}]}>
       <View style={{minWidth:48,minHeight:48,paddingHorizontal:6,borderRadius:15,backgroundColor:"#CEE7DE",alignItems:"center",justifyContent:"center"}}><T bold={700} size={19} color="#175C50">{initials}</T></View>
       <View style={{flex:1,minWidth:0,gap:4}}><T heading bold={700} size={23}>{visit.patientName}</T><VisitBadge visit={visit}/></View>
     </View>
     <View style={[row,{gap:16,flexWrap:"wrap",borderTopWidth:1,borderColor:"#D2E5DD",paddingTop:10}]}>
       {!!visit.queueNumber && <T bold={700} color={teal}>STT {queueText(visit)}</T>}
       <View style={[row,{gap:6}]}><Clock3 size={16} color={teal}/><T size={15} bold={700}>{visit.time}</T></View>
       <View style={[row,{gap:6}]}><CalendarDays size={16} color={teal}/><T size={15}>{dayText(visit.date,true)}</T></View>
     </View>
   </View>
   <View style={{gap:8}}>
     <View style={[row,{gap:8}]}><MessageSquareText size={18} color={teal}/><T size={15} bold={700} style={{flexShrink:1}}>Ghi chú của bệnh nhân</T></View>
     <View style={{backgroundColor:"#F5F7FA",borderRadius:10,paddingHorizontal:14,paddingVertical:10}}>
       <T size={15} color={visit.note?C.ink:C.muted}>{visit.note || "Bệnh nhân chưa gửi ghi chú."}</T>
     </View>
   </View>
   <View style={{gap:8}}>
     <View style={[row,{gap:8,flexWrap:"wrap"}]}><NotebookPen size={18} color={teal}/><T size={15} bold={700}>Ghi chú của bác sĩ</T><T size={13} color={C.muted}>(tùy chọn)</T></View>
     <Field accessibilityLabel="Ghi chú của bác sĩ (không bắt buộc)" placeholder="Ghi chú riêng cho buổi khám…"
       multiline maxLength={1000} editable={!busy} style={{minHeight:84,textAlignVertical:"top",borderColor:"#A7BDB7",borderRadius:12}}
       value={noteDraft?.text ?? visit.doctorNote ?? ""}
       onChangeText={text=>setNoteDraft(old=>({text,previous:old?.previous ?? visit.doctorNote ?? ""}))}/>
     {noteDraft && <Button label="Lưu ghi chú" variant="outline" disabled={busy} onPress={saveNote}/>}
   </View>
 {visit.status==="confirmed" && visit.date>keyOfDay() && <T color={C.muted}>Có thể bắt đầu khám vào ngày {dayText(visit.date,true)}.</T>}
 {completed&&(result?<View style={{gap:8}}><T bold={700}>Kết quả đã trả</T><T>{result.summary}</T>{!!result.prescription&&<><T bold={700}>Đơn thuốc</T>{result.items?.length?result.items.map(m=><View key={m.id} style={{backgroundColor:"#F3F8F6",padding:12,borderRadius:10,gap:3}}><T bold={700}>{m.name} · {m.strength}</T><T size={14}>Số lượng: {m.quantity} {m.unit} · {m.dose} {m.unit}/lần · {m.frequency} lần/ngày</T>{!!m.note && <T size={14}>{m.note}</T>}</View>):<T>{result.prescription}</T>}</>}</View>:!error&&<ActivityIndicator color={teal}/>)}
 {completed && !!visit.stars && <View style={{gap:6}}><T bold={700}>Đánh giá của người bệnh</T><T>{visit.stars}/5 sao</T>{!!visit.comment && <T>{visit.comment}</T>}</View>}
 <Problem message={error}/>{completed&&error&&<Button label="Tải lại kết quả" variant="outline" onPress={()=>setRetry(n=>n+1)}/>}
 </Dialog>
}
export function DoctorWorkspace(){
 const {session,signOut}=useAccount(),api=useApi(),{width}=useWindowDimensions(),{large}=useReading();
 const {getDoctor}=useDirectory();
 const doctor=getDoctor(session.doctorId!),wide=width>=(large?1050:900);
 const [tab,setTab]=useState<Tab>("visits"),[visits,setVisits]=useState<DoctorVisit[]>([]),[selected,setSelected]=useState<DoctorVisit|null>(null),[loading,setLoading]=useState(true),[error,setError]=useState(""),[loaded,setLoaded]=useState(false);
 const sequence=useRef(0);
 const refresh=useCallback(async()=>{const seq=++sequence.current;setLoading(true);try{const list=await api<DoctorVisit[]>("doctor/appointments");if(seq===sequence.current){setVisits(list);setLoaded(true);setError("")}}catch(e){if(seq===sequence.current)setError((e as Error).message)}finally{if(seq===sequence.current)setLoading(false)}},[api]);
 useEffect(()=>{if(tab!=="visits")return;void refresh();const timer=setInterval(()=>{if(Platform.OS==="web" ? !document.hidden : AppState.currentState==="active")void refresh()},30000);const sub=AppState.addEventListener("change",s=>{if(s==="active")void refresh()});return()=>{clearInterval(timer);sub.remove();sequence.current++}},[refresh,tab]);
 const scroll=useRef<React.ComponentRef<typeof ScrollView>>(null);
 function go(key:Tab){setTab(key);setSelected(null);scroll.current?.scrollTo({y:0,animated:false})}
 function update(list:DoctorVisit[]){sequence.current++;setVisits(list);setLoaded(true);setLoading(false);setError("")}
 const logout=()=>{void signOut().catch(()=>setError("Chưa thể đăng xuất. Vui lòng thử lại."))};
 function navigation(t:typeof tabs[number]){const active=t.key===tab;return <Tap key={t.key} label={t.title} selected={active} onPress={()=>go(t.key)} style={[wide?row:{alignItems:"center"}, {gap:wide?11:3,padding:wide?12:6,flex:wide?undefined:1,minHeight:wide?54:72,borderRadius:12,backgroundColor:active?mint:"transparent",justifyContent:wide?"flex-start":"center"}]}><t.icon color={active?teal:C.muted} size={wide?23:26}/><T bold={active?700:500} size={15} color={active?teal:C.muted}>{t.title}</T></Tap>}
 return <SafeAreaView style={{flex:1,backgroundColor:"white"}}><StatusBar barStyle="dark-content"/><View style={[row,{borderBottomWidth:1,borderColor:C.border,justifyContent:"space-between",paddingHorizontal:wide?28:12,minHeight:70,gap:8,flexWrap:"wrap"}]}><View style={[row,{gap:wide?18:8}]}><Brand small={!wide}/>{(wide||width>=370)&&<Badge label="Phòng khám" color={teal} bg={mint}/>}</View>{wide&&<View style={[row,{gap:8}]}>{tabs.map(navigation)}</View>}<ReadingControl compact={!wide}/></View>
 <View style={{flex:1,flexDirection:"row",backgroundColor:C.bg}}>
 <View style={{flex:1,minWidth:0}}><View style={{flex:1}}><ScrollView ref={scroll} keyboardShouldPersistTaps="handled" contentContainerStyle={{padding:wide?28:15,alignItems:"center",paddingBottom:visits.some(v=>v.canChat)?82:28}}><View style={{width:"100%",maxWidth:tab==="account"?960:1250,gap:18}}>
 <View style={[row,{justifyContent:"space-between",gap:8,flexWrap:"wrap"}]}><View style={{flex:1,minWidth:180,gap:2}}><T heading bold={700} size={wide?30:25}>{tab==="visits"?"Lịch khám của tôi":"Tài khoản bác sĩ"}</T>{tab==="visits"&&<T color={C.muted} size={14}>{doctor.title}. {doctor.name} · {doctor.specialty}</T>}</View>{tab==="visits"&&<Tap label="Làm mới lịch khám" onPress={refresh} style={[row,{gap:7,justifyContent:"center",paddingHorizontal:10,borderRadius:10,backgroundColor:"white",borderWidth:1,borderColor:C.border}]}><RefreshCw size={20} color={teal}/>{wide&&<T size={13} color={teal}>Làm mới</T>}</Tap>}</View>
 <Problem message={error}/>
 {tab==="account"?<View style={{flexDirection:wide?"row":"column",alignItems:wide?"flex-start":"stretch",gap:16}}>
   <View style={wide?{flex:1.5}:undefined}><DoctorProfile doctor={doctor}/></View>
   <View style={[panel,{padding:18,gap:16,borderRadius:20},wide&&{flex:1}]}>
     <ProfileFact icon={session.phone?Phone:Mail} label={session.phone?"Số điện thoại đăng nhập":"Email đăng nhập"} value={session.phone || session.email || ""}/>
     <View style={{height:1,backgroundColor:C.border}}/>
     <Button label="Đăng xuất tài khoản" variant="danger" icon={LogOut} onPress={logout} style={{alignSelf:"stretch",borderRadius:12}}/>
   </View>
 </View>:loading&&!loaded?<ActivityIndicator color={teal}/>:<DoctorCalendar visits={visits} open={setSelected}/>}
 </View></ScrollView><FloatingChat visits={visits} role="doctor"/></View>{!wide&&<View style={[row,{backgroundColor:"white",borderTopWidth:1,borderColor:C.border,padding:4,alignItems:"stretch"}]}>{tabs.map(navigation)}</View>}</View></View>
 {selected&&<VisitDialog visit={visits.find(v=>v.id===selected.id) ?? selected} onClose={()=>setSelected(null)} onSaved={update}/>}</SafeAreaView>
}
