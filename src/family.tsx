import { useState } from "react";
import { View } from "react-native";
import { Pencil, Plus } from "lucide-react-native";
import { Member, ident } from "./model";
import {
  Button,
  C,
  Chip,
  Dialog,
  Field,
  Person,
  Problem,
  T,
  Tap,
  panel,
  row,
} from "./ui";
export function Family({
  members,
  save,
}: {
  members: Member[];
  save: (m: Member[]) => Promise<void>;
}) {
  const [draft, setDraft] = useState<Member | null>(null),
    [err, setErr] = useState(""),
    [busy, setBusy] = useState(false);
  function edit(m: Member) {
    setErr("");
    setDraft({ ...m });
  }
  async function submit() {
    if (!draft || busy) return;
    const name = draft.name.trim(),
      year = Number(draft.year);
    if (
      name.length < 2 ||
      name.length > 80 ||
      !/^\d{4}$/.test(draft.year) ||
      year < 1900 ||
      year > new Date().getFullYear()
    ) {
      setErr("Nhập họ tên và năm sinh hợp lệ.");
      return;
    }
    setBusy(true);
    try {
      const result = { ...draft, name };
      await save(
        members.some((m) => m.id === draft.id)
          ? members.map((m) => (m.id === draft.id ? result : m))
          : [...members, result],
      );
      setDraft(null);
    } catch {
      setErr("Chưa lưu được thành viên. Vui lòng thử lại.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <View style={{ gap: 14 }}>
      <Button
        icon={Plus}
        label="Thêm thành viên"
        onPress={() =>
          edit({ id: ident(), name: "", relation: "Người thân", year: "" })
        }
      />
      {members.map((m, i) => (
        <View key={m.id} style={[panel, row, { padding: 18, gap: 13 }]}>
          <Person name={m.name} size={49} index={i} />
          <View style={{ flex: 1 }}>
            <T size={16} bold={700}>
              {m.name}
            </T>
            <T size={13} color={C.muted}>
              {m.relation}
              {m.year ? " · Sinh năm " + m.year : ""}
            </T>
          </View>
          <Tap
            label={"Sửa " + m.name}
            onPress={() => edit(m)}
            style={{ padding: 8 }}
          >
            <Pencil size={17} color={C.blue} />
          </Tap>
        </View>
      ))}
      {draft && (
        <Dialog
          title={
            members.some((m) => m.id === draft.id)
              ? "Sửa thông tin thành viên"
              : "Thêm thành viên"
          }
          onClose={() => {
            if (!busy) setDraft(null);
          }}
        >
          <Field
            label="Họ và tên"
            maxLength={80}
            value={draft.name}
            onChangeText={(name) => setDraft({ ...draft, name })}
          />
          <Field
            label="Năm sinh"
            placeholder="Ví dụ 1998"
            keyboardType="number-pad"
            maxLength={4}
            value={draft.year}
            onChangeText={(year) => setDraft({ ...draft, year })}
          />
          {draft.id !== "self" && (
            <>
              <T bold={500}>Quan hệ</T>
              <View style={[row, { flexWrap: "wrap", gap: 6 }]}>
                {["Bố", "Mẹ", "Vợ", "Chồng", "Con", "Người thân"].map((r) => (
                  <Chip
                    key={r}
                    label={r}
                    selected={r === draft.relation}
                    onPress={() => setDraft({ ...draft, relation: r })}
                  />
                ))}
              </View>
            </>
          )}
          <Problem message={err} />
          <Button disabled={busy} label="Lưu thành viên" onPress={submit} />
        </Dialog>
      )}
    </View>
  );
}
