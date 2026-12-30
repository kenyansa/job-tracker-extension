export type PageContent = {
  url: string;
  title: string;
  heading: string;
  shareTitle: string;
  siteName: string;
  /** The text of each JSON-LD block, where job sites describe a post for search engines. */
  structured: string[];
};
export type FoundJob = { title: string; company: string; location: string; salary: string; url: string };

/** Runs inside the page, so it must not use anything defined outside itself. */
export function collectPage(): PageContent {
  const meta = (name: string) =>
    document.querySelector<HTMLMetaElement>(`meta[property="${name}"], meta[name="${name}"]`)?.content ?? '';
  return {
    url: location.href,
    title: document.title,
    heading: document.querySelector('h1')?.textContent ?? '',
    shareTitle: meta('og:title'),
    siteName: meta('og:site_name'),
    structured: Array.from(
      document.querySelectorAll('script[type="application/ld+json"]'),
      (script) => script.textContent ?? '',
    ),
  };
}

type Data = Record<string, unknown>;
const isData = (value: unknown): value is Data => typeof value === 'object' && value !== null;
const list = (value: unknown): unknown[] =>
  Array.isArray(value) ? value : value === undefined ? [] : [value];
const text = (value: unknown) =>
  typeof value === 'string' || typeof value === 'number' ? String(value).replace(/\s+/g, ' ').trim() : '';
const short = (value: string) => value.slice(0, 200);

function findPosting(value: unknown, depth = 0): Data | undefined {
  // Pages can hold anything, so do not follow endless nesting.
  if (depth > 6 || !isData(value)) return undefined;
  if (list(value['@type']).includes('JobPosting')) return value;
  for (const child of Object.values(value)) {
    const posting = findPosting(child, depth + 1);
    if (posting) return posting;
  }
  return undefined;
}

const nameOf = (value: unknown) => text(isData(value) ? value.name : value);

function readLocation(posting: Data) {
  const places = list(posting.jobLocation).map((place) => {
    const address = isData(place) ? place.address : undefined;
    if (!isData(address)) return text(address);
    return [text(address.addressLocality), nameOf(address.addressCountry)].filter(Boolean).join(', ');
  });
  if (list(posting.jobLocationType).includes('TELECOMMUTE')) places.unshift('Remote');
  return [...new Set(places.filter(Boolean))].join(' / ');
}

function readSalary(posting: Data) {
  const salary = posting.baseSalary;
  if (!isData(salary)) return text(salary);
  const amount = isData(salary.value) ? salary.value : { value: salary.value };
  const show = (value: unknown) => {
    const number = Number(text(value));
    return text(value) === '' || Number.isNaN(number) ? text(value) : number.toLocaleString('en');
  };
  const range = [
    ...new Set([amount.minValue ?? amount.value, amount.maxValue].map(show).filter(Boolean)),
  ].join('–');
  if (!range) return '';
  const unit = text(amount.unitText).toLowerCase();
  return [text(salary.currency), range, unit && `per ${unit}`].filter(Boolean).join(' ');
}

/** Removes tracking details, so the same post saved twice has the same link. */
export function cleanLink(address: string) {
  const url = new URL(address);
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return '';
  for (const name of [...url.searchParams.keys()]) {
    if (/^(utm_.+|gclid|fbclid|msclkid|trk|trackingId|refId)$/i.test(name)) url.searchParams.delete(name);
  }
  // Some sites keep the address of the post after #/, so only plain page positions go.
  if (!url.hash.includes('/')) url.hash = '';
  return url.href;
}

export function readJob(page: PageContent): FoundJob {
  const url = cleanLink(page.url);
  for (const block of page.structured) {
    let data: unknown;
    try {
      data = JSON.parse(block);
    } catch {
      continue;
    }
    const posting = findPosting(data);
    if (!posting) continue;
    return {
      title: short(text(posting.title) || text(page.heading) || text(page.title)),
      company: short(nameOf(posting.hiringOrganization)),
      location: short(readLocation(posting)),
      salary: short(readSalary(posting)),
      url,
    };
  }
  return {
    title: short(text(page.heading) || text(page.shareTitle) || text(page.title)),
    company: short(text(page.siteName)),
    location: '',
    salary: '',
    url,
  };
}
