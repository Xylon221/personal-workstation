"use strict";

const lastWorkspaceAccount = "workstation:username";
let workspacePreferenceUser = "admin";
try {
  const stored = JSON.parse(localStorage.getItem(lastWorkspaceAccount));
  if (typeof stored==="string" && stored) workspacePreferenceUser = stored;
} catch {}

const workspacePreferences = {
  key(key) {
    if (key==="username" || workspacePreferenceUser==="admin") return "workstation:"+key;
    return "workstation:account:"+encodeURIComponent(workspacePreferenceUser)+":"+key;
  },
  get(key, fallback) {
    try { return JSON.parse(localStorage.getItem(this.key(key))) ?? fallback; }
    catch { return fallback; }
  },
  set(key, value) {
    try { localStorage.setItem(this.key(key), JSON.stringify(value)); } catch {}
  },
  switchAccount(account) {
    try {
      localStorage.setItem(lastWorkspaceAccount,JSON.stringify(account));
      return workspacePreferenceUser!==account;
    } catch {
      workspacePreferenceUser = account;
      return false;
    }
  }
};

const defaultSolarLocation = { name: "北京时间", lat: 39.904, lon: 116.407 };
let solarThemeTimer = null;
let lastSolarThemeInfo = null;

function solarDayKey(now = new Date()) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit"
    }).formatToParts(now).map(part => [part.type, part.value])
  );
  return parts.year + "-" + parts.month + "-" + parts.day;
}

function computeSolarTimes(dayKey, lat, lon) {
  const [year, month, day] = dayKey.split("-").map(Number);
  const utcMidnight = Date.UTC(year, month - 1, day);
  const startOfYear = Date.UTC(year, 0, 0);
  const dayOfYear = Math.floor((utcMidnight - startOfYear) / 86400000);
  const rad = Math.PI / 180;
  const gamma = (2 * Math.PI / 365) * (dayOfYear - 1);
  const eqTime = 229.18 * (
    0.000075 + 0.001868 * Math.cos(gamma) - 0.032077 * Math.sin(gamma)
    - 0.014615 * Math.cos(2 * gamma) - 0.040849 * Math.sin(2 * gamma)
  );
  const decl = 0.006918
    - 0.399912 * Math.cos(gamma) + 0.070257 * Math.sin(gamma)
    - 0.006758 * Math.cos(2 * gamma) + 0.000907 * Math.sin(2 * gamma)
    - 0.002697 * Math.cos(3 * gamma) + 0.00148 * Math.sin(3 * gamma);
  const latRad = lat * rad;
  const cosH = (Math.cos(90.833 * rad) / (Math.cos(latRad) * Math.cos(decl))) - Math.tan(latRad) * Math.tan(decl);
  if (cosH > 1) return { sunrise: null, sunset: null, polar: "night" };
  if (cosH < -1) return { sunrise: null, sunset: null, polar: "day" };
  const haDeg = Math.acos(cosH) / rad;
  const sunriseMin = 720 - 4 * (lon + haDeg) - eqTime;
  const sunsetMin = 720 - 4 * (lon - haDeg) - eqTime;
  return {
    sunrise: utcMidnight + Math.round(sunriseMin * 60000),
    sunset: utcMidnight + Math.round(sunsetMin * 60000),
    polar: null
  };
}

function getSolarLocation() {
  const saved = workspacePreferences.get("solarLocation", null);
  if (saved && Number.isFinite(saved.lat) && Number.isFinite(saved.lon)) return saved;
  return defaultSolarLocation;
}

function setSolarLocation(city, sunData = null) {
  if (city && Number.isFinite(city.lat) && Number.isFinite(city.lon)) {
    workspacePreferences.set("solarLocation", {
      name: String(city.name || defaultSolarLocation.name).slice(0, 60),
      lat: Number(city.lat),
      lon: Number(city.lon)
    });
  }
  if (sunData && sunData.day && Number.isFinite(sunData.sunrise) && Number.isFinite(sunData.sunset)) {
    workspacePreferences.set("solarSun", sunData);
  }
  return applySolarTheme();
}

function resolveSolarSchedule(now = new Date()) {
  const day = solarDayKey(now);
  const location = getSolarLocation();
  const cached = workspacePreferences.get("solarSun", null);
  if (cached && cached.day === day && Number.isFinite(cached.sunrise) && Number.isFinite(cached.sunset) &&
      (!cached.city || cached.city === location.name)) {
    return {
      day,
      city: cached.city || location.name,
      sunrise: cached.sunrise,
      sunset: cached.sunset,
      polar: null,
      source: "weather"
    };
  }
  const computed = computeSolarTimes(day, location.lat, location.lon);
  return {
    day,
    city: location.name,
    sunrise: computed.sunrise,
    sunset: computed.sunset,
    polar: computed.polar,
    source: "astro"
  };
}

function formatSolarClock(epochMs) {
  if (!Number.isFinite(epochMs)) return "--:--";
  return new Intl.DateTimeFormat("zh-CN", {
    timeZone: "Asia/Shanghai", hour: "2-digit", minute: "2-digit", hourCycle: "h23"
  }).format(new Date(epochMs));
}

function getWorkspaceThemeMode() {
  const saved = workspacePreferences.get("themeMode", "auto");
  return ["light", "dark", "auto"].includes(saved) ? saved : "auto";
}

