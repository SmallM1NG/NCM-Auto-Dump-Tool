//! Shared decode pipeline used by both the folder watcher and manual drops.
//!
//! One file at a time, in queue order. Every step reports progress on the
//! `queue-progress` event and writes a line to the run log.

use serde_json::json;
use tauri::Emitter;

use crate::settings::Config;

/// Everything one job needs, decoupled from where the file came from.
pub struct Job {
    pub input: String,
    pub filename: String,
    /// Which worker row should show this file.
    pub slot: usize,
    /// Files queued behind this one, for the UI counter.
    pub pending: usize,
    /// Files already finished in this session.
    pub processed: usize,
}

/// Run the full pipeline for one NCM file.
///
/// Returns `Ok(output)` on success or the error message on failure; the caller
/// owns counters, notifications and the lifetime total.
pub fn process_job(app: &tauri::AppHandle, cfg: &Config, output: &std::path::Path, job: &Job) -> Result<std::path::PathBuf, String> {
    let input = std::path::Path::new(&job.input);
    let filename = job.filename.clone();
    let pending = job.pending;
    let done = job.processed;
    let stage = |status: &str, pct: u8| {
        let _ = app.emit("queue-progress", json!({
            "state": "processing", "slot": job.slot, "file": filename, "status": status,
            "progress": pct, "queued": pending, "processed": done
        }));
    };

    let size = std::fs::metadata(input).map(|m| format!("{:.2} MB", m.len() as f64 / 1048576.0)).unwrap_or_else(|_| "大小未知".into());
    crate::logger::write(Some(app), "INFO", format!("开始处理: {} ({})", filename, size));

    let options = crate::ncm_decrypt::OutputOptions { embed_lrc: cfg.embed_lrc, minimal_metadata: cfg.minimal_metadata };
    let result = crate::ncm_decrypt::process_ncm_file_with_options(input, output, options, |stage_name, pct| {
        let _ = app.emit("queue-progress", json!({
            "state": "processing", "slot": job.slot, "file": filename, "status": stage_name,
            "progress": pct, "queued": pending, "processed": done
        }));
    });
    let (out, report) = match result {
        Ok(v) => v,
        Err(e) => return Err(e.to_string()),
    };
    crate::logger::write(Some(app), "INFO", format!("解密完成: {} → {}", filename, out.file_name().unwrap_or_default().to_string_lossy()));
    match report.cover_bytes {
        Some(n) => crate::logger::write(Some(app), "INFO", format!("写入封面: {} 字节", n)),
        None => crate::logger::write(Some(app), "INFO", "该文件不包含封面，跳过写入封面"),
    }
    if let Some(n) = report.lyrics_bytes {
        crate::logger::write(Some(app), "INFO", format!("写入歌词: {} 字节", n));
    } else if report.lyrics_missing {
        crate::logger::write(Some(app), "INFO", "未发现同名 LRC 文件，跳过写入歌词");
    }
    if report.minimal {
        crate::logger::write(Some(app), "INFO", "极简模式: 已精简元数据");
    }

    if cfg.shred_mode {
        stage("删除原始文件", 99);
        let ncm_ok = std::fs::remove_file(input).is_ok();
        let lrc_ok = std::fs::remove_file(input.with_extension("lrc")).is_ok();
        crate::logger::write(Some(app), if ncm_ok {"INFO"} else {"ERROR"}, format!("删除原始文件: NCM={} LRC={}", if ncm_ok {"成功"} else {"失败"}, if lrc_ok {"成功"} else {"无或失败"}));
    }

    Ok(out)
}
