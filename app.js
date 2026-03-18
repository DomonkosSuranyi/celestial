const form = document.getElementById("controls");
const statusEl = document.getElementById("status");
const pngButton = document.getElementById("download-png");
const svgButton = document.getElementById("download-svg");

let initialized = false;
let renderTimer = null;
let renderPending = false;
let lastRenderSignature = null;

function setStatus(message) {
  statusEl.textContent = message;
}

function parseUtcDateTime(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value);
  if (!match) {
    throw new Error("Datetime must use the picker value.");
  }

  const [, year, month, day, hour, minute] = match;
  return new Date(Date.UTC(
    Number(year),
    Number(month) - 1,
    Number(day),
    Number(hour),
    Number(minute)
  ));
}

function readNumber(id) {
  const value = Number(document.getElementById(id).value);
  if (!Number.isFinite(value)) {
    throw new Error(`Invalid value for ${id}.`);
  }
  return value;
}

function buildRenderState() {
  const config = buildConfig();
  const date = parseUtcDateTime(document.getElementById("datetime").value);
  const signature = JSON.stringify({
    config,
    date: date.toISOString()
  });

  return { config, date, signature };
}

function buildConfig() {
  const milkyWayEnabled = document.getElementById("milky-way").checked;

  return {
    width: readNumber("diameter"),
    projection: "airy",
    projectionRatio: 1,
    transform: "equatorial",
    orientationfixed: true,
    follow: "zenith",
    geopos: [readNumber("lat"), readNumber("lon")],
    location: true,
    form: false,
    interactive: false,
    controls: false,
    adaptable: true,
    settimezone: false,
    timezoneid: "",
    disableAnimations: true,
    container: "celestial-map",
    datapath: "d3-celestial/data/",
    stars: {
      show: true,
      limit: 5,
      colors: false,
      style: { fill: "#ffffff", opacity: 1 },
      designation: false,
      propername: false,
      size: readNumber("star-disk-base"),
      exponent: readNumber("star-disk-exponent"),
      data: "stars.6.json"
    },
    dsos: {
      show: false
    },
    constellations: {
      names: false,
      lines: true,
      lineStyle: {
        stroke: "#a8b7d1",
        width: readNumber("constellation-line-thickness"),
        opacity: readNumber("constellation-line-opacity")
      },
      bounds: false
    },
    mw: {
      show: milkyWayEnabled,
      style: {
        fill: "#ffffff",
        opacity: milkyWayEnabled ? readNumber("milky-way-opacity") : 0
      }
    },
    lines: {
      graticule: {
        show: document.getElementById("show-graticule").checked,
        stroke: "#ffffff",
        width: readNumber("graticule-thickness"),
        opacity: readNumber("graticule-line-opacity"),
        lon: { pos: [""] },
        lat: { pos: [""] }
      },
      equatorial: {
        show: true,
        stroke: "#c7cfe0",
        width: readNumber("equator-thickness"),
        opacity: readNumber("equator-line-opacity")
      },
      ecliptic: {
        show: false
      },
      galactic: {
        show: false
      },
      supergalactic: {
        show: false
      }
    },
    background: {
      fill: "#000000",
      opacity: 1,
      stroke: "#000000",
      width: 1.5
    },
    horizon: {
      show: false
    },
    daylight: {
      show: false
    },
    planets: {
      show: false
    }
  };
}

function renderScene(config, date) {
  if (!initialized) {
    Celestial.display(config);
    initialized = true;
  } else {
    Celestial.reload(config);
  }

  Celestial.skyview({
    date,
    location: config.geopos,
    timezone: 0
  });
}

function renderMap() {
  const { config, date, signature } = buildRenderState();

  renderScene(config, date);
  lastRenderSignature = signature;
  renderPending = false;
  setStatus(`Rendered ${config.width}px sky disk for ${date.toISOString().replace(".000Z", "Z")}.`);
  return { config, date };
}

function renderMapSafe() {
  try {
    renderMap();
  } catch (error) {
    renderPending = false;
    setStatus(error.message);
  }
}

function scheduleRender() {
  window.clearTimeout(renderTimer);
  renderPending = true;
  renderTimer = window.setTimeout(renderMapSafe, 120);
}

function getRenderedCanvas() {
  const canvas = document.querySelector("#celestial-map canvas");
  if (!canvas) {
    throw new Error("Rendered canvas is not available yet.");
  }
  return canvas;
}

function waitForNextPaint() {
  return new Promise((resolve) => {
    window.requestAnimationFrame(resolve);
  });
}

function delay(ms) {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms);
  });
}

