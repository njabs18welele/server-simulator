# Inrange Support Troubleshooting Simulator

This prototype is a dependency-driven training simulator for a typical Inrange server/range setup. It separates power paths from network paths so support technicians can practice deciding whether an incident is isolated, area-wide, power-related, network-related, or WAN-only.

## Product Concept

The simulator is an internal operations dashboard with three working areas:

- Training scenarios: guided incidents such as Fusion PC unreachable, sensor switch with no lights, fibre/SFP loss, internet down while LAN is healthy, and network loop instability.
- Interactive topology: devices are nodes, power/network/fibre paths are visually distinct, and upstream failures automatically affect downstream devices.
- Troubleshooting panel: mini playbook, decision tree, affected device list, and quiz mode with feedback.

## Architecture

- `src/data.js`: topology, fault definitions, scenario playbooks, quiz prompts, and decision tree.
- `src/engine.js`: simulation logic that computes power, reachability, status, affected devices, and cable state.
- `src/app.js`: dependency-free browser UI rendering and interaction.
- `styles.css`: professional internal dashboard styling.

The data model is intentionally simple:

```js
{
  id: "fusionPc",
  label: "PC 1 / Fusion",
  type: "Control PC",
  zone: "Computers",
  powerFrom: "gude",
  networkFrom: "generalSwitch",
  x: 150,
  y: 375
}
```

Faults can mark devices down, fail individual PDU outputs, disconnect cables, degrade a switch segment, or simulate WAN-only failure.

## Assumptions Pending Diagram Upload

- UPS feeds both GUDE and Showtec paths.
- GUDE powers the core router, general switch, PCs, and one sensor PSU.
- Showtec powers the sensor switch, range switches, and a secondary sensor power path.
- The router is the logical network root; the general switch hangs from it.
- Sensor switch uplink from the general switch is treated as fibre/SFP.
- Sensors have primary and secondary power assumptions, with network via Range Switch A.

After the topology diagram is uploaded, update node coordinates and exact dependencies in `src/data.js`.

## Run

Open `index.html` in a browser, or serve the folder with any static server.

If you want a quick local server:

```powershell
npx serve .
```

The prototype itself does not require npm packages.
