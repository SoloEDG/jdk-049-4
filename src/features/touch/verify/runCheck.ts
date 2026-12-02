import { runAllTouchChecks } from "./selfCheck";

const report = runAllTouchChecks();
for (const r of report.rows) {
  console.log(`${r.pass ? "PASS" : "FAIL"}  ${r.name}`);
  console.log(`       ${r.detail}`);
  if (r.metrics) console.log(`       metrics ${JSON.stringify(r.metrics)}`);
}
console.log("");
console.log(
  report.ok
    ? `触读核对全部通过（${report.rows.length} 项，房间：${report.rooms.join(", ")}）`
    : `触读核对存在失败项（${report.rows.filter((r) => !r.pass).length}/${report.rows.length}）`,
);
process.exit(report.ok ? 0 : 1);
