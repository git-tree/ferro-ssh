//! Read-only server telemetry for the right-side server status panel.
//!
//! Each request opens a short-lived SSH connection using the saved connection
//! credentials, runs one small POSIX shell script and closes the connection.
//! The script only reads `/proc`, `df`, `uname`, `hostname` and `ps`; it never
//! writes anything on the remote machine.

use std::{
    collections::HashMap,
    sync::Arc,
    time::{Duration, Instant},
};

use russh::{client, keys::PublicKeyOrCertificate, ChannelMsg, Disconnect};
use serde::Serialize;
use tauri::{AppHandle, Manager};

use crate::{
    ssh::{authenticate, host_identity, ConnectError},
    state::{now_millis, AppState},
};

const METRICS_SCRIPT: &str = r#"
export LC_ALL=C
export LANG=C
printf '%s\n' '@@F@HOSTNAME'
hostname 2>/dev/null || uname -n 2>/dev/null || true
printf '%s\n' '@@F@KERNEL'
uname -sr 2>/dev/null || true
printf '%s\n' '@@F@UPTIME'
cat /proc/uptime 2>/dev/null | awk '{print $1}' || true
printf '%s\n' '@@F@LOAD'
cat /proc/loadavg 2>/dev/null || uptime 2>/dev/null || true
printf '%s\n' '@@F@CPU_MODEL'
(grep -m1 -E 'model name|cpu model|Hardware' /proc/cpuinfo 2>/dev/null | cut -d: -f2-) || true
printf '%s\n' '@@F@CPU_CORES'
(grep -c '^processor' /proc/cpuinfo 2>/dev/null || nproc 2>/dev/null || sysctl -n hw.ncpu 2>/dev/null || echo 0) || true
printf '%s\n' '@@F@CPU_SAMPLE1'
grep '^cpu ' /proc/stat 2>/dev/null || true
sleep 0.45
printf '%s\n' '@@F@CPU_SAMPLE2'
grep '^cpu ' /proc/stat 2>/dev/null || true
printf '%s\n' '@@F@MEMINFO'
(grep -E '^(MemTotal|MemFree|MemAvailable|Buffers|Cached|SwapTotal|SwapFree):' /proc/meminfo 2>/dev/null) || true
printf '%s\n' '@@F@DISKS'
df -Pk 2>/dev/null || true
printf '%s\n' '@@F@PROCESSES'
(ps -eo pid,ppid,user,pcpu,pmem,rss,comm,args --sort=-pcpu 2>/dev/null || ps -eo pid,ppid,user,pcpu,pmem,rss,comm,args 2>/dev/null) | head -n 14 || true
printf '%s\n' '@@F@END'
"#;

struct MonitorClientHandler {
    app: AppHandle,
    host: String,
    port: u16,
}

impl client::Handler for MonitorClientHandler {
    type Error = ConnectError;

