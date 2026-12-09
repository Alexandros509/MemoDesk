mod auth_loopback;
mod obsidian_bridge;

use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;
use tauri::{
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    Manager, State, WebviewUrl, WebviewWindowBuilder, WindowEvent,
};
use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Modifiers, Shortcut, ShortcutState};

/// Tauri 2 default WebView2 feature flags that must be preserved whenever
/// `additional_browser_args` is specified (otherwise Tauri's defaults are replaced).
#[cfg(target_os = "windows")]
const TAURI_DEFAULT_WV2_FEATURES: &str =
    "--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection";

#[cfg(target_os = "windows")]
const LOW_MEMORY_INIT_SCRIPT: &str =
    "window.__MEMODESK_LOW_MEMORY__ = true; if (document.documentElement) { document.documentElement.setAttribute('data-low-memory', 'true'); }";

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
struct PcRuntimePrefsFile {
    #[serde(default)]
    low_memory_mode: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct PcRuntimePrefsStatus {
    low_memory_mode: bool,
    active_low_memory_mode: bool,
}

struct ActiveLowMemoryState(bool);

fn pc_prefs_path(app: &tauri::AppHandle) -> Option<PathBuf> {
    app.path()
        .app_config_dir()
        .ok()
        .map(|dir| dir.join("pc_prefs.json"))
}

fn load_pc_prefs(app: &tauri::AppHandle) -> PcRuntimePrefsFile {
    let Some(path) = pc_prefs_path(app) else {
        return PcRuntimePrefsFile::default();
    };
    let Ok(raw) = fs::read_to_string(&path) else {
        return PcRuntimePrefsFile::default();
    };
    serde_json::from_str::<PcRuntimePrefsFile>(&raw).unwrap_or_default()
}

fn save_pc_prefs(app: &tauri::AppHandle, prefs: &PcRuntimePrefsFile) -> Result<(), String> {
    let path = pc_prefs_path(app)
        .ok_or_else(|| "앱 설정 경로를 확인할 수 없습니다.".to_string())?;
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|err| format!("설정 폴더 생성 실패: {err}"))?;
    }
    let body = serde_json::to_string_pretty(prefs)
        .map_err(|err| format!("설정 직렬화 실패: {err}"))?;
    fs::write(&path, body).map_err(|err| format!("설정 저장 실패: {err}"))?;
    Ok(())
}

#[tauri::command]
fn get_pc_runtime_prefs(
    app: tauri::AppHandle,
    active: State<'_, ActiveLowMemoryState>,
) -> PcRuntimePrefsStatus {
    let saved = load_pc_prefs(&app);
    PcRuntimePrefsStatus {
        low_memory_mode: cfg!(target_os = "windows") && saved.low_memory_mode,
        active_low_memory_mode: active.0,
    }
}

#[tauri::command]
fn set_low_memory_mode(
    app: tauri::AppHandle,
    active: State<'_, ActiveLowMemoryState>,
    enabled: bool,
) -> Result<PcRuntimePrefsStatus, String> {
    if !cfg!(target_os = "windows") {
        return Err("저메모리 모드는 Windows WebView2에서만 지원합니다.".to_string());
    }
    let prefs = PcRuntimePrefsFile {
        low_memory_mode: enabled,
    };
    save_pc_prefs(&app, &prefs)?;
    Ok(PcRuntimePrefsStatus {
        low_memory_mode: enabled,
        active_low_memory_mode: active.0,
    })
}

#[tauri::command]
fn relaunch_app(app: tauri::AppHandle) {
    // Release the single-instance lock explicitly before requesting restart so the newly spawned
    // instance can never collide with a lingering mutex on Windows.
    #[cfg(not(any(target_os = "android", target_os = "ios")))]
    tauri_plugin_single_instance::destroy(&app);
    app.request_restart();
}

fn show_main_window(app: &tauri::AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
    }
}

