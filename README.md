# AirLock

Local-first proximity lock and remote kill-switch for Windows workstations paired with iOS and Android devices.

## Overview

Windows native Dynamic Lock relies on Classic Bluetooth pairing to track device proximity. On iOS, CoreBluetooth privacy safeguards randomize the hardware MAC address and suspend background polling during screen-off states. This causes Windows to lose connection telemetry, resulting in false workstation locks or complete failure.

AirLock replaces the Bluetooth layer with a local network WebSocket heartbeat. A single portable binary runs on the Windows host, serving a local progressive web application (PWA) over Wi-Fi. When the client moves out of range or severs the connection, the host triggers `user32.dll!LockWorkStation`.

## Features

- **Proximity Guard:** Workstation auto-locks when phone heartbeat drops below user-defined timeout threshold (default: 20s).
- **Physical Kill-Switch:** 1-tap lock trigger with synthesized mechanical deadbolt audio and dual-impulse haptics.
- **Hardware Integration:** Dedicated webhook endpoint compatible with iOS Action Button and Siri Shortcuts.
- **Zero App Store Dependencies:** Operates as a standalone PWA via Safari ("Add to Home Screen").
- **Minimal Resource Footprint:** Standalone 39MB binary consuming ~45MB resident RAM with 0% idle CPU overhead.

## Architecture

```
┌─────────────────────────────────┐           WebSocket / HTTP           ┌────────────────────────────────┐
│          Windows Host           │ ◄──────────────────────────────────► │       Mobile Client (PWA)      │
│         (AirLock.exe)           │           (Local Subnet)             │            (Safari)            │
├─────────────────────────────────┤                                      ├────────────────────────────────┤
│ • Native user32 LockWorkStation │                                      │ • 2-second heartbeat ping      │
│ • Optical matrix (QR) pairing   │                                      │ • Telemetry / link monitor     │
│ • Local WebSocket server        │                                      │ • Tactile mechanical trigger   │
└─────────────────────────────────┘                                      └────────────────────────────────┘
```

## Quick Start

### Running the Pre-built Binary
Download `AirLock.exe` from the latest GitHub release or build from source:
```powershell
.\AirLock.exe
```

1. Connect your phone to the same Wi-Fi network as the PC.
2. Scan the optical QR matrix displayed in the terminal or web dashboard (`http://localhost:5050/pc`).
3. Tap **Share** -> **Add to Home Screen** in mobile Safari for full-screen execution.

### Building from Source

Prerequisites: Node.js 18+

```bash
git clone https://github.com/junaedkhandakar/AirLock.git
cd AirLock
npm install
npm test
npm run build:exe
```

The compiled standalone executable will be written to `dist/AirLock.exe`.

## Protocol Specification

### REST Endpoints
| Endpoint | Method | Description |
| :--- | :--- | :--- |
| `/api/status` | GET | Returns host telemetry and active node status. |
| `/api/desktop-init` | GET | Returns local configuration, token, and pairing PIN. |
| `/api/lock` | POST | Triggers `LockWorkStation` immediately. Requires Bearer auth token. |
| `/api/shortcut-lock?token=<t>` | GET | Lightweight webhook for Apple Shortcuts and Action Button. |
| `/api/config` | POST | Modifies timeout parameters and audio warning flags. |

### WebSocket Telemetry Frame
```json
{
  "type": "heartbeat",
  "deviceName": "iPhone",
  "battery": 88
}
```

## Security Model

- All communication is bound strictly to the private local area network (LAN).
- Sessions are guarded with cryptographically generated 128-bit authentication tokens and randomized 4-digit optical PINs.
- No telemetry, analytics, or external cloud relays are utilized.
