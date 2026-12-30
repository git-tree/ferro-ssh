mod ai;
mod appicon;
mod autobackup;
mod background;
mod backup;
mod monitor;
mod sftp;
mod ssh;
mod state;
mod updater;

use tauri::Manager;

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(state::AppState::default())
        .manage(updater::PendingAppUpdate::default())
        .setup(|app| {
            if let Err(error) = state::load_state(app.handle()) {
                eprintln!("[ferro-ssh] 启动时加载本地数据失败：{error}");
            }
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.set_title("Ferro SSH");
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            state::list_connections,
            state::save_connection,
            state::delete_connection,
            state::duplicate_connection,
            state::list_folders,
            state::save_folder,
            state::delete_folder,
            state::move_connection,
            backup::export_backup,
            backup::import_backup,
            autobackup::get_auto_backup_settings,
            autobackup::update_auto_backup_settings,
            autobackup::run_auto_backup,
            autobackup::list_auto_backups,
            autobackup::import_auto_backup,
            ai::get_ai_settings,
            ai::save_ai_settings,
            ai::ai_chat,
            appicon::set_app_icon,
            background::read_background_image,
            monitor::server_status,
            ssh::ssh_connect,
            ssh::ssh_write,
            ssh::ssh_resize,
            ssh::ssh_disconnect,
            ssh::ssh_host_key_response,
            sftp::sftp_list,
            sftp::sftp_local_file_info,
            sftp::sftp_upload_local,
            sftp::sftp_upload_bytes,
            sftp::sftp_upload_begin,
            sftp::sftp_upload_chunk,
            sftp::sftp_upload_finish,
            sftp::sftp_upload_abort,
            sftp::sftp_download_file,
            sftp::sftp_download_dir,
            sftp::sftp_read_file,
            sftp::sftp_read_file_range,
            sftp::sftp_write_file,
            sftp::sftp_create_dir,
            sftp::sftp_create_file,
            sftp::sftp_rename,
            sftp::sftp_delete,
            sftp::sftp_chmod,
            updater::check_app_update,
            updater::install_app_update,
        ])
        .run(tauri::generate_context!())
        .expect("failed to run Ferro SSH");
}
