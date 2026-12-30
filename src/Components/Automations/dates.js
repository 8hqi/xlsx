// Hours and days as the user reads them. 4 January 1970 was a Sunday: the days are numbered from it, as in the database.
const day = (d) => new Date(Date.UTC(1970, 0, 4 + d, 12))
const DAY = 24 * 60 * 60 * 1000

/** The days in the order of the week of the country: [{ value: 0…6, short, long }] */
export function weekDays(language) {
  const [short, long] = ['short', 'long'].map((weekday) => new Intl.DateTimeFormat(language, { weekday, timeZone: 'UTC' }))
  return [1, 2, 3, 4, 5, 6, 0].map((value) => ({ value, short: short.format(day(value)), long: long.format(day(value)) }))
}

export const hourText = (hour, language) =>
  new Intl.DateTimeFormat(language, { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' }).format(new Date(DAY + hour * 60 * 60 * 1000))

export const daysText = (days, language) =>
  new Intl.ListFormat(language, { type: 'conjunction' }).format(weekDays(language).filter((d) => days.includes(d.value)).map((d) => d.long))

/** A moment on the clock of the update; the zone is named when it is not the one of the browser. */
export function momentText(iso, timeZone, language) {
  const here = Intl.DateTimeFormat().resolvedOptions().timeZone
  return new Intl.DateTimeFormat(language, {
    weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone, ...(timeZone !== here && { timeZoneName: 'short' }),
  }).format(new Date(iso))
}
