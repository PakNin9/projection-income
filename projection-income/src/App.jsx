import { useState, useMemo } from "react";

// ─── HELPERS ────────────────────────────────────────────────────────────────
const PV_UV = 3.42;
const CAR_RATE = 30;
const TARGET = 20000;
const fmt = (n) => "RM " + Math.round(n).toLocaleString("en-MY");
const fmtD = (n) => "RM " + n.toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ",");

// ─── FORMULA ENGINE (disahkan dari data sebenar) ────────────────────────────
function calculate(s) {
  // ══ SALWA ══
  const salwaUV = s.salwa_gpv / PV_UV;
  const salwaOk = s.salwa_active && salwaUV >= 2500;
  let salwa = { ps: 0, npb: 0, lb1: 0, car: 0, total: 0, rank: s.salwa_active ? "Distributor" : "Tidak Aktif", carPV: 0 };
  if (salwaOk) {
    salwa.rank = "Senior Supervisor";
    salwa.ps = s.salwa_personal_pv * 0.21;
    salwa.npb = Math.max(0, s.salwa_gpv - s.salwa_personal_pv) * 0.16;
    salwa.lb1 = s.najat_active ? s.najat_gpv * 0.05 : 0;
    salwa.carPV = s.salwa_gpv + (s.najat_active ? s.najat_gpv * 0.5 : 0);
    salwa.car = (salwa.carPV / 1000) * CAR_RATE;
    salwa.total = salwa.ps + salwa.npb + salwa.lb1 + salwa.car;
  }

  // ══ SALMAH LEADERS ══
  const leaders = [
    { id: "erni",    label: "Erni Tanjung",    active: s.erni_active,    gpv: s.erni_gpv },
    { id: "hanniza", label: "Hanniza Therina",  active: s.hanniza_active, gpv: s.hanniza_gpv },
    { id: "fatin",   label: "Fatin Fasihah",    active: s.fatin_active,   gpv: s.fatin_gpv },
  ];
  for (let i = 0; i < s.new_bl_count; i++)
    leaders.push({ id: `new${i}`, label: `BL Baru ${i + 1}`, active: true, gpv: s.new_bl_avg_gpv });
  if (salwaOk)
    leaders.push({ id: "salwa", label: "Salwa", active: true, gpv: s.salwa_gpv });

  const active1st = leaders.filter((l) => l.active);
  const inactive1st = leaders.filter((l) => !l.active);
  const flpc = active1st.length;

  // Inactive leaders roll into Salmah's personal group
  const rolledIn = inactive1st.reduce((a, l) => a + l.gpv, 0);
  const effGroupPV = s.salmah_base_gpv + rolledIn;
  const pguv = effGroupPV / PV_UV;

  // Rank
  let salmahRank = "Supervisor";
  let cibOn = false;
  if (pguv >= 1500 && flpc >= 3) { salmahRank = "Coordinator"; cibOn = true; }
  else if (pguv >= 2000 && flpc >= 1) salmahRank = "Senior Supervisor";

  const sPS = s.salmah_personal_pv * 0.21;
  const sNPB = Math.max(0, effGroupPV - s.salmah_personal_pv) * 0.105;

  // LB1 — semua 1st gen aktif + Najat rollup jika Salwa jatuh
  const najatRollup = !salwaOk && s.najat_active ? s.najat_gpv : 0;
  const lb1Base = active1st.reduce((a, l) => a + l.gpv * 0.05, 0);
  const sLB1 = lb1Base + najatRollup * 0.05;

  // LB2 — Najat sebagai 2nd gen (hanya bila Salwa effective)
  const sLB2 = salwaOk && s.najat_active ? s.najat_gpv * 0.04 : 0;

  // Car PV
  const car1st = active1st.reduce((a, l) => a + l.gpv, 0) + najatRollup;
  const car2nd = salwaOk && s.najat_active ? s.najat_gpv : 0;
  const sCarPV = effGroupPV + car1st * 0.5 + car2nd * 0.2;
  const sCAR = (sCarPV / 1000) * CAR_RATE;

  // CIB = Infinity Bonus 0.5% total org PV (hanya Coordinator ke atas)
  const totalOrgPV = effGroupPV + car1st + car2nd;
  const sCIB = cibOn ? totalOrgPV * 0.005 : 0;

  const salmahTotal = sPS + sNPB + sLB1 + sLB2 + sCAR + sCIB;

  return {
    salmah: { rank: salmahRank, flpc, cibOn, pguv, effGroupPV, ps: sPS, npb: sNPB, lb1: sLB1, lb2: sLB2, car: sCAR, cib: sCIB, total: salmahTotal },
    salwa,
    combined: salmahTotal + salwa.total,
  };
}