    async fn check_server_key(
        &mut self,
        server_public_key: &PublicKeyOrCertificate,
    ) -> Result<bool, Self::Error> {
        // Reuse the host key pinned by the already authenticated terminal,
        // never popping up a second trust prompt for the monitor connection.
        let key = server_public_key.public_key();
        let encoded = key
            .to_openssh()
            .map_err(|error| ConnectError(format!("无法读取服务器主机密钥：{error}")))?;
        let identity = host_identity(&self.host, self.port);
        let state = self.app.state::<AppState>();
        let known = state.known_hosts.lock().unwrap().get(&identity).cloned();
        match known {
            Some(known) if known.public_key == encoded => Ok(true),
            Some(_) => Err(ConnectError(
                "服务器主机指纹与已保存记录不一致，请先在终端中重新确认主机指纹。".into(),
            )),
            None => Err(ConnectError(
                "尚未确认该服务器的主机指纹，请先正常连接一次终端再打开服务器状态。".into(),
            )),
        }
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MemoryStatus {
    pub total_bytes: u64,
    pub used_bytes: u64,
    pub available_bytes: u64,
    pub usage_percent: f64,
    pub swap_total_bytes: u64,
    pub swap_used_bytes: u64,
    pub swap_usage_percent: f64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DiskStatus {
    pub filesystem: String,
    pub mount_point: String,
    pub total_bytes: u64,
    pub used_bytes: u64,
    pub available_bytes: u64,
    pub usage_percent: f64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProcessStatus {
    pub pid: u32,
    pub ppid: u32,
    pub user: String,
    pub cpu_percent: f64,
    pub memory_percent: f64,
    pub rss_kb: u64,
    pub name: String,
    pub command: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ServerStatus {
    pub collected_at: u64,
    pub hostname: String,
    pub kernel: String,
    pub uptime_seconds: u64,
    pub load_average: [f64; 3],
    pub cpu_cores: u32,
    pub cpu_model: String,
    pub cpu_usage_percent: f64,
    pub memory: MemoryStatus,
    pub disks: Vec<DiskStatus>,
    pub processes: Vec<ProcessStatus>,
    pub warnings: Vec<String>,
}

fn shell_single_quote(value: &str) -> String {
    format!("'{}'", value.replace('\'', "'\\''"))
}

fn parse_sections(output: &str) -> HashMap<String, String> {
    let mut sections: HashMap<String, String> = HashMap::new();
    let mut current: Option<String> = None;
    for raw_line in output.lines() {
        let line = raw_line.trim_end_matches('\r');
        if let Some(name) = line.strip_prefix("@@F@") {
            let key = name.trim().to_string();
            sections.entry(key.clone()).or_default();
            current = Some(key);
            continue;
        }
        if let Some(key) = current.as_deref() {
            if let Some(section) = sections.get_mut(key) {
                section.push_str(line);
                section.push('\n');
            }
        }
    }
    sections
}

fn parse_cpu_sample(section: Option<&String>) -> Option<(u64, u64)> {
    let line = section?
        .lines()
        .map(str::trim)
        .find(|line| line.starts_with("cpu "))?;
    let values: Vec<u64> = line
        .split_whitespace()
        .skip(1)
        .take(8)
        .filter_map(|part| part.parse::<u64>().ok())
        .collect();
    if values.len() < 4 {
        return None;
    }
    let total: u64 = values.iter().sum();
    let idle = values[3] + values.get(4).copied().unwrap_or(0);
    Some((total, idle))
}

fn parse_meminfo(section: Option<&String>) -> HashMap<String, u64> {
    let mut values = HashMap::new();
    if let Some(section) = section {
        for line in section.lines() {
            let Some((key, rest)) = line.split_once(':') else {
                continue;
            };
            let Some(kb) = rest
                .split_whitespace()
                .next()
                .and_then(|value| value.parse::<u64>().ok())
            else {
                continue;
            };
            values.insert(key.trim().to_string(), kb.saturating_mul(1024));
        }
    }
    values
}

fn is_virtual_filesystem(filesystem: &str, mount_point: &str) -> bool {
    let fs = filesystem.trim();
    if matches!(
        fs,
        "tmpfs"
            | "devtmpfs"
            | "udev"
            | "none"
            | "shm"
            | "proc"
            | "sysfs"
            | "cgroup"
            | "cgroup2"
            | "mqueue"
            | "debugfs"
            | "tracefs"
            | "efivarfs"
            | "devpts"
            | "fusectl"
            | "securityfs"
            | "pstore"
            | "bpf"
            | "autofs"
            | "hugetlbfs"
            | "configfs"
            | "squashfs"
            | "overlay"
            | "fuse.portal"
            | "fuse.lxcfs"
            | "nsfs"
            | "ramfs"
    ) || fs.starts_with("/dev/loop")
    {
        return true;
    }
    mount_point == "/proc"
        || mount_point == "/sys"
        || mount_point == "/dev"
        || mount_point.starts_with("/sys/")
        || mount_point.starts_with("/proc/")
        || mount_point.starts_with("/dev/")
        || mount_point.starts_with("/snap/")
        || mount_point.starts_with("/var/lib/docker/")
        || mount_point.starts_with("/var/lib/containerd/")
}

fn parse_disks(section: Option<&String>) -> Vec<DiskStatus> {
    let Some(section) = section else {
        return Vec::new();
    };
    let mut disks = Vec::new();
    for line in section.lines().skip(1) {
        let parts: Vec<&str> = line.split_whitespace().collect();
        if parts.len() < 6 {
            continue;
        }
        let (Ok(total_kb), Ok(used_kb), Ok(available_kb)) = (
            parts[1].parse::<u64>(),
            parts[2].parse::<u64>(),
            parts[3].parse::<u64>(),
        ) else {
            continue;
        };
        // `df -Pk` gives us a capacity column that can be `-` on pseudo
        // filesystems; the first five numeric columns are always present.
        if parts[4].trim_end_matches('%').parse::<f64>().is_err() && parts[4] != "-" {
            continue;
        }
        let mount_point = parts[5..].join(" ");
        if is_virtual_filesystem(parts[0], &mount_point) || total_kb == 0 {
            continue;
        }
        let total_bytes = total_kb.saturating_mul(1024);
        let used_bytes = used_kb.saturating_mul(1024);
        let available_bytes = available_kb.saturating_mul(1024);
        let usage_percent = if total_bytes > 0 {
            (used_bytes as f64 / total_bytes as f64 * 100.0).clamp(0.0, 100.0)
        } else {
            0.0
        };
        disks.push(DiskStatus {
            filesystem: parts[0].to_string(),
            mount_point,
            total_bytes,
            used_bytes,
            available_bytes,
            usage_percent,
        });
    }
    disks.sort_by(|left, right| right.total_bytes.cmp(&left.total_bytes));
    disks.truncate(12);
    disks
}

fn parse_processes(section: Option<&String>) -> Vec<ProcessStatus> {
    let Some(section) = section else {
        return Vec::new();
    };
    let mut processes = Vec::new();
    for line in section.lines().skip(1) {
        let fields: Vec<&str> = line.split_whitespace().collect();
        if fields.len() < 7 {
            continue;
        }
        let (Ok(pid), Ok(ppid), Ok(cpu_percent), Ok(memory_percent), Ok(rss_kb)) = (
            fields[0].parse::<u32>(),
            fields[1].parse::<u32>(),
            fields[3].parse::<f64>(),
            fields[4].parse::<f64>(),
            fields[5].parse::<u64>(),
        ) else {
            continue;
        };
        let name = fields[6].to_string();
        let command = if fields.len() > 7 {
            fields[7..].join(" ")
        } else {
            name.clone()
        };
        processes.push(ProcessStatus {
            pid,
            ppid,
            user: fields[2].to_string(),
            cpu_percent,
            memory_percent,
            rss_kb,
            name,
            command,
        });
    }
    processes.truncate(12);
    processes
}

/// Extract the first three load numbers from `/proc/loadavg` or busybox/BSD
/// `uptime` output. This is intentionally forgiving because non-Linux systems
/// fall back to `uptime`.
fn parse_load(section: Option<&String>) -> [f64; 3] {
    let Some(section) = section else {
        return [0.0; 3];
    };
    let trimmed = section.trim();
    let tokens: Vec<&str> = trimmed.split_whitespace().collect();
    let candidate: Vec<f64> = if tokens.first().map(|value| value.contains('.')).unwrap_or(false) {
        tokens.iter().take(3).filter_map(|part| part.parse::<f64>().ok()).collect()
    } else {
        tokens
            .iter()
            .filter_map(|part| part.trim_end_matches(',').parse::<f64>().ok())
            .take(3)
            .collect()
    };
    let mut result = [0.0; 3];
    for (index, value) in candidate.iter().take(3).enumerate() {
        result[index] = *value;
    }
    result
}

pub fn parse_server_status(output: &str) -> Result<ServerStatus, String> {
    let sections = parse_sections(output);
    if !sections.contains_key("HOSTNAME") && !sections.contains_key("CPU_SAMPLE2") {
        return Err("服务器返回的状态数据无法识别（可能不支持 POSIX Shell）".to_string());
    }

    let mut warnings: Vec<String> = Vec::new();
    let hostname = sections
        .get("HOSTNAME")
        .map(|value| value.trim().to_string())
        .filter(|value| !value.is_empty())
        .unwrap_or_else(|| "未知主机".to_string());
    let kernel = sections
        .get("KERNEL")
        .map(|value| value.trim().to_string())
        .unwrap_or_default();
    let uptime_seconds = sections
        .get("UPTIME")
        .and_then(|value| value.split_whitespace().next())
        .and_then(|value| value.parse::<f64>().ok())
        .map(|value| value.max(0.0) as u64)
        .unwrap_or(0);
    let load_average = parse_load(sections.get("LOAD"));
    let cpu_cores = sections
        .get("CPU_CORES")
        .and_then(|value| value.split_whitespace().next())
        .and_then(|value| value.parse::<u32>().ok())
        .unwrap_or(0);
    let cpu_model = sections
        .get("CPU_MODEL")
        .map(|value| value.trim().to_string())
        .unwrap_or_default();

    let sample_one = parse_cpu_sample(sections.get("CPU_SAMPLE1"));
    let sample_two = parse_cpu_sample(sections.get("CPU_SAMPLE2"));
    let cpu_usage_percent = match (sample_one, sample_two) {
        (Some((total_one, idle_one)), Some((total_two, idle_two)))
            if total_two > total_one && idle_two >= idle_one =>
        {
            let total_delta = (total_two - total_one) as f64;
            let idle_delta = (idle_two - idle_one) as f64;
            ((total_delta - idle_delta) / total_delta * 100.0).clamp(0.0, 100.0)
        }
        _ => {
            warnings.push("未读取到 /proc/stat，CPU 使用率暂不可用（服务器状态面板主要支持 Linux）".to_string());
            0.0
        }
    };

    let meminfo = parse_meminfo(sections.get("MEMINFO"));
    let mem_total = meminfo.get("MemTotal").copied().unwrap_or(0);
    let mem_available = meminfo
        .get("MemAvailable")
        .copied()
        .unwrap_or_else(|| {
            meminfo.get("MemFree").copied().unwrap_or(0)
                + meminfo.get("Buffers").copied().unwrap_or(0)
                + meminfo.get("Cached").copied().unwrap_or(0)
        })
        .min(mem_total);
    let mem_used = mem_total.saturating_sub(mem_available);
    let swap_total = meminfo.get("SwapTotal").copied().unwrap_or(0);
    let swap_free = meminfo.get("SwapFree").copied().unwrap_or(0);
    let swap_used = swap_total.saturating_sub(swap_free);
    if mem_total == 0 {
        warnings.push("未读取到 /proc/meminfo，内存信息暂不可用".to_string());
    }
    let memory = MemoryStatus {
        total_bytes: mem_total,
        used_bytes: mem_used,
        available_bytes: mem_available,
        usage_percent: if mem_total > 0 {
            (mem_used as f64 / mem_total as f64 * 100.0).clamp(0.0, 100.0)
        } else {
            0.0
        },
        swap_total_bytes: swap_total,
        swap_used_bytes: swap_used,
        swap_usage_percent: if swap_total > 0 {
            (swap_used as f64 / swap_total as f64 * 100.0).clamp(0.0, 100.0)
        } else {
            0.0
        },
    };

    let disks = parse_disks(sections.get("DISKS"));
    if disks.is_empty() {
        warnings.push("未读取到磁盘分区信息（df 不可用或仅返回虚拟文件系统）".to_string());
    }
    let processes = parse_processes(sections.get("PROCESSES"));
    if processes.is_empty() {
        warnings.push("未读取到进程列表（ps 不可用）".to_string());
    }

    Ok(ServerStatus {
        collected_at: now_millis(),
        hostname,
        kernel,
        uptime_seconds,
        load_average,
        cpu_cores,
        cpu_model,
        cpu_usage_percent,
        memory,
        disks,
        processes,
        warnings,
    })
}

async fn open_monitor(
    app: &AppHandle,
    connection_id: &str,
) -> Result<client::Handle<MonitorClientHandler>, String> {
    let state = app.state::<AppState>();
    let connection = {
        let list = state.connections.lock().unwrap();
        list.iter()
            .find(|item| item.id == connection_id)
            .cloned()
            .ok_or_else(|| "找不到该连接配置，可能已被删除".to_string())?
    };

    let mut addresses = tokio::net::lookup_host((connection.host.as_str(), connection.port))
        .await
        .map_err(|error| format!("无法解析服务器地址“{}”：{error}", connection.host))?;
    let address = addresses
        .next()
        .ok_or_else(|| format!("服务器地址“{}”没有可用的 IP 地址", connection.host))?;
    let socket = tokio::time::timeout(
        Duration::from_secs(15),
        tokio::net::TcpStream::connect(address),
    )
    .await
    .map_err(|_| format!("连接服务器超时：{}:{}", connection.host, connection.port))?
    .map_err(|error| {
        format!(
            "无法连接到服务器 {}:{}：{}",
            connection.host,
            connection.port,
            crate::ssh::friendly_io_error(&error)
        )
    })?;
    let _ = socket.set_nodelay(true);
    let config = Arc::new(client::Config {
        inactivity_timeout: None,
        ..Default::default()
    });
    let handler = MonitorClientHandler {
        app: app.clone(),
        host: connection.host.clone(),
        port: connection.port,
    };
    let mut handle = tokio::time::timeout(
        Duration::from_secs(180),
        client::connect_stream(config, socket, handler),
    )
    .await
    .map_err(|_| "服务器状态连接 SSH 握手超时".to_string())?
    .map_err(|error| format!("服务器状态连接 SSH 握手失败：{error}"))?;
    authenticate(&mut handle, &connection).await?;
    Ok(handle)
}

async fn run_metrics_command(
    handle: &mut client::Handle<MonitorClientHandler>,
) -> Result<(Vec<u8>, Vec<u8>, Option<u32>), String> {
    let command = format!("sh -c {}", shell_single_quote(METRICS_SCRIPT));
    let mut channel = handle
        .channel_open_session()
        .await
        .map_err(|error| format!("无法打开服务器状态通道：{error}"))?;
    channel
        .exec(true, command.into_bytes())
        .await
        .map_err(|error| format!("服务器不允许执行状态采集命令：{error}"))?;

    let mut stdout = Vec::new();
    let mut stderr = Vec::new();
    let mut exit_code: Option<u32> = None;
    let deadline = Instant::now() + Duration::from_secs(15);
    loop {
        let remaining = deadline.saturating_duration_since(Instant::now());
        if remaining.is_zero() {
            let _ = channel.close().await;
            return Err("读取服务器状态超时，请检查服务器是否响应缓慢".to_string());
        }
        match tokio::time::timeout(remaining, channel.wait()).await {
            Ok(Some(ChannelMsg::Data { data })) => stdout.extend_from_slice(&data),
            Ok(Some(ChannelMsg::ExtendedData { data, .. })) => stderr.extend_from_slice(&data),
            Ok(Some(ChannelMsg::ExitStatus { exit_status })) => exit_code = Some(exit_status),
            Ok(Some(ChannelMsg::Close)) | Ok(None) => break,
            Ok(Some(ChannelMsg::Failure)) => {
                let _ = channel.close().await;
                return Err("服务器拒绝了状态采集请求".to_string());
            }
            Ok(Some(_)) => {}
            Err(_) => {
                let _ = channel.close().await;
                return Err("读取服务器状态超时，请检查服务器是否响应缓慢".to_string());
            }
        }
        if stdout.len() > 2_000_000 || stderr.len() > 200_000 {
            let _ = channel.close().await;
            return Err("服务器状态输出过大，已停止采集".to_string());
        }
    }
    let _ = channel.close().await;
    Ok((stdout, stderr, exit_code))
}

#[tauri::command]
pub async fn server_status(app: AppHandle, connection_id: String) -> Result<ServerStatus, String> {
    let started = Instant::now();
    let mut handle = open_monitor(&app, &connection_id).await?;
    let result = run_metrics_command(&mut handle).await;
    let _ = handle.disconnect(Disconnect::ByApplication, "", "en").await;
    let (stdout, stderr, exit_code) = result?;
    let output = String::from_utf8_lossy(&stdout);
    let error_text = String::from_utf8_lossy(&stderr);
    if output.trim().is_empty() {
        let detail: String = error_text.trim().chars().take(260).collect();
        return Err(if detail.is_empty() {
            "服务器没有返回状态数据，请确认系统提供 sh、/proc、ps 与 df".to_string()
        } else {
            format!("服务器没有返回状态数据：{detail}")
        });
    }
    let mut status = parse_server_status(&output)?;
    if !error_text.trim().is_empty() {
        let detail: String = error_text.trim().chars().take(180).collect();
        status.warnings.push(format!("采集脚本提示：{detail}"));
    }
    if let Some(code) = exit_code {
        if code != 0 && status.warnings.is_empty() {
            status.warnings.push(format!("采集脚本以状态码 {code} 结束"));
        }
    }
    eprintln!(
        "[ferro-ssh] server status collected in {} ms (host={}, disks={}, processes={})",
        started.elapsed().as_millis(),
        status.hostname,
        status.disks.len(),
        status.processes.len()
    );
    Ok(status)
}

#[cfg(test)]
mod tests {
    use super::*;

    const SAMPLE: &str = "@@F@HOSTNAME\natlas-gateway\n@@F@KERNEL\nLinux 5.15.0-test\n@@F@UPTIME\n12345.67 45678.00\n@@F@LOAD\n0.42 0.31 0.25 1/234 5678\n@@F@CPU_MODEL\n AMD EPYC Test Processor\n@@F@CPU_CORES\n4\n@@F@CPU_SAMPLE1\ncpu  100 0 100 800 0 0 0 0\n@@F@CPU_SAMPLE2\ncpu  200 0 200 1600 0 0 0 0\n@@F@MEMINFO\nMemTotal:        8192000 kB\nMemFree:         1000000 kB\nMemAvailable:    4096000 kB\nBuffers:          100000 kB\nCached:           500000 kB\nSwapTotal:       2097152 kB\nSwapFree:        1048576 kB\n@@F@DISKS\nFilesystem     1024-blocks     Used Available Capacity Mounted on\n/dev/vda1         102400000 61440000  40960000      60% /\n/dev/vdb1          51200000 10240000  40960000      20% /data\n/dev/loop0           128      128         0     100% /snap/core/1\noverlay          102400000 61440000  40960000      60% /var/lib/docker/overlay2/test/merged\ntmpfs               1000000    1000    999000       1% /run\n@@F@PROCESSES\n  PID  PPID USER     %CPU %MEM   RSS COMMAND         ARGS\n 1234     1 root     25.5  3.2 65536 nginx           nginx: worker process\n  900     1 www-data  1.2  1.1 20480 python3         python3 app.py --port 8080\n@@F@END\n";

    #[test]
    fn parses_cpu_memory_disks_and_processes() {
        let status = parse_server_status(SAMPLE).unwrap();
        assert_eq!(status.hostname, "atlas-gateway");
        assert_eq!(status.kernel, "Linux 5.15.0-test");
        assert_eq!(status.uptime_seconds, 12345);
        assert_eq!(status.load_average, [0.42, 0.31, 0.25]);
        assert_eq!(status.cpu_cores, 4);
        assert_eq!(status.cpu_model, "AMD EPYC Test Processor");
        assert!((status.cpu_usage_percent - 20.0).abs() < 0.001);
        assert_eq!(status.memory.total_bytes, 8_388_608_000);
        assert_eq!(status.memory.available_bytes, 4_194_304_000);
        assert_eq!(status.memory.used_bytes, 4_194_304_000);
        assert!((status.memory.usage_percent - 50.0).abs() < 0.001);
        assert!((status.memory.swap_usage_percent - 50.0).abs() < 0.001);
        assert_eq!(status.disks.len(), 2);
        assert_eq!(status.disks[0].mount_point, "/");
        assert!((status.disks[0].usage_percent - 60.0).abs() < 0.001);
        assert_eq!(status.disks[1].mount_point, "/data");
        assert!(status.disks.iter().all(|disk| disk.filesystem != "overlay"));
        assert_eq!(status.processes.len(), 2);
        assert_eq!(status.processes[0].pid, 1234);
        assert_eq!(status.processes[0].name, "nginx");
        assert_eq!(status.processes[0].command, "nginx: worker process");
        assert_eq!(status.processes[1].user, "www-data");
        assert!(status.warnings.is_empty(), "sample has all required sections");
    }

    #[test]
    fn reports_warnings_for_non_linux_or_missing_proc() {
        let output = "@@F@HOSTNAME\nmacbook\n@@F@KERNEL\nDarwin 24.0\n@@F@CPU_SAMPLE1\n@@F@CPU_SAMPLE2\n@@F@MEMINFO\n@@F@DISKS\n@@F@PROCESSES\n@@F@END\n";
        let status = parse_server_status(output).unwrap();
        assert_eq!(status.hostname, "macbook");
        assert_eq!(status.cpu_usage_percent, 0.0);
        assert_eq!(status.cpu_cores, 0);
        assert!(status.warnings.iter().any(|warning| warning.contains("CPU")));
        assert!(status.warnings.iter().any(|warning| warning.contains("内存")));
        assert!(status.warnings.iter().any(|warning| warning.contains("磁盘")));
        assert!(status.warnings.iter().any(|warning| warning.contains("进程")));
    }

    #[test]
    fn rejects_unrelated_output() {
        assert!(parse_server_status("hello world\n").is_err());
    }

    #[test]
    fn shell_quote_handles_embedded_single_quotes() {
        assert_eq!(shell_single_quote("echo 'hi'"), "'echo '\\''hi'\\'''");
    }
}
