/**
 * What the age numeral says. Pure and browser-safe. Names and colours of the periods come only from
 * ics-chart.json and the localized `ics_names`; a name without an official translation is left out.
 */
import type { IcsChart, IcsInterval } from '@/lib/content/ics';

export interface AgeReadout { numeral: string; unit: string; period: string; color?: string }
export interface AgeInterval { start_ma: number; end_ma: number }

export function createAgeReader(locale: string, strings: Record<string, string>, ics: IcsChart | null) {
  const whole = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 });
  const tenth = new Intl.NumberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const s = (k: string) => strings[`stage.age.${k}`];
  const name = (i: IcsInterval) => strings[`ics_names.${i.name}`] ?? (locale === 'en' ? i.name : null);
  const ofType = (type: string) => (ics?.intervals ?? []).filter((i) => i.type === type).sort((a, b) => b.start_ma - a.start_ma);
  const periods = ofType('period');
  const epochs = ofType('epoch');

  function period(at: AgeInterval): Pick<AgeReadout, 'period' | 'color'> {
    const inside = (list: IcsInterval[]) => (at.start_ma === at.end_ma
      ? list.filter((i) => at.start_ma <= i.start_ma && at.start_ma >= i.end_ma).slice(-1)
      : list.filter((i) => i.start_ma > at.end_ma && i.end_ma < at.start_ma));
    const fine = inside(epochs);
    const use = fine.length > 0 && fine.length <= 2 && fine.every(name) ? fine : inside(periods);
    const ends = use.length > 1 ? [use[0], use[use.length - 1]] : use;
    return { period: ends.map(name).join(' – '), color: use[0]?.color };
  }

  /** `clock`: a big numeral, which gives an interval up to today both ends; in a sentence it reads "35 million years ago to today" */
  return (ma: number, interval: AgeInterval | null, clock = false): AgeReadout => {
    if (interval && interval.start_ma > 0) {
      const { start_ma, end_ma } = interval;
      const [older, younger, unit] = start_ma < 1 ? [start_ma * 1e6, end_ma * 1e6, 'years'] : [start_ma, end_ma, 'million_years'];
      const both = clock || end_ma > 0;
      return {
        numeral: both ? `${whole.format(older)}–${whole.format(younger)}` : whole.format(older),
        unit: s(`${unit}_${both ? 'ago' : 'to_today'}`),
        ...period(interval),
      };
    }
    const at = period({ start_ma: ma, end_ma: ma });
    // below a million years: whole thousands, the step of the ice model
    const years = Math.round(ma * 1000) * 1000;
    if (years === 0) return { numeral: s('today'), unit: '', ...at };
    if (ma < 1) return { numeral: whole.format(years), unit: s('years_ago'), ...at };
    return { numeral: ma < 9.95 ? tenth.format(ma) : whole.format(ma), unit: s('million_years_ago'), ...at };
  };
}