async function waitForCanvasResize(config, timeoutMs = 1500) {
  const pixelRatio = window.devicePixelRatio || 1;
  const backgroundWidth = Number.isFinite(config.background.width) ? config.background.width : 0;
  const targetWidth = Math.round((config.width + backgroundWidth) * pixelRatio);
  const targetHeight = Math.round((config.width + backgroundWidth) * pixelRatio);
  const tolerance = Math.max(2, Math.ceil(pixelRatio * 2));
  const deadline = window.performance.now() + timeoutMs;

  while (window.performance.now() < deadline) {
    const canvas = getRenderedCanvas();
    const widthMatches = Math.abs(canvas.width - targetWidth) <= tolerance;
    const heightMatches = Math.abs(canvas.height - targetHeight) <= tolerance;

    if (widthMatches && heightMatches) {
      await waitForNextPaint();
      await delay(250);
      return;
    }

    await waitForNextPaint();
  }
}

async function ensureCurrentRender() {
  window.clearTimeout(renderTimer);
  renderTimer = null;

  const state = buildRenderState();
  if (!renderPending && lastRenderSignature === state.signature) {
    return state;
  }

  renderScene(state.config, state.date);
  lastRenderSignature = state.signature;
  renderPending = false;
  await waitForCanvasResize(state.config);
  return state;
}

function createGrayscalePngCanvas(sourceCanvas, targetSize) {
  const width = sourceCanvas.width;
  const height = sourceCanvas.height;
  const workingCanvas = document.createElement("canvas");
  workingCanvas.width = width;
  workingCanvas.height = height;

  const workingContext = workingCanvas.getContext("2d");
  if (!workingContext) {
    throw new Error("Unable to prepare the PNG export canvas.");
  }

  workingContext.drawImage(sourceCanvas, 0, 0);

  const imageData = workingContext.getImageData(0, 0, width, height);
  const { data } = imageData;
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;

  for (let index = 0; index < data.length; index += 4) {
    const alpha = data[index + 3];
    if (alpha === 0) {
      continue;
    }

    const gray = Math.round(
      data[index] * 0.2126 +
      data[index + 1] * 0.7152 +
      data[index + 2] * 0.0722
    );

    data[index] = gray;
    data[index + 1] = gray;
    data[index + 2] = gray;

    const pixelIndex = index / 4;
    const x = pixelIndex % width;
    const y = Math.floor(pixelIndex / width);

    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  }

  if (maxX < minX || maxY < minY) {
    throw new Error("The rendered map is empty, so no PNG could be generated.");
  }

  workingContext.putImageData(imageData, 0, 0);

  const croppedWidth = maxX - minX + 1;
  const croppedHeight = maxY - minY + 1;
  const croppedCanvas = document.createElement("canvas");
  croppedCanvas.width = croppedWidth;
  croppedCanvas.height = croppedHeight;

  const croppedContext = croppedCanvas.getContext("2d");
  if (!croppedContext) {
    throw new Error("Unable to prepare the cropped PNG export.");
  }

  croppedContext.drawImage(
    workingCanvas,
    minX,
    minY,
    croppedWidth,
    croppedHeight,
    0,
    0,
    croppedWidth,
    croppedHeight
  );

  if (!Number.isFinite(targetSize) || targetSize <= 0) {
    return croppedCanvas;
  }

  if (croppedWidth === targetSize && croppedHeight === targetSize) {
    return croppedCanvas;
  }

  const outputCanvas = document.createElement("canvas");
  outputCanvas.width = targetSize;
  outputCanvas.height = targetSize;

  const outputContext = outputCanvas.getContext("2d");
  if (!outputContext) {
    throw new Error("Unable to prepare the final PNG export.");
  }

  outputContext.imageSmoothingEnabled = true;
  outputContext.drawImage(croppedCanvas, 0, 0, targetSize, targetSize);

  return outputCanvas;
}

function canvasToBlob(canvas) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error("PNG export failed."));
        return;
      }

      resolve(blob);
    }, "image/png");
  });
}

function buildExportMetadata() {
  const date = parseUtcDateTime(document.getElementById("datetime").value);

  return {
    app: "celestial",
    exportedAtUtc: new Date().toISOString().replace(".000Z", "Z"),
    datetimeUtc: date.toISOString().replace(".000Z", "Z"),
    config: buildConfig()
  };
}

function makeCrcTable() {
  const table = new Uint32Array(256);

  for (let index = 0; index < table.length; index += 1) {
    let value = index;

    for (let bit = 0; bit < 8; bit += 1) {
      if ((value & 1) === 1) {
        value = 0xedb88320 ^ (value >>> 1);
      } else {
        value >>>= 1;
      }
    }

    table[index] = value >>> 0;
  }

  return table;
}

