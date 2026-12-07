import {useEffect,useState} from "react";
import {View,ActivityIndicator} from "react-native";
import {AssistantDatePicker} from "./assistant-date-picker";
import {useApi} from "./api";
import {WorkingHour,Slot,keyOfDay,dayText} from "./model";
import {Button,Chip,Field,Problem,T,row} from "./ui";
export function SlotPicker({initialDate,busy,onSave,doctor,excludeTime,existing}:{existing?:{time:string;reason:string}|null;excludeTime?:string;initialDate:string;busy:boolean;doctor:string;onSave:(date:string,time:string,reason:string)=>void|Promise<void|boolean>}) {
 const api = useApi();
 const [date,setDate] = useState(initialDate<keyOfDay()?keyOfDay():initialDate), [time,setTime] = useState("");
 const [reason,setReason]=useState(existing?.reason??"");
 const [slots,setSlots] = useState<string[] | null>(null), [error,setError] = useState("");
 const [retry,setRetry] = useState(0);
 useEffect(() => {
   let active = true;
   setSlots(null); setError(""); setTime("");
   const load=excludeTime!==undefined
     ? api<Slot[]>("slots?doctor="+encodeURIComponent(doctor)+"&date="+date).then(list=>list.filter(s=>s.available && !(date===initialDate && s.time===excludeTime)).map(s=>s.time))
     : api<{hours:WorkingHour[]}>("assistant/schedule?doctor="+encodeURIComponent(doctor)+"&date="+date).then(r=>r.hours.filter(h => h.state==="open" && !h.past).map(h=>h.time));
   load.then(list => { if (active) {setSlots(list);if(existing && date===initialDate && list.includes(existing.time))setTime(existing.time);} })
     .catch(e => { if (active) setError(e.message); });
   return () => { active = false; };
 }, [api,date,retry,doctor,excludeTime,initialDate,existing]);
 return <View style={{gap:10}}>
   <T bold={700}>Ngày khám</T>
   <AssistantDatePicker value={date} disabled={busy} onChange={day=>{if(day!==date){setSlots(null);setTime("");setDate(day)}}}/>
   <T bold={700}>Khung giờ</T>
   {error?<><Problem message={error}/><Button label="Tải lại giờ trống" variant="outline" onPress={()=>setRetry(n=>n+1)}/></>:slots===null?<ActivityIndicator/>:
     slots.length?<View style={[row,{flexWrap:"wrap",gap:6}]}>{slots.map(h=><Chip key={h} label={h} selected={time===h} onPress={()=>{if(!busy)setTime(h)}}/>)}</View>:<T>Ngày này không còn giờ trống.</T>}
   {excludeTime===undefined && <Field label="Lý do điều phối" editable={!busy} maxLength={500} value={reason} onChangeText={setReason}/>}
   {!!time&&<T bold={700} color="#145F58">{excludeTime===undefined?"Giờ đề xuất":"Giờ bạn chọn"} · {time} · {dayText(date,true)}</T>}
   <Button label={busy?"Đang gửi…":existing?"Gửi thay đổi":excludeTime===undefined?"Gửi đề nghị":"Gửi giờ mới cho trợ lý xác nhận"} style={{alignSelf:"stretch",backgroundColor:"#145F58"}} disabled={busy||!time||!!(existing && date===initialDate && time===existing.time && reason.trim()===existing.reason)} onPress={async()=>{if(await onSave(date,time,reason)===false)setRetry(n=>n+1)}}/>
 </View>
}

export type ProposalReply=(action:"accept"|"reject"|"alternative",choice?:{date:string;time:string})=>Promise<boolean>;
export function ProposalActions({doctor,date,time,busy,respond}:{doctor:string;date:string;time:string;busy:boolean;respond:ProposalReply}){
  const [choosing,setChoosing]=useState(false);
  if(choosing)return <View style={{gap:10}}>
    <SlotPicker doctor={doctor} initialDate={date} excludeTime={time} busy={busy} onSave={(date,time)=>respond("alternative",{date,time})}/>
    <Button variant="outline" label="Quay lại đề nghị" disabled={busy} onPress={()=>setChoosing(false)}/>
    <Button variant="soft" label="Từ chối đề nghị" disabled={busy} onPress={()=>respond("reject")}/>
  </View>;
  return <View style={{gap:8}}>
    <Button label="Đồng ý" disabled={busy} onPress={()=>respond("accept")}/>
    <Button label="Chọn giờ khác" variant="outline" disabled={busy} onPress={()=>setChoosing(true)}/>
  </View>;
}
