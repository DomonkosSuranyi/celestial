const form = document.getElementById("controls");
const statusEl = document.getElementById("status");
const downloadButton = document.getElementById("download-svg");

let initialized = false;
let renderTimer = null;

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
        stroke: "#6882a6",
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

function renderMap() {
  const config = buildConfig();
  const date = parseUtcDateTime(document.getElementById("datetime").value);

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

  setStatus(`Rendered ${config.width}px sky disk for ${date.toISOString().replace(".000Z", "Z")}.`);
}

function renderMapSafe() {
  try {
    renderMap();
  } catch (error) {
    setStatus(error.message);
  }
}

function scheduleRender() {
  window.clearTimeout(renderTimer);
  renderTimer = window.setTimeout(renderMapSafe, 120);
}

function downloadSvg() {
  renderMap();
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

downloadButton.addEventListener("click", () => {
  try {
    downloadSvg();
  } catch (error) {
    setStatus(error.message);
  }
});

form.addEventListener("input", scheduleRender);
form.addEventListener("change", scheduleRender);

renderMapSafe();
