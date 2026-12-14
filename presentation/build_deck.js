const path = require("path");
const fs = require("fs");
const pptxgen = require("pptxgenjs");
const React = require("react");
const ReactDOMServer = require("react-dom/server");
const sharp = require("sharp");
const md = require("react-icons/md");
const { applyTheme } = require(process.env.PPTX_SKILL_DIR + "/scripts/apply_theme.js");

const OUT = path.join(__dirname, "WattWatcher.pptx");
const ASSETS = path.join(__dirname, "assets");

const THEME = {
  name: "Classroom at night",
  headFontFace: "Cambria",
  bodyFontFace: "Calibri",
  colors: {
    dk1: "1B2638", lt1: "FFFFFF", dk2: "2E4B3D", lt2: "EEF2EA",
    accent1: "FFD36E", accent2: "93A887", accent3: "8A6748", accent4: "9AA8B9",
    accent5: "FF5B4D", accent6: "CBD6BF", hlink: "2E4B3D", folHlink: "6E4B2E",
  },
};
const HEX = { navy: "1B2638", lamp: "FFD36E", board: "2E4B3D", muted: "5A6473", mutedOnDark: "C9D2DC", grid: "DDE3D8", gridDark: "33405A" };

const pres = new pptxgen();
pres.layout = "LAYOUT_16x9"; // 10 x 5.625 in
pres.title = "WattWatcher";
pres.theme = { headFontFace: THEME.headFontFace, bodyFontFace: THEME.bodyFontFace };
const C = pres.SchemeColor;

// Layouts
pres.defineSlideMaster({
  title: "TITLE_DARK",
  background: { color: C.text1 },
  objects: [
    { placeholder: { options: { name: "title", type: "title", x: 0.6, y: 0.75, w: 4.55, h: 2.55, fontSize: 34, bold: true, color: C.background1, valign: "bottom", align: "left", margin: 0 }, text: "" } },
    { placeholder: { options: { name: "body", type: "body", x: 0.6, y: 3.55, w: 4.4, h: 1.0, fontSize: 18, color: C.accent6, valign: "top", margin: 0 }, text: "" } },
  ],
});
for (const [name, bg, fg, num] of [["CONTENT_LIGHT", C.background1, C.text1, C.text1], ["CONTENT_DARK", C.text1, C.background1, C.accent4]]) {
  pres.defineSlideMaster({
    title: name,
    background: { color: bg },
    slideNumber: { x: 9.2, y: 5.2, w: 0.5, h: 0.25, fontSize: 10, color: num, align: "right" },
    objects: [
      { placeholder: { options: { name: "title", type: "title", x: 0.5, y: 0.35, w: 9.0, h: 0.75, fontSize: 36, bold: true, color: fg, valign: "middle", align: "left", margin: 0 }, text: "" } },
    ],
  });
}

async function icon(Component, color) {
  const svg = ReactDOMServer.renderToStaticMarkup(React.createElement(Component, { color: "#" + color, size: 256 }));
  const png = await sharp(Buffer.from(svg)).png().toBuffer();
  return "image/png;base64," + png.toString("base64");
}

function framedImage(slide, file, x, y, w, h, name) {
  slide.addImage({ path: path.join(ASSETS, file), x, y, w, h, objectName: name, altText: name });
  slide.addShape(pres.shapes.RECTANGLE, { x, y, w, h, fill: { type: "none" }, line: { color: C.accent1, width: 2.5 }, objectName: name + " frame" });
}

