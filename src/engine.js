import { STATUS, devices, edges, faultCatalog } from "./data.js";

const byId = new Map(devices.map((device) => [device.id, device]));
const faultsById = new Map(faultCatalog.map((fault) => [fault.id, fault]));

function activeFaultDetails(activeFaultIds) {
  return activeFaultIds.map((id) => faultsById.get(id)).filter(Boolean);
}

function hasActiveFault(faults, key, value) {
  return faults.some((fault) => Array.isArray(fault[key]) && fault[key].includes(value));
}

function getPowerParents(device) {
  return [device.powerSource, device.secondaryPowerSource, device.powerFrom, device.secondaryPowerFrom].filter(Boolean);
}

function getNetworkSources(device) {
  if (Array.isArray(device.networkSources)) return device.networkSources.filter(Boolean);
  const single = device.networkSource ?? device.networkFrom ?? null;
  return single ? [single] : [];
}

function getNetworkSource(device) {
  return getNetworkSources(device)[0] ?? null;
}

function getNetworkEdges(device) {
  const networkSources = getNetworkSources(device);
  return edges.filter((candidate) => networkSources.includes(candidate.from) && candidate.to === device.id && ["network", "fibre"].includes(candidate.type));
}

function getControllerEdge(device) {
  return edges.find((candidate) => candidate.from === device.controllerSource && candidate.to === device.id && candidate.type === "controller");
}

function buildFaultState(activeFaultIds) {
  const faults = activeFaultDetails(activeFaultIds);
  return {
    faults,
    deviceDown: new Set(faults.flatMap((fault) => fault.deviceDown || [])),
    portPowerDown: new Set(faults.flatMap((fault) => fault.portPowerDown || [])),
    cableDown: new Set(faults.flatMap((fault) => fault.cableDown || [])),
    degraded: new Set(faults.flatMap((fault) => fault.degraded || [])),
    serviceDown: new Set(faults.flatMap((fault) => fault.serviceDown || [])),
    serviceDegraded: new Set(faults.flatMap((fault) => fault.serviceDegraded || [])),
    internetDown: faults.some((fault) => fault.internetDown),
  };
}

function isPowered(device, state, memo = new Map()) {
  if (memo.has(device.id)) return memo.get(device.id);
  if (state.deviceDown.has(device.id) || state.portPowerDown.has(device.id)) {
    memo.set(device.id, false);
    return false;
  }
  const parents = getPowerParents(device);
  if (parents.length === 0) {
    memo.set(device.id, true);
    return true;
  }
  const powered = parents.some((parentId) => {
    const parent = byId.get(parentId);
    return parent && isPowered(parent, state, memo);
  });
  memo.set(device.id, powered);
  return powered;
}

function isNetworkReachable(device, state, powerMemo, netMemo = new Map()) {
  if (netMemo.has(device.id)) return netMemo.get(device.id);
  if (!isPowered(device, state, powerMemo) || state.deviceDown.has(device.id)) {
    netMemo.set(device.id, false);
    return false;
  }
  const networkSources = getNetworkSources(device);
  if (!networkSources.length) {
    netMemo.set(device.id, true);
    return true;
  }
  const checks = networkSources.map((networkSource) => {
    const upstream = byId.get(networkSource);
    const edge = edges.find((candidate) => candidate.from === networkSource && candidate.to === device.id && ["network", "fibre"].includes(candidate.type));
    const cableHealthy = edge ? !state.cableDown.has(edge.id) : true;
    return Boolean(upstream && cableHealthy && isNetworkReachable(upstream, state, powerMemo, netMemo));
  });
  const reachable = device.networkMode === "all" ? checks.every(Boolean) : checks.some(Boolean);
  netMemo.set(device.id, reachable);
  return reachable;
}

