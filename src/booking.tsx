import { useEffect, useState, useRef } from "react";
import { View, ScrollView, ActivityIndicator } from "react-native";
import {
  CalendarDays,
  Check,
  CheckCircle2,
  Clock3,
  Hospital,
  MapPin,
  UserRound,
} from "lucide-react-native";
import { useApi } from "./api";
import {
  Appointment,
  Doctor,
  Member,
  Slot,
  dayLong,
  dayText,
  getDoctor,
  ident,
  isUpcoming,
  keyOfDay,
} from "./model";
import {
  Avatar,
  Badge,
  Button,
  C,
  Chip,
  Dialog,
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
  const doctor = getDoctor(item.doctor);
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
        label={
          item.status === "completed" ? "Đã khám" :item.status === "cancelled"
            ? "Đã hủy"
            : isUpcoming(item)
              ? "Đã xác nhận"
              : "Đã qua"
        }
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
      <Problem message={error} />
      {item.status==="completed"&&<Button label="Xem kết quả trong sổ y bạ" onPress={openResult}/>}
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
    [slots, setSlots] = useState<Slot[]>([]),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(true),
    [busy, setBusy] = useState(false),
    [done, setDone] = useState<Pick<
      Appointment,
      "date" | "time" | "member"
    > | null>(null),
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
        request: request.current.id,
      });
      onChange(list);
      setDone({ date, time, member });
    } catch (e) {
      setError((e as Error).message);
      setRefresh((v) => v + 1);
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  return (
    <Dialog
      title={done ? "Đã đặt lịch khám" : "Đặt lịch khám"}
      onClose={() => {
        if (!busy) close();
      }}
    >
      {done ? (
        <View style={{ alignItems: "center", gap: 14, padding: 12 }}>
          <CheckCircle2 size={48} color={C.green} />
          <T size={18} bold={700}>
            Lịch hẹn đã được xác nhận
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
            </View>
          </View>
          <T bold={700}>Người khám</T>
          <View style={[row, { flexWrap: "wrap", gap: 7 }]}>
            {members.map((m) => (
              <Chip
                key={m.id}
                label={m.name}
                selected={member === m.id}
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
                  disabled={!s.available || busy}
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
            label={busy ? "Đang xác nhận…" : "Xác nhận đặt lịch"}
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
