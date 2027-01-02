//! Where sync files live. The merge logic only talks to `Transport`, so another kind of storage
//! (a direct WebDAV, S3, Google Drive, OneDrive, Dropbox or iCloud connection through Apache
//! OpenDAL) can be added later without touching it.
//!
//! The rule every transport keeps: a device writes and removes only inside its own folder,
//! `devices/<its id>/`. It may read every device's folder. No two devices ever write the same
//! file, so a plain file-sync service can't create conflicts.

use std::{
    collections::BTreeSet,
    io::{self, Write},
    path::{Path, PathBuf},
};

use super::{is_device_id, ops};

pub trait Transport: Send + Sync {
    /// Ids of the device folders present (anything that isn't a device id is ignored).
    fn devices(&self) -> io::Result<Vec<String>>;
    /// Names of the sync files in a device's folder: `device.json`, `snapshot.json` and
    /// `changes-<n>.jsonl`. Anything else (temporary files, "conflicted copy" files) is ignored.
    fn list(&self, device: &str) -> io::Result<Vec<String>>;
    fn read(&self, device: &str, name: &str) -> io::Result<Vec<u8>>;
    /// Replaces a file in this device's own folder in one step: readers see the old file or the
    /// new one, never half of it.
    fn write_atomic(&self, name: &str, bytes: &[u8]) -> io::Result<()>;
    /// The sync files `write_atomic` made and `remove` can remove.
    fn own_files(&self) -> io::Result<Vec<String>>;
    /// Removes a file from this device's own folder. A file that's already gone is fine.
    fn remove(&self, name: &str) -> io::Result<()>;
    /// Format folders newer than this version's (`v2`, …), from a newer Fontface elsewhere.
    fn newer_formats(&self) -> Vec<String>;
}

/// The folder all sync files go in, inside the folder the user picks.
pub const ROOT: &str = "Fontface Sync";

/// Whether a folder's name is [`ROOT`], or what a sync app calls a second `ROOT`.
///
/// Two computers that start syncing within moments each make a `ROOT` before the other's has
/// arrived. Google Drive keeps both, and one is renamed "Fontface Sync 2" or "Fontface Sync (1)";
/// other services add "conflicted copy". Each computer then writes in its own, so both are read.
/// Names a person might give an old copy ("Fontface Sync old") don't count.
pub fn is_root(name: &str) -> bool {
    let Some(rest) = name.strip_prefix(ROOT) else { return false };
    let number = rest.trim().trim_start_matches('(').trim_end_matches(')');
    rest.is_empty()
        || (rest.starts_with([' ', '(']) && !number.is_empty() && number.len() <= 3 && number.bytes().all(|b| b.is_ascii_digit()))
        || rest.to_lowercase().contains("conflict")
}
const FORMAT_DIR: &str = "v1";

/// A folder that something else keeps in sync: iCloud Drive, OneDrive, Google Drive, Dropbox,
/// the Nextcloud or Seafile client, Syncthing, an rclone mount.
pub struct FolderTransport {
    picked: PathBuf,
    /// `<picked folder>/Fontface Sync`. This device writes only here.
    root: PathBuf,
    device: String,
}

impl FolderTransport {
    pub fn new(picked: &Path, device: &str) -> Self {
        FolderTransport { picked: picked.to_path_buf(), root: picked.join(ROOT), device: device.to_string() }
    }

    fn devices_dir(&self) -> PathBuf {
        self.root.join(FORMAT_DIR).join("devices")
    }

    fn own_dir(&self) -> PathBuf {
        self.devices_dir().join(&self.device)
    }

    /// The devices folder this device writes in.
    pub fn watch_dir(&self) -> PathBuf {
        self.devices_dir()
    }

    /// Every devices folder to read and watch: this device's first, then those in second copies of
    /// the sync folder (`is_root`).
    pub fn devices_dirs(&self) -> Vec<PathBuf> {
        let mut extra: Vec<PathBuf> = std::fs::read_dir(&self.picked)
            .into_iter()
            .flatten()
            .filter_map(Result::ok)
            .filter(|e| e.file_name().to_str().is_some_and(|n| n != ROOT && is_root(n)))
            .map(|e| e.path().join(FORMAT_DIR).join("devices"))
            .filter(|d| d.is_dir())
            .collect();
        extra.sort();
        extra.insert(0, self.devices_dir());
        extra
    }

    /// True for a path inside this device's own folder (its own writes, not worth waking for).
    pub fn is_own(&self, path: &Path) -> bool {
        path.starts_with(self.own_dir())
    }

    /// A device's files of this name, one for each copy of the sync folder that has it.
    fn read_all(&self, device: &str, name: &str) -> Vec<io::Result<Vec<u8>>> {
        let read = |path: PathBuf| {
            if std::fs::metadata(&path)?.len() > ops::MAX_FILE as u64 {
                return Err(io::Error::new(io::ErrorKind::InvalidData, "file too big"));
            }
            std::fs::read(path)
        };
        self.devices_dirs().into_iter().map(|d| d.join(device).join(name)).filter(|p| p.exists()).map(read).collect()
    }
}

