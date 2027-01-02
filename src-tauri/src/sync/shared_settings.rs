//! Which app settings sync shares, and how they're named in changes.
//!
//! Shared: how Fontface looks and lists fonts. Everything about one computer (opening and
//! closing, the Dock, turning fonts on and off, backups, updates) stays on it, and so does where
//! you were last (the font page's tab).
//!
//! A setting made of parts (the sidebar's sections, the preview's styling) is shared part by part,
//! as `sidebar.tags`, so hiding a section here and another one there keeps both changes.

use std::collections::BTreeMap;

use serde_json::{json, Value};

use crate::settings::{apply_patch, AppSettings};

/// Setting → value, with `setting.part` for the ones in [`IN_PARTS`].
pub type Shared = BTreeMap<String, Value>;

const SHARED: &[&str] = &[
    "theme",
    "translucency",
    "previewText",
    "previewSize",
    "preview",
    "layout",
    "sort",
    "tableColumns",
    "tableDensity",
    "sidebar",
    "showInstalledInAll",
    "groupStyles",
    "groupByName",
    "googlePreviews",
    "catalogYoursFirst",
];
const IN_PARTS: &[&str] = &["sidebar", "preview"];

/// The settings to share, as they are now.
pub fn of(settings: &AppSettings) -> Shared {
    let Ok(Value::Object(all)) = serde_json::to_value(settings) else { return Shared::new() };
    let mut out = Shared::new();
    for name in SHARED {
        match all.get(*name) {
            Some(Value::Object(parts)) if IN_PARTS.contains(name) => {
                out.extend(parts.iter().map(|(part, v)| (format!("{name}.{part}"), v.clone())));
            }
            Some(v) => {
                out.insert(name.to_string(), v.clone());
            }
            None => {}
        }
    }
    out
}

/// The settings with these values. One at a time, so a value this version can't use (from a newer
/// Fontface, or damaged) is skipped and the rest still apply. Anything not shared is skipped too.
pub fn with(settings: &AppSettings, values: &Shared) -> AppSettings {
    let mut next = settings.clone();
    for (name, value) in values {
        let (setting, part) = match name.split_once('.') {
            Some((s, p)) => (s, Some(p)),
            None => (name.as_str(), None),
        };
        if !SHARED.contains(&setting) || part.is_some() != IN_PARTS.contains(&setting) {
            continue;
        }
        let patch = match part {
            Some(part) => json!({ setting: { part: value } }),
            None => json!({ setting: value }),
        };
        match apply_patch(&next, &patch) {
            Ok(s) => next = s,
            Err(e) => eprintln!("fontface: sync: leaving {name} as it is: {e}"),
        }
    }
    next
}
