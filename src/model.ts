import catalog from "../shared/catalog.json";
import { getRandomValues } from "expo-crypto";

export const doctors = catalog;
export type Doctor = (typeof catalog)[number];
export type Page =
  "home" | "doctors" | "appointments" | "records" | "family" | "favorites";
export type Member = {
  id: string;
  name: string;
  relation: string;
  year: string;
};
export type Appointment = {
  id: string;
  doctor: string;
  date: string;
  time: string;
  member: string;
  status: "confirmed" | "cancelled" | "completed";
  patientName?:string;
};
export type DoctorVisit=Pick<Appointment,"id"|"doctor"|"date"|"time"|"status">&{patientName:string};
export type WorkingHour={time:string;state:"open"|"closed"|"booked";past:boolean};
export type VisitResult={summary:string;prescription:string};
export type Slot = { time: string; available: boolean };
export type RecordKind = "Đơn thuốc" | "Xét nghiệm" | "Bệnh án";
export type HealthRecord = {
  id: string;
  member: string;
  kind: RecordKind;
  patientName?:string;
  title: string;
  date: string;
  clinic: string;
  notes: string;
  image?: string;
};
export const defaultMembers: Member[] = [
  { id: "self", name: "Nguyễn Minh Anh", relation: "Bản thân", year: "1998" },
  { id: "mother", name: "Trần Thu Hà", relation: "Mẹ", year: "1972" },
];
export function keyOfDay(offset = 0) {
  return new Date(Date.now() + 7 * 3600000 + offset * 86400000)
    .toISOString()
    .slice(0, 10);
}
export function dayText(date: string, withYear = false) {
  const [y, m, d] = date.split("-");
  return d + "/" + m + (withYear ? "/" + y : "");
}
export function dayLong(date: string) {
  return new Date(date + "T12:00:00+07:00").toLocaleDateString("vi-VN", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "Asia/Ho_Chi_Minh",
  });
}
export function isUpcoming(a: Appointment) {
  return (
    a.status === "confirmed" &&
    Date.parse(a.date + "T" + a.time + ":00+07:00") > Date.now()
  );
}
export function ident(bytes = 12) {
  return Array.from(getRandomValues(new Uint8Array(bytes)), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
}
export function folded(value: string) {
  return value
    .toLocaleLowerCase("vi")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .trim();
}
export const shortName = (name: string) =>
  name.trim().split(/\s+/).slice(-2).join(" ");
export const initials = (name: string) =>
  shortName(name)
    .split(" ")
    .map((n) => n[0])
    .join("")
    .toUpperCase();
export const getDoctor = (id: string) => doctors.find((d) => d.id === id)!;
export const demoRecords = (): HealthRecord[] => [
  {
    id: "sample-visit",
    member: "self",
    kind: "Bệnh án",
    title: "Khám sức khỏe định kỳ",
    date: keyOfDay(-14),
    clinic: "Phòng khám Nội tổng quát",
    notes: "Hồ sơ minh họa cho lần khám sức khỏe định kỳ.",
  },
  {
    id: "sample-rx",
    member: "mother",
    kind: "Đơn thuốc",
    title: "Đơn thuốc tái khám",
    date: keyOfDay(-21),
    clinic: "Phòng khám gia đình",
    notes:
      "Đơn minh họa. Khi lưu đơn thực tế, chép tên thuốc, hàm lượng và cách dùng theo đơn bác sĩ.",
  },
];
