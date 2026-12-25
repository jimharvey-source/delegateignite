import { useState, useEffect, useId, useRef } from "react";
import ToolShell from "./ToolShell.jsx";
import SignInModal from "./SignInModal.jsx";

// The way back to the app, from the header and from the end of every result.
const DASHBOARD_URL = "https://app.management-ignition.com/";
// Delegate Ignite is not sold on its own. Subscriptions and access codes live in the app.
const SUBSCRIBE_URL = "https://app.management-ignition.com/account";
// PDF file names: tool, person, then what the work is about, so a saved file says what it is.
const pdfName = (...parts) => parts
  .map(s => String(s || "").replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 60).trim())
  .filter(Boolean).join(" - ") + ".pdf";

import {
  createSuiteClient,
  personIdFromUrl,
  loadPerson,
  hasSuiteAccess,
  saveToolSession,
  parseSharpened,
  findPersonByName,
  createPerson,
  personRecordUrl,
  splitName,
  openNextTool,
  clearChainFromUrl,
  sourceSessionIdFromUrl,
  loadSourceSession,
  carriedFrom,
  fromLine,
  threadIdFromUrl,
} from "./mi-session.js";

const supabase = createSuiteClient({
  url: "https://fdiitxhgfytvlbtokbok.supabase.co",
  anonKey: "sb_publishable_JQMFDaTz5g-2ZlitosUTeA_C9B48-Lc",
});

// The blue look, 8 December 2026. The page is styled by class in tool.css.
// These values are passed to the shared SignInModal, which styles itself inline.
const COLORS = { navy: "#1A2233", muted: "#4A5568", text: "#1A2233", border: "#CFD8E3", white: "#ffffff", red: "#B3261E" };

// Names arrive as typed. "joyce adams" shows as "Joyce Adams". Display only.
const displayName = (s) => String(s || "").trim().split(/\s+/).map(w => w ? w.charAt(0).toUpperCase() + w.slice(1) : w).join(" ");

const FONT = { sans: 'Lato, -apple-system, "Segoe UI", Helvetica, Arial, sans-serif' };
const SHADOW = "0 18px 44px -24px rgba(11,27,51,0.45)";

const LEVEL_DESCRIPTIONS = [
  { level: 1, label: "Follow precisely", desc: "Do exactly what I say" },
  { level: 2, label: "Report back", desc: "Look into this, I'll decide" },
  { level: 3, label: "Decide together", desc: "We'll assess the situation jointly" },
  { level: 4, label: "Tell me what help you need", desc: "Assess and we'll decide together" },
  { level: 5, label: "Recommend a course of action", desc: "Give me options, I'll approve" },
  { level: 6, label: "Decide and wait", desc: "Decide, tell me, wait for go-ahead" },
  { level: 7, label: "Decide and act unless told no", desc: "Proceed unless I intervene" },
  { level: 8, label: "Act and report", desc: "Do it, then tell me what happened" },
  { level: 9, label: "Act independently", desc: "Decide and act, no check-in needed" },
  { level: 10, label: "Full ownership", desc: "This is your area of responsibility" },
];

const FREE_LIMIT = 3;

// ── Cadence matrix ──────────────────────────────────────────────────────────
function getCadenceGuidance(complexity, importance, skillLevel, confidenceLevel) {
  const highTask = (complexity === "Complex" || importance === "High");
  const medTask = (complexity === "Moderate" || importance === "Medium");
  const lowSkill = skillLevel === "Low";
  const medSkill = skillLevel === "Medium";
  const highSkill = skillLevel === "High";
  const lowConf = confidenceLevel === "Low";
  const medConf = confidenceLevel === "Medium";
  const highConf = confidenceLevel === "High";

  if (highTask && highSkill && highConf) {
    return {
      frequency: "Weekly structured check-in",
      format: "Brief written update from the delegatee, followed by a 15-minute conversation",
      rationale: "Even highly capable people benefit from regular contact on high-stakes work. Regular contact shows active interest. It protects them, keeps you informed, and signals that the task matters.",
      managerNote: "Schedule a weekly 15-minute check-in from the outset. Ask for a brief written update beforehand covering: progress, any blockers, and anything they'd like input on. Keep the conversation focused and forward-looking. Resist the urge to skip these when things seem to be going well: consistency is part of the signal.",
      delegateeNote: "I'd like us to have a brief weekly check-in: 15 minutes, with a short written update from you beforehand. This isn't about monitoring your progress. It's because this task matters and I want to stay close to it with you. Please cover: where you're up to, anything that's slowing you down, and anything you'd value my input on.",
    };
  }
  if (highTask && highSkill && medConf) {
    return {
      frequency: "Weekly check-in with mid-week availability",
      format: "Structured weekly conversation plus an open door for ad hoc contact",
      rationale: "Good skill but some confidence uncertainty on a high-stakes task. Regular contact keeps them anchored and gives you early sight of any hesitation before it becomes a problem.",
      managerNote: "Hold a weekly check-in and make it clear you're available between sessions if something comes up. Watch for signs of hesitation: not failure, just uncertainty. Your job here is as much encouragement as guidance. Don't wait for them to come to you; check in proactively if you sense they're stalling.",
      delegateeNote: "Let's keep a weekly check-in in the diary. I'm also available between sessions, if something comes up that you'd like to talk through, don't wait. This is important work and I'd rather hear about a concern early than late.",
    };
  }
  if (highTask && (medSkill || lowSkill) && highConf) {
    return {
      frequency: "Twice weekly",
      format: "Short structured conversation focused on decisions and blockers",
      rationale: "Confidence is good but skill gaps on a complex or important task create real risk. Frequent short check-ins catch errors before they compound and build the skill as the work progresses.",
      managerNote: "Two short check-ins per week: 20 minutes each. Focus on the decisions they're facing, not just what's been done. Ask: what options are you considering? What would you do and why? This builds judgement in real time, not just task completion. Keep notes: you're coaching as well as managing.",
      delegateeNote: "Given the complexity here, I'd like us to check in twice a week: short sessions, around 20 minutes. I want to hear about the decisions you're facing, not just the progress you've made. Come with options, not just questions, and we'll work through them together.",
    };
  }
  if (highTask && (medSkill || lowSkill) && (medConf || lowConf)) {
    return {
      frequency: "Every 2–3 days",
      format: "Structured coaching conversation with written notes or action log",
      rationale: "High task stakes combined with developing skill and lower confidence: this person needs active coaching, not just oversight. Frequent contact prevents drift and builds both capability and belief.",
      managerNote: "Check in every 2–3 days, minimum. Use a simple action log so you both have a shared record of what's been agreed. Each session: review what's been done, explore what's coming up, agree the next steps. Be specific. Vague encouragement doesn't help someone who's genuinely unsure: clear guidance does. This is your most active coaching scenario.",
      delegateeNote: "I'd like us to check in every couple of days on this one. It's a significant task and I want to make sure you have everything you need as it unfolds. Please keep a brief log of what you're working on and any questions as they arise: bring that to each session. I'm invested in you getting this right.",
    };
  }
  if (medTask && highSkill && highConf) {
    return {
      frequency: "Fortnightly review",
      format: "Brief written update at the halfway point, conversation at completion",
      rationale: "Capable, confident person on a moderate task. Light touch is appropriate. A midpoint update keeps you informed without suggesting you don't trust them.",
      managerNote: "Ask for a brief written update at the halfway point: three or four sentences is enough. Then a conversation when the work is done. Don't over-engineer the oversight on this one. If something significant changes, you'd expect them to flag it without being asked.",
      delegateeNote: "I'd like a brief written update halfway through, just to keep me in the picture. Then let's talk when it's done. I'm not hovering on this one; I trust your judgement. If anything significant shifts, just let me know.",
    };
  }
  if (medTask && (medSkill || highSkill) && (medConf || highConf)) {
    return {
      frequency: "Weekly light-touch check-in",
      format: "Informal conversation or brief written update: their choice",
      rationale: "Reasonably capable and confident on a moderate task. Weekly contact keeps you visible and available without implying a lack of trust.",
      managerNote: "A weekly check-in is enough here: keep it light. Let them choose the format: a quick message or a short conversation. Your job is availability and awareness, not close management. Ask one good question each time: what's the thing most likely to slow this down?",
      delegateeNote: "Let's keep a light weekly check-in: a short message or a quick conversation, whichever works better for you. I want to be available if you need me, but I'm not going to be watching over your shoulder. If you hit something you'd like to talk through, just come and find me.",
    };
  }
  if (medTask && (lowSkill || lowConf)) {
    return {
      frequency: "Weekly structured check-in",
      format: "Structured conversation with agreed action points",
      rationale: "Skill or confidence gaps on a moderate task. Regular structured contact builds competence and keeps the work on track. This isn't surveillance: it's investment.",
      managerNote: "A weekly structured check-in with agreed actions at the end of each session. Come prepared with a question or two: don't just ask 'how's it going?' Ask: what's the next decision you need to make? What would help? Keep the sessions short and purposeful. This person is developing, and how you show up in these conversations shapes how fast that happens.",
      delegateeNote: "Let's meet weekly to review progress and agree next steps. Come with an update and any questions: I'll come with support and any input you need. These sessions are there to help you, not to check up on you. The more honest you are about what you're finding difficult, the more useful I can be.",
    };
  }
  if (!highTask && !medTask) {
    return {
      frequency: "At completion",
      format: "Brief verbal or written update when the task is done",
      rationale: "Low complexity and importance. Checking in during the task would be disproportionate. A completion update is enough to close the loop and acknowledge the work.",
      managerNote: "No scheduled check-ins needed. Ask for a brief update when it's done: what happened, any issues worth noting. If they want to flag something in the meantime, the door is open. Don't manufacture oversight for a task that doesn't need it.",
      delegateeNote: "No need to check in while you're working on this, just let me know when it's done and give me a brief summary of what happened. If anything comes up that you think I should know about, feel free to flag it, but otherwise it's yours to get on with.",
    };
  }
  return {
    frequency: "Weekly check-in",
    format: "Short conversation or written update",
    rationale: "Regular light-touch contact keeps the work visible and the delegatee supported without implying close management.",
    managerNote: "A weekly check-in: short and purposeful. Ask what's going well and what's getting in the way. Stay available between sessions for anything time-sensitive.",
    delegateeNote: "Let's keep a weekly check-in in place. Keep it brief: progress, blockers, anything you need from me. I'm available between sessions if something comes up.",
  };
}

