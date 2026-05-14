import { writeFileSync } from "node:fs";

const output = "Inrange-Simulator-Report.pdf";
const pageWidth = 595;
const pageHeight = 842;
const margin = 48;
const contentWidth = pageWidth - margin * 2;

const sections = [
  {
    title: "Inrange Support Troubleshooting Simulator Report",
    body: [
      "Tool logic, data model, dependency engine, UI workflow, and training purpose.",
      "Audience: Support technicians and trainers.",
      "Purpose: Infrastructure troubleshooting simulation.",
    ],
  },
  {
    title: "Purpose",
    body: [
      "The simulator is an internal training tool for support technicians. It helps staff understand how power, network, fibre/SFP, PC/Fusion, controller services, and sensor dependencies interact in a typical Inrange range/server setup.",
      "Key lesson: a sensor problem is not always a sensor power problem. It may come from sensor power, the sensor switch, fibre/SFP, the general network, PC 1 / Fusion, controller services, or WAN/cloud connectivity.",
    ],
  },
  {
    title: "Main Files",
    bullets: [
      "src/data.js - topology data, devices, links, faults, scenarios, playbooks, quiz questions, and configuration.",
      "src/engine.js - dependency logic that calculates device states.",
      "src/app.js - simulator UI, topology, layer controls, playbooks, decision tree, and quiz.",
      "styles.css - visual design, layout, device cards, status colours, lines, groups, and panels.",
      "server.mjs - local static server.",
    ],
  },
  {
    title: "High-Level Architecture",
    body: [
      "The tool is data-driven. It stores the infrastructure model as structured data, then the simulation engine calculates the result.",
    ],
    bullets: [
      "Data model: defines devices, links, faults, scenarios, playbooks, and quiz questions.",
      "Simulation engine: calculates power, network, controller/service, WAN, and impact states.",
      "User interface: displays topology, controls, selected device reasoning, playbooks, decision tree, and quiz.",
      "Training workflow: guides support to scope, confirm dependencies, act narrowly, and escalate with evidence.",
    ],
  },
  {
    title: "Topology Model",
    body: ["The topology is built from devices and dependency links. Main groups are:"],
    bullets: [
      "Power Chain: Mains, UPS, GUDE PDU, Showtec PDU.",
      "Network Core: UDM Pro / Router, General Switch.",
      "Workstations / Controllers: PC 1 / Fusion, PC 2 / Support.",
      "Sensor Network: Sensor Switch.",
      "Sensor Power: Sensor PSU A, B, C, D.",
      "Sensor Devices: Sensor A, B, C, D.",
      "Range Edge: Range Switch A, Range Switch B.",
    ],
  },
  {
    title: "Example Sensor Model",
    code: [
      "{",
      '  id: "sensorA",',
      '  label: "Sensor A",',
      '  type: "Fusion sensor group",',
      '  powerSource: "sensorPsuA",',
      '  networkSource: "sensorSwitch",',
      '  controllerSource: "fusionPc"',
      "}",
    ],
    body: [
      "This means Sensor A depends on Sensor PSU A for power, Sensor Switch for network, and PC 1 / Fusion for controller/service.",
    ],
  },
  {
    title: "Range Configuration",
    code: [
      "export const RANGE_CONFIG = {",
      "  pcs: 2,",
      "  sensors: 4,",
      "  rangeSwitches: 2,",
      "  sensorControllerMap: {",
      '    sensorA: "fusionPc",',
      '    sensorB: "fusionPc",',
      '    sensorC: "fusionPc",',
      '    sensorD: "pc2",',
      "  },",
      "};",
    ],
    body: [
      "This makes the model adjustable for different sites. In the current default model, Sensor A/B/C depend on PC 1 / Fusion, while Sensor D depends on PC 2 / Support.",
    ],
  },
  {
    title: "Dependency Types",
    bullets: [
      "Power: brown/orange dashed lines. Shows which device powers another device.",
      "Network: blue solid lines. Shows LAN reachability.",
      "Fibre/SFP: purple thicker lines. Shows uplink paths.",
      "Controller/Service: teal dotted lines. Shows sensor dependency on PC/Fusion services.",
    ],
  },
  {
    title: "Device States",
    bullets: [
      "Green: healthy.",
      "Red: no power, offline, or direct fault.",
      "Grey: powered but unreachable.",
      "Orange: degraded, service issue, or controller warning.",
      "Device cards show compact badges such as Power OK, No power, Net OK, No link, Ctrl: PC 1, Ctrl down, Svc OK, Svc down, Direct fault, and Affected upstream.",
    ],
  },
  {
    title: "Simulation Logic",
    body: ["The engine in src/engine.js calculates device state from:"],
    bullets: [
      "direct faults",
      "power dependency",
      "network dependency",
      "controller/service dependency",
      "degraded upstream state",
      "WAN-only failure",
      "fibre/SFP cut",
      "direct vs indirect impact",
    ],
  },
  {
    title: "Power Logic",
    body: [
      "If a power source fails, downstream powered devices lose power. For example, UPS offline affects GUDE and Showtec. GUDE offline affects PCs, core devices, and GUDE-fed sensor PSUs. Sensor PSU A failure only affects Sensor A.",
    ],
  },
  {
    title: "Network Logic",
    body: [
      "If a network source fails, downstream devices may remain powered but become unreachable. For example, Sensor Switch offline may leave sensors powered but unreachable.",
    ],
  },
  {
    title: "Controller / Service Logic",
    body: [
      "Sensors may depend on PC 1 / Fusion or PC 2. If PC 1 is offline, Sensor A/B/C can show controller down even if sensor power and network are healthy. If Fusion service fails while PC 1 is reachable, the PC shows service down and mapped sensors show controller unavailable.",
    ],
  },
  {
    title: "Fault Injection",
    body: [
      "The trainer can inject faults such as UPS offline, GUDE offline, Showtec offline, Sensor Switch no lights, fibre disconnected, PC 1 offline, Fusion service failure, Sensor PSU failure, individual sensor offline, network loop, and internet down but LAN powered.",
      "Each fault changes the dependency graph and the UI recalculates downstream impact automatically.",
    ],
  },
  {
    title: "Scenario Mode",
    body: [
      "Scenarios are guided troubleshooting exercises. Selecting a scenario loads the matching fault, updates the topology, updates the playbook, and aligns the quiz context.",
    ],
    bullets: [
      "PC 1 / Fusion offline causing sensor impact.",
      "PC 1 / Fusion service issue while PC is online.",
      "Sensor A no power but other sensors healthy.",
      "Sensors powered but unreachable due to switch/uplink.",
      "Sensors reachable but Fusion/controller unavailable.",
      "No lights on sensor switch.",
      "Range switches offline after fibre/SFP loss.",
      "Internet down but local devices powered.",
      "Network loop or unstable switch.",
    ],
  },
  {
    title: "Layer Controls",
    body: [
      "The topology includes layer buttons for Power, Network, Fibre/SFP, Controller, and Impact only. Controller lines are hidden by default to reduce clutter. Controller information remains visible on sensor badges.",
      "Impact only mode highlights affected devices and relevant paths while muting healthy unrelated items.",
    ],
  },
  {
    title: "Selected Device Focus",
    body: [
      "When a device is selected, the right panel explains why it is affected across power, network, and controller/service dimensions.",
      "Example: Sensor C may be affected because power is lost through PSU C, network has no link through Sensor Switch, or controller dependency PC 1 / Fusion is unavailable.",
    ],
  },
  {
    title: "Playbooks and Decision Tree",
    body: [
      "The right panel provides a support-friendly workspace with selected scenario, selected device, root cause, symptoms, first checks, tools, safe action, what not to do, escalation, shift handover notes, decision tree, and quiz.",
      "The decision tree teaches technicians to scope the issue, confirm power, confirm network, check controller/service health, compare peers, determine LAN vs WAN, and take the smallest safe action.",
    ],
  },
  {
    title: "Training Quiz",
    body: [
      "The quiz tests troubleshooting reasoning rather than memorisation. It covers PC/Fusion controller impact, Fusion service failure, single sensor PSU failures, powered-but-unreachable sensors, sensor switch issues, fibre/SFP failures, and WAN-only incidents.",
    ],
  },
  {
    title: "Current Assumptions",
    bullets: [
      "UPS feeds GUDE and Showtec.",
      "GUDE powers PC 1, PC 2, router/general switch, and some sensor PSUs.",
      "Showtec powers the sensor switch, range switches, and some sensor PSUs.",
      "General Switch is the core LAN switch.",
      "Sensor Switch provides sensor network connectivity.",
      "PC 1 / Fusion controls Sensor A, B, and C.",
      "PC 2 controls Sensor D.",
      "WAN failure should not mark local LAN devices as failed.",
    ],
  },
  {
    title: "How to Extend the Tool",
    body: [
      "To add more sensors, add sensor devices, add sensor PSUs if needed, add power/network/controller edges, update RANGE_CONFIG, and add faults or scenarios as needed.",
      "To model another site, adjust RANGE_CONFIG, devices, edges, and any site-specific scenarios/playbooks.",
    ],
  },
  {
    title: "Summary",
    body: [
      "The simulator is a dependency-aware training tool. It separates power state, network reachability, fibre/SFP uplink state, controller/service availability, and WAN state. This helps support technicians troubleshoot logically instead of guessing.",
      "A sensor being unavailable does not automatically mean the sensor or PSU failed. The issue may be caused by power, network, fibre/SFP, PC 1 / Fusion, controller services, or upstream LAN/WAN dependencies.",
    ],
  },
];