fn toggle_main_window(app: &tauri::AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let is_visible = window.is_visible().unwrap_or(true);
        let is_minimized = window.is_minimized().unwrap_or(false);
        if is_visible && !is_minimized {
            let _ = window.hide();
        } else {
            show_main_window(app);
        }
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default();

    // Register single-instance FIRST so a duplicate launch exits immediately and focuses the existing tray window
    #[cfg(not(any(target_os = "android", target_os = "ios")))]
    let builder = builder.plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
        show_main_window(app);
    }));

    builder
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, shortcut, event| {
                    if event.state() == ShortcutState::Pressed
                        && shortcut.matches(Modifiers::CONTROL | Modifiers::ALT, Code::KeyM)
                    {
                        toggle_main_window(app);
                    }
                })
                .build(),
        )
        .invoke_handler(tauri::generate_handler![
            auth_loopback::start_firebase_loopback_auth,
            get_pc_runtime_prefs,
            set_low_memory_mode,
            relaunch_app,
            obsidian_bridge::pick_obsidian_vault_folder,
            obsidian_bridge::write_obsidian_vault_note,
            obsidian_bridge::append_obsidian_daily_link,
            obsidian_bridge::open_obsidian_vault_note
        ])
        .setup(|app| {
            // Read device-local PC runtime preferences (never synced to cloud) before creating main window
            let saved_prefs = load_pc_prefs(app.handle());
            let active_low_memory = cfg!(target_os = "windows") && saved_prefs.low_memory_mode;
            app.manage(ActiveLowMemoryState(active_low_memory));

            // Create the "main" window programmatically so WebView2 browser args reflect pc_prefs.json
            let win_builder =
                WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
                    .title("MemoDesk")
                    .inner_size(1240.0, 820.0)
                    .min_inner_size(680.0, 460.0)
                    .decorations(false)
                    .resizable(true)
                    .transparent(false)
                    .center();

            #[cfg(target_os = "windows")]
            let win_builder = if active_low_memory {
                win_builder
                    .additional_browser_args(&format!(
                        "{TAURI_DEFAULT_WV2_FEATURES} --disable-gpu"
                    ))
                    .initialization_script(LOW_MEMORY_INIT_SCRIPT)
            } else {
                win_builder
            };

            let _main_window = win_builder.build()?;

            // Register default global summon shortcut: Ctrl+Alt+M
            let summon_shortcut =
                Shortcut::new(Some(Modifiers::CONTROL | Modifiers::ALT), Code::KeyM);
            let shortcut_registered = match app.global_shortcut().register(summon_shortcut) {
                Ok(()) => true,
                Err(err) => {
                    eprintln!(
                        "MemoDesk warning: global shortcut Ctrl+Alt+M unavailable (possibly in use by another app): {err}"
                    );
                    false
                }
            };

            // System tray with show/toggle & explicit Quit
            let toggle_item =
                MenuItem::with_id(app, "toggle", "MemoDesk 열기 / 숨기기", true, None::<&str>)?;
            let quit_item = MenuItem::with_id(app, "quit", "완전 종료", true, None::<&str>)?;
            let tray_menu = Menu::with_items(app, &[&toggle_item, &quit_item])?;

            let tray_tooltip = if shortcut_registered {
                "MemoDesk (Ctrl+Alt+M)"
            } else {
                "MemoDesk (Ctrl+Alt+M 단축키 충돌 — 트레이 클릭으로 열기)"
            };

            let mut tray_builder = TrayIconBuilder::new()
                .menu(&tray_menu)
                .show_menu_on_left_click(cfg!(target_os = "macos"))
                .tooltip(tray_tooltip)
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "toggle" => toggle_main_window(app),
                    "quit" => app.exit(0),
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        toggle_main_window(tray.app_handle());
                    }
                });

            if let Some(icon) = app.default_window_icon() {
                tray_builder = tray_builder.icon(icon.clone());
            }

            let _tray = tray_builder.build(app)?;

            Ok(())
        })
        .on_window_event(|window, event| {
            // Keep app resident in system tray when user closes the window
            if let WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                let _ = window.hide();
            }
        })
        .build(tauri::generate_context!())
        .expect("error while building MemoDesk")
        .run(|_app, _event| {
            #[cfg(target_os = "macos")]
            if matches!(_event, tauri::RunEvent::Reopen { .. }) {
                show_main_window(_app);
            }
        });
}
