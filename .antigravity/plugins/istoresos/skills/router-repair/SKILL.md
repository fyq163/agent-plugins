---
name: router-repair
description: >
  Router repair and OpenWrt/iStoreOS operations playbook. Use when operating on an
  OpenWrt/iStoreOS router or troubleshooting router-side DNS, DHCP, firewall, WAN,
  LAN, wireless, or service issues. Also covers OpenWrt firmware development
  (buildroot, package/ipk, LuCI apps, kernel modules, cross-compilation) and router
  configuration (SSH, DDNS, firewall, network/VLAN, DHCP/DNS, WiFi, package management).
  Trigger on mentions of OpenWrt, iStoreOS, router config, firmware compile, UCI,
  LuCI, ipk packages, or any router-side network trouble — even if the user doesn't
  explicitly name this skill.
metadata:
  short-description: Router repair + OpenWrt dev/config playbook
---

# Router Repair & OpenWrt Operations

This skill covers two closely related jobs on an OpenWrt/iStoreOS router:

1. **Repair** — diagnose and fix router-side problems (DNS, DHCP, firewall, WAN/LAN,
   services) directly on the device. This is the default and most common use.
2. **Build & Configure** — develop firmware/packages/LuCI apps, and apply durable
   configuration (interfaces, VLAN, wireless, DDNS, firewall). Reference material for
   these lives in `references/` and `templates/`.

> Assume OpenWrt 23.05+ (kernel 5.15+), UCI + netifd + firewall4 (nftables).

---

## Environment assumptions

- You are on a WSL2 host under the router's subnet. `ssh router` reaches the router.
- The router runs OpenWrt/iStoreOS with root shell access.
- Prefer **direct local diagnosis and repair** over only giving advice.
- Common targets: `dnsmasq`, `odhcpd`, `firewall`, WAN/DHCP/DNS, cron, local proxy
  services (Clash, etc.).
- **Router self-test gotcha**: the router's `~/.profile` may set
  `export https_proxy=http://localhost:7890` and `export all_proxy=socks5h://localhost:7891`,
  routing its own `curl`/`wget` through a local proxy. To test *direct* connectivity use
  `curl --noproxy '*'`. Avoid blocked sites (e.g. Google) when testing IPv6 — use
  ipify.org or ip.sb instead.

---

## Repair playbook (do this first)

Whenever the current machine is the router itself, or the problem is likely router-side,
start here.

### First move
0. `ssh router` to run commands on the router.
1. Confirm local context: `id`, `uname -a`, `uci show system`, and the relevant service
   logs (`logread`).
2. Inspect the active config **before** changing anything (`uci show <section>`).
3. Make the smallest safe fix, restart the affected service, then verify locally.

### Troubleshooting by symptom
- **DNS failures**: check `dnsmasq`, upstream resolvers, `resolvfile`, `noresolv`, and any
  local DNS proxy ports. Test direct: `ssh router 'curl --noproxy "*" https://ip.sb'`.
- **Client timeouts**: check listeners (`netstat -lnp` / `ss -lnp`), routes, firewall
  rules, and service logs before blaming the client.
- **WAN or LAN breakage**: verify interface state (`ifstatus wan`) and routes
  (`ip route`) first, then inspect UCI config.
- **Repeated warnings / queue saturation**: raise the minimum safe limit only after
  identifying the source and verifying the path.

### Repair policy
- If a router-side issue is detected, repair it directly when safe.
- Keep changes minimal, reversible, and service-scoped.
- After every change, run a local verification command and confirm the issue is gone.
- **Ask before** destructive changes, package removals, or edits that could cut off access
  (e.g. firewall/SSH changes that risk lockout).

---

## Configuration & development (deeper references)

When the task is building firmware/packages, creating a LuCI app, or applying durable
configuration, read the relevant reference. Pick by intent:

### Configuration (runtime router setup)
| I want to... | Read |
|--------------|------|
| Remote SSH access / keys / scp | [references/ssh-access.md](references/ssh-access.md) |
| DDNS (Cloudflare) | [references/ddns-config.md](references/ddns-config.md) |
| Firewall rules / port forward / nftables | [references/firewall-rules.md](references/firewall-rules.md) |
| Network interfaces / VLAN / IPv6 / static routes | [references/network-interfaces.md](references/network-interfaces.md) |
| DHCP pools / static leases / DNS filtering | [references/dhcp-dns.md](references/dhcp-dns.md) |
| WiFi SSID / WPA2-3 / guest isolation / channels | [references/wireless-config.md](references/wireless-config.md) |
| opkg packages / NTP / logging / storage | [references/package-management.md](references/package-management.md) |
| UCI + netifd + firewall4 overview (dev/config cross-cut) | [references/networking.md](references/networking.md) |

