// 英文字典：以 zh-TW 的 key 集合定型
import type { GuideCard, messages as zhMessages } from './zh-TW'

export const messages: Record<keyof typeof zhMessages, string> = {
  // ── AppHeader ──
  'header.settings': 'Settings',

  // ── ReplayBar ──
  'replay.load': 'Load Recording',
  'replay.toStart': 'Jump to start',
  'replay.toEnd': 'Jump to end',
  'replay.loadOther': 'Load another file',

  // ── PerfOverlay ──
  'perf.close': 'F8 to close',

  // ── TrackMap ──
  'map.title': 'FORZA HORIZON 6 GPS',
  'map.autoCenter': 'Auto Center',
  'map.manual': 'Manual',
  'map.recenter': 'Center',

  // ── Panels ──
  'engine.peakHint': '(peak = top)',
  'balance.scaleHint': '± {scale}° = top/bottom',

  // ── SettingsPanel: language ──
  'settings.sectionLang': 'Language',
  'settings.langLabel': 'UI Language',

  // ── SettingsPanel: top panel ──
  'settings.sectionTop': 'Top Panel',
  'settings.gaugeToggle': 'RPM / Speed Gauge',
  'settings.gaugeStyle': 'Gauge Style',
  'gaugeStyle.linear.label': 'Linear Bar',
  'gaugeStyle.linear.desc': 'Horizontal RPM bar + large speed readout',
  'gaugeStyle.analog.label': 'Analog Needle',
  'gaugeStyle.analog.desc': 'SVG circular dial + rotating needle',
  'gaugeStyle.minimal.label': 'Minimal',
  'gaugeStyle.minimal.desc': 'Huge speed digits + thin bottom bar',
  'gaugeStyle.f1lights.label': 'LED Bars',
  'gaugeStyle.f1lights.desc': '15 lights green to red, flashing at redline',

  // ── SettingsPanel: performance ──
  'settings.sectionPerf': 'Performance',
  'settings.hwAccel': 'GPU Hardware Acceleration',
  'settings.hwAccelOn': 'UI rendered by GPU (saves CPU, competes with the game for GPU)',
  'settings.hwAccelOff': 'Software rendering (leaves the GPU alone, uses CPU instead)',
  'settings.hwAccelHint': 'If the game drops frames, try both: GPU maxed out by the game → turn this OFF for software rendering; GPU has headroom but CPU is tight → turn it ON. Requires an <strong>app restart</strong> to take effect.',

  // ── SettingsPanel: bottom panel layout ──
  'settings.sectionLayout': 'Bottom Panel Layout',
  'settings.gaugeOn': '▬  RPM / Speed gauge (on)',
  'settings.gaugeOff': '⊘  Gauge off — 4 panel slots available',
  'settings.slot': 'Slot {n}',
  'settings.empty': '— Empty —',
  'settings.notSelected': 'Not selected',
  'panel.inputs': 'Inputs',
  'panel.engine': 'Engine',
  'panel.lap': 'Lap Times',
  'panel.tire': 'Tires',
  'panel.map': 'Map',
  'panel.gforce': 'G-Force',
  'panel.dynamics': 'Dynamics',
  'panel.balance': 'Balance',
  'panel.minigauge': 'Mini Gauge',
  'panel.trace': 'Data Trace',

  // ── SettingsPanel: recording ──
  'settings.sectionRec': 'Recording',
  'settings.recDirDesc': 'Default folder for the save dialog',
  'settings.loading': 'Loading…',
  'settings.default': 'Default',
  'settings.browse': 'Browse…',
  'settings.resetDir': 'Reset to default path',

  // ── SettingsPanel: UDP ──
  'settings.sectionUdp': 'UDP Connection',
  'settings.udpDesc': 'Match the IP and port of "Data Out" in Forza\'s settings',
  'settings.listenIp': 'Listen IP',
  'settings.port': 'Port',
  'settings.applyUdp': 'Apply UDP Settings',
  'settings.udpHint': 'Applying restarts the UDP listener; Forza must output to the same port',

  // ── SettingsPanel: guide link ──
  'settings.guideTitle': 'Panel Guide',
  'settings.guideSub': 'How to read every panel\'s values',

  // ── PanelGuide ──
  'guide.back': '← Back to Settings',
  'guide.title': 'HUD Panel Guide',
}

