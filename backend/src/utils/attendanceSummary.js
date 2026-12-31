// Missing attendance is a live summary state; it never blocks a later check-in.
export function summarizeAttendance({employees, records, leaves = [], from, to, asOf, includeLeaveInAbsent = false}) {
  const counts = {present: 0, late: 0, half_day: 0, absent: 0, on_leave: 0};
  const end = to < asOf ? to : asOf;
  const byEmployee = new Map();
  for (const row of records) {
    const id = String(row.employee);
    if (!byEmployee.has(id)) byEmployee.set(id, new Map());
    byEmployee.get(id).set(row.date, row.status);
  }
  for (const person of employees) {
    const id = String(person._id), saved = byEmployee.get(id) || new Map();
    const created = person.createdAt ? new Date(new Date(person.createdAt).getTime() + 19800000).toISOString().slice(0, 10) : from;
    const earliest = [...saved.keys()].sort()[0];
    const joined = person.joiningDate || (earliest && earliest < created ? earliest : created);
    const start = joined > from ? joined : from;
    const approved = leaves.filter(leave => String(leave.employee) === id);
    for (let day = start; day <= end; day = new Date(Date.parse(day + 'T00:00:00Z') + 86400000).toISOString().slice(0, 10)) {
      const status = saved.get(day);
      if (status && Object.hasOwn(counts, status)) counts[status]++;
      else if (approved.some(leave => leave.startDate <= day && leave.endDate >= day)) counts.on_leave++;
      else counts.absent++;
    }
  }
  const presentTotal = counts.present + counts.late + counts.half_day;
  const absentTotal = counts.absent + (includeLeaveInAbsent ? counts.on_leave : 0);
  return {counts, presentTotal, absentTotal, total: presentTotal + absentTotal};
}
