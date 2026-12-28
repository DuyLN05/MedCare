import {ProposalActions, type ProposalReply} from "./slot-picker";
import {useDirectory} from "./directory";
import { useEffect, useState, useRef } from "react";
import { View, useWindowDimensions, ActivityIndicator } from "react-native";
import {
  CalendarDays,
  Check,
  CheckCircle2,
  Clock3,
  ChevronLeft,
  ChevronRight,
  Hospital,
  MapPin,
  Star,
  UserRound,
} from "lucide-react-native";
import { ApiFailure,useAccount } from "./session";
import { useApi } from "./api";
import { AppointmentChat } from "./chat";
import {
  Appointment,
  Doctor,
  Member,
  Slot, money, paymentLabels,
  dayLong,
  dayText,

  ident,
  isUpcoming,
  appointmentLabel,
  queueText,
  keyOfDay,
} from "./model";
import {
  Avatar,
  Badge,
  Button,
  C,
  Dialog,
  Field,
  Problem,
  T,
  Tap,
  row,
} from "./ui";

function QueueTicket({ item }: { item: Appointment }) {
  const number = queueText(item);
  if (!number) return null;
  const waiting = item.status === "pending" || item.status === "awaiting_payment";
  const hint = waiting && isUpcoming(item)
    ? "Số cấp theo lượt đặt. Vui lòng chờ xác nhận lịch trước khi đến khám."
    : item.status === "confirmed" && item.date >= keyOfDay() && !item.affected && !item.payment?.cancelRequested
      ? "Đến theo giờ hẹn và đưa số này cho nhân viên tiếp nhận."
      : "Số thứ tự theo bác sĩ và ngày khám.";
  return (
    <View style={[row, { alignSelf:"stretch", flexWrap:"wrap", gap:12, padding:14,
      borderRadius:16, backgroundColor:"#EFF5FF", borderWidth:1, borderColor:"#D4E3FF" }]}>
      <View style={{ alignItems:"center", flexGrow:1 }}>
        <T size={13} bold={700} color={C.deep}>Số thứ tự</T>
        <T size={34} bold={700} color={C.deep} style={{letterSpacing:1}}>{number}</T>
      </View>
      <View style={{ flexBasis:140, flexGrow:3, flexShrink:1 }}>
        <T size={13} color={C.ink}>{hint}</T>
      </View>
    </View>
  );
}

