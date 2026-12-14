---
title: "Ferry"
description: "An iOS client for proxy servers you provide."
tagline: "Your servers, your connection."
weight: 8
group: "app"
comments: true
icon_image: "ferry.svg"
---

**Ferry** is an iOS client for user-provided proxy servers. Paste a server link or scan its QR code. Ferry checks whether the server responds, then lets you start or stop an iOS VPN connection. Ferry provides no server service: you bring the server.

[中文介绍 →](/ferry)

## What it does

- Paste a server link or scan a QR code to add a server
- Probe the server and show a readable result before you connect
- Start or stop the iOS VPN connection after you select a healthy server
- Keep server profiles and the local event log on your device

## Privacy

When Ferry tests a server, it sends a small test request through the selected server to a test endpoint. The local test record contains the endpoint, protocol, timing, and result. Ferry does not collect credentials or browsing payloads, and it does not upload diagnostics by default. See the [privacy policy](/ferry/privacy).

## FAQ

### How do I add a server?

Paste a server link from your clipboard or scan its QR code. Ferry probes the server and shows the result. If the server is healthy, select it and connect.

### What leaves my device when I test a server?

Ferry sends a small test request through the selected server to a test endpoint. It records the endpoint, protocol, timing, and result locally. It does not collect credentials or browsing payloads, and it does not upload diagnostics by default.

### How do I reach a human?

Email [dev@shukelabs.com](mailto:dev@shukelabs.com). If something goes wrong, include your iOS version, device model, build number, what you did, the result, and any Apple error text. Please do not send passwords, private keys, subscription URLs, or browsing content.

### What if the iOS VPN prompt does not appear?

Select a healthy server and tap Connect. Ferry requests the iOS VPN permission as the connection starts, and the app reaches Connected only after the tunnel starts. If the prompt still does not appear or the connection does not reach Connected, email [dev@shukelabs.com](mailto:dev@shukelabs.com) with your iOS version, device model, build number, action, result, and any Apple error text. Do not include passwords, private keys, subscription URLs, or browsing content.

## Availability

Ferry is currently in beta on TestFlight, by invitation. To request an invitation, write to [dev@shukelabs.com](mailto:dev@shukelabs.com).
