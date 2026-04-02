// src-tauri/src/export.rs
//
// Vigil state export — human-readable Markdown + structured JSON.
//
// Two consumers:
//   1. Human: copy/paste into notes, share with others
//   2. LLM agent: injected as system context so Claude can answer
//      questions like "is my bot running?" without any API call,
//      or "what did I do today?" from git summary alone.
//
// Export is always local — no network, no file write unless user requests.

use crate::activity::{ActivityEvent, DaySummary};
use crate::infra::InfraSnapshot;
use chrono::Local;
use serde::Serialize;

// ── task types (mirrors frontend localStorage schema) ─────────────────────────

#[derive(Debug, Clone, Serialize, serde::Deserialize)]
pub struct Task {
    pub id:       u64,
    pub text:     String,
    pub done:     bool,
    pub list:     String,  // "today" | "backlog"
    #[serde(rename = "doneAt")]
    pub done_at:  Option<String>,
}

// ── full snapshot ─────────────────────────────────────────────────────────────

#[derive(Debug, Serialize)]
pub struct VigilSnapshot {
    pub generated_at: String,
    pub sys: SysExport,
    pub infra: InfraExport,
    pub today: TodayExport,
    pub tasks: TasksExport,
}

#[derive(Debug, Serialize)]
pub struct SysExport {
    pub cpu_pct: f32,
    pub mem_pct: f32,
    pub mem_used_gb: f32,
    pub mem_total_gb: f32,
}

#[derive(Debug, Serialize)]
pub struct InfraExport {
    pub clash_reachable: bool,
    pub clash_connections: u64,
    pub clash_proxy: String,
    pub clash_error: Option<String>,
    pub services: Vec<ServiceExport>,
    pub bot_log_tail: Vec<String>,
}

#[derive(Debug, Serialize)]
pub struct ServiceExport {
    pub label:  String,
    pub active: bool,
}

#[derive(Debug, Serialize)]
pub struct TodayExport {
    pub commit_count: usize,
    pub repos_active: Vec<String>,
    pub first_commit:  Option<String>,
    pub last_commit:   Option<String>,
    pub events: Vec<EventExport>,
}

#[derive(Debug, Serialize)]
pub struct EventExport {
    pub time:    String,
    pub kind:    String,
    pub source:  String,
    pub summary: String,
}

#[derive(Debug, Serialize)]
pub struct TasksExport {
    pub today_open:    Vec<String>,
    pub today_done:    Vec<String>,
    pub backlog_open:  Vec<String>,
    pub backlog_done:  Vec<String>,
}

// ── build snapshot ────────────────────────────────────────────────────────────

pub fn build_snapshot(
    cpu_pct:      f32,
    mem_pct:      f32,
    mem_used_gb:  f32,
    mem_total_gb: f32,
    infra:        &InfraSnapshot,
    summary:      &DaySummary,
    events:       &[ActivityEvent],
    tasks:        &[Task],
) -> VigilSnapshot {
    let now = Local::now().format("%Y-%m-%d %H:%M:%S").to_string();

    VigilSnapshot {
        generated_at: now,
        sys: SysExport { cpu_pct, mem_pct, mem_used_gb, mem_total_gb },
        infra: InfraExport {
            clash_reachable:   infra.clash.reachable,
            clash_connections: infra.clash.connections,
            clash_proxy:       infra.clash.active_proxy.clone(),
            clash_error:       infra.clash.error.clone(),
            services: infra.services.iter().map(|s| ServiceExport {
                label:  s.label.clone(),
                active: s.active,
            }).collect(),
            bot_log_tail: infra.bot_log.clone(),
        },
        today: TodayExport {
            commit_count:  summary.commit_count,
            repos_active:  summary.repos_active.clone(),
            first_commit:  summary.first_commit.clone(),
            last_commit:   summary.last_commit.clone(),
            events: events.iter().map(|e| EventExport {
                time:    e.time.clone(),
                kind:    format!("{:?}", e.kind).to_lowercase(),
                source:  e.source.clone(),
                summary: e.summary.clone(),
            }).collect(),
        },
        tasks: TasksExport {
            today_open:   tasks.iter().filter(|t| t.list == "today"   && !t.done).map(|t| t.text.clone()).collect(),
            today_done:   tasks.iter().filter(|t| t.list == "today"   &&  t.done).map(|t| t.text.clone()).collect(),
            backlog_open: tasks.iter().filter(|t| t.list == "backlog" && !t.done).map(|t| t.text.clone()).collect(),
            backlog_done: tasks.iter().filter(|t| t.list == "backlog" &&  t.done).map(|t| t.text.clone()).collect(),
        },
    }
}

