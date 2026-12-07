import {useEffect,useRef,useState} from "react";
import {View} from "react-native";
import {AssistantDatePicker} from "./assistant-date-picker";
import {useApi} from "./api";
import {dayText,keyOfDay,ident} from "./model";
import {Button,Field,Problem,T,panel,row} from "./ui";

type Period={id:number;date:string;startTime:string;endTime:string};
type PeriodList={periods:Period[];leadHours:number};
type Impact={pending:number;confirmed:number;urgent:boolean;version:string;nearest:{time:string;patientName:string}|null};

export function BusyPeriods({doctor,onChanged}:{doctor:string;onChanged:()=>void}){
  const query="?doctor="+encodeURIComponent(doctor);
  const api=useApi(),[date,setDate]=useState(keyOfDay()),[startTime,setStart]=useState("08:00"),[endTime,setEnd]=useState("08:30");
  const [impact,setImpact]=useState<Impact|null>(null),[data,setData]=useState<PeriodList|null>(null);
  const [error,setError]=useState(""),[notice,setNotice]=useState(""),[busy,setBusy]=useState(false),[retry,setRetry]=useState(0);
  const guard=useRef(false),request=useRef(""),version=useRef(0);
  useEffect(()=>{let live=true;const current=++version.current;
    api<PeriodList>("assistant/busy"+query).then(r=>{if(live && current===version.current)setData(r)}).catch(e=>{if(live)setError(e.message)});
    return ()=>{live=false}
  },[api,retry,query]);
  function reset(){setImpact(null);request.current="";setError("");setNotice("")}
  async function act(action:"preview"|"save"|"withdraw",id?:number){
    if(guard.current)return;
    guard.current=true;setBusy(true);setError("");setNotice("");
    try{
      const form={date,startTime,endTime};
      if(action==="preview"){
        const result=await api<Impact>("assistant/busy/preview"+query,"POST",form);
        setImpact(result);
        if(!request.current)request.current=ident();
      }else{
        const result=action==="withdraw"?await api<PeriodList>("assistant/busy/"+id+query,"DELETE"):
          await api<PeriodList>("assistant/busy"+query,"PUT",{...form,request:request.current,version:impact?.version,confirmUrgent:impact?.urgent});
        version.current++;setData(result);reset();onChanged();
        setNotice(action==="withdraw"?"Đã rút khoảng bận.":"Đã khóa khoảng bận.");
      }
    }catch(e){setError((e as Error).message)}
    finally{guard.current=false;setBusy(false)}
  }
  return <View style={[panel,{padding:16,gap:12}]}>
    <T bold={700} size={18}>Ghi nhận giờ bận</T>
    {data && <T size={14} color="#4D6664">Nên báo trước ít nhất {data.leadHours} giờ so với lịch đã xác nhận.</T>}
    <T bold={700}>Ngày bác sĩ báo bận · giờ Việt Nam</T>
    <AssistantDatePicker value={date} disabled={busy} onChange={d=>{if(d!==date){reset();setDate(d)}}}/>
    <Field label="Giờ bắt đầu (HH:MM)" maxLength={5} editable={!busy} value={startTime} onChangeText={v=>{reset();setStart(v)}}/>
    <Field label="Giờ kết thúc (HH:MM)" maxLength={5} editable={!busy} value={endTime} onChangeText={v=>{reset();setEnd(v)}}/>
    <Button variant="outline" label="Xem tác động" disabled={busy} onPress={()=>act("preview")}/>
    {impact && <View style={{gap:8,padding:14,borderRadius:12,backgroundColor:impact.urgent?"#FFF2E4":"#EAF5EF"}}>
      <T bold={700}>{impact.urgent?"Báo bận khẩn":"Báo bận thường"}</T>
      <T>{impact.pending} lịch chờ · {impact.confirmed} lịch đã xác nhận</T>
      {impact.nearest && <T>Gần nhất · {impact.nearest.time} · {impact.nearest.patientName}</T>}
      <T>Giờ này sẽ ngừng nhận lịch mới. Lịch đã hẹn giữ nguyên để trợ lý liên hệ đổi giờ.</T>
      <Button label={impact.urgent?"Ghi nhận giờ bận khẩn":"Ghi nhận giờ bận"} disabled={busy} onPress={()=>act("save")}/>
    </View>}
    <Problem message={error}/>{!!notice && <T>{notice}</T>}
    {!data && error && <Button label="Tải lại báo bận" onPress={()=>setRetry(n=>n+1)}/>}
    {!!data?.periods.length && <T bold={700}>Khoảng bận đã lưu</T>}
    {data?.periods.map(p=><View key={p.id} style={[row,{flexWrap:"wrap",gap:8,padding:10,borderRadius:10,backgroundColor:"#F3F7F5",justifyContent:"space-between"}]}>
      <T>{dayText(p.date,true)} · {p.startTime}–{p.endTime}</T>
      <Button variant="outline" label="Rút báo bận" disabled={busy} onPress={()=>act("withdraw",p.id)}/>
    </View>)}
  </View>
}