### Firmware development
| I want to... | Read |
|--------------|------|
| Compile full firmware / SDK / ImageBuilder | [references/build-system.md](references/build-system.md) |
| Package a program as `.ipk` | [references/package-dev.md](references/package-dev.md) |
| Write a kernel module (`.ko`) | [references/kernel-module.md](references/kernel-module.md) |
| Build a LuCI web app | [references/luci-app.md](references/luci-app.md) |
| Cross-compilation toolchain | [references/cross-compilation.md](references/cross-compilation.md) |
| Online debugging / tcpdump / perf / oops | [references/debugging.md](references/debugging.md) |
| Hardening / CVE patching | [references/security.md](references/security.md) |
| Common recipes / ubus / UCI quickref | [references/common-recipes.md](references/common-recipes.md) |

### Prompt templates
Ready-to-use workflow prompts live in `prompts/`:
- [prompts/generate-package.md](prompts/generate-package.md) — package a program as ipk
- [prompts/generate-luci-app.md](prompts/generate-luci-app.md) — build a LuCI web UI
- [prompts/debug-build-error.md](prompts/debug-build-error.md) — diagnose a build failure
- [prompts/network-config.md](prompts/network-config.md) — generate network config (VLAN/firewall/WiFi)

### Skeleton templates
Copy and replace `{{VARIABLE}}` placeholders:
- `templates/package-makefile.template` — standard package Makefile
- `templates/luci-app-skeleton/` — full LuCI app (JS view + menu + ACL + Makefile)
- `templates/kernel-module-skeleton/` — kernel module (Makefile + Kbuild + C source)

### Ready-to-run tools
Prebuilt, deployable scripts (not doc templates) live in `tools/`. Copy them to the
router and run/install as noted. Each is self-contained.

| Tool | Purpose | Deploy / run |
|------|---------|--------------|
| [tools/apply_ddns.sh](tools/apply_ddns.sh) | Configure ClouDNS dynamic DNS via UCI (`ddns-scripts` + `luci-app-ddns`). Edit `DOMAIN`/`UPDATE_URL` first. | `chmod +x apply_ddns.sh && ./apply_ddns.sh` (root on router) |
| [tools/fix_openclash_nft.sh](tools/fix_openclash_nft.sh) | Trim OpenClash catch-all TCP/UDP redirect/tproxy rules; keep only fake-IP + Meta/WhatsApp IP REDIRECT. | Place at `/etc/openclash/custom/openclash_custom_firewall_rules.sh` |
| [tools/dns-split-proxy/proxy.pl](tools/dns-split-proxy/proxy.pl) | Lightweight DoH (DNS-over-HTTPS) proxy over UDP/TCP using `curl`. Listens on `127.0.0.1:5353`. | Deploy to `/usr/bin/dns-split-proxy`, start via init script |
| [tools/dns-split-proxy/init.d/dns-split-proxy](tools/dns-split-proxy/init.d/dns-split-proxy) | procd init script for the DoH proxy above. | Place at `/etc/init.d/dns-split-proxy`, then `enable && start` |

> `dns-split-proxy` needs `perl` and `curl` on the router. Tune `LISTEN_ADDR`/`DOH_URL`
> at the top of `init.d/dns-split-proxy` if you change the upstream or listen port.

---

## Version compatibility

| Feature | Min version | Note |
|---------|-------------|------|
| firewall4 (nftables) | 22.03+ | replaces firewall3 (iptables) |
| DSA switch driver | 21.02+ | replaces swconfig |
| LuCI JavaScript API | 21.02+ | replaces Lua CBI |
| procd init | 15.05+ | standard init |
| musl libc (default) | 15.05+ | replaces uClibc |

> All references assume OpenWrt 23.05+. On older versions, mind the firewall
> (iptables vs nftables), switch (swconfig vs DSA), and LuCI (Lua vs JS) differences.

## External resources
- [OpenWrt docs](https://openwrt.org/docs/)
- [OpenWrt Git](https://git.openwrt.org/)
- [LuCI JS API](https://openwrt.github.io/luci/jsapi/)
- [OpenWrt packages feed](https://github.com/openwrt/packages)
- [Hardware support](https://openwrt.org/toh/start)