// ─── LEVER DELTA (simulate impact) ─────────────────────────────────────────
function levers(s, base) {
  const items = [];
  const test = (patch, label) => {
    const r = calculate({ ...s, ...patch });
    const delta = r.combined - base;
    if (delta > 50) items.push({ label, delta, combined: r.combined });
  };
  if (!s.hanniza_active) test({ hanniza_active: true, hanniza_gpv: Math.max(s.hanniza_gpv, 10000) }, "Hanniza aktif (GPV: " + Math.max(s.hanniza_gpv, 10000).toLocaleString() + ")");
  if (!s.fatin_active)   test({ fatin_active: true, fatin_gpv: Math.max(s.fatin_gpv, 10000) }, "Fatin aktif (GPV: " + Math.max(s.fatin_gpv, 10000).toLocaleString() + ")");
  if (s.new_bl_count < 1) test({ new_bl_count: 1 }, `1 BL baru bawah Salmah (GPV: ${s.new_bl_avg_gpv.toLocaleString()})`);
  if (s.new_bl_count < 2) test({ new_bl_count: Math.max(s.new_bl_count, 1) + 1 }, `${Math.max(s.new_bl_count, 1) + 1} BL baru bawah Salmah`);
  if (s.najat_active && s.najat_gpv < 30000) test({ najat_gpv: s.najat_gpv + 10000 }, `Najat GPV +10,000 (→ ${(s.najat_gpv + 10000).toLocaleString()})`);
  if (s.salwa_active && s.salwa_gpv < 20000) test({ salwa_gpv: s.salwa_gpv + 5000 }, `Salwa Group PV +5,000`);
  test({ erni_gpv: s.erni_gpv + 5000 }, `Erni GPV +5,000`);
  items.sort((a, b) => b.delta - a.delta);
  return items.slice(0, 5);
}

// ─── SUB COMPONENTS ─────────────────────────────────────────────────────────
const C = {
  bg: "#05101e",
  card: "#091826",
  border: "#162840",
  accent: "#00e5a0",
  blue: "#3d9eff",
  muted: "#4a7090",
  warn: "#ffb800",
  danger: "#ff4455",
  text: "#d8eaf8",
};

function Badge({ rank }) {
  const map = {
    "Master Coordinator": ["#1a3520", "#00e5a0", "#0d4a28"],
    "Coordinator": ["#0f2240", "#3d9eff", "#0a2e54"],
    "Senior Supervisor": ["#0f2240", "#80c8ff", "#0a2040"],
    "Supervisor": ["#141e2e", "#6b8faa", "#0f1a2a"],
    "Distributor": ["#2a1010", "#ff6b6b", "#3a0e0e"],
    "Tidak Aktif": ["#101828", "#374151", "#101828"],
  };
  const [bg, color, border] = map[rank] || map["Supervisor"];
  return <span style={{ fontSize: 10, padding: "2px 8px", borderRadius: 10, background: bg, color, border: `1px solid ${border}`, fontWeight: 600, letterSpacing: "0.05em" }}>{rank}</span>;
}

function Toggle({ checked, onChange }) {
  return (
    <div onClick={() => onChange(!checked)} style={{ position: "relative", width: 40, height: 20, borderRadius: 10, background: checked ? C.accent : "#263a4a", cursor: "pointer", transition: "background .2s", flexShrink: 0 }}>
      <div style={{ position: "absolute", top: 2, left: checked ? 22 : 2, width: 16, height: 16, borderRadius: "50%", background: "#fff", transition: "left .2s", boxShadow: "0 1px 4px #0005" }} />
    </div>
  );
}

