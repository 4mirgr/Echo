import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  ArrowLeft,
  BookOpen,
  Check,
  ChevronLeft,
  Circle,
  CircleHelp,
  Download,
  Expand,
  FileUp,
  Heart,
  Layers3,
  Pause,
  Play,
  Radio,
  RotateCcw,
  ScanLine,
  Settings2,
  SkipBack,
  SkipForward,
  Target,
  Video,
  X,
} from "lucide-react";
import { VolumeDisplay } from "./components/VolumeDisplay";
import {
  RecordedGuide,
  VolumeProbeControls,
} from "./components/ClinicalPractice";
import {
  clinicalStudies,
  recordedPreset,
  placeRecordedProbe,
  matchRecordedPlane,
  windows,
} from "./sim/recorded-windows";
import { initialState } from "./sim/types";
import type { Mode, SimState, View, Settings, Scenario } from "./sim/types";
import { viewQuality } from "./sim/anatomy";
import {
  effectivePrf,
  estimateGradient,
  spectralSample,
  integrateVti,
} from "./sim/physics";
import { createSession, frameAt, parseSession } from "./sim/session";
import type { SessionStep, TrainingSession } from "./sim/session";
import { EchoDisplay } from "./components/EchoDisplay";
import { SpectralDisplay } from "./components/SpectralDisplay";
import { ProbePanel } from "./components/ProbePanel";
import { ControlsPanel } from "./components/ControlsPanel";
import {
  ReferencePlayer,
  getReferenceAsset,
} from "./components/ReferencePlayer";
import { EcgStrip, PhysiologyPanel } from "./components/PhysiologyPanel";
import { SiteAccountMenu } from "./components/SiteAccountMenu";

