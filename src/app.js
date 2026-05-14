import { architectureNotes, decisionOutcomes, decisionTree, devices, edges, faultCatalog, groups, quizQuestions, scenarios, STATUS } from "./data.js";
import { simulate } from "./engine.js";

const app = document.querySelector("#app");
const THEME_STORAGE_KEY = "inrange-simulator-theme";
const statusColors = {
  [STATUS.HEALTHY]: "#168a46",
  [STATUS.OFFLINE]: "#c73932",
  [STATUS.WARNING]: "#c46a14",
  [STATUS.UNKNOWN]: "#7b8794",
};

function initialTheme() {
  try {
    return localStorage.getItem(THEME_STORAGE_KEY) || "dark";
  } catch {
    return "dark";
  }
}

let state = {
  activeFaultIds: new Set([scenarios[0].faultId]),
  selectedScenarioId: scenarios[0].id,
  selectedDeviceId: "fusionPc",
  tab: "playbook",
  faultFilter: "",
  theme: initialTheme(),
  quizIndex: 0,
  quizAnswers: {},
  layers: {
    power: true,
    network: true,
    fibre: true,
    controller: false,
    impactOnly: false,
  },
};

const neutralScenario = {
  id: "neutral",
  faultId: null,
  title: "No active scenario",
  category: "Ready",
  objective: "The simulator is in a clean state. Load a scenario or toggle a fault to start training.",
  symptoms: ["No training fault is active.", "All devices should evaluate from the normal dependency model."],
  firstChecks: ["Choose a scenario from the left panel.", "Or inject a single fault to demonstrate direct and downstream impact."],
  questions: ["What scope do you want the technician to identify?", "Is this a power, network, fibre, controller, or WAN exercise?"],
  recommendedAction: "Load a scenario or inject a specific fault.",
  escalation: "No escalation is needed while the simulator is reset.",
  tools: ["Scenario list", "Fault controls", "Topology legend"],
  dont: ["Do not troubleshoot until a fault or scenario has been loaded."],
};

function selectedScenario() {
  return scenarios.find((scenario) => scenario.id === state.selectedScenarioId) || neutralScenario;
}

function activeFaults() {
  return faultCatalog.filter((fault) => state.activeFaultIds.has(fault.id));
}

function applyScenario(id) {
  const scenario = scenarios.find((candidate) => candidate.id === id);
  if (!scenario) return;
  state.selectedScenarioId = id;
  state.activeFaultIds = new Set([scenario.faultId]);
  const firstQuiz = quizQuestions.findIndex((question) => question.scenarioId === id);
  state.quizIndex = firstQuiz >= 0 ? firstQuiz : 0;
  render();
}

function toggleFault(id) {
  if (state.activeFaultIds.has(id)) state.activeFaultIds.delete(id);
  else state.activeFaultIds.add(id);
  render();
}

function resetFaults() {
  state.activeFaultIds = new Set();
  state.selectedScenarioId = neutralScenario.id;
  state.selectedDeviceId = "fusionPc";
  state.layers = {
    power: true,
    network: true,
    fibre: true,
    controller: false,
    impactOnly: false,
  };
  render();
}

function randomFault() {
  const fault = faultCatalog[Math.floor(Math.random() * faultCatalog.length)];
  state.activeFaultIds = new Set([fault.id]);
  render();
}

function setTab(tab) {
  state.tab = tab;
  render();
}

function setSelectedDevice(id) {
  state.selectedDeviceId = id;
  render();
}

function setFaultFilter(value) {
  state.faultFilter = value;
  render();
}

function toggleLayer(layer) {
  state.layers[layer] = !state.layers[layer];
  render();
}

function toggleTheme() {
  state.theme = state.theme === "dark" ? "light" : "dark";
  try {
    localStorage.setItem(THEME_STORAGE_KEY, state.theme);
  } catch {
    // Theme still works for the current session if storage is unavailable.
  }
  render();
}

function answerQuiz(choiceIndex) {
  state.quizAnswers[state.quizIndex] = choiceIndex;
  render();
}

function moveQuiz(delta) {
  state.quizIndex = (state.quizIndex + delta + quizQuestions.length) % quizQuestions.length;
  render();
}