function Slider({ val, min = 0, max, step = 500, onChange, color = C.accent }) {
  return (
    <input type="range" min={min} max={max} step={step} value={val}
      onChange={e => onChange(+e.target.value)}
      style={{ width: "100%", height: 4, cursor: "pointer", accentColor: color, borderRadius: 4 }} />
  );
}

function Row({ label, val, accent }) {
  if (val <= 0) return null;
  return (
    <div style={{ display: "flex", justifyContent: "space-between", padding: "4px 8px", borderRadius: 4, background: accent ? "#051a10" : "#060f1c" }}>
      <span style={{ fontSize: 11, color: C.muted }}>{label}</span>
      <span style={{ fontSize: 11, fontFamily: "IBM Plex Mono, monospace", color: accent ? C.accent : C.text, fontWeight: 600 }}>{fmtD(val)}</span>
    </div>
  );
}

// ─── MAIN ────────────────────────────────────────────────────────────────────
export default function App() {
  const [s, setS] = useState({
    salmah_personal_pv: 526,
    salmah_base_gpv: 11619,
    erni_active: true,    erni_gpv: 16070,
    hanniza_active: true, hanniza_gpv: 8477,
    fatin_active: false,  fatin_gpv: 5000,
    new_bl_count: 0, new_bl_avg_gpv: 10000,
    salwa_active: true,   salwa_personal_pv: 3128, salwa_gpv: 12270,
    najat_active: true,   najat_gpv: 20070,
  });

  const up = (k, v) => setS(p => ({ ...p, [k]: v }));
  const res = useMemo(() => calculate(s), [s]);
  const lv = useMemo(() => levers(s, res.combined), [s, res.combined]);
  const pct = Math.min((res.combined / TARGET) * 100, 100);
  const gap = TARGET - res.combined;

  const inputSection = (title, color, children) => (
    <div style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: 12, padding: 16, marginBottom: 12 }}>
      <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: "0.12em", color, marginBottom: 12 }}>{title}</div>
      {children}
    </div>
  );

  const pvRow = (label, key, max, step = 200, color = C.accent) => (
    <div style={{ marginBottom: 10 }}>
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, marginBottom: 3 }}>
        <span style={{ color: C.muted }}>{label}</span>
        <span style={{ color, fontFamily: "IBM Plex Mono, monospace", fontWeight: 700 }}>{s[key].toLocaleString()}</span>
      </div>
      <Slider val={s[key]} max={max} step={step} onChange={v => up(key, v)} color={color} />
    </div>
  );

  return (
    <div style={{ fontFamily: "'IBM Plex Sans', -apple-system, sans-serif", background: C.bg, minHeight: "100vh", color: C.text }}>
      

      {/* ── HEADER ── */}
      <div style={{ background: "#040d18", borderBottom: `1px solid ${C.border}`, padding: "14px 20px" }}>
        <div style={{ maxWidth: 1120, margin: "0 auto" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 10 }}>
            <div>
              <div style={{ fontSize: 14, fontWeight: 700, letterSpacing: "0.08em", color: C.accent }}>⬡ PROJECTION INCOME — SALMAH × SALWA</div>
              <div style={{ fontSize: 10, color: C.muted, marginTop: 2 }}>Shaklee Malaysia · Berasaskan Formula Sebenar · Jun 2026</div>
            </div>
            <div style={{ textAlign: "right" }}>
              <div style={{ fontSize: 36, fontFamily: "IBM Plex Mono, monospace", fontWeight: 700, lineHeight: 1, color: pct >= 100 ? C.accent : pct >= 60 ? C.warn : "#ff8855" }}>
                {fmt(res.combined)}
              </div>
              <div style={{ fontSize: 10, color: C.muted, marginTop: 2 }}>
                GAP ke RM20k: <span style={{ color: gap > 0 ? "#ff8855" : C.accent, fontWeight: 700 }}>{gap > 0 ? `−${fmt(gap)}` : "TERCAPAI ✓"}</span>
              </div>
            </div>
          </div>

          {/* Progress */}
          <div style={{ position: "relative", height: 10, background: "#0c1e30", borderRadius: 5, overflow: "hidden" }}>
            <div style={{ height: "100%", borderRadius: 5, width: `${pct}%`, background: pct >= 100 ? C.accent : `linear-gradient(90deg, #3d9eff ${100 - pct}%, ${C.accent})`, transition: "width .4s" }} />
            {[25, 50, 75].map(m => (
              <div key={m} style={{ position: "absolute", top: 0, left: `${m}%`, width: 1, height: "100%", background: "#1a3050" }} />
            ))}
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 9, color: C.muted, marginTop: 3 }}>
            {["RM0", "RM5k", "RM10k", "RM15k", "RM20k"].map((l, i) => <span key={i}>{l}</span>)}
          </div>
        </div>
      </div>

      {/* ── MAIN ── */}
      <div style={{ maxWidth: 1120, margin: "0 auto", padding: "16px 20px", display: "grid", gridTemplateColumns: "480px 1fr", gap: 16 }}>

        {/* ─────────── LEFT: INPUTS ─────────── */}
        <div>
          {/* SALMAH PERSONAL */}
          {inputSection("◆ SALMAH — PERSONAL GROUP", C.blue, <>
            {pvRow("Personal PV Salmah", "salmah_personal_pv", 3000, 100)}
            {pvRow("Base Group PV (downline non-leader)", "salmah_base_gpv", 25000, 500)}
            <div style={{ fontSize: 10, color: C.muted, marginTop: 6, padding: "6px 8px", background: "#060f1c", borderRadius: 6 }}>
              PGUV (anggaran): <span style={{ color: C.text }}>{Math.round(res.salmah.effGroupPV / PV_UV).toLocaleString()}</span>
              &nbsp;·&nbsp; Rank: <span style={{ color: res.salmah.rank === "Coordinator" ? C.blue : C.warn }}>{res.salmah.rank}</span>
              &nbsp;·&nbsp; FLPC: <span style={{ color: res.salmah.flpc >= 3 ? C.accent : C.warn }}>{res.salmah.flpc}</span>
            </div>
          </>)}

          {/* LEADERS LB1 */}
          {inputSection("◆ LEADER BAWAH SALMAH (LB1 = 5% × GPV)", "#a78bfa", <>
            {[
              ["erni", "Erni Tanjung", "erni_active", "erni_gpv"],
              ["hanniza", "Hanniza Therina", "hanniza_active", "hanniza_gpv"],
              ["fatin", "Fatin Fasihah", "fatin_active", "fatin_gpv"],
            ].map(([, label, ak, gk]) => (
              <div key={ak} style={{ marginBottom: 10, padding: "10px 12px", background: "#060f1c", borderRadius: 8, border: `1px solid ${s[ak] ? "#1a3525" : "#101a28"}` }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: s[ak] ? 8 : 0 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    <div style={{ width: 6, height: 6, borderRadius: "50%", background: s[ak] ? C.accent : "#374151", flexShrink: 0 }} />
                    <span style={{ fontSize: 12, fontWeight: 500 }}>{label}</span>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    <span style={{ fontSize: 10, color: s[ak] ? C.accent : C.muted }}>{s[ak] ? "AKTIF" : "TIDAK AKTIF"}</span>
                    <Toggle checked={s[ak]} onChange={v => up(ak, v)} />
                  </div>
                </div>
                {s[ak] && (
                  <div>
                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, marginBottom: 3 }}>
                      <span style={{ color: C.muted }}>Group PV</span>
                      <span style={{ color: C.accent, fontFamily: "IBM Plex Mono, monospace", fontWeight: 700 }}>{s[gk].toLocaleString()}</span>
                    </div>
                    <Slider val={s[gk]} max={30000} step={500} onChange={v => up(gk, v)} />
                    <div style={{ fontSize: 10, color: C.muted, textAlign: "right", marginTop: 2 }}>
                      LB1 = <span style={{ color: C.accent }}>{fmt(s[gk] * 0.05)}</span>
                    </div>
                  </div>
                )}
              </div>
            ))}

            {/* NEW BL */}
            <div style={{ padding: "10px 12px", background: "#060f1c", borderRadius: 8, border: "1px dashed #1a3525" }}>
              <div style={{ fontSize: 11, color: C.accent, fontWeight: 600, marginBottom: 8 }}>＋ New Business Leader bawah Salmah</div>
              <div style={{ display: "flex", gap: 6, marginBottom: 8 }}>
                {[0, 1, 2, 3].map(n => (
                  <button key={n} onClick={() => up("new_bl_count", n)} style={{ padding: "4px 12px", borderRadius: 6, fontSize: 11, fontWeight: 700, cursor: "pointer", border: `1px solid ${s.new_bl_count === n ? C.accent : C.border}`, background: s.new_bl_count === n ? "#0a3020" : "#0c1a28", color: s.new_bl_count === n ? C.accent : C.muted }}>
                    {n}
                  </button>
                ))}
              </div>
              {s.new_bl_count > 0 && (
                <div>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, marginBottom: 3 }}>
                    <span style={{ color: C.muted }}>Avg GPV tiap BL baru</span>
                    <span style={{ color: C.accent, fontFamily: "IBM Plex Mono, monospace", fontWeight: 700 }}>{s.new_bl_avg_gpv.toLocaleString()}</span>
                  </div>
                  <Slider val={s.new_bl_avg_gpv} min={3000} max={25000} step={500} onChange={v => up("new_bl_avg_gpv", v)} />
                </div>
              )}
            </div>
          </>)}

          {/* SALWA */}
          {inputSection("◆ SALWA BINTI ZAINAL ABIDIN", C.accent, <>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <Badge rank={res.salwa.rank} />
                <span style={{ fontSize: 10, color: C.muted }}>Group UV: {Math.round(s.salwa_gpv / PV_UV).toLocaleString()}</span>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <span style={{ fontSize: 10, color: s.salwa_active ? C.accent : C.muted }}>{s.salwa_active ? "AKTIF" : "TIDAK AKTIF"}</span>
                <Toggle checked={s.salwa_active} onChange={v => up("salwa_active", v)} />
              </div>
            </div>
            {s.salwa_active && <>
              {pvRow("Personal PV Salwa", "salwa_personal_pv", 5000, 100)}
              {pvRow("Group PV Salwa (excl. Najat)", "salwa_gpv", 30000, 500)}
              {s.salwa_gpv / PV_UV < 2500 && (
                <div style={{ fontSize: 10, color: C.danger, marginTop: -6, marginBottom: 6 }}>
                  ⚠ Perlu Group PV ≥ 8,550 untuk kekal BL aktif
                </div>
              )}
            </>}
          </>)}

          {/* NAJAT */}
          {inputSection("◆ NAJAT NABIHAH (2nd Gen Salmah · 1st Gen Salwa)", "#f59e0b", <>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: s.najat_active ? 10 : 0 }}>
              <span style={{ fontSize: 11, color: C.muted }}>Najat GPV</span>
              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <span style={{ fontSize: 10, color: s.najat_active ? "#f59e0b" : C.muted }}>{s.najat_active ? "AKTIF" : "TIDAK AKTIF"}</span>
                <Toggle checked={s.najat_active} onChange={v => up("najat_active", v)} />
              </div>
            </div>
            {s.najat_active && <>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, marginBottom: 3 }}>
                <span style={{ color: C.muted }}>Group PV Najat</span>
                <span style={{ color: "#f59e0b", fontFamily: "IBM Plex Mono, monospace", fontWeight: 700 }}>{s.najat_gpv.toLocaleString()}</span>
              </div>
              <Slider val={s.najat_gpv} max={50000} step={500} onChange={v => up("najat_gpv", v)} color="#f59e0b" />
              <div style={{ display: "flex", gap: 12, fontSize: 10, marginTop: 4 }}>
                <span style={{ color: C.muted }}>LB1 Salwa: <span style={{ color: C.accent }}>{fmt(s.najat_gpv * 0.05)}</span></span>
                <span style={{ color: C.muted }}>LB2 Salmah: <span style={{ color: C.blue }}>{fmt(s.najat_gpv * 0.04)}</span></span>
              </div>
            </>}
          </>)}

          {/* RESET */}
          <button onClick={() => setS({ salmah_personal_pv: 526, salmah_base_gpv: 11619, erni_active: true, erni_gpv: 16070, hanniza_active: true, hanniza_gpv: 8477, fatin_active: false, fatin_gpv: 5000, new_bl_count: 0, new_bl_avg_gpv: 10000, salwa_active: true, salwa_personal_pv: 3128, salwa_gpv: 12270, najat_active: true, najat_gpv: 20070 })}
            style={{ width: "100%", padding: "8px", borderRadius: 8, border: `1px solid ${C.border}`, background: "transparent", color: C.muted, fontSize: 11, cursor: "pointer", letterSpacing: "0.05em" }}>
            ↺ Reset ke Data April 2026
          </button>
        </div>

        {/* ─────────── RIGHT: RESULTS ─────────── */}
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>

          {/* COMBINED GAUGE */}
          <div style={{ background: C.card, border: `2px solid ${pct >= 100 ? C.accent : C.border}`, borderRadius: 14, padding: 20, textAlign: "center" }}>
            <div style={{ fontSize: 10, letterSpacing: "0.2em", color: C.muted, marginBottom: 4 }}>JUMLAH GABUNGAN</div>
            <div style={{ fontSize: 52, fontFamily: "IBM Plex Mono, monospace", fontWeight: 700, color: pct >= 100 ? C.accent : pct >= 60 ? C.warn : "#ff8855", lineHeight: 1 }}>
              {fmt(res.combined)}
            </div>
            <div style={{ fontSize: 12, color: C.muted, marginTop: 6 }}>Sasaran: <strong style={{ color: C.text }}>RM 20,000</strong> · Pencapaian: <strong style={{ color: pct >= 100 ? C.accent : C.warn }}>{pct.toFixed(1)}%</strong></div>

            {/* Split bar */}
            <div style={{ display: "flex", gap: 2, marginTop: 14, borderRadius: 4, overflow: "hidden", height: 6 }}>
              <div style={{ width: `${(res.salmah.total / Math.max(res.combined, 1)) * 100}%`, background: C.blue, transition: "width .3s" }} />
              <div style={{ flex: 1, background: C.accent }} />
            </div>
            <div style={{ display: "flex", justifyContent: "space-around", fontSize: 11, marginTop: 5 }}>
              <span style={{ color: C.blue }}>Salmah: {fmt(res.salmah.total)}</span>
              <span style={{ color: C.accent }}>Salwa: {fmt(res.salwa.total)}</span>
            </div>
          </div>

          {/* SALMAH BREAKDOWN */}
          <div style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: 12, padding: 16 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <span style={{ fontSize: 12, fontWeight: 700, color: C.blue }}>SALMAH</span>
                <Badge rank={res.salmah.rank} />
              </div>
              <span style={{ fontSize: 10, color: C.muted }}>FLPC {res.salmah.flpc} {res.salmah.cibOn ? "· CIB ✓" : ""}</span>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
              <Row label="Personal Sales (PS)" val={res.salmah.ps} />
              <Row label="Net Personal Bonus (NPB)" val={res.salmah.npb} />
              <Row label="Leadership Bonus 1 (LB1)" val={res.salmah.lb1} />
              <Row label="Leadership Bonus 2 (LB2 · Najat)" val={res.salmah.lb2} />
              <Row label="Car Subsidy (CAR)" val={res.salmah.car} />
              <Row label="Infinity Bonus / CIB (0.5% org PV)" val={res.salmah.cib} />
              <div style={{ borderTop: `1px solid ${C.border}`, marginTop: 6, paddingTop: 6, display: "flex", justifyContent: "space-between" }}>
                <span style={{ fontSize: 13, fontWeight: 700, color: C.blue }}>JUMLAH SALMAH</span>
                <span style={{ fontSize: 16, fontFamily: "IBM Plex Mono, monospace", fontWeight: 700, color: C.blue }}>{fmt(res.salmah.total)}</span>
              </div>
            </div>
          </div>

          {/* SALWA BREAKDOWN */}
          <div style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: 12, padding: 16 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <span style={{ fontSize: 12, fontWeight: 700, color: C.accent }}>SALWA</span>
                <Badge rank={res.salwa.rank} />
              </div>
              <span style={{ fontSize: 10, color: C.muted }}>Group UV: {Math.round(s.salwa_gpv / PV_UV).toLocaleString()}</span>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
              <Row label="Personal Sales (PS)" val={res.salwa.ps} />
              <Row label="Net Personal Bonus (NPB)" val={res.salwa.npb} />
              <Row label="Leadership Bonus 1 · Najat (LB1)" val={res.salwa.lb1} />
              <Row label="Car Subsidy (CAR)" val={res.salwa.car} />
              <div style={{ borderTop: `1px solid ${C.border}`, marginTop: 6, paddingTop: 6, display: "flex", justifyContent: "space-between" }}>
                <span style={{ fontSize: 13, fontWeight: 700, color: C.accent }}>JUMLAH SALWA</span>
                <span style={{ fontSize: 16, fontFamily: "IBM Plex Mono, monospace", fontWeight: 700, color: C.accent }}>{fmt(res.salwa.total)}</span>
              </div>
            </div>
          </div>

          {/* LEVER ANALYSIS */}
          <div style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: 12, padding: 16 }}>
            <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: "0.1em", color: C.warn, marginBottom: 10 }}>⚡ LEVER PALING BERIMPAK (What-If)</div>
            {lv.length === 0 ? (
              <div style={{ fontSize: 11, color: C.accent, textAlign: "center", padding: 8 }}>🎯 Semua lever utama sudah aktif!</div>
            ) : lv.map((l, i) => (
              <div key={i} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "6px 8px", borderRadius: 6, background: "#060f1c", marginBottom: 4 }}>
                <div>
                  <div style={{ fontSize: 11, color: C.text }}>{l.label}</div>
                  <div style={{ fontSize: 10, color: C.muted }}>Gabungan jadi: {fmt(l.combined)}</div>
                </div>
                <span style={{ fontSize: 13, fontFamily: "IBM Plex Mono, monospace", fontWeight: 700, color: C.warn, flexShrink: 0 }}>+{fmt(l.delta)}</span>
              </div>
            ))}
          </div>

          {/* BASELINE COMPARISON */}
          <div style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: 12, padding: 16 }}>
            <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: "0.1em", color: C.muted, marginBottom: 10 }}>📊 PERBANDINGAN DATA SEBENAR</div>
            {[
              { label: "Mac 2026 (Salwa jatuh ke Distributor)", val: 5628, note: "Salwa: RM631" },
              { label: "April 2026 (bulan terbaik)", val: 9325, note: "Salmah: RM5,527 · Salwa: RM3,798", best: true },
              { label: "Mei 2026 (Hanniza gugur)", val: 7574, note: "Salmah: RM4,175 · Salwa: RM3,399" },
              { label: "Projection semasa ↑", val: res.combined, note: `Salmah: ${fmt(res.salmah.total)} · Salwa: ${fmt(res.salwa.total)}`, current: true },
            ].map((r, i) => (
              <div key={i} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "6px 8px", borderRadius: 6, background: r.current ? "#051810" : r.best ? "#06100c" : "#060f1c", marginBottom: 3, border: r.current ? `1px solid #0d3020` : "1px solid transparent" }}>
                <div>
                  <div style={{ fontSize: 11, color: r.current ? C.accent : r.best ? "#5fd48f" : C.muted }}>{r.label}</div>
                  <div style={{ fontSize: 9, color: "#374151" }}>{r.note}</div>
                </div>
                <span style={{ fontSize: 13, fontFamily: "IBM Plex Mono, monospace", fontWeight: 700, color: r.current ? C.accent : r.best ? "#5fd48f" : C.text }}>{fmt(r.val)}</span>
              </div>
            ))}
            <div style={{ marginTop: 8, padding: "8px 10px", background: "#050d1a", borderRadius: 6, fontSize: 10, color: C.muted, lineHeight: 1.5 }}>
              <strong style={{ color: C.warn }}>Nota:</strong> Formula disahkan dari statement sebenar Mac–Mei 2026. NPB Salmah ≈ 10.5% · NPB Salwa ≈ 16% · LB1 = 5% · LB2 = 4% · CAR = RM30/1k PV · CIB = 0.5% org PV (hanya Coordinator)
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