const modes: Mode[] = ["B", "M", "Color", "PW", "CW", "TDI"];
const modeTitles: Record<Mode, string> = {
  B: "تصویربرداری دوبعدی",
  M: "حرکت در امتداد یک خط",
  Color: "جهت و سرعت جریان",
  PW: "داپلر پالسی با حجم نمونه",
  CW: "داپلر پیوسته در مسیر پرتو",
  TDI: "سرعت بافت میوکارد",
};
const cases: Record<Scenario, string> = {
  normal: "قلب طبیعی",
  mr: "نارسایی میترال",
  as: "تنگی آئورت",
};
const lessons = [
  {
    title: "پنجرهٔ اپیکال را پیدا کن",
    detail:
      "نمای A4C را انتخاب کن. با حرکت پروب و اصلاح زاویه، کیفیت برش را به بالای ۸۰٪ برسان.",
    icon: Target,
  },
  {
    title: "تصویر دوبعدی را بهینه کن",
    detail:
      "عمق را بین ۱۴ تا ۲۰ سانتی‌متر و Gain را بین ۴۰ تا ۷۵ تنظیم کن؛ تماس پروب را حفظ کن.",
    icon: Settings2,
  },
  {
    title: "حجم نمونه را روی جریان بگذار",
    detail:
      "PW را فعال کن و با کلیک روی تصویر، gate را در مسیر جریان ورودی بطن قرار بده.",
    icon: ScanLine,
  },
  {
    title: "اثر PRF را تجربه کن",
    detail:
      "در PW یا Color، PRF را به ۱۰۰۰ هرتز یا کمتر کاهش بده و تغییر مقیاس و aliasing را ببین.",
    icon: Activity,
  },
];
function openingStudy(): SimState {
  return { ...initialState(), source: "reference" };
}
export default function App() {
  const [state, setState] = useState<SimState>(openingStudy);
  const [clinicalMode, setClinicalMode] = useState<
    "reference" | "acquisition" | "volume"
  >("acquisition");
  const [archiveFilename, setArchiveFilename] = useState<string>();
  const [pose, setPose] = useState(() => recordedPreset());
  const [volumeProbe, setVolumeProbe] = useState(() => initialState().probe);
  const [phase, setPhase] = useState(0.12);
  const [frozen, setFrozen] = useState(
    () => window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  );

  const [compareStill, setCompareStill] = useState(false);
  const [activeLesson, setActiveLesson] = useState(0);
  const [recording, setRecording] = useState(false);
  const [session, setSession] = useState<TrainingSession | null>(null);
  const [replaying, setReplaying] = useState(false);
  const [toast, setToast] = useState("");
  const [help, setHelp] = useState<"guide" | "sources" | null>(null);
  const [showPressure, setShowPressure] = useState(true);
  const [completed, setCompleted] = useState<number[]>([]);
  const [elapsedRecord, setElapsedRecord] = useState(0);
  const stateRef = useRef(state);
  const phaseRef = useRef(phase);
  stateRef.current = state;
  phaseRef.current = phase;
  const samples = useRef<SessionStep[]>([]);
  const recordStart = useRef(0);
  const replayStart = useRef(0);
  const importRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLElement>(null);
  const quality = viewQuality(state);
  const isModel = state.source === "model";
  const isAcquisition = !isModel && clinicalMode === "acquisition";
  const isVolume = !isModel && clinicalMode === "volume";
  const isArchive = !isModel && clinicalMode === "reference";
  const match = useMemo(() => matchRecordedPlane(pose), [pose]);
  const candidateFilename =
    isAcquisition && match.acquired ? match.nearest.filename : undefined;
  const [steadyFilename, setSteadyFilename] = useState<string | undefined>(
    clinicalStudies[0].filename,
  );
  useEffect(() => {
    if (!candidateFilename) {
      setSteadyFilename(undefined);
      return;
    }
    const timer = window.setTimeout(
      () => setSteadyFilename(candidateFilename),
      180,
    );
    return () => window.clearTimeout(timer);
  }, [candidateFilename]);
  const archiveStudy = clinicalStudies.find((study) =>
    archiveFilename
      ? study.filename === archiveFilename
      : study.modelView === state.view && study.scenario === state.scenario,
  );
  const displayedStudy = isAcquisition
    ? match.acquired
      ? match.nearest
      : undefined
    : archiveStudy;
  const screenView = isVolume
    ? "3D + t"
    : isAcquisition
      ? (displayedStudy?.label ?? "—")
      : isArchive
        ? (displayedStudy?.label ?? state.view)
        : state.view;
  const matchingReference =
    isModel &&
    ((state.mode === "B" && state.scenario === "normal") ||
      (state.mode === "Color" && state.scenario === "mr"))
      ? getReferenceAsset(state.view, state.scenario)
      : undefined;
  const isSpectral = isModel && ["PW", "CW", "TDI"].includes(state.mode);
  const currentSignal = useMemo(
    () => (isSpectral ? spectralSample(state, phase) : null),
    [isSpectral, state, phase],
  );
  const gradient =
    currentSignal && state.mode === "CW"
      ? estimateGradient(currentSignal).value
      : null;
  const signalPossible = useMemo(
    () =>
      state.mode === "PW" &&
      [0.56, 0.62, 0.88].some((p) => {
        const sample = spectralSample(state, p);
        return (
          sample.target === "mitral-inflow" &&
          sample.valid &&
          !sample.aliased &&
          !sample.clipped
        );
      }),
    [state],
  );
  const objectives = [
    state.view === "A4C" && quality >= 0.8,
    isModel &&
      quality >= 0.7 &&
      state.settings.depth >= 14 &&
      state.settings.depth <= 20 &&
      state.settings.gain >= 40 &&
      state.settings.gain <= 75,
    state.mode === "PW" && signalPossible,
    (state.mode === "PW" || state.mode === "Color") &&
      state.settings.prf <= 1000 &&
      quality > 0.6,
  ];
  const objectivesRef = useRef(objectives);
  objectivesRef.current = objectives;
  useEffect(() => {
    if (objectivesRef.current[activeLesson] && isModel)
      setCompleted((previous) =>
        previous.includes(activeLesson)
          ? previous
          : [...previous, activeLesson],
      );
  }, [state, activeLesson, isModel]);
  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(""), 5000);
    return () => clearTimeout(id);
  }, [toast]);
  useEffect(() => {
    if (!help) return;
    const previous = document.activeElement as HTMLElement | null;
    const dialog = dialogRef.current;
    const focusable = () =>
      Array.from(
        dialog?.querySelectorAll<HTMLElement>(
          "button:not([disabled]), a[href], input:not([disabled]), select:not([disabled])",
        ) ?? [],
      ).filter((el) => el.getClientRects().length > 0);
    focusable()[0]?.focus();
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setHelp(null);
      }
      if (event.key === "Tab") {
        const items = focusable();
        const first = items[0];
        const last = items[items.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last?.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first?.focus();
        }
      }
    };
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("keydown", handleKey);
      if (previous?.isConnected) previous.focus();
    };
  }, [help]);
  useEffect(() => {
    if (!replaying && (frozen || !isModel)) return;
    let frame = 0,
      paint = performance.now();
    const tick = (now: number) => {
      const dt = (now - paint) / 1000;
      if (now - paint >= 40) {
        paint = now;
        if (replaying && session) {
          const elapsed = now - replayStart.current;
          const item = frameAt(session, elapsed);
          setState(item.state);
          setPhase(item.phase);
          if (elapsed >= session.durationMs) {
            setReplaying(false);
            setFrozen(true);
            setToast("بازپخش تمرین به پایان رسید.");
          }
        } else if (!frozen && stateRef.current.source === "model")
          setPhase(
            (previous) =>
              (previous + (dt * stateRef.current.heartRate) / 60) % 1,
          );
      }
      frame = requestAnimationFrame(tick);
    };
    const onVisibilityChange = () => {
      cancelAnimationFrame(frame);
      paint = performance.now();
      if (!document.hidden) frame = requestAnimationFrame(tick);
    };
    onVisibilityChange();
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [isModel, frozen, replaying, session]);
  useEffect(() => {
    if (!recording) return;
    const timer = window.setInterval(() => {
      const elapsed = Math.max(0, performance.now() - recordStart.current);
      const at = Math.min(600000, Math.round(elapsed));
      if (samples.current.length < 6000)
        samples.current.push({
          at,
          phase: phaseRef.current,
          state: stateRef.current,
        });
      setElapsedRecord(Math.floor(at / 1000));
      if (elapsed >= 600000 || samples.current.length >= 6000) {
        setRecording(false);
        try {
          setSession(createSession(samples.current));
          setToast("حداکثر زمان ضبط تکمیل شد؛ تمرین برای بازپخش حفظ شد.");
        } catch {
          setToast("فایل تمرین قابل ذخیره نیست.");
        }
      }
    }, 100);
    return () => clearInterval(timer);
  }, [recording]);
  const updateSettings = useCallback(
    (settings: Settings) =>
      setState((s) => ({
        ...s,
        settings: {
          ...settings,
          sampleDepth: Math.min(settings.sampleDepth, settings.depth),
          focus: Math.min(settings.focus, settings.depth),
        },
      })),
    [],
  );
  const changeView = useCallback((view: View) => {
    setState((s) => ({
      ...s,
      view,
      probe: { ...initialState().probe },
      settings: {
        ...s.settings,
        sampleDepth: Math.min(s.settings.depth, view === "A4C" ? 10 : 9),
        gateLateral: 0,
      },
    }));
  }, []);
  const changeMode = (mode: Mode) =>
    setState((s) => ({
      ...s,
      mode,
      settings: {
        ...s.settings,
        ...(mode === "TDI"
          ? {
              prf: 500,
              wallFilter: 0.5,
              sampleDepth: Math.min(s.settings.depth, 12),
              gateLateral: -0.16,
            }
          : {}),
        ...(mode === "PW"
          ? {
              prf: 4000,
              wallFilter: 5,
              sampleDepth: Math.min(s.settings.depth, 10),
              gateLateral: 0,
            }
          : {}),
        ...(mode === "CW" ? { velocityScale: 5 } : {}),
      },
    }));
  const stopRecording = () => {
    if (samples.current.length < 6000)
      samples.current.push({
        at: Math.min(
          600000,
          Math.max(0, Math.round(performance.now() - recordStart.current)),
        ),
        phase: phaseRef.current,
        state: stateRef.current,
      });
    setRecording(false);
    try {
      setSession(createSession(samples.current));
      setToast("تمرین ضبط شد؛ اکنون می‌توانی آن را بازپخش یا ذخیره کنی.");
    } catch {
      setToast("ضبط خارج از محدودهٔ مجاز است.");
    }
  };
  const startRecording = () => {
    samples.current = [{ at: 0, phase, state: state }];
    recordStart.current = performance.now();
    setElapsedRecord(0);
    setRecording(true);
    setFrozen(false);
  };
  const changeSource = (
    source: SimState["source"] | "acquisition" | "volume",
  ) => {
    if (recording) stopRecording();
    setReplaying(false);
    if (source !== "model") setClinicalMode(source);
    if (source === "model") setArchiveFilename(undefined);
    if (source === "reference" && isAcquisition) {
      const current = match.nearest;
      setArchiveFilename(current.filename);
      setState((s) => ({
        ...s,
        source: "reference",
        view: current.modelView ?? "A4C",
        scenario: current.scenario,
        mode: "B",
      }));
      return;
    }
    setState((s) => ({
      ...s,
      source: source === "model" ? "model" : "reference",
    }));
  };
  const stepFrame = (direction: number) => {
    setFrozen(true);
    setPhase((p) => (p + direction / 60 + 1) % 1);
  };
  const reset = () => {
    if (recording) stopRecording();
    setReplaying(false);
    setState(openingStudy());
    setClinicalMode("acquisition");
    setPose(recordedPreset());
    setVolumeProbe(initialState().probe);
    setArchiveFilename(undefined);
    setPhase(0.12);
    setFrozen(window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    setCompareStill(false);
    setCompleted([]);
    setActiveLesson(0);
  };
  const startReplay = () => {
    if (!session) return;
    setRecording(false);
    setFrozen(false);
    replayStart.current = performance.now();
    setReplaying(true);
  };
  const exportSession = () => {
    if (!session) return;
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(session, null, 2)], {
        type: "application/json",
      }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = "echolab-training.json";
    a.click();
    URL.revokeObjectURL(url);
  };
  const importSession = async (file?: File) => {
    if (!file) return;
    try {
      if (file.size > 8_000_000) throw Error();
      const parsed = parseSession(await file.text());
      setSession(parsed);
      setToast(`${parsed.steps.length} وضعیت از تمرین بارگذاری شد.`);
    } catch {
      setToast("فایل تمرین معتبر نیست یا مقادیر آن خارج از محدوده است.");
    } finally {
      if (importRef.current) importRef.current.value = "";
    }
  };
  const vti = useMemo(() => {
    if (!isModel || !["PW", "CW"].includes(state.mode)) return null;
    const velocity: number[] = [],
      time: number[] = [];
    let valid = 0;
    for (let i = 0; i <= 120; i++) {
      const s = spectralSample(state, i / 120);
      if (s.aliased || s.clipped) return null;
      if (s.valid) valid++;
      velocity.push(s.valid ? Math.abs(s.measuredVelocity) : 0);
      time.push(((i / 120) * 60) / state.heartRate);
    }
    return valid ? integrateVti(velocity, time) : null;
  }, [state, isModel]);
  const displayedPrf = effectivePrf(
    state.settings.prf,
    state.settings.sampleDepth,
  );
  const lesson = lessons[activeLesson];
  return (
    <div className="app-shell">
      <header className="app-header">
        <a className="brand" href="#" aria-label="EchoLab home">
          <span className="brand-symbol">
            <Activity size={25} />
          </span>
          <span dir="ltr">
            Echo<span>Lab</span>
            <small>ECHOCARDIOGRAPHY SIMULATOR</small>
          </span>
        </a>
        <nav className="top-nav" aria-label="بخش‌های کارگاه">
          <button className="active" onClick={() => setHelp(null)}>
            <Layers3 size={16} />
            کارگاه تصویربرداری
          </button>
          <button onClick={() => setHelp("guide")}>
            <BookOpen size={16} />
            راهنمای نماها
          </button>
          <button onClick={() => setHelp("sources")}>منابع و مجوزها</button>
        </nav>
        <div className="header-right">
          <SiteAccountMenu />
          <span className="educational-tag">
            <span />
            محیط آموزشی
          </span>
          <button
            className="icon-button"
            title="راهنمای استفاده"
            onClick={() => setHelp("guide")}
            aria-label="Help"
          >
            <CircleHelp size={20} />
          </button>
        </div>
      </header>
      <main>
        <div className="page-heading">
          <div>
            <div className="breadcrumb">
              آزمایشگاه مهارت‌های بالینی <ChevronLeft size={12} /> تصویربرداری
              قلب
            </div>
            <h1>کارگاه اکوکاردیوگرافی</h1>
            <p>
              پروب را حرکت بده تا نمای اکو را پیدا کنی. برای برش پیوسته از تصویر
              یک قلب، «برش از حجم واقعی» را انتخاب کن.
            </p>
          </div>
          <div className="heading-actions">
            <button
              className="secondary-button"
              onClick={reset}
              disabled={recording || replaying}
            >
              <RotateCcw size={15} />
              شروع دوباره
            </button>
            <button
              className="secondary-button"
              onClick={() => setHelp("guide")}
            >
              <BookOpen size={15} />
              راهنمای کارگاه
            </button>
          </div>
        </div>
        <div className="session-bar">
          <div className="session-identity">
            <span className="status-dot" />
            <strong>جلسهٔ تمرین</strong>
            <span className="dim-separator">/</span>
            <span dir="ltr">TTE · {screenView}</span>
            <span className="tag">
              {isModel
                ? "مدل تعاملی"
                : isVolume
                  ? "حجم واقعی"
                  : isAcquisition
                    ? "تمرین پنجره"
                    : "فیلم مرجع واقعی"}
            </span>
          </div>
          <div className="case-select">
            {isVolume ? null : !isModel ? (
              <>
                <label htmlFor="clinical-study">فیلم معاینه</label>
                <select
                  id="clinical-study"
                  value={
                    displayedStudy
                      ? clinicalStudies.indexOf(displayedStudy)
                      : -1
                  }
                  onChange={(event) => {
                    const study = clinicalStudies[Number(event.target.value)];
                    if (!study) return;
                    setClinicalMode("reference");
                    setArchiveFilename(study.filename);
                    changeView(study.modelView ?? "A4C");
                    setState((s) => ({
                      ...s,
                      scenario: study.scenario,
                      mode: study.scenario === "mr" ? "Color" : "B",
                    }));
                  }}
                >
                  {!displayedStudy && (
                    <option value="-1">انتخاب فیلم موجود</option>
                  )}
                  {clinicalStudies.map((study, index) => (
                    <option key={index} value={index}>
                      {study.title}
                    </option>
                  ))}
                </select>
              </>
            ) : (
              <>
                <label htmlFor="case-select">سناریو</label>
                <select
                  id="case-select"
                  aria-label="Scenario"
                  value={state.scenario}
                  disabled={replaying}
                  onChange={(e) =>
                    setState((s) => ({
                      ...s,
                      scenario: e.target.value as Scenario,
                    }))
                  }
                >
                  {Object.entries(cases).map(([key, label]) => (
                    <option key={key} value={key}>
                      {label}
                    </option>
                  ))}
                </select>
                <label className="view-select-label" htmlFor="view-select">
                  نما
                </label>
                <select
                  id="view-select"
                  aria-label="View"
                  value={state.view}
                  onChange={(e) => changeView(e.target.value as View)}
                  disabled={replaying}
                >
                  {["A4C", "PLAX", "PSAX"].map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
              </>
            )}
          </div>
        </div>
        <div
          className={`workstation-grid${isVolume ? " volume-workstation" : ""}`}
        >
          <aside className="probe-column">
            {isVolume ? (
              <VolumeProbeControls
                probe={volumeProbe}
                onChange={setVolumeProbe}
              />
            ) : (
              <ProbePanel
                state={isAcquisition ? { ...state, probe: pose.probe } : state}
                disabled={isArchive || replaying}
                onChange={(probe) =>
                  isAcquisition
                    ? setPose((p) => ({ ...p, probe }))
                    : setState((s) => ({ ...s, probe }))
                }
                onViewChange={changeView}
                recorded={
                  isAcquisition
                    ? {
                        window: pose.window,
                        quality: match.quality,
                        onPreset: (window) => setPose(recordedPreset(window)),
                        onPlace: (x, y) =>
                          setPose((previous) =>
                            placeRecordedProbe(previous, x, y),
                          ),
                      }
                    : undefined
                }
              />
            )}
            {!(isAcquisition || isVolume) && (
              <div className="panel contact-summary">
                <div>
                  <span className="small-icon">
                    <Radio size={17} />
                  </span>
                  <strong>کیفیت پنجرهٔ آکوستیک</strong>
                  <b className={quality > 0.7 ? "good" : "warn"}>
                    {isModel ? `${Math.round(quality * 100)}٪` : "مرجع"}
                  </b>
                </div>
                <div className="quality-track">
                  <i
                    style={{
                      width: isModel ? `${quality * 100}%` : "100%",
                      background: quality > 0.7 ? "var(--accent)" : "#d9a764",
                    }}
                  />
                </div>
                <p>
                  {!isModel
                    ? "کنترل پروب برای فیلم ضبط‌شده فعال نیست."
                    : quality > 0.8
                      ? "تماس و جهت مناسب؛ آمادهٔ تنظیم تصویر."
                      : quality > 0.4
                        ? "با اصلاح زاویه و جای پروب، برش را بهتر کن."
                        : "پنجره ضعیف است؛ تماس و وضعیت پروب را اصلاح کن."}
                </p>
              </div>
            )}
          </aside>
          <section className="imaging-column">
            <div className="panel imaging-panel">
              <div className="imaging-header">
                <div
                  className="source-switch"
                  role="group"
                  aria-label="منبع تصویر"
                >
                  <button
                    aria-pressed={isVolume}
                    className={isVolume ? "selected" : ""}
                    onClick={() => changeSource("volume")}
                    disabled={replaying}
                  >
                    <ScanLine size={14} /> برش از حجم واقعی
                  </button>
                  <button
                    aria-pressed={isAcquisition}
                    className={isAcquisition ? "selected" : ""}
                    onClick={() => changeSource("acquisition")}
                    disabled={replaying}
                  >
                    <Target size={14} /> تمرین با فیلم واقعی
                  </button>
                  <button
                    aria-pressed={isModel}
                    className={isModel ? "selected" : ""}
                    onClick={() => changeSource("model")}
                    disabled={replaying}
                  >
                    <Layers3 size={14} />
                    مدل تعاملی
                  </button>
                  <button
                    aria-pressed={isArchive}
                    className={isArchive ? "selected" : ""}
                    onClick={() => changeSource("reference")}
                    disabled={replaying}
                  >
                    <Video size={14} />
                    کلیپ واقعی
                  </button>
                </div>
                <span className="live-indicator">
                  <i className={isModel && frozen ? "paused" : ""} />
                  {isModel && frozen
                    ? "FREEZE"
                    : replaying
                      ? "REPLAY"
                      : isModel
                        ? "LIVE MODEL"
                        : isVolume
                          ? "VOLUME"
                          : isAcquisition
                            ? "WINDOW"
                            : "REFERENCE"}
                </span>
              </div>
              {isModel && (
                <div className="mode-toolbar">
                  <div
                    className="mode-buttons"
                    role="group"
                    aria-label="Imaging mode"
                  >
                    {modes.map((mode) => (
                      <button
                        key={mode}
                        onClick={() => changeMode(mode)}
                        disabled={replaying}
                        aria-label={mode}
                        aria-pressed={state.mode === mode}
                        className={state.mode === mode ? "selected" : ""}
                        title={modeTitles[mode]}
                      >
                        {mode === "B" ? "2D" : mode}
                      </button>
                    ))}
                  </div>
                  <span className="mode-description">
                    {modeTitles[state.mode]}
                  </span>
                </div>
              )}
              <div className="screen-topline" dir="ltr">
                <div>
                  <strong>EchoLab</strong>
                  <span>TEACHING ACQUISITION</span>
                </div>
                <div>
                  <b>{screenView}</b>
                  <span>
                    {isModel
                      ? `${state.settings.depth} cm · ${state.settings.frequency.toFixed(1)} MHz`
                      : isVolume
                        ? "VOLUME RESLICE"
                        : isAcquisition
                          ? "RECORDED PLANE"
                          : "ORIGINAL CINE"}
                  </span>
                </div>
              </div>
              <div className="echo-viewport">
                {isModel ? (
                  <EchoDisplay
                    state={state}
                    phase={phase}
                    frozen={frozen}
                    onGateChange={(depth, lateral) =>
                      updateSettings({
                        ...state.settings,
                        sampleDepth: Math.max(
                          1,
                          Math.min(state.settings.depth, depth),
                        ),
                        gateLateral: Math.max(-1, Math.min(1, lateral)),
                      })
                    }
                  />
                ) : isVolume ? (
                  <VolumeDisplay
                    probe={volumeProbe}
                    onProbeChange={setVolumeProbe}
                  />
                ) : isAcquisition && !match.acquired ? (
                  <div className="unrecorded-plane" role="status">
                    <ScanLine size={32} />
                    <strong>
                      {pose.probe.contact < 40
                        ? "تماس پروب را بیشتر کن"
                        : "در این زاویه فیلمی ثبت نشده است"}
                    </strong>
                    <span>نزدیک‌ترین نما · {match.nearest.title}</span>
                    <span>
                      پنجرهٔ {windows[pose.window].label} · چرخش{" "}
                      {match.nearest.plane!.rotation}° · شیب{" "}
                      {match.nearest.plane!.tilt}°
                    </span>
                    <span>جابجایی و حرکت گهواره‌ای را به صفر نزدیک کن.</span>
                  </div>
                ) : isAcquisition && candidateFilename !== steadyFilename ? (
                  <div className="unrecorded-plane" role="status">
                    در حال تنظیم نمای {match.nearest.label}…
                  </div>
                ) : (
                  <ReferencePlayer
                    view={state.view}
                    scenario={isAcquisition ? "normal" : state.scenario}
                    filename={displayedStudy?.filename}
                  />
                )}
                {isModel && (
                  <span className="image-source-watermark">
                    MODELED ULTRASOUND
                  </span>
                )}
              </div>
              {isModel && ["PW", "CW", "TDI", "M"].includes(state.mode) && (
                <div className="spectrum-section">
                  <SpectralDisplay
                    state={state}
                    phase={phase}
                    frozen={frozen}
                  />
                </div>
              )}
              {isModel && (
                <EcgStrip phase={phase} heartRate={state.heartRate} />
              )}
              {isModel && (
                <div className="playback-toolbar">
                  <div className="transport-buttons" dir="ltr">
                    <button
                      onClick={() => stepFrame(-1)}
                      aria-label="Previous frame"
                      title="فریم قبلی"
                      disabled={replaying}
                    >
                      <SkipBack size={16} />
                    </button>
                    <button
                      className={frozen ? "play-button frozen" : "play-button"}
                      onClick={() => setFrozen((f) => !f)}
                      aria-label={frozen ? "Resume" : "Freeze"}
                      title={frozen ? "ادامهٔ پخش" : "Freeze / توقف"}
                      disabled={replaying}
                    >
                      {frozen ? (
                        <Play size={17} fill="currentColor" />
                      ) : (
                        <Pause size={17} fill="currentColor" />
                      )}
                    </button>
                    <button
                      onClick={() => stepFrame(1)}
                      aria-label="Next frame"
                      title="فریم بعدی"
                      disabled={replaying}
                    >
                      <SkipForward size={16} />
                    </button>
                    <span className="transport-label">
                      {frozen ? "FROZEN" : "RUNNING"}
                    </span>
                  </div>
                  <div className="cycle-scrub">
                    <input
                      type="range"
                      min="0"
                      max="0.999"
                      step=".005"
                      aria-label="Cardiac phase"
                      value={phase}
                      disabled={replaying}
                      onChange={(e) => {
                        setFrozen(true);
                        setPhase(Number(e.target.value));
                      }}
                    />
                    <span data-testid="phase-value" dir="ltr">
                      {Math.round(phase * 100)}%
                    </span>
                  </div>
                  <button
                    className="icon-button"
                    title="نمایش فشار آموزشی"
                    aria-label="Toggle pressure"
                    onClick={() => setShowPressure((v) => !v)}
                  >
                    <Expand size={16} />
                  </button>
                </div>
              )}
            </div>
            {matchingReference && (
              <div className="reference-compare panel" dir="rtl">
                <button
                  className="text-button"
                  type="button"
                  aria-expanded={compareStill}
                  onClick={() => setCompareStill((open) => !open)}
                >
                  <Layers3 size={15} />
                  {compareStill
                    ? "بستن تصویر مقایسه"
                    : "مقایسه با تصویر واقعی همین نما"}
                </button>
                {compareStill && (
                  <figure>
                    <img
                      src={
                        import.meta.env.BASE_URL +
                        matchingReference.poster_path!.replace("research/", "")
                      }
                      alt={`فریم واقعی اکو در نمای ${state.view}`}
                      width={matchingReference.width}
                      height={matchingReference.height}
                    />
                    <figcaption>
                      {state.view} · یک فریم مستقل از فیلم مرجع ·{" "}
                      <a
                        href={matchingReference.file_page}
                        target="_blank"
                        rel="noreferrer"
                      >
                        منبع تصویر
                      </a>{" "}
                      · {matchingReference.author} ·{" "}
                      <a
                        href={matchingReference.license_url}
                        target="_blank"
                        rel="noreferrer"
                      >
                        CC BY-SA 3.0
                      </a>
                    </figcaption>
                  </figure>
                )}
              </div>
            )}
            {isModel && (
              <div className="acquisition-metrics">
                <div>
                  <span>حالت</span>
                  <strong>{state.mode}</strong>
                </div>
                <div>
                  <span>ضربان مدل</span>
                  <strong>
                    {state.heartRate}
                    <small>bpm</small>
                  </strong>
                </div>
                <div>
                  <span>
                    {state.mode === "CW"
                      ? "گرادیان لحظه‌ای"
                      : "VTI یک سیکل مدل"}
                  </span>
                  <strong>
                    {(state.mode === "CW" ? gradient : vti)?.toFixed(1) ?? "—"}
                    <small>{state.mode === "CW" ? "mmHg" : "cm"}</small>
                  </strong>
                </div>
                <div>
                  <span>
                    {["PW", "TDI"].includes(state.mode)
                      ? "PRF مؤثر"
                      : "منبع داده"}
                  </span>
                  <strong>
                    {["PW", "TDI"].includes(state.mode)
                      ? `${Math.round(displayedPrf)} Hz`
                      : "SIM"}
                  </strong>
                </div>
              </div>
            )}
            {currentSignal && (
              <div
                className={`signal-status ${currentSignal.aliased || currentSignal.clipped ? "warning" : ""}`}
              >
                <span className="status-dot" />
                {!currentSignal.valid
                  ? "در این فاز یا محل، سیگنال معتبر وجود ندارد."
                  : currentSignal.aliased
                    ? "Aliasing — مقیاس یا هم‌راستایی را اصلاح کن؛ اندازه‌گیری عددی معتبر نیست."
                    : currentSignal.clipped
                      ? "طیف از مقیاس نمایش خارج است؛ Scale را افزایش بده."
                      : `${currentSignal.target} · سیگنال مدل‌شده`}
                <span dir="ltr">
                  {currentSignal.valid
                    ? `${currentSignal.displayedVelocity.toFixed(2)} m/s`
                    : ""}
                </span>
              </div>
            )}
          </section>
          {!isVolume && (
            <aside className="controls-column">
              {isAcquisition ? (
                <RecordedGuide pose={pose} match={match} />
              ) : (
                <>
                  <ControlsPanel
                    state={state}
                    onChange={updateSettings}
                    disabled={!isModel || replaying}
                  />
                  <div className="panel heart-control">
                    <label htmlFor="heart-rate">
                      <Heart size={16} />
                      ضربان قلب مدل
                      <strong dir="ltr">
                        {state.heartRate} <small>bpm</small>
                      </strong>
                    </label>
                    <input
                      id="heart-rate"
                      aria-label="Heart rate"
                      type="range"
                      min="40"
                      max="140"
                      step="1"
                      value={state.heartRate}
                      onChange={(e) =>
                        setState((s) => ({
                          ...s,
                          heartRate: Number(e.target.value),
                        }))
                      }
                      disabled={!isModel || replaying}
                    />
                    <p>زمان مدل تغییر می‌کند؛ سرعت فیلم مرجع مستقل است.</p>
                  </div>
                </>
              )}
            </aside>
          )}
        </div>
        <div
          className={`learning-grid ${!showPressure || !isModel ? "single" : ""}`}
        >
          <section className="panel training-panel">
            <div className="section-heading">
              <div>
                <span className="eyebrow">GUIDED PRACTICE</span>
                <h2>از دیدن تا به‌دست‌آوردن تصویر</h2>
              </div>
              <span className="lesson-count">{completed.length} از ۴ هدف</span>
            </div>
            <div className="lesson-steps">
              {lessons.map((item, i) => (
                <button
                  key={item.title}
                  className={`${activeLesson === i ? "active" : ""} ${completed.includes(i) ? "complete" : ""}`}
                  onClick={() => {
                    if (!isModel) changeSource("model");
                    setActiveLesson(i);
                  }}
                  aria-label={`Lesson ${i + 1}`}
                >
                  <span>
                    {completed.includes(i) ? <Check size={12} /> : i + 1}
                  </span>
                  <small>{item.title}</small>
                </button>
              ))}
            </div>
            <div className="lesson-body">
              <div className="lesson-icon">
                <lesson.icon size={24} />
              </div>
              <div>
                <h3>{lesson.title}</h3>
                <p>{lesson.detail}</p>
              </div>
              {objectives[activeLesson] && isModel ? (
                <span className="tag success">
                  <Check size={12} />
                  انجام شد
                </span>
              ) : (
                <span className="tag">در حال تمرین</span>
              )}
            </div>
            <div className="training-footer">
              <span>
                <Target size={14} />
                بازخورد بر اساس وضعیت مدل و پروب
              </span>
              <button
                className="text-button"
                onClick={() => {
                  if (!isModel) changeSource("model");
                  setActiveLesson((i) => (i + 1) % 4);
                }}
              >
                هدف بعدی
                <ArrowLeft size={14} />
              </button>
            </div>
          </section>
          {showPressure && isModel && (
            <PhysiologyPanel state={state} phase={phase} />
          )}
        </div>
        <section className="panel recording-panel">
          <div className="recording-heading">
            <span className="small-icon">
              <Video size={19} />
            </span>
            <div>
              <h2>تمرینت را مرور کن</h2>
              <p>وضعیت پروب، تنظیمات و فاز قلب را ضبط و بازپخش کن.</p>
            </div>
          </div>
          <div className="recording-actions">
            {recording ? (
              <button
                className="record-button recording"
                aria-label="Stop recording"
                onClick={stopRecording}
              >
                <Circle size={11} fill="currentColor" />
                پایان ضبط <span dir="ltr">{elapsedRecord}s</span>
              </button>
            ) : (
              <button
                className="record-button"
                aria-label="Start recording"
                onClick={startRecording}
                disabled={!isModel || replaying}
              >
                <Circle size={11} fill="currentColor" />
                ضبط تمرین
              </button>
            )}
            <button
              className="secondary-button"
              aria-label="Replay session"
              disabled={!session || recording || replaying}
              onClick={startReplay}
            >
              <Play size={14} />
              بازپخش
            </button>
            <button
              className="icon-button"
              aria-label="Export session"
              title="ذخیرهٔ تمرین"
              disabled={!session || recording}
              onClick={exportSession}
            >
              <Download size={18} />
            </button>
            <button
              className="icon-button"
              aria-label="Import session"
              title="ورود فایل تمرین"
              disabled={recording || replaying}
              onClick={() => importRef.current?.click()}
            >
              <FileUp size={18} />
            </button>
            <input
              ref={importRef}
              type="file"
              accept=".json,application/json"
              className="visually-hidden"
              onChange={(e) => void importSession(e.target.files?.[0])}
            />
          </div>
          {replaying && (
            <span data-testid="replay-status" className="replay-status">
              <Activity size={14} />
              بازپخش تمرین
              <button
                onClick={() => {
                  setReplaying(false);
                  setFrozen(true);
                }}
                aria-label="Stop replay"
              >
                <X size={12} />
              </button>
            </span>
          )}
        </section>
        <footer className="app-footer">
          <span>
            <ScanLine size={13} />
            EchoLab · کارگاه مهارت‌های تصویربرداری
          </span>
          <span>
            مدل آموزشی و کلیپ‌های مرجع دارای مجوز؛ اعتبارسنجی بالینی نشده است.
          </span>
          <button onClick={() => setHelp("sources")}>
            منابع علمی
            <ArrowLeft size={12} />
          </button>
        </footer>
      </main>
      {toast && (
        <div className="toast" role="status">
          <Check size={16} />
          {toast}
          <button onClick={() => setToast("")} aria-label="Dismiss">
            <X size={15} />
          </button>
        </div>
      )}
      {help && (
        <div className="modal-backdrop" onClick={() => setHelp(null)}>
          <section
            ref={dialogRef}
            className="help-dialog panel"
            role="dialog"
            aria-modal="true"
            aria-label={help === "guide" ? "راهنمای کارگاه" : "منابع و مجوزها"}
            onClick={(e) => e.stopPropagation()}
          >
            <button
              className="modal-close icon-button"
              onClick={() => setHelp(null)}
              aria-label="Close help"
            >
              <X size={20} />
            </button>
            <span className="eyebrow">
              ECHOLAB / {help === "guide" ? "FIELD GUIDE" : "REFERENCES"}
            </span>
            <h2>
              {help === "guide"
                ? "یک مسیر روشن برای گرفتن تصویر"
                : "پشتوانهٔ علمی و منبع تصویر"}
            </h2>
            {help === "guide" ? (
              <>
                <p>
                  در «تمرین با فیلم واقعی» با تغییر پنجره، چرخش و شیب پروب، فیلم
                  مستقل همان نما را پیدا کن. در «برش از حجم واقعی» جابه‌جایی و
                  زاویه دادن، صفحهٔ نمونه‌برداری از یک حجم ثبت‌شده را تغییر
                  می‌دهد.
                </p>
                <p>
                  در «مدل تعاملی»، پروب را روی قفسهٔ سینه جابه‌جا کن یا از
                  اسلایدرها استفاده کن. چرخش، Tilt و Rock، صفحهٔ واقعی
                  نمونه‌برداری از مدل را تغییر می‌دهند.
                </p>
                <div className="view-cards">
                  {[
                    {
                      view: "A4C",
                      title: "اپیکال چهارحفره‌ای",
                      text: "پروب در ناحیهٔ اپکس؛ چهار حفره و حرکت دریچه‌ها را دنبال کن.",
                    },
                    {
                      view: "PLAX",
                      title: "پاراسترنال محور بلند",
                      text: "کنار چپ استرنوم؛ محور بلند بطن چپ، میترال و آئورت.",
                    },
                    {
                      view: "PSAX",
                      title: "پاراسترنال محور کوتاه",
                      text: "چرخش از محور بلند؛ مقطع عرضی بطن و سپتوم.",
                    },
                  ].map((v) => (
                    <button
                      key={v.view}
                      onClick={() => {
                        changeSource("model");
                        changeView(v.view as View);
                        setHelp(null);
                      }}
                    >
                      <b dir="ltr">{v.view}</b>
                      <strong>{v.title}</strong>
                      <span>{v.text}</span>
                    </button>
                  ))}
                </div>
                <p>
                  روی تصویر کلیک کن تا خط یا حجم نمونه جابه‌جا شود. PW از یک حجم
                  نمونه و CW از مسیر پرتو سیگنال می‌گیرد. کاهش PRF می‌تواند
                  aliasing ایجاد کند؛ تغییر baseline پهنای باند را افزایش
                  نمی‌دهد.
                </p>
                <p>
                  در «کلیپ واقعی»، فیلم اصلی با زمان مستقل نمایش داده می‌شود.
                  کنترل‌های acquisition غیرفعال‌اند؛ فیلم دوبعدی امکان تولید برش
                  جدید یا فشار بیمار را نمی‌دهد.
                </p>
                <p className="quiet-note">
                  میانبرها: Tab برای حرکت بین کنترل‌ها و کلیدهای جهت برای تنظیم
                  اسلایدرها. Freeze و مرور فریم برای مشاهدهٔ فاز قلب در
                  دسترس‌اند.
                </p>
              </>
            ) : (
              <>
                <p>
                  مدل Canvas یک تقریب آموزشی از بافت، برش و جریان است. قرمز و
                  آبی در Color، سرعت و جهت نسبت به پرتو را نشان می‌دهند؛ فشارهای
                  این کارگاه از مدل جداگانه می‌آیند.
                </p>
                <ul className="source-list">
                  <li>
                    <a
                      href="https://www.asecho.org/guideline/comprehensive-tte-in-adults/"
                      target="_blank"
                      rel="noreferrer"
                    >
                      ASE — Comprehensive TTE, 2019
                    </a>
                  </li>
                  <li>
                    <a
                      href="https://www.asecho.org/guideline/right-heart-in-adults-pulmonary-hypertension/"
                      target="_blank"
                      rel="noreferrer"
                    >
                      ASE — Right Heart / PH, 2025
                    </a>
                  </li>
                  <li>
                    <a
                      href="https://www.asecho.org/guideline/left-ventricular-diastolic-function-by-echo/"
                      target="_blank"
                      rel="noreferrer"
                    >
                      ASE — Diastolic Function, 2025
                    </a>
                  </li>
                  <li>
                    <a
                      href="https://www.asecho.org/guideline/update-of-aortic-valve-stenosis/"
                      target="_blank"
                      rel="noreferrer"
                    >
                      ASE / EACVI — Aortic Stenosis, 2017
                    </a>
                  </li>
                </ul>
                <p>
                  فیلم‌های دوبعدی را CardioNetworks / Vdbilt و AMC Echolab با
                  مجوز CC BY-SA 3.0 منتشر کرده‌اند. منبع و مجوز هر فیلم در
                  پخش‌کننده در دسترس است.
                </p>
                <p>
                  حجم واقعی از مجموعهٔ اکوکاردیوگرافی سه‌بعدی چندپنجره‌ای
                  Peressutti و همکاران تهیه شده است.{" "}
                  <a
                    href="https://zenodo.org/records/30999"
                    target="_blank"
                    rel="noreferrer"
                  >
                    مجموعهٔ داده در Zenodo · CC0
                  </a>
                </p>
                <a
                  className="text-button"
                  href="https://github.com/4mirgr/Echo"
                  target="_blank"
                  rel="noreferrer"
                >
                  مستندات، کد و مجوزهای کامل
                  <ArrowLeft size={14} />
                </a>
              </>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