function htmlescape(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function list(items, ordered = false) {
  const tag = ordered ? "ol" : "ul";
  return `<${tag}>${items.map((item) => `<li>${htmlescape(item)}</li>`).join("")}</${tag}>`;
}

function byCategory(items) {
  return items.reduce((acc, item) => {
    const key = item.category || "Other";
    acc[key] = acc[key] || [];
    acc[key].push(item);
    return acc;
  }, {});
}

function statusText(status) {
  return {
    healthy: "Healthy",
    offline: "No power / offline",
    warning: "Degraded / controller warning",
    unknown: "Powered, unreachable",
  }[status];
}

function shortDeviceName(id) {
  return {
    fusionPc: "PC 1",
    pc2: "PC 2",
    router: "UDM",
    generalSwitch: "Gen SW",
    sensorSwitch: "Sensor SW",
  }[id] || id;
}

function nodeDisplayLabel(device) {
  return {
    showtec: "Showtec DJ",
    generalSwitch: "General SW",
    sensorSwitch: "Sensor SW",
    rangeSwitchA: "Range SW",
    rangeBays: "Bays",
  }[device.id] || device.label;
}

function controllerBadgeText(device) {
  if (device.controllerSource) {
    if (device.controllerState === "down") return `Ctrl down`;
    if (device.controllerState === "degraded") return `Ctrl warn`;
    return `Ctrl: ${shortDeviceName(device.controllerSource)}`;
  }
  if (device.providesService) {
    if (device.serviceState === "down") return "Svc down";
    if (device.serviceState === "degraded") return "Svc warn";
    return "Svc OK";
  }
  return "";
}

function onlineBadgeText(device) {
  if (device.status === STATUS.HEALTHY) return "Online";
  if (device.status === STATUS.WARNING) return "Warning";
  return "Offline";
}

function isControllerContext() {
  const scenario = selectedScenario();
  const active = activeFaults();
  const selectedDevice = devices.find((device) => device.id === state.selectedDeviceId);
  return (
    scenario.category.toLowerCase().includes("controller") ||
    scenario.category.toLowerCase().includes("service") ||
    active.some((fault) => fault.serviceDown || fault.serviceDegraded || fault.id.includes("FUSION")) ||
    Boolean(selectedDevice?.controllerSource)
  );
}

function isEdgeVisible(edge, result) {
  const from = result.devices.find((device) => device.id === edge.from);
  const to = result.devices.find((device) => device.id === edge.to);
  const layerEnabled = state.layers[edge.type];
  const isImpactPath = edge.failed || edge.warning || from?.status !== STATUS.HEALTHY || to?.status !== STATUS.HEALTHY;

  if (edge.type === "controller" && !state.layers.controller) return false;
  if (isImpactPath) return !state.layers.impactOnly || edge.failed || edge.warning || to?.status !== STATUS.HEALTHY || from?.status !== STATUS.HEALTHY;
  if (!layerEnabled) return false;
  if (state.layers.impactOnly && !isImpactPath) return false;
  return true;
}

function isDeviceMuted(device) {
  return state.activeFaultIds.size > 0 && device.status === STATUS.HEALTHY && state.layers.impactOnly;
}

function deviceById(id) {
  return devices.find((device) => device.id === id);
}

function edgeFor(from, to, type) {
  return type ? edges.find((edge) => edge.from === from && edge.to === to && edge.type === type) : edges.find((edge) => edge.from === from && edge.to === to);
}

function traceDependencyEdges(deviceId, mode, visited = new Set()) {
  const device = deviceById(deviceId);
  if (!device || visited.has(`${mode}:${deviceId}`)) return [];
  visited.add(`${mode}:${deviceId}`);

  const sources =
    mode === "power"
      ? [device.powerSource || device.secondaryPowerSource].filter(Boolean)
      : mode === "network"
        ? (device.networkSources || [device.networkSource]).filter(Boolean)
        : mode === "controller"
          ? [device.controllerSource].filter(Boolean)
          : [];
  if (!sources.length) return [];

  return sources.flatMap((source) => {
    const edge = edgeFor(source, deviceId, mode === "controller" ? "controller" : undefined);
    return [...traceDependencyEdges(source, mode, visited), ...(edge ? [edge.id] : [])];
  });
}

function selectedPathEdgeIds() {
  return new Set([
    ...traceDependencyEdges(state.selectedDeviceId, "power"),
    ...traceDependencyEdges(state.selectedDeviceId, "network"),
    ...traceDependencyEdges(state.selectedDeviceId, "controller"),
  ]);
}

function edgeIsImpact(edge, result) {
  const from = result.devices.find((device) => device.id === edge.from);
  const to = result.devices.find((device) => device.id === edge.to);
  return edge.failed || edge.warning || from?.activeFault || to?.activeFault || to?.status !== STATUS.HEALTHY;
}

function edgeClass(edge, result, focusedEdgeIds) {
  const focused = focusedEdgeIds.has(edge.id);
  const impact = edgeIsImpact(edge, result);
  const dim = state.layers.impactOnly ? !impact : state.selectedDeviceId && !focused && !impact;
  return `${focused ? "focused" : ""} ${impact ? "impact-path" : ""} ${dim ? "dimmed" : ""}`;
}

function renderBusRails(visibleEdges, result, focusedEdgeIds) {
  const rails = [
    { id: "power-top", type: "power", d: "M 92 130 L 706 130", uses: (edge) => edge.type === "power" && !edge.to.startsWith("sensor") && !edge.to.startsWith("range") },
    { id: "power-field", type: "power", d: "M 72 322 L 1096 322", uses: (edge) => edge.type === "power" && (edge.to.startsWith("sensor") || edge.to.startsWith("range")) },
    { id: "network-main", type: "network", d: "M 120 320 L 908 320", uses: (edge) => edge.type === "network" },
    { id: "fibre-main", type: "fibre", d: "M 306 328 L 1086 328", uses: (edge) => edge.type === "fibre" },
    { id: "controller-main", type: "controller", d: "M 490 330 L 888 330", uses: (edge) => edge.type === "controller" },
  ];

  return rails
    .map((rail) => {
      const related = visibleEdges.filter(rail.uses);
      if (!related.length) return "";
      const impact = related.some((edge) => edgeIsImpact(edge, result));
      const focused = related.some((edge) => focusedEdgeIds.has(edge.id));
      const dim = state.layers.impactOnly ? !impact : state.selectedDeviceId && !focused && !impact;
      return `<path class="bus-rail ${rail.type} ${impact ? "impact-path" : ""} ${focused ? "focused" : ""} ${dim ? "dimmed" : ""}" d="${rail.d}"></path>`;
    })
    .join("");
}

function renderScenarioList() {
  const filteredFaults = faultCatalog.filter((fault) => {
    const query = state.faultFilter.trim().toLowerCase();
    if (!query) return true;
    return `${fault.title} ${fault.summary} ${fault.category}`.toLowerCase().includes(query);
  });
  const groupedFaults = byCategory(filteredFaults);
  const active = activeFaults();

  return `
    <aside class="sidebar facility-sidebar">
      <div class="sidebar-panel">
        <div class="panel-header tight">
          <h2 class="panel-title">Scenarios</h2>
          <p class="panel-subtitle">Load a training fault, playbook, and quiz context.</p>
        </div>
        <div class="scenario-list compact-list">
          ${scenarios
            .map(
              (scenario) => `
                <button class="scenario-card ${scenario.id === state.selectedScenarioId ? "active" : ""}" data-scenario="${scenario.id}">
                  <span class="scenario-kicker">${htmlescape(scenario.category)}</span>
                  <strong>${htmlescape(scenario.title)}</strong>
                </button>
              `,
            )
            .join("")}
        </div>
      </div>

      <div class="sidebar-panel fault-panel">
        <div class="panel-header tight split-header">
          <div>
            <h2 class="panel-title">Fault Injection</h2>
            <p class="panel-subtitle">Grouped trainer controls.</p>
          </div>
        </div>
        <div class="fault-tools">
          <input class="search-input" data-fault-filter value="${htmlescape(state.faultFilter)}" placeholder="Filter faults" />
          <div class="button-row">
            <button class="btn small" data-action="reset">Clear faults</button>
            <button class="btn small" data-action="random">Random fault</button>
            <button class="btn small primary" data-action="apply-selected">Load scenario</button>
          </div>
          <div class="active-chip-row">
            ${
              active.length
                ? active.map((fault) => `<button class="chip danger" data-fault="${fault.id}">${htmlescape(fault.title)} x</button>`).join("")
                : `<span class="muted-mini">No active manual faults</span>`
            }
          </div>
        </div>
        <div class="fault-list">
          ${Object.entries(groupedFaults)
            .map(
              ([category, faults]) => `
                <section class="fault-group">
                  <h3>${htmlescape(category)}</h3>
                  ${faults
                    .map(
                      (fault) => `
                        <div class="fault-row">
                          <div>
                            <strong>${htmlescape(fault.title)}</strong>
                            <span>${htmlescape(fault.summary)}</span>
                          </div>
                          <button class="switch ${state.activeFaultIds.has(fault.id) ? "active" : ""}" data-fault="${fault.id}" aria-label="Toggle ${htmlescape(fault.title)}"></button>
                        </div>
                      `,
                    )
                    .join("")}
                </section>
              `,
            )
            .join("")}
        </div>
      </div>
    </aside>
  `;
}

function nodeSize(device) {
  const hasImpact = device.impact && device.impact !== "Normal";
  if (device.providesService) {
    const width = 178;
    const height = hasImpact ? 144 : 122;
    return { width, height, cx: width / 2, cy: height / 2 };
  }
  if (device.compact) {
    const width = device.id === "rangeBays" ? 146 : 88;
    const height = device.id === "rangeBays" ? (hasImpact ? 88 : 64) : hasImpact ? 82 : 60;
    return { width, height, cx: width / 2, cy: height / 2 };
  }
  if (device.zone === "Range") {
    const width = 144;
    const height = hasImpact ? 110 : 84;
    return { width, height, cx: width / 2, cy: height / 2 };
  }
  if (device.controllerSource) {
    const width = 122;
    const height = hasImpact ? 126 : 98;
    return { width, height, cx: width / 2, cy: height / 2 };
  }
  const width = 126;
  const height = hasImpact ? 104 : 92;
  return { width, height, cx: width / 2, cy: height / 2 };
}

function getNodeAnchor(device, side = "center") {
  const size = nodeSize(device);
  const x = device.x;
  const y = device.y;
  const points = {
    center: [x + size.cx, y + size.cy],
    top: [x + size.cx, y],
    bottom: [x + size.cx, y + size.height],
    left: [x, y + size.cy],
    right: [x + size.width, y + size.cy],
  };
  return points[side];
}

function routeOrthogonalPath(points) {
  return points.map(([x, y], index) => `${index === 0 ? "M" : "L"} ${x} ${y}`).join(" ");
}

function routeBusDrop(busPoint, deviceAnchor) {
  return routeOrthogonalPath([busPoint, deviceAnchor]);
}

function powerBusY(edge) {
  if (edge.to.startsWith("sensorPsu")) return 366;
  if (edge.to.startsWith("sensor")) return 512;
  if (edge.to.startsWith("range")) return 374;
  return 142;
}

function edgePath(edge, deviceMap) {
  const from = deviceMap.get(edge.from);
  const to = deviceMap.get(edge.to);
  if (!from || !to) return "";

  if (edge.type === "power") {
    if (edge.id === "mains-ups" || edge.id === "ups-gude") {
      return routeOrthogonalPath([getNodeAnchor(from, "right"), getNodeAnchor(to, "left")]);
    }

    if (edge.id === "ups-showtec") {
      const fromBottom = getNodeAnchor(from, "bottom");
      const toBottom = getNodeAnchor(to, "bottom");
      const busY = 142;
      return routeOrthogonalPath([fromBottom, [fromBottom[0], busY], [toBottom[0], busY], toBottom]);
    }

    if (edge.from === "gude" && edge.to.startsWith("sensorPsu")) {
      const source = getNodeAnchor(from, "bottom");
      const target = getNodeAnchor(to, "top");
      const trunkX = 436;
      const busY = powerBusY(edge);
      return routeOrthogonalPath([source, [source[0], 142], [trunkX, 142], [trunkX, busY], [target[0], busY], target]);
    }

    if (edge.from.startsWith("sensorPsu") && edge.to.startsWith("sensor")) {
      const source = getNodeAnchor(from, "bottom");
      const target = getNodeAnchor(to, "bottom");
      const busY = 548;
      return routeOrthogonalPath([source, [source[0], busY], [target[0], busY], target]);
    }

    if (edge.from === "showtec" && edge.to.startsWith("range")) {
      const source = getNodeAnchor(from, "bottom");
      const target = getNodeAnchor(to, "left");
      const busY = powerBusY(edge);
      const routeX = 1012;
      return routeOrthogonalPath([source, [source[0], 142], [routeX, 142], [routeX, busY], [target[0] - 12, busY], [target[0] - 12, target[1]], target]);
    }

    if (edge.from === "showtec" && edge.to === "sensorSwitch") {
      const source = getNodeAnchor(from, "bottom");
      const target = getNodeAnchor(to, "top");
      const routeX = target[0] + 24;
      return routeOrthogonalPath([source, [source[0], 142], [routeX, 142], [routeX, target[1] - 10], [target[0], target[1] - 10], target]);
    }

    if (edge.from === "gude" && ["router", "generalSwitch", "fusionPc", "pc2"].includes(edge.to)) {
      const source = getNodeAnchor(from, "bottom");
      const target = getNodeAnchor(to, "top");
      const busY = 142;
      return routeOrthogonalPath([source, [source[0], busY], [target[0], busY], target]);
    }

    const source = from.x < to.x ? getNodeAnchor(from, "right") : getNodeAnchor(from, "left");
    const target = from.x < to.x ? getNodeAnchor(to, "left") : getNodeAnchor(to, "right");
    const busY = powerBusY(edge);
    return routeOrthogonalPath([source, [source[0], busY], [target[0], busY], target]);
  }

  if (edge.type === "network" || edge.type === "fibre") {
    if (edge.id === "router-generalSwitch") {
      return routeOrthogonalPath([getNodeAnchor(from, "right"), getNodeAnchor(to, "left")]);
    }

    if (edge.from === "generalSwitch" && (edge.to === "fusionPc" || edge.to === "pc2")) {
      const source = getNodeAnchor(from, "right");
      const target = getNodeAnchor(to, "left");
      const midX = source[0] + 34;
      return routeOrthogonalPath([source, [midX, source[1]], [midX, target[1]], target]);
    }

    if (edge.id === "generalSwitch-sensorSwitch") {
      const source = getNodeAnchor(from, "top");
      const target = getNodeAnchor(to, "top");
      const busY = 146;
      return routeOrthogonalPath([source, [source[0], busY], [target[0], busY], target]);
    }

    if (edge.from === "sensorSwitch" && edge.to.startsWith("sensor")) {
      const source = getNodeAnchor(from, "bottom");
      const target = getNodeAnchor(to, "top");
      const busY = 366;
      return routeOrthogonalPath([source, [source[0], busY], [target[0], busY], target]);
    }

    if (edge.from === "generalSwitch" && edge.to.startsWith("range")) {
      const source = getNodeAnchor(from, "right");
      const target = getNodeAnchor(to, "left");
      const routeX = target[0] - 16;
      return routeOrthogonalPath([source, [routeX, source[1]], [routeX, target[1]], target]);
    }

    if (edge.to === "rangeBays") {
      const source = getNodeAnchor(from, "bottom");
      const target = getNodeAnchor(to, "top");
      const midY = source[1] + Math.max(14, (target[1] - source[1]) / 2);
      return routeOrthogonalPath([source, [source[0], midY], [target[0], midY], target]);
    }

    const busY = edge.type === "fibre" ? 366 : 358;
    const fromSide = from.x < to.x ? getNodeAnchor(from, "right") : getNodeAnchor(from, "left");
    const toSide = from.x < to.x ? getNodeAnchor(to, "left") : getNodeAnchor(to, "right");
    const fromDrop = [fromSide[0], busY];
    const toDrop = [toSide[0], busY];
    return routeOrthogonalPath([fromSide, fromDrop, toDrop, toSide]);
  }

  if (edge.type === "controller") {
    const fromSide = getNodeAnchor(from, "bottom");
    const toSide = getNodeAnchor(to, "top");
    const busY = 366;
    return routeOrthogonalPath([fromSide, [fromSide[0], busY], [toSide[0], busY], toSide]);
  }

  return routeOrthogonalPath([getNodeAnchor(from, "center"), getNodeAnchor(to, "center")]);
}

function renderNode(device) {
  const selected = device.id === state.selectedDeviceId;
  const impacted = device.status !== STATUS.HEALTHY;
  const controllerClass = device.controllerState === "down" || device.serviceState === "down" ? "warn" : device.controllerState === "degraded" || device.serviceState === "degraded" ? "warn" : device.controllerLabel === "No controller" ? "neutral" : "ok";
  const muted = isDeviceMuted(device);
  const badgeStrong = impacted ? "strong" : "";
  const ctrlText = controllerBadgeText(device);
  const size = nodeSize(device);
  const w = size.width;
  const h = size.height;
  const label = htmlescape(nodeDisplayLabel(device));
  const type = htmlescape(device.type);
  const impactPill = device.impact !== "Normal" ? `<rect class="impact-pill ${device.impact === "Direct" ? "direct" : "indirect"}" x="${Math.round((w - 102) / 2)}" y="${h - 27}" width="102" height="16"></rect><text class="impact-pill-text" x="${w / 2}" y="${h - 15.5}" text-anchor="middle">${device.impact === "Direct" ? "Direct fault" : "Affected upstream"}</text>` : "";

  if (device.providesService) {
    const pillW = (w - 36) / 2;
    const rightPillX = 22 + pillW;
    return `
      <g class="node-card controller-node ${selected ? "selected" : ""} ${impacted ? "impacted" : ""} ${muted ? "muted" : ""} impact-${device.impact.toLowerCase()}" data-device="${device.id}" transform="translate(${device.x}, ${device.y})">
        <rect class="node-box status-stroke-${device.status}" width="${w}" height="${h}"></rect>
        <circle class="node-icon controller-icon" cx="24" cy="28" r="14"></circle>
        <text class="node-icon-text" x="24" y="32" text-anchor="middle">${htmlescape(device.icon)}</text>
        <circle class="status-dot" cx="${w - 16}" cy="22" r="7" fill="${statusColors[device.status]}"></circle>
        <text class="node-title controller-title" x="46" y="25">${label}</text>
        <text class="node-type controller-type" x="46" y="47">${type}</text>
        <rect class="mini-pill ${device.powered ? "ok" : "bad"} ${badgeStrong}" x="14" y="62" width="${pillW}" height="17"></rect>
        <text class="mini-pill-text controller-pill-text" x="${14 + pillW / 2}" y="74" text-anchor="middle">${device.powered ? "Power OK" : "No power"}</text>
        <rect class="mini-pill ${device.reachable ? "ok" : "warn"} ${badgeStrong}" x="${rightPillX}" y="62" width="${pillW}" height="17"></rect>
        <text class="mini-pill-text controller-pill-text" x="${rightPillX + pillW / 2}" y="74" text-anchor="middle">${device.reachable ? "Net OK" : "No link"}</text>
        <rect class="mini-pill ${controllerClass} ${badgeStrong}" x="14" y="86" width="${w - 28}" height="17"></rect>
        <text class="mini-pill-text controller-pill-text" x="${w / 2}" y="98" text-anchor="middle">${htmlescape(ctrlText || "Service")}</text>
        ${impactPill}
        <title>${htmlescape(`${device.label}: ${statusText(device.status)}. ${device.reason}`)}</title>
      </g>
    `;
  }

  if (device.compact) {
    const compactImpact = device.impact !== "Normal" ? `<rect class="impact-pill ${device.impact === "Direct" ? "direct" : "indirect"}" x="${Math.round((w - 104) / 2)}" y="${h - 27}" width="104" height="16"></rect><text class="impact-pill-text small" x="${w / 2}" y="${h - 15.5}" text-anchor="middle">${device.impact === "Direct" ? "Direct fault" : "Affected upstream"}</text>` : "";
    return `
      <g class="node-card compact-node ${selected ? "selected" : ""} ${impacted ? "impacted" : ""} ${muted ? "muted" : ""} impact-${device.impact.toLowerCase()}" data-device="${device.id}" transform="translate(${device.x}, ${device.y})">
        <rect class="node-box status-stroke-${device.status}" width="${w}" height="${h}"></rect>
        <circle class="status-dot" cx="${w - 13}" cy="13" r="6" fill="${statusColors[device.status]}"></circle>
        <text class="node-title compact-title" x="11" y="21">${label}</text>
        <text class="node-type compact-type" x="11" y="39">${htmlescape(device.networkSources ? device.networkLabel : device.powered ? "Power OK" : "No power")}</text>
        ${compactImpact}
        <title>${htmlescape(`${device.label}: ${statusText(device.status)}. ${device.reason}`)}</title>
      </g>
    `;
  }

  const topPillW = (w - 28) / 2;
  const secondPillX = 18 + topPillW;
  const ctrlPillW = ctrlText ? Math.round((w - 28) * 0.62) : 0;
  const onlinePillW = ctrlText ? w - 28 - ctrlPillW - 8 : 0;
  return `
    <g class="node-card ${selected ? "selected" : ""} ${impacted ? "impacted" : ""} ${muted ? "muted" : ""} impact-${device.impact.toLowerCase()}" data-device="${device.id}" transform="translate(${device.x}, ${device.y})">
      <rect class="node-box status-stroke-${device.status}" width="${w}" height="${h}"></rect>
      <circle class="node-icon" cx="20" cy="22" r="12"></circle>
      <text class="node-icon-text" x="20" y="26" text-anchor="middle">${htmlescape(device.icon)}</text>
      <circle class="status-dot" cx="${w - 14}" cy="18" r="7" fill="${statusColors[device.status]}"></circle>
      <text class="node-title" x="38" y="21">${label}</text>
      <text class="node-type" x="38" y="40">${type}</text>
      <rect class="mini-pill ${device.powered ? "ok" : "bad"} ${badgeStrong}" x="10" y="52" width="${topPillW}" height="15"></rect>
      <text class="mini-pill-text" x="${10 + topPillW / 2}" y="63" text-anchor="middle">${device.powered ? "Power" : "No pwr"}</text>
      <rect class="mini-pill ${device.networkSource ? (device.reachable ? "ok" : "warn") : "neutral"} ${badgeStrong}" x="${secondPillX}" y="52" width="${topPillW}" height="15"></rect>
      <text class="mini-pill-text" x="${secondPillX + topPillW / 2}" y="63" text-anchor="middle">${device.networkSource ? (device.reachable ? "Net" : "No link") : "Root"}</text>
      ${ctrlText ? `<rect class="mini-pill ${controllerClass} ${badgeStrong}" x="10" y="72" width="${ctrlPillW}" height="15"></rect><text class="mini-pill-text" x="${10 + ctrlPillW / 2}" y="83" text-anchor="middle">${htmlescape(ctrlText.replace("Controller", "Ctrl"))}</text><rect class="mini-pill ${device.status === STATUS.HEALTHY ? "ok" : device.status === STATUS.UNKNOWN ? "neutral" : "warn"} ${badgeStrong}" x="${18 + ctrlPillW}" y="72" width="${onlinePillW}" height="15"></rect><text class="mini-pill-text" x="${18 + ctrlPillW + onlinePillW / 2}" y="83" text-anchor="middle">${onlineBadgeText(device)}</text>` : ""}
      ${impactPill}
      <title>${htmlescape(`${device.label}: ${statusText(device.status)}. ${device.reason}`)}</title>
    </g>
  `;
}

function renderTopology(result) {
  const deviceMap = new Map(result.devices.map((device) => [device.id, device]));
  const affected = result.affected.filter((device) => device.id !== "mains");
  const visibleEdges = result.edges.filter((edge) => isEdgeVisible(edge, result));
  const focusedEdgeIds = selectedPathEdgeIds();
  const controllerHint = isControllerContext() && !state.layers.controller;
  return `
    <section class="panel main-stage">
      <div class="toolbar">
        <div>
          <h2 class="panel-title">Topology Simulation</h2>
          <p class="panel-subtitle">Follow power first, then network, then fibre/WAN evidence.</p>
        </div>
        <div class="toolbar-actions">
          <button class="btn primary" data-action="apply-selected">Load Selected Scenario</button>
          <button class="btn" data-action="reset">Clear faults</button>
        </div>
      </div>
      <div class="impact-strip">
        <span class="impact-chip"><span class="dot status-offline"></span>${result.summary.offline} no power/offline</span>
        <span class="impact-chip"><span class="dot status-unknown"></span>${result.summary.unknown} powered but unreachable</span>
        <span class="impact-chip"><span class="dot status-warning"></span>${result.summary.warning} degraded</span>
        <span class="impact-chip"><span class="dot status-healthy"></span>${result.summary.healthy} healthy</span>
      </div>
      <div class="layer-strip">
        ${["power", "network", "fibre", "controller"].map((layer) => `<button class="layer-toggle ${state.layers[layer] ? "active" : ""} ${controllerHint && layer === "controller" ? "auto" : ""}" data-layer="${layer}">${layer === "fibre" ? "Fibre/SFP" : layer[0].toUpperCase() + layer.slice(1)}</button>`).join("")}
        <button class="layer-toggle ${state.layers.impactOnly ? "active" : ""}" data-layer="impactOnly">Impact only</button>
      </div>
      <div class="topology-wrap">
        <svg class="topology" viewBox="0 0 1290 610" role="img" aria-label="Interactive Inrange topology simulation">
          ${groups
            .map(
              (group) => `
                <g class="map-group">
                  <rect x="${group.x}" y="${group.y}" width="${group.width}" height="${group.height}" rx="8"></rect>
                  <text x="${group.x + 12}" y="${group.y + 22}">${htmlescape(group.label)}</text>
                </g>
              `,
            )
            .join("")}
          ${visibleEdges
            .map(
              (edge) => `
                <path class="edge ${edge.type} ${edge.down ? "down" : ""} ${edge.failed ? "failed" : ""} ${edge.warning ? "warning" : ""} ${edgeClass(edge, result, focusedEdgeIds)}" d="${edgePath(edge, deviceMap)}">
                  <title>${htmlescape(edge.label)}</title>
                </path>
              `,
            )
            .join("")}
          ${result.devices.map(renderNode).join("")}
        </svg>
        <div class="legend floating-legend">
          <span class="legend-title">Legend</span>
          <div class="legend-items">
            <span class="legend-item"><span class="line-sample power"></span>Power</span>
            <span class="legend-item"><span class="line-sample"></span>Network</span>
            <span class="legend-item"><span class="line-sample fibre"></span>Fibre/SFP</span>
            <span class="legend-item"><span class="line-sample controller"></span>Controller</span>
            <span class="legend-item"><span class="line-sample hidden"></span>Hidden</span>
            <span class="legend-item"><span class="line-sample failed-sample"></span>Failed</span>
          </div>
        </div>
      </div>
      <div class="affected-bar">
        <strong>Affected now</strong>
        ${
          affected.length
            ? affected.slice(0, 8).map((device) => `<button class="affected-pill status-border-${device.status}" data-device="${device.id}">${htmlescape(device.label)} (${device.impact})</button>`).join("")
            : `<span class="muted-mini">No affected devices</span>`
        }
      </div>
    </section>
  `;
}

function selectedDevice(result) {
  return result.devices.find((candidate) => candidate.id === state.selectedDeviceId) || result.devices[0];
}

function explainDeviceAffected(device) {
  const lines = [];
  if (!device.powered) lines.push(`Power: ${device.reason.includes("Direct") ? "direct power/device fault" : "lost through upstream power path"}.`);
  else lines.push("Power: present.");

  const networkSources = device.networkSources || (device.networkSource ? [device.networkSource] : []);
  if (networkSources.length) {
    const sourceLabel = networkSources.map(shortDeviceName).join(" / ");
    lines.push(device.reachable ? `Network: reachable through ${sourceLabel}.` : `Network: no link/reachability through ${sourceLabel}.`);
  } else {
    lines.push("Network: root/source device.");
  }

  if (device.controllerSource) {
    if (device.controllerState === "down") lines.push(`Controller: ${shortDeviceName(device.controllerSource)} unavailable.`);
    else if (device.controllerState === "degraded") lines.push(`Controller: ${shortDeviceName(device.controllerSource)} degraded.`);
    else lines.push(`Controller: ${shortDeviceName(device.controllerSource)} OK.`);
  } else if (device.providesService) {
    if (device.serviceState === "down") lines.push("Service: controller/service down.");
    else if (device.serviceState === "degraded") lines.push("Service: controller/service degraded.");
    else lines.push("Service: OK.");
  }

  return lines;
}

function renderDeviceSummary(result) {
  const device = selectedDevice(result);
  const upstreamPower = [device.powerSource, device.secondaryPowerSource, device.powerFrom, device.secondaryPowerFrom].filter(Boolean);
  const whyLines = explainDeviceAffected(device);
  return `
    <div class="summary-card status-card-${device.status}">
      <div class="summary-head">
        <div>
          <span class="eyebrow">Selected device</span>
          <h3>${htmlescape(device.label)}</h3>
        </div>
        <span class="status-label"><span class="dot status-${device.status}"></span>${statusText(device.status)}</span>
      </div>
      <p>${htmlescape(device.reason)}</p>
      <div class="mini-grid">
        <span>${device.powerLabel}</span>
        <span>${device.networkLabel}</span>
        <span>${device.controllerLabel}</span>
      </div>
      <div class="dependency-line">
        <span>Power: ${upstreamPower.length ? upstreamPower.join(" / ") : "source"}</span>
        <span>Network: ${(device.networkSources || (device.networkSource ? [device.networkSource] : [])).join(" / ") || "root"}</span>
        <span>Controller/service: ${device.controllerSource || (device.providesService ? "provided here" : "none")}</span>
        <span>Impact: ${device.impact}</span>
      </div>
      <div class="why-box">
        <strong>Why this device is affected</strong>
        ${list(whyLines)}
      </div>
    </div>
  `;
}

function renderScenarioSummary(scenario) {
  return `
    <div class="summary-card">
      <span class="eyebrow">Selected scenario</span>
      <h3>${htmlescape(scenario.title)}</h3>
      <p>${htmlescape(scenario.objective)}</p>
      <div class="callout-action">
        <strong>Next best action</strong>
        <span>${htmlescape(scenario.recommendedAction)}</span>
      </div>
    </div>
  `;
}

function sectionCard(title, body, className = "") {
  return `<section class="info-card ${className}"><h3>${htmlescape(title)}</h3>${body}</section>`;
}

function renderPlaybook(scenario, result) {
  const rootCause = faultCatalog.find((fault) => fault.id === scenario.faultId)?.summary || "No active fault. Load a scenario or toggle a fault to begin.";
  return `
    ${renderScenarioSummary(scenario)}
    ${renderDeviceSummary(result)}
    <div class="card-grid two">
      ${sectionCard("Likely root cause", `<p>${htmlescape(rootCause)}</p>`)}
      ${sectionCard("Tools to use", scenario.tools.map((tool) => `<span class="tool-chip">${htmlescape(tool)}</span>`).join(""))}
    </div>
    ${sectionCard("Observable symptoms", list(scenario.symptoms))}
    ${sectionCard("First checks", list(scenario.firstChecks, true), "priority-card")}
    ${sectionCard("Safe action", `<p>${htmlescape(scenario.recommendedAction)}</p>`)}
    ${sectionCard("What not to do", list(scenario.dont || []))}
    ${sectionCard("When to escalate", `<p>${htmlescape(scenario.escalation)}</p>`)}
    ${sectionCard("Shift handover note", `<p>Record symptoms, affected devices, checks completed, exact GUDE/UniFi ports touched, and current owner.</p>`)}
  `;
}

function renderDecisionTree(scenario, result) {
  return `
    ${renderDeviceSummary(result)}
    <div class="decision-flow">
      ${decisionTree
        .map(
          (step, index) => `
            <div class="decision-step">
              <span>${index + 1}</span>
              <div>
                <strong>${htmlescape(step.label)}</strong>
                <p>${htmlescape(step.detail)}</p>
              </div>
            </div>
          `,
        )
        .join("")}
    </div>
    ${sectionCard("Scenario questions", list(scenario.questions, true))}
    ${sectionCard("Possible outcomes", decisionOutcomes.map((outcome) => `<span class="outcome-chip">${htmlescape(outcome)}</span>`).join(""))}
  `;
}

function quizScore() {
  return quizQuestions.reduce(
    (score, question, index) => {
      if (!Number.isInteger(state.quizAnswers[index])) return score;
      score.answered += 1;
      if (question.choices[state.quizAnswers[index]]?.correct) score.correct += 1;
      return score;
    },
    { correct: 0, answered: 0 },
  );
}

function renderQuiz() {
  const question = quizQuestions[state.quizIndex];
  const selected = state.quizAnswers[state.quizIndex];
  const selectedChoice = Number.isInteger(selected) ? question.choices[selected] : null;
  const correctChoice = question.choices.find((choice) => choice.correct);
  const score = quizScore();
  return `
    <div class="quiz-head">
      <div>
        <span class="eyebrow">Training quiz</span>
        <h3>Question ${state.quizIndex + 1} of ${quizQuestions.length}</h3>
      </div>
      <span class="score-pill">${score.correct}/${score.answered || 0} correct</span>
    </div>
    <div class="info-card priority-card">
      <h3>${htmlescape(question.prompt)}</h3>
      ${question.choices
        .map((choice, index) => {
          const picked = selected === index;
          const className = picked ? (choice.correct ? "correct" : "wrong") : "";
          return `<button class="choice ${className}" data-choice="${index}"><strong>${String.fromCharCode(65 + index)}.</strong> ${htmlescape(choice.text)}</button>`;
        })
        .join("")}
      ${
        selectedChoice
          ? `<div class="feedback ${selectedChoice.correct ? "good" : "bad"}"><strong>${selectedChoice.correct ? "Correct" : "Incorrect"}.</strong> ${htmlescape(selectedChoice.why)}<br><strong>Best answer:</strong> ${htmlescape(correctChoice.text)}</div>`
          : ""
      }
      <div class="button-row quiz-nav">
        <button class="btn small" data-quiz-prev>Previous</button>
        <button class="btn small primary" data-quiz-next>Next</button>
      </div>
    </div>
  `;
}

function renderInspector(result) {
  const scenario = selectedScenario();
  const tabContent = {
    playbook: renderPlaybook(scenario, result),
    decision: renderDecisionTree(scenario, result),
    quiz: renderQuiz(),
  }[state.tab];

  return `
    <aside class="panel inspector">
      <div class="panel-header tight">
        <h2 class="panel-title">Troubleshooting Workspace</h2>
        <p class="panel-subtitle">${htmlescape(scenario.title)}</p>
      </div>
      <div class="tabs">
        <button class="tab ${state.tab === "playbook" ? "active" : ""}" data-tab="playbook">Playbook</button>
        <button class="tab ${state.tab === "decision" ? "active" : ""}" data-tab="decision">Decision</button>
        <button class="tab ${state.tab === "quiz" ? "active" : ""}" data-tab="quiz">Quiz</button>
      </div>
      <div class="content-pad">${tabContent}</div>
    </aside>
  `;
}

function renderHeader(result) {
  const active = activeFaults();
  return `
    <header class="topbar">
      <div class="brand">
        <span class="header-logo" title="Inrange">
          <img src="/assets/inrange-icon-pink-filled.png" alt="Inrange" />
        </span>
        <div>
          <h1>Inrange Troubleshooting Simulator</h1>
          <p>Power &bull; Network &bull; Fusion &bull; Sensor Dependency Training</p>
        </div>
      </div>
      <div class="topbar-actions">
        <button class="btn theme-toggle" data-action="theme">${state.theme === "dark" ? "Light mode" : "Dark mode"}</button>
        <div class="header-status">
          <span class="badge brand-badge">${active.length || "No"} active fault${active.length === 1 ? "" : "s"}</span>
          <span class="badge">${result.summary.healthy} healthy</span>
        </div>
        <button class="btn primary" data-action="apply-selected">Load scenario</button>
        <button class="btn" data-action="reset">Clear faults</button>
      </div>
    </header>
  `;
}

function render() {
  const result = simulate([...state.activeFaultIds]);
  document.body.dataset.theme = state.theme;
  app.innerHTML = `
    <div class="app-shell theme-${state.theme}">
      ${renderHeader(result)}
      <main class="layout">
        ${renderScenarioList()}
        ${renderTopology(result)}
        ${renderInspector(result)}
      </main>
    </div>
  `;
  bindEvents();
}

function bindEvents() {
  document.querySelectorAll("[data-scenario]").forEach((button) => {
    button.addEventListener("click", () => applyScenario(button.dataset.scenario));
  });
  document.querySelectorAll("[data-fault]").forEach((button) => {
    button.addEventListener("click", () => toggleFault(button.dataset.fault));
  });
  document.querySelectorAll("[data-device]").forEach((node) => {
    node.addEventListener("click", () => setSelectedDevice(node.dataset.device));
  });
  document.querySelectorAll("[data-tab]").forEach((button) => {
    button.addEventListener("click", () => setTab(button.dataset.tab));
  });
  document.querySelectorAll("[data-choice]").forEach((button) => {
    button.addEventListener("click", () => answerQuiz(Number(button.dataset.choice)));
  });
  document.querySelector("[data-quiz-prev]")?.addEventListener("click", () => moveQuiz(-1));
  document.querySelector("[data-quiz-next]")?.addEventListener("click", () => moveQuiz(1));
  document.querySelectorAll("[data-action='reset']").forEach((button) => button.addEventListener("click", resetFaults));
  document.querySelectorAll("[data-action='random']").forEach((button) => button.addEventListener("click", randomFault));
  document.querySelectorAll("[data-action='apply-selected']").forEach((button) => button.addEventListener("click", () => applyScenario(state.selectedScenarioId)));
  document.querySelectorAll("[data-action='theme']").forEach((button) => button.addEventListener("click", toggleTheme));
  document.querySelector("[data-fault-filter]")?.addEventListener("input", (event) => setFaultFilter(event.target.value));
  document.querySelector("[data-scenario-select]")?.addEventListener("change", (event) => applyScenario(event.target.value));
  document.querySelectorAll("[data-layer]").forEach((button) => {
    button.addEventListener("click", () => toggleLayer(button.dataset.layer));
  });
}

render();

console.info("Architecture notes", architectureNotes);
console.info("Device model", devices);