// ── ICS calendar generator ──────────────────────────────────────────────────
function generateICS({ taskTitle, delegateeName, managerName, cadence }) {
  const freq = cadence.frequency.toLowerCase();
  let rrule = "";
  let durationMins = 30;
  if (freq.includes("every 2") || freq.includes("2–3 days") || freq.includes("2-3 days")) {
    rrule = "RRULE:FREQ=DAILY;INTERVAL=2"; durationMins = 20;
  } else if (freq.includes("twice")) {
    rrule = "RRULE:FREQ=WEEKLY;BYDAY=MO,TH"; durationMins = 20;
  } else if (freq.includes("fortnightly")) {
    rrule = "RRULE:FREQ=WEEKLY;INTERVAL=2"; durationMins = 30;
  } else if (freq.includes("weekly")) {
    rrule = "RRULE:FREQ=WEEKLY"; durationMins = 15;
  } else {
    rrule = "RRULE:FREQ=WEEKLY"; durationMins = 15;
  }
  const now = new Date();
  const start = new Date(now);
  start.setDate(now.getDate() + 1);
  const day = start.getDay();
  if (day === 0) start.setDate(start.getDate() + 1);
  if (day === 6) start.setDate(start.getDate() + 2);
  start.setHours(9, 0, 0, 0);
  const end = new Date(start.getTime() + durationMins * 60 * 1000);
  const pad = (n) => String(n).padStart(2, "0");
  const fmt = (d) => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}T${pad(d.getHours())}${pad(d.getMinutes())}00`;
  const uid = `delegateignite-${Date.now()}@themessagebusiness.com`;
  const summary = `Check-in: ${taskTitle} with ${delegateeName}`;
  const description = cadence.managerNote.replace(/\n/g, "\\n").replace(/,/g, "\\,");
  const lines = [
    "BEGIN:VCALENDAR", "VERSION:2.0",
    "PRODID:-//The Message Business//DelegateIgnite//EN",
    "CALSCALE:GREGORIAN", "METHOD:PUBLISH", "BEGIN:VEVENT",
    `UID:${uid}`, `SUMMARY:${summary}`,
    `DTSTART:${fmt(start)}`, `DTEND:${fmt(end)}`,
    `DESCRIPTION:${description}`,
    `ORGANIZER;CN=${managerName}:mailto:organizer@delegateignite.app`,
    rrule ? rrule : null, "STATUS:CONFIRMED",
    "BEGIN:VALARM", "TRIGGER:-PT15M", "ACTION:DISPLAY", "DESCRIPTION:Reminder", "END:VALARM",
    "END:VEVENT", "END:VCALENDAR",
  ].filter(Boolean).join("\r\n");
  const blob = new Blob([lines], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `delegateignite-checkins-${delegateeName.replace(/\s+/g, "-").toLowerCase()}.ics`;
  document.body.appendChild(a); a.click();
  document.body.removeChild(a); URL.revokeObjectURL(url);
}

// ── localStorage helpers (free users) ──────────────────────────────────────
function getUsageCount() { try { return parseInt(localStorage.getItem("di_usage") || "0"); } catch { return 0; } }
function incrementUsage() { try { localStorage.setItem("di_usage", String(getUsageCount() + 1)); } catch {} }
function getSavedDelegations() { try { return JSON.parse(localStorage.getItem("di_saved") || "[]"); } catch { return []; } }
function saveLocalDelegation(data) {
  try {
    const saved = getSavedDelegations();
    saved.unshift({ ...data, id: Date.now(), date: new Date().toLocaleDateString("en-GB") });
    localStorage.setItem("di_saved", JSON.stringify(saved.slice(0, 20)));
  } catch {}
}

// ── UI Components ───────────────────────────────────────────────────────────
function CadenceCard({ cadence, taskTitle, delegateeName, managerName }) {
  if (!cadence) return null;
  const canSchedule = !cadence.frequency.toLowerCase().includes("completion");
  return (
    <div className="mi-cadence">
      <p className="mi-label">Recommended cadence</p>
      <h3 className="mi-h3">{cadence.frequency}</h3>
      <p className="mi-text" style={{ marginTop: 10 }}><strong>Format:</strong> {cadence.format}</p>
      <p className="mi-text" style={{ marginTop: 8 }}>{cadence.rationale}</p>
      {canSchedule && (
        <button type="button" className="mi-btn on-navy" style={{ marginTop: 16 }} onClick={() => generateICS({ taskTitle, delegateeName, managerName, cadence })}>Add to calendar</button>
      )}
    </div>
  );
}

// ── The notices (chain step 5) ───────────────────────────────────────────────
// Two contradictions the record can see, said once, under the level, in Jim's
// approved words. The model composes none of this. A choice is saved with the
// session and counted nowhere.
const NOTICE_LEVEL_SENTENCE = {
  1: (n) => `Level 1 means ${n} does exactly what you say.`,
  2: (n) => `Level 2 means ${n} looks into it and you decide.`,
  3: () => "Level 3 means you decide together.",
  4: (n) => `Level 4 means ${n} tells you what help they need, then you decide together.`,
};
function stretchNoticeWords(first, level) {
  return `You set ${first} a stretch goal. ${NOTICE_LEVEL_SENTENCE[level](first)} The goal needs to give ${first} the responsibility to decide, or to recommend to you.`;
}
const NEGLECT_WORDS = "Low challenge with high support is comfortable. It's also a slow form of neglect: you're taking good care of someone while doing nothing to help them get better.";

function Notice({ notice, onKeep, onChange }) {
  return (
    <div role="note" className="mi-ask">
      <p className="mi-text" style={{ fontSize: 17 }}>
        {notice.text}
        {notice.source && <span> From <em>{notice.source}</em>.</span>}
      </p>
      <div className="mi-row" style={{ marginTop: 16 }}>
        <button type="button" className="mi-btn" onClick={onChange}>Change the level</button>
        <button type="button" className="mi-btn ghost" onClick={onKeep}>Keep it</button>
      </div>
    </div>
  );
}

function LevelPicker({ current, onPick, onCancel }) {
  return (
    <div className="mi-panel">
      <h3 className="mi-h3">Choose the level</h3>
      <p className="mi-text" style={{ margin: "6px 0 16px" }}>Your notes and the briefing note are written again at the level you choose.</p>
      <div className="level-pick">
        {LEVEL_DESCRIPTIONS.map((l) => (
          <button type="button" key={l.level} className="mi-choice" onClick={() => onPick(l.level)} aria-pressed={l.level === current}>
            {l.level}: {l.label}
          </button>
        ))}
      </div>
      <button type="button" className="mi-btn ghost" style={{ marginTop: 16 }} onClick={onCancel}>Cancel</button>
    </div>
  );
}

function LevelMeter({ level, reason, onChange }) {
  if (!level) return null;
  const lvl = parseInt(level);
  const info = LEVEL_DESCRIPTIONS[lvl - 1];
  return (
    <section className="mi-navy">
      <p className="mi-label" style={{ margin: 0 }}>Delegation level</p>
      <h3 className="mi-level"><strong>Level {lvl}</strong> <span>{info?.label}</span></h3>
      <div className="mi-scale" role="img" aria-label={`Scale from 1 to 10. Level ${lvl} is chosen.`}>
        {LEVEL_DESCRIPTIONS.map((l) => <span key={l.level} className={l.level === lvl ? "on" : undefined}>{l.level}</span>)}
      </div>
      <div className="mi-scale-ends" aria-hidden="true"><span>{LEVEL_DESCRIPTIONS[0].label}</span><span>{LEVEL_DESCRIPTIONS[9].label}</span></div>
      <p className="mi-text" style={{ marginTop: 20, fontSize: 17 }}>{info?.desc}</p>
      {reason && (
        <div style={{ marginTop: 18 }}>
          <p className="mi-label" style={{ margin: "0 0 4px" }}>Why this level</p>
          <p className="mi-text" style={{ fontSize: 17, maxWidth: 820 }}>{reason}</p>
        </div>
      )}
      {onChange && <button type="button" className="mi-btn on-navy" style={{ marginTop: 22 }} onClick={onChange}>Change the level</button>}
    </section>
  );
}

// The two outputs. `kind` sets the ground: white for the note to send, navy for the manager's own.
function OutputBox({ kind, label, title, shareTitle, content, children }) {
  const [copied, setCopied] = useState(false);
  const [text, setText] = useState(content);
  useEffect(() => { setText(content); }, [content]);
  const copy = () => { navigator.clipboard.writeText(text).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); }); };
  const emailIt = () => {
    const subject = encodeURIComponent(`Delegate Ignite: ${shareTitle}`);
    const body = encodeURIComponent(text);
    const link = document.createElement("a");
    link.href = `mailto:?subject=${subject}&body=${body}`;
    link.target = "_blank";
    document.body.appendChild(link); link.click(); document.body.removeChild(link);
  };
  const shareIt = async () => { if (navigator.share) { try { await navigator.share({ title: `Delegate Ignite: ${shareTitle}`, text }); } catch { emailIt(); } } else { emailIt(); } };
  const btn = kind === "private" ? "mi-btn on-navy" : "mi-btn";
  return (
    <section className={kind === "private" ? "mi-private" : "mi-send"}>
      <p className="mi-label" style={{ margin: 0 }}>{label}</p>
      <h3 className="mi-h2" style={{ marginTop: 8 }}>{title}</h3>
      <textarea className="mi-out" aria-label={shareTitle} value={text} onChange={e => setText(e.target.value)} />
      <div className="mi-row">
        <button type="button" className={btn} onClick={copy}>{copied ? "Copied" : "Copy"}</button>
        <button type="button" className={kind === "private" ? btn : "mi-btn ghost"} onClick={shareIt}>Share</button>
      </div>
      {children}
    </section>
  );
}

function TextField({ label, ariaLabel, value, onChange, placeholder, multiline, required }) {
  const id = useId();
  const field = { id, value, onChange: e => onChange(e.target.value), placeholder, "aria-label": ariaLabel };
  return (
    <div className="mi-field">
      {label && <label className="mi-label" htmlFor={id}>{label}{required && <span className="mi-req"> *</span>}</label>}
      {multiline ? <textarea rows={3} {...field} /> : <input type="text" {...field} />}
    </div>
  );
}

function ToggleGroup({ label, value, onChange, options }) {
  return (
    <fieldset className="mi-choices">
      <legend className="mi-label">{label}</legend>
      <div>
        {options.map(o => (
          <button type="button" key={o.value} className="mi-choice" onClick={() => onChange(o.value)} aria-pressed={value === o.value}>{o.label}</button>
        ))}
      </div>
    </fieldset>
  );
}

function StepHead({ n, children }) {
  return <div className="mi-step-head"><span className="mi-step-n" aria-hidden="true">{n}</span><h2 className="mi-h2">{children}</h2></div>;
}

function UpgradeModal({ onClose, triggered }) {
  const heading = triggered === "limit" ? `You have used your ${FREE_LIMIT} free delegations`
    : triggered === "pdf" ? "The branded PDF comes with a subscription"
    : "Delegate Ignite is part of Management Ignition";
  return (
    <div role="dialog" aria-modal="true" aria-label={heading} className="mi-veil">
      <div className="mi-dialog">
        <h2 className="mi-h2">{heading}</h2>
        <p className="mi-text">One Management Ignition subscription opens all five tools, with a record for each person on your team and every guide as a branded PDF. If you have an access code, enter it on the same page.</p>
        <div className="mi-row">
          <a href={SUBSCRIBE_URL} target="_blank" rel="noreferrer" className="mi-btn">See subscription options</a>
          <button type="button" className="mi-btn ghost" onClick={onClose}>Maybe later</button>
        </div>
      </div>
    </div>
  );
}

function HistoryPanel({ items, error, onClose }) {
  return (
    <div className="mi-veil side">
      <div className="mi-drawer" role="dialog" aria-modal="true" aria-label="Saved delegations">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 20 }}>
          <h3 className="mi-h2">Saved delegations</h3>
          <button type="button" className="mi-close" aria-label="Close" onClick={onClose}>×</button>
        </div>
        {error && <p role="alert" className="mi-error">{error}</p>}
        {items.length === 0 ? !error && (
          <p className="mi-text">No saved delegations yet.</p>
        ) : items.map(item => (
          <div key={item.id} className="mi-item">
            <div style={{ display: "flex", justifyContent: "space-between", gap: 12 }}>
              <strong>{item.task_title || item.taskTitle || "Untitled task"}</strong>
              <span className="mi-small">{item.date || new Date(item.created_at).toLocaleDateString("en-GB")}</span>
            </div>
            <p className="mi-small" style={{ margin: "4px 0 8px" }}>{item.managerName} → {item.delegatee_name || item.delegateeName}</p>
            {item.delegation_level || item.delegationLevel ? <span className="mi-tag">Level {item.delegation_level || item.delegationLevel}</span> : null}
          </div>
        ))}
      </div>
    </div>
  );
}

// ── Main component ──────────────────────────────────────────────────────────
export default function DelegateIgnite() {
  const [form, setForm] = useState({
    managerName: "", delegateeName: "", taskTitle: "", taskDescription: "",
    outcomes: "", deadline: "", complexity: "", importance: "",
    skillLevel: "", confidenceLevel: "", personalReason: "", saveLocally: false,
  });
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [showUpgrade, setShowUpgrade] = useState(false);
  const [upgradeTrigger, setUpgradeTrigger] = useState("manual");
  const [showHistory, setShowHistory] = useState(false);
  const [showAuth, setShowAuth] = useState(false);
  const [usageCount, setUsageCount] = useState(getUsageCount());
  const [history, setHistory] = useState(getSavedDelegations());
  const [historyError, setHistoryError] = useState("");
  // Access has one source: the signed-in account's subscription, read below.
  const [isPro, setIsPro] = useState(false);
  const [user, setUser] = useState(null);
  const [goalCheck, setGoalCheck] = useState(null);
  const [sharpenedGoal, setSharpenedGoal] = useState("");
  const [goalAccepted, setGoalAccepted] = useState(false);
  const [cadence, setCadence] = useState(null);
  const [person, setPerson] = useState(null);
  const [saveState, setSaveState] = useState("idle");
  // The saved session, kept so the hand-over never saves twice.
  const [savedSession, setSavedSession] = useState(null);
  const [handOverState, setHandOverState] = useState("idle");
  // What the last tool handed over, shown exactly as the manager wrote it.
  const [carried, setCarried] = useState(null);
  const [carryError, setCarryError] = useState("");
  // Notices shown on this page, with the manager's answer, saved with the session.
  const [notices, setNotices] = useState([]);
  const [noticeOpen, setNoticeOpen] = useState(null);
  const [showPicker, setShowPicker] = useState(false);
  // Started in the tool rather than from the app: is this person already on the team?
  const [teamMatch, setTeamMatch] = useState(null);
  const [addedPerson, setAddedPerson] = useState(null);
  const resultsRef = useRef(null);
  // A subscriber saves to the person's record, with the button under the result.
  const savesToRecord = Boolean(user && isPro);
  const f = (k) => (v) => setForm(p => ({ ...p, [k]: v }));

  // Auth listener
  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session?.user) {
        setUser(session.user);
      }
    });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session?.user) {
        setUser(session.user);
      } else {
        setUser(null);
      }
    });
    return () => subscription.unsubscribe();
  }, []);

  // The suite. Who is signed in, do they have access, and which person are
  // they working on. Entitlement is one call now, replacing the di_pro flag.
  useEffect(() => {
    if (!user) { setPerson(null); setIsPro(false); return; }
    let cancelled = false;

    (async () => {
      const paid = await hasSuiteAccess(supabase);
      if (!cancelled && paid) setIsPro(true);

      // A hand-over: load the session it came from and carry what was decided.
      const fromId = sourceSessionIdFromUrl();
      if (fromId) {
        const { session: src, error: srcError } = await loadSourceSession(supabase, fromId);
        if (cancelled) return;
        if (srcError || !src) {
          setCarryError("The work this came from could not be loaded, so nothing was carried over.");
        } else {
          const c = carriedFrom(src);
          setCarried({ ...c, from: src });
          setForm(prev => ({ ...prev, skillLevel: prev.skillLevel || c.skill, confidenceLevel: prev.confidenceLevel || c.confidence }));
        }
      }

      const p = await loadPerson(supabase, personIdFromUrl());
      if (cancelled || !p) return;
      setPerson(p);

      // Pre-fill from the person record, without overwriting anything the
      // manager has already typed.
      setForm(prev => ({
        ...prev,
        delegateeName: prev.delegateeName
          || [p.first_name, p.last_name].filter(Boolean).join(" "),
        personalReason: prev.personalReason
          || [p.motivation, p.strengths].filter(Boolean).join(" "),
      }));
    })();

    return () => { cancelled = true; };
  }, [user]);

  // Earlier versions kept a Pro flag in the browser. It no longer counts for anything.
  useEffect(() => { try { localStorage.removeItem("di_pro"); } catch {} }, []);

  // History: what this browser saved and, for a signed-in manager, the delegations on their
  // record. Read as the manager, so the database returns their own rows and nobody else's.
  const openHistory = async () => {
    setHistoryError("");
    setHistory(getSavedDelegations());
    setShowHistory(true);
    if (!user) return;
    const { data, error: readError } = await supabase.schema("app").from("sessions")
      .select("id, title, occurred_at, managerName:inputs->>managerName, delegateeName:inputs->>delegateeName, delegationLevel:outputs->>delegationLevel")
      .eq("tool", "delegate").order("occurred_at", { ascending: false }).limit(20);
    if (readError) {
      console.error("History could not be read:", readError.message);
      setHistoryError("Your saved delegations could not be loaded. Close this and try again.");
      return;
    }
    const onRecord = data.map((x) => ({ ...x, taskTitle: x.title, created_at: x.occurred_at }));
    setHistory([...onRecord, ...getSavedDelegations()]);
  };

  // Cadence
  useEffect(() => {
    if (form.complexity && form.importance && form.skillLevel && form.confidenceLevel) {
      setCadence(getCadenceGuidance(form.complexity, form.importance, form.skillLevel, form.confidenceLevel));
    } else { setCadence(null); }
  }, [form.complexity, form.importance, form.skillLevel, form.confidenceLevel]);

  const validate = () => {
    if (!form.managerName.trim()) return "Manager name is required.";
    if (!form.delegateeName.trim()) return "Delegatee name is required.";
    if (!form.taskTitle.trim()) return "Task title is required.";
    if (!form.taskDescription.trim()) return "Task description is required.";
    if (!form.complexity) return "Please select task complexity.";
    if (!form.importance) return "Please select task importance.";
    if (!form.skillLevel) return "Please select delegatee skill level.";
    if (!form.confidenceLevel) return "Please select delegatee confidence level.";
    return null;
  };

  const buildCheckPrompt = () => {
    const capitaliseName = (name) => name.trim().split(" ").map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");
    return `
