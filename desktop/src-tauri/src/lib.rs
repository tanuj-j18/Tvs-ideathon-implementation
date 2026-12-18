use serde::Serialize;
use std::collections::hash_map::RandomState;
use std::hash::{BuildHasher, Hasher};
use std::net::TcpListener;
use std::process::{Child, Command};
use std::sync::Mutex;
use tauri::{Manager, RunEvent};

#[cfg(windows)]
use std::os::windows::process::CommandExt;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct BackendConfig {
    base_url: String,
    token: String,
}

struct SidecarState {
    base_url: String,
    token: String,
    child: Mutex<Option<Child>>,
}

#[tauri::command]
fn app_version() -> &'static str {
    env!("CARGO_PKG_VERSION")
}

#[tauri::command]
fn get_backend_config(state: tauri::State<'_, SidecarState>) -> BackendConfig {
    BackendConfig {
        base_url: state.base_url.clone(),
        token: state.token.clone(),
    }
}

fn generate_launch_token() -> String {
    let mut h1 = RandomState::new().build_hasher();
    let mut h2 = RandomState::new().build_hasher();
    h1.write_u32(std::process::id());
    h2.write_u64(0x9e3779b97f4a7c15);
    format!("{:016x}{:016x}", h1.finish(), h2.finish())
}

fn pick_free_port() -> u16 {
    TcpListener::bind("127.0.0.1:0")
        .and_then(|l| l.local_addr())
        .map(|addr| addr.port())
        .unwrap_or(18765)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app = tauri::Builder::default()
        .setup(|app| {
            let mut base_url = "http://127.0.0.1:8765/api/v1".to_string();
            let mut token = String::new();
            let mut spawned_child: Option<Child> = None;

            // In bundled/release mode, locate sidecar ride-backend.exe beside the app executable.
            let exe_dir = std::env::current_exe()
                .ok()
                .and_then(|p| p.parent().map(|d| d.to_path_buf()));
            let sidecar_path = exe_dir.map(|d| d.join("ride-backend.exe"));

            let should_spawn_sidecar = !cfg!(debug_assertions)
                && sidecar_path.as_ref().map(|p| p.exists()).unwrap_or(false);

            if should_spawn_sidecar {
                if let Some(bin) = sidecar_path {
                    let port = pick_free_port();
                    let launch_token = generate_launch_token();
                    let data_dir = app
                        .path()
                        .app_local_data_dir()
                        .unwrap_or_else(|_| std::env::temp_dir().join("TVSRiDEResearchAssistant"));
                    let _ = std::fs::create_dir_all(&data_dir);

                    let mut cmd = Command::new(bin);
                    cmd.env("RIDE_HOST", "127.0.0.1")
                        .env("RIDE_PORT", port.to_string())
                        .env("RIDE_API_TOKEN", &launch_token)
                        .env("RIDE_DATA_DIR", data_dir);

                    #[cfg(windows)]
                    cmd.creation_flags(0x08000000); // CREATE_NO_WINDOW

                    if let Ok(child) = cmd.spawn() {
                        base_url = format!("http://127.0.0.1:{}/api/v1", port);
                        token = launch_token;
                        spawned_child = Some(child);
                    }
                }
            }

            app.manage(SidecarState {
                base_url,
                token,
                child: Mutex::new(spawned_child),
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![app_version, get_backend_config])
        .build(tauri::generate_context!())
        .expect("error while building TVS RiDE Research Assistant");

    app.run(|app_handle, event| {
        if let RunEvent::Exit = event {
            if let Some(state) = app_handle.try_state::<SidecarState>() {
                if let Ok(mut guard) = state.child.lock() {
                    if let Some(mut child) = guard.take() {
                        let _ = child.kill();
                        let _ = child.wait();
                    }
                }
            }
        }
    });
}
