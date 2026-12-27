use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};
use similar::{capture_diff_slices_deadline, Algorithm, DiffOp};

/// 差分の計算を打ち切る時間。打ち切った範囲の行は、変更された行として扱われる。
const DIFF_TIMEOUT: Duration = Duration::from_secs(1);

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(test, derive(ts_rs::TS))]
#[serde(rename_all = "lowercase")]
pub enum Eol {
    Lf,
    Crlf,
}

impl Eol {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Lf => "\n",
            Self::Crlf => "\r\n",
        }
    }

    pub fn platform_default() -> Self {
        if cfg!(windows) {
            Self::Crlf
        } else {
            Self::Lf
        }
    }
}

/// 混在している場合は多数派を採り、同数なら CRLF とする。
/// 改行が無ければプラットフォームの既定を返す。
pub fn detect(text: &str) -> Eol {
    let bytes = text.as_bytes();
    let mut lf = 0usize;
    let mut crlf = 0usize;
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'\n' {
            if i > 0 && bytes[i - 1] == b'\r' {
                crlf += 1;
            } else {
                lf += 1;
            }
        }
        i += 1;
    }
    if crlf == 0 && lf == 0 {
        return Eol::platform_default();
    }
    if crlf >= lf {
        Eol::Crlf
    } else {
        Eol::Lf
    }
}

pub fn normalize(text: &str) -> String {
    if !text.contains('\r') {
        return text.to_string();
    }
    let mut out = String::with_capacity(text.len());
    let mut chars = text.chars().peekable();
    while let Some(c) = chars.next() {
        if c == '\r' {
            if chars.peek() == Some(&'\n') {
                chars.next();
            }
            out.push('\n');
        } else {
            out.push(c);
        }
    }
    out
}

pub fn restore(text: &str, eol: Eol) -> String {
    match eol {
        Eol::Lf => text.to_string(),
        Eol::Crlf => text.replace('\n', "\r\n"),
    }
}

/// `original` から変わっていない行の改行を元のまま残し、追加された行には `eol` を使う。
pub fn restore_from(text: &str, original: &str, eol: Eol) -> String {
    let old = split_lines(original);
    if old
        .iter()
        .all(|(_, end)| end.is_empty() || *end == eol.as_str())
    {
        return restore(text, eol);
    }

    let old_lines: Vec<&str> = old.iter().map(|(line, _)| *line).collect();
    let new_lines: Vec<&str> = text.split('\n').collect();
    let mut ends = vec![eol.as_str(); new_lines.len()];
    // NOTE: `Algorithm::Myers` は速さを優先し、変わっていない行を変更と見なすことがある。
    for op in capture_diff_slices_deadline(
        Algorithm::RawMyers,
        &old_lines,
        &new_lines,
        Some(Instant::now() + DIFF_TIMEOUT),
    ) {
        let (old_index, new_index, len) = match op {
            DiffOp::Equal {
                old_index,
                new_index,
                len,
            } => (old_index, new_index, len),
            // 行の中身だけを変えた場合に、その行の改行は変えない。
            DiffOp::Replace {
                old_index,
                old_len,
                new_index,
                new_len,
            } => (old_index, new_index, old_len.min(new_len)),
            DiffOp::Delete { .. } | DiffOp::Insert { .. } => continue,
        };
        for i in 0..len {
            let end = old[old_index + i].1;
            if !end.is_empty() {
                ends[new_index + i] = end;
            }
        }
    }

    let mut out = String::with_capacity(text.len() + new_lines.len());
    let last = new_lines.len() - 1;
    for (i, line) in new_lines.iter().enumerate() {
        out.push_str(line);
        if i < last {
            out.push_str(ends[i]);
        }
    }
    out
}