const CRC_TABLE = makeCrcTable();

function crc32(bytes) {
  let crc = 0xffffffff;

  for (let index = 0; index < bytes.length; index += 1) {
    crc = CRC_TABLE[(crc ^ bytes[index]) & 0xff] ^ (crc >>> 8);
  }

  return (crc ^ 0xffffffff) >>> 0;
}

async function injectPngTextChunk(blob, keyword, text) {
  if (keyword.length < 1 || keyword.length > 79) {
    throw new Error("PNG metadata keyword must be between 1 and 79 characters.");
  }

  const keywordBytes = new TextEncoder().encode(keyword);
  const textBytes = new TextEncoder().encode(text);
  const chunkTypeBytes = new TextEncoder().encode("tEXt");
  const chunkData = new Uint8Array(keywordBytes.length + 1 + textBytes.length);
  chunkData.set(keywordBytes, 0);
  chunkData[keywordBytes.length] = 0;
  chunkData.set(textBytes, keywordBytes.length + 1);

  const crcInput = new Uint8Array(chunkTypeBytes.length + chunkData.length);
  crcInput.set(chunkTypeBytes, 0);
  crcInput.set(chunkData, chunkTypeBytes.length);

  const chunk = new Uint8Array(12 + chunkData.length);
  const chunkView = new DataView(chunk.buffer);
  chunkView.setUint32(0, chunkData.length);
  chunk.set(chunkTypeBytes, 4);
  chunk.set(chunkData, 8);
  chunkView.setUint32(8 + chunkData.length, crc32(crcInput));

  const sourceBytes = new Uint8Array(await blob.arrayBuffer());
  const sourceView = new DataView(sourceBytes.buffer);
  const pngSignature = [137, 80, 78, 71, 13, 10, 26, 10];

  for (let index = 0; index < pngSignature.length; index += 1) {
    if (sourceBytes[index] !== pngSignature[index]) {
      throw new Error("Generated file is not a valid PNG.");
    }
  }

  let insertOffset = -1;
  let offset = pngSignature.length;

  while (offset + 8 <= sourceBytes.length) {
    const length = sourceView.getUint32(offset);
    const typeOffset = offset + 4;
    const type = String.fromCharCode(
      sourceBytes[typeOffset],
      sourceBytes[typeOffset + 1],
      sourceBytes[typeOffset + 2],
      sourceBytes[typeOffset + 3]
    );
    const nextOffset = offset + 12 + length;

    if (nextOffset > sourceBytes.length) {
      throw new Error("Generated PNG is truncated.");
    }

    if (type === "IEND") {
      insertOffset = offset;
      break;
    }

    offset = nextOffset;
  }

  if (insertOffset === -1) {
    throw new Error("Generated PNG is missing the IEND chunk.");
  }

  const output = new Uint8Array(sourceBytes.length + chunk.length);
  output.set(sourceBytes.subarray(0, insertOffset), 0);
  output.set(chunk, insertOffset);
  output.set(sourceBytes.subarray(insertOffset), insertOffset + chunk.length);

  return new Blob([output], { type: "image/png" });
}

async function downloadPng() {
  const state = await ensureCurrentRender();
  setStatus("Preparing PNG download...");
  const pngCanvas = createGrayscalePngCanvas(getRenderedCanvas(), state.config.width);
  const metadata = JSON.stringify(buildExportMetadata());
  const rawBlob = await canvasToBlob(pngCanvas);
  const blob = await injectPngTextChunk(rawBlob, "celestial-config", metadata);
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");

  anchor.href = url;
  anchor.download = "star-map.png";
  anchor.rel = "noopener";
  anchor.click();

  URL.revokeObjectURL(url);
  setStatus("PNG download started.");
}

async function downloadSvg() {
  await ensureCurrentRender();
  setStatus("Preparing SVG download...");
  Celestial.exportSVG((svgMarkup) => {
    const blob = new Blob([svgMarkup], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "star-map.svg";
    anchor.rel = "noopener";
    anchor.click();
    URL.revokeObjectURL(url);
    setStatus("SVG download started.");
  });
}

form.addEventListener("submit", (event) => {
  event.preventDefault();
  renderMapSafe();
});

pngButton.addEventListener("click", async () => {
  try {
    await downloadPng();
  } catch (error) {
    setStatus(error.message);
  }
});

svgButton.addEventListener("click", async () => {
  try {
    await downloadSvg();
  } catch (error) {
    setStatus(error.message);
  }
});

form.addEventListener("input", scheduleRender);
form.addEventListener("change", scheduleRender);

renderMapSafe();
