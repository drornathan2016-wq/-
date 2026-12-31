if (!window.React || !window.ReactDOM) document.getElementById("root").textContent = "הספריות לא נטענו. פתח את הקובץ ב-Chrome עם חיבור לאינטרנט.";
const { useEffect, useRef, useState } = React;
const CESIUM = "https://cdn.jsdelivr.net/npm/cesium@1.120.0/Build/Cesium/";
const LEAFLET = "https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/";
const R = 6371e3, G = 9.81, MASS = 65e3, AREA = 122, THRUST = 24e4, GEAR_H = 4.2;
const RAD = Math.PI / 180;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const START = { lat: 25.78615, lon: -80.3135, hdg: 87 };
const PLACES = [
  { name: "ישראל (נתב״ג)", lat: 32.0055, lon: 34.8854 },
  { name: "וושינגטון (דאלס)", lat: 38.9445, lon: -77.4558 },
  { name: "מיאמי", lat: 25.7954, lon: -80.2901 }
];
const load = (src) => new Promise((ok, fail) => {
  if (document.querySelector(`script[src="${src}"]`)?.dataset.ok) return ok();
  const s = document.createElement("script");
  s.src = src;
  s.onload = () => {
    s.dataset.ok = "1";
    ok();
  };
  s.onerror = fail;
  document.head.appendChild(s);
});
function gltf(parts) {
  const data = [], views = [], acc = [], prims = [], mats = [];
  let offset = 0;
  for (const { color, tris } of parts) {
    const pos = [], nor = [];
    for (const { t, c } of tris) {
      const [a, b, d] = t;
      const u = b.map((v, i) => v - a[i]), w = d.map((v, i) => v - a[i]);
      let n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
      const len = Math.hypot(...n) || 1;
      const out = n.reduce((s, v, i) => s + v * (a[i] - c[i]), 0) < 0 ? -1 : 1;
      n = n.map((v) => v / len * out);
      for (const p of out < 0 ? [a, d, b] : [a, b, d]) {
        pos.push(...p);
        nor.push(...n);
      }
    }
    const attr = {};
    for (const [key, arr] of [["POSITION", pos], ["NORMAL", nor]]) {
      const f = new Float32Array(arr);
      data.push(f);
      views.push({ buffer: 0, byteOffset: offset, byteLength: f.byteLength });
      const xyz = [0, 1, 2].map((i) => arr.filter((_, j) => j % 3 === i));
      attr[key] = acc.length;
      acc.push({
        bufferView: views.length - 1,
        componentType: 5126,
        count: arr.length / 3,
        type: "VEC3",
        min: xyz.map((v) => v.reduce((m, x) => Math.min(m, x))),
        max: xyz.map((v) => v.reduce((m, x) => Math.max(m, x)))
      });
      offset += f.byteLength;
    }
    prims.push({ attributes: attr, material: mats.length });
    mats.push({ pbrMetallicRoughness: { baseColorFactor: [...color, 1], metallicFactor: 0.1, roughnessFactor: 0.6 } });
  }
  const bytes = new Uint8Array(offset);
  data.reduce((at, f) => (bytes.set(new Uint8Array(f.buffer), at), at + f.byteLength), 0);
  let bin = "";
  bytes.forEach((b) => bin += String.fromCharCode(b));
  const json = {
    asset: { version: "2.0" },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0 }],
    meshes: [{ primitives: prims }],
    materials: mats,
    accessors: acc,
    bufferViews: views,
    buffers: [{ byteLength: offset, uri: "data:application/octet-stream;base64," + btoa(bin) }]
  };
  return URL.createObjectURL(new Blob([JSON.stringify(json)], { type: "model/gltf+json" }));
}
function loft(rings) {
  const c = rings.flat().reduce((s, p) => s.map((v, i) => v + p[i]), [0, 0, 0]).map((v) => v / rings.flat().length);
  const out = [];
  for (let r = 0; r < rings.length - 1; r++) {
    const a = rings[r], b = rings[r + 1];
    a.forEach((p, i) => {
      const j = (i + 1) % a.length;
      out.push({ t: [p, a[j], b[j]], c }, { t: [p, b[j], b[i]], c });
    });
  }
  for (const e of [rings[0], rings[rings.length - 1]])
    for (let i = 1; i < e.length - 1; i++) out.push({ t: [e[0], e[i], e[i + 1]], c });
  return out;
}
const tube = (x, y, sections) => loft(sections.map(([z, r, dy = 0]) => Array.from({ length: 16 }, (_, i) => [x + r * Math.cos(i / 8 * Math.PI), y + dy + r * Math.sin(i / 8 * Math.PI), z])));
const slab = (pts, t) => loft([pts, pts.map((p) => p.map((v, i) => v + t[i]))]);
function jetModels() {
  const white = [], blue = [], dark = [], gear = [];
  white.push(...tube(0, 0, [[-19, 0.3, 1.2], [-11, 1.9, 0.2], [13, 2], [16, 1.6], [18, 0.6, -0.3]]));
  dark.push(...tube(0, 0.55, [[14.6, 1.5], [16.1, 1.2]]));
  blue.push(...slab([[0, 1.5, -10], [0, 9, -17], [0, 9, -19.5], [0, 1.5, -17]], [0.35, 0, 0]));
  for (const s of [-1, 1]) {
    white.push(...slab([[0, -0.8, 4], [s * 17, 0.3, -5], [s * 17, 0.3, -7], [0, -0.8, -3]], [0, 0.4, 0]));
    white.push(...slab([[0, 0.5, -13], [s * 6.5, 0.8, -18], [s * 6.5, 0.8, -19.5], [0, 0.5, -17.5]], [0, 0.25, 0]));
    blue.push(...slab([[s * 17, 0.4, -5], [s * 17, 2.8, -6.5], [s * 17, 2.8, -7.5], [s * 17, 0.4, -7]], [0.2, 0, 0]));
    blue.push(...tube(s * 5.8, -1.9, [[-1.5, 0.7], [1, 1.15], [3, 1.05]]));
    dark.push(...tube(s * 5.8, -1.9, [[3, 0.9], [3.05, 0.9]]));
    for (let z = -10; z < 12; z += 1.3) dark.push(...slab([[s * 1.97, 0.2, z], [s * 1.97, 0.75, z], [s * 1.97, 0.75, z + 0.45], [s * 1.97, 0.2, z + 0.45]], [s * 0.06, 0, 0]));
  }
  for (const [x, z] of [[0, 12], [-3, -1], [3, -1]]) {
    gear.push(...tube(x, -2.6, [[z - 0.15, 0.15], [z + 0.15, 0.15]]), ...slab([[x - 0.15, -1.5, z], [x + 0.15, -1.5, z], [x + 0.15, -3.6, z], [x - 0.15, -3.6, z]], [0, 0, 0.3]));
    gear.push(...slab([[x - 0.5, -4.2, z - 0.6], [x + 0.5, -4.2, z - 0.6], [x + 0.5, -4.2, z + 0.6], [x - 0.5, -4.2, z + 0.6]], [0, 1.2, 0]));
  }
  return [
    gltf([{ color: [0.92, 0.93, 0.95], tris: white }, { color: [0.03, 0.15, 0.35], tris: blue }, { color: [0.02, 0.02, 0.03], tris: dark }]),
    gltf([{ color: [0.03, 0.03, 0.03], tris: gear }])
  ];
}
const fresh = () => ({
  ...START,
  alt: 0,
  ground: 0,
  v: 0,
  gamma: 0,
  pitch: 0,
  roll: 0,
  head: START.hdg * RAD,
  throttle: 0,
  flaps: 1,
  gear: true,
  air: false,
  brake: false,
  auto: false,
  warp: 1,
  cockpit: false,
  crashed: false,
  dist: null,
  msg: "W מגביר מצערת. ב־150 קשר לחץ על חץ למטה כדי להמריא."
});
function FlightSimulator() {
  const view = useRef(null), mapEl = useRef(null);
  const sim = useRef(fresh()), dest = useRef(null), keys = useRef(/* @__PURE__ */ new Set()), mapApi = useRef(null);
  const [hud, setHud] = useState(fresh);
  const action = (code) => {
    const s = sim.current;
    if (code === "KeyR") {
      sim.current = { ...fresh(), alt: s.startAlt, ground: s.startAlt - GEAR_H, startAlt: s.startAlt };
      return;
    }
    if (code === "KeyF") s.flaps = (s.flaps + 1) % 4;
    if (code === "KeyG" && s.air) s.gear = !s.gear;
    if (code === "KeyC") s.cockpit = !s.cockpit;
    if (code === "KeyT") s.warp = s.auto ? { 1: 10, 10: 60, 60: 1 }[s.warp] : 1;
    if (code === "KeyL") {
      if (s.auto) release(s, "טייס אוטומטי כבוי.");
      else if (!s.air || !dest.current) s.msg = "המרא ובחר יעד במפה לפני טייס אוטומטי.";
      else Object.assign(s, { auto: true, gear: false, flaps: 0, msg: "טייס אוטומטי. T מאיץ את הזמן." });
    }
  };
  function release(s, msg) {
    const q = 0.5 * 1.225 * Math.exp(-s.alt / 8500) * Math.max(s.v, 70) ** 2 * AREA;
    Object.assign(s, { auto: false, warp: 1, roll: 0, throttle: 0.5, pitch: s.gamma + (MASS * G / q - 0.25) / 5, msg });
  }
  const choose = (p) => {
    dest.current = p;
    mapApi.current?.(p);
    sim.current.msg = 'היעד נקבע. עקוב אחרי "כיוון ליעד" או המרא ולחץ L.';
  };
  useEffect(() => {
    let viewer, map, raf, dead = false;
    const down = (e) => {
      if (e.code.startsWith("Arrow")) e.preventDefault();
      if (!e.repeat) action(e.code);
      keys.current.add(e.code);
    };
    const up = (e) => keys.current.delete(e.code);
    (async () => {
      window.CESIUM_BASE_URL = CESIUM;
      for (const href of [CESIUM + "Widgets/widgets.css", LEAFLET + "leaflet.css"]) {
        const l = document.createElement("link");
        l.rel = "stylesheet";
        l.href = href;
        document.head.appendChild(l);
      }
      await load(CESIUM + "Cesium.js");
      await load(LEAFLET + "leaflet.js");
      if (dead) return;
      const C = window.Cesium, L = window.L;
      viewer = new C.Viewer(view.current, {
        baseLayer: false,
        animation: false,
        timeline: false,
        baseLayerPicker: false,
        geocoder: false,
        homeButton: false,
        sceneModePicker: false,
        navigationHelpButton: false,
        fullscreenButton: false,
        infoBox: false,
        selectionIndicator: false
      });
      viewer.scene.screenSpaceCameraController.enableInputs = false;
      let imagery;
      try {
        imagery = await C.ArcGisMapServerImageryProvider.fromUrl("https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer");
      } catch {
        imagery = await C.TileMapServiceImageryProvider.fromUrl(CESIUM + "Assets/Textures/NaturalEarthII");
      }
      if (dead) return;
      viewer.imageryLayers.addImageryProvider(imagery);
      let height = 0;
      try {
        viewer.terrainProvider = await C.ArcGISTiledElevationTerrainProvider.fromUrl("https://elevation3d.arcgis.com/arcgis/rest/services/WorldElevation3D/Terrain3D/ImageServer");
        const [g] = await C.sampleTerrain(viewer.terrainProvider, 11, [C.Cartographic.fromDegrees(START.lon, START.lat)]);
        height = g.height ?? 0;
      } catch {
        sim.current.msg = "ההרים לא נטענו, הקרקע תהיה שטוחה. W מגביר מצערת.";
      }
      if (dead) return;
      Object.assign(sim.current, { ground: height, alt: height + GEAR_H, startAlt: height + GEAR_H });
      const [body, wheels] = jetModels().map((uri) => viewer.entities.add({ model: { uri } }));
      map = L.map(mapEl.current, { worldCopyJump: true }).setView([30, -30], 1);
      L.tileLayer("https://services.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}", { attribution: "Esri" }).addTo(map);
      const me = L.circleMarker([START.lat, START.lon], { radius: 6, color: "#d6336c" }).addTo(map);
      const marker = L.circleMarker([0, 0], { radius: 7, color: "#1c7ed6", opacity: 0, fillOpacity: 0 }).addTo(map);
      const route = L.polyline([], { color: "#1c7ed6" }).addTo(map);
      const geo = (s, d) => new C.EllipsoidGeodesic(C.Cartographic.fromDegrees(s.lon, s.lat), C.Cartographic.fromDegrees(d.lon, d.lat));
      mapApi.current = (d) => {
        marker.setLatLng([d.lat, d.lon]).setStyle({ opacity: 1, fillOpacity: 0.6 });
        const line = geo(sim.current, d);
        route.setLatLngs(Array.from({ length: 65 }, (_, i) => {
          const p = line.interpolateUsingFraction(i / 64);
          return [p.latitude / RAD, p.longitude / RAD];
        }));
      };
      map.on("click", (e) => {
        const p = e.latlng.wrap();
        choose({ name: "נקודה במפה", lat: p.lat, lon: p.lng });
      });
      window.addEventListener("keydown", down);
      window.addEventListener("keyup", up);
      const step = (dt) => {
        const s = sim.current, k = (c) => keys.current.has(c) ? 1 : 0, d = dest.current;
        if (s.crashed) return;
        let toDest = null;
        if (d) {
          const line = geo(s, d);
          s.dist = line.surfaceDistance / 1e3;
          toDest = line.startHeading;
          s.bearing = (toDest / RAD + 360) % 360;
        }
        if (s.auto) {
          const turn = Math.atan2(Math.sin(toDest - s.head), Math.cos(toDest - s.head));
          s.head += clamp(turn, -0.05 * dt, 0.05 * dt);
          s.roll = clamp(turn, -0.4, 0.4);
          const target = s.dist > 200 ? 11e3 : Math.max(1500, s.ground + 900);
          s.v += clamp((s.dist > 60 ? 245 : 120) - s.v, -2 * dt, 2 * dt);
          s.gamma = clamp((target - s.alt) / 8e3, -0.07, 0.1);
          s.pitch = s.gamma + 0.04;
          if (s.dist < 25) release(s, "הגעת לאזור היעד. הנמך, פתח גלגלים ומדפים ונחת.");
        } else {
          s.throttle = clamp(s.throttle + (k("KeyW") - k("KeyS")) * 0.4 * dt, 0, 1);
          const ail = k("ArrowRight") - k("ArrowLeft");
          s.pitch = clamp(s.pitch + (k("ArrowDown") - k("ArrowUp")) * 0.09 * dt, s.air ? -0.35 : 0, s.air ? 0.35 : 0.22);
          s.roll = s.air ? clamp(s.roll + (ail * 0.35 - (ail ? 0 : s.roll * 0.5)) * dt, -0.8, 0.8) : 0;
          const q = 0.5 * 1.225 * Math.exp(-s.alt / 8500) * s.v * s.v * AREA;
          const alpha = s.pitch - s.gamma, stall = alpha > 0.27;
          const cl = clamp((0.25 + 5 * alpha + s.flaps * 0.25) * (stall ? 0.55 : 1), -0.8, 2.4);
          const drag = q * (0.022 + 0.045 * cl * cl + s.flaps * 0.015 + (s.gear ? 0.02 : 0));
          const fric = s.air ? 0 : (k("KeyB") ? 0.35 : 0.02) * Math.max(0, MASS * G - q * cl);
          s.v = Math.max(0, s.v + ((s.throttle * THRUST - drag - fric) / MASS - G * Math.sin(s.gamma)) * dt);
          if (s.air) {
            const mv = MASS * Math.max(s.v, 30);
            s.gamma = clamp(s.gamma + (q * cl * Math.cos(s.roll) - MASS * G * Math.cos(s.gamma)) / mv * dt, -1, 0.6);
            s.head += q * cl * Math.sin(s.roll) / (mv * Math.cos(s.gamma)) * dt;
            if (stall) s.pitch -= 0.08 * dt;
          } else {
            s.gamma = 0;
            s.head += ail * 0.2 * clamp(s.v / 10, 0, 1) / (1 + s.v / 25) * dt;
            if (q * cl > MASS * G * 1.03) Object.assign(s, { air: true, gamma: 0.01, msg: "המראה! G סוגר גלגלים." });
          }
        }
        const h = s.v * Math.cos(s.gamma) * dt;
        s.lat = clamp(s.lat + h * Math.cos(s.head) / R / RAD, -85, 85);
        s.lon += h * Math.sin(s.head) / (R * Math.cos(s.lat * RAD)) / RAD;
        s.lon = (s.lon + 540) % 360 - 180;
        s.alt += s.v * Math.sin(s.gamma) * dt;
        s.ground = viewer.scene.globe.getHeight(C.Cartographic.fromDegrees(s.lon, s.lat)) ?? s.ground;
        if (!s.air) s.alt = s.ground + GEAR_H;
        else if (s.alt <= s.ground + GEAR_H) {
          const soft = s.gear && -s.v * Math.sin(s.gamma) < 5 && Math.abs(s.roll) < 0.15 && s.pitch > -0.03;
          Object.assign(s, {
            alt: s.ground + GEAR_H,
            air: false,
            auto: false,
            warp: 1,
            gamma: 0,
            pitch: Math.max(0, s.pitch),
            crashed: !soft,
            v: soft ? s.v : 0,
            msg: soft ? "נחתת. B לבלימה." : "התרסקות. לחץ R להתחלה מחדש."
          });
        }
      };
      let last = performance.now(), ui = 0;
      const loop = (now) => {
        const real = Math.min((now - last) / 1e3, 0.05);
        last = now;
        for (let left = real * sim.current.warp; left > 0; left -= 0.25) step(Math.min(left, 0.25));
        const s = sim.current;
        const pos = C.Cartesian3.fromDegrees(s.lon, s.lat, s.alt);
        const rot = C.Transforms.headingPitchRollQuaternion(pos, new C.HeadingPitchRoll(s.head - Math.PI / 2, s.pitch, s.roll));
        for (const e of [body, wheels]) {
          e.position = pos;
          e.orientation = rot;
          e.show = !s.cockpit;
        }
        wheels.show = s.gear && !s.cockpit;
        viewer.camera.lookAtTransform(C.Matrix4.IDENTITY);
        if (s.cockpit) viewer.camera.setView({ destination: C.Cartesian3.fromDegrees(s.lon, s.lat, s.alt + 2), orientation: { heading: s.head, pitch: s.pitch, roll: s.roll } });
        else viewer.camera.lookAt(pos, new C.HeadingPitchRange(s.head, -0.18, 95));
        if (now - ui > 200) {
          ui = now;
          me.setLatLng([s.lat, s.lon]);
          setHud({ ...s });
        }
        raf = requestAnimationFrame(loop);
      };
      raf = requestAnimationFrame(loop);
    })().catch(() => {
      sim.current.msg = "הטעינה נכשלה. בדוק את החיבור ורענן את הדף.";
      setHud({ ...sim.current });
    });
    return () => {
      dead = true;
      cancelAnimationFrame(raf);
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      map?.remove();
      viewer?.destroy();
    };
  }, []);
  const stats = [
    ["מהירות (קשר)", Math.round(hud.v * 1.944)],
    ["גובה מהקרקע (רגל)", Math.round(Math.max(0, hud.alt - hud.ground - GEAR_H) * 3.281)],
    ["כיוון", Math.round((hud.head / RAD % 360 + 360) % 360) + "°"],
    ["כיוון ליעד", hud.bearing == null ? "אין" : Math.round(hud.bearing) + "°"],
    ["מרחק (ק״מ)", hud.dist == null ? "אין" : Math.round(hud.dist)],
    ["מצערת", Math.round(hud.throttle * 100) + "%"],
    ["מדפים", hud.flaps],
    ["האצת זמן", "x" + hud.warp]
  ];
  const buttons = [
    ["KeyW", "מצערת +"],
    ["KeyS", "מצערת −"],
    ["ArrowLeft", "◀"],
    ["ArrowDown", "אף למעלה"],
    ["ArrowUp", "אף למטה"],
    ["ArrowRight", "▶"],
    ["KeyF", "מדפים"],
    ["KeyG", "גלגלים"],
    ["KeyB", "בלמים"],
    ["KeyL", "טייס אוטומטי"],
    ["KeyT", "האצה"],
    ["KeyC", "מצלמה"],
    ["KeyR", "איפוס"]
  ];
  return /* @__PURE__ */ React.createElement("main", { dir: "rtl", style: { position: "fixed", inset: 0, color: "#eef5fb", fontFamily: "system-ui, sans-serif", userSelect: "none" } }, /* @__PURE__ */ React.createElement("div", { ref: view, style: { position: "absolute", inset: 0 } }), /* @__PURE__ */ React.createElement("aside", { style: { ...panel, position: "absolute", top: 10, left: 10, width: "min(340px, 60vw)" } }, /* @__PURE__ */ React.createElement("div", { ref: mapEl, dir: "ltr", style: { height: "min(220px, 28vh)" } }), PLACES.map((p) => /* @__PURE__ */ React.createElement("button", { key: p.name, style: btn, onClick: (e) => {
    choose(p);
    e.currentTarget.blur();
  } }, p.name))), /* @__PURE__ */ React.createElement("div", { role: "status", style: { ...panel, position: "absolute", top: 10, right: 10, maxWidth: "35vw" } }, hud.msg), /* @__PURE__ */ React.createElement("footer", { style: { position: "absolute", bottom: 30, left: 8, right: 8, display: "grid", gap: 6 } }, /* @__PURE__ */ React.createElement("div", { dir: "ltr", style: { display: "flex", flexWrap: "wrap", gap: 4, justifyContent: "center" } }, buttons.map(([code, label]) => /* @__PURE__ */ React.createElement(
    "button",
    {
      key: code,
      style: btn,
      onPointerDown: () => {
        action(code);
        keys.current.add(code);
      },
      onPointerUp: () => keys.current.delete(code),
      onPointerLeave: () => keys.current.delete(code),
      onPointerCancel: () => keys.current.delete(code)
    },
    label
  ))), /* @__PURE__ */ React.createElement("div", { style: { ...panel, display: "flex", flexWrap: "wrap", justifyContent: "space-around", gap: 10 } }, stats.map(([l, v]) => /* @__PURE__ */ React.createElement("div", { key: l, style: { textAlign: "center" } }, /* @__PURE__ */ React.createElement("small", null, l), /* @__PURE__ */ React.createElement("div", { dir: "ltr", style: { fontSize: 20 } }, v))))));
}
const panel = { background: "rgba(12,28,44,.82)", color: "#eef5fb", borderRadius: 8, padding: 8 };
const btn = { ...panel, padding: "6px 10px", border: "1px solid #ffffff40", cursor: "pointer", touchAction: "none" };
ReactDOM.createRoot(document.getElementById("root")).render(/* @__PURE__ */ React.createElement(FlightSimulator, null));
