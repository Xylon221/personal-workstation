"use strict";

function journalWeatherIcon(code) {
  if (code === 0) return "sun";
  if (code < 3) return "cloud-sun";
  if (code === 3) return "cloud";
  if (code <= 48) return "fog";
  if (code >= 95) return "storm";
  if ((code >= 71 && code <= 77) || code >= 85) return "snow";
  return "rain";
}

async function journalWeatherPermission() {
  try {
    const permission = await navigator.permissions.query({name:"geolocation"});
    return permission.state === "granted";
  } catch {
    return false;
  }
}

async function journalLocationWeather() {
  const position = await new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(resolve, reject, {
      enableHighAccuracy:false, maximumAge:0, timeout:8000
    });
  });
  const query = new URLSearchParams({
    latitude:position.coords.latitude.toFixed(2),
    longitude:position.coords.longitude.toFixed(2),
    timezone:plannerTimeZone,
    current:"temperature_2m,weather_code",
    forecast_days:1
  });
  const {current} = await weatherFetch("https://api.open-meteo.com/v1/forecast?" + query);
  if (!Number.isInteger(current?.weather_code) || !Number.isFinite(current?.temperature_2m)) {
    throw new Error("天气数据不完整");
  }
  return {source:"location", code:current.weather_code, degrees:current.temperature_2m};
}

function createJournalWeather(host, currentEntry, entryIsCurrent) {
  const reading = $(".journal-weather-reading", host);
  const temperature = $(".journal-weather-temperature", host);
  const description = $(".journal-weather-description", host);
  const symbol = $(".journal-weather-icon", host);
  const locate = $(".journal-locate", host);

  function render(entry) {
    const snapshot = entry?.weather;
    const legacy = entry?.legacyWeather?.trim();
    const detail = snapshot ? snapshot.place + " · " + condition(snapshot.code) + " · " + degrees(snapshot.degrees) + "C" : legacy;
    reading.hidden = !detail;
    reading.title = detail || "";
    description.textContent = detail ? "天气 · " + detail : "";
    symbol.innerHTML = detail ? icon(snapshot ? journalWeatherIcon(snapshot.code) : "cloud-sun") : "";
    temperature.textContent = snapshot ? degrees(snapshot.degrees) : "";
    locate.hidden = !navigator.geolocation || !entry?.loaded || entry.day !== todayKey() || snapshot?.source === "location";
    locate.disabled = Boolean(entry?.weatherPending);
  }

  async function sync(entry, ask=false) {
    if (host.hidden || !entry?.loaded || entry.day !== todayKey() || entry.weatherPending ||
        entry.weather?.source === "location") return;
    const tryLocation = navigator.geolocation && (ask || !entry.weatherPermissionChecked);
    if (!tryLocation && (entry.weather || !journalCityWeather(entry.day))) return;
    entry.weatherPending = true;
    render(entry);
    try {
      let snapshot;
      if (tryLocation) {
        entry.weatherPermissionChecked = true;
        if (ask || await journalWeatherPermission()) {
          if (!entryIsCurrent(entry) || host.hidden || entry !== currentEntry()) return;
          try {
            snapshot = await journalLocationWeather();
          } catch {
            if (ask && entry === currentEntry() && !host.hidden) toast("暂时无法获取当前位置的天气");
          }
        }
      }
      if (!snapshot && !entry.weather) snapshot = journalCityWeather(entry.day);
      if (!snapshot || !entryIsCurrent(entry) || entry.day !== todayKey()) return;
      entry.weather = await api("/journal/" + entry.day + "/weather", {method:"PUT", body:snapshot});
    } catch {
      if (ask && entry === currentEntry() && !host.hidden) toast("天气暂时无法保存");
    } finally {
      entry.weatherPending = false;
      if (entry === currentEntry()) render(entry);
    }
  }

  locate.addEventListener("click", () => sync(currentEntry(), true));
  document.addEventListener("journal:weather", () => sync(currentEntry()));
  return {render, sync};
}