const pages = [];
let current = [];
let y = pageHeight - margin;

function newPage() {
  if (current.length) pages.push(current);
  current = [];
  y = pageHeight - margin;
}

function escapePdf(text) {
  return String(text).replace(/[\\()]/g, "\\$&").replace(/[^\x09\x0A\x0D\x20-\x7E]/g, "");
}

function textWidth(text, size) {
  return text.length * size * 0.48;
}

function wrap(text, size, maxWidth = contentWidth) {
  const words = String(text).split(/\s+/);
  const lines = [];
  let line = "";
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (textWidth(next, size) <= maxWidth || !line) {
      line = next;
    } else {
      lines.push(line);
      line = word;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function ensure(space) {
  if (y - space < margin) newPage();
}

function addText(text, { size = 10, font = "F1", leading = size * 1.35, indent = 0, color = "0 0 0" } = {}) {
  const lines = Array.isArray(text) ? text : wrap(text, size, contentWidth - indent);
  ensure(lines.length * leading + 4);
  for (const line of lines) {
    current.push(`BT /${font} ${size} Tf ${color} rg ${margin + indent} ${y} Td (${escapePdf(line)}) Tj ET`);
    y -= leading;
  }
}

function addHeading(text, level = 1) {
  const size = level === 1 ? 21 : 15;
  const font = "F2";
  ensure(size * 2.2);
  y -= level === 1 ? 4 : 10;
  addText(text, { size, font, leading: size * 1.25, color: level === 1 ? "0.06 0.16 0.28" : "0.08 0.24 0.42" });
  y -= 4;
}

function addParagraph(text) {
  addText(text, { size: 10.2, leading: 14 });
  y -= 3;
}

function addBullet(text) {
  const lines = wrap(text, 10.1, contentWidth - 18);
  ensure(lines.length * 13.5 + 2);
  current.push(`BT /F1 10.1 Tf 0 0 0 rg ${margin} ${y} Td (•) Tj ET`.replace("•", "-"));
  lines.forEach((line, index) => {
    current.push(`BT /F1 10.1 Tf 0 0 0 rg ${margin + 16} ${y - index * 13.5} Td (${escapePdf(line)}) Tj ET`);
  });
  y -= lines.length * 13.5 + 2;
}

function addCode(lines) {
  ensure(lines.length * 12 + 18);
  const boxHeight = lines.length * 12 + 12;
  current.push(`0.95 0.97 0.99 rg ${margin} ${y - boxHeight + 6} ${contentWidth} ${boxHeight} re f`);
  current.push(`0.82 0.87 0.92 RG ${margin} ${y - boxHeight + 6} ${contentWidth} ${boxHeight} re S`);
  y -= 10;
  lines.forEach((line) => {
    current.push(`BT /F3 9 Tf 0.08 0.12 0.16 rg ${margin + 10} ${y} Td (${escapePdf(line)}) Tj ET`);
    y -= 12;
  });
  y -= 8;
}

for (const [index, section] of sections.entries()) {
  addHeading(section.title, index === 0 ? 1 : 2);
  if (section.body) section.body.forEach(addParagraph);
  if (section.code) addCode(section.code);
  if (section.bullets) section.bullets.forEach(addBullet);
}
if (current.length) pages.push(current);

const objects = [];
function addObject(body) {
  objects.push(body);
  return objects.length;
}

const fontRegular = addObject("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");
const fontBold = addObject("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>");
const fontMono = addObject("<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>");

const pageRefs = [];
const contentRefs = [];
for (const page of pages) {
  const stream = page.join("\n");
  const contentRef = addObject(`<< /Length ${Buffer.byteLength(stream, "utf8")} >>\nstream\n${stream}\nendstream`);
  contentRefs.push(contentRef);
  pageRefs.push(null);
}

const pagesRef = objects.length + pages.length + 1;
for (let i = 0; i < pages.length; i += 1) {
  const pageRef = addObject(`<< /Type /Page /Parent ${pagesRef} 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] /Resources << /Font << /F1 ${fontRegular} 0 R /F2 ${fontBold} 0 R /F3 ${fontMono} 0 R >> >> /Contents ${contentRefs[i]} 0 R >>`);
  pageRefs[i] = pageRef;
}

const pagesObjRef = addObject(`<< /Type /Pages /Kids [${pageRefs.map((ref) => `${ref} 0 R`).join(" ")}] /Count ${pages.length} >>`);
const catalogRef = addObject(`<< /Type /Catalog /Pages ${pagesObjRef} 0 R >>`);

let pdf = "%PDF-1.4\n";
const offsets = [0];
for (let i = 0; i < objects.length; i += 1) {
  offsets.push(Buffer.byteLength(pdf, "utf8"));
  pdf += `${i + 1} 0 obj\n${objects[i]}\nendobj\n`;
}
const xrefOffset = Buffer.byteLength(pdf, "utf8");
pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
for (let i = 1; i < offsets.length; i += 1) {
  pdf += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
}
pdf += `trailer\n<< /Size ${objects.length + 1} /Root ${catalogRef} 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;

writeFileSync(output, pdf, "utf8");
console.log(output);
