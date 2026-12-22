use std::sync::{
    atomic::{AtomicU64, Ordering},
    Mutex,
};

use serde::Serialize;
use tauri::{AppHandle, Emitter, State};
use tauri_plugin_updater::{Update, UpdaterExt};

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
        date: update.date.map(|value| value.to_string()),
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