You are reviewing a manager's task description before they generate a delegation guide.

TASK TITLE: ${form.taskTitle}
TASK DESCRIPTION: ${form.taskDescription}
REQUIRED OUTCOMES: ${form.outcomes || "Not specified"}

Your job is to decide whether the goal is specific enough to produce useful delegation guidance.

A goal is TOO VAGUE if:
- It describes activity rather than outcome ("manage the project" / "handle the client")
- It has no measurable success criteria
- It could apply to almost any task or person
- It leaves the delegatee unclear on what "done" looks like

A goal is SPECIFIC ENOUGH if:
- It describes a clear outcome or deliverable
- It has at least some indication of what success looks like
- It is scoped enough to act on

Respond in EXACTLY this format: no other text:

STATUS: [PASS or FAIL]
REASON: [One plain sentence explaining why it passes or fails. If PASS, say so briefly.]
SHARPENED: [If FAIL, rewrite the task description as a specific, outcome-focused version. If PASS, repeat the original description unchanged. Give it as a single short paragraph and write nothing after it.]
`;;
  }

  const buildPrompt = (descriptionToUse, fixedLevel = null) => {
    const capitaliseName = (name) => name.trim().split(' ').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
    const managerNameCapped = capitaliseName(form.managerName);
    const delegateeNameCapped = capitaliseName(form.delegateeName);
    const delegateeFirstName = capitaliseName(form.delegateeName).split(' ')[0];
    const managerFirstName = capitaliseName(form.managerName).split(' ')[0];
    const c = getCadenceGuidance(form.complexity, form.importance, form.skillLevel, form.confidenceLevel);
    return `