(async () => {
  const ROOM_RATIO = 687.5 / 1100;

  // 1. Title
  pres.addSection({ title: "Introduction" });
  let s = pres.addSlide({ masterName: "TITLE_DARK", sectionTitle: "Introduction" });
  s.addText("WattWatcher: Empty classroom, fans still spinning", { placeholder: "title" });
  s.addText("Visual wake words switch lights and fans off when no one is present.", { placeholder: "body" });
  s.addText([
    { text: "R Daraneesh", options: { bold: true, breakLine: true } },
    { text: "2548540" },
  ], { x: 0.6, y: 4.6, w: 4.4, h: 0.6, fontSize: 14, color: C.background1, valign: "top", margin: 0, isTextBox: true, objectName: "Presenter" });
  framedImage(s, "room_on.png", 5.4, 1.35, 4.1, 4.1 * ROOM_RATIO, "Simulated classroom with lights on");
  s.addNotes("WattWatcher turns classroom lights and fans off automatically when nobody is in the room. A small camera board, the ESP32, looks at the room and runs a neural network on the chip itself to decide whether a person is there. The picture is our simulation of a classroom, driven live by the real ESP32.");

  // 2. Problem and idea
  pres.addSection({ title: "Idea" });
  s = pres.addSlide({ masterName: "CONTENT_LIGHT", sectionTitle: "Idea" });
  s.addText("Empty rooms still use power", { placeholder: "title" });
  const rows = [
    [md.MdLightbulbOutline, "Lights and fans stay on", "They are easy to leave running after the last lesson ends."],
    [md.MdPhotoCamera, "A camera that recognises people", "An ESP32-CAM checks the room with a small neural network. No cloud or Wi-Fi needed."],
    [md.MdPowerSettingsNew, "Everything switches off by itself", "A relay turns the lights and fans off 5 seconds after the last person leaves."],
  ];
  for (let i = 0; i < rows.length; i++) {
    const [Icon, head, body] = rows[i];
    const y = 1.45 + i * 1.25;
    s.addShape(pres.shapes.OVAL, { x: 0.5, y, w: 0.7, h: 0.7, fill: { color: C.accent1 }, line: { type: "none" }, objectName: `Idea icon circle ${i + 1}` });
    s.addImage({ data: await icon(Icon, HEX.navy), x: 0.65, y: y + 0.15, w: 0.4, h: 0.4, objectName: `Idea icon ${i + 1}`, altText: head });
    s.addText(head, { x: 1.45, y: y - 0.05, w: 3.7, h: 0.4, fontSize: 18, bold: true, color: C.text1, margin: 0, isTextBox: true, objectName: `Idea heading ${i + 1}` });
    s.addText(body, { x: 1.45, y: y + 0.35, w: 3.7, h: 0.6, fontSize: 14, color: C.text1, margin: 0, valign: "top", isTextBox: true, objectName: `Idea text ${i + 1}` });
  }
  framedImage(s, "room_off.png", 5.6, 1.45, 3.9, 3.9 * ROOM_RATIO, "Simulated classroom with lights off");
  s.addText("Our simulated classroom once everyone has left", { x: 5.6, y: 1.45 + 3.9 * ROOM_RATIO + 0.12, w: 3.9, h: 0.3, fontSize: 12, color: C.text2, margin: 0, isTextBox: true, objectName: "Image caption" });
  s.addNotes("The problem is simple: lights and fans get left on in empty rooms. Our answer is a camera that can tell whether a person is present, and a relay that switches everything off 5 seconds after the room becomes empty. All of the recognition happens on the ESP32, so nothing is sent to the internet.");

  // 3. How it works
  pres.addSection({ title: "How it works" });
  s = pres.addSlide({ masterName: "CONTENT_LIGHT", sectionTitle: "How it works" });
  s.addText("How the ESP32 decides", { placeholder: "title" });
  const steps = [
    [md.MdPhotoCamera, "Capture", "The camera takes a 320 × 240 picture"],
    [md.MdPhotoSizeSelectSmall, "Shrink", "Resized to 96 × 96 and turned into 8-bit numbers"],
    [md.MdMemory, "Recognise", "The neural network scores how likely a person is"],
    [md.MdTimer, "Decide", "On at 0.6 or more, off 5 s after the last detection"],
    [md.MdPower, "Switch", "A relay on GPIO 13 drives the lights and fans"],
  ];
  const stepW = 1.6, gap = 0.25;
  for (let i = 0; i < steps.length; i++) {
    const [Icon, head, body] = steps[i];
    const x = 0.5 + i * (stepW + gap);
    s.addShape(pres.shapes.OVAL, { x: x + (stepW - 0.75) / 2, y: 1.3, w: 0.75, h: 0.75, fill: { color: C.accent1 }, line: { type: "none" }, objectName: `Step circle ${i + 1}` });
    s.addImage({ data: await icon(Icon, HEX.navy), x: x + (stepW - 0.42) / 2, y: 1.465, w: 0.42, h: 0.42, objectName: `Step icon ${i + 1}`, altText: head });
    if (i < steps.length - 1) {
      s.addShape(pres.shapes.LINE, { x: x + (stepW + 0.75) / 2 + 0.08, y: 1.675, w: stepW + gap - 0.75 - 0.16, h: 0, line: { color: C.accent4, width: 1.5, endArrowType: "triangle" }, objectName: `Step arrow ${i + 1}` });
    }
    s.addText(`${i + 1}. ${head}`, { x, y: 2.15, w: stepW, h: 0.32, fontSize: 15, bold: true, color: C.text1, align: "center", margin: 0, isTextBox: true, objectName: `Step heading ${i + 1}` });
    s.addText(body, { x, y: 2.47, w: stepW, h: 0.7, fontSize: 12, color: C.text1, align: "center", valign: "top", margin: 0, isTextBox: true, objectName: `Step text ${i + 1}` });
  }
  s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: 0.5, y: 3.45, w: 6.15, h: 1.65, rectRadius: 0.08, fill: { color: C.text2 }, line: { type: "none" }, objectName: "Code board" });
  const code = [
    "bool relayShouldBeOn(bool personNow, unsigned long nowMs) {",
    "  if (personNow) {",
    "    personSeen = true;",
    "    lastSeenMs = nowMs;",
    "  }",
    "  return personSeen && nowMs - lastSeenMs < GRACE_MS;",
    "}",
  ];
  s.addText(code.map((t, i) => ({ text: t, options: { breakLine: i < code.length - 1 } })), {
    x: 0.7, y: 3.55, w: 5.85, h: 1.45, fontFace: "Courier New", fontSize: 11, color: C.background2, valign: "middle", margin: 0, isTextBox: true, objectName: "Relay rule code",
  });
  s.addText([
    { text: "The whole on/off rule", options: { bold: true, fontSize: 16, breakLine: true } },
    { text: "It sits in one small function so it can be tested alone. All 12 simulated cases passed on the board, including the 49-day timer rollover.", options: { fontSize: 14 } },
  ], { x: 6.95, y: 3.45, w: 2.55, h: 1.65, color: C.text1, valign: "top", margin: 0, paraSpaceAfter: 4, isTextBox: true, objectName: "Rule explanation" });
  s.addNotes("Every check follows these five steps, all on the ESP32: capture a picture, shrink it to the 96 by 96 size the model expects, run the neural network to get a person score, decide, and switch the relay. One full check takes about four and a half seconds. The decision itself is the short function shown here: remember when a person was last seen, and keep the relay on until 5 seconds have passed since then.");

  // 4. The model
  pres.addSection({ title: "Model" });
  s = pres.addSlide({ masterName: "CONTENT_LIGHT", sectionTitle: "Model" });
  s.addText("A neural network that fits on a chip", { placeholder: "title" });
  s.addChart(pres.charts.LINE, [{
    name: "Validation accuracy",
    labels: ["1", "2", "3", "4", "5", "6", "7", "8", "9", "10", "11", "12"],
    values: [77.3, 70.9, 76.1, 80.5, 80.4, 81.7, 80.9, 82.8, 81.8, 82.5, 82.9, 83.1],
  }], {
    x: 0.4, y: 1.25, w: 5.4, h: 3.35, objectName: "Accuracy chart",
    chartColors: [HEX.board], lineSize: 3, lineDataSymbol: "circle", lineDataSymbolSize: 7,
    showTitle: true, title: "Accuracy on photos held back from training (%)", titleFontSize: 14, titleColor: HEX.navy, titleFontFace: "+mn-lt",
    valAxisMinVal: 65, valAxisMaxVal: 85, valAxisMajorUnit: 5,
    showCatAxisTitle: true, catAxisTitle: "Training round", catAxisTitleFontSize: 12, catAxisTitleColor: HEX.muted, catAxisTitleFontFace: "+mn-lt",
    catAxisLabelColor: HEX.muted, valAxisLabelColor: HEX.muted, catAxisLabelFontSize: 11, valAxisLabelFontSize: 11,
    catAxisLabelFontFace: "+mn-lt", valAxisLabelFontFace: "+mn-lt",
    valGridLine: { color: HEX.grid, size: 0.75 }, catGridLine: { style: "none" }, showLegend: false,
  });
  s.addText("Trained on the Visual Wake Words person / no-person task, using COCO 2014 photos. MobileNet, width 0.25, then converted to 8-bit integers.", {
    x: 0.5, y: 4.7, w: 5.2, h: 0.5, fontSize: 11, color: C.text2, margin: 0, valign: "top", isTextBox: true, objectName: "Chart caption",
  });
  const stats = [
    ["82.4%", "accuracy of the final 8-bit model on 3,000 unseen photos"],
    ["315 KB", "model size, stored in the ESP32's flash"],
    ["101 KB", "memory used while the model runs"],
    ["40,504", "labelled photos used for training"],
  ];
  for (let i = 0; i < stats.length; i++) {
    const [big, label] = stats[i];
    const x = 6.15 + (i % 2) * 1.75, y = 1.35 + Math.floor(i / 2) * 1.85;
    s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x, y, w: 1.6, h: 1.65, rectRadius: 0.08, fill: { color: C.background2 }, line: { type: "none" }, objectName: `Stat tile ${i + 1}` });
    s.addText(big, { x: x + 0.15, y: y + 0.15, w: 1.35, h: 0.6, fontSize: 28, bold: true, fontFace: THEME.headFontFace, color: C.text2, margin: 0, isTextBox: true, objectName: `Stat value ${i + 1}` });
    s.addText(label, { x: x + 0.15, y: y + 0.78, w: 1.35, h: 0.8, fontSize: 12, color: C.text1, valign: "top", margin: 0, isTextBox: true, objectName: `Stat label ${i + 1}` });
  }
  s.addNotes("We trained a very small MobileNet on the Visual Wake Words task, which is about 40 thousand COCO photos labelled person or no person. Accuracy on held-back photos climbed to about 83 percent over 12 training rounds. We then converted it to 8-bit integers so it fits the microcontroller: the final model is 315 kilobytes and scores 82.4 percent on 3,000 unseen photos, the same as the full-precision model.");

  // 5. Testing and next steps
  pres.addSection({ title: "Results" });
  s = pres.addSlide({ masterName: "CONTENT_DARK", sectionTitle: "Results" });
  s.addText("Testing on real hardware", { placeholder: "title" });
  s.addChart(pres.charts.BAR, [{
    name: "Pixels",
    labels: ["0", "16", "32", "48", "64", "80", "96", "112", "128", "144", "160", "176", "192", "208", "224", "240"],
    values: [3, 430, 1511, 1327, 0, 0, 0, 0, 1603, 1822, 1953, 567, 0, 0, 0, 0],
  }], {
    x: 0.4, y: 1.25, w: 5.3, h: 3.2, barDir: "col", objectName: "Camera brightness chart", barGapWidthPct: 30,
    chartColors: [HEX.lamp], showTitle: true, title: "Pixels at each brightness in one camera frame", titleFontSize: 14, titleColor: "FFFFFF", titleFontFace: "+mn-lt",
    showCatAxisTitle: true, catAxisTitle: "Brightness (start of each band, 0 to 255)", catAxisTitleFontSize: 12, catAxisTitleColor: HEX.mutedOnDark, catAxisTitleFontFace: "+mn-lt",
    catAxisLabelColor: HEX.mutedOnDark, valAxisLabelColor: HEX.mutedOnDark, catAxisLabelFontSize: 10, valAxisLabelFontSize: 10,
    catAxisLabelFontFace: "+mn-lt", valAxisLabelFontFace: "+mn-lt",
    valGridLine: { color: HEX.gridDark, size: 0.75 }, catGridLine: { style: "none" }, showLegend: false,
  });
  s.addText("Brightness 64–127 and 192–255 never appears: one of the camera's eight data lines is dead.", {
    x: 0.5, y: 4.55, w: 5.1, h: 0.55, fontSize: 12, color: C.accent6, margin: 0, valign: "top", isTextBox: true, objectName: "Chart caption",
  });
  s.addText([
    { text: "What we found", options: { bold: true, fontSize: 18, color: C.accent1, breakLine: true } },
    { text: "Low person scores led us to send camera frames from the ESP32 to the laptop and inspect them, which exposed the faulty camera.", options: { fontSize: 14, color: C.background1, breakLine: true } },
    { text: "For the demo the laptop webcam supplies the pictures. The ESP32 still runs the model and controls the relay.", options: { fontSize: 14, color: C.background1 } },
  ], { x: 6.0, y: 1.3, w: 3.5, h: 2.0, valign: "top", margin: 0, paraSpaceAfter: 6, isTextBox: true, objectName: "Findings" });
  s.addText([
    { text: "Next steps", options: { bold: true, fontSize: 18, color: C.accent1, breakLine: true } },
    { text: "Replace the camera module and retest", options: { bullet: true, fontSize: 14, color: C.background1, breakLine: true } },
    { text: "Retrain with photos of our own classroom", options: { bullet: true, fontSize: 14, color: C.background1, breakLine: true } },
    { text: "Wire the relay to real lights and fans", options: { bullet: true, fontSize: 14, color: C.background1 } },
  ], { x: 6.0, y: 3.45, w: 3.5, h: 1.65, valign: "top", margin: 0, paraSpaceAfter: 4, isTextBox: true, objectName: "Next steps" });
  s.addNotes("On the real board the person scores stayed too low, so we sent frames from the ESP32 back to the laptop and checked them. This chart is one of those frames: whole brightness ranges are missing, which means one of the camera's eight data wires never carries a signal. Reseating the ribbon did not fix it. So for this demo the laptop webcam supplies the pictures, while the ESP32 still runs the model and switches the relay. Next we will replace the camera, retrain with photos of our own classroom, and connect the relay to real lights and fans.");

  await pres.writeFile({ fileName: OUT });
  await applyTheme(OUT, THEME);
  console.log("wrote", OUT);
})();
