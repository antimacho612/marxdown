//! `Instant` はプロセス間で共有できないため、T0 の UNIX epoch ミリ秒をフロントへ渡して時間軸を揃える。

use std::path::PathBuf;
use std::sync::Mutex;
use std::time::{Instant, SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(test, derive(ts_rs::TS), ts(rename = "TraceMark"))]
#[serde(rename_all = "camelCase")]
pub struct Mark {
    pub id: String,
    pub at_ms: f64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(test, ts(optional))]
    pub note: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TraceReport {
    pub version: u32,
    pub kind: String,
    pub t0_epoch_ms: f64,
    pub marks: Vec<Mark>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub document: Option<TraceDocument>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TraceDocument {
    pub path: String,
    pub size: u64,
    pub inlined: bool,
}

pub struct Trace {
    enabled: bool,
    out: Option<PathBuf>,
    exit_after: bool,
    t0: Instant,
    t0_epoch_ms: f64,
    marks: Mutex<Vec<Mark>>,
    document: Mutex<Option<TraceDocument>>,
}

impl Trace {
    pub fn start(t0: Instant) -> Self {
        let t0_epoch_ms = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_secs_f64() * 1000.0)
            .unwrap_or(0.0);
        Self {
            enabled: false,
            out: None,
            exit_after: false,
            t0,
            t0_epoch_ms,
            marks: Mutex::new(Vec::new()),
            document: Mutex::new(None),
        }
    }

    pub fn configure(&mut self, out: Option<PathBuf>, exit_after: bool) {
        self.enabled = out.is_some();
        self.out = out.filter(|p| {
            let s = p.file_name().and_then(|s| s.to_str()).unwrap_or("");
            !s.eq_ignore_ascii_case("nul") && !s.eq_ignore_ascii_case("null")
        });
        self.exit_after = exit_after;
    }

    pub fn enabled(&self) -> bool {
        self.enabled
    }

    pub fn exit_after(&self) -> bool {
        self.exit_after
    }

    pub fn t0_epoch_ms(&self) -> f64 {
        self.t0_epoch_ms
    }

    pub fn warm_log_path(&self) -> Option<PathBuf> {
        let out = self.out.as_ref()?;
        let mut s = out.clone().into_os_string();
        s.push(".warm.jsonl");
        Some(PathBuf::from(s))
    }

    pub fn mark(&self, id: &str, note: Option<String>) {
        if !self.enabled {
            return;
        }
        let at_ms = self.t0.elapsed().as_secs_f64() * 1000.0;
        if let Ok(mut m) = self.marks.lock() {
            m.push(Mark {
                id: id.to_string(),
                at_ms,
                note,
            });
        }
    }

    pub fn extend(&self, marks: Vec<Mark>) {
        if !self.enabled {
            return;
        }
        if let Ok(mut m) = self.marks.lock() {
            m.extend(marks);
        }
    }

    pub fn set_document(&self, doc: TraceDocument) {
        if let Ok(mut d) = self.document.lock() {
            *d = Some(doc);
        }
    }

    pub fn report(&self, kind: &str) -> TraceReport {
        let mut marks = self.marks.lock().map(|m| m.clone()).unwrap_or_default();
        marks.sort_by(|a, b| {
            a.at_ms
                .partial_cmp(&b.at_ms)
                .unwrap_or(std::cmp::Ordering::Equal)
        });
        TraceReport {
            version: 1,
            kind: kind.to_string(),
            t0_epoch_ms: self.t0_epoch_ms,
            marks,
            document: self.document.lock().ok().and_then(|d| d.clone()),
        }
    }

    pub fn flush(&self, kind: &str) {
        if !self.enabled {
            return;
        }
        let report = self.report(kind);
        let Some(out) = self.out.as_ref() else { return };
        match serde_json::to_string_pretty(&report) {
            Ok(json) => {
                if let Some(parent) = out.parent() {
                    let _ = std::fs::create_dir_all(parent);
                }
                if let Err(e) = std::fs::write(out, json) {
                    eprintln!("[marxdown] トレースの書き出しに失敗: {e}");
                }
            }
            Err(e) => eprintln!("[marxdown] トレースの直列化に失敗: {e}"),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn disabled_trace_records_nothing() {
        let t = Trace::start(Instant::now());
        t.mark("T1", None);
        assert!(t.report("cold").marks.is_empty());
    }

    #[test]
    fn marks_are_sorted_by_time_not_by_id() {
        let mut t = Trace::start(Instant::now());
        t.configure(Some(PathBuf::from("nul")), false);
        t.extend(vec![
            Mark {
                id: "T9".into(),
                at_ms: 10.0,
                note: None,
            },
            Mark {
                id: "T4".into(),
                at_ms: 90.0,
                note: None,
            },
        ]);
        let ids: Vec<_> = t.report("cold").marks.into_iter().map(|m| m.id).collect();
        assert_eq!(ids, vec!["T9", "T4"]);
    }

    #[test]
    fn nul_output_enables_measurement_without_writing() {
        let mut t = Trace::start(Instant::now());
        t.configure(Some(PathBuf::from("nul")), false);
        assert!(t.enabled());
        assert!(t.out.is_none());
    }
}
