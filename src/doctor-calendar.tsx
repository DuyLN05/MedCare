import {useEffect,useMemo,useState} from "react";
import {Pressable,View,useWindowDimensions} from "react-native";
import {CalendarDays,ChevronDown,ChevronLeft,ChevronRight,Clock3,List,Rows3} from "lucide-react-native";
import {appointmentLabel,dayText,DoctorVisit,isUpcoming,keyOfDay,queueText} from "./model";
import {useReading} from "./reading";
import {C,Chip,Dialog,T,Tap,panel,row} from "./ui";

const accent="#14665F", tint="#E4F3EE", outline="#DCE8E4";
const weekdays=["T2","T3","T4","T5","T6","T7","CN"];
const colors={
  awaiting_payment:["#F2F4F8","#4D6172"],pending:["#FFF5DF","#855909"],confirmed:["#EDF3FF","#305BB3"],
  in_progress:["#EDE9FF","#5948A3"],
  completed:["#EAF1F2","#45636B"],absent:["#FFF0EB","#974F39"],
  cancelled:["#F1F2F4","#596572"],declined:["#F1F2F4","#596572"],
};
function parseDay(key:string){return new Date(key+"T12:00:00Z")}
function shift(key:string,days:number){const d=parseDay(key);d.setUTCDate(d.getUTCDate()+days);return d.toISOString().slice(0,10)}
function monday(key:string){return shift(key,-((parseDay(key).getUTCDay()+6)%7))}
function monthName(key:string){const d=parseDay(key);return "Tháng "+(d.getUTCMonth()+1)+", "+d.getUTCFullYear()}
function moveMonth(key:string,n:number){const d=parseDay(key.slice(0,7)+"-01");d.setUTCMonth(d.getUTCMonth()+n);return d.toISOString().slice(0,10)}
const dateTitle=(key:string)=>new Intl.DateTimeFormat("vi-VN",{weekday:"long",day:"numeric",month:"long",timeZone:"UTC"}).format(parseDay(key));
function Arrow({label,next=false,onPress}:{label:string;next?:boolean;onPress:()=>void}){
  const Icon=next?ChevronRight:ChevronLeft;
  return <Tap label={label} onPress={onPress} style={{alignItems:"center",borderRadius:12}}><Icon size={18} color={C.muted}/></Tap>
}
function Month({day,dates,select}:{day:string;dates:Set<string>;select:(key:string)=>void}){
  const [month,setMonth]=useState(day.slice(0,7)+"-01");
  useEffect(()=>setMonth(day.slice(0,7)+"-01"),[day]);
  const first=monday(month),today=keyOfDay();
  return <View style={{gap:6}}>
    <View style={[row,{justifyContent:"space-between"}]}><T bold={700} size={16}>{monthName(month)}</T><View style={row}>
      <Arrow label="Tháng trước" onPress={()=>setMonth(moveMonth(month,-1))}/><Arrow label="Tháng sau" next onPress={()=>setMonth(moveMonth(month,1))}/>
    </View></View>
    <View style={row}>{weekdays.map(w=><View key={w} style={{flex:1,alignItems:"center"}}><T size={12} bold={500} color={C.muted}>{w}</T></View>)}</View>
    {Array.from({length:6},(_,week)=><View key={week} style={row}>{weekdays.map((_,i)=>{
      const key=shift(first,week*7+i),active=key===day;
      return <Pressable key={key} accessibilityRole="button" accessibilityLabel={"Chọn ngày "+dayText(key,true)} accessibilityState={{selected:active}}
        onPress={()=>select(key)} style={({pressed})=>({flex:1,alignItems:"center",justifyContent:"center",minHeight:36,borderRadius:11,
          backgroundColor:active?accent:pressed||key===today?tint:"transparent"})}>
        <T size={14} bold={active||key===today?700:400} color={active?"white":key.slice(0,7)===month.slice(0,7)?C.ink:C.light}>{Number(key.slice(-2))}</T>
        {dates.has(key)&&<View style={{position:"absolute",bottom:2,width:4,height:4,borderRadius:2,backgroundColor:active?"white":accent}}/>}
      </Pressable>
    })}</View>)}
  </View>
}
function VisitCard({v,open,compact}:{v:DoctorVisit;open:(v:DoctorVisit)=>void;compact:boolean}){
  const [bg,ink]=colors[v.status];
  const number=queueText(v);
  return <Tap label={v.time+" · "+v.patientName+" · "+dayText(v.date,true)+(number?" · Số thứ tự "+number:"")} onPress={()=>open(v)}
    style={{backgroundColor:bg,borderLeftWidth:4,borderColor:ink,borderRadius:9,paddingVertical:6,paddingHorizontal:12,gap:2,
      flexDirection:compact?"column":"row",alignItems:compact?"flex-start":"center",justifyContent:"space-between"}}>
    <View style={[row,{gap:8,flexWrap:"wrap",flexShrink:1}]}>
      <T size={13} bold={700} color={ink}>{v.time}</T>
      {!!number && <T size={13} bold={700} color={ink}>STT {number}</T>}
      <T bold={700} size={15} style={{flexShrink:1}}>{v.patientName}</T>
    </View>
    <T size={13} color={ink} bold={500}>{appointmentLabel(v)}</T>
  </Tap>
}
const filters=["Tất cả","Chờ xác nhận","Sắp tới","Đã khám"] as const;
export function DoctorCalendar({visits:allVisits,open}:{visits:DoctorVisit[];open:(v:DoctorVisit)=>void}){
  const visits=useMemo(()=>allVisits.filter(v=>v.status!=="cancelled"),[allVisits]);
  const {width}=useWindowDimensions(),{large}=useReading(),desktop=width>=(large?1100:900),compact=width<560||large;
  const [day,setDay]=useState(keyOfDay()),[picker,setPicker]=useState(false),[mode,setMode]=useState<"day"|"list">("day");
  const [filter,setFilter]=useState<typeof filters[number]>("Tất cả");
  const [now,setNow]=useState(Date.now);
  useEffect(()=>{const timer=setInterval(()=>setNow(Date.now()),60000);return()=>clearInterval(timer)},[]);
  const today=keyOfDay(),dates=useMemo(()=>new Set(visits.map(v=>v.date)),[visits]);
  const daily=visits.filter(v=>v.date===day),week=monday(day);
  const visible=visits.filter(v=>filter==="Tất cả" || (filter==="Đã khám"?v.status==="completed":filter==="Sắp tới"?isUpcoming(v):v.status==="pending"&&isUpcoming(v)));
  function select(key:string){setDay(key);setMode("day");setPicker(false)}
  const minutes=new Date(now+7*3600000).getUTCHours()*60+new Date(now+7*3600000).getUTCMinutes();
  const slots=new Map<string,DoctorVisit[]>();
  for(const visit of daily){const group=slots.get(visit.time)??[];group.push(visit);slots.set(visit.time,group)}
  const times=Array.from(new Set([...Array.from({length:18},(_,i)=>String(8+Math.floor(i/2)).padStart(2,"0")+":"+(i%2?"30":"00")),...slots.keys()])).sort();
  return <View style={{flexDirection:desktop?"row":"column",gap:18,alignItems:"stretch"}}>
    {desktop && <View style={{width:large?316:272,gap:14}}>
      <View style={[panel,{padding:14}]}><Month day={day} dates={dates} select={select}/></View>
      <View style={[panel,{padding:18,gap:12}]}><T bold={700}>Trạng thái lịch khám</T>
        {(["pending","confirmed","in_progress","completed"] as const).map((s,i)=><View key={s} style={[row,{gap:10}]}><View style={{width:9,height:9,borderRadius:3,backgroundColor:colors[s][1]}}/><T size={14} color={C.muted}>{["Chờ xác nhận","Đã xác nhận","Đang khám","Đã khám"][i]}</T></View>)}
      </View>
    </View>}
    <View style={[panel,{flex:desktop?1:undefined,minWidth:0,borderColor:outline,overflow:"hidden"}]}>
      <View style={{padding:compact?12:18,gap:12,backgroundColor:"#FAFDFC",borderBottomWidth:1,borderColor:outline}}>
        <View style={[row,{justifyContent:"space-between",gap:8,flexWrap:"wrap"}]}>
          <View style={[row,{backgroundColor:"#EBF1EF",borderRadius:12,padding:3}]}>
            {(["day","list"] as const).map(m=>{const active=mode===m,Icon=m==="day"?Rows3:List;
              return <Tap key={m} selected={active} onPress={()=>setMode(m)} style={[row,{gap:6,paddingHorizontal:10,borderRadius:9,backgroundColor:active?"white":"transparent"}]}>
                <Icon size={16} color={active?accent:C.light}/><T size={14} bold={active?700:500} color={active?accent:C.muted}>{m==="day"?"Ngày":"Danh sách"}</T></Tap>})}
          </View>
          <Tap label="Hôm nay" onPress={()=>select(today)} style={[row,{gap:6,paddingHorizontal:10,borderWidth:1,borderColor:outline,borderRadius:10,backgroundColor:"white"}]}><CalendarDays size={16} color={accent}/><T size={14} bold={700} color={accent}>Hôm nay</T></Tap>
        </View>
        {mode==="day" && <>
          <View style={[row,{justifyContent:"space-between",flexWrap:"wrap"}]}>
            <Tap label="Chọn ngày từ lịch tháng" onPress={()=>setPicker(true)} style={[row,{gap:6,flexShrink:1}]}><T heading bold={700} size={compact?18:22}>{monthName(day)}</T><ChevronDown size={16} color={C.light}/></Tap>
            <View style={row}><Arrow label="Ngày trước" onPress={()=>select(shift(day,-1))}/><Arrow label="Ngày sau" next onPress={()=>select(shift(day,1))}/></View>
          </View>
          <View style={[row,{gap:3}]}>{weekdays.map((w,i)=>{const key=shift(week,i),active=day===key;return <Pressable key={key}
            accessibilityRole="button" accessibilityState={{selected:active}} accessibilityLabel={dateTitle(key)} onPress={()=>select(key)}
            style={{flex:1,alignItems:"center",paddingVertical:6,gap:1,borderRadius:12,backgroundColor:active?accent:key===today?tint:"transparent"}}>
            <T size={12} bold={500} color={active?"#E6F8F1":C.muted}>{w}</T><T size={19} bold={700} color={active?"white":C.ink}>{Number(key.slice(-2))}</T>
            <View style={{width:4,height:4,borderRadius:2,backgroundColor:dates.has(key)?active?"white":accent:"transparent"}}/>
          </Pressable>})}</View>
        </>}
      </View>
      {mode==="list"?<View style={{padding:16,gap:10}}>
        <View style={[row,{gap:6,flexWrap:"wrap"}]}>{filters.map(f=><Chip key={f} label={f} selected={filter===f} onPress={()=>setFilter(f)}/>)}</View>
        {!visible.length&&<T color={C.muted}>Chưa có lịch khám trong mục này.</T>}
        {visible.map((v,i)=><View key={v.id} style={{gap:6}}>{visible[i-1]?.date!==v.date&&<T size={14} bold={700}>{dateTitle(v.date)} · {v.date.slice(0,4)}</T>}<VisitCard v={v} compact={compact} open={open}/></View>)}
      </View>:<>
        <View style={[row,{padding:14,gap:8,justifyContent:"space-between",flexWrap:"wrap",borderBottomWidth:1,borderColor:outline}]}>
          <View style={{gap:2}}><T bold={700}>{dateTitle(day)}</T><T size={13} color={C.muted}>{daily.length?daily.length+" lịch hẹn":"Chưa có lịch hẹn"}</T></View>
          <View style={[row,{gap:5}]}><Clock3 size={14} color={C.light}/><T size={12} color={C.muted}>GMT+7</T></View>
        </View>
        {times.map(time=>{const entries=slots.get(time)??[],half=time.endsWith(":30"),minute=Number(time.slice(0,2))*60+Number(time.slice(3));
          const showNow=day===today && minutes>=minute && minutes<minute+30;
          return <View key={time} style={{flexDirection:"row",minHeight:large?74:56}}>
            <View style={{width:large?74:60,paddingTop:5,alignItems:"center",backgroundColor:"#FAFCFB",borderRightWidth:1,borderColor:outline}}><T size={12} bold={half?400:700} color={C.muted}>{time}</T></View>
            <View style={{flex:1,minWidth:0,padding:4,gap:3,borderTopWidth:1,borderColor:half?"#F1F4F3":outline}}>
              {entries.map(v=><VisitCard key={v.id} v={v} compact={compact} open={open}/>)}
              {showNow && <View pointerEvents="none" style={{position:"absolute",top:((minutes-minute)/30*100)+"%" as `${number}%`,left:0,right:0,height:1,backgroundColor:"#B84C39",flexDirection:"row",alignItems:"center"}}><View style={{width:7,height:7,borderRadius:4,backgroundColor:"#B84C39"}}/></View>}
            </View>
          </View>
        })}
      </>}
    </View>
    {picker&&<Dialog title="Chọn ngày khám" onClose={()=>setPicker(false)}><Month day={day} dates={dates} select={select}/></Dialog>}
  </View>
}