fn is_sync_file(name: &str) -> bool {
    name == ops::DEVICE_NAME || name == ops::SNAPSHOT_NAME || ops::change_seq(name).is_some()
}

/// Names of the sync files in a folder, sorted. None if it isn't there.
fn sync_files(dir: &Path) -> io::Result<Vec<String>> {
    if !dir.exists() {
        return Ok(Vec::new());
    }
    let mut out = Vec::new();
    for entry in std::fs::read_dir(dir)? {
        let entry = entry?;
        let name = entry.file_name().to_string_lossy().into_owned();
        if is_sync_file(&name) && entry.file_type().is_ok_and(|t| t.is_file()) {
            out.push(name);
        }
    }
    out.sort();
    Ok(out)
}

impl Transport for FolderTransport {
    fn devices(&self) -> io::Result<Vec<String>> {
        let mut out = BTreeSet::new();
        for dir in self.devices_dirs().into_iter().filter(|d| d.exists()) {
            for entry in std::fs::read_dir(dir)? {
                let entry = entry?;
                let name = entry.file_name().to_string_lossy().into_owned();
                if is_device_id(&name) && entry.file_type().is_ok_and(|t| t.is_dir()) {
                    out.insert(name);
                }
            }
        }
        Ok(out.into_iter().collect())
    }

    fn list(&self, device: &str) -> io::Result<Vec<String>> {
        if !is_device_id(device) {
            return Ok(Vec::new());
        }
        let mut out = BTreeSet::new();
        for dir in self.devices_dirs() {
            out.extend(sync_files(&dir.join(device))?);
        }
        Ok(out.into_iter().collect())
    }

    fn read(&self, device: &str, name: &str) -> io::Result<Vec<u8>> {
        if !is_device_id(device) || !is_sync_file(name) {
            return Err(io::Error::new(io::ErrorKind::InvalidInput, "not a sync file"));
        }
        let mut found = self.read_all(device, name);
        // A device that moved from one copy of the sync folder to another left older files behind.
        // A change file's number is never used twice, but the other two are rewritten: the newest
        // that can be read counts.
        if found.len() > 1 && ops::change_seq(name).is_none() {
            let age = |bytes: &io::Result<Vec<u8>>| {
                let bytes = bytes.as_ref().ok()?;
                match name {
                    ops::SNAPSHOT_NAME => ops::read_snapshot(bytes, device).ok().map(|s| s.upto),
                    _ => ops::read_device(bytes).ok().map(|d| d.last_seen),
                }
            };
            found.sort_by_cached_key(|b| std::cmp::Reverse(age(b)));
        }
        let first = found.iter().position(Result::is_ok).unwrap_or(0);
        if found.is_empty() {
            return Err(io::Error::from(io::ErrorKind::NotFound));
        }
        found.swap_remove(first)
    }

    fn own_files(&self) -> io::Result<Vec<String>> {
        sync_files(&self.own_dir())
    }

    fn write_atomic(&self, name: &str, bytes: &[u8]) -> io::Result<()> {
        if !is_sync_file(name) {
            return Err(io::Error::new(io::ErrorKind::InvalidInput, "not a sync file"));
        }
        let dir = self.own_dir();
        std::fs::create_dir_all(&dir)?;
        // Same folder, so the rename is one step. The leading dot and odd ending keep readers
        // (and most sync services) from picking up the unfinished file.
        let tmp = dir.join(format!(".{name}.{}.tmp", std::process::id()));
        let result = (|| {
            let mut f = std::fs::File::create(&tmp)?;
            f.write_all(bytes)?;
            f.sync_all()?;
            drop(f);
            std::fs::rename(&tmp, dir.join(name))
        })();
        if result.is_err() {
            let _ = std::fs::remove_file(&tmp);
        }
        result
    }

    fn remove(&self, name: &str) -> io::Result<()> {
        if !is_sync_file(name) {
            return Err(io::Error::new(io::ErrorKind::InvalidInput, "not a sync file"));
        }
        match std::fs::remove_file(self.own_dir().join(name)) {
            Err(e) if e.kind() == io::ErrorKind::NotFound => Ok(()),
            other => other,
        }
    }

    fn newer_formats(&self) -> Vec<String> {
        let Ok(entries) = std::fs::read_dir(&self.root) else { return Vec::new() };
        let mut out: Vec<String> = entries
            .filter_map(Result::ok)
            .map(|e| e.file_name().to_string_lossy().into_owned())
            .filter(|n| n.strip_prefix('v').and_then(|v| v.parse::<u32>().ok()).is_some_and(|v| v > ops::VERSION))
            .collect();
        out.sort();
        out
    }
}
