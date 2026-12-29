/** Night mode only ever changes when it is switched by hand. */
const KEY = 'willow-night'
export const isNight = () => localStorage.getItem(KEY) === '1'
export function applyTheme() {
  document.documentElement.dataset.theme = isNight() ? 'night' : 'day'
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', isNight() ? '#07100B' : '#DCE5D8')
}
export function setNight(on: boolean) { localStorage.setItem(KEY, on ? '1' : '0'); applyTheme() }