function networkPartial(device, state, powerMemo, netMemo) {
  const networkSources = getNetworkSources(device);
  if (networkSources.length < 2 || !isPowered(device, state, powerMemo)) return false;
  const checks = networkSources.map((networkSource) => {
    const upstream = byId.get(networkSource);
    const edge = edges.find((candidate) => candidate.from === networkSource && candidate.to === device.id && ["network", "fibre"].includes(candidate.type));
    const cableHealthy = edge ? !state.cableDown.has(edge.id) : true;
    return Boolean(upstream && cableHealthy && isNetworkReachable(upstream, state, powerMemo, netMemo));
  });
  return checks.some(Boolean) && !checks.every(Boolean);
}

function serviceStateFor(device, state, powered, reachable) {
  if (!device.providesService && !device.controllerSource) return "not-applicable";
  if (!powered || state.deviceDown.has(device.id)) return "down";
  if (device.providesService) {
    if (state.serviceDown.has(device.id)) return "down";
    if (state.serviceDegraded.has(device.id) || state.degraded.has(device.id)) return "degraded";
    return reachable ? "ok" : "down";
  }
  return "not-applicable";
}

function controllerStateFor(device, state, powerMemo, netMemo, controllerMemo = new Map()) {
  if (!device.controllerSource) return "not-applicable";
  if (controllerMemo.has(device.id)) return controllerMemo.get(device.id);
  const controller = byId.get(device.controllerSource);
  if (!controller) {
    controllerMemo.set(device.id, "down");
    return "down";
  }
  const controllerPowered = isPowered(controller, state, powerMemo);
  const controllerReachable = isNetworkReachable(controller, state, powerMemo, netMemo);
  const controllerService = serviceStateFor(controller, state, controllerPowered, controllerReachable);
  const edge = getControllerEdge(device);
  const controllerCableDown = edge ? state.cableDown.has(edge.id) : false;

  let result = "ok";
  if (controllerCableDown || !controllerPowered || !controllerReachable || controllerService === "down") result = "down";
  else if (controllerService === "degraded" || state.degraded.has(controller.id)) result = "degraded";
  controllerMemo.set(device.id, result);
  return result;
}

function explainPowerLoss(device, state) {
  if (state.deviceDown.has(device.id)) return "Direct device fault: simulator has forced this device offline.";
  if (state.portPowerDown.has(device.id)) return "Direct power fault: the PDU output or local power feed is off.";
  return "Indirect power loss: an upstream power dependency is unavailable.";
}

function reasonFor(device, state, powered, reachable, serviceState, controllerState, partialNetwork = false) {
  const networkSources = getNetworkSources(device);
  const networkSource = networkSources[0];
  if (!powered) return explainPowerLoss(device, state);
  if (state.serviceDown.has(device.id)) return "Service fault: device is powered and reachable, but its controller/service is down.";
  if (state.serviceDegraded.has(device.id)) return "Service warning: controller/service is degraded or unstable.";
  if (state.internetDown && device.id === "router") return "WAN path is down. Local LAN devices should remain powered and reachable.";
  if (!reachable && networkSource) {
    const edge = getNetworkEdges(device).find((candidate) => state.cableDown.has(candidate.id));
    if (edge && state.cableDown.has(edge.id)) return `Powered but unreachable: failed ${edge.type} path from ${networkSource}.`;
    if (device.id === "rangeBays") return "Powered but unreachable: upstream range switch dependency is unavailable.";
    return networkSources.length > 1 ? "Powered but unreachable: all upstream network paths are unavailable." : "Powered but unreachable: upstream network dependency is unavailable.";
  }
  if (controllerState === "down") return `Controller unavailable: depends on ${device.controllerSource}, but that PC/service path is down.`;
  if (controllerState === "degraded") return `Controller warning: depends on ${device.controllerSource}, which is degraded.`;
  if (partialNetwork) return "Partial bay impact: at least one upstream range switch path is unavailable.";
  if (state.degraded.has(device.id) || serviceState === "degraded") return "Warning: network or service dependency is degraded.";
  return "Healthy under current simulation.";
}