// ── Markdown renderer ─────────────────────────────────────────────────────────

pub fn to_markdown(s: &VigilSnapshot) -> String {
    let mut md = String::new();

    md.push_str(&format!("# vigil snapshot\n_{}_\n\n", s.generated_at));

    // system
    md.push_str("## system\n");
    md.push_str(&format!(
        "- cpu `{:.0}%`  mem `{:.0}%` ({:.1}/{:.0} GB)\n\n",
        s.sys.cpu_pct, s.sys.mem_pct, s.sys.mem_used_gb, s.sys.mem_total_gb
    ));

    // infra
    md.push_str("## infrastructure\n");
    let clash_line = if s.infra.clash_reachable {
        format!(
            "- clash ✓  `{}` connections  proxy: `{}`\n",
            s.infra.clash_connections, s.infra.clash_proxy
        )
    } else {
        let err = s.infra.clash_error.as_deref().unwrap_or("unreachable");
        format!("- clash ✗  {}\n", err)
    };
    md.push_str(&clash_line);

    for svc in &s.infra.services {
        let icon = if svc.active { "✓" } else { "✗" };
        md.push_str(&format!("- {} {}  {}\n", icon, svc.label,
            if svc.active { "running" } else { "stopped" }));
    }

    if !s.infra.bot_log_tail.is_empty() {
        md.push_str("\n**bot log (tail)**\n```\n");
        for line in &s.infra.bot_log_tail {
            md.push_str(line);
            md.push('\n');
        }
        md.push_str("```\n");
    }

    // today
    md.push_str("\n## today\n");
    if s.today.commit_count == 0 {
        md.push_str("- no commits yet\n");
    } else {
        let repos = s.today.repos_active.join(", ");
        let range = match (&s.today.first_commit, &s.today.last_commit) {
            (Some(f), Some(l)) => format!("  `{f}` → `{l}`"),
            _ => String::new(),
        };
        md.push_str(&format!(
            "- {} commits · {}{}\n",
            s.today.commit_count, repos, range
        ));
        if !s.today.events.is_empty() {
            md.push('\n');
            for e in &s.today.events {
                md.push_str(&format!("  - `{}` {} `{}` {}\n",
                    e.time, e.kind, e.source, e.summary));
            }
        }
    }

    // tasks
    md.push_str("\n## tasks\n");

    if !s.tasks.today_open.is_empty() {
        md.push_str("**today**\n");
        for t in &s.tasks.today_open  { md.push_str(&format!("- [ ] {}\n", t)); }
        for t in &s.tasks.today_done  { md.push_str(&format!("- [x] {}\n", t)); }
        md.push('\n');
    }

    if !s.tasks.backlog_open.is_empty() || !s.tasks.backlog_done.is_empty() {
        md.push_str("**backlog**\n");
        for t in &s.tasks.backlog_open { md.push_str(&format!("- [ ] {}\n", t)); }
        for t in &s.tasks.backlog_done { md.push_str(&format!("- [x] {}\n", t)); }
    }

    md
}

// ── LLM context string (compact, token-efficient) ────────────────────────────
//
// Injected as the first user message or system context when agent_chat is
// called. Gives Claude full situational awareness without burning tokens
// on verbose Markdown.

pub fn to_llm_context(s: &VigilSnapshot) -> String {
    let clash = if s.infra.clash_reachable {
        format!("clash=ok({}conn,proxy={})", s.infra.clash_connections, s.infra.clash_proxy)
    } else {
        "clash=unreachable".to_string()
    };

    let services: Vec<String> = s.infra.services.iter()
        .map(|s| format!("{}={}", s.label, if s.active {"up"} else {"down"}))
        .collect();

    let today = if s.today.commit_count == 0 {
        "commits=0".to_string()
    } else {
        format!("commits={}({})", s.today.commit_count, s.today.repos_active.join(","))
    };

    let tasks_open: Vec<&str> = s.tasks.today_open.iter().map(|s| s.as_str()).collect();
    let tasks_today = if tasks_open.is_empty() {
        "tasks_today=none".to_string()
    } else {
        format!("tasks_today=[{}]", tasks_open.join("|"))
    };

    format!(
        "[vigil context @ {}]\nsys: cpu={:.0}% mem={:.0}%\ninfra: {} {}\n{}\n{}\n",
        s.generated_at,
        s.sys.cpu_pct, s.sys.mem_pct,
        clash,
        services.join(" "),
        today,
        tasks_today,
    )
}