You are an expert delegation coach. Generate detailed, practical delegation guidance using the framework below.

INPUTS:
- Manager: ${managerNameCapped}
- Delegatee: ${delegateeNameCapped}
- Task: ${form.taskTitle}
- Description: ${descriptionToUse}
- Required outcomes: ${form.outcomes || "Not specified"}
- Deadline: ${form.deadline || "Not specified"}
- Task complexity: ${form.complexity}
- Task importance: ${form.importance}
- Delegatee skill level: ${form.skillLevel}
- Delegatee confidence level: ${form.confidenceLevel}
- Personal reason for choosing this person (optional, use if provided): ${form.personalReason || "Not provided"}

PERSONAL REASON FOR BRIEFING NOTE: ${form.personalReason ? "The manager has given this specific reason for choosing " + form.delegateeName + ": " + form.personalReason + ". Use this directly in the Why you section." : "No personal reason provided. Construct the Why you section from task context, and end it with the note to the manager as instructed."}

CADENCE GUIDANCE (already calculated: use this exactly):
- Recommended frequency: ${c.frequency}
- Format: ${c.format}
- Rationale: ${c.rationale}
- Manager check-in note: ${c.managerNote}
- Delegatee check-in note: ${c.delegateeNote}

DELEGATION LEVELS (1-10):
1: "Wait to be told / Follow these instructions precisely"
2: "Look into this and tell me the situation. I'll decide."
3: "Look into this and tell me the situation. We'll decide together."
4: "Tell me the situation and what help you need. Then we'll decide."
5: "Give me your analysis and recommendation. I'll let you know whether you can go ahead."
6: "Decide and let me know your decision, and wait for my go-ahead before proceeding."
7: "Decide and let me know your decision, then go ahead unless I say not to."
8: "Decide and take action: let me know what you did and what happened."
9: "Decide and take action. You need not check back with me."
10: "Decide where action needs to be taken and manage the situation accordingly. It's your area now."