export function simulate(activeFaultIds = []) {
  const state = buildFaultState(activeFaultIds);
  const powerMemo = new Map();
  const netMemo = new Map();
  const controllerMemo = new Map();

  const deviceStates = devices.map((device) => {
    const powered = isPowered(device, state, powerMemo);
    const reachable = isNetworkReachable(device, state, powerMemo, netMemo);
    const serviceState = serviceStateFor(device, state, powered, reachable);
    const controllerState = controllerStateFor(device, state, powerMemo, netMemo, controllerMemo);
    const partialNetwork = networkPartial(device, state, powerMemo, netMemo);
    const directFault =
      hasActiveFault(state.faults, "deviceDown", device.id) ||
      hasActiveFault(state.faults, "portPowerDown", device.id) ||
      hasActiveFault(state.faults, "degraded", device.id) ||
      hasActiveFault(state.faults, "serviceDown", device.id) ||
      hasActiveFault(state.faults, "serviceDegraded", device.id);
    const networkEdges = getNetworkEdges(device);
    const directCableFault = networkEdges.some((networkEdge) => state.cableDown.has(networkEdge.id));

    let status = STATUS.HEALTHY;
    if (!powered || state.deviceDown.has(device.id)) status = STATUS.OFFLINE;
    else if (!reachable && getNetworkSource(device)) status = STATUS.UNKNOWN;
    else if (
      state.degraded.has(device.id) ||
      state.serviceDown.has(device.id) ||
      state.serviceDegraded.has(device.id) ||
      controllerState === "down" ||
      controllerState === "degraded" ||
      partialNetwork ||
      (state.internetDown && device.id === "router")
    ) {
      status = STATUS.WARNING;
    }

    const controllerLabel = device.controllerSource
      ? controllerState === "ok"
        ? "Controller OK"
        : controllerState === "degraded"
          ? "Controller warn"
          : "Controller down"
      : device.providesService
        ? serviceState === "ok"
          ? "Service OK"
          : serviceState === "degraded"
            ? "Service warn"
            : "Service down"
        : "No controller";

    return {
      ...device,
      networkSource: getNetworkSource(device),
      powered,
      reachable,
      serviceState,
      controllerState,
      status,
      powerLabel: powered ? "Power OK" : "No power",
      networkLabel: getNetworkSources(device).length ? (partialNetwork ? "Partial network" : reachable ? "Network OK" : "No link") : "Network root",
      controllerLabel,
      impact: directFault || directCableFault ? "Direct" : status === STATUS.HEALTHY ? "Normal" : "Indirect",
      reason: reasonFor(device, state, powered, reachable, serviceState, controllerState, partialNetwork),
      activeFault: directFault,
    };
  });

  const stateById = new Map(deviceStates.map((device) => [device.id, device]));
  const edgeStates = edges.map((edge) => {
    const from = stateById.get(edge.from);
    const to = stateById.get(edge.to);
    const failed = state.cableDown.has(edge.id);
    const fromUsable = edge.type === "controller" ? from?.powered && from?.reachable && from?.serviceState !== "down" : from?.powered;
    const toUsable = edge.type === "controller" ? to?.powered && to?.reachable : to?.powered;
    const down = failed || !fromUsable || (edge.type === "power" && !toUsable);
    const warning = !down && (state.degraded.has(edge.from) || state.degraded.has(edge.to) || state.serviceDegraded.has(edge.from));
    return { ...edge, down, warning, failed };
  });

  const summary = deviceStates.reduce(
    (acc, device) => {
      acc[device.status] += 1;
      return acc;
    },
    { healthy: 0, offline: 0, warning: 0, unknown: 0 },
  );

  const affected = deviceStates.filter((device) => device.status !== STATUS.HEALTHY);
  return { devices: deviceStates, edges: edgeStates, summary, affected, activeFaults: state.faults };
}
