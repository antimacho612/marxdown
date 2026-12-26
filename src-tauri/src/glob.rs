use std::path::Path;

/// `**` はセグメント数に対して分岐するため、上限を設ける。
const MAX_SEGMENTS: usize = 32;

pub const MAX_PATTERNS: usize = 64;

pub const MAX_PATTERN_LEN: usize = 256;

#[derive(Debug, Clone, PartialEq, Eq)]
enum Segment {
    AnyDepth,
    Name(String),
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Pattern {
    segments: Vec<Segment>,
}

impl Pattern {
    pub fn parse(source: &str) -> Option<Self> {
        let source = source.trim();
        if source.is_empty() || source.len() > MAX_PATTERN_LEN {
            return None;
        }

        let normalized = source.replace('\\', "/");
        let mut body = normalized.as_str();
        while let Some(rest) = body.strip_prefix("./") {
            body = rest;
        }
        let body = body.trim_matches('/');
        if body.is_empty() {
            return None;
        }

        let anchored = body.contains('/');
        let mut segments = Vec::new();
        if !anchored {
            segments.push(Segment::AnyDepth);
        }
        for part in body.split('/') {
            if part.is_empty() || part == "." {
                continue;
            }
            let segment = if part == "**" {
                Segment::AnyDepth
            } else {
                Segment::Name(fold_case(part))
            };
            if segment == Segment::AnyDepth && segments.last() == Some(&Segment::AnyDepth) {
                continue;
            }
            segments.push(segment);
        }

        if segments.len() > MAX_SEGMENTS || !segments.iter().any(|s| matches!(s, Segment::Name(_)))
        {
            return None;
        }
        Some(Self { segments })
    }

    /// NOTE: 絶対パスを渡してはいけない。
    pub fn matches(&self, relative: &Path) -> bool {
        let parts: Vec<String> = relative
            .components()
            .map(|c| fold_case(&c.as_os_str().to_string_lossy()))
            .collect();
        match_segments(&self.segments, &parts)
    }
}

#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct PatternSet {
    patterns: Vec<Pattern>,
}

impl PatternSet {
    pub fn new(sources: &[String]) -> Self {
        Self {
            patterns: sources
                .iter()
                .filter_map(|source| Pattern::parse(source))
                .take(MAX_PATTERNS)
                .collect(),
        }
    }

    pub fn is_empty(&self) -> bool {
        self.patterns.is_empty()
    }

    pub fn matches(&self, relative: &Path) -> bool {
        self.patterns.iter().any(|p| p.matches(relative))
    }
}

fn fold_case(value: &str) -> String {
    if cfg!(windows) {
        value.to_lowercase()
    } else {
        value.to_owned()
    }
}

fn match_segments(segments: &[Segment], parts: &[String]) -> bool {
    match segments.split_first() {
        None => parts.is_empty(),
        Some((Segment::AnyDepth, rest)) => {
            (0..=parts.len()).any(|skip| match_segments(rest, &parts[skip..]))
        }
        Some((Segment::Name(name), rest)) => match parts.split_first() {
            Some((part, tail)) => match_name(name, part) && match_segments(rest, tail),
            None => false,
        },
    }
}

fn match_name(pattern: &str, name: &str) -> bool {
    let pattern: Vec<char> = pattern.chars().collect();
    let name: Vec<char> = name.chars().collect();

    let mut p = 0;
    let mut n = 0;
    let mut star: Option<(usize, usize)> = None;

    while n < name.len() {
        match pattern.get(p) {
            Some('*') => {
                star = Some((p, n));
                p += 1;
            }
            Some('?') => {
                p += 1;
                n += 1;
            }
            Some(c) if *c == name[n] => {
                p += 1;
                n += 1;
            }
            _ => {
                let Some((star_p, star_n)) = star else {
                    return false;
                };
                p = star_p + 1;
                n = star_n + 1;
                star = Some((star_p, n));
            }
        }
    }

    pattern[p..].iter().all(|c| *c == '*')
}

#[cfg(test)]
mod tests {
    use super::*;

    fn matches(pattern: &str, path: &str) -> bool {
        Pattern::parse(pattern)
            .unwrap_or_else(|| panic!("読み取れないパターン: {pattern}"))
            .matches(Path::new(path))
    }

    #[test]
    fn a_pattern_without_a_slash_matches_the_name_at_any_depth() {
        assert!(matches("dist", "dist"));
        assert!(matches("dist", "a/b/dist"));
        assert!(matches("dist", "a/dist"));
        assert!(!matches("dist", "a/dist/b"), "一致するのは名前そのものだけ");
        assert!(!matches("dist", "distribution"));
    }

    #[test]
    fn a_pattern_with_a_slash_is_anchored_at_the_base() {
        assert!(matches("docs/generated", "docs/generated"));
        assert!(!matches("docs/generated", "a/docs/generated"));
        assert!(matches("**/build", "a/b/build"));
        assert!(matches("**/build", "build"), "`**` は 0 個にも一致する");
    }

    #[test]
    fn star_does_not_cross_a_separator() {
        assert!(matches("*.tmp", "a.tmp"));
        assert!(matches("*.tmp", "docs/a.tmp"));
        assert!(!matches("docs/*", "docs/a/b"));
        assert!(matches("docs/*", "docs/a"));
    }

    #[test]
    fn question_mark_matches_exactly_one_character() {
        assert!(matches("a?c", "abc"));
        assert!(!matches("a?c", "ac"));
        assert!(!matches("a?c", "abbc"));
    }

    #[test]
    fn backtracking_finds_a_match_after_a_failed_attempt() {
        assert!(matches("*.md", "a.b.md"));
        assert!(matches("*a*b*", "xxayybzz"));
        assert!(!matches("*a*b*c", "xxayyb"));
    }

    #[test]
    fn separators_may_be_written_either_way() {
        assert!(matches("docs\\generated", "docs/generated"));
        assert!(matches("./docs/generated", "docs/generated"));
        assert!(matches("/docs/generated/", "docs/generated"));
    }

    #[test]
    fn empty_patterns_are_rejected() {
        assert_eq!(Pattern::parse(""), None);
        assert_eq!(Pattern::parse("   "), None);
        assert_eq!(Pattern::parse("/"), None);
        assert_eq!(Pattern::parse("./"), None);
        assert_eq!(Pattern::parse("."), None);
        assert_eq!(Pattern::parse("**"), None, "木ごと隠すパターンは受けない");
        assert_eq!(Pattern::parse(&"a/".repeat(MAX_SEGMENTS + 1)), None);
        assert_eq!(Pattern::parse(&"a".repeat(MAX_PATTERN_LEN + 1)), None);
    }

    #[test]
    fn a_set_drops_the_unreadable_ones_and_keeps_the_rest() {
        let set = PatternSet::new(&[String::new(), "dist".into(), "   ".into()]);

        assert!(!set.is_empty());
        assert!(set.matches(Path::new("a/dist")));
        assert!(!set.matches(Path::new("a/src")));
    }

    #[test]
    fn an_empty_set_matches_nothing() {
        let set = PatternSet::new(&[]);

        assert!(set.is_empty());
        assert!(!set.matches(Path::new("dist")));
    }

    #[test]
    fn case_sensitivity_follows_the_platform() {
        assert_eq!(matches("dist", "DIST"), cfg!(windows));
    }

    #[test]
    fn consecutive_any_depth_segments_are_folded() {
        let pattern = Pattern::parse("**/**/a").unwrap();

        assert_eq!(pattern.segments.len(), 2);
        assert!(pattern.matches(Path::new("x/y/a")));
    }
}
