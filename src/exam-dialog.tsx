import {useRef,useState} from "react";
import {View} from "react-native";
import {Check,ChevronRight,ClipboardList,Minus,Pill,Plus,Search,Trash2} from "lucide-react-native";
import catalog from "../shared/prescribing.json";
import {dayText,DoctorVisit,folded} from "./model";
import {Button,C,Chip,Dialog,Field,Problem,T,Tap,row} from "./ui";
import {useApi} from "./api";

type Medicine=typeof catalog.medicines[number];
type Draft={medicine:Medicine;quantity:string;dose:number|null;frequency:number|null;note:string};
const green="#14675E",pale="#E8F5EF",border="#D6E5DF";

export function ExamDialog({visit,onSaved,onClose}:{visit:DoctorVisit;onSaved:(list:DoctorVisit[])=>void;onClose:()=>void}){
  const api=useApi(),guard=useRef(false);
  const [summary,setSummary]=useState(""),[items,setItems]=useState<Draft[]>([]);
  const [adding,setAdding]=useState(false),[query,setQuery]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState(""),[discard,setDiscard]=useState(false);
  const [editing,setEditing]=useState<string|null>(null);
  const active=items.find(r=>r.medicine.id===editing);
  const overview=!adding && !active;
  function showOverview(){setAdding(false);setEditing(null)}
  function addMedicine(){setQuery("");setAdding(true);setEditing(null);setError("")}
  const options=catalog.medicines.filter(m=>!items.some(r=>r.medicine.id===m.id) && folded(m.name+" "+m.strength).includes(folded(query.trim())));
  function patch(id:string,changes:Partial<Omit<Draft,"medicine">>){
    setItems(list=>list.map(r=>r.medicine.id===id?{...r,...changes}:r));
  }
  function close(){if(!guard.current){if(summary||items.length)setDiscard(true);else onClose()}}
  async function save(){
    if(guard.current)return;
    if(!summary.trim()){showOverview();setError("Vui lòng nhập kết quả khám.");return}
    for(const r of items){
      if(!/^[1-9]\d{0,2}$/.test(r.quantity)||r.dose===null||r.frequency===null){setAdding(false);setEditing(r.medicine.id);setError("Kiểm tra số lượng và chọn cách dùng cho "+r.medicine.name+".");return}
    }
    guard.current=true;setBusy(true);setError("");
    try{
      const list=await api<DoctorVisit[]>("doctor/appointments/"+visit.id+"/exam-result","PUT",{summary:summary.trim(),
        items:items.map(r=>({id:r.medicine.id,quantity:Number(r.quantity),dose:r.dose,frequency:r.frequency,note:r.note.trim()}))});
      onSaved(list);
    }catch(e){setError((e as Error).message)}finally{guard.current=false;setBusy(false)}
  }
  if(discard)return <Dialog title="Đóng phiếu khám?" onClose={()=>setDiscard(false)}>
    <T>Kết quả và đơn thuốc đang nhập chưa được lưu.</T><Button label="Tiếp tục nhập" onPress={()=>setDiscard(false)}/>
    <Button label="Bỏ bản nháp" variant="outline" onPress={onClose}/>
  </Dialog>;
  return <Dialog key={adding?"catalog":editing??"overview"} title={adding?"Chọn thuốc":active?"Chỉnh thuốc":"Khám và kê đơn"} maxWidth={690} onClose={close} footer={<View style={{borderTopWidth:1,borderColor:border,paddingTop:10,gap:6}}><Problem message={error}/>
    <View style={[row,{gap:8,flexWrap:"wrap"}]}>
      {!overview && <Button label={"Xem đơn ("+items.length+")"} variant="soft" disabled={busy} onPress={showOverview}/>}
      {!adding && items.length<catalog.medicines.length && <Button label="Thêm thuốc" icon={Plus} variant="outline" disabled={busy} onPress={addMedicine}/>}
    </View>
    <Button label={busy?"Đang lưu…":"Xác nhận đã khám xong"} icon={Check} disabled={busy} onPress={save} style={{alignSelf:"stretch",backgroundColor:green,borderRadius:12}}/>
  </View>}>
    {overview && <>
    <View style={{backgroundColor:pale,borderRadius:14,padding:14,gap:3}}>
      <T bold={700} size={20}>{visit.patientName}</T><T size={14} color={green}>{visit.time} · {dayText(visit.date,true)}</T>
    </View>
    <View style={{gap:7}}><View style={[row,{gap:8}]}><ClipboardList size={19} color={green}/><T bold={700}>Kết quả khám</T></View>
      <Field accessibilityLabel="Kết quả khám" placeholder="Nhập nhận xét và kết luận của buổi khám…" multiline maxLength={2500} value={summary} editable={!busy} onChangeText={setSummary} style={{minHeight:80,borderRadius:12,borderColor:"#A9BFB7",textAlignVertical:"top"}}/>
    </View>
    <View style={[row,{justifyContent:"space-between",flexWrap:"wrap",gap:6}]}>
      <View style={[row,{gap:8}]}><Pill size={19} color={green}/><T bold={700}>Đơn thuốc</T><T size={13} color={C.muted}>{items.length?items.length+" thuốc":"(tùy chọn)"}</T></View>
    </View>
    {items.map(r=><Tap key={r.medicine.id} label={"Chỉnh "+r.medicine.name} disabled={busy} onPress={()=>setEditing(r.medicine.id)}
      style={[row,{padding:10,gap:8,borderBottomWidth:1,borderColor:border}]}>
      <View style={{flex:1,gap:3}}><T bold={700}>{r.medicine.name} · {r.medicine.strength}</T>
        <T size={14} color={C.muted}>{r.quantity || "?"} {r.medicine.unit} · {r.dose && r.frequency ? String(r.dose).replace(".",",")+" "+r.medicine.unit+"/lần · "+r.frequency+" lần/ngày" : "Chưa đủ cách dùng"}</T>
      </View><ChevronRight size={18} color={green}/>
    </Tap>)}
    </>}
    {adding && <View style={{backgroundColor:"#F6F9F8",padding:12,borderRadius:12,gap:8}}>
      <View style={[row,{gap:8}]}><Search color={green} size={16}/><T bold={700} size={14}>Danh mục thuốc</T></View>
      <Field accessibilityLabel="Tìm thuốc" placeholder="Tìm tên thuốc hoặc hàm lượng" value={query} onChangeText={setQuery}/>
      {options.map(m=><Tap key={m.id} label={"Chọn "+m.name+" "+m.strength} disabled={busy} onPress={()=>{
        setItems(old=>old.some(r=>r.medicine.id===m.id)?old:[...old,{medicine:m,quantity:"1",dose:null,frequency:null,note:""}]);setAdding(false);setEditing(m.id);setError("");
      }} style={[row,{backgroundColor:"white",paddingHorizontal:12,borderRadius:9,justifyContent:"space-between"}]}>
        <T size={15} bold={500}>{m.name} · {m.strength}</T><Plus size={16} color={green}/></Tap>)}
      {!options.length && <T size={14} color={C.muted}>Không tìm thấy thuốc phù hợp.</T>}
    </View>}
    {active && (()=>{
      const r=active;
      const {id,name,strength,unit}=r.medicine;
      return <View key={id} style={{padding:14,gap:10,borderRadius:14,borderWidth:1,borderColor:border}}>
        <View style={[row,{gap:8,justifyContent:"space-between"}]}><View style={{flex:1}}><T bold={700} size={18}>{name}</T><T size={14} color={green}>{strength}</T></View>
          <Tap label={"Bỏ "+name} disabled={busy} onPress={()=>{setItems(old=>old.filter(x=>x.medicine.id!==id));showOverview();setError("")}} style={{alignItems:"center"}}><Trash2 size={18} color={C.muted}/></Tap></View>
        <View style={[row,{gap:6,justifyContent:"space-between",flexWrap:"wrap"}]}><T size={14} bold={500}>Số lượng ({unit})</T>
          <View style={[row,{gap:2}]}><Tap label={"Giảm số lượng "+name} disabled={busy||Number(r.quantity)<=1} onPress={()=>patch(id,{quantity:String(Math.max(1,Number(r.quantity)-1))})} style={{alignItems:"center"}}><Minus size={18} color={green}/></Tap>
            <Field accessibilityLabel={"Số lượng "+name} keyboardType="number-pad" value={r.quantity} maxLength={3} editable={!busy} onChangeText={quantity=>patch(id,{quantity:quantity.replace(/\D/g,"")})} style={{width:60,textAlign:"center",paddingHorizontal:3}}/>
            <Tap label={"Tăng số lượng "+name} disabled={busy||Number(r.quantity)>=999} onPress={()=>patch(id,{quantity:String(Number(r.quantity)+1)})} style={{alignItems:"center"}}><Plus size={18} color={green}/></Tap></View>
        </View>
        <T size={14} bold={500}>Liều mỗi lần</T><View style={[row,{gap:6,flexWrap:"wrap"}]}>{catalog.doses.map(d=><Chip key={d} label={String(d).replace(".",",")+" "+unit} selected={r.dose===d} onPress={()=>{if(!busy)patch(id,{dose:d})}}/>)}</View>
        <T size={14} bold={500}>Số lần trong ngày</T><View style={[row,{gap:6,flexWrap:"wrap"}]}>{catalog.frequencies.map(n=><Chip key={n} label={n+" lần/ngày"} selected={r.frequency===n} onPress={()=>{if(!busy)patch(id,{frequency:n})}}/>)}</View>
        <Field label="Dặn dò thêm (tùy chọn)" editable={!busy} maxLength={200} value={r.note} onChangeText={note=>patch(id,{note})}/>
      </View>
    })()}
  </Dialog>
}

