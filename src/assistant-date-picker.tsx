import {useState} from "react";
import {View} from "react-native";
import {ChevronLeft,ChevronRight} from "lucide-react-native";
import {dayText,keyOfDay} from "./model";
import {C,T,Tap,row} from "./ui";

export function AssistantDatePicker({value,disabled,onChange}:{value:string;disabled:boolean;onChange:(date:string)=>void}){
  const dates=Array.from({length:31},(_,i)=>keyOfDay(i));
  const [page,setPage]=useState(()=>Math.floor(Math.max(0,dates.indexOf(value))/7));
  const days=dates.slice(page*7,page*7+7);
  return <View style={{padding:10,borderRadius:12,backgroundColor:"#F1F6F4",gap:6}}>
    <View style={[row,{justifyContent:"space-between"}]}>
      <Tap label="Xem tuần trước" disabled={disabled||page===0} onPress={()=>setPage(page-1)}><ChevronLeft size={20} color={page===0?C.border:C.ink}/></Tap>
      <T size={14} bold={700}>{dayText(days[0])} – {dayText(days[days.length-1],true)}</T>
      <Tap label="Xem tuần sau" disabled={disabled||page===4} onPress={()=>setPage(page+1)}><ChevronRight size={20} color={page===4?C.border:C.ink}/></Tap>
    </View>
    <View style={[row,{flexWrap:"wrap",gap:4}]}>{days.map(date=>{
      const selected=value===date;
      return <Tap key={date} label={dayText(date,true)} selected={selected} disabled={disabled} onPress={()=>onChange(date)} style={{flexGrow:1,flexBasis:42,alignItems:"center",paddingVertical:5,borderRadius:9,backgroundColor:selected?"#145F58":"white"}}>
        <T size={12} color={selected?"white":C.muted}>{["CN","T2","T3","T4","T5","T6","T7"][new Date(date).getUTCDay()]}</T>
        <T size={17} bold={700} color={selected?"white":C.ink}>{Number(date.slice(-2))}</T>
      </Tap>
    })}</View>
  </View>
}
