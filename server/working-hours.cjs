// Giờ Việt Nam. Mỗi giờ bắt đầu là một lượt khám độc lập trong lịch làm việc mẫu.
const policy = Object.freeze({
  slotMinutes: 30,
  absenceGraceMinutes: 0,
  capacity: 1,
  times: Object.freeze(["08:00","08:30","09:00","09:30","10:00","10:30",
    "13:30","14:00","14:30","15:00","15:30","16:00"]),
});
module.exports = policy;