/// 行と、その行の改行に分ける。最後の要素の改行は常に空になる。
fn split_lines(text: &str) -> Vec<(&str, &str)> {
    let mut lines = Vec::new();
    let mut rest = text;
    while let Some(at) = rest.find(['\r', '\n']) {
        let len = if rest[at..].starts_with("\r\n") { 2 } else { 1 };
        lines.push((&rest[..at], &rest[at..at + len]));
        rest = &rest[at + len..];
    }
    lines.push((rest, ""));
    lines
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn detects_lf() {
        assert_eq!(detect("a\nb\nc"), Eol::Lf);
    }

    #[test]
    fn detects_crlf() {
        assert_eq!(detect("a\r\nb\r\nc"), Eol::Crlf);
    }

    #[test]
    fn mixed_takes_the_majority() {
        assert_eq!(detect("a\r\nb\nc\r\nd\r\n"), Eol::Crlf);
        assert_eq!(detect("a\nb\nc\r\n"), Eol::Lf);
    }

    #[test]
    fn no_newline_falls_back_to_platform_default() {
        assert_eq!(detect("single line"), Eol::platform_default());
        assert_eq!(detect(""), Eol::platform_default());
    }

    #[test]
    fn normalize_converts_crlf_and_bare_cr() {
        assert_eq!(normalize("a\r\nb\rc\nd"), "a\nb\nc\nd");
    }

    #[test]
    fn normalize_is_a_noop_without_cr() {
        assert_eq!(normalize("a\nb\n"), "a\nb\n");
    }

    #[test]
    fn round_trip_preserves_bytes() {
        for original in ["a\r\nb\r\nc\r\n", "a\nb\nc\n", "a\r\nb\r\n"] {
            let eol = detect(original);
            let normalized = normalize(original);
            assert_eq!(restore(&normalized, eol), original, "input: {original:?}");
        }
    }

    #[test]
    fn trailing_newline_is_preserved() {
        assert_eq!(normalize("a\r\n"), "a\n");
        assert_eq!(normalize("a"), "a");
        assert_eq!(restore("a\n", Eol::Crlf), "a\r\n");
        assert_eq!(restore("a", Eol::Crlf), "a");
    }

    const MIXED: &str = "a\r\nb\nc\r\nd\re\r\n";

    #[test]
    fn untouched_mixed_endings_are_preserved() {
        for original in [MIXED, "a\nb\r\nc\n", "a\rb\rc", "\r\n\n\r\n\n"] {
            for eol in [Eol::Lf, Eol::Crlf] {
                assert_eq!(
                    restore_from(&normalize(original), original, eol),
                    original,
                    "input: {original:?}"
                );
            }
        }
    }

    #[test]
    fn editing_a_line_keeps_every_ending() {
        assert_eq!(
            restore_from("a\nB\nc\nd\ne\n", MIXED, Eol::Crlf),
            "a\r\nB\nc\r\nd\re\r\n"
        );
    }

    #[test]
    fn added_lines_use_the_given_ending() {
        assert_eq!(
            restore_from("new\na\nb\nnew\nc\nd\ne\nlast\n", MIXED, Eol::Crlf),
            "new\r\na\r\nb\nnew\r\nc\r\nd\re\r\nlast\r\n"
        );
    }

    #[test]
    fn removed_lines_do_not_shift_the_endings() {
        assert_eq!(restore_from("b\nc\ne\n", MIXED, Eol::Crlf), "b\nc\r\ne\r\n");
    }

    #[test]
    fn appending_after_a_line_without_an_ending() {
        assert_eq!(
            restore_from("a\nb\nc\nd", "a\r\nb\nc", Eol::Crlf),
            "a\r\nb\nc\r\nd"
        );
    }

    #[test]
    fn large_mixed_files_finish_in_time() {
        let original: String = (0..100_000)
            .map(|i| format!("line {i}{}", if i % 3 == 0 { "\n" } else { "\r\n" }))
            .collect();
        let edited: String = (0..100_000).rev().map(|i| format!("line {i}\n")).collect();
        let started = Instant::now();
        restore_from(&edited, &original, Eol::Crlf);
        assert!(started.elapsed() < Duration::from_secs(10));
    }
}
