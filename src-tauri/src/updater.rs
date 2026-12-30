use std::sync::{
    atomic::{AtomicU64, Ordering},
    Mutex,
};

use serde::Serialize;
use tauri::{AppHandle, Emitter, State};
use tauri_plugin_updater::{Update, UpdaterExt};
use time::{format_description::well_known::Rfc3339, OffsetDateTime};

#[derive(Default)]
pub struct PendingAppUpdate {
    update: Mutex<Option<Update>>,
    no_proxy: Mutex<bool>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppUpdateInfo {
    pub version: String,
    pub current_version: String,
    pub notes: String,
    pub date: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct AppUpdateProgress {
    downloaded: u64,
    total: Option<u64>,
}

async fn check_with_fallback(app: &AppHandle) -> Result<(Option<Update>, bool), String> {
    let updater = app
        .updater_builder()
        .build()
        .map_err(|error| error.to_string())?;
    match updater.check().await {
        Ok(update) => Ok((update, false)),
        Err(error) => {
            eprintln!("[ferro-ssh] 通过系统代理检查更新失败，改为直连重试：{error}");
            let updater = app
                .updater_builder()
                .no_proxy()
                .build()
                .map_err(|error| error.to_string())?;
            let update = updater.check().await.map_err(|error| error.to_string())?;
            Ok((update, true))
        }
    }
}

fn format_update_date(value: OffsetDateTime) -> String {
    value
        .format(&Rfc3339)
        .unwrap_or_else(|_| value.unix_timestamp().to_string())
}

fn to_info(update: &Update) -> AppUpdateInfo {
    AppUpdateInfo {
        version: update.version.clone(),
        current_version: update.current_version.clone(),
        notes: update
            .body
            .as_deref()
            .map(str::trim)
            .filter(|value| !value.is_empty())
            .unwrap_or("修复问题并改进体验。")
            .to_string(),
        date: update.date.map(format_update_date),
    }
}

#[tauri::command]
pub async fn check_app_update(
    app: AppHandle,
    pending: State<'_, PendingAppUpdate>,
) -> Result<Option<AppUpdateInfo>, String> {
    let (update, no_proxy) = check_with_fallback(&app).await?;
    let info = update.as_ref().map(to_info);
    *pending.update.lock().map_err(|error| error.to_string())? = update;
    *pending.no_proxy.lock().map_err(|error| error.to_string())? = no_proxy;
    Ok(info)
}

#[tauri::command]
pub async fn install_app_update(
    app: AppHandle,
    pending: State<'_, PendingAppUpdate>,
) -> Result<(), String> {
    let mut update = pending
        .update
        .lock()
        .map_err(|error| error.to_string())?
        .take();
    let mut no_proxy = *pending.no_proxy.lock().map_err(|error| error.to_string())?;

    if update.is_none() {
        let (checked, checked_no_proxy) = check_with_fallback(&app).await?;
        update = checked;
        no_proxy = checked_no_proxy;
    }

    let Some(mut update) = update else {
        return Err("当前没有可安装的新版本".into());
    };
    update.no_proxy = no_proxy;

    let downloaded = AtomicU64::new(0);
    app.emit(
        "app-update://progress",
        AppUpdateProgress {
            downloaded: 0,
            total: None,
        },
    )
    .ok();

    update
        .download_and_install(
            |chunk, total| {
                let downloaded = downloaded.fetch_add(chunk as u64, Ordering::Relaxed) + chunk as u64;
                let _ = app.emit(
                    "app-update://progress",
                    AppUpdateProgress { downloaded, total },
                );
            },
            || {
                let downloaded = downloaded.load(Ordering::Relaxed);
                let _ = app.emit(
                    "app-update://progress",
                    AppUpdateProgress {
                        downloaded,
                        total: Some(downloaded),
                    },
                );
            },
        )
        .await
        .map_err(|error| error.to_string())?;

    Ok(())
}

#[cfg(test)]
mod tests {
    use super::format_update_date;
    use time::{Date, Month, PrimitiveDateTime, Time, UtcOffset};

    #[test]
    fn formats_update_date_as_rfc3339() {
        let value = PrimitiveDateTime::new(
            Date::from_calendar_date(2026, Month::December, 30).unwrap(),
            Time::from_hms(6, 43, 0).unwrap(),
        )
        .assume_offset(UtcOffset::UTC);
        assert_eq!(format_update_date(value), "2026-12-30T06:43:00Z");
    }
}
