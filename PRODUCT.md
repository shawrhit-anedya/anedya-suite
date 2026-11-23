# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

Rust desktop app on Tauri 2 (native window, webview UI). Backend in Rust does all HTTP calls to Anedya so the UI never handles CORS. UI is plain HTML/CSS/JS bundled into the binary.

## Users

Embedded and firmware engineers working on Anedya-connected devices (ESP32, Quectel/Fibocom modem gateways, PLC gateways). They sit at a bench with a board on USB and need to reproduce, from the device's point of view, exactly what the firmware would send or receive, without flashing anything.

## Product Purpose

Anedya Suite is a local test bench that impersonates a device talking to Anedya (submit data, logs, events, heartbeat, OTA checks and status, commands, ValueStore) and also gives fast access to the platform-side tasks normally done in the dashboard (variables, nodes, ValueStore in global and node scope, reading data back). Success means a firmware question ("does the cloud accept this payload, is an OTA queued, what does the node's ValueStore hold") is answered in seconds.

## Positioning

A device's-eye view: every request is shown as the exact method, URL, headers and JSON body the firmware would send, with the raw response, so results transfer directly into C code.

## Operating Context

Credentials are pasted from the Anedya dashboard: API key (platform), node ID, connection key, physical device ID, binding secret. Users keep several named profiles (one per bench board or project). Default region ap-in-1: device host device.ap-in-1.anedya.io, platform host api.ap-in-1.anedya.io.

## Capabilities and Constraints

- Device API (headers `Auth-mode: key`, `Authorization: <connection key>`): /v1/device/bind, /v1/submitData, /v1/logs/submitLogs, /v1/events/submit, /v1/heartbeat, /v1/ota/next, /v1/ota/current, /v1/ota/updateStatus, /v1/commands/next, /v1/commands/list, /v1/commands/updateStatus, /v1/valuestore/setValue|getValue|scan|delete.
- Platform API (`Authorization: Bearer <API key>`): variables, nodes, valuestore, data, commands, health, logs.
- Production endpoints only. No sandbox hosts.
- Credentials are stored locally in a profiles file; never sent anywhere except Anedya.

## Product Principles

1. Show the wire: request and response always visible and copyable.
2. Fast repeat: one click re-runs the last call.
3. Profiles over pasting.
4. Fail loudly with Anedya's own errorcode and reason.