export const guideCards: GuideCard[] = [
  {
    icon: '◎', name: 'GAUGE', tag: 'Main / Mini Gauge',
    desc: 'How to read both the top main gauge (Linear / Analog / Minimal / LED styles) and the bottom "Mini Gauge" panel (switchable ARC / BAR).',
    rows: [
      ['Arc / bar fill', 'Current RPM as a share of max RPM'],
      ['Needle / fill color', '<span class="c-green">Green</span> = normal · <span class="c-amber">Amber</span> = 75%+ · <span class="c-red">Red</span> = 90%+ near redline'],
      ['Center digit', 'Gear (R = reverse, N = neutral, 1–9 = forward)'],
      ['Speed digits', 'Current speed (km/h)'],
      ['P icon', 'Lit = handbrake engaged'],
    ],
  },
  {
    icon: '⌖', name: 'INPUTS', tag: 'Input Monitor',
    desc: 'Real-time controller inputs, updated at 30 Hz.',
    rows: [
      ['<span class="c-green">THR</span>', 'Throttle 0–100%'],
      ['<span class="c-red">BRK</span>', 'Brake 0–100%'],
      ['<span class="c-amber">CLT</span>', 'Clutch 0–100%'],
      ['<span class="c-amber">STR</span>', 'Steering; bar is centered, positive = right, negative = left'],
      ['Chart', '<span class="c-green">Green</span> = throttle · <span class="c-red">Red</span> = brake · <span class="c-amber">Amber</span> = clutch; rolling 4-second history, collapsible via ▲/▼'],
    ],
  },
  {
    icon: '◉', name: 'TIRE', tag: 'Tire Status',
    desc: 'Four cells map to FL (front-left), FR (front-right), RL (rear-left), RR (rear-right).',
    rows: [
      ['Temp (°C)', '<span class="c-blue">Blue</span> &lt;50° cold · <span class="c-green">Green</span> 50–90° optimal · <span class="c-amber">Amber</span> 90–120° hot · <span class="c-red">Red</span> &gt;120° danger'],
      ['SLIP bar', 'Slip ratio; center = 0. <span class="c-amber">Amber→right</span> = wheelspin; <span class="c-blue">Blue→left</span> = lock-up under braking'],
      ['Right bars', 'Suspension travel (0% = extended, 100% = compressed); reflects corner load'],
      ['Top-right %', 'Suspension compression value'],
    ],
  },
  {
    icon: '⚡', name: 'ENGINE', tag: 'Engine Output',
    desc: 'Power output, boost and fuel, with a rolling history chart.',
    rows: [
      ['POWER / HP', 'Current power; ▲ = session peak'],
      ['TORQUE / Nm', 'Current torque; ▲ = session peak'],
      ['Chart', '<span class="c-green">Green line</span> = power · <span class="c-purple">Purple line</span> = torque (rolling 4 s, each scaled to its own peak); collapsible via ▲/▼'],
      ['BOOST', 'Turbo boost (bar), capped at 3.0 bar'],
      ['FUEL', 'Remaining fuel percentage'],
    ],
  },
  {
    icon: '⏱', name: 'LAP TIMES', tag: 'Lap Info',
    desc: 'Data appears only in official races; free roam shows <span class="mono dim">--:--.---</span>.',
    rows: [
      ['<span class="c-green">CURRENT</span>', 'Elapsed time this lap'],
      ['<span class="c-purple">BEST LAP</span>', 'Session best lap'],
      ['LAST LAP', 'Previous lap time'],
      ['LAP', 'Current lap number'],
      ['POS', 'Current race position'],
      ['TIME', 'Total race time elapsed'],
    ],
  },
  {
    icon: '⊖', name: 'HANDLING BALANCE', tag: 'Handling Balance', wide: true,
    desc: 'Computed as <span class="mono">front-axle mean slip angle − rear-axle mean slip angle</span>. Semicircular dial; the needle shows the current balance.',
    rows: [
      ['<span class="c-amber">← OVER (left)</span>', '<strong>Oversteer</strong>: rear slip &gt; front, the tail wants to step out'],
      ['<span class="c-green">NEUTRAL (center)</span>', 'Front and rear evenly loaded — the ideal state'],
      ['<span class="c-blue">UNDER → (right)</span>', '<strong>Understeer</strong>: front slip &gt; rear, the nose pushes wide'],
      ['Big ±° digits', 'Front/rear slip-angle difference; larger = more imbalance'],
      ['FRONT / REAR °', 'Actual mean slip angle per axle and session peak (PK)'],
      ['Bottom chart', 'Rolling 4 s balance history; midline = NEUTRAL, up = UNDER, down = OVER'],
    ],
  },
  {
    icon: '✕', name: 'G-FORCE', tag: 'G-Force',
    desc: 'Circular plot of the current force vector; the trail shows the cornering G curve.',
    rows: [
      ['Dot position', 'Up = acceleration, down = braking, left/right = lateral force'],
      ['Rings', 'Inner = 1 G, outer = 2 G'],
      ['LATERAL', 'Lateral G (left / right)'],
      ['LONGITUDINAL', 'Longitudinal G (accel / brake)'],
      ['COMBINED', 'Combined force magnitude — total felt G'],
      ['Color', 'Gray ≤0.3 G · <span class="c-green">Green</span> 0.3–0.7 G · <span class="c-amber">Amber</span> 0.7–1 G · <span class="c-red">Red</span> &gt;1 G'],
    ],
  },
  {
    icon: '✈', name: 'DYNAMICS', tag: 'Body Dynamics',
    desc: 'Aircraft attitude indicator (ADI) concept, showing body attitude and suspension state.',
    rows: [
      ['Center dial', '<span class="c-blue">Blue</span> = pitching forward, <span class="c-amber">brown</span> = pitching back; tilted horizon = body roll'],
      ['Gold reference line', "Represents the driver's view; the horizon moves relative to it to show attitude"],
      ['R ±° (Roll)', 'Body roll angle; turns amber beyond ±20°'],
      ['P ±° (Pitch)', 'Body pitch angle; turns amber beyond ±10°'],
      ['Side bars', 'FL / FR / RL / RR suspension compression; higher = more load'],
    ],
  },
  {
    icon: '≈', name: 'DATA TRACE', tag: 'Data Trace',
    desc: 'Speed, throttle, brake and power overlaid on one chart for corner analysis; click a value tile above to toggle its line.',
    rows: [
      ['<span class="c-blue">SPD</span>', 'Speed km/h; legend shows session top speed'],
      ['<span class="c-green">THR</span>', 'Throttle 0–100%'],
      ['<span class="c-red">BRK</span>', 'Brake 0–100%'],
      ['<span class="c-amber">HP</span>', 'Power hp; legend shows session peak'],
      ['Chart', 'Rolling 4 s history; each line scaled to its own range'],
    ],
  },
  {
    icon: '⚑', name: 'MAP', tag: 'GPS Map',
    desc: 'Shows live vehicle position and heading on the Forza Horizon 6 world map.',
    rows: [
      ['<span class="c-green">▲ Arrow</span>', 'Vehicle position, rotated by heading (Yaw)'],
      ['Auto Center', 'Map follows the car; dragging switches to manual'],
      ['⌖ Center', 'Snap the view back to the car and re-enable auto center'],
      ['Mouse wheel', 'Zoom the map (levels 9–14)'],
    ],
  },
]