function applySolarTheme() {
  clearTimeout(solarThemeTimer);
  const now = new Date();
  const nowMs = now.getTime();
  const schedule = resolveSolarSchedule(now);
  const mode = getWorkspaceThemeMode();
  let theme = "light";
  if (mode === "light" || mode === "dark") {
    theme = mode;
  } else if (schedule.polar === "night") {
    theme = "dark";
  } else if (schedule.polar === "day") {
    theme = "light";
  } else if (Number.isFinite(schedule.sunrise) && Number.isFinite(schedule.sunset)) {
    theme = (nowMs >= schedule.sunrise && nowMs < schedule.sunset) ? "light" : "dark";
  }
  const root = document.documentElement;
  root.dataset.theme = theme;
  root.dataset.themeMode = mode;
  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) metaTheme.content = theme === "dark" ? "#111318" : "#f5f5f7";

  if (mode === "auto") {
    let nextMs = 30 * 60 * 1000;
    if (Number.isFinite(schedule.sunrise) && nowMs < schedule.sunrise) {
      nextMs = schedule.sunrise - nowMs + 1500;
    } else if (Number.isFinite(schedule.sunset) && nowMs < schedule.sunset) {
      nextMs = schedule.sunset - nowMs + 1500;
    } else {
      const tomorrow = new Date(nowMs + 86400000);
      const tomorrowSchedule = computeSolarTimes(solarDayKey(tomorrow), getSolarLocation().lat, getSolarLocation().lon);
      if (Number.isFinite(tomorrowSchedule.sunrise) && tomorrowSchedule.sunrise > nowMs) {
        nextMs = tomorrowSchedule.sunrise - nowMs + 1500;
      }
    }
    solarThemeTimer = setTimeout(applySolarTheme, Math.max(5000, Math.min(nextMs, 6 * 3600 * 1000)));
  }

  lastSolarThemeInfo = {
    mode,
    theme,
    city: schedule.city,
    sunrise: schedule.sunrise,
    sunset: schedule.sunset,
    sunriseText: formatSolarClock(schedule.sunrise),
    sunsetText: formatSolarClock(schedule.sunset),
    source: schedule.source
  };
  document.dispatchEvent(new CustomEvent("workstation:theme", { detail: lastSolarThemeInfo }));
  return lastSolarThemeInfo;
}

function getSolarThemeInfo() {
  return lastSolarThemeInfo || applySolarTheme();
}

function setWorkspaceTheme(mode = "auto") {
  const next = ["light", "dark", "auto"].includes(mode) ? mode : "auto";
  workspacePreferences.set("themeMode", next);
  return applySolarTheme();
}

applySolarTheme();
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) applySolarTheme();
});

function applyWorkspaceAppearance() {
  const root = document.documentElement;
  root.dataset.density = workspacePreferences.get("density","standard")==="compact" ? "compact" : "standard";
  root.dataset.opaque = String(workspacePreferences.get("opaque",false)===true);
  const palette = workspacePreferences.get("palette","silver");
  const background = workspacePreferences.get("background","scenic");
  root.dataset.palette = ["forest","midnight","coast"].includes(palette) ? palette : "silver";
  root.dataset.background = ["classic","immersive"].includes(background) ? background : "scenic";
  root.dataset.sidebar = workspacePreferences.get("sidebarCollapsed",false)===true ? "compact" : "full";
}

applyWorkspaceAppearance();

const dailyWallpaperScenes = [
  "banff", "iceland-coast", "lofoten", "patagonia", "ayllon",
  "geiranger", "death-valley", "skogafoss", "banff-dawn", "bavarian-pines"
];
const dailyWallpaperVersion = "5.8";
let lastDailyWallpaperDay = "";

function shuffledWallpaperCycle(cycle) {
  let seed = (Math.imul(cycle, 0x9e3779b9) ^ 0x6ddb880b) || 1;
  const order = [...dailyWallpaperScenes];
  for (let index = order.length - 1; index > 0; index--) {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    const pick = Math.floor((seed >>> 0) / 4294967296 * (index + 1));
    [order[index], order[pick]] = [order[pick], order[index]];
  }
  return order;
}

function applyDailyWallpaper(animate = false, advance = false) {
  const day = solarDayKey();
  if (!advance && day === lastDailyWallpaperDay) return { day, changed: false };
  const dayLength = 86_400_000;
  const ordinal = Date.parse(day + "T00:00:00Z") / dayLength;
  const cycle = Math.floor(ordinal / dailyWallpaperScenes.length);
  const order = shuffledWallpaperCycle(cycle);
  if (order[0] === shuffledWallpaperCycle(cycle - 1).at(-1)) {
    [order[0], order[1]] = [order[1], order[0]];
  }
  const root = document.documentElement;
  const index = advance ? (order.indexOf(root.dataset.wallpaper) + 1) % order.length : ordinal - cycle * order.length;
  const scene = order[index];
  const desktopUrl = "/static/daily-" + scene + ".webp?v=" + dailyWallpaperVersion;
  const mobileUrl = "/static/daily-" + scene + "-mobile.webp?v=" + dailyWallpaperVersion;
  root.dataset.wallpaper = scene;
  root.style.setProperty("--daily-wallpaper", 'url("' + desktopUrl + '")');
  root.style.setProperty("--daily-wallpaper-mobile", 'url("' + mobileUrl + '")');
  const hadDay = Boolean(lastDailyWallpaperDay);
  lastDailyWallpaperDay = day;
  if (!hadDay && document.head) {
    const onPortal = !location.hash || location.hash === "#home";
    if (onPortal || root.dataset.background !== "classic") {
      const preload = document.createElement("link");
      preload.rel = "preload";
      preload.as = "image";
      preload.fetchPriority = "high";
      preload.href = window.matchMedia("(max-width: 767px)").matches ? mobileUrl : desktopUrl;
      document.head.append(preload);
    }
  }
  return { day, scene, changed: hadDay && animate };
}

applyDailyWallpaper(false);