RULES FOR LEVEL SELECTION:
- High complexity + high importance = lower level (more oversight) unless skill and confidence are both high
- Low skill or low confidence = lower level (more structure and support)
- High skill + high confidence = higher level (more autonomy)
- Balance task risk with development opportunity
${fixedLevel ? `
THE MANAGER HAS CHOSEN LEVEL ${fixedLevel}. Write DELEGATION_LEVEL: ${fixedLevel}. Write the advice and the briefing note for level ${fixedLevel}. LEVEL_REASON says why level ${fixedLevel} can suit this task and this person, using only what was given.
` : ""}
9-STEP DELEGATION PROCESS:
1. Define the task
2. Select the individual or team
3. Assess ability and training needs
4. Explain the reasons
5. State required results and how success will be measured
6. Consider resources required
7. Agree deadlines, review points and controls
8. Support and communicate
9. Give feedback on results

YOUR RESPONSE MUST USE EXACTLY THIS FORMAT: NO DEVIATIONS:

DELEGATION_LEVEL: [number only, e.g. 4]

LEVEL_REASON: [One sentence of 25 words or fewer saying why this level suits this task and ${delegateeFirstName}. Use only what ${managerFirstName} has given you: the task, its complexity and importance, and ${delegateeFirstName}'s skill and confidence. Add no fact that was not given. Do not repeat the level number or its title. Plain text, no em dashes.]

DELEGATION_ADVICE:
[Write detailed, practical guidance for ${managerNameCapped}. Structure it as follows:

OPENING (write this exactly, substituting the names):
"This guide will help you delegate this important task to [DELEGATEE NAME], and use your first 1-1 about it to build their confidence. Use it to prepare for your face-to-face conversation. The note below is a briefing note to share with [DELEGATEE NAME]. Add to it and edit it in any way before you share it."

LEVEL AND RATIONALE (write this as a short paragraph, 3-5 sentences):
Name the delegation level chosen and its title (e.g. "Level 4: Tell me the situation and what help you need. Then we will decide."). Explain in plain terms why this level is right for this task and this person: drawing on the task complexity, importance, and where ${delegateeNameCapped} is with this kind of work. Reference The Message Business 9-step delegation framework as the structure for the steps below. Then introduce the steps with a sentence such as: "Here are the nine steps to follow to give ${delegateeNameCapped} the best possible chance of succeeding with this task."

NAME USAGE: In the DELEGATION_ADVICE section, refer to the delegatee by first name only (${delegateeFirstName}) and the manager by first name only (${managerFirstName}). In the BRIEFING_NOTE, address the delegatee by first name only (${delegateeFirstName}) and refer to the manager by first name only (${managerFirstName}).

NINE STEPS (numbered 1-9, each as a short paragraph):
Work through each step of the 9-step delegation process with specific, practical guidance for this task and this person. Each step should be a short paragraph: concrete and actionable, not generic. Include the check-in cadence from CADENCE GUIDANCE woven naturally into step 7. Keep each step focused and useful.

RISKS (one short paragraph):
Name the one or two most likely risks given this task and this person, and how to mitigate them.

CRITICAL FORMATTING RULES: no exceptions:
- No markdown of any kind. No bold, no asterisks, no ** characters, no ## or ### headings, no hyphen or bullet lists, no backticks. Plain prose and plain numbered steps only.
- No exclamation marks. No hashtags or tags of any kind anywhere (never end with something like "#management").
- Do not invent or state any specific calendar date. Work only from the deadline the manager supplied. For review points and check-ins in step 7, describe them by their cadence (for example "a brief weekly check-in", "a review at the halfway point"), never by inventing an absolute date.
- Never use the words "low", "medium", or "high" to describe ${delegateeNameCapped}'s skill or confidence. Write contextually: for example: "at this stage with this type of work", "given where ${delegateeNameCapped} is with tasks like this".
- Do not use em dashes in the output: use a comma, a colon, or a full stop instead. Do not use the words "leverage", "empower", "unlock", "journey", "delve", "robust", "seamless", "inspire", or the phrase "moving forward".
- Write in plain, direct UK English. Short sentences. No consultant language.]

BRIEFING_NOTE:
[Write a structured briefing note addressed directly to ${delegateeNameCapped}. It is designed to guide a face-to-face or phone conversation, and to be shared afterwards as a written record. Use first-person manager voice throughout.

Structure it in five clear sections with plain text headings (no bold, no markdown, just the heading on its own line followed by the text):

The task
What the task is, what it involves, and why it matters: specifically, what is at stake for the team or organisation. Be concrete.

Why you
A genuine explanation of why ${delegateeNameCapped} has been chosen. Draw on the task description and context. If the manager has provided a specific reason in the PERSONAL REASON field below, use it directly and build around it: this is the most important input for this section. If no personal reason was provided, draw on the task context to construct the most specific case you can, and end this section with this exact line on its own: "Note for ${managerNameCapped}: the Why you section works best with a personal detail only you know. Consider adding one before you share this with ${delegateeNameCapped}."

How I will work with you
Explain the delegation approach clearly: the level of freedom ${delegateeNameCapped} has, what decisions are theirs to make, and what needs to come back to ${managerNameCapped}. Be explicit that ${managerNameCapped} is available if they hit resource issues or obstacles. This section should make the working relationship and boundaries feel clear and supportive, not contractual.

What success looks like and what we will agree together
Set out the specific success criteria for this task: the measurable outcomes, and make clear that these will be agreed together in the first meeting, not handed down. Include the deadline (${form.deadline || "as discussed"}). Explain that once the criteria are agreed, ${delegateeNameCapped} can work towards them with confidence, clear on what good looks like. Mention that resources, such as budget, contacts and access, will also be agreed in that first meeting so there are no blockers.

The process from here
Set out the check-in cadence from CADENCE GUIDANCE: frequency, format, and what each session is for. Ask ${delegateeNameCapped} to keep a brief log of progress, blockers, and questions to bring to each check-in. Explain that the check-ins are there to make sure they have what they need: not to monitor them.

Close with a short paragraph about the first meeting. The tone is quiet and direct: the voice of a manager who has thought about this carefully and is clear about their decision. No rallying cry, no motivational language. Something closer to: "I have thought about this carefully and I think you are the right person for it. Come with your questions, come with your concerns, and come ready to shape this so it works for you. That is what the first meeting is for." It should feel like the end of a considered conversation, not the start of a motivational speech.

CRITICAL FORMATTING RULES: no exceptions:
- No markdown of any kind. No bold, no asterisks, no ** characters, no ## or ### headings, no bullet lists, no backticks. Section headings on their own line as plain text, then paragraph prose beneath.
- No exclamation marks. No hashtags or tags of any kind anywhere.
- Do not invent or state any specific calendar date. Use only the deadline the manager supplied (${form.deadline || "as discussed"}); refer to review points by their cadence, never by a fabricated date.
- Never use the words "low", "medium", or "high" to describe ${delegateeNameCapped}'s skill or confidence.
- Do not use em dashes in the output: use a comma, a colon, or a full stop instead. Do not use the words "leverage", "empower", "unlock", "journey", "delve", "robust", "seamless", "inspire", or the phrase "moving forward".
- Write in plain, direct UK English. Warm, direct, and respectful: not gushing. The tone should make ${delegateeNameCapped} feel honoured, supported, and capable even if the task feels stretching. Minimum 500 words.]
`;
  };

  const generate = async () => {
    const err = validate();
    if (err) { setError(err); return; }
    if (!isPro && usageCount >= FREE_LIMIT) { setUpgradeTrigger("limit"); setShowUpgrade(true); return; }
    setError("");

    if (!goalAccepted) {
      setLoading(true);
      setGoalCheck(null);
      try {
        const response = await fetch("/api/generate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ messages: [{ role: "user", content: buildCheckPrompt() }] }) });
        const data = await response.json();
        const text = data.choices?.[0]?.message?.content || "";
        const statusMatch = text.match(/STATUS:\s*(PASS|FAIL)/i);
        const reasonMatch = text.match(/REASON:\s*(.+)/i);
        const status = statusMatch?.[1]?.toUpperCase() || "PASS";
        const reason = reasonMatch?.[1]?.trim() || "";
        const sharpened = parseSharpened(text, form.taskDescription);
        if (status === "PASS") {
          setSharpenedGoal(form.taskDescription);
          setGoalAccepted(true);
          await runGenerate(form.taskDescription);
        } else {
          setGoalCheck({ status: "fail", reason, sharpened });
          setSharpenedGoal(sharpened);
          setLoading(false);
        }
      } catch { setError("Something went wrong. Please try again."); setLoading(false); }
      return;
    }
    await runGenerate(sharpenedGoal || form.taskDescription);
  };

  const runGenerate = async (descriptionToUse, fixedLevel = null) => {
    setLoading(true);
    setResult(null);
    try {
      const response = await fetch("/api/generate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ messages: [{ role: "user", content: buildPrompt(descriptionToUse, fixedLevel) }] }) });
      const data = await response.json();
      const text = data.choices?.[0]?.message?.content || "";
      const levelMatch = text.match(/DELEGATION_LEVEL:\s*(\d+)/i);
      // The level is the fact everything else rests on. Never guess it.
      const levelReturned = levelMatch ? Number(levelMatch[1]) : NaN;
      if (!(levelReturned >= 1 && levelReturned <= 10)) {
        console.error("DELEGATION_LEVEL missing or out of range in the model reply:", levelMatch?.[1]);
        setError("The delegation level could not be read from the reply. Please generate again.");
        return;
      }
      if (fixedLevel && levelReturned !== fixedLevel) {
        console.error(`Level ${fixedLevel} was chosen and the reply came back at level ${levelReturned}.`);
        setError(`The guide came back written for level ${levelReturned}, not level ${fixedLevel}. Please choose the level again.`);
        return;
      }
      const reasonMatch = text.match(/LEVEL_REASON:\s*(.+)/i);
      const levelReason = (reasonMatch?.[1] || "").replace(/^\[|\]$/g, "").trim();
      if (!levelReason) console.warn("LEVEL_REASON missing from the model reply; the level shows without its reason.");
      const adviceStart = text.search(/DELEGATION_ADVICE:/i);
      const briefingStart = text.search(/BRIEFING_NOTE:/i);
      const adviceTagLen = "DELEGATION_ADVICE:".length;
      const briefingTagLen = "BRIEFING_NOTE:".length;
      let delegationAdvice = "";
      let briefingNote = "";
      if (adviceStart !== -1 && briefingStart !== -1 && briefingStart > adviceStart) {
        delegationAdvice = text.slice(adviceStart + adviceTagLen, briefingStart).trim();
        briefingNote = text.slice(briefingStart + briefingTagLen).trim();
      } else if (adviceStart !== -1) {
        delegationAdvice = text.slice(adviceStart + adviceTagLen).trim();
      } else { delegationAdvice = text.trim(); }

      const parsed = {
        delegationLevel: String(levelReturned),
        levelChosenBy: fixedLevel ? "manager" : "recommended",
        levelReason,
        delegationAdvice: delegationAdvice || text,
        briefingNote,
        taskTitle: form.taskTitle,
        managerName: form.managerName,
        delegateeName: form.delegateeName,
        cadence: getCadenceGuidance(form.complexity, form.importance, form.skillLevel, form.confidenceLevel),
      };

      setResult(parsed);

      if (!isPro) { incrementUsage(); setUsageCount(getUsageCount()); }

      if (form.saveLocally && !savesToRecord) {
        saveLocalDelegation(parsed);
      }

      setTimeout(() => resultsRef.current?.scrollIntoView({ behavior: "smooth" }), 100);
    } catch { setError("Something went wrong. Please try again."); }
    finally { setLoading(false); }
  };

  const resetAll = () => { setSaveState("idle"); setSavedSession(null); clearChainFromUrl(); setNotices([]); setNoticeOpen(null); setShowPicker(false); setAddedPerson(null); setGoalCheck(null); setSharpenedGoal(""); setGoalAccepted(false); setResult(null); window.scrollTo({ top: 0, behavior: "smooth" }); };

  useEffect(() => {
    if (!result || !user || person) { setTeamMatch(null); return; }
    let cancelled = false;
    findPersonByName(supabase, (result?.delegateeName || form.delegateeName)).then(({ person: match, error: findError }) => {
      if (findError) console.error("findPersonByName failed:", findError.message);
      if (!cancelled) setTeamMatch(match || null);
    });
    return () => { cancelled = true; };
  }, [result, user, person]);

  const saveToPerson = async () => {
    if (!result) return;
    setSaveState("saving");

    // Three cases: sent here from the app with a person; started here with a name that is
    // already on the team; started here with someone new, who is added first.
    let target = person || teamMatch;
    if (!target) {
      const { person: created, error: addError } = await createPerson(supabase, (result?.delegateeName || form.delegateeName));
      if (addError || !created) {
        console.error("createPerson failed:", addError?.message);
        setSaveState("idle");
        setError("That person could not be added to your team, so nothing was saved.");
        return;
      }
      target = created;
      setAddedPerson(created);
    }
    setPerson(target);

    const { data: savedRow, error: saveError } = await saveToolSession(supabase, {
      tool: "delegate",
      personId: target.id,
      title: result.taskTitle,
      inputs: form,
      outputs: {
        delegationLevel: result.delegationLevel,
        delegationAdvice: result.delegationAdvice,
        briefingNote: result.briefingNote,
        cadence: result.cadence,
        levelChosenBy: result.levelChosenBy || "recommended",
        notices,
      },
    });

    if (saveError) {
      setSaveState("idle");
      setError("That could not be saved to the person record.");
      return null;
    }
    setSavedSession(savedRow);
    setSaveState("saved");
    return { session: savedRow, person: target };
  };

  // The notices. Each reads the record and fires at most once: the first per
  // thread, the second per person every 90 days. A failed read is logged.
  useEffect(() => {
    if (!result || !user) { setNoticeOpen(null); return; }
    const level = Number(result.delegationLevel);
    const target = person || teamMatch;
    const first = target?.first_name || splitName(result?.delegateeName || form.delegateeName)?.first_name || "they";
    let cancelled = false;
    (async () => {
      const threadId = carried?.from?.thread_id || threadIdFromUrl();
      if (threadId && level <= 4 && !notices.some((n) => n.kind === "stretch_goal")) {
        const { data, error: readError } = await supabase.schema("app").from("sessions")
          .select("tool, person_id, inputs, outputs").eq("thread_id", threadId);
        if (readError) {
          console.error("Stretch-goal notice: the thread could not be read:", readError.message);
        } else if (!cancelled) {
          const stretchGoal = (data || []).some((x) => x.tool === "goal" && x.inputs?.stretchLevel === "High"
            && (!target || !x.person_id || x.person_id === target.id));
          const shownBefore = (data || []).some((x) => x.tool === "delegate" && (x.outputs?.notices || []).some((n) => n.kind === "stretch_goal"));
          if (stretchGoal && !shownBefore) {
            setNoticeOpen({ kind: "stretch_goal", text: stretchNoticeWords(first, level) });
            setNotices((prev) => [...prev, { kind: "stretch_goal", level, choice: null, at: new Date().toISOString() }]);
            return;
          }
        }
      }
      if (target?.id && level <= 3 && form.skillLevel === "High" && form.confidenceLevel === "High"
          && !notices.some((n) => n.kind === "comfortable_neglect")) {
        const { data, error: readError } = await supabase.schema("app").from("sessions")
          .select("occurred_at, outputs").eq("person_id", target.id).eq("tool", "delegate");
        if (readError) {
          console.error("Comfortable-neglect notice: past delegations could not be read:", readError.message);
        } else if (!cancelled) {
          const lowBefore = (data || []).filter((x) => Number(x.outputs?.delegationLevel) <= 3).length;
          const since = Date.now() - 90 * 86400000;
          const shownRecently = (data || []).some((x) => new Date(x.occurred_at).getTime() >= since
            && (x.outputs?.notices || []).some((n) => n.kind === "comfortable_neglect"));
          // This delegation would be the fifth at level 3 or below.
          if (lowBefore >= 4 && !shownRecently) {
            setNoticeOpen({ kind: "comfortable_neglect", text: NEGLECT_WORDS, source: "The Art of Letting Go" });
            setNotices((prev) => [...prev, { kind: "comfortable_neglect", level, choice: null, at: new Date().toISOString() }]);
          }
        }
      }
    })();
    return () => { cancelled = true; };
  }, [result, user, person, teamMatch]);

  const answerNotice = (choice) => {
    const kind = noticeOpen?.kind;
    setNotices((prev) => prev.map((n) => (n.kind === kind && n.choice === null ? { ...n, choice } : n)));
    setNoticeOpen(null);
    if (choice === "changed") setShowPicker(true);
  };

  const pickLevel = (level) => {
    setShowPicker(false);
    runGenerate(sharpenedGoal || form.taskDescription, level);
  };

  // A new result is a new piece of work until it is saved.
  useEffect(() => { if (!result) { setSavedSession(null); setSaveState("idle"); } }, [result]);

  // The chain. Save first and confirm the id, then open the next tool with it.
  const handOver = async () => {
    if (handOverState !== "idle") return;
    setHandOverState("saving");
    let session = savedSession;
    let target = person || teamMatch;
    if (!session) {
      const saved = await saveToPerson();
      if (!saved || !saved.session?.id) { setHandOverState("idle"); return; }
      session = saved.session;
      target = saved.person;
    }
    try {
      openNextTool("feedback", { personId: target.id, fromSessionId: session.id, threadId: session.thread_id });
    } catch (err) {
      console.error("handOver failed:", err.message);
      setHandOverState("idle");
      setError("The next tool could not be opened. Your work is saved.");
    }
  };

  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const downloadPdf = async () => {
    if (!result) return;
    if (!isPro) { setUpgradeTrigger("pdf"); setShowUpgrade(true); return; }
    setDownloadingPdf(true);
    try {
      const res = await fetch("/api/generate-pdf", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tool: "delegate", form, result }),
      });
      if (!res.ok) throw new Error("PDF generation failed");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = pdfName("Delegate Ignite", result.delegateeName, result.taskTitle || form.taskTitle);
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (e) {
      setError("The PDF could not be generated. Please try again.");
    } finally {
      setDownloadingPdf(false);
    }
  };
  const signOut = async () => { await supabase.auth.signOut(); setUser(null); setIsPro(false); };
  const remaining = isPro ? null : Math.max(0, FREE_LIMIT - usageCount);

  const LEVELS = [{ value: "Low", label: "Low" }, { value: "Medium", label: "Medium" }, { value: "High", label: "High" }];
  const typedName = result?.delegateeName || form.delegateeName;
  const onTeam = person || teamMatch;
  const canSave = Boolean(user && splitName(typedName));
  const shortName = onTeam?.first_name || displayName(splitName(typedName)?.first_name || typedName);
  const upgrade = (trigger) => () => { setUpgradeTrigger(trigger); setShowUpgrade(true); };

  return (
    <ToolShell
      tool="delegate"
      tag="Plan · the second P"
      line="The right level of freedom for this task and this person. Then everything you need for the conversation."
      methodSlug="delegating"
      user={user}
      isPro={isPro}
      remaining={remaining}
      onHistory={openHistory}
      onSignIn={() => setShowAuth(true)}
      onSignOut={signOut}
      onUpgrade={upgrade("manual")}
    >
      {showUpgrade && <UpgradeModal onClose={() => setShowUpgrade(false)} triggered={upgradeTrigger} />}
      {showHistory && <HistoryPanel items={history} error={historyError} onClose={() => setShowHistory(false)} />}
      {showAuth && <SignInModal toolName="Delegate Ignite" supabase={supabase} theme={{ COLORS, FONT, SHADOW, danger: COLORS.red }} onClose={() => setShowAuth(false)} />}

      {carryError && <p role="alert" className="mi-alert">{carryError}</p>}

      <section className="mi-panel">
        <StepHead n="1">The task and the person</StepHead>
        <div className="mi-stack">
          {carried && (
            <div className="mi-tint">
              {carried.from.person_id
                ? <a href={personRecordUrl(carried.from.person_id)} className="mi-label" style={{ margin: 0 }}>{fromLine(carried.from, person?.first_name)}</a>
                : <span className="mi-label" style={{ margin: 0 }}>{fromLine(carried.from, person?.first_name)}</span>}
              <dl>
                {carried.items.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
              </dl>
            </div>
          )}
          <div className="mi-two">
            <TextField label="Manager name" value={form.managerName} onChange={f("managerName")} placeholder="Your name" required />
            <TextField label="Delegatee name" value={form.delegateeName} onChange={f("delegateeName")} placeholder="Their name" required />
          </div>
          <TextField label="Task title" value={form.taskTitle} onChange={f("taskTitle")} placeholder="e.g. Lead the Q3 client review" required />
          <TextField label="Task description" value={form.taskDescription} onChange={f("taskDescription")} placeholder="What does this task involve? What context is relevant?" multiline required />
          <TextField label="Specific outcomes required" value={form.outcomes} onChange={f("outcomes")} placeholder="What does success look like?" multiline />
          <TextField label="Deadline" value={form.deadline} onChange={f("deadline")} placeholder="e.g. Friday 4pm / end of month" />
        </div>
      </section>

      <section className="mi-panel">
        <StepHead n="2">Task profile</StepHead>
        <div className="mi-two">
          <ToggleGroup label="Complexity" value={form.complexity} onChange={f("complexity")} options={[{ value: "Simple", label: "Simple" }, { value: "Moderate", label: "Moderate" }, { value: "Complex", label: "Complex" }]} />
          <ToggleGroup label="Importance" value={form.importance} onChange={f("importance")} options={LEVELS} />
        </div>
      </section>

      <section className="mi-panel">
        <StepHead n="3">About {displayName(form.delegateeName) || "the delegatee"}</StepHead>
        <div className="mi-two">
          <ToggleGroup label={"Skill level for this type of task" + (carried?.skill ? ` (from the ${carried.noun}: still true?)` : "")} value={form.skillLevel} onChange={f("skillLevel")} options={LEVELS} />
          <ToggleGroup label={"Confidence level" + (carried?.confidence ? ` (from the ${carried.noun}: still true?)` : "")} value={form.confidenceLevel} onChange={f("confidenceLevel")} options={LEVELS} />
        </div>
        {cadence && (
          <div className="mi-tint" style={{ marginTop: 24 }}>
            <p className="mi-label" style={{ margin: "0 0 4px" }}>Suggested check-in cadence</p>
            <p className="mi-h3" style={{ color: "inherit" }}>{cadence.frequency}</p>
            <p className="mi-text" style={{ marginTop: 6 }}>{cadence.format}</p>
            <p className="mi-text" style={{ marginTop: 6 }}>{cadence.rationale}</p>
          </div>
        )}
      </section>

      <section className="mi-panel">
        <StepHead n="4">Why this person for this task?</StepHead>
        <div className="mi-stack">
          <p className="mi-text">Optional. The ‘Why you’ section works best with a personal detail only you know. Add it here and it will be woven into the briefing note.</p>
          <TextField ariaLabel="Why this person for this task?" value={form.personalReason} onChange={f("personalReason")} placeholder="e.g. I have seen how you handled the Barclays account and I think you are ready for this." multiline />
          {!savesToRecord && (
            <label className="mi-check">
              <input type="checkbox" checked={form.saveLocally} onChange={e => setForm(p => ({ ...p, saveLocally: e.target.checked }))} />
              Save this delegation to history
            </label>
          )}
          {error && !result && <p role="alert" className="mi-error">{error}</p>}
          <div>
            <button type="button" className="mi-btn main" onClick={generate} disabled={loading}>
              {loading ? "Generating your delegation guide..." : "Generate delegation guide"}
            </button>
          </div>
          {!isPro && remaining <= 1 && !loading && (
            <p className="mi-small">
              {remaining === 0 ? "You've used all free delegations." : "Last free delegation."}{" "}
              <button type="button" className="mi-link" onClick={upgrade("limit")}>Upgrade for unlimited access.</button>
            </p>
          )}
        </div>
      </section>

      {/* Goal sharpening */}
      {goalCheck && !goalAccepted && (
        <section className="mi-ask">
          <h2 className="mi-h2">Your goal needs sharpening</h2>
          <p className="mi-text" style={{ margin: "8px 0 20px" }}>{goalCheck.reason}</p>
          <label className="mi-label" htmlFor="sharpened-goal">Suggested rewrite. Edit it if you need to.</label>
          <textarea id="sharpened-goal" className="mi-input" value={sharpenedGoal} onChange={e => setSharpenedGoal(e.target.value)} rows={4} />
          <div className="mi-row" style={{ marginTop: 18 }}>
            <button type="button" className="mi-btn" onClick={() => { setGoalAccepted(true); runGenerate(sharpenedGoal); }}>Use this and generate the guide</button>
            <button type="button" className="mi-btn ghost" onClick={() => { setGoalCheck(null); setGoalAccepted(true); setSharpenedGoal(form.taskDescription); runGenerate(form.taskDescription); }}>Keep my original wording</button>
          </div>
        </section>
      )}

      {/* Results */}
      {result && (
        <div ref={resultsRef} className="mi-stack" style={{ gap: 24 }}>
          <h2 className="mi-h2" style={{ fontSize: 32 }}>Your delegation guide</h2>
          <LevelMeter level={result.delegationLevel} reason={result.levelReason} onChange={showPicker ? null : () => setShowPicker(true)} />
          {noticeOpen && <Notice notice={noticeOpen} onKeep={() => answerNotice("kept")} onChange={() => answerNotice("changed")} />}
          {showPicker && <LevelPicker current={Number(result.delegationLevel)} onPick={pickLevel} onCancel={() => setShowPicker(false)} />}

          <div className="mi-two outputs">
            <OutputBox kind="send" label={`For ${shortName} · ready to send`} title="Briefing note" shareTitle={`Briefing note for ${displayName(result.delegateeName)}`} content={result.briefingNote} />
            <OutputBox kind="private" label="For you · private" title="Your coaching notes" shareTitle="Advice for the delegator" content={result.delegationAdvice}>
              {result.cadence && <CadenceCard cadence={result.cadence} taskTitle={result.taskTitle} delegateeName={result.delegateeName} managerName={result.managerName} />}
            </OutputBox>
          </div>

          {error && <p role="alert" className="mi-error">{error}</p>}

          {canSave && (
            <section className="mi-next" data-tool="feedback">
              <div>
                <p className="mi-label tool" style={{ margin: 0 }}>Next on {shortName}&rsquo;s record</p>
                <p className="mi-h3" style={{ marginTop: 6, fontSize: 20 }}>Feedback, once the work is under way.</p>
              </div>
              <div className="mi-row">
                <button type="button" className={saveState === "saved" ? "mi-btn done" : "mi-btn ghost"} onClick={saveToPerson} disabled={saveState !== "idle"}>
                  {saveState === "saved" ? `Saved to ${shortName}'s record` : saveState === "saving" ? "Saving..." : onTeam ? `Save to ${shortName}'s record` : `Add ${shortName} to your team and save`}
                </button>
                <button type="button" className="mi-btn" onClick={handOver} disabled={handOverState !== "idle" || saveState === "saving"}>
                  {handOverState === "idle" ? "Give feedback on how it went" : "Saving..."}
                </button>
              </div>
            </section>
          )}
          {addedPerson && saveState === "saved" && (
            <p className="mi-text">
              {addedPerson.first_name} is now on your team. <a href={personRecordUrl(addedPerson.id)} className="mi-link">Open {addedPerson.first_name}&rsquo;s record</a> to add their role and what they respond to. Every tool reads it.
            </p>
          )}

          <section className="mi-panel" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 16 }}>
            <p className="mi-text">Both outputs are editable. Adjust to fit your voice before sharing.</p>
            <div className="mi-row">
              <button type="button" className="mi-btn ghost" onClick={downloadPdf} disabled={downloadingPdf}>
                {downloadingPdf ? "Preparing PDF..." : (isPro ? "Download PDF" : "Download PDF (Pro)")}
              </button>
              <button type="button" className="mi-btn ghost" onClick={resetAll}>New delegation</button>
              <a href={DASHBOARD_URL} className="mi-btn ghost">Back to dashboard</a>
            </div>
          </section>
        </div>
      )}

      {/* How it works */}
      {!result && !loading && (
        <section>
          <h2 className="mi-label">How it works</h2>
          <div className="mi-three">
            {[{ title: "Describe the task", desc: "Tell us what you're delegating and to whom." }, { title: "Profile the person", desc: "Skill level and confidence shape the right approach." }, { title: "Get your guide", desc: "Receive a delegation plan and a ready briefing note." }].map(s => (
              <div key={s.title} style={{ borderTop: "4px solid var(--tool)", paddingTop: 12 }}>
                <h3 className="mi-h3">{s.title}</h3>
                <p className="mi-text" style={{ marginTop: 4 }}>{s.desc}</p>
              </div>
            ))}
          </div>
        </section>
      )}

      <footer className="mi-foot">
        <p>
          Delegate Ignite, part of <a href="https://management-ignition.com">Management Ignition</a>
          {!isPro && <> · {remaining} free {remaining === 1 ? "use" : "uses"} remaining · <button type="button" className="mi-link" onClick={upgrade("manual")}>Upgrade</button></>}
          {isPro && <> · Pro, unlimited access</>}
        </p>
      </footer>
    </ToolShell>
  );
}
