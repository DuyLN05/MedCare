import catalog from "../shared/catalog.json";
import { getRandomValues } from "expo-crypto";

export const hospitalName = "Bệnh viện Bình Dương chi nhánh Cà Mau";
export const doctors = catalog.map(doctor => ({ ...doctor, clinic: hospitalName, bio:"", version:0, imageUrl:"" }));
export type Doctor = (typeof doctors)[number];
export type Page =
  "home" | "doctors" | "appointments" | "records" | "favorites";
export type Member = {
  id: string;
  name: string;
  relation: string;
  year: string;
};
export type Appointment = {
  // Older cached appointments may not have a ticket yet.
  queueNumber?: number | null;
  payment?:{
    simulated:boolean;deposit:boolean;ref:string;amount:number;state:string;expires:number;
    reviewHours?:number;insured:boolean;cancelRequested:boolean;refundAmount:number;
    attempts:{ref:string;state:string;outcome:string;amount:number;method:string;created:number;finished?:number;refundAmount:number}[];
    bill?:{total:number;covered:number;applied:number;balance:number;excess:number};
  }|null;
  affected?:boolean;
  urgent?:boolean;
  declineReason?:string;
  proposal?: {id:number;date:string;time:string;reason:string} | null;
  request?: string;
  canChat?: 0 | 1;
  threadId?: string;
  note?: string | null;
  stars?: number | null;
  comment?: string | null;
  id: string;
  doctor: string;
  date: string;
  time: string;
  member: string;
  status: "awaiting_payment" | "pending" | "confirmed" | "cancelled" | "completed" | "declined" | "in_progress" | "absent";
  patientName?:string;
};
export type DoctorVisit=Pick<Appointment,"id"|"doctor"|"date"|"time"|"queueNumber"|"status"|"canChat"|"threadId"|"stars"|"comment"|"note">&{patientName:string;doctorNote?:string|null};
export function queueText(visit: Pick<Appointment, "queueNumber">) {
  return visit.queueNumber ? String(visit.queueNumber).padStart(3, "0") : "";
}
export type WorkingHour={time:string;busy?:boolean;state:"open"|"closed"|"booked";past:boolean};
export type PrescriptionLine={id:string;name:string;strength:string;unit:string;quantity:number;dose:number;frequency:number;note:string};
export type VisitResult={summary:string;prescription:string;items?:PrescriptionLine[]};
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
  doctorId?: string;
  specialty?: string;
  notes: string;
  image?: string;
};
export type VaultData = { records: HealthRecord[]; importedVisits: string[] };
export function readVaultData(data: HealthRecord[] | VaultData): VaultData {
  if (!Array.isArray(data)) return data;
  return {
    records: data,
    importedVisits: [...new Set(data.filter(r => r.id.startsWith("visit-") || r.id.startsWith("rx-"))
      .map(r => r.id.slice(r.id.indexOf("-") + 1)))],
  };
}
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
export function isUpcoming(a: Pick<Appointment, "status" | "date" | "time">) {
  return (
    (a.status === "awaiting_payment" || a.status === "confirmed" || a.status === "pending") &&
    Date.parse(a.date + "T" + a.time + ":00+07:00") > Date.now()
  );
}
// A patient can still be waiting at the clinic after the scheduled time.
// Keep the ticket easy to reach without extending the cancellation window.
export function isScheduled(a: Pick<Appointment, "status" | "date" | "time">) {
  return isUpcoming(a) || (a.status === "confirmed" && a.date === keyOfDay());
}
export const paymentLabels:Record<string,string>={due:"Chưa thanh toán",processing:"Đang xử lý",paid:"Thanh toán thành công",failed:"Thanh toán thất bại",expired:"Hết hạn thanh toán",cancelled:"Đã hủy thanh toán",refund_pending:"Đang hoàn tiền",refunded:"Đã hoàn tiền"};
export const money=(amount:number)=>amount.toLocaleString("vi-VN")+" ₫";
export function appointmentLabel(a: Pick<Appointment, "status" | "date" | "time" | "proposal">) {
  if (a.proposal) return "Chờ phản hồi";
  if (a.status === "awaiting_payment") return "Chờ thanh toán";
  if (a.status === "completed") return "Đã hoàn thành";
  if (a.status === "in_progress") return "Đang khám";
  if (a.status === "absent") return "Không đến khám";
  if (a.status === "declined") return "Đã từ chối";
  if (a.status === "cancelled") return "Đã hủy";
  if (a.status === "pending") return isUpcoming(a) ? "Chờ trợ lý xác nhận" : "Quá giờ chưa xác nhận";
  return "Đã xác nhận";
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
    clinic: hospitalName,
    specialty: "Nội tổng quát",
    notes: "Hồ sơ minh họa cho lần khám sức khỏe định kỳ.",
  },
  {
    id: "sample-rx",
    member: "mother",
    kind: "Đơn thuốc",
    title: "Đơn thuốc tái khám",
    date: keyOfDay(-21),
    clinic: hospitalName,
    notes:
      "Đơn minh họa. Khi lưu đơn thực tế, chép tên thuốc, hàm lượng và cách dùng theo đơn bác sĩ.",
  },
];
