import {useDirectory} from "./directory";
import { useEffect, useRef, useState } from "react";
import { AppState, Image, Platform, ScrollView, View } from "react-native";
import * as Picker from "expo-image-picker";
import { removePickerCopy } from "./photo";
import {
  Camera,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  FileText,
  Fingerprint,
  FlaskConical,
  ImagePlus,
  LockKeyhole,
  Pencil,
  Pill,
  Plus,
  ShieldCheck,
  Trash2,
} from "lucide-react-native";
import {useApi} from "./api";
import { scoped, useAccount } from "./session";
import { authenticate, openVault, vaultExists } from "./local";
import {
  Appointment, VisitResult,dayText, Doctor, hospitalName,
  HealthRecord,
  ident,
  keyOfDay,
  Member,
  RecordKind,
} from "./model";
import {
  Button,
  C,
  Chip,
  Dialog,
  Empty,
  Field,
  IconBox,
  Problem,
  T,
  Tap,
  panel,
  row,
  specialties,
} from "./ui";
const kinds: RecordKind[] = ["Đơn thuốc", "Xét nghiệm", "Bệnh án"];
const canEditRecord = (record: HealthRecord) => record.kind === "Xét nghiệm";
const colors = {
  "Đơn thuốc": ["#8761BA", "#F2EAFB"],
  "Xét nghiệm": ["#238777", "#E5F5EC"],
  "Bệnh án": [C.blue, C.pale],
};
const icons = {
  "Đơn thuốc": Pill,
  "Xét nghiệm": FlaskConical,
  "Bệnh án": ClipboardList,
};
export type VaultAction = "all" | "rx" | "camera";
const providerLabel = (d: Doctor) => d.title + ". " + d.name + " · " + d.clinic;

