const timelineDayMs = 86_400_000;
const timelineDateFormat = new Intl.DateTimeFormat("en-BD", {
  day: "numeric", month: "short", year: "numeric", timeZone: "UTC",
});

let trendLibrary;
function loadTrendLibrary() {
  if (!trendLibrary) {
    trendLibrary = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "/assets/vendor/chart.umd.min.js";
      script.onload = () => resolve(window.Chart);
      script.onerror = () => {
        script.remove();
        trendLibrary = undefined;
        reject(new Error("Could not load Chart.js"));
      };
      document.head.append(script);
    });
  }
  return trendLibrary;
}

function renderTimelineChart(frame, series, Chart) {
  const canvas = node("canvas", undefined, frame);
  const label = series.unit ? `${series.label} (${series.unit})` : series.label;
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", `${label} over ${series.date_count} dates. Exact readings are listed below.`);
  const colors = getComputedStyle(document.documentElement);
  const ink = colors.getPropertyValue("--muted").trim();
  const grid = colors.getPropertyValue("--line").trim();
  const stroke = colors.getPropertyValue("--green").trim();
  return new Chart(canvas, {
    type: "line",
    data: {datasets: [{
      data: series.points.map(point => ({
        x: Date.parse(point.recorded_on) / timelineDayMs, y: point.value, result: point.result,
      })),
      showLine: series.date_count === series.points.length,
      borderColor: stroke, backgroundColor: stroke, borderWidth: 2, pointRadius: 4, pointHitRadius: 12,
    }]},
    options: {
      animation: false,
      maintainAspectRatio: false,
      interaction: {mode: "nearest", intersect: false},
      plugins: {
        legend: {display: false},
        tooltip: {callbacks: {
          title: items => timelineDateFormat.format(items[0].parsed.x * timelineDayMs),
          label: item => item.raw.result,
        }},
      },
      scales: {
        x: {
          type: "linear",
          title: {display: true, text: "Report date", color: ink},
          grid: {display: false},
          ticks: {color: ink, maxTicksLimit: 4, precision: 0,
            callback: day => timelineDateFormat.format(day * timelineDayMs)},
        },
        y: {
          title: {display: true, text: series.unit || "Reading", color: ink},
          grace: "12%", grid: {color: grid}, ticks: {color: ink, maxTicksLimit: 6},
        },
      },
    },
  });
}

function renderTimelineReadings(panel, series, sources) {
  const table = node("table", undefined, panel);
  node("caption", `${series.label} readings`, table);
  const header = node("tr", undefined, node("thead", undefined, table));
  for (const title of ["Report date", "Result", "Source report"]) {
    node("th", title, header).scope = "col";
  }
  const body = node("tbody", undefined, table);
  for (const point of series.points) {
    const row = node("tr", undefined, body);
    node("td", timelineDateFormat.format(new Date(point.recorded_on)), row);
    node("td", point.result, row);
    link(sources.get(point.record_id), url("report-view", point.record_id), node("td", undefined, row));
  }
}

async function showTimeline() {
  notice.textContent = "Loading confirmed records…";
  const timeline = await SOMOY_API.request(apiPath + "/timeline");
  notice.textContent = "";
  const trend = node("section");
  trend.className = "timeline-trend";
  node("h2", "Compare measurements", trend);
  if (timeline.series.length) {
    const label = node("label", "Measurement", trend);
    const picker = node("select", undefined, label);
    timeline.series.forEach((series, index) => {
      const caption = series.unit ? `${series.label} (${series.unit})` : series.label;
      picker.append(new Option(caption, index));
    });
    const panel = node("div", undefined, trend);
    panel.className = "timeline-readings";
    const sources = new Map(timeline.documents.map(record => [record.id, record.filename]));
    let chart;
    function showMeasurement() {
      chart?.destroy();
      chart = undefined;
      panel.replaceChildren();
      const series = timeline.series[Number(picker.value)];
      if (series.date_count < 2) {
        node("p", "Add a confirmed reading for this measurement on another date to see a trend.", panel);
      } else {
        const frame = node("div", undefined, panel);
        frame.className = "timeline-chart";
        node("p", "Loading chart…", frame).setAttribute("role", "status");
        loadTrendLibrary().then(Chart => {
          if (!frame.isConnected) return;
          frame.replaceChildren();
          chart = renderTimelineChart(frame, series, Chart);
        }).catch(() => {
          if (!frame.isConnected) return;
          frame.classList.remove("timeline-chart");
          frame.replaceChildren();
          node("p", "The chart could not load. The exact readings are below.", frame);
        });
      }
      renderTimelineReadings(panel, series, sources);
    }
    picker.onchange = showMeasurement;
    showMeasurement();
  } else {
    node("p", "Confirm lab results with a measurement and its unit to start comparing readings.", trend);
  }

  const history = node("section");
  history.className = "timeline-history";
  node("h2", "Confirmed documents", history);
  if (!timeline.documents.length) {
    node("p", "Confirmed reports and prescriptions will appear here by date.", history);
    link("Open profile documents", url("profile"), history);
    return;
  }
  const label = node("label", "Document type", history);
  const filter = node("select", undefined, label);
  filter.append(new Option("All documents", ""), new Option("Lab reports", "report"), new Option("Prescriptions", "prescription"));
  const list = node("ol", undefined, history);
  const empty = node("p", "No confirmed documents of this type.", history);
  function showDocuments() {
    list.replaceChildren();
    for (const record of timeline.documents) {
      if (filter.value && filter.value !== record.kind) continue;
      const row = node("li", undefined, list);
      const date = node("time", timelineDateFormat.format(new Date(record.recorded_on)), row);
      date.dateTime = record.recorded_on;
      const summary = node("div", undefined, row);
      link(record.filename, url("report-view", record.id), summary);
      node("p", record.kind === "prescription" ? "Prescription" : "Lab report", summary);
    }
    empty.hidden = list.childElementCount > 0;
  }
  filter.onchange = showDocuments;
  showDocuments();
}
