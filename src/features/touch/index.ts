export { TouchReader } from "./ui/TouchReader";
export { TouchPanel } from "./ui/TouchPanel";
export { ReadModeSwitch } from "./ui/ReadModeSwitch";
export { useTouchProbe } from "./ui/useTouchProbe";
export type { TouchProbeApi, RhythmMark, CheckState } from "./ui/useTouchProbe";

export {
  createTactileField,
  createFakeField,
  createScriptedField,
  crossingRate,
  MAX_PULSE_HZ,
  MIN_BOUNDARY_CONTACTS,
  MIN_PATH_LENGTH,
  CANONICAL_LANE,
} from "./model/field";
export { scanTrace, TraceProcessor, straightLaneSamples, resamplePath } from "./model/scan";
export { compareSignatures } from "./model/signature";
export { TouchScanSession, isTouchRecordSubmittable, TOUCH_GATE } from "./model/session";
export { runTouchSelfCheck, runAllTouchChecks } from "./verify/selfCheck";
export { PulseBus } from "./lib/pulseBus";
export { AnnounceHub } from "./lib/announce";
export type { AnnounceLevel, LogEntry } from "./lib/announce";
export type {
  TouchRecord,
  TouchCheckReport,
  CheckRow,
  AnomalyVerdict,
  GapSignature,
  GapMark,
  Beat,
  Contact,
  ScanResult,
  ScanStats,
  InputKind,
  TraceSample,
  OutputSettings,
} from "./model/types";