function ProviderFields({record,onChange}:{record:HealthRecord;onChange:(clinic:string,specialty:string,doctorId?:string)=>void}) {
  const {doctors} = useDirectory();
  const [open,setOpen] = useState<"specialty" | "doctor" | null>(null);
  const doctor = doctors.find(d => d.id === record.doctorId || record.clinic.startsWith(d.title + ". " + d.name + " · "));
  const specialty = doctor?.specialty ?? record.specialty ?? "";
  function choose(name:string, selected?:Doctor) {
    onChange(selected ? providerLabel(selected) : hospitalName, name, selected?.id);
    setOpen(null);
  }
  function selector(field:"specialty"|"doctor",label:string,value:string,options:React.ReactNode,disabled=false) {
    const expanded = open === field;
    return <View style={{gap:6}}>
      <T bold={500}>{label}</T>
      <View style={[panel,{overflow:"hidden"}]}>
      <Tap label={label + ", " + value} disabled={disabled} onPress={()=>setOpen(expanded ? null : field)}
        style={[row,{paddingHorizontal:12,gap:8}]}>
        <T style={{flex:1}} color={disabled ? C.muted : C.deep}>{value}</T>
        <ChevronDown size={18} color={C.muted} style={{transform:[{rotate:expanded?"180deg":"0deg"}]}}/>
      </Tap>
      {expanded && <ScrollView nestedScrollEnabled persistentScrollbar keyboardShouldPersistTaps="handled"
        style={{maxHeight:154,borderTopWidth:1,borderColor:C.border}}
        contentContainerStyle={{padding:6,gap:4}}>
        {options}
      </ScrollView>}
      </View>
    </View>;
  }
  return <View style={{gap:10}}>
    <T bold={500}>{hospitalName}</T>
    {!!record.clinic && record.clinic !== hospitalName && record.clinic !== (doctor && providerLabel(doctor)) &&
      <T color={C.muted}>Thông tin đã lưu: {record.clinic}</T>}
    {selector("specialty","Chuyên khoa",specialty || "Chọn chuyên khoa",
      specialties.map(({name})=><Chip key={name} label={name} selected={name===specialty}
        onPress={()=>name===specialty ? setOpen(null) : choose(name)}/>))}
    {selector("doctor","Bác sĩ",doctor ? doctor.title+". "+doctor.name : specialty ? "Chọn bác sĩ" : "Chọn chuyên khoa trước",<>
      {doctors.filter(d=>d.specialty===specialty).map(d=><Chip key={d.id} label={d.title+". "+d.name}
        selected={doctor?.id===d.id} onPress={()=>choose(specialty,d)}/>)}
      {doctor && <Button variant="outline" label="Bỏ chọn bác sĩ" onPress={()=>choose(specialty)}/>}
    </>,!specialty)}
  </View>;
}
export function Vault({
  members,
  action,completed,focusId,
}: {
  members: Member[];
  action: VaultAction;
  completed: Appointment[];focusId:string|null;
}) {
  const {getDoctor} = useDirectory();
  const api=useApi();
  const [receiveError,setReceiveError]=useState("");
  const [storageAttempt, setStorageAttempt] = useState(0);
  const { session: account } = useAccount();
  const recordsKey = scoped(account, "records");
  const [session, setSession] = useState<Awaited<
      ReturnType<typeof openVault>
    > | null>(null),
    [exists, setExists] = useState<boolean | null>(null);
  const [records, setRecords] = useState<HealthRecord[]>([]),
    [kind, setKind] = useState<string>(
      action === "rx" ? "Đơn thuốc" : "Tất cả",
    ),
    [member, setMember] = useState("all");
  const [pin, setPin] = useState(""),
    [repeat, setRepeat] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState<HealthRecord | null>(null),
    [selected, setSelected] = useState<HealthRecord | null>(null),
    [deleting, setDeleting] = useState(false),
    [formError, setFormError] = useState("");
  const gen = useRef(0),
    pickerActive = useRef(false),
    operation = useRef(false),
    pendingAction = useRef(action);
  function lock() {
    setReceiveError("");
    gen.current++;
    lastAttempt.current = null;
    openedFocus.current = null;
    setSession(null);
    setDraft(null);
    setSelected(null);
    setRecords([]);
    setPin("");
    setRepeat("");
    setError("");
    setFormError("");
    setBusy(false);
    operation.current = false;
  }
  useEffect(() => {
    let active = true;
    vaultExists(recordsKey)
      .then((v) => {
        if (active) setExists(v);
      })
      .catch(() => {
        if (active) setError("Chưa thể truy cập bộ nhớ trên thiết bị.");
      });
    const sub = AppState.addEventListener("change", (s) => {
      if (s === "background" && !pickerActive.current) lock();
    });
    const hidden = () => {
      if (document.hidden && !pickerActive.current) lock();
    };
    if (Platform.OS === "web")
      document.addEventListener("visibilitychange", hidden);
    return () => {
      active = false;
      gen.current++;
      sub.remove();
      if (Platform.OS === "web")
        document.removeEventListener("visibilitychange", hidden);
    };
  }, [storageAttempt]);
  function newRecord(type: RecordKind) {
    setFormError("");
    setSelected(null);
    setDraft({
      id: ident(),
      member: member === "all" ? "self" : member,
      kind: type,
      title: "",
      date: keyOfDay(),
      clinic: hospitalName,
      notes: "",
    });
  }
  async function unlock() {
    if (operation.current) return;
    if (Platform.OS === "web" && !exists && pin !== repeat) {
      setError("Hai mã PIN chưa khớp.");
      return;
    }
    const id = gen.current;
    operation.current = true;
    setBusy(true);
    setError("");
    try {
      const s = await openVault(pin, recordsKey);
      if (gen.current !== id) return;
      setSession(s);
      setRecords(s.records);
      setPin("");
      setRepeat("");
      setExists(true);
      if (pendingAction.current === "camera") {
        newRecord("Xét nghiệm");
        pendingAction.current = "all";
      }
    } catch (e) {
      if (gen.current === id) setError((e as Error).message);
    } finally {
      if (gen.current === id) {
        setBusy(false);
        operation.current = false;
      }
    }
  }
  async function pick(camera: boolean) {
    if (pickerActive.current || !draft) return;
    const epoch = gen.current;
    pickerActive.current = true;
    setBusy(true);
    setFormError("");
    try {
      if (
        camera &&
        Platform.OS !== "web" &&
        !(await Picker.requestCameraPermissionsAsync()).granted
      )
        throw new Error(
          "Cần quyền camera để chụp kết quả xét nghiệm. Bạn có thể cấp quyền trong cài đặt hoặc chọn ảnh có sẵn.",
        );
      const options: Picker.ImagePickerOptions = {
        mediaTypes: ["images"],
        base64: true,
        quality: 0.68,
      };
      const result = camera
        ? await Picker.launchCameraAsync(options)
        : await Picker.launchImageLibraryAsync(options);
      if (!result.canceled) removePickerCopy(result.assets[0].uri);
      if (epoch !== gen.current) return;
      if (Platform.OS !== "web") {
        try {
          await authenticate();
        } catch {
          lock();
          return;
        }
      }
      if (result.canceled || gen.current !== epoch) return;
      const asset = result.assets[0],
        data = asset.base64;
      if (!data || data.length > 9 * 1024 * 1024)
        throw new Error(
          "Ảnh quá lớn hoặc chưa đọc được. Hãy chọn ảnh dưới 6 MB.",
        );
      const uri =
        "data:" +
        (Platform.OS === "web"
          ? asset.mimeType || "image/jpeg"
          : "image/jpeg") +
        ";base64," +
        data;
      setDraft((v) => (v ? { ...v, image: uri } : null));
    } catch (e) {
      if (epoch === gen.current) setFormError((e as Error).message);
    } finally {
      pickerActive.current = false;
      if (epoch === gen.current) setBusy(false);
    }
  }
  const [retry, setRetry] = useState(0);
  const lastAttempt = useRef<{session: typeof session; visits: Appointment[]} | null>(null);
  const openedFocus = useRef<string | null>(null);
  useEffect(() => {
    if (!session || busy || draft || selected || operation.current) return;
    const imported = new Set(session.importedVisits);
    const pending = completed.filter(visit => !imported.has(visit.id));
    if (!pending.length) return;
    if (lastAttempt.current?.session === session && lastAttempt.current.visits === completed) return;
    lastAttempt.current = {session, visits: completed};
    const epoch = gen.current;
    operation.current = true;
    setBusy(true);
    setReceiveError("");
    (async () => {
      const additions: HealthRecord[] = [];
      let failed = false;
      try {
        for (const visit of pending) {
          if (epoch !== gen.current) return;
          let result: VisitResult;
          try {
            result = await api<VisitResult>("appointments/" + visit.id + "/result");
          } catch {
            failed = true;
            continue;
          }
          const doctor = getDoctor(visit.doctor);
          const record: HealthRecord = {
            id: "visit-" + visit.id, member: visit.member, patientName: visit.patientName,
            kind: "Bệnh án", title: "Kết quả khám " + doctor.specialty.toLowerCase(),
            date: visit.date, clinic: providerLabel(doctor), doctorId: doctor.id,
            specialty: doctor.specialty, notes: result.summary,
          };
          additions.push(record);
          if (result.prescription) additions.push({
            ...record, id: "rx-" + visit.id, kind: "Đơn thuốc",
            title: "Đơn thuốc " + doctor.specialty.toLowerCase(), notes: result.prescription,
          });
          imported.add(visit.id);
        }
        if (epoch !== gen.current) return;
        if (additions.length) {
          const next = [...additions, ...records];
          await session.save(next, [...imported]);
          if (epoch !== gen.current) return;
          setRecords(next);
        }
        if (failed) setReceiveError("Chưa tải được một số kết quả khám. Kết nối mạng rồi nhấn Tải lại kết quả.");
      } catch (e) {
        if (epoch === gen.current) setReceiveError((e as Error).message);
      } finally {
        if (epoch === gen.current) { operation.current = false; setBusy(false); }
      }
    })();
  }, [api, busy, completed, draft, records, selected, session, retry]);
  useEffect(() => {
    if (!focusId || !session || busy || openedFocus.current === focusId) return;
    const record = records.find(r => r.id === "visit-" + focusId);
    if (record) {
      openedFocus.current = focusId;
      setDeleting(false);
      setSelected(record);
    }
  }, [focusId, session, busy, records]);
  async function persist(list: HealthRecord[]) {
    if (!session || operation.current) return;
    const epoch = gen.current;
    operation.current = true;
    setBusy(true);
    setFormError("");
    try {
      await session.save(list);
      if (epoch !== gen.current) return;
      setRecords(list);
      if (draft) {
        if (kind !== "Tất cả") setKind(draft.kind);
        if (member !== "all") setMember(draft.member);
      }
      setDraft(null);
      setSelected(null);
      setDeleting(false);
    } catch (e) {
      if (epoch === gen.current) setFormError((e as Error).message);
    } finally {
      if (epoch === gen.current) {
        operation.current = false;
        setBusy(false);
      }
    }
  }
  function save() {
    if (!draft) return;
    const original = records.find(r => r.id === draft.id);
    if (original && !canEditRecord(original)) {
      setFormError("Bệnh án và đơn thuốc đã lưu không thể chỉnh sửa.");
      return;
    }
    const dt = new Date(draft.date + "T12:00:00Z");
    if (
      !draft.title.trim() ||
      !/^\d{4}-\d{2}-\d{2}$/.test(draft.date) ||
      isNaN(dt.valueOf()) ||
      !dt.toISOString().startsWith(draft.date) ||
      draft.date > keyOfDay()
    ) {
      setFormError(
        "Nhập tên hồ sơ và ngày khám hợp lệ (YYYY-MM-DD), không sau hôm nay.",
      );
      return;
    }
    if (draft.kind === "Đơn thuốc" && !draft.notes.trim() && !draft.image) {
      setFormError("Nhập nội dung đơn thuốc hoặc đính kèm ảnh đơn.");
      return;
    }
    persist([
      { ...draft, title: draft.title.trim() },
      ...records.filter((r) => r.id !== draft.id),
    ]);
  }
  if (!session)
    return (
      <View
        style={[
          panel,
          {
            alignSelf: "center",
            width: "100%",
            maxWidth: 540,
            padding: 28,
            gap: 16,
            marginTop: 12,
          },
        ]}
      >
        <View style={{ alignItems: "center", gap: 12 }}>
          <IconBox
            icon={Platform.OS === "web" ? ShieldCheck : Fingerprint}
            size={60}
          />
          <T size={22} bold={700}>
            Mở khóa sổ y bạ
          </T>
          <T color={C.muted} style={{ textAlign: "center" }}>
            {Platform.OS === "web"
              ? exists
                ? "Nhập mã PIN để đọc hồ sơ được mã hóa trên trình duyệt này."
                : "Tạo mã PIN 6 số để mã hóa hồ sơ và ảnh trên trình duyệt này."
              : "Xác thực vân tay hoặc Face ID để truy cập hồ sơ được lưu trên điện thoại."}
          </T>
        </View>
        {Platform.OS === "web" && (
          <>
            <Field
              label={exists ? "Mã PIN" : "Mã PIN mới"}
              secureTextEntry
              keyboardType="number-pad"
              maxLength={6}
              value={pin}
              onChangeText={(v) => setPin(v.replace(/\D/g, ""))}
            />
            {exists === false && (
              <Field
                label="Nhập lại mã PIN"
                secureTextEntry
                keyboardType="number-pad"
                maxLength={6}
                value={repeat}
                onChangeText={(v) => setRepeat(v.replace(/\D/g, ""))}
              />
            )}
          </>
        )}
        <Problem message={error} />
        {exists === null && !!error && <Button label="Thử đọc lại bộ nhớ" variant="outline" onPress={() => {
          setError("");
          setStorageAttempt(n => n + 1);
        }}/>}
        <Button
          label={
            busy
              ? "Đang mở sổ…"
              : Platform.OS === "web" && exists === false
                ? "Tạo mã PIN và mở sổ"
                : "Mở khóa"
          }
          icon={Platform.OS === "web" ? LockKeyhole : Fingerprint}
          disabled={busy || exists === null}
          onPress={unlock}
          style={{ alignSelf: "stretch" }}
        />
      </View>
    );
  const filtered = records
    .filter(
      (r) =>
        (kind === "Tất cả" || r.kind === kind) &&
        (member === "all" || r.member === member),
    )
    .sort((a, b) => b.date.localeCompare(a.date));
  return (
    <View style={{ gap: 15 }}>
      <View
        style={[
          row,
          { justifyContent: "space-between", flexWrap: "wrap", gap: 8 },
        ]}
      >
        <Button
          label="Thêm hồ sơ"
          disabled={busy}
          icon={Plus}
          onPress={() => newRecord(kinds.find(k => k === kind) ?? "Bệnh án")}
        />
        <Button
          label="Khóa sổ"
          icon={LockKeyhole}
          variant="outline"
          onPress={lock}
        />
      </View>
      <Problem message={receiveError}/>
      {!!receiveError && <Button label="Tải lại kết quả" disabled={busy} variant="outline" onPress={() => {
        lastAttempt.current = null;
        setRetry(n => n + 1);
      }}/> }
      <View style={[panel, { padding: 16, gap: 12 }]}>
        <View style={[row, { gap: 7, flexWrap: "wrap" }]}>
          {["Tất cả", ...kinds].map((k) => (
            <Chip
              key={k}
              label={k}
              selected={kind === k}
              onPress={() => setKind(k)}
            />
          ))}
        </View>
        <View style={[row, { gap: 7, flexWrap: "wrap" }]}>
          <Chip
            label="Cả gia đình"
            selected={member === "all"}
            onPress={() => setMember("all")}
          />
          {members.map((m) => (
            <Chip
              key={m.id}
              label={m.name}
              selected={member === m.id}
              onPress={() => setMember(m.id)}
            />
          ))}
        </View>
      </View>
      {filtered.map((r) => (
        <Tap
          key={r.id}
          onPress={() => {
            setSelected(r);
            setDeleting(false);
            setFormError("");
          }}
          style={[panel, row, { padding: 17, gap: 12 }]}
        >
          <IconBox
            icon={icons[r.kind]}
            tint={colors[r.kind][0]}
            bg={colors[r.kind][1]}
          />
          <View style={{ flex: 1, gap: 2 }}>
            <T size={12} color={colors[r.kind][0]} bold={500}>
              {r.kind}
            </T>
            <T size={16} bold={700}>
              {r.title}
            </T>
            <T size={12} color={C.muted}>
              {members.find((m) => m.id === r.member)?.name || r.patientName || "Người thân"} ·{" "}
              {dayText(r.date, true)}
            </T>
          </View>
          <ChevronRight size={17} color={C.light} />
        </Tap>
      ))}
      {!filtered.length && (
        <Empty
          icon={FileText}
          title="Chưa có hồ sơ phù hợp"
          body="Thêm hồ sơ hoặc chọn lại bộ lọc."
        />
      )}
      {selected && (
        <Dialog
          title={selected.kind}
          onClose={() => {
            if (!busy) setSelected(null);
          }}
        >
          <T size={20} bold={700}>
            {selected.title}
          </T>
          <T color={C.muted}>
            {members.find((m) => m.id === selected.member)?.name || selected.patientName || "Người thân"} ·{" "}
            {dayText(selected.date, true)}
          </T>
          {!!selected.clinic && <T>{selected.clinic}</T>}
          {!!selected.specialty && <T>Chuyên khoa: {selected.specialty}</T>}
          {!!selected.notes && (
            <View
              style={{
                backgroundColor: C.bg,
                padding: 13,
                borderRadius: 10,
                gap: 4,
              }}
            >
              <T bold={700}>
                {selected.kind === "Đơn thuốc"
                  ? "Nội dung đơn thuốc"
                  : "Ghi chú"}
              </T>
              <T>{selected.notes}</T>
            </View>
          )}
          {selected.image && (
            <Image
              source={{ uri: selected.image }}
              resizeMode="contain"
              style={{ width: "100%", height: 290 }}
            />
          )}
          <Problem message={formError} />
          {deleting ? (
            <>
              <T>Bạn muốn xóa hồ sơ này cùng ảnh đính kèm?</T>
              <View style={[row, { gap: 8 }]}>
                <Button
                  variant="danger"
                  label="Xác nhận xóa"
                  disabled={busy}
                  onPress={() =>
                    persist(records.filter((r) => r.id !== selected.id))
                  }
                />
                <Button
                  variant="outline"
                  label="Giữ lại"
                  onPress={() => setDeleting(false)}
                />
              </View>
            </>
          ) : (
            <View style={[row, { gap: 8 }]}>
              {canEditRecord(selected) && <Button
                icon={Pencil}
                label="Chỉnh sửa"
                onPress={() => {
                  setDraft({ ...selected });
                  setSelected(null);
                  setFormError("");
                }}
              />}
              <Button
                variant="danger"
                icon={Trash2}
                label="Xóa"
                onPress={() => setDeleting(true)}
              />
            </View>
          )}
        </Dialog>
      )}
      {draft && (
        <Dialog
          title={
            records.some((r) => r.id === draft.id)
              ? "Chỉnh sửa hồ sơ"
              : "Thêm hồ sơ y tế"
          }
          onClose={() => {
            if (!busy) setDraft(null);
          }}
        >
          <T bold={500}>Loại hồ sơ</T>
          <View style={[row, { gap: 6, flexWrap: "wrap" }]}>
            {kinds.map((k) => (
              <Chip
                key={k}
                label={k}
                selected={draft.kind === k}
                onPress={() => setDraft({ ...draft, kind: k })}
              />
            ))}
          </View>
          <T bold={500}>Thành viên</T>
          <View style={[row, { gap: 6, flexWrap: "wrap" }]}>
            {members.map((m) => (
              <Chip
                key={m.id}
                label={m.name}
                selected={draft.member === m.id}
                onPress={() => setDraft({ ...draft, member: m.id })}
              />
            ))}
          </View>
          <Field
            label="Tên hồ sơ"
            value={draft.title}
            maxLength={100}
            onChangeText={(title) => setDraft({ ...draft, title })}
          />
          <Field
            label="Ngày khám (YYYY-MM-DD)"
            value={draft.date}
            maxLength={10}
            onChangeText={(date) => setDraft({ ...draft, date })}
          />
          <ProviderFields record={draft} onChange={(clinic,specialty,doctorId)=>setDraft({...draft,clinic,specialty,doctorId})}/>
          <Field
            label={
              draft.kind === "Đơn thuốc"
                ? "Tên thuốc và cách dùng theo đơn"
                : "Ghi chú"
            }
            multiline
            maxLength={10000}
            style={{ height: 82, textAlignVertical: "top" }}
            value={draft.notes}
            onChangeText={(notes) => setDraft({ ...draft, notes })}
          />
          <View style={[row, { gap: 8, flexWrap: "wrap" }]}>
            {Platform.OS !== "web" && (
              <Button
                variant="soft"
                icon={Camera}
                disabled={busy}
                label="Chụp ảnh"
                onPress={() => pick(true)}
              />
            )}
            <Button
              variant="soft"
              icon={ImagePlus}
              disabled={busy}
              label="Chọn ảnh"
              onPress={() => pick(false)}
            />
          </View>
          {draft.image && (
            <>
              <Image
                source={{ uri: draft.image }}
                resizeMode="contain"
                style={{ height: 150, width: "100%" }}
              />
              <Button
                label="Bỏ ảnh"
                variant="outline"
                onPress={() => setDraft({ ...draft, image: undefined })}
              />
            </>
          )}
          <Problem message={formError} />
          <Button
            label={busy ? "Đang xử lý…" : "Lưu hồ sơ"}
            disabled={busy}
            onPress={save}
          />
        </Dialog>
      )}
    </View>
  );
}
