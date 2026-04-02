// src-tauri/src/activity.rs
//
// Today's activity stream:
//   - Git commits across watched repos (since midnight)
//   - Extensible: add more event sources without changing the frontend contract

use chrono::{Local, NaiveDateTime, TimeZone};
use serde::{Deserialize, Serialize};
use std::path::Path;
use std::process::Command;

// ── types ─────────────────────────────────────────────────────────────────────

#[derive(Clone, Serialize, Debug, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum EventKind {
    Commit,
    BotEvent,
    Note,       // manual notes added via dashboard
    System,
}

#[derive(Clone, Serialize, Debug)]
pub struct ActivityEvent {
    pub kind:      EventKind,
    pub time:      String,   // HH:MM
    pub source:    String,   // repo name, "discord-bot", etc.
    pub summary:   String,
    pub detail:    Option<String>,
}

// ── Git commits ───────────────────────────────────────────────────────────────

/// Scan a list of repo paths, return all commits made today (local midnight).
pub fn collect_git_commits(repo_paths: &[String]) -> Vec<ActivityEvent> {
    let mut events = Vec::new();

    for repo_path in repo_paths {
        let p = Path::new(repo_path);
        if !p.exists() { continue; }

        // git log since midnight, format: unix_timestamp|subject|hash_short
        let output = Command::new("git")
            .args([
                "-C", repo_path,
                "log",
                "--since=midnight",
                "--format=%at|%s|%h",
                "--all",
            ])
            .output();

        let Ok(out) = output else { continue };
        let Ok(text) = String::from_utf8(out.stdout) else { continue };

        let repo_name = p.file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("repo")
            .to_string();

        for line in text.lines().filter(|l| !l.is_empty()) {
            let parts: Vec<&str> = line.splitn(3, '|').collect();
            if parts.len() < 3 { continue; }

            let ts_unix: i64 = parts[0].parse().unwrap_or(0);
            let subject       = parts[1].to_string();
            let hash          = parts[2].to_string();

            let time = Local.timestamp_opt(ts_unix, 0)
                .single()
                .map(|dt| dt.format("%H:%M").to_string())
                .unwrap_or_else(|| "??:??".into());

            events.push(ActivityEvent {
                kind:    EventKind::Commit,
                time,
                source:  repo_name.clone(),
                summary: format!("{} {}", &hash[..hash.len().min(7)], subject),
                detail:  Some(hash),
            });
        }
    }

    // sort by time ascending
    events.sort_by(|a, b| a.time.cmp(&b.time));
    events
}

/// Discover git repos under a root directory (max depth 3, non-recursive).
pub fn discover_repos(root: &str) -> Vec<String> {
    let mut repos = Vec::new();
    let root_path = Path::new(root);
    if !root_path.exists() { return repos; }

    // check if root itself is a repo
    if root_path.join(".git").exists() {
        repos.push(root.to_string());
        return repos;
    }

    // scan one level deep
    if let Ok(entries) = std::fs::read_dir(root_path) {
        for entry in entries.flatten() {
            let p = entry.path();
            if p.is_dir() && p.join(".git").exists() {
                repos.push(p.to_string_lossy().to_string());
            }
        }
    }

    repos
}

// ── today's summary ───────────────────────────────────────────────────────────

#[derive(Clone, Serialize, Debug)]
pub struct DaySummary {
    pub commit_count: usize,
    pub repos_active: Vec<String>,
    pub first_commit: Option<String>,
    pub last_commit:  Option<String>,
}

pub fn day_summary(events: &[ActivityEvent]) -> DaySummary {
    let commits: Vec<&ActivityEvent> = events
        .iter()
        .filter(|e| e.kind == EventKind::Commit)
        .collect();

    let mut repos: Vec<String> = commits.iter().map(|e| e.source.clone()).collect();
    repos.dedup();

    DaySummary {
        commit_count: commits.len(),
        repos_active: repos,
        first_commit: commits.first().map(|e| e.time.clone()),
        last_commit:  commits.last().map(|e| e.time.clone()),
    }
}