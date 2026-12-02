const ORS_API_KEY = "eyJvcmciOiI1YjNjZTM1OTc4NTExMTAwMDFjZjYyNDgiLCJpZCI6ImE0Yjk4OWViYjkyMzQwZGFhZmYxMjBkNWI3ZmRjNTZhIiwiaCI6Im11cm11cjY0In0="; // Replace with your free key
let selectedMode = "transit";
let selectedPref = "fastest";

// 1. Initialize Map centered on Milton / West GTA
const map = new maplibregl.Map({
  container: "map",
  style: "map-style.json",
  center: [-79.75, 43.52],
  zoom: 11
});

// Add iPhone GPS live location button
map.addControl(new maplibregl.GeolocateControl({
  positionOptions: { enableHighAccuracy: true },
  trackUserLocation: true
}), "bottom-right");

// Handle Mode & Preference button toggles
document.querySelectorAll("#mode-group .btn").forEach(btn => {
  btn.addEventListener("click", () => {
    document.querySelectorAll("#mode-group .btn").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
    selectedMode = btn.dataset.mode;
  });
});

document.querySelectorAll("#pref-group .btn").forEach(btn => {
  btn.addEventListener("click", () => {
    document.querySelectorAll("#pref-group .btn").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
    selectedPref = btn.dataset.pref;
  });
});

// 2. Geocode text input biased toward GTA (Photon API)
async function geocodeGTA(query) {
  const url = `https://photon.komoot.io/api/?q=${encodeURIComponent(query)}&lat=43.55&lon=-79.70&limit=1`;
  const res = await fetch(url);
  const data = await res.json();
  if (!data.features.length) throw new Error(`Location not found: ${query}`);
  const [lng, lat] = data.features[0].geometry.coordinates;
  return { lng, lat, name: data.features[0].properties.name || query };
}

// 3. Main Route Finder
async function findRoute() {
  const originText = document.getElementById("origin").value;
  const destText = document.getElementById("destination").value;
  const resultsBox = document.getElementById("results");

  if (!originText || !destText) return;
  resultsBox.style.display = "block";
  resultsBox.innerHTML = "Calculating route...";

  try {
    const from = await geocodeGTA(originText);
    const to = await geocodeGTA(destText);

    if (selectedMode === "transit") {
      await routeTransit(from, to, resultsBox);
    } else {
      await routeBikeWalk(from, to, resultsBox);
    }
  } catch (err) {
    resultsBox.innerHTML = `Error: ${err.message}`;
  }
}

// 4. Transitous Multi-Agency Routing (GO, TTC, Milton, Oakville, Burlington, MiWay, Brampton)
async function routeTransit(from, to, resultsBox) {
  const url = `https://api.transitous.org/api/v1/plan?from=${from.lng},${from.lat}&to=${to.lng},${to.lat}`;
  const res = await fetch(url, {
    headers: { "User-Agent": "GTAtravlr/1.0 (contact@example.com)" }
  });
  const data = await res.json();

  if (!data.itineraries || !data.itineraries.length) {
    resultsBox.innerHTML = "No transit routes found for this time.";
    return;
  }

  // Sort itineraries based on Fastest, Shortest Walk, or Optimal (Fewest Transfers)
  let sorted = [...data.itineraries];
  if (selectedPref === "fastest") {
    sorted.sort((a, b) => a.duration - b.duration);
  } else if (selectedPref === "shortest") {
    sorted.sort((a, b) => a.walkDistance - b.walkDistance);
  } else {
    sorted.sort((a, b) => a.transfers - b.transfers);
  }

  const best = sorted[0];
  const mins = Math.round(best.duration / 60);
  const legsSummary = best.legs.map(l => l.routeShortName || l.mode).join(" → ");

  resultsBox.innerHTML = `
    <strong>${mins} min</strong> (${best.transfers} transfers)<br>
    <span style="color:#475569">${legsSummary}</span>
  `;
}

// 5. OpenRouteService Bike & Walk Routing (Fastest, Shortest, Optimal)
async function routeBikeWalk(from, to, resultsBox) {
  const url = `https://api.openrouteservice.org/v2/directions/${selectedMode}/geojson`;
  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Authorization": ORS_API_KEY,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      coordinates: [[from.lng, from.lat], [to.lng, to.lat]],
      preference: selectedPref // "fastest", "shortest", or "recommended" (optimal)
    })
  });

  const geojson = await res.json();
  const summary = geojson.features[0].properties.summary;
  const mins = Math.round(summary.duration / 60);
  const km = (summary.distance / 1000).toFixed(1);

  drawRouteLine(geojson);
  resultsBox.innerHTML = `<strong>${mins} min</strong> • ${km} km (${selectedPref})`;
}

// 6. Draw Route Line on MapLibre
function drawRouteLine(geojson) {
  if (map.getSource("route")) {
    map.getSource("route").setData(geojson);
  } else {
    map.addSource("route", { type: "geojson", data: geojson });
    map.addLayer({
      id: "route-line",
      type: "line",
      source: "route",
      paint: { "line-color": "#0284c7", "line-width": 5 }
    });
  }
}
