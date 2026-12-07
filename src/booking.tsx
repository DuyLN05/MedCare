import {useDirectory} from "./directory";
import { useEffect, useState, useRef } from "react";
import { View, ScrollView, ActivityIndicator } from "react-native";
import {
  CalendarDays,
  Check,
  CheckCircle2,
  Clock3,
  Hospital,
  MapPin,
  Star,
  UserRound,
} from "lucide-react-native";
import { ApiFailure } from "./session";
import { useApi } from "./api";
import { AppointmentChat } from "./chat";
import {
  Appointment,
  Doctor,
  Member,
  Slot,
  dayLong,
  dayText,

  ident,
  isUpcoming,
  appointmentLabel,
  keyOfDay,
} from "./model";
import {
  Avatar,
  Badge,
  Button,
  C,
  Chip,
  Dialog,
  Field,
  Problem,
  T,
  Tap,
  row,
} from "./ui";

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
      {isUpcoming(item) &&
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
  members,
  close,
  onChange,
  viewAppointments,
}: {
  doctor: Doctor;
  members: Member[];
  close: () => void;
  onChange: (a: Appointment[]) => void;
  viewAppointments: () => void;
}) {
  const api = useApi();
  const [date, setDate] = useState(keyOfDay()),
    [member, setMember] = useState("self"),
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
    setLoading(true);
    setTime("");
    api<Slot[]>("slots?doctor=" + d.id + "&date=" + date)
      .then((s) => {
        if (active) setSlots(s);
      })
      .catch((e) => {
        if (active) setError(e.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [date, d.id, refresh]);
  async function book() {
    if (pending.current || !time) return;
    pending.current = true;
    setBusy(true);
    setError("");
    const key = [d.id, date, time, member].join("/");
    if (request.current.key !== key) request.current = { key, id: ident() };
    try {
      const list = await api<Appointment[]>("appointments", "POST", {
        doctor: d.id,
        date,
        time,
        member,
        patientName:members.find(m=>m.id===member)?.name,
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
      if (e instanceof ApiFailure && e.status === 409) setRefresh((v) => v + 1);
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  return (
    <Dialog
      title={done ? "Đã gửi yêu cầu đặt lịch" : "Đặt lịch khám"}
      onClose={() => {
        if (!busy) close();
      }}
    >
      {done ? (
        <View style={{ alignItems: "center", gap: 14, padding: 12 }}>
          <CheckCircle2 size={48} color={C.green} />
          <T size={18} bold={700}>
            {appointmentLabel(done)}
          </T>
          <T color={C.muted} style={{ textAlign: "center" }}>
            {members.find((m) => m.id === done.member)?.name} khám với {d.title}
            . {d.name} lúc {done.time}, ngày {dayText(done.date, true)} tại{" "}
            {d.clinic}.
          </T>
          <Button label="Xem lịch hẹn của tôi" onPress={viewAppointments} />
        </View>
      ) : (
        <>
          <View
            style={[
              row,
              { gap: 13, backgroundColor: C.bg, borderRadius: 13, padding: 13 },
            ]}
          >
            <Avatar doctor={d} size={60} />
            <View style={{ flex: 1, gap: 2 }}>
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
          <T bold={700}>Người khám</T>
          <View style={[row, { flexWrap: "wrap", gap: 7 }]}>
            {members.map((m) => (
              <Chip
                key={m.id}
                label={m.name}
                selected={member === m.id}
                disabled={busy || uncertain}
                onPress={() => setMember(m.id)}
              />
            ))}
          </View>
          <T bold={700}>Chọn ngày khám</T>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator
            contentContainerStyle={{ gap: 7, paddingBottom: 5 }}
          >
            {Array.from({ length: 30 }, (_, i) => {
              const day = keyOfDay(i),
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
                    minWidth: 67,
                    padding: 8,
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
          </ScrollView>
          <T bold={700}>Khung giờ khám</T>
          {loading ? (
            <ActivityIndicator color={C.blue} />
          ) : (
            <View style={[row, { flexWrap: "wrap", gap: 7 }]}>
              {slots.map((s) => (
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
            </View>
          )}
          {!loading && slots.length > 0 && !slots.some((s) => s.available) && (
            <T color={C.muted} size={13}>
              Ngày này đã hết giờ trống. Hãy chọn ngày khác.
            </T>
          )}
          <Problem message={error} />
          {uncertain && <Button label="Kiểm tra lịch hẹn của tôi" variant="outline" onPress={viewAppointments} disabled={busy}/>}
          <Field label="Ghi chú (không bắt buộc)" placeholder="Nhập ghi chú cho bác sĩ…"
            multiline maxLength={1000} editable={!busy && !uncertain} value={note} onChangeText={setNote}
            style={{minHeight:80,textAlignVertical:"top"}}/>
          {error && !slots.length && !loading && (
            <Button
              variant="soft"
              label="Tải lại khung giờ"
              onPress={() => {
                setError("");
                setRefresh((v) => v + 1);
              }}
            />
          )}
          <Button
            label={busy ? "Đang gửi…" : uncertain ? "Thử lại yêu cầu vừa gửi" : "Gửi yêu cầu đặt lịch"}
            icon={Check}
            disabled={!time || busy || loading}
            onPress={book}
            style={{ alignSelf: "stretch" }}
          />
        </>
      )}
    </Dialog>
  );
}