function PaymentPanel({item,onChange}:{item:Appointment;onChange:(list:Appointment[])=>void}){
  const api=useApi(),p=item.payment;
  const [session,setSession]=useState<{ref:string;ticket:string}|null>(null);
  const [busy,setBusy]=useState(false),[error,setError]=useState("");
  const [now,setNow]=useState(Date.now),guard=useRef(false);
  const waiting=item.status==="awaiting_payment";
  useEffect(()=>{
    if(!waiting || !p?.expires)return;
    let live=true,refreshing=false;
    const tick=async()=>{
      const time=Date.now();setNow(time);
      if(time<p.expires || refreshing)return;
      refreshing=true;
      try{const list=await api<Appointment[]>("appointments");if(live)onChange(list)}
      catch(e){if(live)setError((e as Error).message)}
      finally{refreshing=false}
    };
    const timer=setInterval(tick,1000);return ()=>{live=false;clearInterval(timer)};
  },[api,waiting,p?.expires,onChange]);
  if(!p)return null;
  const seconds=Math.max(0,Math.ceil((p.expires-now)/1000));
  async function act(outcome?:"success"|"failure"|"cancel"){
    if(guard.current)return;
    guard.current=true;setBusy(true);setError("");
    try{
      if(!outcome)setSession(await api<{ref:string;ticket:string}>("payments/"+item.id+"/checkout","POST"));
      else if(session){
        const list=await api<Appointment[]>("payments/"+item.id+"/resolve","POST",{...session,outcome});
        setSession(null);onChange(list);
      }
    }catch(e){setError((e as Error).message)}
    finally{guard.current=false;setBusy(false)}
  }
  const state=session && waiting?"processing":p.state;
  return <View style={{gap:10}}>
    <View style={{backgroundColor:"#EAF5F1",borderRadius:16,padding:16,gap:5}}>
      <T size={14} color="#285D54" bold={700}>{p.simulated?"Tiền đặt cọc mô phỏng":"Giao dịch trước nâng cấp"}</T>
      <T size={28} bold={700} color="#124B43">{money(p.amount)}</T>
      <T size={14}>{paymentLabels[state]}</T>
      {p.deposit && item.status==="pending" && p.state==="due" && <T size={14}>Bạn có thể đặt cọc sau khi trợ lý xác nhận giờ khám.</T>}
      {waiting && <T size={14}>Trợ lý đã xác nhận giờ khám. Hệ thống sẽ chốt lịch khi bạn đặt cọc thành công.</T>}
      {p.deposit && item.status==="confirmed" && p.state==="paid" && <T size={14}>Hệ thống đã chốt lịch khám của bạn.</T>}
    </View>
    <T size={13}>Mã lịch hẹn · {item.id}</T>
    {p.simulated && <>
      <T size={14}>Đây là môi trường thanh toán mô phỏng phục vụ trình diễn đồ án. Không có giao dịch tiền thật được thực hiện.</T>
      <T size={13}>Tiền cọc được trừ vào chi phí khám bạn phải trả. Phần dư được hoàn lại.</T>
      {p.deposit && <T size={13}>Hủy lịch trước giờ khám được hoàn toàn bộ cọc. Yêu cầu hủy trong vòng {p.reviewHours} giờ trước giờ khám cần trợ lý duyệt.</T>}
    </>}
    {waiting && <Info icon={Clock3} text={"Thời gian còn lại · "+Math.floor(seconds/60)+":"+String(seconds%60).padStart(2,"0")}/>}
    {waiting && seconds>0 && (session?<View style={{gap:8}}>
      <Button label="Thanh toán thành công (Demo)" disabled={busy} onPress={()=>act("success")}/>
      <Button label="Giả lập thanh toán thất bại" variant="outline" disabled={busy} onPress={()=>act("failure")}/>
      <Button label="Hủy thanh toán" variant="soft" disabled={busy} onPress={()=>act("cancel")}/>
    </View>:<Button label={p.state==="failed"?"Thử thanh toán lại":"Mở thanh toán mô phỏng"} disabled={busy} onPress={()=>act()}/>)}
    {p.cancelRequested && <T bold={700}>Trợ lý đang xem xét yêu cầu hủy lịch.</T>}
    {p.bill && <View style={{gap:4}}><T bold={700}>Quyết toán sau khám</T>
      <T>Chi phí khám · {money(p.bill.total)}</T>{p.bill.covered>0 && <T>BHYT chi trả · {money(p.bill.covered)}</T>}
      <T>Đã trừ tiền cọc · {money(p.bill.applied)}</T><T>Còn phải trả · {money(p.bill.balance)}</T></View>}
    {p.refundAmount>0 && <T>{p.state==="refunded"?"Đã hoàn mô phỏng":"Chờ hoàn mô phỏng"} · {money(p.refundAmount)}</T>}
    <Problem message={error}/>
  </View>;
}
export function AppointmentDetails({
  item,
  openResult,
  members,
  close,
  onChange,
}: {
  item: Appointment;
  openResult:()=>void;
  members: Member[];
  close: () => void;
  onChange: (list: Appointment[]) => void;
}) {
  const api = useApi();
  const [confirm, setConfirm] = useState(false),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const {getDoctor,refresh} = useDirectory();
  const [stars,setStars] = useState(0), [comment,setComment] = useState("");
  const reviewing = useRef(false);
  async function submitReview() {
    if (reviewing.current || !stars) return;
    reviewing.current=true; setBusy(true); setError("");
    try {
      onChange(await api<Appointment[]>("appointments/"+item.id+"/review","PUT",{stars,comment}));
      void refresh().catch(()=>{});
    } catch(e) { setError((e as Error).message); }
    finally { reviewing.current=false; setBusy(false); }
  }
  const respond:ProposalReply=async(action,choice)=>{
    if(reviewing.current || !item.proposal)return false;
    reviewing.current=true;setBusy(true);setError("");
    try{onChange(await api<Appointment[]>("proposals/"+item.proposal.id+"/"+action,"PUT",choice));return true;}
    catch(e){setError((e as Error).message);return false}finally{reviewing.current=false;setBusy(false)}
  }
  const doctor = getDoctor(item.doctor);
  const [chat,setChat] = useState(false);
  async function cancel() {
    if (busy) return;
    setBusy(true);
    try {
      const list = await api<Appointment[]>(
        "appointments/" + item.id,
        "DELETE",
      );
      onChange(list);
      close();
    } catch (e) {
      setError((e as Error).message);
      if(e instanceof ApiFailure && e.status===409){
        setConfirm(false);
        try{onChange(await api<Appointment[]>("appointments"))}catch{/* Keep the cancellation error visible. */}
      }
    } finally {
      setBusy(false);
    }
  }
  if (chat && item.canChat) return <AppointmentChat key={item.id} id={item.id} role="patient" recipient={doctor.title+". "+doctor.name} close={()=>setChat(false)}/>;
  return (
    <Dialog
      title="Chi tiết lịch hẹn"
      onClose={() => {
        if (!busy) close();
      }}
    >
      <View style={[row, { gap: 12 }]}>
        <Avatar doctor={doctor} />
        <View style={{ flex: 1 }}>
          <T bold={700} size={17}>
            {doctor.title}. {doctor.name}
          </T>
          <T color={C.muted}>{doctor.specialty}</T>
        </View>
      </View>
      <Badge
        label={appointmentLabel(item)}
        dot
      />
      <QueueTicket item={item}/>
      <Info
        icon={CalendarDays}
        text={dayLong(item.date) + " · " + dayText(item.date, true)}
      />
      <Info icon={Clock3} text={item.time + " (giờ Việt Nam)"} />
      <Info icon={MapPin} text={doctor.clinic} />
      <Info
        icon={UserRound}
        text={
          members.find((m) => m.id === item.member)?.name ||
          item.patientName || "Thành viên gia đình"
        }
      />
      <PaymentPanel item={item} onChange={onChange}/>
      {item.affected && <T bold={700}>{item.status==="confirmed"?"Lịch bị ảnh hưởng, đang chờ đổi giờ":"Khung giờ bận, yêu cầu đang chờ xử lý"}</T>}
      {!!item.declineReason && <T>Lý do từ chối · {item.declineReason}</T>}
      {item.proposal && <View style={{gap:8}}><T bold={700}>Đề nghị đổi giờ</T><T>Lịch hiện tại · {item.time} · {dayText(item.date,true)}</T><T>Giờ đề xuất · {item.proposal.time} · {dayText(item.proposal.date,true)}</T><T>{item.proposal.reason}</T><ProposalActions key={item.proposal.id} doctor={item.doctor} date={item.proposal.date} time={item.proposal.time} busy={busy} respond={respond}/></View>}
      {!!item.note && <View style={{gap:4}}><T bold={700}>Ghi chú khi đặt lịch</T><T>{item.note}</T></View>}
      <Problem message={error} />
      {item.canChat ? <Button variant="outline" label="Nhắn tin với bác sĩ" onPress={()=>setChat(true)}/>
        : <T size={13} color={C.muted}>Đặt lịch với bác sĩ để mở cuộc trò chuyện.</T>}
      {item.status==="completed"&&<Button label="Xem kết quả trong sổ y bạ" onPress={openResult}/>}
      {item.status==="completed" && <View style={{gap:8}}>
        <T bold={700}>{item.stars ? "Đánh giá của bạn" : "Đánh giá bác sĩ"}</T>
        {item.stars ? <><T>{item.stars}/5 sao</T>{!!item.comment && <T>{item.comment}</T>}</> : <>
          <View style={[row,{flexWrap:"wrap"}]}>{[1,2,3,4,5].map(n=>
            <Tap key={n} label={n+" sao"} selected={n===stars} disabled={busy} onPress={()=>setStars(n)} style={{alignItems:"center"}}>
              <Star size={28} color={n<=stars?"#A65D09":C.muted} fill={n<=stars?"#FFD166":"transparent"}/>
            </Tap>)}</View>
          <Field label="Nhận xét (không bắt buộc)" multiline maxLength={1000} editable={!busy} value={comment} onChangeText={setComment}/>
          <Button label={busy?"Đang gửi…":"Gửi đánh giá"} disabled={!stars || busy} onPress={submitReview}/>
        </>}
      </View>}
      {item.status==="confirmed" && !item.payment?.deposit && !item.proposal && <T size={13} color={C.muted}>Phòng khám đã xác nhận lịch hẹn. Vui lòng liên hệ phòng khám nếu cần đổi giờ.</T>}
      {isUpcoming(item) && !item.payment?.cancelRequested && (item.status!=="confirmed" || item.payment?.deposit) &&
        (confirm ? (
          <View style={{ gap: 10 }}>
            <T bold={500}>Bạn muốn hủy lịch khám này?</T>
            <View style={[row, { gap: 8 }]}>
              <Button
                variant="danger"
                disabled={busy}
                label={busy ? "Đang hủy…" : "Xác nhận hủy"}
                onPress={cancel}
              />
              <Button
                variant="outline"
                label="Giữ lịch hẹn"
                onPress={() => setConfirm(false)}
              />
            </View>
          </View>
        ) : (
          <Button
            label="Hủy lịch hẹn"
            variant="danger"
            onPress={() => setConfirm(true)}
          />
        ))}
    </Dialog>
  );
}
export function Info({
  icon: Icon,
  text,
}: {
  icon: typeof Clock3;
  text: string;
}) {
  return (
    <View style={[row, { gap: 9 }]}>
      <Icon size={16} color={C.muted} strokeWidth={1.8} />
      <T style={{ flexShrink: 1 }} size={13} color={C.muted}>
        {text}
      </T>
    </View>
  );
}
export function Booking({
  doctor: d,
  patientName,
  close,
  onChange,
  viewAppointments,
}: {
  doctor: Doctor;
  patientName: string;
  close: () => void;
  onChange: (a: Appointment[]) => void;
  viewAppointments: () => void;
}) {
  const api = useApi();
  const {width}=useWindowDimensions();
  const wide=width>=900;
  const {session}=useAccount();
  const [week,setWeek]=useState(0);
  const [showNote,setShowNote]=useState(false);
  const weekStart=week*7;
  const [quote,setQuote]=useState<number|null>(null);
  const [quoteError,setQuoteError]=useState("");
  const [quoteAttempt,retryQuote]=useState(0);
  const [slotError,setSlotError]=useState("");
  useEffect(()=>{
    let active=true;
    setQuote(null);
    setQuoteError("");
    api<{amount:number;simulated?:boolean}>("payment-quote?doctor="+encodeURIComponent(d.id)).then(r=>{
      if (!Number.isSafeInteger(r?.amount) || r.amount<0) throw new Error("Máy chủ trả về phí khám không hợp lệ.");
      if(!r.simulated)throw new Error("Máy chủ chưa hỗ trợ đặt cọc mô phỏng.");
      if(active)setQuote(r.amount);
    }).catch((e:Error)=>{
      if(active)setQuoteError(e instanceof ApiFailure && e.status===404
        ? "Máy chủ MedCare đang kết nối chưa hỗ trợ tra cứu phí khám. Vui lòng liên hệ phòng khám."
        : "Chưa tải được phí khám. "+e.message);
    });
    return ()=>{active=false};
  },[api,d.id,quoteAttempt]);
  const [date, setDate] = useState(keyOfDay()),
    [time, setTime] = useState(""),
    [note, setNote] = useState(""),
    [slots, setSlots] = useState<Slot[]>([]),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(true),
    [busy, setBusy] = useState(false),
    [uncertain, setUncertain] = useState(false),
    [done, setDone] = useState<Appointment | null>(null),
    [refresh, setRefresh] = useState(0);
  const pending = useRef(false),
    request = useRef({ key: "", id: "" });
  useEffect(() => {
    let active = true;
    setSlots([]);
    setSlotError("");
    setLoading(true);
    setTime("");
    api<Slot[]>("slots?doctor=" + d.id + "&date=" + date)
      .then((s) => {
        if (active) setSlots(s);
      })
      .catch((e) => {
        if (active) setSlotError(e.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [date, d.id, refresh]);
  async function book() {
    if (pending.current || session.kind!=="account" || !time || quote===null) return;
    pending.current = true;
    setBusy(true);
    setError("");
    const key = [d.id, date, time].join("/");
    if (request.current.key !== key) request.current = { key, id: ident() };
    try {
      const list = await api<Appointment[]>("appointments", "POST", {
        expectedAmount:quote, doctor: d.id,
        date,
        time,
        member: "self",
        patientName,
        note:note.trim(),
        request: request.current.id,
      });
      onChange(list);
      const saved = list.find(a => a.request === request.current.id);
      if (!saved) { viewAppointments(); return; }
      setDone(saved);
    } catch (e) {
      setError((e as Error).message);
      setUncertain(!(e instanceof ApiFailure) || e.status >= 500);
      if (e instanceof ApiFailure && e.status === 409) {
        setRefresh(v=>v+1);
        retryQuote(v=>v+1);
      }
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  return (
    <Dialog
      title={done ? "Đã gửi yêu cầu đặt lịch" : "Đặt lịch khám"}
      maxWidth={done ? 530 : 920}
      footer={!done && <View style={{borderTopWidth:1,borderColor:C.border,paddingTop:12,gap:8,flexDirection:wide?"row":"column",alignItems:wide?"center":"stretch"}}>
        <View style={{flexGrow:1,flexShrink:1}}>
          <T size={14} bold={700}>{time ? time+" · "+dayText(date,true) : "Chọn khung giờ để tiếp tục"}</T>
          {time && <T size={13} color={C.muted}>{patientName}</T>}
        </View>
          <Button
            label={busy ? "Đang gửi…" : uncertain ? "Thử lại yêu cầu vừa gửi" : "Gửi yêu cầu đặt lịch"}
            icon={Check}
            disabled={session.kind!=="account" || !time || busy || loading || quote===null}
            onPress={book}
            style={{ alignSelf: "stretch" }}
          />
      </View>}
      onClose={() => {
        if (!busy) close();
      }}
    >
      {done ? (
        <View style={{ alignItems: "center", gap: 12, paddingVertical: 6 }}>
          <CheckCircle2 size={48} color={C.green}/>
          <T size={18} bold={700}>
            {appointmentLabel(done)}
          </T>
          <QueueTicket item={done}/>
          <T color={C.muted} style={{ textAlign: "center" }}>
            {patientName} khám với {d.title}
            . {d.name} lúc {done.time}, ngày {dayText(done.date, true)} tại{" "}
            {d.clinic}.
          </T>
          <T size={14}>Sau khi trợ lý xác nhận giờ khám, bạn có 15 phút để đặt cọc mô phỏng trong chi tiết lịch hẹn. Hệ thống tự động chốt lịch khi thanh toán thành công.</T>
          <Button label="Xem lịch hẹn của tôi" onPress={viewAppointments} />
        </View>
      ) : (
        <View style={{flexDirection:wide?"row":"column",gap:wide?24:16,alignItems:"stretch"}}>
          <View style={{width:wide?248:undefined,gap:10}}>
          <View
            style={[
              row,
              { flexDirection:wide?"column":"row", alignItems:wide?"flex-start":"center", gap:12, backgroundColor:"#EBF5F1", borderRadius:16, padding:16 },
            ]}
          >
            <Avatar doctor={d} size={60} />
            <View style={{ flex:wide?undefined:1, gap:4 }}>
              <T size={16} bold={700}>
                {d.title}. {d.name}
              </T>
              <T size={13} color={C.blue}>
                {d.specialty} · {d.years} năm kinh nghiệm
              </T>
              <Info icon={Hospital} text={d.clinic} />
              {!!d.bio && <T size={13} color={C.muted}>{d.bio}</T>}
            </View>
          </View>
          {session.kind==="device" && <T bold={700}>Đăng nhập tài khoản bệnh nhân để gửi yêu cầu đặt lịch.</T>}
          {quote===null && <View style={{gap:6}}>
            {quoteError ? <><Problem message={quoteError}/><Button variant="outline" label="Tải lại phí khám" onPress={()=>retryQuote(v=>v+1)}/></>
              : <T size={13} color={C.muted}>Đang tải phí khám…</T>}
          </View>}
          {quote!==null && <View style={{padding:12,gap:5,backgroundColor:C.bg,borderRadius:10}}>
            <T bold={700}>Tiền cọc mô phỏng · {money(quote)}</T>
            <T size={13}>Thanh toán trong 15 phút sau khi trợ lý duyệt. Cọc được trừ vào phần chi phí khám bạn phải trả.</T>
          </View>}
          <T bold={700}>Người khám</T>
          <T>{patientName}</T>
          </View>
          <View style={{flex:wide?1:undefined,minWidth:0,gap:12}}>
          <View style={[row,{justifyContent:"space-between",gap:8,flexWrap:"wrap"}]}>
            <T bold={700}>Chọn ngày khám</T>
            <View style={[row,{gap:6}]}>
              <Tap label="Tuần trước" disabled={week===0 || busy || uncertain} onPress={()=>setWeek(week-1)} style={{alignItems:"center",justifyContent:"center",backgroundColor:C.bg,borderRadius:10}}><ChevronLeft size={18} color={C.deep}/></Tap>
              <T size={13} color={C.muted}>{dayText(keyOfDay(weekStart))} – {dayText(keyOfDay(Math.min(29,weekStart+6)))}</T>
              <Tap label="Tuần sau" disabled={week===4 || busy || uncertain} onPress={()=>setWeek(week+1)} style={{alignItems:"center",justifyContent:"center",backgroundColor:C.bg,borderRadius:10}}><ChevronRight size={18} color={C.deep}/></Tap>
            </View>
          </View>
          <View style={[row,{flexWrap:"wrap",gap:5}]}>
            {Array.from({length:Math.min(7,30-weekStart)},(_,offset)=>{
              const i=weekStart+offset,day=keyOfDay(i),
                active = day === date;
              return (
                <Tap
                  onPress={() => {
                    setError("");
                    setDate(day);
                  }}
                  disabled={busy || uncertain}
                  selected={active}
                  key={day}
                  style={{
                    minWidth: 53, flexGrow:1,
                    padding: 6,
                    borderRadius: 10,
                    alignItems: "center",
                    backgroundColor: active ? C.blue : C.bg,
                  }}
                >
                  <T size={11} color={active ? "white" : C.muted}>
                    {i === 0
                      ? "Hôm nay"
                      : dayLong(day).split(",")[0].replace("Thứ ", "T. ")}
                  </T>
                  <T bold={700} size={15} color={active ? "white" : C.ink}>
                    {dayText(day)}
                  </T>
                </Tap>
              );
            })}
          </View>
          <View style={[row,{justifyContent:"space-between",flexWrap:"wrap",gap:6}]}><T bold={700}>Khung giờ khám</T>{!loading && !slotError && <T size={13} color={C.muted}>{slots.filter(s=>s.available).length} giờ trống</T>}</View>
          {loading ? (
            <ActivityIndicator color={C.blue} />
          ) : (
            <View style={{gap:12}}>
              {["Buổi sáng","Buổi chiều"].map((period,index)=>{
                const group=slots.filter(s=>index===0?s.time<"12:00":s.time>="12:00");
                return group.length>0 && <View key={period} style={{gap:6}}>
                <T size={13} color={C.muted}>{period}</T>
                <View style={[row,{flexWrap:"wrap",gap:6}]}>
              {group.map((s) => (
                <Tap
                  selected={time === s.time}
                  key={s.time}
                  disabled={!s.available || busy || uncertain}
                  onPress={() => setTime(s.time)}
                  style={{
                    paddingHorizontal: 14,
                    paddingVertical: 8,
                    borderRadius: 8,
                    borderWidth: 1,
                    borderColor: time === s.time ? C.blue : C.border,
                    backgroundColor: !s.available
                      ? "#EFF1F4"
                      : time === s.time
                        ? C.pale
                        : "white",
                  }}
                >
                  <T
                    size={13}
                    bold={500}
                    color={time === s.time ? C.blue : C.muted}
                    style={
                      !s.available
                        ? { textDecorationLine: "line-through" }
                        : undefined
                    }
                  >
                    {s.time}
                  </T>
                </Tap>
              ))}
                </View></View>;
              })}
            </View>
          )}
          {!loading && !slotError && slots.length===0 && <T color={C.muted} size={13}>Bác sĩ chưa mở lịch khám ngày này. Hãy chọn ngày khác.</T>}
          {!loading && slots.length > 0 && !slots.some((s) => s.available) && (
            <T color={C.muted} size={13}>
              Ngày này đã hết giờ trống. Hãy chọn ngày khác.
            </T>
          )}
          <Problem message={slotError}/>
          {!!slotError && <Button variant="soft" label="Tải lại khung giờ" onPress={()=>setRefresh(v=>v+1)}/>}
          <Problem message={error} />
          {uncertain && <Button label="Kiểm tra lịch hẹn của tôi" variant="outline" onPress={viewAppointments} disabled={busy}/>}
          {!showNote && <Button label="Thêm ghi chú cho bác sĩ" variant="soft" onPress={()=>setShowNote(true)}/>}
          {showNote && <Field label="Ghi chú (không bắt buộc)" placeholder="Nhập ghi chú cho bác sĩ…"
            multiline maxLength={1000} editable={!busy && !uncertain} value={note} onChangeText={setNote}
            style={{minHeight:80,textAlignVertical:"top"}}/>}
          </View>
        </View>
      )}
    </Dialog>
  );
}
