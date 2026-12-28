import { useEffect, useState } from 'react'
import type { Settings } from './db'
import { localDay } from './domain/dates'

export interface Weather { at: number; place: string; now: number; days: Record<string, { code: number; max: number; min: number; rain: number }> }
const KEY = 'willow-weather'
/** Words for the weather codes that Open-Meteo sends. */
export const sky = (c: number) => (c === 0 ? 'clear' : c <= 2 ? 'mostly clear' : c === 3 ? 'cloudy' : c <= 48 ? 'foggy' : c <= 57 ? 'drizzle' : c <= 67 ? 'rainy' : c <= 77 ? 'snowy' : c <= 82 ? 'showers' : c <= 86 ? 'snow showers' : 'stormy')
const saved = (): Weather | null => { try { return JSON.parse(localStorage.getItem(KEY) ?? 'null') } catch { return null } }

export function useWeather(city: Settings['city']) {
  const [w, setW] = useState<Weather | null>(saved)
  useEffect(() => {
    if (!city) return
    const old = saved()
    if (old && old.place === city.name && Date.now() - old.at < 30 * 60_000) return
    let live = true
    const q = new URLSearchParams({ latitude: city.lat.toFixed(2), longitude: city.lon.toFixed(2), current: 'temperature_2m', daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max', timezone: 'auto' })
    fetch(`https://api.open-meteo.com/v1/forecast?${q}`, { credentials: 'omit' }).then((r) => (r.ok ? r.json() : Promise.reject(r.status))).then((j) => {
      const days: Weather['days'] = {}
      j.daily.time.forEach((t: string, i: number) => { days[t] = { code: j.daily.weather_code[i], max: Math.round(j.daily.temperature_2m_max[i]), min: Math.round(j.daily.temperature_2m_min[i]), rain: j.daily.precipitation_probability_max[i] ?? 0 } })
      const next = { at: Date.now(), place: city.name, now: Math.round(j.current.temperature_2m), days }
      localStorage.setItem(KEY, JSON.stringify(next)); if (live) setW(next)
    }).catch(() => { /* offline: the last weather stays */ })
    return () => { live = false }
  }, [city])
  return city && w?.place === city.name && w.days[localDay()] ? w : null
}
export async function findCity(name: string): Promise<NonNullable<Settings['city']>[]> {
  const r = await fetch(`https://geocoding-api.open-meteo.com/v1/search?${new URLSearchParams({ name, count: '5', language: 'en' })}`, { credentials: 'omit' })
  if (!r.ok) throw new Error('No answer')
  return ((await r.json()).results ?? []).map((c: { name: string; admin1?: string; country?: string; latitude: number; longitude: number }) => ({ name: [c.name, c.admin1 !== c.name && c.admin1, c.country].filter(Boolean).join(', '), lat: c.latitude, lon: c.longitude }))
}
